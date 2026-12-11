'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

const RU_CATEGORY = { student: 'студент', employee: 'сотрудник', guest: 'гость' };
const RU_REASONS = {
  CARD_NOT_FOUND: 'карта не найдена в системе',
  CARD_BLOCKED: 'карта заблокирована',
  NO_FOUNDATION: 'основание пропуска утрачено',
  GUEST_EXPIRED: 'срок гостевого пропуска истёк',
  SKUD_UNKNOWN: 'карта не известна СКУД',
  SKUD_INACTIVE: 'карта заблокирована в СКУД',
};

export default function KppPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [cardNumber, setCardNumber] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setUser(d.user))
      .catch(() => router.replace('/login'));
  }, [router]);

  async function check(e) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setError(null);
    const res = await fetch('/api/access-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ card_number: cardNumber.trim() }),
    });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setResult(data);
    } else {
      setError(data.error || `HTTP ${res.status}`);
    }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  }

  return (
    <>
      <div className="topbar">
        <div className="brand">ЭП МИФИ · Рабочее место КПП</div>
        <div className="who">
          <span>{user?.full_name} (охрана КПП)</span>
          <button onClick={logout}>Выйти</button>
        </div>
      </div>
      <div className="wrap">
        <div className="card">
          <h1 style={{ marginTop: 0 }}>Проверка пропуска</h1>
          <p className="muted">Введите номер карты. Просмотр статуса — только чтение (R-10, NFR-03).</p>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Отказ возможен, если: карта заблокирована; основание пропуска утрачено — увольнение,
            отчисление, выпуск (R-04); гостевой пропуск действует на другую дату (AC-4); карта не
            известна или заблокирована в СКУД (R-08).
          </p>
          <form onSubmit={check} className="kpp-input">
            <input
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              placeholder="Номер карты, например 100001"
              autoFocus
            />
            <button className="btn" disabled={busy || !cardNumber.trim()}>{busy ? 'Проверка…' : 'Проверить'}</button>
          </form>
          {error && <div className="msg err">{error}</div>}
          {result && (
            <div className="kpp-result">
              {result.person && (
                <img
                  src={result.person.photo_url || `/api/avatar?seed=${encodeURIComponent(result.card_number)}&name=${encodeURIComponent(result.person.full_name)}`}
                  width="128" height="128" alt="фото"
                />
              )}
              <div>
                <span className={`verdict ${result.allow ? 'allow' : 'deny'}`}>
                  {result.allow ? 'ДОСТУП РАЗРЕШЁН' : 'ДОСТУП ЗАПРЕЩЁН'}
                </span>
                <h2>{result.person?.full_name || `Карта ${result.card_number}`}</h2>
                <table>
                  <tbody>
                    {result.person && (
                      <>
                        <tr><th>Категория</th><td>{RU_CATEGORY[result.person.category] || result.person.category}</td></tr>
                        <tr><th>Подразделение</th><td>{result.person.department || '—'}</td></tr>
                      </>
                    )}
                    {result.person?.visit_date && (
                      <tr><th>Дата визита</th><td>{result.person.visit_date}</td></tr>
                    )}
                    <tr><th>Причина</th><td>{RU_REASONS[result.reason] || result.reason}</td></tr>
                    {result.block_reason && (
                      <tr><th>Основание блокировки</th><td>{result.block_reason}</td></tr>
                    )}
                    {result.zones && (
                      <tr><th>Зоны</th><td>{result.zones.join(', ')}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        <div className="footer-note">Каждая проверка фиксируется в журнале действий (R-09, NFR-03)</div>
      </div>
    </>
  );
}
