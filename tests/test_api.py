# -*- coding: utf-8 -*-
"""
Автоматизированные тесты API системы «Электронный пропуск МИФИ».
Практическое задание №2, часть 2: тесты сами сравнивают ответ с ожидаемым
результатом и сообщают, прошла проверка или нет.

Запуск (сервер должен работать, см. README):
    pip install requests pytest
    pytest tests/test_api.py -v

Переменные окружения:
    API_BASE   — адрес стенда (по умолчанию http://localhost:3000)
    SKIP_DIRTY — если "1", пропускает сценарии, меняющие данные демо-стенда
"""

import os
import uuid
from datetime import date, timedelta

import pytest
import requests

BASE = os.environ.get("API_BASE", "http://localhost:3000").rstrip("/")
SKIP_DIRTY = os.environ.get("SKIP_DIRTY") == "1"

results = []  # (id, requirement, name, passed)


def check(tid, requirement, name, passed, extra=""):
    results.append((tid, requirement, name, bool(passed)))
    mark = "ПРОЙДЕН" if passed else "НЕ ПРОЙДЕН"
    print(f"[{tid}] {name} — {mark} {extra}")
    assert passed, f"{tid}: {name}"


@pytest.fixture(scope="session")
def operator():
    s = requests.Session()
    r = s.post(f"{BASE}/api/auth/login", json={"username": "operator", "password": "operator123"})
    assert r.status_code == 200, f"вход оператора: HTTP {r.status_code}"
    return s


@pytest.fixture(scope="session")
def guard():
    s = requests.Session()
    r = s.post(f"{BASE}/api/auth/login", json={"username": "guard", "password": "guard123"})
    assert r.status_code == 200
    return s


@pytest.fixture(scope="session")
def staff():
    s = requests.Session()
    r = s.post(f"{BASE}/api/auth/login", json={"username": "staff", "password": "staff123"})
    assert r.status_code == 200
    return s


def today():
    return date.today().isoformat()


def tomorrow():
    return (date.today() + timedelta(days=1)).isoformat()


def yesterday():
    return (date.today() - timedelta(days=1)).isoformat()


# ---------- Авторизация ----------

def test_t01_login_ok(operator):
    """T-01. Успешный вход оператора: 200 и роль в ответе."""
    r = operator.get(f"{BASE}/api/auth/me")
    check("T-01", "NFR-03", "Успешный вход: сессия действует", r.status_code == 200 and r.json()["user"]["role"] == "operator")


def test_t02_login_wrong_password():
    """T-02. Вход с неверным паролем отклоняется."""
    r = requests.post(f"{BASE}/api/auth/login", json={"username": "operator", "password": "wrong"})
    check("T-02", "NFR-03", "Вход с неверным паролем: 401", r.status_code == 401)


def test_t03_no_session():
    """T-03. Запрос без сессии к защищённому ресурсу отклоняется."""
    r = requests.get(f"{BASE}/api/journal")
    check("T-03", "NFR-03", "Запрос без cookie: 401", r.status_code == 401)


# ---------- Разграничение прав (AC-6) ----------

def test_t04_guard_cannot_import(guard):
    """T-04. Охрана КПП не может загружать события: 403."""
    r = guard.post(f"{BASE}/api/events/import", json={"source": "hr", "events": []})
    check("T-04", "AC-6", "Охрана: импорт событий запрещён (403)", r.status_code == 403)


def test_t05_guard_cannot_approve(operator, guard):
    """T-05. Охрана не может одобрять гостевые заявки; попытка попадает в журнал."""
    r = guard.post(f"{BASE}/api/guests/00000000-0000-0000-0000-000000000000/approve")
    check("T-05", "AC-6", "Охрана: одобрение заявки запрещено (403)", r.status_code == 403)
    logged = False
    for action in ("access_denied", "access_check_denied"):
        j = operator.get(f"{BASE}/api/journal?action={action}").json()["journal"]
        logged = logged or any("guard" in e["actor"] for e in j)
    check("T-05", "NFR-03", "Попытка без прав зафиксирована в журнале", logged)


# ---------- Импорт событий и автоблокировка (R-01–R-03, AC-1) ----------

