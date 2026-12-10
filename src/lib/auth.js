import crypto from 'crypto';

const SECRET = process.env.APP_SECRET || 'dev-secret-change-me';
const COOKIE = 'ep_session';

function sign(body) {
  return crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
}

export function createSession(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifySession(token) {
  if (!token) return null;
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = sign(body);
  // постоянное время сравнения, чтобы не раскрывать подпись по таймингам
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function getSession(req) {
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return verifySession(decodeURIComponent(v.join('=')));
  }
  return null;
}

// Возвращает {user, error, status}. roles — допустимые роли; null = достаточно быть авторизованным.
export function requireAuth(req, roles = null) {
  const user = getSession(req);
  if (!user) return { error: 'Требуется вход в систему', status: 401 };
  if (roles && !roles.includes(user.role)) {
    return { error: `Доступ запрещён: требуется роль ${roles.join(' или ')}`, status: 403, user };
  }
  return { user };
}

export const ROLES = {
  operator: 'Оператор бюро пропусков',
  guard: 'Охрана КПП',
  staff: 'Сотрудник кафедры',
};
