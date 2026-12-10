// Клиент программного интерфейса СКУД подрядчика (здесь — эмулятора).
// В реальном проекте baseUrl — адрес стенда подрядчика; аутентификация — общим секретом в заголовке.

export async function sendSkudCommand(cmd, baseUrl) {
  const url = `${baseUrl}/api/skud/command`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-SKUD-Key': process.env.SKUD_API_KEY || 'dev-skud-key',
    },
    body: JSON.stringify(cmd),
    cache: 'no-store',
  });
  if (!res.ok) {
    return { result: 'error', error: `HTTP ${res.status} от СКУД` };
  }
  return res.json();
}
