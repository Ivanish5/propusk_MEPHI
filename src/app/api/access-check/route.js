import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { evaluateAccess, journal } from '@/lib/core';

// Проверка карты на турникете (рабочее место КПП, R-10). Только чтение.
// Параметр at — тестовый крючок: дата проверки в формате YYYY-MM-DD (по умолчанию сегодня).
export async function POST(req) {
  const { user, error, status } = requireAuth(req, ['guard', 'operator']);
  if (error) {
    // фиксируем попытку обращения без прав (NFR-03)
    await journal(sql, { actor: user ? user.username : 'anon', action: 'access_check_denied', reason: error }).catch(() => {});
    return NextResponse.json({ error }, { status });
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  const cardNumber = body?.card_number;
  if (!cardNumber || !String(cardNumber).trim()) {
    return NextResponse.json({ error: 'card_number обязателен' }, { status: 400 });
  }
  const at = body?.at && !Number.isNaN(Date.parse(body.at)) ? String(body.at).slice(0, 10) : null;
  const baseUrl = `${req.nextUrl.protocol}//${req.headers.get('host')}`;
  const result = await evaluateAccess(sql, String(cardNumber).trim(), at, baseUrl);
  // каждое обращение к карточке фиксируется в журнале (NFR-03)
  await journal(sql, {
    actor: user.username,
    action: 'access_check',
    entity: 'card',
    entityId: cardNumber,
    reason: result.allow ? 'доступ разрешён' : `отказ: ${result.reason}`,
  }).catch(() => {});
  return NextResponse.json(result);
}