def test_t06_import_fired_blocks_cards(operator):
    """T-06. Импорт увольнений: карты блокируются в ЭП и СКУД, журнал пополняется."""
    events = [
        {"external_id": f"emp-{i:03d}", "full_name": f"Сотрудник Тестовый {i}",
         "event_type": "fired", "date": today(), "department": "Тест"}
        for i in range(1, 21)
    ]
    r = operator.post(f"{BASE}/api/events/import", json={"source": "hr", "events": events})
    check("T-06", "AC-1", "Пакет из 20 увольнений принят", r.status_code == 200 and r.json()["imported"] == 20,
          f"HTTP {r.status_code}")
    blocked = r.json().get("blocked_cards")
    check("T-06", "AC-1", "Заблокировано 20 карт", blocked == 20, f"заблокировано: {blocked}")

    cards = operator.get(f"{BASE}/api/cards").json()
    ep_blocked = [c for c in cards["cards"] if c["card_number"].startswith("100") and c["status"] == "blocked"]
    skud = {s["card_number"]: s["active"] for s in cards["skud"]}
    skud_blocked = [n for n in skud if n.startswith("100") and skud[n] is False]
    check("T-06", "R-03", "Карты заблокированы в ЭП", len(ep_blocked) == 20, f"в ЭП: {len(ep_blocked)}")
    check("T-06", "R-03", "Карты заблокированы в СКУД", len(skud_blocked) == 20, f"в СКУД: {len(skud_blocked)}")

    j = operator.get(f"{BASE}/api/journal?action=auto_block").json()["journal"]
    check("T-06", "R-09", "В журнале есть записи автоблокировки", len(j) >= 20, f"записей: {len(j)}")


def test_t07_access_denied_for_fired(guard):
    """T-07. Проход по карте уволенного отклонён на КПП."""
    r = guard.post(f"{BASE}/api/access-check", json={"card_number": "100001"})
    data = r.json()
    check("T-07", "AC-1", "Турникет отклоняет карту уволенного",
          r.status_code == 200 and data["allow"] is False and data["reason"] in ("CARD_BLOCKED", "NO_FOUNDATION"),
          f"reason={data.get('reason')}")


@pytest.mark.skipif(SKIP_DIRTY, reason="сценарий меняет данные демо-стенда")
def test_t08_import_invalid_rejected_atomic(operator):
    """T-08. Пакет с невалидной строкой отклоняется целиком, данные не меняются."""
    before = operator.get(f"{BASE}/api/persons").json()["persons"]
    uid = uuid.uuid4().hex[:8]
    events = [
        {"external_id": f"stu-900-{uid}", "full_name": "Невалидный Тип События", "event_type": "fired", "date": today()},
    ]
    r = operator.post(f"{BASE}/api/events/import", json={"source": "study", "events": events})
    check("T-08", "AC-2", "Недопустимый event_type для источника: пакет отклонён (400)", r.status_code == 400)
    after = operator.get(f"{BASE}/api/persons").json()["persons"]
    check("T-08", "AC-2", "Данные не изменились (атомарность)", len(after) == len(before),
          f"до={len(before)} после={len(after)}")


def test_t09_import_validation_messages(operator):
    """T-09. Валидация: пустое ФИО и битая дата дают понятные ошибки."""
    r = operator.post(f"{BASE}/api/events/import", json={
        "source": "hr",
        "events": [{"external_id": "x-1", "full_name": "", "event_type": "fired", "date": "не-дата"}],
    })
    details = r.json().get("details", [])
    check("T-09", "R-01", "Понятные сообщения об ошибках валидации",
          r.status_code == 400 and any("full_name" in d for d in details) and any("date" in d for d in details),
          f"details={details}")


# ---------- Гостевые пропуска (R-06, AC-4) ----------

def test_t10_guest_lifecycle(operator, staff):
    """T-10. Гость: заявка → одобрение → проход в день D → отказ в день D+1 с автоблокировкой."""
    tag = uuid.uuid4().hex[:6]
    guest_name = f"Гость Тестовый {tag}"
    r = staff.post(f"{BASE}/api/guests", json={
        "guest_name": guest_name, "visit_date": tomorrow(),
        "building": "В", "host_name": "Смирнова Елена Петровна",
    })
    check("T-10", "R-06", "Заявка на гостя создана", r.status_code == 201, f"HTTP {r.status_code}")
    req_id = r.json()["request"]["id"]

    r = staff.post(f"{BASE}/api/guests/{req_id}/approve")
    check("T-10", "AC-6", "Сотрудник кафедры не может одобрить (403)", r.status_code == 403)

    r = operator.post(f"{BASE}/api/guests/{req_id}/approve")
    check("T-10", "R-06", "Оператор одобряет заявку, карта выдана",
          r.status_code == 200 and r.json()["card"]["status"] == "active", f"HTTP {r.status_code}")
    card_number = r.json()["card"]["card_number"]
    check("T-10", "R-03", "Карта гостя активна в СКУД", r.json()["skud_status"] == "confirmed")

    s = requests.Session()
    s.post(f"{BASE}/api/auth/login", json={"username": "guard", "password": "guard123"})
    r = s.post(f"{BASE}/api/access-check", json={"card_number": card_number, "at": tomorrow()})
    check("T-10", "AC-4", "В день визита (D) доступ разрешён",
          r.json()["allow"] is True, f"ответ={r.json()}")

    r = s.post(f"{BASE}/api/access-check", json={"card_number": card_number, "at": (date.today() + timedelta(days=2)).isoformat()})
    data = r.json()
    check("T-10", "AC-4", "На следующий день (D+1) доступ запрещён",
          data["allow"] is False and data["reason"] == "GUEST_EXPIRED", f"ответ={data}")
    check("T-10", "AC-4", "Карта гостя автоматически заблокирована", data.get("auto_blocked") is True)


