'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const TABS = [
  ['import', 'Импорт событий'],
  ['persons', 'Люди и карты'],
  ['guests', 'Гостевые заявки'],
  ['queue', 'Очередь СКУД'],
  ['discrepancies', 'Отчёт расхождений'],
  ['journal', 'Журнал'],
  ['skud', 'Состояние СКУД'],
];

const FOUNDATION_RU = {
  active: ['действует', 'ok'],
  expelled: ['отчислен', 'bad'],
  fired: ['уволен', 'bad'],
  graduated: ['выпуск', 'neutral'],
  on_leave: ['академический', 'warn'],
};
const CATEGORY_RU = { student: 'студент', employee: 'сотрудник', guest: 'гость' };

// postgres.js отдаёт date как Date -> JSON сериализует в ISO со сдвигом часового пояса
function fmtDate(v) {
  if (!v) return '—';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export default function OperatorPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState('import');

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setUser(d.user))
      .catch(() => router.replace('/login'));
  }, [router]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">ЭП МИФИ · Кабинет оператора бюро пропусков</div>
        <div className="who">
          <span>{user?.full_name} (оператор)</span>
          <button onClick={logout}>Выйти</button>
        </div>
      </div>
      <div className="wrap">
        <div className="tabs">
          {TABS.map(([id, name]) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{name}</button>
          ))}
        </div>
        {tab === 'import' && <ImportTab />}
        {tab === 'persons' && <PersonsTab />}
        {tab === 'guests' && <GuestsTab />}
        {tab === 'queue' && <QueueTab />}
        {tab === 'discrepancies' && <DiscrepanciesTab />}
        {tab === 'journal' && <JournalTab />}
        {tab === 'skud' && <SkudTab />}
        <RequirementsLegend />
        <div className="footer-note">ЭП МИФИ · версия 1.0.0 · каждая вкладка реализует конкретное требование ТЗ — см. реестр выше</div>
      </div>
    </>
  );
}

// ---------- Реестр требований ТЗ: как каждое реализовано в интерфейсе ----------
const REQUIREMENTS = [
  ['R-01', 'События кадровой системы (приём / увольнение / перевод) автоматически меняют статус пропуска', 'вкладка «Импорт событий»'],
  ['R-02', 'События учебной системы (зачисление / отчисление / выпуск / академический отпуск)', 'вкладка «Импорт событий»'],
  ['R-03', 'При утрате основания пропуск блокируется автоматически, команда блокировки уходит в СКУД, действие попадает в журнал', '«Импорт», «Очередь СКУД», «Журнал»'],
  ['R-04', 'Основание пропуска проверяется на каждом проходе: уволенному / отчисленному — отказ даже если карта физически работает', 'страница КПП'],
  ['R-05', 'Профили доступа по зонам; оператор может менять состав зон карты', '«Люди и карты» — редактор карты по клику на строку'],
  ['R-06', 'Пропуск гостя оформляется по заявке сотрудника', '«Гостевые заявки» + страница сотрудника (/staff)'],
  ['R-08', 'Сверка состояния пропусков ЭП ↔ СКУД с отчётом о расхождениях', 'вкладка «Отчёт расхождений»'],
  ['R-09', 'Журналирование всех действий с пропусками: кто, что, когда и почему', 'вкладка «Журнал»'],
  ['R-10', 'Рабочее место контролёра КПП: проверка пропусков без права изменений', 'страница КПП'],
  ['AC-2', 'Целостность пакета: если хотя бы одна строка невалидна — отклоняется весь пакет, ни одно событие не применяется', 'вкладка «Импорт событий»'],
  ['AC-4', 'Гостевой пропуск действует только в дату визита; на следующий день карта блокируется автоматически', '«Гостевые заявки», страница КПП'],
  ['NFR-02', 'Команды в СКУД повторяются при сбоях, пока не получено подтверждение', 'вкладка «Очередь СКУД»'],
  ['NFR-03', 'Попытки действий без прав (в т.ч. анонимные) фиксируются в журнале', 'вкладка «Журнал»'],
];

