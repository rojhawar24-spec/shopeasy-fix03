import unittest
from request_budget import request_budget_delay
from browser_coverage import BASE_CHECKS, COD_EVIDENCE, COMMERCE_AXE, MANAGER_AXE, MANAGER_CONTROL_CASES, MANAGER_ROUTES, PUBLIC_AXE, PUBLIC_ROUTES, WORKFLOW_LOCALE_STAGES, missing_full_coverage


def complete(simulated=False, drawer=False):
    widths = [390, 768, 1440]
    locale = "kmr"
    checks = []
    def add(check, **details):
        checks.append({"check": check, "status": "PASS", **details})
    def axe(name):
        add(name, locale=locale, direction="rtl",
            axe={"version": "4.11.0", "rule_count": 100, "label_content_name_mismatch_included": True, "violations": [], "incomplete": []},
            manual_review="No incomplete items returned; manual conformance NOT TESTED")
    for check in BASE_CHECKS:
        add(check)
    for label, (flags, history) in COD_EVIDENCE.items():
        add(label, **{flag: True for flag in flags}, history=history.copy())
    for stage in WORKFLOW_LOCALE_STAGES:
        add("Observed workflow locale", stage=stage, locale=locale, direction="rtl")
    for check in COMMERCE_AXE:
        axe(check)
    for check in (("SIMULATED local verification", "SIMULATED local reset and new-password login")
                  if simulated else ("Offline Manager ownership approval",)):
        add(check)
    for label, routes in (("Public route responsive smoke", PUBLIC_ROUTES), ("Manager route responsive smoke", MANAGER_ROUTES)):
        for route in routes:
            add(label, locale=locale, route=route, widths=widths, http_status=200, javascript_errors=0)
    add("Retired license route", locale=locale, http_status=410, link_absent=True)
    for route, case in MANAGER_CONTROL_CASES.items():
        add("Manager frontend controls", locale=locale, route=route, case=case, width=min(widths), http_status=200, javascript_errors=0, no_submission=True)
    for kind, routes in (("public", PUBLIC_AXE), ("Manager", MANAGER_AXE)):
        for route in routes:
            axe(f"axe {kind} {locale} {route}")
    for label in ("No-JavaScript localized Login", "Seller name in quick preview",
                  "Collection accessible group"):
        add(label, locale=locale)
    add("Quantity accessible controls", locale=locale, localized_labels=True,
        distinct_symbol_labels=True, keyboard_operates=True, minimum_enforced=True)
    add("No-JavaScript product arrival rail", locale=locale, native_scroll=True, original_links=True)
    for width in widths:
        add("Product arrival rail", locale=locale, width=width, unique_links=True,
            bounded_cards=True, pause_preserves_position=True, focus_no_jump=True, native_click=True,
            continuous_motion=True, short_list_motion=True, repeat_click=True, scrollbar_hidden=True)
        add("Navigation keyboard regression", locale=locale, width=width)
        add("Filter drawer keyboard regression", locale=locale, width=width)
    for width in (390, 1440):
        add("Cookie dialog keyboard regression", locale=locale, width=width)
        if drawer:
            add("Cart drawer keyboard regression", locale=locale, width=width, focus_contained=True,
                escape_returns_visible_control=True, button_returns_visible_control=True,
                queued_close_preserves_focus=True, cycles=6)
    return {"configuration": {"locales": [locale], "workflow_locale": locale, "widths": widths, "simulated_email": simulated, "cart_drawer": drawer}, "checks": checks}


class RequestBudgetTests(unittest.TestCase):
    def headers(self, remaining="25", limit="300", reset="17", retry="17"):
        return {"ratelimit-limit": limit, "ratelimit-remaining": remaining,
                "ratelimit-reset": reset, "retry-after": retry}

    def test_budget_waits_for_real_policy(self):
        self.assertEqual(request_budget_delay(200, self.headers()), 0)
        self.assertEqual(request_budget_delay(200, self.headers(remaining="19")), 18)
        self.assertEqual(request_budget_delay(200, self.headers(remaining="0", limit="120")), 18)
        self.assertEqual(request_budget_delay(429, self.headers(remaining="0", retry="30")), 31)

    def test_budget_rejects_non_limit_errors_and_invalid_evidence(self):
        for status, headers in ((403, self.headers()), (500, self.headers()), (200, {}),
                                (200, self.headers(limit="999")), (200, self.headers(reset="61")),
                                (200, self.headers(remaining="301")), (429, self.headers(retry="999"))):
            with self.assertRaises(ValueError):
                request_budget_delay(status, headers)