def test_t11_guest_request_validation(staff):
    """T-11. Заявка без обязательных полей отклоняется с перечнем ошибок."""
    r = staff.post(f"{BASE}/api/guests", json={"guest_name": "", "visit_date": "bad", "building": "", "host_name": ""})
    details = r.json().get("details", [])
    check("T-11", "R-06", "Невалидная заявка: 400 с перечнем ошибок",
          r.status_code == 400 and len(details) >= 3, f"details={details}")


def test_t12_guest_double_approve_conflict(operator, staff):
    """T-12. Повторное одобрение заявки отклоняется (409)."""
    tag = uuid.uuid4().hex[:6]
    r = staff.post(f"{BASE}/api/guests", json={
        "guest_name": f"Гость Повторный {tag}", "visit_date": tomorrow(),
        "building": "А", "host_name": "Смирнова Елена Петровна",
    })
    req_id = r.json()["request"]["id"]
    operator.post(f"{BASE}/api/guests/{req_id}/approve")
    r = operator.post(f"{BASE}/api/guests/{req_id}/approve")
    check("T-12", "R-06", "Повторное одобрение: 409", r.status_code == 409, f"HTTP {r.status_code}")


# ---------- КПП и журнал (R-10, R-09, NFR-03) ----------

def test_t13_unknown_card(guard):
    """T-13. Неизвестная карта: отказ CARD_NOT_FOUND."""
    r = guard.post(f"{BASE}/api/access-check", json={"card_number": "000000"})
    check("T-13", "R-10", "Неизвестная карта: отказ", r.json().get("reason") == "CARD_NOT_FOUND")


def test_t14_active_card_allowed(guard):
    """T-14. Карта действующего студента: доступ разрешён (stu-001 не тронут тестами)."""
    r = guard.post(f"{BASE}/api/access-check", json={"card_number": "200001"})
    data = r.json()
    check("T-14", "R-10", "Действующий студент: доступ разрешён",
          data["allow"] is True and data["person"]["full_name"].startswith("Алексеев"),
          f"ответ={data.get('reason')}")


def test_t15_journal_logs_kpp_views(operator, guard):
    """T-15. Проверки на КПП фиксируются в журнале (NFR-03)."""
    guard.post(f"{BASE}/api/access-check", json={"card_number": "200002"})
    j = operator.get(f"{BASE}/api/journal?action=access_check").json()["journal"]
    check("T-15", "NFR-03", "Обращение к карточке зафиксировано", len(j) >= 1, f"записей: {len(j)}")


# ---------- Отчёт расхождений (R-08) и очередь СКУД ----------

def test_t16_discrepancies(operator):
    """T-16. Отчёт находит карту, заблокированную в ЭП, но неизвестную СКУД, и карту только в СКУД."""
    # готовим состояние: увольнение владельца карты 999001 (в ЭП есть, в СКУД не зарегистрирована)
    operator.post(f"{BASE}/api/events/import", json={
        "source": "hr",
        "events": [{"external_id": "emp-900", "full_name": "Тестов Карточка Безскудовна", "event_type": "fired", "date": today()}],
    })
    d = operator.get(f"{BASE}/api/discrepancies").json()
    cards = {r["card_number"] for r in d["no_foundation"]}
    skud_only = {r["card_number"] for r in d["skud_only"]}
    check("T-16", "R-08", "Найдена карта 999001 (заблокирована в ЭП, неизвестна СКУД)", "999001" in cards, f"no_foundation={sorted(cards)}")
    check("T-16", "R-08", "Найдена карта 888001 (только в СКУД)", "888001" in skud_only, f"skud_only={sorted(skud_only)}")


def test_t17_queue_tracks_failed_command(operator):
    """T-17. Блокировка карты, неизвестной СКУД, попадает в очередь со статусом failed."""
    operator.post(f"{BASE}/api/events/import", json={
        "source": "hr",
        "events": [{"external_id": "emp-900", "full_name": "Тестов Карточка Безскудовна", "event_type": "fired", "date": today()}],
    })
    q = operator.get(f"{BASE}/api/queue").json()["commands"]
    failed = [c for c in q if c["card_number"] == "999001" and c["command_type"] == "block" and c["status"] == "failed"]
    check("T-17", "R-03", "Команда блокировки 999001 в статусе failed", len(failed) >= 1, f"команд: {len(q)}")
    r = operator.post(f"{BASE}/api/queue")
    check("T-17", "NFR-02", "Повтор очереди выполняется", r.status_code == 200 and r.json()["retried"] >= 1)


# ---------- Итог ----------

def test_summary():
    passed = sum(1 for r in results if r[2])
    print(f"\nИТОГ: проверок {len(results)}, пройдено {passed}, не пройдено {len(results) - passed}")
    for tid, req, name, ok in results:
        print(f"  {tid} [{req}] {name}: {'Пройден' if ok else 'НЕ пройден'}")
