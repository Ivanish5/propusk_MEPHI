import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { journal } from '@/lib/core';

// Заявки на гостевой пропуск (R-06). Подаёт сотрудник кафедры, одобряет оператор.
export async function POST(req) {
  const { user, error, status } = requireAuth(req, ['staff', 'operator']);
  if (error) return NextResponse.json({ error }, { status });

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  const { guest_name, visit_date, building, host_name } = body || {};
  const errors = [];
  if (!guest_name || !String(guest_name).trim()) errors.push('guest_name обязателен');
  if (!visit_date || Number.isNaN(Date.parse(visit_date))) errors.push('visit_date обязательна и должна быть датой');
  if (!building || !String(building).trim()) errors.push('building обязателен');
  if (!host_name || !String(host_name).trim()) errors.push('host_name обязателен');
  if (errors.length) return NextResponse.json({ error: 'Заявка отклонена', details: errors }, { status: 400 });

  const [row] = await sql`
    insert into guest_requests (guest_name, visit_date, building, host_name, created_by)
    values (${String(guest_name).trim()}, ${String(visit_date).slice(0, 10)}, ${String(building).trim()},
            ${String(host_name).trim()}, ${user.username})
    returning *
  `;
  await journal(sql, {
    actor: user.username,
    action: 'guest_request',
    entity: 'guest_request',
    entityId: row.id,
    details: `гость ${row.guest_name}, дата ${row.visit_date}, корпус ${row.building}`,
  });
  return NextResponse.json({ request: row }, { status: 201 });
}

export async function GET(req) {
  const { user, error, status } = requireAuth(req, ['staff', 'operator']);
  if (error) return NextResponse.json({ error }, { status });
  const requests =
    user.role === 'operator'
      ? await sql`select * from guest_requests order by visit_date desc limit 200`
      : await sql`select * from guest_requests where created_by = ${user.username} order by visit_date desc limit 200`;
  return NextResponse.json({ requests });
}
