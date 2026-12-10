import { NextResponse } from 'next/server';
import sql from '@/lib/db';
import { requireAuth } from '@/lib/auth';

export async function GET(req) {
  const { error, status } = requireAuth(req, ['operator']);
  if (error) return NextResponse.json({ error }, { status });
  const action = req.nextUrl.searchParams.get('action');
  const rows = action
    ? await sql`select * from journal where action = ${action} order by at desc limit 300`
    : await sql`select * from journal order by at desc limit 300`;
  return NextResponse.json({ journal: rows });
}
