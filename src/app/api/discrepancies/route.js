import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';

// Отчёт расхождений (R-08): активные карты без действующего основания.
// Проверяем обе стороны: учёт ЭП и состояние карт в СКУД.
export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });

  // 1. Карта активна в ЭП, но основание утрачено (или блокировка не подтверждена СКУД)
  const noFoundation = await sql`
    select c.card_number, p.full_name, p.category, p.foundation_status, c.status as ep_status,
           sk.active as skud_active, c.block_reason
    from cards c
    join persons p on p.id = c.person_id
    left join skud_cards sk on sk.card_number = c.card_number
    where (c.status = 'active' and p.foundation_status <> 'active')
       or (c.status = 'blocked' and (sk.card_number is null or sk.active = true))
    order by c.card_number
  `;

  // 2. Карта есть в СКУД, но неизвестна в ЭП (зависший пропуск на стороне подрядчика)
  const skudOnly = await sql`
    select sk.card_number, sk.active, sk.updated_at
    from skud_cards sk
    left join cards c on c.card_number = sk.card_number
    where c.id is null
    order by sk.card_number
  `;

  // 3. Гостевые пропуска с истекшим сроком, которые почему-то ещё активны
  const expiredGuests = await sql`
    select c.card_number, p.full_name, p.visit_date, c.status as ep_status, sk.active as skud_active
    from cards c
    join persons p on p.id = c.person_id
    left join skud_cards sk on sk.card_number = c.card_number
    where p.category = 'guest' and p.visit_date < current_date and c.status = 'active'
    order by p.visit_date
  `;

  return NextResponse.json({
    generated_at: new Date().toISOString(),
    no_foundation: noFoundation,
    skud_only: skudOnly,
    expired_guests: expiredGuests,
    total: noFoundation.length + skudOnly.length + expiredGuests.length,
  });
}
