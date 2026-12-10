import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';
import { processSkudCommand, journal } from '@/lib/core';

// Очередь команд в СКУД (R-03, NFR-02): просмотр и повтор неподтверждённых команд.
export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const rows = await sql`
    select sc.*, c.card_number, p.full_name
    from skud_commands sc
    join cards c on c.id = sc.card_id
    join persons p on p.id = c.person_id
    order by sc.created_at desc
    limit 200
  `;
  return NextResponse.json({ commands: rows });
}

export async function POST(req) {
  const { user, error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const failed = await sql`select id from skud_commands where status = 'failed' order by created_at limit 50`;
  const baseUrl = `${req.nextUrl.protocol}//${req.headers.get('host')}`;
  const results = [];
  for (const cmd of failed) {
    results.push(await processSkudCommand(sql, cmd.id, baseUrl));
  }
  await journal(sql, {
    actor: user.username,
    action: 'queue_retry',
    details: `повторено команд: ${results.length}, подтверждено: ${results.filter((r) => r?.status === 'confirmed').length}`,
  });
  return NextResponse.json({ retried: results.length, results });
}
