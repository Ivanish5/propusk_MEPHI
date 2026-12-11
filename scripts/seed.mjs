// Сидер демо-данных. Запуск: node scripts/seed.mjs
// Требует DATABASE_URL в окружении (см. README). Повторный запуск идемпотентен.
import bcrypt from 'bcryptjs';
import sql, { textArray } from '../src/lib/db.js';

const USERS = [
  ['operator', 'operator123', 'Оператор Бюро пропусков', 'operator'],
  ['guard', 'guard123', 'Иванов Охранник', 'guard'],
  ['staff', 'staff123', 'Смирнова Елена Петровна', 'staff'],
];

// 20 сотрудников (как в AC-1: тестовая выгрузка кадров на 20 увольнений) + 8 студентов
// Фото-аватары сгенерированы ИИ и лежат в public/avatars.
// Четвёртый элемент — файл фото; без него используется заглушка с инициалами.
const EMPLOYEES = [
  ['emp-001', 'Иванов Иван Иванович', 'Кафедра №71', 'p-emp-001.jpg'],
  ['emp-002', 'Петрова Анна Сергеевна', 'Управление безопасности', 'p-emp-002.jpg'],
  ['emp-003', 'Сидоров Павел Викторович', 'ЦИТ', 'p-emp-003.jpg'],
  ['emp-004', 'Кузнецова Ольга Дмитриевна', 'Отдел кадров', 'p-emp-004.jpg'],
  ['emp-005', 'Волков Андрей Николаевич', 'Учебное управление', 'p-emp-005.jpg'],
  ['emp-006', 'Соколова Татьяна Андреевна', 'Библиотека', 'p-emp-006.jpg'],
  ['emp-007', 'Морозов Денис Сергеевич', 'Кафедра №71', 'p-emp-007.jpg'],
  ['emp-008', 'Лебедева Наталья Павловна', 'Бухгалтерия', 'p-emp-008.jpg'],
  ['emp-009', 'Козлов Артём Олегович', 'Инженерная служба', 'p-emp-009.jpg'],
  ['emp-010', 'Новикова Ирина Владимировна', 'Отдел аспирантуры', 'p-emp-010.jpg'],
  ['emp-011', 'Фёдоров Михаил Семёнович', 'Кафедра №12'],
  ['emp-012', 'Михайлова Юлия Константиновна', 'Деканат ФБИУКС'],
  ['emp-013', 'Белов Александр Дмитриевич', 'Пресс-служба'],
  ['emp-014', 'Орлова Екатерина Игоревна', 'Юридический отдел'],
  ['emp-015', 'Захаров Виктор Павлович', 'Служба ИБ'],
  ['emp-016', 'Виноградова Алина Сергеевна', 'Кафедра №71'],
  ['emp-017', 'Тарасов Никита Андреевич', 'Столовая №1'],
  ['emp-018', 'Егорова Марина Олеговна', 'Медпункт'],
  ['emp-019', 'Григорьев Сергей Викторович', 'АХО'],
  ['emp-020', 'Дмитриева Оксана Николаевна', 'Планово-экономический отдел'],
];

const STUDENTS = [
  ['stu-001', 'Алексеев Дмитрий Павлович', 'ФБИУКС, группа Б21-101', 'p-stu-001.jpg'],
  ['stu-002', 'Борисова София Андреевна', 'ФБИУКС, группа Б21-102', 'p-stu-002.jpg'],
  ['stu-003', 'Сидорова Мария Ивановна', 'ФБИУКС, группа Б22-201'],
  ['stu-004', 'Куликов Артём Денисович', 'ФФФ, группа Ф21-105'],
  ['stu-005', 'Фролова Виктория Сергеевна', 'ИМСЭН, группа И21-301'],
  ['stu-006', 'Гусев Максим Олегович', 'ФБИУКС, группа Б23-501'],
  ['stu-007', 'Жукова Анна Дмитриевна', 'КТИ, группа К22-208'],
  ['stu-008', 'Семёнов Илья Викторович', 'ФБИУКС, группа Б21-101'],
  // Группа М26-904 (магистратура)
  ['stu-009', 'Анисимов Кирилл Сергеевич', 'М26-904', 'p-stu-009.jpg'],
  ['stu-010', 'Баженова Софья Романовна', 'М26-904', 'p-stu-010.jpg'],
  ['stu-011', 'Десятчиков Иван Алексеевич', 'М26-904', 'p-stu-011.jpg'],
  ['stu-012', 'Джума Юрий Владимирович', 'М26-904', 'p-stu-012.jpg'],
  ['stu-013', 'Евграфов Павел Евгеньевич', 'М26-904', 'p-stu-013.jpg'],
  ['stu-014', 'Ерёмина Екатерина Валерьевна', 'М26-904', 'p-stu-014.jpg'],
  ['stu-015', 'Исаев Иван Владимирович', 'М26-904', 'p-stu-015.jpg'],
  ['stu-016', 'Кабанцов Иван Вячеславович', 'М26-904', 'p-stu-016.jpg'],
  ['stu-017', 'Масалытин Алексей Георгиевич', 'М26-904', 'p-stu-017.jpg'],
  ['stu-018', 'Нестерова Наталья Павловна', 'М26-904', 'p-stu-018.jpg'],
  ['stu-019', 'Нефедова Дарья Дмитриевна', 'М26-904', 'p-stu-019.jpg'],
  ['stu-020', 'Паксиватова Софья Александровна', 'М26-904', 'p-stu-020.jpg'],
  ['stu-021', 'Савинова Виктория Дмитриевна', 'М26-904', 'p-stu-021.jpg'],
  ['stu-022', 'Холостова Арина Константиновна', 'М26-904', 'p-stu-022.jpg'],
  ['stu-023', 'Чигарева Ирина Павловна', 'М26-904', 'p-stu-023.jpg'],
];

