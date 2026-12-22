"""Independent evidence contract for a complete synthetic browser QA run."""
PUBLIC_ROUTES = {
    "/", "/shop", "/category/qa-collection", "/product/qa-product-1",
    "/product/qa-product-11", "/cart", "/login", "/register", "/forgot-password",
    "/order-lookup", "/stories", "/contact", "/faq", "/privacy", "/terms",
    "/shipping-returns", "/imprint", "/cookies", "/withdrawal-form",
}
MANAGER_ROUTES = {
    "/admin", "/admin/products", "/admin/products/new", "/admin/products/:synthetic-id/edit",
    "/admin/categories", "/admin/stories", "/admin/stories/new", "/admin/orders",
    "/admin/returns", "/admin/coupons", "/admin/bundles", "/admin/gift-cards",
    "/admin/customers", "/admin/reviews", "/admin/newsletter", "/admin/e-invoicing",
    "/admin/audit", "/admin/gdpr", "/admin/staff", "/admin/appearance",
    "/admin/branding", "/admin/settings", "/admin/orders/:synthetic-id",
}
MANAGER_CONTROL_CASES = {
    "/admin/orders": "orders-table", "/admin/customers": "customers-table",
    "/admin/gift-cards": "gift-confirmations", "/admin/newsletter": "newsletter-draft",
    "/admin/appearance": "design-contrast", "/admin/settings": "settings-dirty",
    "/admin/staff": "staff-password-match", "/admin/gdpr": "privacy-confirmations",
    "/admin/e-invoicing": "invoice-safety",
}
PUBLIC_AXE = {"/", "/shop", "/product/qa-product-11", "/login", "/register", "/contact", "/faq"}
MANAGER_AXE = {"/admin/products", "/admin/gift-cards", "/admin/settings", "/admin/orders/:synthetic-id"}
BASE_CHECKS = {
    "Manager password and real TOTP enrollment", "Manager recovery-code replay",
    "Customer signup and verified login",
    "Customer password change, logout revocation and changed-password login",
    "Checkout persisted pageshow simulation", "Variant cart, COD order and owner access",
    "Order access boundaries", "Browser CSP enforcement", "Registration CSRF boundary",
    "Stale Login form recovery", "No-JavaScript oracle negative controls",
}
COMMERCE_AXE = {"axe filled cart", "axe filled checkout", "axe COD success", "axe customer owned order"}
COD_EVIDENCE = {
    "Manager COD fulfilment and cash confirmation": (
        ("customer_mutation_denied", "premature_completion_denied", "missing_cash_confirmation_denied",
         "receipt_confirmed", "completion_replay_denied", "inventory_deducted_once",
         "customer_and_manager_status_match", "synthetic_only"),
        ["pending", "processing", "shipped", "completed"],
    ),
    "Manager COD cancellation and reservation release": (
        ("separate_order", "reservation_released", "physical_stock_unchanged", "cancellation_replay_denied",
         "customer_and_manager_status_match", "synthetic_only"),
        ["pending", "cancelled"],
    ),
}
WORKFLOW_LOCALE_STAGES = {"login", "registration", "customer-account", "manager-mfa", "manager-dashboard", "variant-product", "filled-cart", "filled-checkout", "cod-success", "owned-order"}


def has_axe(checks, name, locale):
    return any(item["check"] == name and item.get("locale") == locale
               and item.get("direction") == ("rtl" if locale in ("ckb", "ar", "kmr") else "ltr")
               and isinstance(item.get("axe"), dict)
               and item["axe"].get("version") == "4.11.0"
               and type(item["axe"].get("rule_count")) is int
               and item["axe"]["rule_count"] > 0
               and item["axe"].get("label_content_name_mismatch_included") is True
               and item["axe"].get("violations") == []
               and isinstance(item["axe"].get("incomplete"), list)
               and item.get("manual_review") == ("PENDING" if item["axe"]["incomplete"]
                                                else "No incomplete items returned; manual conformance NOT TESTED")
               for item in checks)


