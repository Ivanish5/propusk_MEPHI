import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import sql from '@/lib/db';
import { createSession } from '@/lib/auth';
import { journal } from '@/lib/core';

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  const { username, password } = body || {};
  if (!username || !password) {
    return NextResponse.json({ error: 'Укажите имя пользователя и пароль' }, { status: 400 });
  }
  const [user] = await sql`select * from users where username = ${String(username).trim()}`;
  const ok = user && (await bcrypt.compare(String(password), user.password_hash));
  if (!ok) {
    await journal(sql, { actor: `anon:${username}`, action: 'auth_denied', reason: 'неверные учётные данные' }).catch(() => {});
    return NextResponse.json({ error: 'Неверное имя пользователя или пароль' }, { status: 401 });
  }
  const token = createSession({ username: user.username, role: user.role, full_name: user.full_name });
  await journal(sql, { actor: user.username, action: 'auth_login' }).catch(() => {});
  const res = NextResponse.json({
    user: { username: user.username, role: user.role, full_name: user.full_name },
  });
  res.cookies.set('ep_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}
