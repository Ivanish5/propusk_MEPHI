'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const STATUS_BADGE = { pending: 'warn', approved: 'ok', rejected: 'bad' };
const STATUS_RU = { pending: 'на рассмотрении', approved: 'одобрена', rejected: 'отклонена' };

// Места посещения — единый список с зонами доступа (без общежитий: гости в них не ходят).
const BUILDINGS = ['кампус', 'корпус на Тульской', 'лабораторный корпус'];

// postgres.js отдаёт date как Date -> JSON сериализует в ISO со сдвигом часового пояса
export function fmtDate(v) {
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

export default function StaffPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [requests, setRequests] = useState([]);
  const [form, setForm] = useState({ guest_name: '', visit_date: '', building: '', host_name: '' });
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setUser(d.user);
        load();
      })
      .catch(() => router.replace('/login'));
  }, [router]);

  async function load() {
    const res = await fetch('/api/guests');
    if (res.ok) setRequests((await res.json()).requests);
  }

  function set(k) {
    return (e) => setForm({ ...form, [k]: e.target.value });
  }

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const res = await fetch('/api/guests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setMsg('Заявка подана и ожидает одобрения бюро пропусков.');
      setForm({ guest_name: '', visit_date: '', building: '', host_name: '' });
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      setErr(data.details ? `${data.error}\n${data.details.join('\n')}` : data.error || `HTTP ${res.status}`);
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">ЭП МИФИ · Заявка на гостевой пропуск</div>
        <div className="who">
          <span>{user?.full_name} (сотрудник кафедры)</span>
          <button onClick={logout}>Выйти</button>
        </div>
      </div>
      <div className="wrap">
        <div className="card">
          <h1 style={{ marginTop: 0 }}>Новая заявка (R-06)</h1>
          <form onSubmit={submit}>
            <label>ФИО гостя</label>
            <input style={{ width: '100%' }} value={form.guest_name} onChange={set('guest_name')} />
            <label>Дата визита</label>
            <input type="date" value={form.visit_date} onChange={set('visit_date')} />
            <label>Корпус (место визита)</label>
            <select style={{ width: '100%' }} value={form.building} onChange={set('building')}>
              <option value="">— выберите место визита —</option>
              {BUILDINGS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <label>Принимающий</label>
            <input style={{ width: '100%' }} value={form.host_name} onChange={set('host_name')} placeholder="ФИО сотрудника" />
            <div style={{ marginTop: 14 }}>
              <button className="btn">Подать заявку</button>
            </div>
          </form>
          {msg && <div className="msg ok">{msg}</div>}
          {err && <div className="msg err">{err}</div>}
        </div>
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Мои заявки</h2>
          <table>
            <thead>
              <tr><th>Гость</th><th>Дата визита</th><th>Корпус</th><th>Принимающий</th><th>Статус</th></tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>{r.guest_name}</td>
                  <td>{fmtDate(r.visit_date)}</td>
                  <td>{r.building}</td>
                  <td>{r.host_name}</td>
                  <td><span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_RU[r.status]}</span></td>
                </tr>
              ))}
              {requests.length === 0 && <tr><td colSpan="5" className="muted">Заявок пока нет</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
