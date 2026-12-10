import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';

export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const persons = await sql`
    select p.*,
           c.id as card_id, c.card_number, c.status as card_status, c.zones, c.block_reason, c.blocked_at
    from persons p
    left join cards c on c.person_id = p.id
    order by p.full_name
    limit 500
  `;
  return NextResponse.json({ persons });
}
