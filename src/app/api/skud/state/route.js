import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';

// Состояние карт на стороне эмулятора СКУД — только для прозрачности демо (чтение).
export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const rows = await sql`select * from skud_cards order by card_number`;
  return NextResponse.json({ skud_cards: rows });
}
