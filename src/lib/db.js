import postgres from 'postgres';

// postgres.js не понимает параметр sslmode в строке подключения (обрыв TLS
// на Neon/Supabase), поэтому выносим его в опцию ssl и чистим URL.
function normalize(url) {
  const u = new URL(url);
  const needSsl = ['require', 'verify-ca', 'verify-full'].includes(u.searchParams.get('sslmode'));
  u.search = '';
  return [u.toString(), needSsl ? { ssl: { rejectUnauthorized: false } } : {}];
}

const [url, opts] = normalize(process.env.DATABASE_URL);

// Парсер литерала массива PostgreSQL ("{A,B,\"C,1\"}") — fetch_types:false
// отключает встроенный разбор text[], возвращая сырой текст.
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

// Параметры подключения под облачный PostgreSQL (Neon/Supabase):
// - prepare: false — обязательно для пулеров соединений (transaction mode);
// - fetch_types: false — не запрашивать каталог типов после подключения:
//   на Neon служебный запрос каталога оставляет соединение в битом
//   состоянии — следующие запросы висят ~20 с и обрываются ECONNRESET;
// - max_lifetime / idle_timeout — не держать соединения дольше 60 с:
//   прокси облачных БД периодически убивает долгоживущие коннекты.
const internalOptions = {
  prepare: false,
  fetch_types: false,
  max_lifetime: 60,
  idle_timeout: 20,
  max: 10,
  debug: process.env.DB_DEBUG ? console.log : undefined,
  types: {
    // text[] (OID 1009) — зоны доступа карт (cards.zones).
    // serialize: fetch_types:false оставляет typeArrayMap пустым, поэтому
    // JS-массив в параметре превратился бы в строку — сериализуем сами.
    text_array: {
      to: 1009,
      from: [1009],
      serialize: (v) => '{' + (Array.isArray(v) ? v : [v]).map((x) => '"' + String(x).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}',
      parse: parseTextArray,
    },
  },
  ...opts,
};

let internal = postgres(url, internalOptions);
const createPool = () => postgres(url, internalOptions);

// Явная типизация text[] для параметров: sql`... values (${textArray(zones)})`
export const textArray = (value) => internal.types.text_array(value);

// Прокси-блок ECONNRESET: если прокси БД всё же убил соединение из пула,
// повторяем запрос на свежем коннекте (до 2 раз). QUERY_TIMEOUT ловит и
// безмолвные зависания (пакеты уходят в мёртвый сокет без RST) — тогда
// пересоздаём весь пул, чтобы не утекали занятые слоты. SQL-ошибки
// пробрасываются как есть.
const RETRYABLE = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'CONNECTION_CLOSED', 'CONNECTION_ENDED', 'CONNECTION_DESTROYED', 'QUERY_TIMEOUT']);
const QUERY_TIMEOUT_MS = 15000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runWithTimeout(q) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`Query timeout after ${QUERY_TIMEOUT_MS}ms`), { code: 'QUERY_TIMEOUT' })), QUERY_TIMEOUT_MS);
    timer.unref?.();
  });
  q.catch(() => {}); // гасим поздний reject, если победил таймаут
  return Promise.race([q, timeout]).finally(() => clearTimeout(timer));
}

async function query(strings, ...args) {
  for (let attempt = 0; ; attempt++) {
    const pool = internal;
    try {
      return await runWithTimeout(pool(strings, ...args));
    } catch (e) {
      if (attempt >= 2 || !RETRYABLE.has(e?.code)) throw e;
      if (e.code === 'QUERY_TIMEOUT' && internal === pool) {
        internal = createPool();
        pool.end({ timeout: 2 }).catch(() => {});
      }
      await sleep(200 * (attempt + 1));
    }
  }
}

// Совместимость с postgres.js: tagged-шаблон используется во всех маршрутах.
query.end = (...args) => internal.end(...args);

export default query;
