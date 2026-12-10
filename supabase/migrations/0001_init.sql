-- Миграция 0001: схема БД системы «Электронный пропуск МИФИ»
-- Выполняется в Supabase: SQL Editor -> New query -> вставить целиком -> Run

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  password_hash text not null,
  full_name text not null,
  role text not null check (role in ('operator', 'guard', 'staff')),
  created_at timestamptz not null default now()
);

-- Карточка лица (R-01, R-02): данные из кадровой/учебной системы
create table if not exists persons (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('hr', 'study', 'manual')),
  external_id text,
  full_name text not null,
  category text not null check (category in ('student', 'employee', 'guest')),
  department text,
  foundation_status text not null default 'active'
    check (foundation_status in ('active', 'expelled', 'fired', 'graduated', 'on_leave')),
  photo_url text,
  visit_date date,               -- для гостей: день, в который действует пропуск (R-06, AC-4)
  created_at timestamptz not null default now(),
  unique (source, external_id)
);

-- Карта пропуска
create table if not exists cards (
  id uuid primary key default gen_random_uuid(),
  card_number text unique not null,
  person_id uuid not null references persons(id),
  zones text[] not null default '{}',   -- профиль зон доступа (R-05)
  status text not null default 'active' check (status in ('active', 'blocked')),
  block_reason text,
  blocked_at timestamptz,
  issued_at timestamptz not null default now()
);

-- Загруженные события из кадровой/учебной системы (R-01, R-02)
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('hr', 'study')),
  external_person_id text not null,
  full_name text not null,
  event_type text not null
    check (event_type in ('hired', 'fired', 'transferred', 'enrolled', 'expelled', 'graduated', 'academic_leave')),
  occurred_at date not null,
  imported_at timestamptz not null default now(),
  applied boolean not null default true
);

-- Заявки на гостевые пропуска (R-06)
create table if not exists guest_requests (
  id uuid primary key default gen_random_uuid(),
  guest_name text not null,
  visit_date date not null,
  building text not null,
  host_name text not null,
  created_by text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  card_id uuid references cards(id),
  decided_at timestamptz
);

-- Журнал действий с пропуском (R-09, NFR-03): кто, когда, на каком основании
create table if not exists journal (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  entity text,
  entity_id text,
  reason text,
  details text
);

-- Очередь команд в СКУД (R-03, NFR-02): команды не теряются при недоступности СКУД
create table if not exists skud_commands (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references cards(id),
  command_type text not null check (command_type in ('issue', 'block')),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed')),
  attempts integer not null default 0,
  last_response text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- Состояние карт на стороне эмулятора СКУД (внешняя система подрядчика)
create table if not exists skud_cards (
  card_number text primary key,
  active boolean not null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_cards_person on cards(person_id);
create index if not exists idx_events_person on events(external_person_id);
create index if not exists idx_journal_at on journal(at desc);
create index if not exists idx_skud_commands_status on skud_commands(status);
