// Делает снимки интерфейса для отчёта о ручных проверках (приложение к ПЗ №2).
// Запуск: node scripts/screenshots.mjs  (стенд должен работать на :3000)
import puppeteer from 'puppeteer-core';
import fs from 'fs';

const BASE = process.env.API_BASE || 'http://localhost:3000';
const OUT = '../artifacts/screenshots';
fs.mkdirSync(OUT, { recursive: true });

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: 'new',
  args: ['--window-size=1280,900'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function login(username, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('input[autocomplete="username"]', username);
  await page.type('input[type="password"]', password);
  await Promise.all([page.click('button.btn'), page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 15000 }).catch(() => {})]);
  await sleep(1200);
}

// 1. Страница входа
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await sleep(500);
await page.screenshot({ path: `${OUT}/01_login.png` });

// 2. Кабинет оператора: люди и карты
await login('operator', 'operator123');
await page.screenshot({ path: `${OUT}/02_operator_import.png` });
const tabs = await page.$$('.tabs button');
await tabs[1].click(); // Люди и карты
await sleep(1200);
await page.screenshot({ path: `${OUT}/03_operator_persons.png` });

// 3. Отчёт расхождений
await tabs[4].click();
await sleep(1200);
await page.screenshot({ path: `${OUT}/04_operator_discrepancies.png` });

// 4. Очередь СКУД
await tabs[3].click();
await sleep(1200);
await page.screenshot({ path: `${OUT}/05_operator_queue.png` });

// 5. КПП: карта заблокированного
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await login('guard', 'guard123');
await page.type('.kpp-input input', '100001');
await page.click('.kpp-input button');
await sleep(1200);
await page.screenshot({ path: `${OUT}/06_kpp_blocked.png` });

// 6. КПП: действующая карта
await page.evaluate(() => { document.querySelector('.kpp-input input').value = ''; });
await page.type('.kpp-input input', '200001');
await page.click('.kpp-input button');
await sleep(1200);
await page.screenshot({ path: `${OUT}/07_kpp_allowed.png` });

// 7. Заявка на гостя (сотрудник)
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
await page.evaluate(() => fetch('/api/auth/logout', { method: 'POST' }));
await login('staff', 'staff123');
await sleep(800);
await page.screenshot({ path: `${OUT}/08_staff_guest.png` });

await browser.close();
console.log('Снимки сохранены в', OUT);
