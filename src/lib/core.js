import { sendSkudCommand } from './skud';
import { textArray } from './db';

// ---- Журнал действий (R-09) ----
export async function journal(sql, { actor, action, entity = null, entityId = null, reason = null, details = null }) {
  await sql`
    insert into journal (actor, action, entity, entity_id, reason, details)
    values (${actor}, ${action}, ${entity}, ${entityId ? String(entityId) : null}, ${reason}, ${details})
  `;
}

// ---- Карточка в СКУД (эмулятор ведёт собственное состояние skud_cards) ----
export async function skudSetCard(sql, cardNumber, active) {
  await sql`
    insert into skud_cards (card_number, active)
    values (${cardNumber}, ${active})
    on conflict (card_number) do update set active = ${active}, updated_at = now()
  `;
}

// ---- Очередь команд в СКУД (R-03, NFR-02): команда фиксируется, ответ СКУД записывается ----
export async function queueSkudCommand(sql, card, commandType, baseUrl) {
  const [cmd] = await sql`
    insert into skud_commands (card_id, command_type, status, attempts)
    values (${card.id}, ${commandType}, 'pending', 0)
    returning id, attempts
  `;
  return processSkudCommand(sql, cmd.id, baseUrl);
}

export async function processSkudCommand(sql, commandId, baseUrl) {
  const [cmd] = await sql`select * from skud_commands where id = ${commandId}`;
  if (!cmd) return null;
  const [card] = await sql`select * from cards where id = ${cmd.card_id}`;
  if (!card) {
    await sql`update skud_commands set status = 'failed', last_response = ${'карта не найдена в ЭП'}, processed_at = now() where id = ${commandId}`;
    return { ...cmd, status: 'failed' };
  }
  let response;
  try {
    response = await sendSkudCommand(
      { command_id: commandId, card_number: card.card_number, command_type: cmd.command_type },
      baseUrl
    );
  } catch (e) {
    response = { result: 'error', error: `СКУД недоступен: ${e.message}` };
  }
  const attempts = cmd.attempts + 1;
  const status = response.result === 'confirmed' ? 'confirmed' : 'failed';
  await sql`
    update skud_commands
    set status = ${status}, attempts = ${attempts}, last_response = ${response.error || response.result}, processed_at = now()
    where id = ${commandId}
  `;
  return { ...cmd, status, attempts, last_response: response.error || response.result };
}

// ---- Выдача карты (R-04 упрощённо: карта создаётся системой, профиль зон — по категории, R-05) ----
export async function issueCard(sql, { personId, cardNumber, zones, actor, baseUrl }) {
  const [card] = await sql`
    insert into cards (card_number, person_id, zones, status)
    values (${cardNumber}, ${personId}, ${textArray(zones)}, 'active')
    returning *
  `;
  const result = await queueSkudCommand(sql, card, 'issue', baseUrl);
  await journal(sql, {
    actor,
    action: 'issue_card',
    entity: 'card',
    entityId: card.id,
    reason: 'оформление пропуска',
    details: `карта ${cardNumber}, зоны: ${zones.join(', ') || '—'}`,
  });
  return { card, skud: result };
}

// ---- Блокировка карты (R-03): команда в СКУД, статус карты, запись в журнал ----
export async function blockCard(sql, { card, reason, actor, baseUrl }) {
  if (card.status === 'blocked') {
    return { card, skud: null, already: true };
  }
  await sql`update cards set status = 'blocked', block_reason = ${reason}, blocked_at = now() where id = ${card.id}`;
  const updated = { ...card, status: 'blocked', block_reason: reason };
  const skud = await queueSkudCommand(sql, updated, 'block', baseUrl);
  await journal(sql, {
    actor,
    action: 'auto_block',
    entity: 'card',
    entityId: card.id,
    reason,
    details: `карта ${card.card_number}; ответ СКУД: ${skud.status}`,
  });
  return { card: updated, skud };
}

// ---- События из кадровой/учебной системы (R-01, R-02) ----
export const EVENT_TYPES = ['hired', 'fired', 'transferred', 'enrolled', 'expelled', 'graduated', 'academic_leave'];
export const HR_TYPES = ['hired', 'fired', 'transferred'];
export const STUDY_TYPES = ['enrolled', 'expelled', 'graduated', 'academic_leave'];

// Утрата основания по типу события
const LOSS_STATUS = { fired: 'увольнение', expelled: 'отчисление', graduated: 'выпуск' };
const FOUNDATION_BY_EVENT = {
  hired: 'active',
  transferred: 'active',
  enrolled: 'active',
  fired: 'fired',
  expelled: 'expelled',
  graduated: 'graduated',
  academic_leave: 'on_leave',
};

