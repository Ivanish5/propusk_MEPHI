import { NextResponse } from 'next/server';
import sql, { textArray } from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { journal, blockCard, queueSkudCommand } from '@/lib/core';

// Редактирование карты оператором: профиль зон (R-05), блокировка/разблокировка.
// Каждое изменение фиксируется в журнале (R-09), статус синхронизируется с СКУД (R-03).
export async function PUT(req, { params }) {
  const { user, error, status } = requireAuth(req, ['operator']);
  if (error) {
    await journal(sql, { actor: user ? user.username : 'anon', action: 'access_denied', reason: error }).catch(() => {});
    return NextResponse.json({ error }, { status });
  }

  const [card] = await sql`select * from cards where id = ${params.id}`;
  if (!card) return NextResponse.json({ error: 'Карта не найдена' }, { status: 404 });

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }

  const baseUrl = `${req.nextUrl.protocol}//${req.headers.get('host')}`;
  const changes = [];

  // --- Профиль зон доступа (R-05) ---
  if (body.zones !== undefined) {
    if (!Array.isArray(body.zones) || body.zones.some((z) => typeof z !== 'string' || z.length > 50)) {
      return NextResponse.json({ error: 'zones — массив строк до 50 символов' }, { status: 400 });
    }
    const zones = [...new Set(body.zones.map((z) => z.trim()).filter(Boolean))];
    await sql`update cards set zones = ${textArray(zones)} where id = ${card.id}`;
    changes.push(`зоны: ${zones.join(', ') || '—'}`);
  }

  // --- Блокировка / разблокировка ---
  if (body.status !== undefined && body.status !== card.status) {
    if (body.status === 'blocked') {
      const reason = String(body.block_reason || 'заблокировано оператором').slice(0, 200);
      await blockCard(sql, { card, reason, actor: user.username, baseUrl });
      changes.push('заблокирована');
    } else if (body.status === 'active') {
      await sql`update cards set status = 'active', block_reason = null, blocked_at = null where id = ${card.id}`;
      const updated = { ...card, status: 'active' };
      const skud = await queueSkudCommand(sql, updated, 'issue', baseUrl);
      await journal(sql, {
        actor: user.username,
        action: 'unblock',
        entity: 'card',
        entityId: card.id,
        reason: String(body.block_reason || 'разблокирована оператором').slice(0, 200),
        details: `карта ${card.card_number}; ответ СКУД: ${skud.status}`,
      });
      changes.push('разблокирована');
    } else {
      return NextResponse.json({ error: 'status: active | blocked' }, { status: 400 });
    }
  }

  if (changes.length === 0) {
    return NextResponse.json({ error: 'Нечего изменять (передайте zones и/или status)' }, { status: 400 });
  }

  const [updated] = await sql`select * from cards where id = ${card.id}`;
  return NextResponse.json({ card: updated, changes });
}
