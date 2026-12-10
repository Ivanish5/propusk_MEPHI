import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { journal } from '@/lib/core';

export async function POST(req, { params }) {
  const { user, error, status } = requireAuth(req, ['operator']);
  if (error) {
    await journal(sql, { actor: user ? user.username : 'anon', action: 'access_denied', reason: error }).catch(() => {});
    return NextResponse.json({ error }, { status });
  }
  const [gr] = await sql`select * from guest_requests where id = ${params.id}`;
  if (!gr) return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });
  if (gr.status !== 'pending') {
    return NextResponse.json({ error: `Заявка уже в статусе "${gr.status}"` }, { status: 409 });
  }
  await sql`update guest_requests set status = 'rejected', decided_at = now() where id = ${gr.id}`;
  await journal(sql, {
    actor: user.username,
    action: 'guest_reject',
    entity: 'guest_request',
    entityId: gr.id,
    details: `гость ${gr.guest_name}, дата ${gr.visit_date}`,
  });
  return NextResponse.json({ ok: true, status: 'rejected' });
}