export function validateEvent(ev, source) {
  const allowed = source === 'hr' ? HR_TYPES : STUDY_TYPES;
  const errors = [];
  if (!ev.external_id || !String(ev.external_id).trim()) errors.push('external_id обязателен');
  if (!ev.full_name || !String(ev.full_name).trim()) errors.push('full_name обязателен');
  if (!allowed.includes(ev.event_type)) errors.push(`event_type "${ev.event_type}" недопустим для источника "${source}"`);
  if (!ev.date || Number.isNaN(Date.parse(ev.date))) errors.push('date обязательна и должна быть валидной датой');
  return errors;
}

export async function applyEvent(sql, ev, source, baseUrl) {
  const foundation = FOUNDATION_BY_EVENT[ev.event_type];
  const [person] = await sql`
    insert into persons (source, external_id, full_name, category, department, foundation_status)
    values (${source}, ${String(ev.external_id)}, ${ev.full_name},
            ${source === 'hr' ? 'employee' : 'student'}, ${ev.department || null}, ${foundation})
    on conflict (source, external_id) do update
      set full_name = excluded.full_name,
          department = coalesce(excluded.department, persons.department),
          foundation_status = excluded.foundation_status
    returning *
  `;
  const loss = LOSS_STATUS[ev.event_type] || null;
  const cards = await sql`select * from cards where person_id = ${person.id}`;
  const result = { person, blocked: [], loss };
  if (loss) {
    for (const card of cards) {
      const r = await blockCard(sql, { card, reason: loss, actor: 'system:import', baseUrl });
      if (!r.already) result.blocked.push(r);
    }
  }
  await sql`
    insert into events (source, external_person_id, full_name, event_type, occurred_at, applied)
    values (${source}, ${String(ev.external_id)}, ${ev.full_name}, ${ev.event_type}, ${ev.date}, true)
  `;
  return result;
}

// ---- Решение о доступе для турникета СКУД (рабочее место КПП, R-10) ----
// postgres.js отдаёт колонку date как объект Date (полночь по местному времени) —
// приводим к строке YYYY-MM-DD без сдвига часовых поясов.
function dateStr(v) {
  if (!v) return null;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

export async function evaluateAccess(sql, cardNumber, atDate, baseUrl) {
  const [card] = await sql`
    select c.*, p.full_name, p.category, p.department, p.foundation_status, p.photo_url, p.visit_date
    from cards c join persons p on p.id = c.person_id
    where c.card_number = ${cardNumber}
  `;
  if (!card) return { allow: false, reason: 'CARD_NOT_FOUND', card_number: cardNumber };

  if (card.status === 'blocked') {
    return { allow: false, reason: 'CARD_BLOCKED', card_number: cardNumber, block_reason: card.block_reason, person: publicPerson(card) };
  }
  if (card.foundation_status !== 'active') {
    return {
      allow: false,
      reason: 'NO_FOUNDATION',
      card_number: cardNumber,
      foundation_status: card.foundation_status,
      person: publicPerson(card),
    };
  }
  if (card.category === 'guest') {
    const today = atDate || new Date().toISOString().slice(0, 10);
    const visit = dateStr(card.visit_date);
    if (!visit || visit < today) {
      // срок гостевого пропуска истёк — блокируем автоматически (AC-4, день D+1)
      const r = await blockCard(sql, { card, reason: 'истечение срока гостевого пропуска', actor: 'system:guest-expire', baseUrl });
      return {
        allow: false,
        reason: 'GUEST_EXPIRED',
        card_number: cardNumber,
        expired_since: card.visit_date,
        person: publicPerson(card),
        auto_blocked: !r.already,
      };
    }
  }
  const [skud] = await sql`select active from skud_cards where card_number = ${cardNumber}`;
  if (!skud) {
    return { allow: false, reason: 'SKUD_UNKNOWN', card_number: cardNumber, person: publicPerson(card) };
  }
  if (!skud.active) {
    return { allow: false, reason: 'SKUD_INACTIVE', card_number: cardNumber, person: publicPerson(card) };
  }
  return { allow: true, reason: 'OK', card_number: cardNumber, person: publicPerson(card), zones: card.zones };
}

function publicPerson(card) {
  return {
    full_name: card.full_name,
    category: card.category,
    department: card.department,
    photo_url: card.photo_url,
    foundation_status: card.foundation_status,
    visit_date: dateStr(card.visit_date),
  };
}