const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

async function upsertUser(username, password, fullName, role) {
  const hash = await bcrypt.hash(password, 10);
  await sql`
    insert into users (username, password_hash, full_name, role)
    values (${username}, ${hash}, ${fullName}, ${role})
    on conflict (username) do update set password_hash = excluded.password_hash, role = excluded.role
  `;
}

async function seedPerson(source, externalId, fullName, category, department, cardNumber, zones, inSkud, skudActive, photoUrl = null) {
  const [person] = await sql`
    insert into persons (source, external_id, full_name, category, department, foundation_status, photo_url)
    values (${source}, ${externalId}, ${fullName}, ${category}, ${department}, 'active', ${photoUrl})
    on conflict (source, external_id) do update set full_name = excluded.full_name, photo_url = excluded.photo_url
    returning id
  `;
  await sql`
    insert into cards (card_number, person_id, zones, status)
    values (${cardNumber}, ${person.id}, ${textArray(zones)}, 'active')
    on conflict (card_number) do nothing
  `;
  if (inSkud) {
    await sql`
      insert into skud_cards (card_number, active) values (${cardNumber}, ${skudActive})
      on conflict (card_number) do update set active = ${skudActive}
    `;
  }
  return person;
}

console.log('Сидирование ЭП МИФИ…');
for (const [u, p, n, r] of USERS) await upsertUser(u, p, n, r);

// Зоны доступа (R-05): кампус — всем; корпус на Тульской и лабораторный корпус — части сотрудников;
// общежития 1-4 — части студентов (по кругу, чтобы в демо были разные профили).
const ZONES = ['кампус', 'корпус на Тульской', 'лабораторный корпус', 'общежитие 1', 'общежитие 2', 'общежитие 3', 'общежитие 4'];
const TULSKAYA_DEPTS = ['Кафедра №71', 'Столовая №1', 'АХО'];
const LAB_DEPTS = ['ЦИТ', 'Инженерная служба', 'Служба ИБ'];

for (const [i, [id, name, dept, photo]] of EMPLOYEES.entries()) {
  const zones = [ZONES[0]];
  if (TULSKAYA_DEPTS.includes(dept)) zones.push(ZONES[1]);
  if (LAB_DEPTS.includes(dept)) zones.push(ZONES[2]);
  await seedPerson('hr', id, name, 'employee', dept, String(100001 + i), zones, true, true, photo ? `/avatars/${photo}` : null);
}
for (const [i, [id, name, dept, photo]] of STUDENTS.entries()) {
  const zones = [ZONES[0], ZONES[3 + (i % 4)]];
  await seedPerson('study', id, name, 'student', dept, String(200001 + i), zones, true, true, photo ? `/avatars/${photo}` : null);
}

// Карта, неизвестная СКУД (демо отчёта расхождений и очереди команд)
await seedPerson('hr', 'emp-900', 'Тестов Карточка Безскудовна', 'employee', 'Тестовый отдел', '999001', ['кампус'], false, false);
// Зависшая карта только на стороне СКУД (демо отчёта расхождений)
await sql`
  insert into skud_cards (card_number, active) values ('888001', true)
  on conflict (card_number) do nothing
`;

// Демо-заявка на гостя (завтра) и журнал
await sql`
  insert into guest_requests (guest_name, visit_date, building, host_name, created_by, status)
  values ('Коллега Научный Сотрудник', ${tomorrow}, 'В (Каширское ш., 31)', 'Смирнова Елена Петровна', 'staff', 'pending')
  on conflict do nothing
`;
await sql`
  insert into journal (actor, action, details)
  values ('system:seed', 'seed', 'начальные данные стенда, дата стенда ' || ${today})
`;

console.log('Готово. Демо-аккаунты: operator/operator123, guard/guard123, staff/staff123');
await sql.end();
