import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { issueCard, journal } from '@/lib/core';

// Одобрение заявки: создаётся гостевая карта, действующая только в дату визита (R-06, AC-4)
export async function POST(req, { params }) {
  const { user, error, status } = requireAuth(req, ['operator']);
  if (error) {
    await journal(sql, { actor: user ? user.username : 'anon', action: 'access_denied', reason: error }).catch(() => {});
    return NextResponse.json({ error }, { status });
  }

  const [gr] = await sql`select * from guest_requests where id = ${params.id}`;
  if (!gr) return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });

  const baseUrl = `${req.nextUrl.protocol}//${req.headers.get('host')}`;

  // Профиль гостя идемпотентен: при обрыве сети после фактической вставки
  // повторный запрос получит ту же запись, а не упадёт с 500.
  let [person] = await sql`
    insert into persons (source, external_id, full_name, category, department, foundation_status, visit_date)
    values ('manual', ${'guest:' + gr.id}, ${gr.guest_name}, 'guest', ${'гость: ' + gr.building}, 'active', ${gr.visit_date})
    on conflict (source, external_id) do nothing
    returning *
  `;
  if (!person) {
    [person] = await sql`select * from persons where source = 'manual' and external_id = ${'guest:' + gr.id}`;
  }

  // Атомарный переход статуса: повторное/конкурентное одобрение отклоняется
  // с 409 ещё до выдачи второй карты.
  const [flipped] = await sql`
    update guest_requests
    set status = 'approved', decided_at = now()
    where id = ${gr.id} and status = 'pending'
    returning *
  `;
  if (!flipped) {
    return NextResponse.json({ error: `Заявка уже в статусе "${gr.status === 'pending' ? 'approved' : gr.status}"` }, { status: 409 });
  }
  const seq = await sql`select count(*)::int as n from cards where card_number like 'G-%'`;
  const cardNumber = `G-${String(seq[0].n + 1).padStart(5, '0')}`;
  const { card, skud } = await issueCard(sql, {
    personId: person.id,
    cardNumber,
    zones: [`guest:${gr.building}`],
    actor: user.username,
    baseUrl,
  });
  await sql`update guest_requests set card_id = ${card.id} where id = ${gr.id}`;
  await journal(sql, {
    actor: user.username,
    action: 'guest_approve',
    entity: 'guest_request',
    entityId: gr.id,
    reason: 'одобрение гостевого пропуска',
    details: `карта ${cardNumber}, действует ${gr.visit_date}; ответ СКУД: ${skud.status}`,
  });
  return NextResponse.json({ request: { ...gr, status: 'approved' }, card, skud_status: skud.status });
}