def missing_full_coverage(report):
    """Return exact missing check identifiers, even if a runner silently omitted work."""
    config = report["configuration"]
    checks = [item for item in report["checks"] if item.get("status") == "PASS"]
    names = {item["check"] for item in checks}
    missing = []
    locales = config["locales"]
    widths = config["widths"]
    edge_widths = {min(widths), max(widths)}
    nav_widths = edge_widths | {min(widths, key=lambda width: abs(width - 768))}
    required = BASE_CHECKS | (
        {"SIMULATED local verification", "SIMULATED local reset and new-password login"}
        if config["simulated_email"] else {"Offline Manager ownership approval"}
    )
    missing.extend(sorted(required - names))
    for label, (flags, history) in COD_EVIDENCE.items():
        if not any(item["check"] == label and item.get("history") == history
                   and all(item.get(flag) is True for flag in flags) for item in checks):
            missing.append(label)
    workflow_locale = config["locales"][0]
    if config.get("workflow_locale") != workflow_locale:
        missing.append("Workflow locale configuration")
    observed_stages = {item.get("stage") for item in checks if item["check"] == "Observed workflow locale"
                       and item.get("locale") == workflow_locale
                       and item.get("direction") == ("rtl" if workflow_locale in ("ckb", "ar", "kmr") else "ltr")}
    missing.extend(f"Observed workflow locale {workflow_locale} {stage}" for stage in sorted(WORKFLOW_LOCALE_STAGES - observed_stages))
    missing.extend(name for name in sorted(COMMERCE_AXE) if not has_axe(checks, name, workflow_locale))
    for locale in locales:
        if not any(item["check"] == "Retired license route" and item.get("locale") == locale
                   and item.get("http_status") == 410 and item.get("link_absent") is True for item in checks):
            missing.append(f"Retired license route {locale}")
        for route, case in MANAGER_CONTROL_CASES.items():
            if not any(item["check"] == "Manager frontend controls" and item.get("locale") == locale
                       and item.get("route") == route and item.get("case") == case
                       and item.get("width") == min(widths) and item.get("http_status") == 200
                       and item.get("javascript_errors") == 0 and item.get("no_submission") is True for item in checks):
                missing.append(f"Manager frontend controls {locale} {route}")
        for label, routes in (("Public route responsive smoke", PUBLIC_ROUTES),
                              ("Manager route responsive smoke", MANAGER_ROUTES)):
            actual = {
                item.get("route") for item in checks if item["check"] == label
                and item.get("locale") == locale and item.get("widths") == widths
                and item.get("http_status") == 200 and item.get("javascript_errors") == 0
            }
            missing.extend(f"{label} {locale} {route}" for route in sorted(routes - actual))
        for kind, routes in (("public", PUBLIC_AXE), ("Manager", MANAGER_AXE)):
            for route in sorted(routes):
                name = f"axe {kind} {locale} {route}"
                if not has_axe(checks, name, locale):
                    missing.append(name)
        for label in ("No-JavaScript localized Login", "Seller name in quick preview",
                      "Collection accessible group"):
            if not any(item["check"] == label and item.get("locale") == locale for item in checks):
                missing.append(f"{label} {locale}")
        if not any(item["check"] == "Quantity accessible controls" and item.get("locale") == locale
                   and all(item.get(flag) is True for flag in ("localized_labels", "distinct_symbol_labels", "keyboard_operates", "minimum_enforced"))
                   for item in checks):
            missing.append(f"Quantity accessible controls {locale}")
        if not any(item["check"] == "No-JavaScript product arrival rail" and item.get("locale") == locale
                   and item.get("native_scroll") is True and item.get("original_links") is True for item in checks):
            missing.append(f"No-JavaScript product arrival rail {locale}")
        rail_widths = {item.get("width") for item in checks if item["check"] == "Product arrival rail"
                       and item.get("locale") == locale
                       and all(item.get(flag) is True for flag in ("unique_links", "bounded_cards", "pause_preserves_position", "focus_no_jump", "native_click", "continuous_motion", "short_list_motion", "repeat_click", "scrollbar_hidden"))}
        missing.extend(f"Product arrival rail {locale} {width}" for width in sorted(set(widths) - rail_widths))
        for label, expected in (("Navigation keyboard regression", nav_widths),
                                ("Filter drawer keyboard regression", nav_widths),
                                ("Cookie dialog keyboard regression", edge_widths),
                                ("Cart drawer keyboard regression", edge_widths if config["cart_drawer"] else set())):
            actual = {item.get("width") for item in checks if item["check"] == label and item.get("locale") == locale
                      and (label != "Cart drawer keyboard regression" or
                           (item.get("focus_contained") is True
                            and item.get("escape_returns_visible_control") is True
                            and item.get("button_returns_visible_control") is True
                            and item.get("queued_close_preserves_focus") is True
                            and item.get("cycles") == 6))}
            missing.extend(f"{label} {locale} {width}" for width in sorted(expected - actual))
    return missing