class CoverageTests(unittest.TestCase):
    def test_complete_modes(self):
        for simulated in (False, True):
            for drawer in (False, True):
                self.assertEqual(missing_full_coverage(complete(simulated, drawer)), [])

    def test_every_missing_record_blocks_success(self):
        report = complete(True, True)
        for index in range(len(report["checks"])):
            altered = dict(report, checks=report["checks"][:index] + report["checks"][index + 1:])
            self.assertTrue(missing_full_coverage(altered), report["checks"][index])

    def test_failed_or_wrong_width_not_counted(self):
        report = complete()
        for item in report["checks"]:
            if item["check"] == "Manager route responsive smoke":
                item["widths"] = [390]
            if item["check"] == "No-JavaScript localized Login":
                item["status"] = "FAIL"
        missing = missing_full_coverage(report)
        self.assertIn("Manager route responsive smoke kmr /admin", missing)
        self.assertIn("No-JavaScript localized Login kmr", missing)

    def test_wrong_workflow_locale_or_direction_not_counted(self):
        report = complete()
        next(item for item in report["checks"] if item["check"] == "axe filled cart")["locale"] = "en"
        next(item for item in report["checks"] if item["check"] == "Observed workflow locale" and item["stage"] == "filled-checkout")["direction"] = "ltr"
        missing = missing_full_coverage(report)
        self.assertIn("axe filled cart", missing)
        self.assertIn("Observed workflow locale kmr filled-checkout", missing)

    def test_incomplete_drawer_focus_evidence_not_counted(self):
        report = complete(drawer=True)
        next(item for item in report["checks"] if item["check"] == "Cart drawer keyboard regression" and item["width"] == 390)["cycles"] = 1
        self.assertIn("Cart drawer keyboard regression kmr 390", missing_full_coverage(report))

    def test_incomplete_quantity_accessibility_evidence_not_counted(self):
        for flag in ("localized_labels", "distinct_symbol_labels", "keyboard_operates", "minimum_enforced"):
            report = complete()
            next(item for item in report["checks"] if item["check"] == "Quantity accessible controls").pop(flag)
            self.assertIn("Quantity accessible controls kmr", missing_full_coverage(report))

    def test_incomplete_arrival_rail_evidence_not_counted(self):
        for flag in ("unique_links", "bounded_cards", "pause_preserves_position", "focus_no_jump", "native_click", "continuous_motion", "short_list_motion", "repeat_click", "scrollbar_hidden"):
            report = complete()
            next(item for item in report["checks"] if item["check"] == "Product arrival rail" and item["width"] == 390).pop(flag)
            self.assertIn("Product arrival rail kmr 390", missing_full_coverage(report))

    def test_manager_control_evidence_must_be_complete(self):
        for key, invalid in (("case", "wrong"), ("width", 1440), ("http_status", 500), ("javascript_errors", 1), ("no_submission", False)):
            report = complete()
            next(item for item in report["checks"] if item["check"] == "Manager frontend controls" and item["route"] == "/admin/gdpr")[key] = invalid
            self.assertIn("Manager frontend controls kmr /admin/gdpr", missing_full_coverage(report))

    def test_cod_evidence_requires_each_actual_assertion_and_ordered_history(self):
        for label, (flags, history) in COD_EVIDENCE.items():
            for flag in flags:
                report = complete()
                next(item for item in report["checks"] if item["check"] == label).pop(flag)
                self.assertIn(label, missing_full_coverage(report))
            report = complete()
            next(item for item in report["checks"] if item["check"] == label)["history"] = list(reversed(history))
            self.assertIn(label, missing_full_coverage(report))

    def test_axe_requires_rule_scope_and_manual_review_evidence(self):
        name = "axe public kmr /shop"
        for key, invalid in (("rule_count", 0), ("rule_count", True),
                             ("label_content_name_mismatch_included", False), ("incomplete", None)):
            report = complete()
            next(item for item in report["checks"] if item["check"] == name)["axe"][key] = invalid
            self.assertIn(name, missing_full_coverage(report))
        report = complete()
        check = next(item for item in report["checks"] if item["check"] == name)
        check["axe"]["incomplete"] = [{"id": "contrast"}]
        self.assertIn(name, missing_full_coverage(report))
        check["manual_review"] = "PENDING"
        self.assertNotIn(name, missing_full_coverage(report))

    def test_axe_placeholder_not_counted(self):
        report = complete()
        next(item for item in report["checks"] if item["check"] == "axe public kmr /shop").pop("axe")
        self.assertIn("axe public kmr /shop", missing_full_coverage(report))


if __name__ == "__main__":
    unittest.main()
