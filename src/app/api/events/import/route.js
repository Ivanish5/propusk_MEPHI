import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { applyEvent, validateEvent, journal } from '@/lib/core';

// Импорт событий из кадровой/учебной системы (R-01, R-02).
// Пакетная валидация: если хотя бы одна строка невалидна — весь пакет отклоняется (AC-2).
export async function POST(req) {
  const { user, error, status } = requireAuth(req, ['operator']);
  if (error) {
    // фиксируем попытку действия без прав (NFR-03, AC-6)
    await journal(sql, { actor: user ? user.username : 'anon', action: 'access_denied', reason: error }).catch(() => {});
    return NextResponse.json({ error }, { status });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  const { source, events } = body || {};
  if (!['hr', 'study'].includes(source)) {
    return NextResponse.json({ error: 'source должен быть "hr" или "study"' }, { status: 400 });
  }
  if (!Array.isArray(events) || events.length === 0) {
    return NextResponse.json({ error: 'events — непустой массив' }, { status: 400 });
  }
  if (events.length > 500) {
    return NextResponse.json({ error: 'Не более 500 событий за один пакет' }, { status: 400 });
  }

  const allErrors = [];
  events.forEach((ev, i) => {
    for (const e of validateEvent(ev, source)) allErrors.push(`Событие ${i + 1}: ${e}`);
  });
  if (allErrors.length > 0) {
    return NextResponse.json({ error: 'Пакет отклонён', details: allErrors }, { status: 400 });
  }

  const baseUrl = `${req.nextUrl.protocol}//${req.headers.get('host')}`;
  const results = [];
  // обрабатываем по порядку: у каждого лица применяется последнее событие пакета
  for (const ev of events) {
    results.push(await applyEvent(sql, ev, source, baseUrl));
  }
  const blocked = results.reduce((n, r) => n + r.blocked.length, 0);
  await journal(sql, {
    actor: user.username,
    action: 'import_events',
    reason: `источник ${source}`,
    details: `принято событий: ${events.length}, заблокировано карт: ${blocked}`,
  });

  return NextResponse.json({
    imported: events.length,
    blocked_cards: blocked,
    results: results.map((r) => ({
      external_id: r.person.external_id,
      full_name: r.person.full_name,
      foundation_status: r.person.foundation_status,
      blocked_cards: r.blocked.length,
    })),
  });
}