function RequirementsLegend() {
  return (
    <details className="card" style={{ marginTop: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
        Реестр требований ТЗ — что и где реализовано (R-01–R-10, AC, NFR)
      </summary>
      <table style={{ marginTop: 10 }}>
        <thead>
          <tr><th style={{ width: 70 }}>Код</th><th>Суть требования</th><th style={{ width: 260 }}>Где смотреть в системе</th></tr>
        </thead>
        <tbody>
          {REQUIREMENTS.map(([code, text, where]) => (
            <tr key={code}>
              <td><b>{code}</b></td>
              <td>{text}</td>
              <td className="muted">{where}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

// ---------- Импорт событий (R-01, R-02) ----------
function ImportTab() {
  const [source, setSource] = useState('hr');
  const [text, setText] = useState(EXAMPLE_HR);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => setText(source === 'hr' ? EXAMPLE_HR : EXAMPLE_STUDY), [source]);

  async function submit() {
    setMsg(null);
    setErr(null);
    let events;
    try {
      const parsed = JSON.parse(text);
      // принимаем и голый массив, и объект выгрузки с полем events
      events = Array.isArray(parsed) ? parsed : parsed?.events;
      if (!Array.isArray(events)) throw new Error('нужен массив событий или объект с полем events');
    } catch (e) {
      setErr(`JSON не разобран: ${e.message}`);
      return;
    }
    const res = await fetch('/api/events/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, events }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setMsg(`Принято событий: ${data.imported}, заблокировано карт: ${data.blocked_cards}`);
    } else {
      setErr(data.details ? `${data.error}\n${data.details.join('\n')}` : data.error || `HTTP ${res.status}`);
    }
  }

  // Загрузка файла-выгрузки с компьютера: JSON вставляется как есть, CSV разбирается в JSON.
  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setMsg(null);
    setErr(null);
    const content = await f.text();
    if (/\.csv$/i.test(f.name)) {
      try {
        const events = parseCsv(content);
        if (!events.length) throw new Error('нет строк с данными');
        setText(JSON.stringify(events, null, 2));
        setMsg(`Файл ${f.name} разобран: ${events.length} событий — проверьте поле и нажмите «Загрузить пакет»`);
      } catch (ex) {
        setErr(`CSV не разобран: ${ex.message}`);
      }
    } else {
      setText(content);
      setMsg(`Файл ${f.name} загружен в поле — проверьте содержимое и нажмите «Загрузить пакет»`);
    }
    e.target.value = '';
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Загрузка событий из учётных систем</h2>
      <p className="muted">
        Сюда принимаются выгрузки кадровой (R-01) и учебной (R-02) систем. При утрате основания
        (увольнение, отчисление, выпуск) пропуск блокируется автоматически, команда уходит в СКУД (R-03).
        Невалидный пакет отклоняется целиком (AC-2). Пакет можно вставить текстом или загрузить
        файлом (JSON или CSV) с компьютера.
      </p>
      <label>Источник</label>
      <select value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="hr">Кадровая система (приём / увольнение / перевод)</option>
        <option value="study">Учебная система (зачисление / отчисление / выпуск / академ)</option>
      </select>
      <label>Файл выгрузки</label>
      <div className="file-row">
        <input type="file" accept=".json,.csv" onChange={onFile} />
        <span className="muted" style={{ fontSize: 12.5 }}>JSON-массив или CSV с колонками external_id;full_name;event_type;date;department</span>
      </div>
      <label style={{ marginTop: 10 }}>События (JSON-массив)</label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      <div style={{ marginTop: 10 }}>
        <button className="btn" onClick={submit}>Загрузить пакет</button>
      </div>
      {msg && <div className="msg ok">{msg}</div>}
      {err && <div className="msg err">{err}</div>}
    </div>
  );
}

// Разбор CSV-выгрузки: разделитель «;» или «,», колонки в произвольном регистре.
function parseCsv(content) {
  const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error('нужна строка заголовка и хотя бы одна строка данных');
  const delim = lines[0].includes(';') ? ';' : ',';
  const head = lines[0].split(delim).map((h) => h.trim().toLowerCase().replace(/^﻿/, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split(delim).map((c) => c.trim());
    const o = {};
    head.forEach((h, i) => { o[h] = cols[i] ?? ''; });
    return {
      external_id: o.external_id || o.id || '',
      full_name: o.full_name || o.fio || o.name || '',
      event_type: o.event_type || o.type || '',
      date: o.date || '',
      department: o.department || o.dept || '',
    };
  }).filter((e) => e.external_id || e.full_name);
}

const EXAMPLE_HR = `[
  {"external_id": "emp-002", "full_name": "Петрова Анна Сергеевна", "event_type": "fired", "date": "2026-12-09", "department": "Кафедра №71"}
]`;

const EXAMPLE_STUDY = `[
  {"external_id": "stu-003", "full_name": "Сидорова Мария Ивановна", "event_type": "expelled", "date": "2026-12-09", "department": "Б23-201"}
]`;

// ---------- Люди и карты ----------
// Доступные зоны для профиля карты (R-05). кампус — основная территория, зона по умолчанию для всех.
const ZONES = ['кампус', 'корпус на Тульской', 'лабораторный корпус', 'общежитие 1', 'общежитие 2', 'общежитие 3', 'общежитие 4'];

function avatarSrc(p) {
  return p.photo_url || `/api/avatar?seed=${encodeURIComponent(p.id || p.full_name)}&name=${encodeURIComponent(p.full_name)}`;
}

function PersonsTab() {
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const load = () => fetch('/api/persons').then((r) => r.ok && r.json()).then((d) => d && setRows(d.persons));
  useEffect(() => { load(); }, []);
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Люди и карты</h2>
      <p className="muted">Нажмите на строку с картой, чтобы открыть редактор: профиль зон (R-05), блокировка и разблокировка.</p>
      <table>
        <thead>
          <tr><th></th><th>ФИО</th><th>Категория</th><th>Подразделение</th><th>Основание</th><th>Карта</th><th>Статус карты</th><th>Зоны</th></tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className={p.card_id ? 'clickable' : ''} onClick={() => p.card_id && setEditing(p)}>
              <td><img className="avatar" src={avatarSrc(p)} alt="" /></td>
              <td>{p.full_name}</td>
              <td>{CATEGORY_RU[p.category]}</td>
              <td>{p.department || '—'}</td>
              <td><span className={`badge ${FOUNDATION_RU[p.foundation_status]?.[1]}`}>{FOUNDATION_RU[p.foundation_status]?.[0]}</span></td>
              <td>{p.card_number || '—'}</td>
              <td>
                {p.card_status
                  ? <span className={`badge ${p.card_status === 'active' ? 'ok' : 'bad'}`}>{p.card_status === 'active' ? 'действует' : 'заблокирована'}</span>
                  : '—'}
              </td>
              <td>{p.zones?.join(', ') || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing && <CardEditor person={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

// Модальный редактор карты: зоны (R-05), блокировка/разблокировка с командой в СКУД (R-03).
function CardEditor({ person, onClose, onSaved }) {
  const [zones, setZones] = useState(person.zones || []);
  const [status, setStatus] = useState(person.card_status || 'active');
  const [reason, setReason] = useState(person.block_reason || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  function toggleZone(z) {
    setZones((cur) => (cur.includes(z) ? cur.filter((x) => x !== z) : [...cur, z]));
  }

  async function save() {
    setBusy(true);
    setErr(null);
    const res = await fetch(`/api/cards/${person.card_id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zones, status, block_reason: reason }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) onSaved();
    else setErr(data.error || `HTTP ${res.status}`);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Карта {person.card_number}</h3>
        <div className="person-head">
          <img className="avatar lg" src={avatarSrc(person)} alt="" />
          <div className="meta">
            <div><strong>{person.full_name}</strong></div>
            <div>{CATEGORY_RU[person.category]}{person.department ? ` · ${person.department}` : ''}</div>
            <div>Основание: {FOUNDATION_RU[person.foundation_status]?.[0] || person.foundation_status}</div>
          </div>
        </div>
        <div className="form-row">
          <label>Зоны доступа (R-05)</label>
          <div className="zone-list">
            {ZONES.map((z) => (
              <span key={z} className={`zone-chip ${zones.includes(z) ? 'on' : ''}`} onClick={() => toggleZone(z)}>{z}</span>
            ))}
          </div>
        </div>
        <div className="form-row">
          <label>Статус карты</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">действует</option>
            <option value="blocked">заблокирована</option>
          </select>
        </div>
        <div className="form-row">
          <label>Основание (при блокировке/разблокировке попадёт в журнал)</label>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="например: утрата основания / восстановление" style={{ width: '100%' }} />
        </div>
        {err && <div className="msg err">{err}</div>}
        <div className="modal-actions">
          <button className="btn" onClick={save} disabled={busy}>{busy ? 'Сохранение…' : 'Сохранить'}</button>
          <button className="btn secondary" onClick={onClose}>Отмена</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Гостевые заявки (R-06) ----------
function GuestsTab() {
  const [rows, setRows] = useState([]);
  const load = () => fetch('/api/guests').then((r) => r.ok && r.json()).then((d) => d && setRows(d.requests));
  useEffect(() => { load(); }, []);

  async function decide(id, action) {
    await fetch(`/api/guests/${id}/${action}`, { method: 'POST' });
    load();
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Заявки на гостевые пропуска</h2>
      <table>
        <thead>
          <tr><th>Гость</th><th>Дата визита</th><th>Корпус</th><th>Принимающий</th><th>Подал</th><th>Статус</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.guest_name}</td>
              <td>{fmtDate(r.visit_date)}</td>
              <td>{r.building}</td>
              <td>{r.host_name}</td>
              <td>{r.created_by}</td>
              <td><span className={`badge ${{ pending: 'warn', approved: 'ok', rejected: 'bad' }[r.status]}`}>{{ pending: 'ожидает', approved: 'одобрена', rejected: 'отклонена' }[r.status]}</span></td>
              <td>
                {r.status === 'pending' && (
                  <>
                    <button className="btn small" onClick={() => decide(r.id, 'approve')}>Одобрить</button>{' '}
                    <button className="btn small secondary" onClick={() => decide(r.id, 'reject')}>Отклонить</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">При одобрении создаётся карта G-XXXXX, действующая только в дату визита (AC-4).</p>
    </div>
  );
}

// ---------- Очередь команд СКУД (R-03, NFR-02) ----------
function QueueTab() {
  const [rows, setRows] = useState([]);
  const load = () => fetch('/api/queue').then((r) => r.ok && r.json()).then((d) => d && setRows(d.commands));
  useEffect(() => { load(); }, []);

  async function retry() {
    await fetch('/api/queue', { method: 'POST' });
    load();
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Очередь команд в СКУД</h2>
      <button className="btn secondary" onClick={retry}>Повторить неподтверждённые</button>
      <table style={{ marginTop: 10 }}>
        <thead>
          <tr><th>Когда</th><th>Карта</th><th>Владелец</th><th>Команда</th><th>Статус</th><th>Попыток</th><th>Ответ СКУД</th></tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td>{new Date(c.created_at).toLocaleString('ru-RU')}</td>
              <td>{c.card_number}</td>
              <td>{c.full_name}</td>
              <td>{{ issue: 'выдача', block: 'блокировка' }[c.command_type]}</td>
              <td><span className={`badge ${{ confirmed: 'ok', failed: 'bad', pending: 'warn' }[c.status]}`}>{{ confirmed: 'подтверждена', failed: 'ошибка', pending: 'в очереди' }[c.status]}</span></td>
              <td>{c.attempts}</td>
              <td className="muted">{c.last_response || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Отчёт расхождений (R-08) ----------
function DiscrepanciesTab() {
  const [data, setData] = useState(null);
  useEffect(() => {
    fetch('/api/discrepancies').then((r) => r.ok && r.json()).then(setData);
  }, []);
  if (!data) return <div className="card muted">Загрузка…</div>;
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Отчёт расхождений (R-08)</h2>
      <p className="muted">Найдено расхождений: {data.total}. Сформирован {new Date(data.generated_at).toLocaleString('ru-RU')}.</p>
      <h2>Карты без действующего основания</h2>
      <table>
        <thead>
          <tr><th>Карта</th><th>Владелец</th><th>Категория</th><th>Основание</th><th>ЭП</th><th>СКУД</th><th>Причина блокировки</th></tr>
        </thead>
        <tbody>
          {data.no_foundation.map((r) => (
            <tr key={r.card_number}>
              <td>{r.card_number}</td>
              <td>{r.full_name}</td>
              <td>{CATEGORY_RU[r.category]}</td>
              <td><span className={`badge ${FOUNDATION_RU[r.foundation_status]?.[1]}`}>{FOUNDATION_RU[r.foundation_status]?.[0]}</span></td>
              <td><span className={`badge ${r.ep_status === 'active' ? 'ok' : 'bad'}`}>{r.ep_status}</span></td>
              <td>{r.skud_active === null ? <span className="badge warn">нет данных</span> : <span className={`badge ${r.skud_active ? 'ok' : 'bad'}`}>{r.skud_active ? 'активна' : 'заблокирована'}</span>}</td>
              <td className="muted">{r.block_reason || '—'}</td>
            </tr>
          ))}
          {data.no_foundation.length === 0 && <tr><td colSpan="7" className="muted">Расхождений не найдено</td></tr>}
        </tbody>
      </table>
      <h2>Карты только в СКУД (неизвестны ЭП)</h2>
      <table>
        <thead>
          <tr><th>Карта</th><th>Статус в СКУД</th><th>Обновлено</th></tr>
        </thead>
        <tbody>
          {data.skud_only.map((r) => (
            <tr key={r.card_number}>
              <td>{r.card_number}</td>
              <td><span className={`badge ${r.active ? 'ok' : 'bad'}`}>{r.active ? 'активна' : 'заблокирована'}</span></td>
              <td>{new Date(r.updated_at).toLocaleString('ru-RU')}</td>
            </tr>
          ))}
          {data.skud_only.length === 0 && <tr><td colSpan="3" className="muted">Расхождений не найдено</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Журнал (R-09) ----------
function JournalTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    fetch('/api/journal').then((r) => r.ok && r.json()).then((d) => d && setRows(d.journal));
  }, []);
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Журнал действий с пропусками (R-09)</h2>
      <table>
        <thead>
          <tr><th>Время</th><th>Актор</th><th>Действие</th><th>Объект</th><th>Основание</th><th>Детали</th></tr>
        </thead>
        <tbody>
          {rows.map((j) => (
            <tr key={j.id}>
              <td>{new Date(j.at).toLocaleString('ru-RU')}</td>
              <td>{j.actor}</td>
              <td><code>{j.action}</code></td>
              <td className="muted">{[j.entity, j.entity_id].filter(Boolean).join(' / ') || '—'}</td>
              <td>{j.reason || '—'}</td>
              <td className="muted">{j.details || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Состояние СКУД (прозрачность демо) ----------
function SkudTab() {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    fetch('/api/skud/state').then((r) => r.ok && r.json()).then((d) => d && setRows(d.skud_cards));
  }, []);
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Состояние карт на стороне эмулятора СКУД</h2>
      <table>
        <thead>
          <tr><th>Карта</th><th>Статус</th><th>Обновлено</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.card_number}>
              <td>{r.card_number}</td>
              <td><span className={`badge ${r.active ? 'ok' : 'bad'}`}>{r.active ? 'активна' : 'заблокирована'}</span></td>
              <td>{new Date(r.updated_at).toLocaleString('ru-RU')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
