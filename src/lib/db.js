import postgres from 'postgres';
import { neon } from '@neondatabase/serverless';

// Два транспорта под два окружения:
//
// 1) ЛОКАЛЬНЫЙ PostgreSQL (localhost/127.0.0.1) — postgres.js по «сырому»
//    протоколу. На локальном маршруте сетевых проблем нет, пул соединений —
//    самый быстрый вариант. Используется для автотестов и локальной отладки.
//
// 2) NEON В ОБЛАКЕ — HTTP API (@neondatabase/serverless) поверх fetch.
//    Причина: на маршруте от этой машины к eu-central-1.aws.neon.tech
//    DPI/шейпер молча душит TLS-потоки postgres.js — чем больше ответ, тем
//    выше вероятность зависания (46 строк с join ≈ 20 КБ не доходили
//    никогда, 30 строк — за 8,6 с). По HTTPS те же данные приходят за ~0,5 с.
//    psql с тем же протоколом работал — режется фрагментация TLS-записей
//    Node, а не адрес назначения.
//
//    Важные свойства облачной ветки:
//    - каждый запрос — с AbortSignal-таймаутом: зависший fetch прерывается,
//      иначе он навсегда занимает слот keep-alive пула и сервер «задыхается»
//      (снежный ком таймаутов);
//    - повторять бездумно можно ТОЛЬКО чтение — если ответ записи потерялся
//      в сети, запрос на самом деле выполнился, и повтор испортит данные
//      (duplicate key, двойная выдача карты). SELECT повторяем до 5 раз,
//      запись — одна попытка: при обрыве маршрут вернёт 500, но состояние
//      БД останется целым. Атомарные guard'ы в маршрутах
//      (update ... where status='pending' returning) делают повторные
//      попытки клиента безопасными.

const url = process.env.DATABASE_URL;
const host = (() => {
  try {
    return new URL(url.replace(/^postgres(ql)?:\/\//, 'http://')).hostname;
  } catch {
    return '';
  }
})();
const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host);

// ---- парсер литерала text[] ("{A,B,\"C,1\"}") для postgres.js ----
function parseTextArray(v) {
  if (v === '{}' || v === '') return [];
  const inner = v.slice(1, -1);
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (inQ) {
      if (c === '\\') cur += inner[++i];
      else if (c === '"') inQ = false;
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

// ---- text[] сериализуется по-разному: массив для HTTP-драйвера,
// ---- кастомный тип для postgres.js (fetch_types:false не разбирает массивы)
let textArrayImpl = (value) => (Array.isArray(value) ? value : [value]);
export const textArray = (value) => textArrayImpl(value);

let query;

if (isLocal) {
  const internalLocal = postgres(url, {
    // postgres.js не понимает sslmode в строке подключения — выносим в опцию.
    ...(url.includes('sslmode=require') ? { ssl: { rejectUnauthorized: false } } : {}),
    prepare: false,
    fetch_types: false,
    types: {
      text_array: {
        to: 1009,
        from: [1009],
        serialize: (v) =>
          '{' +
          (Array.isArray(v) ? v : [v])
            .map((x) => '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"')
            .join(',') +
          '}',
        parse: parseTextArray,
      },
    },
  });
  query = internalLocal;
  textArrayImpl = (value) => internalLocal.types.text_array(Array.isArray(value) ? value : [value]);
} else {
  const driver = neon(url, { fetchConnectionCache: true });

  const QUERY_TIMEOUT_MS = Number(process.env.DB_QUERY_TIMEOUT_MS || 12000);
  const MAX_ATTEMPTS_READ = 5;
  // Записи по умолчанию — одна попытка (безопасность данных веб-маршрутов).
  // Идемпотентные пакетные инструменты (сидер) могут поднять через env.
  const MAX_ATTEMPTS_WRITE = Number(process.env.DB_WRITE_ATTEMPTS || 1);

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const toParameterized = (strings, values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i++) text += `$${i + 1}` + strings[i + 1];
    return [text, values];
  };

  const isPgError = (e) =>
    typeof e?.code === 'string' && e.code.length === 5 && /^[0-9A-Z]{5}$/.test(e.code);

  const isReadQuery = (strings) => /^\s*(select|with|show|explain)\b/i.test(strings[0]);

  const run = async (strings, values) => {
    const [text, params] = toParameterized(strings, values);
    const maxAttempts = isReadQuery(strings) ? MAX_ATTEMPTS_READ : MAX_ATTEMPTS_WRITE;
    let lastError;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), QUERY_TIMEOUT_MS);
      timer.unref?.();
      try {
        return await driver.query(text, params, { fetchOptions: { signal: ac.signal } });
      } catch (e) {
        lastError = e;
        if (isPgError(e) || attempt === maxAttempts - 1) throw e;
        // экспоненциальный бэкофф с джиттером: 400, 800, 1600, 3200 мс
        await sleep(Math.round(400 * 2 ** attempt * (0.7 + Math.random() * 0.6)));
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError;
  };

  query = (strings, ...values) => run(strings, values);
  // Совместимость: сидер завершается вызовом sql.end() — у HTTP-драйвера
  // закрывать нечего.
  query.end = () => Promise.resolve();
}

export default query;
