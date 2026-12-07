"""Browser smoke check: docker compose exec -T collectors python - < scripts/check_ui.py."""
import os
import uuid
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_status_tabs_and_filters(page, base, prefix, fixtures):
    statuses = {
        "New": "Новый", "Assigned": "Назначен", "In Process": "В работе",
        "Converted": "Успешно", "Recycled": "Позже", "Dead": "Отказ",
    }
    ids_by_status = {status: set() for status in statuses}
    for status, reviews in [(status, 2) for status in statuses] + [("New", 10)]:
        name = f"{prefix} {status} {reviews}"
        details = {
            "phoneNumber": "+79990007654", "emailAddress": "filter@example.invalid",
            "website": "https://filter.example.invalid/", "cWebsiteStatus": "Present",
            "cYandexRating": 4.8, "cGisRating": 4.3, "cGisReviews": 31,
        } if reviews == 10 else {}
        response = page.request.post(base + "/api/v1/Lead", data={
            "accountName": name, "lastName": name,
            "status": status, "cYandexReviews": reviews, **details,
        })
        assert response.ok, f"Could not create fixture for {status}: {response.status}"
        lead_id = response.json()["id"]
        fixtures.append(lead_id)
        ids_by_status[status].add(lead_id)
        if reviews == 10:
            matching_id = lead_id

    tabs = page.locator(".lead-status-tabs")
    rows = page.locator(".list-container tr.list-row:visible")
    expect(tabs.get_by_role("button")).to_have_count(7, timeout=30000)
    page.locator("input.text-filter").fill(prefix)
    page.locator("input.text-filter").press("Enter")
    expect(tabs.get_by_text("Все (7)", exact=True)).to_be_visible()
    for status, label in [*statuses.items(), ("", "Все")]:
        expected = ids_by_status[status] if status else set(fixtures)
        button = tabs.get_by_text(f"{label} ({len(expected)})", exact=True)
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(rows).to_have_count(len(expected))
        assert {row.get_attribute("data-id") for row in rows.all()} == expected, label

    expect(page.locator(".column-filter-toggle")).to_have_count(10)
    apply_column_filter(page, "status", value="In Process")
    expect(tabs.get_by_role("button", name="В работе")).to_have_attribute("aria-pressed", "true")
    expect(rows).to_have_count(1)
    expect(rows).to_have_attribute("data-id", next(iter(ids_by_status["In Process"])))
    tabs.get_by_role("button", name="Новый").click()
    expect(rows).to_have_count(2)

    for field, operator, value in (
        ("accountName", "contains", "New 10"),
        ("phoneNumber", "contains", "00-76-54"),
        ("emailAddress", "contains", "filter@"),
        ("cWebsiteStatus", None, "Present"),
        ("website", "contains", "filter.example"),
        ("cYandexRating", "greaterThanOrEquals", "4.5"),
        ("cYandexReviews", "greaterThanOrEquals", "10"),
        ("cGisRating", "isNotNull", None),
        ("cGisReviews", "lessThanOrEquals", "31"),
    ):
        apply_column_filter(page, field, value, operator)
        expect(rows).to_have_count(1)
        expect(rows).to_have_attribute("data-id", matching_id)
        expect(tabs.get_by_text("Новый (1)", exact=True)).to_be_visible()
        page.locator(".lead-column-filters button").click()
        expect(rows).to_have_count(2)

    apply_column_filter(page, "cYandexReviews", "10", "greaterThanOrEquals")
    expect(rows).to_have_count(1)
    apply_column_filter(page, "website", operator="isNull")
    expect(rows).to_have_count(0)
    expect(page.locator(".list-container .no-data")).to_be_visible()
    active_filters = page.locator(".lead-column-filters button")
    expect(active_filters).to_have_count(2)
    active_filters.filter(has_text="Не заполнено").click()
    expect(rows).to_have_attribute("data-id", matching_id)
    active_filters.click()
    expect(rows).to_have_count(2)

    moved_id = next(iter(ids_by_status["New"] - {matching_id}))
    moved_row = page.locator(f"tr[data-id='{moved_id}']")
    moved_row.locator("a.link").click()
    page.get_by_role("button", name="Редактировать", exact=True).click()
    status_field = page.locator(".field[data-name=status]")
    status_field.locator(".selectize-input").click()
    status_field.locator(".selectize-dropdown .option[data-value=Recycled]").click()
    page.get_by_role("button", name="Сохранить", exact=True).click()
    expect(status_field).to_have_text("Позже")
    page.get_by_role("heading").get_by_role("link", name="Лиды", exact=True).click()
    new_tab = tabs.get_by_role("button", name="Новый")
    leave = page.get_by_role("dialog").get_by_role("button", name="Да", exact=True)
    expect(new_tab.or_(leave)).to_be_visible()
    if leave.is_visible():
        leave.click()
    expect(new_tab).to_have_attribute("aria-pressed", "true")
    expect(rows.filter(has_text=prefix)).to_have_count(1)
    expect(moved_row).to_have_count(0)
    tabs.get_by_role("button", name="Позже").click()
    expect(moved_row).to_be_visible()
    tabs.get_by_role("button", name="Все").click()


