import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';

export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const cards = await sql`
    select c.*, p.full_name, p.category, p.foundation_status
    from cards c join persons p on p.id = c.person_id
    order by c.card_number
    limit 500
  `;
  const skud = await sql`select * from skud_cards order by card_number`;
  return NextResponse.json({ cards, skud });
}
