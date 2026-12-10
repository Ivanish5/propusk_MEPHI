import { NextResponse } from 'next/server';
import sql from '@/lib/db';

// ============================================================
// ПРОГРАММНЫЙ ИНТЕРФЕЙС СКУД ПОДРЯДЧИКА (эмулятор внешней системы)
// В реальном проекте это endpoint на стороне подрядчика.
// Аутентификация — общим секретом в заголовке X-SKUD-Key.
// ============================================================

export async function POST(req) {
  const key = req.headers.get('x-skud-key');
  if (key !== (process.env.SKUD_API_KEY || 'dev-skud-key')) {
    return NextResponse.json({ result: 'error', error: 'AUTH_FAILED' }, { status: 401 });
  }
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ result: 'error', error: 'BAD_JSON' }, { status: 400 });
  }
  const { command_id, card_number, command_type } = body || {};
  if (!card_number || !['issue', 'block'].includes(command_type)) {
    return NextResponse.json({ result: 'error', error: 'BAD_COMMAND' }, { status: 400 });
  }

  // Контроллер СКУД: выдача неизвестной карты регистрирует её (первичная выдача),
  // а блокировка неизвестной карты отклоняется — такую команду надо разбирать вручную.
  const [known] = await sql`select card_number from skud_cards where card_number = ${String(card_number)}`;
  if (!known && command_type === 'block') {
    return NextResponse.json({
      result: 'rejected',
      error: 'CARD_UNKNOWN',
      command_id: command_id || null,
    });
  }

  const active = command_type === 'issue';
  if (known) {
    await sql`
      update skud_cards set active = ${active}, updated_at = now()
      where card_number = ${String(card_number)}
    `;
  } else {
    await sql`
      insert into skud_cards (card_number, active) values (${String(card_number)}, ${active})
    `;
  }
  return NextResponse.json({ result: 'confirmed', command_id: command_id || null });
}
