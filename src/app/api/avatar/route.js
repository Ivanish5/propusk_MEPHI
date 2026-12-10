import { NextResponse } from 'next/server';

// Локальная генерация аватара-заглушки с инициалами (вместо реальных фото, NFR-03).
export async function GET(req) {
  const seed = req.nextUrl.searchParams.get('seed') || '?';
  const name = req.nextUrl.searchParams.get('name') || '?';
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('') || '?';
  let hash = 0;
  for (const ch of seed + name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">
  <rect width="128" height="128" fill="hsl(${hue}, 45%, 82%)"/>
  <circle cx="64" cy="52" r="24" fill="hsl(${hue}, 45%, 45%)"/>
  <rect x="24" y="82" width="80" height="46" rx="23" fill="hsl(${hue}, 45%, 45%)"/>
  <text x="64" y="120" font-family="sans-serif" font-size="30" font-weight="bold" fill="#fff" text-anchor="middle">${initials}</text>
</svg>`;
  return new NextResponse(svg, { headers: { 'Content-Type': 'image/svg+xml' } });
}