def apply_column_filter(page, field, value=None, operator=None):
    header = page.locator(f"th[data-name='{field}']")
    header.locator(".column-filter-toggle").click()
    menu = header.locator("form.column-filter-menu")
    expect(menu).to_be_visible()
    if operator:
        menu.get_by_label("Условие фильтра").select_option(operator)
    if value is not None:
        control = menu.get_by_label("Значение фильтра")
        if operator:
            control.fill(value)
        else:
            control.select_option(value)
    menu.get_by_role("button", name="Применить").click()


def main():
    base = os.environ.get("ESPO_URL", "http://localhost:8080").rstrip("/")
    name = "CRM UI test " + uuid.uuid4().hex[:12]
    artifacts = Path(os.environ.get("LEADGEN_DATA", "./var")) / "test-artifacts"
    artifacts.mkdir(parents=True, exist_ok=True)
    lead_id = None
    status_fixtures = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            page.goto(base + "/")
            expect(page.locator("#login")).to_have_count(0, timeout=30000)
            expect(page.locator('a[data-action="create"]')).to_be_visible(timeout=30000)
            expect(page.locator('#navbar .menu-container')).to_have_count(0)
            check_status_tabs_and_filters(page, base, "StatusFixture" + uuid.uuid4().hex[:12], status_fixtures)
            page.screenshot(path=str(artifacts / "crm-leads.png"), full_page=True)
            page.locator('a[data-action="create"]').click()
            page.locator('input[data-name="accountName"]').fill(name)
            expect(page.locator('.field[data-name="assignedUser"]')).to_have_count(0)
            page.locator('input[data-name="website"]').fill("https://example.invalid/")
            note = page.locator('textarea[data-name="description"]')
            note.fill("Заметка из браузерного теста")
            note.press("End")
            note.press("Shift+Enter")
            note.type("Вторая строка")
            with page.expect_response(lambda response: "/api/v1/Lead" in response.url and
                                      response.request.method == "POST") as created:
                note.press("Enter")
            response = created.value
            assert response.ok, (f"UI create returned HTTP {response.status}; "
                                 f"origin={response.request.header_value('origin')}; "
                                 f"site={response.request.header_value('sec-fetch-site')}; "
                                 f"reason={response.header_value('x-status-reason')}")
            lead_id = response.json()["id"]
            saved_note = response.json().get("description", "")
            assert saved_note == "Заметка из браузерного теста\nВторая строка", repr(saved_note)
            expect(page.locator('.field[data-name="accountName"]')).to_contain_text(name)
            expect(page.locator('.field[data-name="description"]')).to_contain_text(
                "Заметка из браузерного тестаВторая строка")
            assert page.locator('[data-action="convert"]').count() == 0, "Convert action is still present"
            assert page.locator('[data-action="duplicate"]').count() == 0, "Duplicate action is still present"
            page.screenshot(path=str(artifacts / "crm-lead.png"), full_page=True)
            page.reload()
            expect(page.locator('.field[data-name="accountName"]')).to_contain_text(name, timeout=30000)
            # A new browser context has no cookies or localStorage from the first session.
            other_context = browser.new_context(viewport={"width": 1440, "height": 1000})
            try:
                other_page = other_context.new_page()
                other_page.goto(base + '/#Lead/view/' + lead_id)
                expect(other_page.locator('.field[data-name="accountName"]')).to_contain_text(name, timeout=30000)
                expect(other_page.locator('.field[data-name="description"]')).to_contain_text(
                    "Заметка из браузерного тестаВторая строка")
                expect(other_page.locator('#login')).to_have_count(0)
            finally:
                other_context.close()
            assert not errors, "Browser JavaScript errors: " + "; ".join(errors)
            print("Browser check passed: exact status tabs, column filters, creation, notes, reload, new session.")
            print("Screenshots: " + str(artifacts))
        except Exception:
            if page.locator("#login").count() == 0:
                page.screenshot(path=str(artifacts / "crm-failure.png"), full_page=True)
            print("Browser JavaScript errors:", errors)
            raise
        finally:
            for fixture_id in status_fixtures:
                response = context.request.delete(base + "/api/v1/Lead/" + fixture_id)
                assert response.ok, f"Fixture cleanup returned HTTP {response.status}"
            if lead_id:
                response = context.request.delete(base + "/api/v1/Lead/" + lead_id)
                assert response.ok, f"UI test cleanup returned HTTP {response.status}"
            context.close()
            browser.close()


if __name__ == "__main__":
    main()
