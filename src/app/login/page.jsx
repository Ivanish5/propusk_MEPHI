'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

const HOME_BY_ROLE = { operator: '/operator', guard: '/kpp', staff: '/staff' };

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    setBusy(false);
    if (res.ok) {
      const data = await res.json();
      router.replace(HOME_BY_ROLE[data.user.role] || '/login');
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error || `Ошибка входа (HTTP ${res.status})`);
    }
  }

  return (
    <div className="login-box">
      <div className="card">
        <h1 style={{ marginTop: 0 }}>Электронный пропуск МИФИ</h1>
        <p className="muted">Вход в систему (демонстрационный стенд)</p>
        <form onSubmit={submit}>
          <label>Имя пользователя</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          <label>Пароль</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          <div style={{ marginTop: 16 }}>
            <button className="btn" disabled={busy}>{busy ? 'Вход…' : 'Войти'}</button>
          </div>
        </form>
        {error && <div className="msg err">{error}</div>}
        <div className="demo-accounts">
          Демо-аккаунты (вместо единого входа, C-03):<br />
          оператор бюро — <code>operator / operator123</code><br />
          охрана КПП — <code>guard / guard123</code><br />
          сотрудник кафедры — <code>staff / staff123</code>
        </div>
      </div>
      <div className="footer-note">ЭП МИФИ · версия 1.0.0 · учебный стенд (Supabase + Vercel)</div>
    </div>
  );
}
