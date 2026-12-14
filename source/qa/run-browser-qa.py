#!/usr/bin/env python3
"""Disposable, loopback-only buyer QA. Never prints raw browser/server errors."""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
import datetime as dt
import hashlib
import hmac
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import queue
import re
import secrets
import shutil
import sqlite3
import struct
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, urlsplit


class QaFailure(Exception):
    """Only static, public check identifiers belong in this exception."""


def require(condition, code):
    if not condition:
        raise QaFailure(code)


def safe_environment():
    # Do not inherit deployment secrets, NODE_OPTIONS, Python paths or browser state.
    allowed = {"PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL"}
    return {key: value for key, value in os.environ.items() if key.upper() in allowed}


@contextmanager
def selected_playwright_node(executable):
    # Playwright's pinned Python wheel otherwise selects its bundled Node binary.
    # Restore the caller's environment when this module is used in-process.
    previous = os.environ.get("PLAYWRIGHT_NODEJS_PATH")
    os.environ["PLAYWRIGHT_NODEJS_PATH"] = str(executable)
    try:
        yield
    finally:
        if previous is None:
            os.environ.pop("PLAYWRIGHT_NODEJS_PATH", None)
        else:
            os.environ["PLAYWRIGHT_NODEJS_PATH"] = previous


def require_clean_source(root):
    # Inspect only path/directory-entry metadata, never private file contents.
    env_file = root / ".env"
    require(not env_file.is_symlink() and not env_file.exists(), "source-must-not-contain-dotenv")
    for relative in ("data", ".venv", "public/uploads"):
        private = root / relative
        require(not private.is_symlink(), "source-private-path-symlink")
        if private.exists():
            require(private.is_dir(), "source-private-path-not-directory")
            with os.scandir(private) as entries:
                require(all(entry.name == ".gitkeep" and entry.is_file(follow_symlinks=False) for entry in entries), "source-private-path-not-empty")


class Fixture:
    def __init__(self, args):
        self.args = args
        self.process = None
        self.temporary = None
        self.messages = queue.Queue()

    def __enter__(self):
        try:
            require_clean_source(self.args.app_root)
            self.temporary = tempfile.TemporaryDirectory(prefix="shopeasy-buyer-qa-")
            self.private = Path(self.temporary.name)
            self.private.chmod(0o700)
            (self.private / ".qa-owner").write_text(secrets.token_hex(32), encoding="utf-8")
            runtime = self.private / "runtime"
            runtime.mkdir()

            def ignore(directory, names):
                require(not any(Path(directory, name).is_symlink() for name in names), "runtime-source-symlink-not-permitted")
                return [name for name in names if name.startswith(".env") or name in {".venv", ".git", "node_modules", "data", "uploads", "__pycache__"}]

            # Deliberately never traverse .env, data/, .venv, qa/ or user uploads.
            for name in ("src", "views", "public", "generated"):
                require(not (self.args.app_root / name).is_symlink(), "runtime-source-directory-symlink")
                shutil.copytree(self.args.app_root / name, runtime / name, ignore=ignore)
            require(not (self.args.app_root / "package.json").is_symlink(), "runtime-package-symlink")
            shutil.copyfile(self.args.app_root / "package.json", runtime / "package.json")
            # db.js now imports the PostgreSQL settings batcher even for SQLite.
            # Copy only this checked-in runtime dependency, not credentials or databases.
            postgres = self.args.app_root / "postgres"
            batcher = postgres / "settings-batcher.mjs"
            require(not postgres.is_symlink() and batcher.is_file() and not batcher.is_symlink(), "runtime-settings-batcher-missing-or-linked")
            (runtime / "postgres").mkdir()
            shutil.copyfile(batcher, runtime / "postgres" / "settings-batcher.mjs")
            source_files = sorted(path for path in runtime.rglob("*") if path.is_file())
            self.source_manifest = [{"path": path.relative_to(runtime).as_posix(), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()} for path in source_files]
            manifest = "\n".join(entry["path"] + ":" + entry["sha256"] for entry in self.source_manifest)
            self.source_fingerprint = {"sha256": hashlib.sha256(manifest.encode()).hexdigest(), "files": len(source_files), "scope": "Copied src, views, public excluding uploads, generated, package.json and postgres/settings-batcher.mjs"}
            env = safe_environment()
            env.update({"NODE_ENV": "test", "HOME": str(self.private), "USERPROFILE": str(self.private)})
            self.process = subprocess.Popen(
                [self.args.node, str(Path(__file__).with_name("fixture-server.mjs")), str(runtime), str(self.args.app_root), str(self.private), "simulated-email" if self.args.simulated_email else "disabled-email", "enabled-cart-drawer" if getattr(self.args, "cart_drawer", False) else "default-cart-drawer"],
                cwd=self.private, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL, text=True, encoding="utf-8", bufsize=1,
            )

            def read_protocol():
                for line in self.process.stdout:
                    try:
                        self.messages.put(json.loads(line))
                    except (ValueError, TypeError):
                        self.messages.put({"event": "protocol-error"})
                self.messages.put({"event": "closed"})

            self.reader = threading.Thread(target=read_protocol, daemon=True)
            self.reader.start()
            self.metadata = self.receive(90)
            require(self.metadata.get("event") == "ready", "fixture-startup-" + self.metadata.get("stage", "unknown") + "-" + self.metadata.get("kind", "unknown"))
            self.base = "http://127.0.0.1:" + str(self.metadata["port"])
            return self
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def receive(self, timeout=10):
        try:
            return self.messages.get(timeout=timeout)
        except queue.Empty:
            raise QaFailure("fixture-protocol-timeout") from None

    def mail(self, recipient, kind):
        for _ in range(40):
            self.process.stdin.write(json.dumps({"command": "mail", "recipient": recipient, "kind": kind}) + "\n")
            self.process.stdin.flush()
            response = self.receive()
            require(response.get("event") == "mail", "simulated-mail-protocol")
            if response.get("message"):
                return response["message"]
            time.sleep(0.1)
        raise QaFailure("simulated-mail-not-produced")

    def __exit__(self, *_):
        if self.process:
            if self.process.poll() is None:
                try:
                    self.process.stdin.write('{"command":"stop"}\n')
                    self.process.stdin.flush()
                    self.process.wait(timeout=10)
                except (OSError, subprocess.TimeoutExpired):
                    self.process.kill()
                    self.process.wait(timeout=10)
            for stream in (self.process.stdin, self.process.stdout):
                if stream:
                    stream.close()
        if self.temporary:
            self.temporary.cleanup()


def totp(seed):
    key = base64.b32decode(seed + "=" * ((8 - len(seed) % 8) % 8))
    digest = hmac.new(key, struct.pack(">Q", int(time.time() // 30)), hashlib.sha1).digest()
    offset = digest[-1] & 15
    return str((struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7fffffff) % 1000000).zfill(6)


_oracle_spec = importlib.util.spec_from_file_location("shopeasy_qa_login_oracle", Path(__file__).with_name("login_oracle.py"))
_oracle = importlib.util.module_from_spec(_oracle_spec)
_oracle_spec.loader.exec_module(_oracle)
LOGIN_HEADINGS = _oracle.LOGIN_HEADINGS


def nojs_login_oracle(page, response, locale):
    try:
        _oracle.assert_login_page(page, response, locale)
    except AssertionError:
        raise QaFailure("nojs-login-shared-oracle-rejected") from None
    require(page.locator("[data-password-toggle]").is_hidden(), "nojs-login-hidden-js-control")


class Audit:
    def __init__(self, args):
        self.args = args
        self.phase = "setup"
        self.checkpoint = ""
        self.workflow_locale = args.locales[0]
        self.secret_values = set()
        self.results = {"started_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "status": "RUNNING", "runtime": {"python": sys.version.split()[0], "platform": sys.platform}, "configuration": {"suite": args.suite, "locales": args.locales, "widths": args.widths, "screenshots": args.screenshots, "email": "SIMULATED local intercepted provider; no actual delivery" if args.simulated_email else "DISABLED; delivery NOT TESTED"}, "checks": [], "limitations": ["Actual Windows PowerShell 5.1 execution NOT TESTED in Linux audit", "Source ownership UNKNOWN", "No live inbox delivery, provider payment/settlement/refunds, Peppol delivery, full manual WCAG review or screen-reader/device matrix tested", "Axe incomplete items require manual disposition; automated checks are not WCAG certification"]}
        self.results["configuration"]["cart_drawer"] = bool(getattr(args, "cart_drawer", False))
        self.results["configuration"]["simulated_email"] = bool(args.simulated_email)
        self.results["configuration"]["workflow_locale"] = self.workflow_locale

    def redact(self, value):
        if isinstance(value, str):
            for secret in self.secret_values:
                if secret:
                    value = value.replace(secret, "[REDACTED]")
            value = re.sub(r"([?&](?:token|code|key|session|csrf)=)[^&\s\"']+", r"\1[REDACTED]", value, flags=re.I)
            return re.sub(r"\[value=[^\]]*\]", "[value=REDACTED]", value, flags=re.I)
        if isinstance(value, dict):
            return {key: self.redact(item) for key, item in value.items()}
        if isinstance(value, list):
            return [self.redact(item) for item in value]
        return value

    def save(self):
        report = self.args.output / "browser-results.json"
        temporary = report.with_suffix(".tmp")
        temporary.write_text(json.dumps(self.redact(self.results), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temporary.replace(report)

    def record(self, name, **details):
        self.results["checks"].append({"check": name, "status": "PASS", **details})
        self.save()

    def run(self, name, function):
        self.phase = name
        self.checkpoint = ""
        try:
            function()
            return True
        except Exception as error:
            # Raw Playwright exceptions contain locator values, URLs and source excerpts.
            reason = str(error) if isinstance(error, QaFailure) else type(error).__name__
            self.results["checks"].append({"check": name, "status": "FAIL", "reason": reason, "checkpoint": self.checkpoint})
            self.save()
            print(f"FAIL: {name} [{reason}; checkpoint={self.checkpoint or 'unspecified'}]", flush=True)
            return False

    def goto(self, page, route):
        response = page.goto(self.fixture.base + route, wait_until="domcontentloaded")
        # Preserve actual rate limiting; allow one window to expire, never weaken the app.
        for _ in range(8):
            if response.status != 429:
                break
            page.wait_for_timeout(10000)
            response = page.goto(self.fixture.base + route, wait_until="domcontentloaded")
        return response

    def ensure_request_budget(self, context, admin_order_id=None):
        # The whole fixture shares a real loopback IP. An extended suite can
        # exhaust its ordinary rate budget even while all app behavior is correct.
        # Probe only safe GET endpoints and wait for the real server reset.
        # Never change production limits, spoof an IP, or retry a mutation.
        from request_budget import request_budget_delay
        routes = ["/session/csrf"]
        if admin_order_id is not None:
            require(str(admin_order_id).isdigit(), "budget-synthetic-order-id")
            routes.append("/admin/orders/" + str(admin_order_id))
        for route in routes:
            for _ in range(3):
                response = context.request.get(self.fixture.base + route, max_redirects=0)
                status, headers = response.status, response.headers
                response.dispose()
                require(status in (200, 429), "budget-probe-http-" + str(status))
                try:
                    delay = request_budget_delay(status, headers)
                except ValueError:
                    raise QaFailure("budget-invalid-rate-limit-evidence") from None
                if delay == 0:
                    break
                time.sleep(delay)
            else:
                raise QaFailure("budget-window-not-restored")

    def context(self, **options):
        context = self.browser.new_context(**options)
        # Block all non-fixture browser traffic, including remote images and analytics.
        base = self.fixture.base
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
        context.set_default_timeout(15000)
        context.add_cookies([{"name": "shop_lang", "value": self.workflow_locale, "url": base}])
        return context

    def observed_workflow_locale(self, page, stage):
        html = page.locator("html")
        locale = (html.get_attribute("lang") or "").split("-")[0]
        direction = html.get_attribute("dir")
        require(locale == self.workflow_locale, "workflow-locale-" + stage)
        require(direction == ("rtl" if locale in ("ckb", "ar", "kmr") else "ltr"), "workflow-direction-" + stage)
        self.record("Observed workflow locale", stage=stage, locale=locale, direction=direction)

    @staticmethod
    def dismiss(page):
        button = page.locator("[data-cookie-reject]").first
        if button.is_visible():
            button.click()

    def submit(self, page, form):
        with page.expect_navigation(wait_until="domcontentloaded"):
            form.locator('button[type="submit"]').click()

    def login(self, page, credentials):
        require(self.goto(page, "/login").status == 200, "login-form-status")
        self.observed_workflow_locale(page, "login")
        self.dismiss(page)
        form = page.locator('form[action="/login"]')
        form.locator('[name="email"]').fill(credentials["email"])
        form.locator('[name="password"]').fill(credentials["password"])
        self.submit(page, form)

    def logout(self, page, context):
        prior_cookies = context.cookies(self.fixture.base)
        token = page.locator('meta[name="csrf-token"]').get_attribute("content")
        response = context.request.post(self.fixture.base + "/logout", form={"_csrf": token}, max_redirects=0)
        require(response.status in (302, 303), "logout-redirect")
        require(context.request.get(self.fixture.base + "/account", max_redirects=0).status in (302, 303), "logout-session-revoked")
        replay = self.context()
        try:
            replay.add_cookies(prior_cookies)
            require(replay.request.get(self.fixture.base + "/account", max_redirects=0).status in (302, 303), "logout-prior-cookie-replay-rejected")
        finally:
            replay.close()

    def customer_auth(self):
        self.customer = self.context()
        self.customer_page = page = self.customer.new_page()
        self.credentials = {"email": "customer-" + secrets.token_hex(8) + "@example.test", "password": secrets.token_urlsafe(24)}
        self.secret_values.update(self.credentials.values())
        require(self.goto(page, "/register").status == 200, "signup-form-status")
        self.observed_workflow_locale(page, "registration")
        self.dismiss(page)
        form = page.locator('form[action="/register"]')
        for key, value in {"fullName": "Synthetic QA Customer", "email": self.credentials["email"], "password": self.credentials["password"], "confirmPassword": self.credentials["password"]}.items():
            form.locator(f'[name="{key}"]').fill(value)
        form.locator('[name="termsAccepted"]').check()
        self.submit(page, form)
        require(urlsplit(page.url).path == "/register" and page.locator('.auth-next-step[role="status"]').is_visible(), "signup-generic-pending-notice")
        require(self.customer.request.get(self.fixture.base + "/account", max_redirects=0).status in (302, 303), "signup-remains-anonymous")
        if self.args.simulated_email:
            mail = self.fixture.mail(self.credentials["email"], "verify")
            self.secret_values.add(mail["token"])
            require(self.goto(page, "/verify-email?token=" + mail["token"]).status == 200, "simulated-verification-password-form")
            require(self.customer.request.get(self.fixture.base + "/account", max_redirects=0).status in (302, 303), "verification-get-remains-anonymous")
            verification = page.locator('form[action="/verify-email"]')
            verification.locator('[name="password"]').fill(self.credentials["password"])
            self.submit(page, verification)
            require(urlsplit(page.url).path == "/login" and parse_qs(urlsplit(page.url).query).get("verified") == ["1"], "simulated-verification-token-and-original-password-completed")
            require(self.customer.request.get(self.fixture.base + "/verify-email?token=" + mail["token"]).status == 400, "verification-token-replay-rejected")
            self.login(page, self.credentials)
            require(urlsplit(page.url).path == "/account", "email-verified-customer-login")
            self.record("SIMULATED local verification", read_only_get=True, token_and_original_password_required=True, first_use_accepted=True, token_replay_rejected=True, actual_inbox_delivery="NOT TESTED")
        else:
            self.login(page, self.credentials)
            require(urlsplit(page.url).path == "/login" and page.locator('#auth-error[role="alert"]').is_visible(), "pending-signup-login-rejected")
            # Reuse the Manager context authenticated by real TOTP and recovery
            # codes. Activation must go through the guarded form, never a fixture
            # database write that would bypass the shipped ownership policy.
            manager_page = self.manager_page
            require(self.goto(manager_page, "/admin/customers?search=" + self.credentials["email"]).status == 200, "pending-customer-manager-page")
            row = manager_page.locator("tbody tr").filter(has=manager_page.get_by_text(self.credentials["email"], exact=True))
            require(row.count() == 1, "pending-customer-exact-row")
            row.locator("details > summary").click()
            approval = row.locator('form[action$="/approve-registration"]')
            fresh_password = secrets.token_urlsafe(24)
            self.secret_values.add(fresh_password)
            approval.locator('[name="password"]').fill(fresh_password)
            approval.locator('[name="confirmPassword"]').fill(fresh_password)
            approval.locator('[name="identityConfirmed"]').check()
            self.submit(manager_page, approval)
            require(urlsplit(manager_page.url).path == "/admin/customers" and parse_qs(urlsplit(manager_page.url).query).get("registration") == ["approved"], "offline-manager-approval-completed")
            self.login(page, self.credentials)
            require(urlsplit(page.url).path == "/login" and page.locator('#auth-error[role="alert"]').is_visible(), "original-pending-password-rejected-after-approval")
            self.credentials["password"] = fresh_password
            self.login(page, self.credentials)
            require(urlsplit(page.url).path == "/account", "approved-customer-fresh-password-login")
            self.record("Offline Manager ownership approval", original_password_rejected=True, fresh_password_login=True, identity_confirmation="SYNTHETIC fixture customer")
        require(urlsplit(page.url).path == "/account", "verified-customer-login-account")
        self.observed_workflow_locale(page, "customer-account")
        self.record("Customer signup and verified login", registration_pending=True, signed_in_after_verification=True)
        self.goto(page, "/account/security")
        form = page.locator('form[action="/account/security"]')
        changed = secrets.token_urlsafe(24)
        self.secret_values.add(changed)
        for key, value in {"currentPassword": self.credentials["password"], "newPassword": changed, "confirmPassword": changed}.items():
            form.locator(f'[name="{key}"]').fill(value)
        self.submit(page, form)
        require(page.locator('.auth-card .success-alert[role="status"]').is_visible(), "password-change-confirmed")
        require(all(not value for value in page.locator('input[type="password"]').evaluate_all("els=>els.map(e=>e.value)")), "password-fields-cleared")
        self.credentials["password"] = changed
        self.logout(page, self.customer)
        self.login(page, self.credentials)
        require(urlsplit(page.url).path == "/account", "changed-password-login")
        self.record("Customer password change, logout revocation and changed-password login", password_fields_cleared=True, logout_revoked_session=True)
        if self.args.simulated_email:
            self.logout(page, self.customer)
            self.goto(page, "/forgot-password")
            form = page.locator('form[action="/forgot-password"]').first
            form.locator('[name="email"]').fill(self.credentials["email"])
            self.submit(page, form)
            require(page.locator(".auth-next-step").is_visible(), "reset-generic-notice")
            mail = self.fixture.mail(self.credentials["email"], "reset")
            self.secret_values.add(mail["code"])
            reset = secrets.token_urlsafe(24)
            self.secret_values.add(reset)
            form = page.locator('form[action="/forgot-password"]').filter(has=page.locator('input[name="action"][value="reset"]'))
            for key, value in {"code": mail["code"], "password": reset, "confirmPassword": reset}.items():
                form.locator(f'[name="{key}"]').fill(value)
            self.submit(page, form)
            require(urlsplit(page.url).path == "/login" and "reset=1" in page.url, "simulated-reset-completed")
            self.credentials["password"] = reset
            self.login(page, self.credentials)
            require(urlsplit(page.url).path == "/account", "reset-password-login")
            self.record("SIMULATED local reset and new-password login", actual_inbox_delivery="NOT TESTED")

    def manager_auth(self):
        self.manager = self.context()
        self.manager_page = page = self.manager.new_page()
        self.manager_errors = []
        page.on("pageerror", lambda _: self.manager_errors.append(True))
        self.login(page, self.fixture.metadata["manager"])
        require(urlsplit(page.url).path == "/mfa/setup", "manager-mfa-enrollment-required")
        self.observed_workflow_locale(page, "manager-mfa")
        seed = page.locator("#manual-secret").inner_text().replace(" ", "")
        self.secret_values.add(seed)
        # Avoid a code expiring between calculation and browser submission.
        if time.time() % 30 > 27:
            page.wait_for_timeout(3100)
        form = page.locator('form[action="/mfa/verify"]')
        form.locator('[name="code"]').fill(totp(seed))
        self.submit(page, form)
        codes = page.locator(".mfa-recovery-codes code").all_text_contents()
        require(len(codes) >= 2, "manager-recovery-codes-created")
        self.secret_values.update(codes)
        require(self.goto(page, "/admin").status == 200, "manager-dashboard-after-totp")
        self.observed_workflow_locale(page, "manager-dashboard")
        self.record("Manager password and real TOTP enrollment", dashboard_access=True, recovery_codes_displayed=True)
        for code, accepted in ((codes[0], True), (codes[0], False), (codes[1], True)):
            if accepted or code == codes[0] and urlsplit(page.url).path != "/mfa/verify":
                self.logout(page, self.manager)
                self.login(page, self.fixture.metadata["manager"])
            require(urlsplit(page.url).path == "/mfa/verify", "manager-mfa-challenge")
            form = page.locator('form[action="/mfa/verify"]')
            form.locator('[name="code"]').fill(code)
            self.submit(page, form)
            if accepted:
                require(urlsplit(page.url).path == "/admin", "manager-recovery-first-use")
            else:
                require(urlsplit(page.url).path == "/mfa/verify" and page.locator('[role="alert"]').is_visible(), "manager-recovery-replay-rejected")
        self.record("Manager recovery-code replay", first_use_accepted=True, replay_rejected=True, another_code_accepted=True)

    def fill_checkout(self, page):
        form = page.locator('form[action="/checkout"]')
        values = {"customerEmail": self.credentials["email"], "customerPhone": "+442079460000", "shippingName": "Synthetic QA Customer", "shippingAddress": "1 Test Street", "shippingCity": "London", "shippingPostalCode": "SW1A 1AA"}
        for key, value in values.items():
            form.locator(f'[name="{key}"]').fill(value)
        form.locator('[name="shippingCountry"]').select_option(value="United Kingdom")
        form.locator('[name="paymentMethod"][value="cash_on_delivery"]').check()
        form.locator('[name="termsAccepted"]').check()
        require(form.evaluate("form=>form.checkValidity()"), "checkout-valid-form")
        return form

    def commerce(self):
        page = self.customer_page
        require(self.goto(page, "/product/qa-product-11").status == 200, "variant-product-status")
        self.observed_workflow_locale(page, "variant-product")
        page.locator("[data-option-one-select]").select_option(value="Small")
        self.submit(page, page.locator('form[action="/cart/add"]'))
        require(self.goto(page, "/cart").status == 200, "cart-status")
        self.observed_workflow_locale(page, "filled-cart")
        require("QA product 11" in page.locator("main").inner_text() and "Small" in page.locator("main").inner_text(), "cart-selected-variant")
        if self.axe_source:
            self.axe(page, "axe filled cart")
        require(self.goto(page, "/checkout").status == 200, "checkout-status")
        self.observed_workflow_locale(page, "filled-checkout")
        form = self.fill_checkout(page)
        if self.axe_source:
            self.axe(page, "axe filled checkout")
        # This is explicitly a lifecycle-event simulation, not actual BFCache restoration.
        submitted_requests = []
        def observed_request(request):
            if request.method == "POST" and urlsplit(request.url).path == "/checkout":
                submitted_requests.append(True)
        page.on("request", observed_request)
        # dispatchEvent invokes listeners; it does not invoke native form submission.
        form.evaluate('form=>form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))')
        require(form.locator('button[type="submit"]').is_disabled(), "checkout-submit-once-disabled")
        page.evaluate('window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}))')
        restored = not form.locator('button[type="submit"]').is_disabled()
        page.remove_listener("request", observed_request)
        require(not submitted_requests, "checkout-simulation-no-order-post")
        self.results["checks"].append({"check": "Checkout persisted pageshow simulation", "status": "PASS" if restored else "FAIL", "button_restored": restored, "order_posts_during_simulation": 0, "actual_history_restoration": "NOT TESTED"})
        self.save()
        page.reload(wait_until="domcontentloaded")
        self.submit(page, self.fill_checkout(page))
        require(urlsplit(page.url).path == "/checkout/success", "cod-order-success")
        self.observed_workflow_locale(page, "cod-success")
        self.order_id = parse_qs(urlsplit(page.url).query)["order"][0]
        require(self.order_id.isdigit(), "cod-order-id")
        if self.axe_source:
            self.axe(page, "axe COD success")
        require(self.customer.request.get(self.fixture.base + "/account/order/" + self.order_id).status == 200, "owned-order-access")
        require(self.customer.request.get(self.fixture.base + "/admin", max_redirects=0).status == 403, "customer-manager-access-denied")
        self.record("Variant cart, COD order and owner access", owner_order_status=200, customer_manager_status=403, live_payment="NOT TESTED")
        if self.axe_source:
            require(self.goto(page, "/account/order/" + self.order_id).status == 200, "owned-order-page-status")
            self.observed_workflow_locale(page, "owned-order")
            self.axe(page, "axe customer owned order")
        guest = self.context()
        guest_page = guest.new_page()
        self.goto(guest_page, "/account/order/" + self.order_id)
        require(urlsplit(guest_page.url).path == "/login", "guest-order-login-required")
        require(guest.request.get(self.fixture.base + "/checkout/success?order=" + self.order_id, max_redirects=0).status in (302, 303, 403, 404), "guest-success-denied")
        guest.close()
        other = self.context()
        other_page = other.new_page()
        self.login(other_page, self.fixture.metadata["other"])
        require(urlsplit(other_page.url).path == "/account", "other-customer-login")
        require(other.request.get(self.fixture.base + "/account/order/" + self.order_id, max_redirects=0).status in (403, 404), "other-customer-order-denied")
        require(other.request.get(self.fixture.base + "/checkout/success?order=" + self.order_id, max_redirects=0).status in (302, 303, 403, 404), "other-customer-success-denied")
        other.close()
        self.record("Order access boundaries", guest_login_required=True, other_customer_denied=True)

    def cod_snapshot(self, order_id):
        # Independent, read-only observation of the disposable fixture database.
        # Do not export order/customer identifiers, addresses, tokens or row contents.
        database = self.fixture.private / "fixture.db"
        require(database.is_file() and (self.fixture.private / ".qa-owner").is_file(), "cod-private-fixture-database")
        connection = sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=10)
        try:
            connection.execute("PRAGMA query_only=ON")
            rows = connection.execute("""
                SELECT o.status, o.payment_reference, o.payment_provider, oi.quantity,
                       v.stock, v.reserved_stock, v.option_value
                FROM orders o JOIN order_items oi ON oi.order_id=o.id
                JOIN product_variants v ON v.id=oi.variant_id AND v.product_id=oi.product_id
                WHERE o.id=?
            """, (int(order_id),)).fetchall()
            require(len(rows) == 1, "cod-single-variant-line")
            state, reference, provider, quantity, stock, reserved, variant = rows[0]
            require(provider == "cash_on_delivery" and quantity == 1 and variant == "Small", "cod-expected-variant-order")
            history = [row[0] for row in connection.execute(
                "SELECT to_status FROM order_status_history WHERE order_id=? ORDER BY id", (int(order_id),))]
            return state, reference or "", stock, reserved, history
        finally:
            connection.close()

    def assert_cod_state(self, order_id, state, stock, reserved, history, received=False):
        actual = self.cod_snapshot(order_id)
        require(actual == (state, "cash_received:" + order_id if received else "", stock, reserved, history),
                "cod-persisted-" + state)
        for page, path in ((self.manager_page, "/admin/orders/"), (self.customer_page, "/account/order/")):
            require(self.goto(page, path + order_id).status == 200, "cod-order-page-" + state)
            require(page.locator("section.page-head .status.status-" + state).first.is_visible(),
                    "cod-role-visible-" + state)

    def rejected_cod_action(self, order_id, state, error, *, customer=False, confirm=False):
        page = self.customer_page if customer else self.manager_page
        context = self.customer if customer else self.manager
        self.checkpoint = "cod-reject-" + state + ("-customer" if customer else "-" + str(error))
        self.ensure_request_budget(context, None if customer else order_id)
        token = page.locator('meta[name="csrf-token"]').get_attribute("content")
        require(isinstance(token, str) and len(token) >= 20, "cod-action-csrf")
        self.secret_values.add(token)
        fields = {"_csrf": token, "id": order_id, "status": state}
        if confirm:
            fields["confirmCashReceived"] = "yes"
        response = context.request.post(self.fixture.base + "/admin/orders/status", form=fields, max_redirects=0)
        if customer:
            require(response.status == 403, "cod-customer-mutation-http-" + str(response.status))
        else:
            location = urlsplit(response.headers.get("location", ""))
            require(response.status == 303, "cod-invalid-action-http-" + str(response.status))
            require(location.path == "/admin/orders/" + order_id, "cod-invalid-action-redirect")
            require(parse_qs(location.query).get("statusError") == [error], "cod-invalid-action-error-code")

    def submit_cod_action(self, order_id, state, *, confirm=False):
        self.checkpoint = "cod-submit-" + state
        page = self.manager_page
        self.ensure_request_budget(self.manager, order_id)
        require(self.goto(page, "/admin/orders/" + order_id).status == 200, "cod-manager-action-page")
        form = page.locator('form[action="/admin/orders/status"]').filter(
            has=page.locator('input[name="status"][value="' + state + '"]'))
        require(form.count() == 1 and form.is_visible(), "cod-manager-action-visible")
        if confirm:
            checkbox = form.locator('input[name="confirmCashReceived"]')
            require(checkbox.count() == 1 and checkbox.get_attribute("required") is not None
                    and not checkbox.is_checked(), "cod-cash-confirmation-required")
            checkbox.check()
        page.once("dialog", lambda dialog: dialog.accept())
        self.submit(page, form)
        target = urlsplit(page.url)
        require(target.path == "/admin/orders/" + order_id and not target.query, "cod-manager-action-success")

    def manager_fulfilment(self):
        # Preserve the original pending-order smoke/axe checks; exercise actual
        # manager form submissions afterward on the same isolated order.
        for context in (self.manager, self.customer):
            context.add_cookies([{"name": "shop_lang", "value": self.workflow_locale, "url": self.fixture.base}])
        oid = self.order_id
        self.manager_errors.clear()
        history = ["pending"]
        self.assert_cod_state(oid, "pending", 12, 1, history)
        self.rejected_cod_action(oid, "processing", None, customer=True)
        self.rejected_cod_action(oid, "completed", "order", confirm=True)
        self.assert_cod_state(oid, "pending", 12, 1, history)
        self.submit_cod_action(oid, "processing")
        history += ["processing"]
        self.assert_cod_state(oid, "processing", 12, 1, history)
        self.submit_cod_action(oid, "shipped")
        history += ["shipped"]
        self.assert_cod_state(oid, "shipped", 12, 1, history)
        self.rejected_cod_action(oid, "completed", "cash-confirmation")
        self.assert_cod_state(oid, "shipped", 12, 1, history)
        self.submit_cod_action(oid, "completed", confirm=True)
        history += ["completed"]
        self.assert_cod_state(oid, "completed", 11, 0, history, received=True)
        self.rejected_cod_action(oid, "completed", "order", confirm=True)
        self.assert_cod_state(oid, "completed", 11, 0, history, received=True)
        require(not self.manager_errors, "cod-manager-no-javascript-errors")
        self.record("Manager COD fulfilment and cash confirmation", customer_mutation_denied=True,
                    premature_completion_denied=True, missing_cash_confirmation_denied=True,
                    receipt_confirmed=True, completion_replay_denied=True, inventory_deducted_once=True,
                    customer_and_manager_status_match=True, history=history, synthetic_only=True)

    def manager_cancellation(self):
        page = self.customer_page
        self.checkpoint = "cod-second-order"
        self.ensure_request_budget(self.customer)
        require(self.goto(page, "/product/qa-product-11").status == 200, "cod-second-product")
        page.locator("[data-option-one-select]").select_option(value="Small")
        self.submit(page, page.locator('form[action="/cart/add"]'))
        require(self.goto(page, "/checkout").status == 200, "cod-second-checkout")
        self.submit(page, self.fill_checkout(page))
        target = urlsplit(page.url)
        require(target.path == "/checkout/success", "cod-second-order-success")
        oid = parse_qs(target.query).get("order", [""])[0]
        require(oid.isdigit() and oid != self.order_id, "cod-distinct-second-order")
        self.assert_cod_state(oid, "pending", 11, 1, ["pending"])
        self.submit_cod_action(oid, "cancelled")
        self.assert_cod_state(oid, "cancelled", 11, 0, ["pending", "cancelled"])
        self.rejected_cod_action(oid, "cancelled", "order")
        self.assert_cod_state(oid, "cancelled", 11, 0, ["pending", "cancelled"])
        require(not self.manager_errors, "cod-cancellation-no-javascript-errors")
        self.record("Manager COD cancellation and reservation release", separate_order=True,
                    reservation_released=True, physical_stock_unchanged=True, cancellation_replay_denied=True,
                    customer_and_manager_status_match=True, history=["pending", "cancelled"], synthetic_only=True)

    def axe(self, page, name):
        # CDP evaluation instruments axe; normal contexts retain CSP enforcement.
        page.evaluate(self.axe_source)
        result = page.evaluate(r"""async()=>{
          const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice'];
          const ids=axe.getRules().filter(rule=>rule.tags.some(tag=>tags.includes(tag))).map(rule=>rule.ruleId);
          if(!ids.includes('label-content-name-mismatch'))ids.push('label-content-name-mismatch');
          const result=await axe.run(document,{runOnly:{type:'rule',values:ids}});
          const map=items=>items.map(item=>({id:item.id,impact:item.impact,help:item.help,helpUrl:item.helpUrl,nodes:item.nodes.map(node=>{
            let element;try{element=document.querySelector(node.target[0]);}catch{}
            const labelledBy=(element?.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
            return {target:node.target,visible_text:(element?.innerText||'').trim().slice(0,240),aria_label:element?.getAttribute('aria-label')||null,labelled_by_text:labelledBy||null};
          })}));
          return {version:axe.version,rule_count:ids.length,label_content_name_mismatch_included:ids.includes('label-content-name-mismatch'),violations:map(result.violations),incomplete:map(result.incomplete)};
        }""")
        require(result["version"] == "4.11.0", "axe-pinned-version")
        observed_locale = (page.locator("html").get_attribute("lang") or "").split("-")[0]
        observed_direction = page.locator("html").get_attribute("dir")
        if result["violations"]:
            # Report only rule IDs and selector targets from disposable synthetic pages.
            print("AXE_VIOLATIONS "+json.dumps({"check":name,"rules":[{"id":item["id"],"targets":[node["target"] for node in item["nodes"]]} for item in result["violations"]]},ensure_ascii=True),flush=True)
        self.record(name, locale=observed_locale, direction=observed_direction, status="FAIL" if result["violations"] else "PASS", axe=result, manual_review="PENDING" if result["incomplete"] else "No incomplete items returned; manual conformance NOT TESTED")

    def responsive(self, page):
        for width in self.args.widths:
            page.set_viewport_size({"width": width, "height": 900})
            require(not page.evaluate("document.documentElement.scrollWidth>innerWidth"), "responsive-no-horizontal-overflow")

    def navigation_keyboard(self, page, locale, width):
        self.checkpoint = "navigation-load"
        page.set_viewport_size({"width": width, "height": 900})
        require(self.goto(page, "/shop").status == 200, "navigation-shop-http-200")
        self.dismiss(page)
        page.wait_for_function("document.body.classList.contains('shop-filters-js-ready')")
        require(not page.locator("#shop-filter-form").is_visible(), "navigation-filter-must-start-closed")
        menu = page.locator("[data-menu-toggle]")
        nav = page.locator("#site-navigation")
        mobile = width <= 1023
        if mobile:
            self.checkpoint = "navigation-open-mobile"
            require(menu.is_visible(), "navigation-mobile-toggle-visible")
            menu.focus()
            page.keyboard.press("Enter")
            require(nav.is_visible() and menu.get_attribute("aria-expanded") == "true", "navigation-mobile-visible-after-enter")
            require(nav.locator("a[href]").first.evaluate("e=>document.activeElement===e"), "navigation-open-focus-first-link")
        else:
            require(not menu.is_visible() and nav.is_visible(), "navigation-desktop-visible-without-toggle")
        category = nav.locator(".nav-category-trigger")
        panel = nav.locator(".nav-category-panel")
        require(category.count() == 1 and panel.count() == 1, "navigation-seeded-category-disclosure-present")
        self.checkpoint = "navigation-category-focus-hover"
        category.focus()
        category.hover()
        require(category.get_attribute("aria-expanded") == "false" and not panel.is_visible(), "navigation-category-closed-despite-focus-hover")
        self.checkpoint = "navigation-category-keyboard"
        page.keyboard.press("Enter")
        require(category.get_attribute("aria-expanded") == "true" and panel.is_visible(), "navigation-category-enter-opens")
        page.keyboard.press("Enter")
        require(category.get_attribute("aria-expanded") == "false" and not panel.is_visible(), "navigation-category-enter-closes")
        page.keyboard.press("Space")
        require(category.get_attribute("aria-expanded") == "true" and panel.is_visible(), "navigation-category-space-opens")
        panel.locator("a[href]").first.focus()
        page.keyboard.press("Escape")
        require(category.get_attribute("aria-expanded") == "false" and not panel.is_visible(), "navigation-category-escape-closes")
        require(category.evaluate("e=>document.activeElement===e"), "navigation-category-escape-returns-trigger")
        if mobile:
            self.checkpoint = "navigation-close-mobile"
            require(nav.is_visible() and menu.get_attribute("aria-expanded") == "true", "navigation-category-escape-keeps-outer-menu")
            page.keyboard.press("Escape")
            require(not nav.is_visible() and menu.get_attribute("aria-expanded") == "false", "navigation-outer-escape-closes")
            require(menu.evaluate("e=>document.activeElement===e"), "navigation-outer-escape-returns-toggle")
            menu.focus()
            page.keyboard.press("Enter")
            # The sticky open header can legitimately obscure the sort selector
            # near the top of the page. A real compare control in the product grid
            # can be scrolled below the disclosure. Never force a covered click.
            self.checkpoint = "navigation-outside-focus"
            outside = page.locator("main [data-compare-add]").last
            require(outside.is_visible(), "navigation-outside-control-visible")
            outside.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
            outside.focus()
            page.keyboard.press("Escape")
            require(nav.is_visible() and outside.evaluate("e=>document.activeElement===e"), "navigation-escape-outside-does-not-steal-focus")
            initial_pressed = outside.get_attribute("aria-pressed")
            require(initial_pressed in ("true", "false"), "navigation-outside-compare-state")
            self.checkpoint = "navigation-outside-hit-test"
            outside.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
            require(outside.evaluate("""e=>{
              const r=e.getBoundingClientRect();
              const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
              return hit===e||e.contains(hit);
            }"""), "navigation-outside-control-unobscured")
            self.checkpoint = "navigation-outside-click"
            outside.click()
            require(not nav.is_visible() and menu.get_attribute("aria-expanded") == "false", "navigation-outside-click-closes")
            require(outside.evaluate("e=>document.activeElement===e"), "navigation-outside-click-preserves-focus")
            require(outside.get_attribute("aria-pressed") != initial_pressed, "navigation-outside-click-activates-real-control")
            outside.click()
            require(outside.get_attribute("aria-pressed") == initial_pressed, "navigation-outside-compare-state-restored")
        self.record("Navigation keyboard regression", route="/shop", locale=locale, width=width, mobile_menu=mobile, category_explicit_disclosure=True, category_escape_returns_focus=True, outer_escape_returns_focus=True if mobile else "NOT APPLICABLE (desktop)", outside_focus_preserved=True if mobile else "NOT APPLICABLE (desktop)", screen_reader="NOT TESTED")

    def filter_keyboard(self, page, locale, width):
        # Isolate the modal from navigation so neither focus contract is weakened.
        page.set_viewport_size({"width": width, "height": 900})
        require(self.goto(page, "/shop").status == 200, "filter-keyboard-shop-http-200")
        self.dismiss(page)
        page.wait_for_function("document.body.classList.contains('shop-filters-js-ready')")
        opener = page.locator("[data-shop-filter-toggle]")
        panel = page.locator("#shop-filter-form")
        close = panel.locator("[data-filter-close]")
        require(opener.is_visible() and not panel.is_visible(), "filter-initial-closed")
        opener.focus()
        page.keyboard.press("Enter")
        panel.wait_for(state="visible")
        require(opener.get_attribute("aria-expanded") == "true", "filter-enter-expanded")
        require(panel.get_attribute("role") == "dialog" and panel.get_attribute("aria-modal") == "true", "filter-modal-semantics")
        require(close.evaluate("e=>document.activeElement===e"), "filter-initial-close-focus")
        items = panel.locator('a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select:not([disabled])').filter(visible=True)
        require(items.count() >= 3, "filter-visible-tabbable-controls")
        items.first.focus()
        page.keyboard.press("Shift+Tab")
        require(items.last.evaluate("e=>document.activeElement===e"), "filter-reverse-tab-wrap")
        page.keyboard.press("Tab")
        require(items.first.evaluate("e=>document.activeElement===e"), "filter-forward-tab-wrap")
        page.keyboard.press("Escape")
        panel.wait_for(state="hidden")
        require(opener.get_attribute("aria-expanded") == "false" and opener.evaluate("e=>document.activeElement===e"), "filter-escape-restores-focus")
        page.keyboard.press("Space")
        panel.wait_for(state="visible")
        require(panel.locator("#shop-search").is_visible(), "filter-search-visible-after-space")
        close.click()
        panel.wait_for(state="hidden")
        require(opener.evaluate("e=>document.activeElement===e"), "filter-close-restores-focus")
        self.record("Filter drawer keyboard regression", route="/shop", locale=locale, width=width,
                    modal_semantics=True, tab_wrap=True, escape_and_close_restore_focus=True)

    def cookie_keyboard(self, page, locale, width):
        require(self.goto(page, "/login").status == 200, "cookie-keyboard-login-http-200")
        page.set_viewport_size({"width": width, "height": 900})
        overlay = page.locator("[data-cookie-preferences]")
        dialog = overlay.locator('[role="dialog"]')
        banner = page.locator("[data-cookie-banner]")
        footer_opener = page.locator("[data-cookie-open]")
        if not banner.is_visible():
            footer_opener.focus()
            page.keyboard.press("Enter")
            dialog.locator("[data-cookie-reset]").focus()
            page.keyboard.press("Enter")
            require(banner.is_visible() and not overlay.is_visible(), "cookie-reset-reopens-choice")
        opener = banner.locator("[data-cookie-customize]")
        opener.focus()
        page.keyboard.press("Enter")
        require(overlay.is_visible() and dialog.evaluate("e=>document.activeElement===e"), "cookie-initial-dialog-focus")
        focusable = dialog.locator('a[href],button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])').filter(visible=True)
        require(focusable.count() >= 2, "cookie-dialog-tabbable-controls")
        first, last = focusable.first, focusable.last
        page.keyboard.press("Shift+Tab")
        require(last.evaluate("e=>document.activeElement===e"), "cookie-initial-reverse-tab-stays-modal")
        dialog.focus()
        page.keyboard.press("Tab")
        require(first.evaluate("e=>document.activeElement===e"), "cookie-initial-forward-tab-first-control")
        first.focus()
        page.keyboard.press("Shift+Tab")
        require(last.evaluate("e=>document.activeElement===e"), "cookie-first-reverse-tab-last-control")
        last.focus()
        page.keyboard.press("Tab")
        require(first.evaluate("e=>document.activeElement===e"), "cookie-last-forward-tab-first-control")
        page.keyboard.press("Escape")
        require(not overlay.is_visible() and opener.evaluate("e=>document.activeElement===e"), "cookie-escape-restores-banner-opener")
        opener.focus()
        page.keyboard.press("Enter")
        dialog.locator("[data-cookie-save]").focus()
        page.keyboard.press("Enter")
        require(not overlay.is_visible() and not banner.is_visible(), "cookie-keyboard-save-closes-choice")
        require(page.evaluate("()=>document.activeElement!==document.body&&document.activeElement.tabIndex>=0&&document.activeElement.getClientRects().length>0&&!!document.activeElement.closest('main')"), "cookie-save-focuses-visible-main-control-when-banner-opener-hides")
        footer_opener.focus()
        page.keyboard.press("Enter")
        require(overlay.is_visible() and dialog.evaluate("e=>document.activeElement===e"), "cookie-saved-choice-footer-reopen")
        page.keyboard.press("Escape")
        require(not overlay.is_visible() and footer_opener.evaluate("e=>document.activeElement===e"), "cookie-escape-restores-footer-opener")
        self.record("Cookie dialog keyboard regression", route="/login", locale=locale, width=width,
                    initial_container_forward_reverse_tab=True, boundary_tab_wrap=True,
                    escape_and_focus_return=True, keyboard_save_and_footer_reopen=True, save_focuses_visible_main_control=True,
                    actual_screen_reader="NOT TESTED")

    def cart_drawer_keyboard(self, page, locale, width):
        page.set_viewport_size({"width": width, "height": 900})
        require(self.goto(page, "/shop").status == 200, "drawer-keyboard-shop-http200")
        self.dismiss(page)
        nav = page.locator("[data-nav]")
        menu = page.locator("[data-menu-toggle]")
        mobile = menu.is_visible()
        drawer = page.locator("[data-cart-drawer]")
        # Repeat both dismissal paths. The old close-event race could appear
        # only under particular scheduling/load, despite identical markup.
        for mode in ("escape", "button", "escape", "button", "escape", "button"):
            self.checkpoint = "drawer-open-" + mode
            if mobile:
                menu.focus()
                page.keyboard.press("Enter")
                require(nav.is_visible(), "drawer-mobile-menu-open")
            opener = nav.locator("[data-cart-drawer-trigger]").first
            require(opener.count() == 1 and opener.is_visible(), "drawer-enabled-visible-opener")
            opener.focus()
            page.keyboard.press("Enter")
            drawer.wait_for(state="visible")
            require(drawer.evaluate("e=>e.open&&e.contains(document.activeElement)"), "drawer-open-focus-contained")
            if mobile:
                require(not nav.is_visible(), "drawer-mobile-nav-closed-behind-modal")
            self.checkpoint = "drawer-dismiss-" + mode
            if mode == "escape":
                page.keyboard.press("Escape")
            else:
                close = drawer.locator("[data-cart-drawer-close]")
                close.focus()
                page.keyboard.press("Enter")
            drawer.wait_for(state="hidden")
            target = menu if mobile else opener
            require(target.evaluate("e=>document.activeElement===e&&e.getClientRects().length>0"), "drawer-close-returns-visible-opener")
            # A queued native close event must not later steal focus.
            outside = page.locator("#sort-filter")
            outside.focus()
            require(outside.evaluate("e=>document.activeElement===e"), "drawer-outside-focus-set")
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            require(outside.evaluate("e=>document.activeElement===e"), "drawer-queued-close-does-not-steal-focus")
        self.record("Cart drawer keyboard regression", route="/shop", locale=locale, width=width,
                    mobile_menu=mobile, focus_contained=True, escape_returns_visible_control=True,
                    button_returns_visible_control=True, queued_close_preserves_focus=True, cycles=6)

    def product_arrival_rail(self, page, locale, width):
        page.set_viewport_size({"width": width, "height": 900})
        # The disposable store's default is en; other product URLs have
        # canonical ?lang=locale destinations, even when the link is unqualified.
        suffix = "" if locale == "en" else "?lang=" + locale
        route = "/product/qa-product-11" + suffix
        route_url = self.fixture.base + route
        def destination(href):
            require(bool(re.fullmatch(r"/product/qa-product-[0-9]+", href or "")), "arrival-fixture-link")
            return self.fixture.base + href + suffix
        def verify_locale():
            expected_lang = {"en": "en-GB", "nl": "nl-BE", "fr": "fr-BE", "ar": "ar", "ckb": "ckb", "kmr": "kmr-Arab"}[locale]
            require(page.locator("html").get_attribute("lang") == expected_lang, "arrival-destination-locale")
            require(page.locator("html").get_attribute("dir") == ("rtl" if locale in ("ckb", "kmr", "ar") else "ltr"), "arrival-destination-direction")
        self.checkpoint = "arrival-open"
        self.ensure_request_budget(page.context)
        require(self.goto(page, route).status == 200, "arrival-product-http200")
        require(page.url == route_url, "arrival-canonical-fixture-url")
        verify_locale()
        self.dismiss(page)
        rail = page.locator("[data-product-news]")
        viewport = rail.locator("[data-news-viewport]")
        cards = rail.locator("[data-news-group] [data-news-card]")
        rail.scroll_into_view_if_needed()
        require(cards.count() == 6, "arrival-six-real-products")
        links = cards.evaluate_all("els=>els.map(e=>e.getAttribute('href'))")
        require(len(set(links)) == 6 and all(link.startswith("/product/qa-product-") for link in links), "arrival-unique-destinations")
        require(cards.evaluate_all("els=>els.every(e=>{const r=e.getBoundingClientRect();return r.width>=100&&r.width<=Math.max(500,e.closest('[data-news-viewport]').clientWidth+2)&&r.height>=64&&e.querySelector('img')&&e.querySelector('strong').textContent.trim()})"), "arrival-bounded-nonempty-cards")
        page.mouse.move(1, 1)
        page.evaluate("()=>document.activeElement?.blur()")
        rail.scroll_into_view_if_needed()
        rail.locator("[data-news-visual-copy]").first.wait_for(state="attached")
        self.checkpoint = "arrival-scrollbar-hidden"
        require(rail.get_attribute("data-news-ready") == "", "arrival-controls-ready")
        require(viewport.evaluate("e=>getComputedStyle(e).scrollbarWidth==='none'&&getComputedStyle(e).overflowX==='auto'&&e.scrollWidth>e.clientWidth+3"), "arrival-hidden-scrollbar-native-scroll")
        require(rail.locator("[data-news-controls]").is_visible(), "arrival-controls-visible")
        self.checkpoint = "arrival-continuous-motion"
        start = viewport.evaluate("e=>e.scrollLeft")
        page.wait_for_function("before=>Math.abs(document.querySelector('#product-news-viewport').scrollLeft-before)>8", arg=start, timeout=4000)
        # Multiple samples must show ongoing movement, not a delayed single jump.
        samples = []
        for _ in range(3):
            page.wait_for_timeout(160)
            samples.append(viewport.evaluate("e=>e.scrollLeft"))
        require(all(0 < abs(b-a) < 30 for a,b in zip(samples,samples[1:])), "arrival-continuous-motion")
        self.checkpoint = "arrival-pause"
        pause = rail.locator("[data-news-toggle]")
        pause.click()
        before = viewport.evaluate("e=>e.scrollLeft")
        page.wait_for_timeout(240)
        require(pause.get_attribute('aria-label') == rail.get_attribute('data-play-label') and abs(viewport.evaluate("e=>e.scrollLeft")-before)<2, "arrival-pause-preserves-position")
        viewport.evaluate("e=>e.scrollLeft=0")
        self.checkpoint = "arrival-manual-navigation"
        next_button = rail.locator("[data-news-next]")
        next_button.press("Enter")
        page.wait_for_function("()=>document.querySelector('#product-news-viewport').scrollLeft>10")
        page.wait_for_timeout(550)
        viewport.evaluate("e=>e.scrollLeft=0")
        pos = viewport.evaluate("e=>e.scrollLeft")
        card = cards.first
        card.focus()
        require(abs(viewport.evaluate("e=>e.scrollLeft")-pos)<5, "arrival-focus-no-jump")
        require(card.evaluate("e=>e===document.activeElement"), "arrival-native-focus")
        target = card.get_attribute("href")
        self.checkpoint = "arrival-original-click"
        self.ensure_request_budget(page.context)
        with page.expect_navigation(wait_until="domcontentloaded") as navigation:
            card.click()
        response = navigation.value
        require(response is not None and response.status == 200,
                "arrival-original-http-" + str(response.status if response else "none"))
        require(page.url == destination(target), "arrival-original-canonical-destination")
        verify_locale()
        require(page.locator("h1").count()==1, "arrival-real-destination")
        # A two-product response is a browser-only fixture: retain the exact
        # server-generated real links, CSS and scripts, but omit four cards.
        # This reproduces the reported wide-screen case without mutating data.
        def short_catalogue(route):
            response = route.fetch(max_redirects=0)
            require(response.status == 200, "arrival-short-canonical-response")
            html = response.text()
            def retain_two(match):
                block = match.group(0)
                found = list(re.finditer(r'<a class="product-news-card"[^>]*>.*?</a>', block, re.S))
                require(len(found)==6, "arrival-short-fixture-source")
                return (block[:found[2].start()] + block[found[-1].end():]).replace('data-news-count="6"', 'data-news-count="2"', 1)
            html, count = re.subn(r'<section[^>]*data-product-news[^>]*>.*?</section>', retain_two, html, count=1, flags=re.S)
            require(count==1, "arrival-short-fixture-section")
            route.fulfill(response=response, body=html)
        self.checkpoint = "arrival-two-product-fixture"
        self.ensure_request_budget(page.context)
        page.route(route_url, short_catalogue)
        try:
            require(self.goto(page, route).status == 200, "arrival-short-http200")
            require(page.url == route_url, "arrival-short-canonical-url")
            verify_locale()
        finally:
            page.unroute(route_url, short_catalogue)
        self.dismiss(page)
        rail.scroll_into_view_if_needed()
        page.mouse.move(1,1)
        page.evaluate("()=>document.activeElement?.blur()")
        require(cards.count()==2, "arrival-two-originals")
        rail.locator("[data-news-visual-copy]").first.wait_for(state="attached")
        require(viewport.evaluate("e=>getComputedStyle(e).scrollbarWidth==='none'&&getComputedStyle(e).overflowX==='auto'"), "arrival-short-scrollbar-hidden")
        require(rail.locator("[data-news-visual-copy]").evaluate_all("els=>els.every(g=>g.getAttribute('aria-hidden')==='true'&&[...g.querySelectorAll('a')].every(a=>a.tabIndex===-1))"), "arrival-repeat-hidden-from-keyboard")
        require(viewport.evaluate("e=>{const g=e.querySelector('[data-news-group]');return e.scrollWidth>=e.clientWidth+g.getBoundingClientRect().width}"), "arrival-short-loop-covers-viewport")
        start = viewport.evaluate("e=>e.scrollLeft")
        page.wait_for_function("before=>Math.abs(document.querySelector('#product-news-viewport').scrollLeft-before)>8", arg=start, timeout=4000)
        pause.click()
        paused = viewport.evaluate("e=>e.scrollLeft")
        page.wait_for_timeout(240)
        require(abs(viewport.evaluate("e=>e.scrollLeft")-paused)<2, "arrival-short-pause")
        # Click an actual repeated link, with the pointer freezing movement.
        self.checkpoint = "arrival-repeat-click"
        self.ensure_request_budget(page.context)
        repeated = rail.locator("[data-news-visual-copy] [data-news-card]").first
        repeated.scroll_into_view_if_needed()
        repeated.hover()
        target = repeated.get_attribute("href")
        with page.expect_navigation(wait_until="domcontentloaded") as navigation:
            repeated.click()
        response = navigation.value
        require(response is not None and response.status == 200,
                "arrival-repeat-http-" + str(response.status if response else "none"))
        require(page.url == destination(target), "arrival-repeat-canonical-destination")
        verify_locale()
        require(page.locator("h1").count()==1, "arrival-repeat-click-destination")
        self.record("Product arrival rail", locale=locale, width=width, unique_links=True,
                    bounded_cards=True, pause_preserves_position=True, focus_no_jump=True, native_click=True,
                    continuous_motion=True, short_list_motion=True, repeat_click=True, scrollbar_hidden=True)

    def public(self):
        routes = ["/", "/shop", "/category/qa-collection", "/product/qa-product-1", "/product/qa-product-11", "/cart", "/login", "/register", "/forgot-password", "/order-lookup", "/stories", "/contact", "/faq", "/privacy", "/terms", "/shipping-returns", "/imprint", "/cookies", "/withdrawal-form"]
        axe_routes = {"/", "/shop", "/product/qa-product-11", "/login", "/register", "/contact", "/faq"}
        for locale in self.args.locales:
            context = self.context()
            context.add_cookies([{"name": "shop_lang", "value": locale, "url": self.fixture.base}])
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda _: errors.append(True))
            for route in routes:
                def check(route=route):
                    errors.clear()
                    response = self.goto(page, route)
                    self.dismiss(page)
                    require(response.status == 200, "public-route-http-200")
                    require(page.locator("h1").count() == 1, "public-route-one-heading")
                    require((page.locator("html").get_attribute("lang") or "").split("-")[0] == locale, "public-route-locale")
                    require(page.locator("html").get_attribute("dir") == ("rtl" if locale in ("ckb", "ar", "kmr") else "ltr"), "public-route-direction")
                    self.responsive(page)
                    require(not errors, "public-route-no-javascript-errors")
                    self.record("Public route responsive smoke", route=route, locale=locale, widths=self.args.widths, http_status=200, javascript_errors=0)
                    if route == "/":
                        heading = page.locator("#featured-collection-heading")
                        require(heading.count() == 1 and heading.is_visible(), "collection-heading-present")
                        name = heading.inner_text().strip()
                        group = page.get_by_role("group", name=name, exact=True)
                        require(bool(name) and group.count() == 1 and group.locator(".product-card").count() > 0, "collection-named-product-group")
                        self.record("Collection accessible group", locale=locale, named_by_visible_heading=True)
                    if route == "/product/qa-product-11":
                        page.locator("[data-option-one-select]").select_option(value="Small")
                        quantity = page.locator("#product-quantity")
                        minus = page.locator('[data-product-qty-step="-1"]')
                        plus = page.locator('[data-product-qty-step="1"]')
                        quantity_labels = {
                            "nl": ("Aantal verminderen (−)", "Aantal verhogen (+)"),
                            "fr": ("Diminuer la quantité (−)", "Augmenter la quantité (+)"),
                            "ar": ("تقليل الكمية (−)", "زيادة الكمية (+)"),
                            "ckb": ("ژمارە کەم بکەرەوە (−)", "ژمارە زیاد بکە (+)"),
                            "kmr": ("ژمارێ کێم بکە (−)", "ژمارێ زێدە بکە (+)"),
                            "en": ("Decrease quantity (−)", "Increase quantity (+)"),
                        }[locale]
                        names = []
                        for control, symbol, expected_label in ((minus, "−", quantity_labels[0]), (plus, "+", quantity_labels[1])):
                            control.wait_for(state="visible")
                            label = control.get_attribute("aria-label") or ""
                            require(label == expected_label, "quantity-label-in-selected-language")
                            require(symbol in label and bool(label.replace(symbol, "").replace("(", "").replace(")", "").strip()), "quantity-symbol-and-description")
                            require(page.get_by_role("button", name=label, exact=True).count() == 1, "quantity-control-accessible-name")
                            names.append(label)
                        require(names[0] != names[1] and quantity.input_value() == "1", "quantity-distinct-controls-at-minimum")
                        require(minus.is_disabled() and plus.is_enabled(), "quantity-minimum-boundary")
                        plus.press("Enter")
                        require(quantity.input_value() == "2" and minus.is_enabled(), "quantity-enter-increments")
                        minus.press("Space")
                        require(quantity.input_value() == "1" and minus.is_disabled(), "quantity-space-decrements")
                        self.record("Quantity accessible controls", locale=locale, localized_labels=True, distinct_symbol_labels=True, keyboard_operates=True, minimum_enforced=True)
                    if route in axe_routes:
                        page.set_viewport_size({"width": min(self.args.widths), "height": 900})
                        self.axe(page, f"axe public {locale} {route}")
                    if self.args.screenshots and route in ("/shop", "/product/qa-product-11"):
                        page.screenshot(path=str(self.args.output / f"public-{locale}-{route.strip('/').replace('/', '-')}.png"), full_page=True)
                    if route == "/shop":
                        def seller_preview():
                            page.locator('[data-quick-url="/product/qa-product-2"]').first.click()
                            page.wait_for_timeout(150)
                            try:
                                require(page.locator("[data-quick-title]").inner_text() == "Featured", "seller-name-preserved-in-quick-preview")
                                self.record("Seller name in quick preview", locale=locale, seller_name_preserved=True)
                            finally:
                                page.locator("[data-quick-close]").first.click()
                        self.run(f"Seller quick preview {locale}", seller_preview)
                    if route == "/shop":
                        navigation_widths = sorted({min(self.args.widths), max(self.args.widths), min(self.args.widths, key=lambda width: abs(width - 768))})
                        for width in navigation_widths:
                            self.run(f"Navigation keyboard {locale} {width}", lambda width=width: self.navigation_keyboard(page, locale, width))
                            self.run(f"Filter drawer keyboard {locale} {width}", lambda width=width: self.filter_keyboard(page, locale, width))
                    if route == "/shop" and getattr(self.args, "cart_drawer", False):
                        for width in sorted({min(self.args.widths), max(self.args.widths)}):
                            self.run(f"Cart drawer keyboard {locale} {width}", lambda width=width: self.cart_drawer_keyboard(page, locale, width))
                    if route == "/login":
                        for width in sorted({min(self.args.widths), max(self.args.widths)}):
                            self.run(f"Cookie keyboard {locale} {width}", lambda width=width: self.cookie_keyboard(page, locale, width))
                self.run(f"Public {locale} {route}", check)
            for width in self.args.widths:
                self.run(f"Product arrival rail {locale} {width}", lambda width=width: self.product_arrival_rail(page, locale, width))
            context.close()
            context = self.context(java_script_enabled=False)
            context.add_cookies([{"name": "shop_lang", "value": locale, "url": self.fixture.base}])
            page = context.new_page()

            def nojs():
                response = self.goto(page, "/login")
                nojs_login_oracle(page, response, locale)
                require("no-store" in response.headers.get("cache-control", ""), "nojs-login-private-no-store")
                require("noindex" in response.headers.get("x-robots-tag", ""), "nojs-login-noindex-header")
                require("noindex" in (page.locator('meta[name="robots"]').get_attribute("content") or ""), "nojs-login-noindex-meta")
                self.record("No-JavaScript localized Login", locale=locale, http_status=200, expected_heading=True, required_form_controls=True, no_store=True, noindex_meta=True, noindex_header=True)
            self.run(f"No-JavaScript Login {locale}", nojs)

            def nojs_arrivals():
                page.set_viewport_size({"width": min(self.args.widths), "height": 900})
                require(self.goto(page, "/product/qa-product-11").status == 200, "arrival-nojs-http200")
                # Inspect the loaded document rather than a potentially unstyled
                # intermediate DOMContentLoaded state. Do not retry failed assertions.
                page.wait_for_load_state("load")
                rail = page.locator("[data-product-news]")
                viewport = rail.locator("[data-news-viewport]")
                require(rail.locator("[data-news-group] [data-news-card]").count() == 6, "arrival-nojs-original-links")
                require(rail.get_attribute("data-news-ready") is None, "arrival-nojs-not-enhanced")
                require(rail.locator("[data-news-controls]").is_hidden(), "arrival-nojs-controls-hidden")
                scroll = viewport.evaluate("e=>({visible:getComputedStyle(e).scrollbarWidth!=='none',overflow:getComputedStyle(e).overflowX==='auto',scrollable:e.scrollWidth>e.clientWidth})")
                require(scroll["visible"], "arrival-nojs-native-scrollbar-visible")
                require(scroll["overflow"], "arrival-nojs-native-scroll-overflow-auto")
                require(scroll["scrollable"], "arrival-nojs-native-scroll-content-width")
                self.record("No-JavaScript product arrival rail", locale=locale, native_scroll=True, original_links=True)
            self.run(f"No-JavaScript product arrival rail {locale}", nojs_arrivals)
            context.close()

    def manager_frontend_controls(self, page, route, locale):
        # Exercise rendered browser controls with synthetic data only. No sensitive form is submitted.
        cases = {
            "/admin/orders": "orders-table",
            "/admin/customers": "customers-table",
            "/admin/gift-cards": "gift-confirmations",
            "/admin/newsletter": "newsletter-draft",
            "/admin/appearance": "design-contrast",
            "/admin/settings": "settings-dirty",
            "/admin/staff": "staff-password-match",
            "/admin/gdpr": "privacy-confirmations",
            "/admin/e-invoicing": "invoice-safety",
        }
        case = cases.get(route)
        if not case:
            return
        self.checkpoint = "11J-" + case
        page.set_viewport_size({"width": min(self.args.widths), "height": 900})
        page.wait_for_load_state("load")
        if case in ("orders-table", "customers-table"):
            prefix = "order" if case == "orders-table" else "customer"
            region = page.locator('[aria-describedby="' + prefix + '-table-scroll-hint"]')
            require(region.count() == 1, "11J-table-region-present")
            require(region.get_attribute("role") == "region" and region.get_attribute("tabindex") == "0", "11J-table-keyboard-contract")
            require(bool((region.get_attribute("aria-label") or "").strip()), "11J-table-accessible-name")
            require(bool(page.locator("#" + prefix + "-table-scroll-hint").text_content().strip()), "11J-table-hint")
            region.focus()
            require(region.evaluate("e=>document.activeElement===e"), "11J-table-real-focus")
        elif case == "gift-confirmations":
            for action, name in (("issue", "confirmPayment"), ("refund", "confirmRefund")):
                form = page.locator('form[action="/admin/gift-cards/' + action + '"]')
                control = form.locator('[name="' + name + '"]')
                require(form.count() == 1 and control.count() == 1, "11J-gift-form-present")
                require(control.evaluate("e=>e.required&&!e.checked&&e.validity.valueMissing"), "11J-gift-confirmation-required-unchecked")
                control.check()
                require(control.evaluate("e=>e.validity.valid"), "11J-gift-confirmation-valid-when-checked")
                control.uncheck()
        elif case == "newsletter-draft":
            draft = page.locator('form[action="/admin/newsletter/create"]')
            require(draft.count() == 1, "11J-newsletter-draft-form")
            for name in ("subject", "body"):
                control = draft.locator('[name="' + name + '"]')
                require(control.get_attribute("dir") == "auto" and control.evaluate("e=>e.required"), "11J-newsletter-field")
            require(draft.locator('button[type="submit"]').count() == 1, "11J-draft-submit")
            require(draft.locator('[name="confirmSend"]').count() == 0, "11J-no-send-action-in-draft")
            # This isolated fixture has no newsletter sending secret or eligible subscribers.
            # Do not silently pass a vacuous per-form loop: verify sending is absent.
            require(page.locator('form[action="/admin/newsletter/send-batch"]').count() == 0, "11J-newsletter-unconfigured-send-blocked")
        elif case == "design-contrast":
            primary = page.locator('[data-design-form] [name="brandPrimary"]')
            reset = page.locator("[data-design-reset]")
            status = page.locator("[data-design-contrast]")
            reset.wait_for(state="visible")
            primary.evaluate("e=>{e.value='#ffffff';e.dispatchEvent(new Event('input',{bubbles:true}))}")
            require(primary.evaluate("e=>!e.validity.valid"), "11J-white-brand-rejected")
            require(status.get_attribute("data-contrast-fail") in status.text_content(), "11J-localized-contrast-error")
            reset.click()
            require(primary.input_value() == "#244c40" and primary.evaluate("e=>e.validity.valid"), "11J-design-reset-valid")
            require(status.get_attribute("data-contrast-pass") in status.text_content(), "11J-localized-contrast-pass")
        elif case == "settings-dirty":
            form = page.locator("[data-settings-form]")
            page.wait_for_function("document.querySelector('[data-settings-form]').dataset.dirty==='false'")
            field = form.locator('[name="legalName"]')
            original = field.input_value()
            field.fill("QA temporary unsaved business name")
            require(form.get_attribute("data-dirty") == "true", "11J-settings-unsaved")
            field.fill(original)
            require(form.get_attribute("data-dirty") == "false", "11J-settings-restored")
        elif case == "staff-password-match":
            form = page.locator('form[action="/admin/staff/create-admin"]')
            first = form.locator('[name="password"]')
            second = form.locator('[name="confirmPassword"]')
            first.fill("QA-only-password-12345")
            second.fill("QA-different-password-67890")
            require(second.evaluate("e=>e.validity.customError"), "11J-staff-mismatch-rejected")
            second.fill("QA-only-password-12345")
            require(second.evaluate("e=>e.validity.valid"), "11J-staff-matching-valid")
            first.fill("")
            second.fill("")
        elif case == "privacy-confirmations":
            form = page.locator('[data-privacy-action]')
            identity = form.locator('[name="customerId"]')
            email = form.locator('[name="email"]')
            mode = form.locator('[name="privacyMode"]')
            policy = form.locator('[name="retentionPolicyReference"]')
            ack = form.locator('[name="retentionAcknowledged"]')
            confirm = form.locator('[name="confirmation"]')
            identity.fill("")
            email.fill("")
            require(identity.evaluate("e=>e.validity.customError"), "11J-privacy-empty-identity-rejected")
            identity.fill("123456")
            require(identity.evaluate("e=>!e.validity.customError"), "11J-privacy-single-identity")
            email.fill("synthetic@example.test")
            require(identity.evaluate("e=>e.validity.customError"), "11J-privacy-dual-identity-rejected")
            identity.fill("")
            require(identity.evaluate("e=>!e.validity.customError"), "11J-privacy-email-only")
            mode.select_option("minimize-retain-financial")
            require(policy.evaluate("e=>e.required") and ack.evaluate("e=>e.required"), "11J-retention-confirmations-required")
            mode.select_option("delete")
            require(not policy.evaluate("e=>e.required") and not ack.evaluate("e=>e.required"), "11J-delete-mode-retention-not-required")
            confirm.fill("WRONG")
            require(confirm.evaluate("e=>e.validity.patternMismatch"), "11J-privacy-explicit-confirmation")
            confirm.fill("")
            email.fill("")
        elif case == "invoice-safety":
            form = page.locator("[data-peppol-form]")
            issue = form.locator('[name="issueDate"]')
            due = form.locator('[name="dueDate"]')
            issue.fill("2026-12-01")
            due.fill("2026-11-30")
            require(due.evaluate("e=>e.validity.customError"), "11J-invoice-date-order-rejected")
            due.fill("2026-12-31")
            require(due.evaluate("e=>e.validity.valid"), "11J-invoice-valid-dates")
            validate = form.locator('[name="action"][value="validate"]')
            send = form.locator('[name="action"][value="send"]')
            require(validate.count() == 1 and send.count() == 1, "11J-invoice-distinct-actions")
            require(send.is_disabled(), "11J-unconfigured-fixture-cannot-send")
            require(form.locator('[name="confirmation"]').is_disabled(), "11J-unconfigured-confirmation-disabled")
        require(not self.manager_errors, "11J-controls-no-javascript-errors")
        self.record("Manager frontend controls", locale=locale, route=route, case=case, width=min(self.args.widths), http_status=200, javascript_errors=0, no_submission=True)

    def manager_smoke(self):
        page = self.manager_page
        routes = ["/admin", "/admin/products", "/admin/products/new", f'/admin/products/{self.fixture.metadata["products"][0]}/edit', "/admin/categories", "/admin/stories", "/admin/stories/new", "/admin/orders", "/admin/returns", "/admin/coupons", "/admin/bundles", "/admin/gift-cards", "/admin/customers", "/admin/reviews", "/admin/newsletter", "/admin/e-invoicing", "/admin/audit", "/admin/gdpr", "/admin/staff", "/admin/appearance", "/admin/branding", "/admin/settings"]
        if hasattr(self, "order_id"):
            routes.append("/admin/orders/" + self.order_id)
        for locale in self.args.locales:
            self.manager.add_cookies([{"name": "shop_lang", "value": locale, "url": self.fixture.base}])
            for route in routes:
                def check(route=route):
                    self.manager_errors.clear()
                    require(self.goto(page, route).status == 200, "manager-route-http-200")
                    require(page.locator("h1").count() == 1, "manager-route-one-heading")
                    require((page.locator("html").get_attribute("lang") or "").split("-")[0] == locale, "manager-route-locale")
                    require(page.locator("html").get_attribute("dir") == ("rtl" if locale in ("ckb", "ar", "kmr") else "ltr"), "manager-route-direction")
                    self.responsive(page)
                    require(not self.manager_errors, "manager-route-no-javascript-errors")
                    report_route = re.sub(r"^/admin/products/\d+/edit$", "/admin/products/:synthetic-id/edit", route)
                    if route.startswith("/admin/orders/"):
                        report_route = "/admin/orders/:synthetic-id"
                    self.record("Manager route responsive smoke", route=report_route, locale=locale, widths=self.args.widths, http_status=200, javascript_errors=0)
                    if route in ("/admin/products", "/admin/gift-cards", "/admin/settings") or route.startswith("/admin/orders/"):
                        page.set_viewport_size({"width": min(self.args.widths), "height": 900})
                        self.axe(page, f"axe Manager {locale} {report_route}")
                    self.manager_frontend_controls(page, route, locale)
                self.run(f"Manager smoke {locale} {route}", check)
            def retired_license():
                require(self.goto(page, "/admin").status == 200, "manager-dashboard-http-200")
                require(page.locator('a[href="/admin/license"]').count() == 0, "retired-license-link-absent")
                require(self.goto(page, "/admin/license").status == 410, "retired-license-http-410")
                self.record("Retired license route", locale=locale, http_status=410, link_absent=True)
            self.run(f"Retired license route {locale}", retired_license)

    def security(self):
        context = self.context(bypass_csp=False)
        page = context.new_page()
        response = self.goto(page, "/login")
        require(response.status == 200, "csp-page-http-200")
        policy = response.headers.get("content-security-policy", "")
        require("script-src 'self'" in policy and "'unsafe-inline'" not in policy, "csp-header-strict-script-source")
        page.evaluate("""()=>{
          window.__qaCspEvents=[];
          document.addEventListener('securitypolicyviolation',event=>window.__qaCspEvents.push({directive:event.effectiveDirective,blocked:event.blockedURI==='inline'?'inline':'external'}));
          const script=document.createElement('script');script.textContent='window.__qaInlineExecuted=true';document.head.append(script);
          const remote=document.createElement('script');remote.src='https://csp-probe.invalid/never-contact.js';document.head.append(remote);
        }""")
        page.wait_for_timeout(300)
        result = page.evaluate("({executed:window.__qaInlineExecuted===true,events:window.__qaCspEvents})")
        require(not result["executed"], "csp-inline-execution-blocked")
        require(any(item["blocked"] == "inline" and item["directive"].startswith("script-src") for item in result["events"]), "csp-browser-inline-violation-event")
        require(any(item["blocked"] == "external" and item["directive"].startswith("script-src") for item in result["events"]), "csp-browser-external-violation-event")
        self.record("Browser CSP enforcement", bypass_csp=False, inline_execution_blocked=True, external_script_blocked=True, violation_events=result["events"])
        response = context.request.post(self.fixture.base + "/register", form={"email": "missing@example.test", "password": "synthetic-invalid"}, max_redirects=0)
        require(response.status == 403, "csrf-missing-token-rejected")
        require("no-store" in response.headers.get("cache-control", ""), "csrf-error-page-no-store")
        from html.parser import HTMLParser

        class CsrfParser(HTMLParser):
            value = ""

            def handle_starttag(self, tag, attributes):
                fields = dict(attributes)
                if tag == "meta" and fields.get("name") == "csrf-token":
                    self.value = fields.get("content", "")

        parser = CsrfParser()
        parser.feed(response.text())
        require(isinstance(parser.value, str) and len(parser.value) >= 16, "csrf-error-fresh-token-present")
        self.record("Registration CSRF boundary", missing_token_http_status=403, error_no_store=True, fresh_token_present=True)
        stale = context.request.post(self.fixture.base + "/login", form={"_csrf": "stale-synthetic-csrf", "email": "missing@example.test", "password": "synthetic-invalid", "next": "/checkout"}, max_redirects=0)
        require(stale.status == 303 and "notice=security-refresh" in stale.headers.get("location", ""), "stale-login-safe-recovery-redirect")
        self.goto(page, stale.headers["location"])
        form = page.locator('form[action="/login"]')
        require(form.locator('[name="password"]').input_value() == "", "stale-login-password-cleared")
        fresh_token = form.locator('[name="_csrf"]').input_value()
        require(len(fresh_token) >= 16 and fresh_token != "stale-synthetic-csrf", "stale-login-fresh-csrf")
        require(form.locator('[name="next"]').input_value() == "/checkout", "stale-login-safe-next-preserved")
        self.record("Stale Login form recovery", redirect_status=303, fresh_token=True, password_cleared=True, safe_next_preserved=True)
        # Prove the no-JS oracle rejects both historic false-positive shapes.
        for mutant in ("<h1>Server error</h1>", '<h1>Welkom terug</h1><form method="post" action="/login"><input name="email" type="email" required><input name="password" type="password" required><input name="_csrf"><button type="submit">Sign in</button></form>'):
            page.set_content(mutant)
            rejected = False
            try:
                nojs_login_oracle(page, type("Response", (), {"status": 200})(), "fr")
            except QaFailure:
                rejected = True
            require(rejected, "nojs-oracle-rejects-mutant")
        self.record("No-JavaScript oracle negative controls", error_page_rejected=True, wrong_language_rejected=True)
        context.close()

    def execute(self):
        selected_node = shutil.which(self.args.node)
        require(selected_node is not None, "selected-node-executable-not-found")
        self.args.node = str(Path(selected_node).resolve())
        node = subprocess.run([self.args.node, "--version"], env=safe_environment(), capture_output=True, text=True, timeout=10)
        require(node.returncode == 0 and node.stdout.strip() == "v24.22.2", "required-node-24.22.2")
        self.results["runtime"]["node"] = node.stdout.strip()
        for package, expected in {"playwright": "1.62.0", "pyee": "13.0.1", "greenlet": "3.5.6", "typing_extensions": "4.16.0"}.items():
            require(importlib.metadata.version(package) == expected, "required-pinned-qa-dependencies")
        self.results["runtime"]["playwright"] = "1.62.0"
        self.results["runtime"]["qa_runner_sha256"] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
        self.results["runtime"]["fixture_server_sha256"] = hashlib.sha256(Path(__file__).with_name("fixture-server.mjs").read_bytes()).hexdigest()
        self.results["runtime"]["login_oracle_sha256"] = hashlib.sha256(Path(__file__).with_name("login_oracle.py").read_bytes()).hexdigest()
        self.results["runtime"]["request_budget_sha256"] = hashlib.sha256(Path(__file__).with_name("request_budget.py").read_bytes()).hexdigest()
        self.results["runtime"]["browser_coverage_sha256"] = hashlib.sha256(Path(__file__).with_name("browser_coverage.py").read_bytes()).hexdigest()
        self.axe_source = self.args.axe_path.read_text(encoding="utf-8") if self.args.axe_path else ""
        if self.axe_source:
            self.results["runtime"]["axe_sha256"] = hashlib.sha256(self.axe_source.encode()).hexdigest()
        self.fixture = Fixture(self.args)
        with self.fixture as fixture, selected_playwright_node(self.args.node):
            self.results["runtime"]["application_runtime"] = fixture.source_fingerprint
            (self.args.output / "application-runtime-manifest.json").write_text(json.dumps({"fingerprint": fixture.source_fingerprint, "files": fixture.source_manifest}, indent=2) + "\n", encoding="utf-8")
            self.results["runtime"]["application_runtime"]["manifest_file"] = "application-runtime-manifest.json"
            for role in ("manager", "other"):
                self.secret_values.update(fixture.metadata[role].values())
            from playwright.sync_api import sync_playwright
            from playwright._impl import _driver
            resolved_driver_node, _ = _driver.compute_driver_executable()
            require(Path(resolved_driver_node).resolve() == Path(self.args.node), "playwright-selected-node-resolver")
            with sync_playwright() as playwright:
                # Inspect the actual asyncio child process created by the pinned
                # SDK. Record only its executable identity, never args/env data.
                driver_process = playwright._impl_obj._connection._transport._proc
                actual_process = driver_process._transport.get_extra_info("subprocess")
                actual_arguments = actual_process.args
                require(isinstance(actual_arguments, (list, tuple)) and bool(actual_arguments), "playwright-driver-start-arguments-observed")
                require(Path(actual_arguments[0]).resolve() == Path(self.args.node), "playwright-driver-used-selected-node")
                require(driver_process.returncode is None and driver_process.pid > 0, "playwright-driver-process-running")
                self.results["runtime"]["playwright_driver"] = {
                    "selection": "validated --node through PLAYWRIGHT_NODEJS_PATH",
                    "node": node.stdout.strip(),
                    "node_sha256": hashlib.sha256(Path(self.args.node).read_bytes()).hexdigest(),
                    "sdk_driver_source_sha256": hashlib.sha256(Path(_driver.__file__).read_bytes()).hexdigest(),
                    "sdk_resolved_node_matches_selected": True,
                    "spawned_node_matches_selected": True,
                    "process_running_observed": True,
                    "evidence_method": "Pinned SDK resolver and actual asyncio child-process executable; no subprocess arguments or environment retained"
                }
                options = {"headless": True}
                if self.args.browser_executable:
                    options["executable_path"] = str(self.args.browser_executable)
                self.browser = playwright.chromium.launch(**options)
                self.results["runtime"]["browser"] = self.browser.version
                self.results["runtime"]["browser_selection"] = "explicit executable" if self.args.browser_executable else "Playwright bundled Chromium"
                try:
                    suite = self.args.suite
                    customer_ok = False
                    manager_ok = False
                    needs_customer = suite in ("all", "auth", "commerce")
                    needs_manager = suite in ("all", "auth", "manager") or (needs_customer and not self.args.simulated_email)
                    if needs_manager:
                        manager_ok = self.run("Manager authentication workflow", self.manager_auth)
                    if suite in ("all", "auth", "commerce"):
                        if self.args.simulated_email or manager_ok:
                            customer_ok = self.run("Customer authentication workflow", self.customer_auth)
                        else:
                            self.results["checks"].append({"check": "Customer authentication workflow", "status": "NOT RUN", "reason": "Offline Manager approval prerequisite failed"})
                    if suite in ("all", "commerce"):
                        if customer_ok:
                            self.run("Variant COD commerce workflow", self.commerce)
                        else:
                            self.results["checks"].append({"check": "Variant COD commerce workflow", "status": "NOT RUN", "reason": "Customer prerequisite failed"})
                    if suite in ("all", "manager"):
                        if manager_ok:
                            self.manager_smoke()
                        else:
                            self.results["checks"].append({"check": "Manager route matrix", "status": "NOT RUN", "reason": "Manager authentication prerequisite failed"})
                    if suite == "all":
                        if manager_ok and customer_ok and hasattr(self, "order_id"):
                            fulfilled = self.run("Manager COD fulfilment workflow", self.manager_fulfilment)
                            if fulfilled:
                                self.run("Manager COD cancellation workflow", self.manager_cancellation)
                            else:
                                self.results["checks"].append({"check": "Manager COD cancellation workflow", "status": "NOT RUN", "reason": "Fulfilment prerequisite failed"})
                        else:
                            self.results["checks"].append({"check": "Manager COD fulfilment workflow", "status": "NOT RUN", "reason": "Order or authentication prerequisite failed"})
                    if suite in ("all", "public"):
                        self.public()
                    if suite in ("all", "security"):
                        self.run("Security browser workflow", self.security)
                finally:
                    self.browser.close()


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--node", default="node", help="Node.js 24.22.2 executable")
    parser.add_argument("--app-root", type=Path, default=Path(__file__).resolve().parent.parent, help="Shipped application root; only runtime source/asset directories are copied")
    parser.add_argument("--browser-executable", type=Path, help="Optional Chromium; default is Playwright's matching installed browser")
    parser.add_argument("--axe-path", type=Path, help="axe-core 4.11.0 axe.min.js; required for public/manager/all")
    parser.add_argument("--output", type=Path, default=Path("qa-output") / dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ"), help="New public output directory (must not already exist)")
    parser.add_argument("--suite", choices=("all", "auth", "commerce", "public", "manager", "security"), default="all")
    parser.add_argument("--locales", default="en,ckb,ar,nl,fr,kmr")
    parser.add_argument("--widths", default="390,768,1440")
    parser.add_argument("--screenshots", action="store_true")
    parser.add_argument("--simulated-email", action="store_true", help="SIMULATED local intercepted provider; no actual delivery")
    parser.add_argument("--cart-drawer", action="store_true", help="Enable the synthetic cart-drawer appearance option and exercise its keyboard paths")
    args = parser.parse_args()
    if sys.version_info[:2] != (3, 13):
        parser.error("Python 3.13 is required")
    args.locales = args.locales.split(",")
    if not args.locales or len(set(args.locales)) != len(args.locales) or any(locale not in LOGIN_HEADINGS for locale in args.locales):
        parser.error("--locales must contain supported comma-separated locale codes")
    try:
        args.widths = [int(width) for width in args.widths.split(",")]
        if not args.widths or len(set(args.widths)) != len(args.widths) or any(width < 320 or width > 3840 for width in args.widths):
            raise ValueError()
    except ValueError:
        parser.error("--widths must contain comma-separated integers from 320 to 3840")
    if args.app_root.is_symlink():
        parser.error("--app-root must not be a symlink; installed node_modules is the only allowed dependency alias")
    args.app_root = args.app_root.resolve()
    if args.suite in ("all", "public", "manager") and not args.axe_path:
        parser.error("--axe-path is required for accessibility matrix suites; see qa/README.md")
    if args.axe_path:
        args.axe_path = args.axe_path.resolve()
        if not args.axe_path.is_file():
            parser.error("--axe-path must name an installed axe.min.js")
    if args.browser_executable:
        args.browser_executable = args.browser_executable.resolve()
    args.output = args.output.resolve()
    try:
        args.output.mkdir(parents=True, exist_ok=False)
    except FileExistsError:
        parser.error("--output must be a new directory; retain each run separately")
    return args


def main():
    audit = Audit(arguments())
    completed = audit.run("QA execution", audit.execute)
    if audit.args.suite == "all":
        from browser_coverage import missing_full_coverage
        missing = missing_full_coverage(audit.results)
        if missing:
            audit.results["checks"].append({"check": "Full-system evidence coverage", "status": "FAIL", "missing": missing})
        else:
            audit.record("Full-system evidence coverage", complete_for_requested_matrix=True)
    checks = audit.results["checks"]
    violations = sum(len(check.get("axe", {}).get("violations", [])) for check in checks)
    incomplete = sum(len(check.get("axe", {}).get("incomplete", [])) for check in checks)
    failed = sum(check["status"] in ("FAIL", "NOT RUN") for check in checks)
    removed = not audit.fixture.private.exists() if hasattr(audit, "fixture") and hasattr(audit.fixture, "private") else "NOT CREATED"
    audit.results.update({"finished_utc": dt.datetime.now(dt.timezone.utc).isoformat(), "status": "FAIL" if failed or violations or not completed else "PASS", "summary": {"passed_checks": sum(check["status"] == "PASS" for check in checks), "failed_or_not_run": failed, "axe_violation_items": violations, "axe_incomplete_items_pending_manual_review": incomplete}, "temporary_fixture_removed": removed})
    audit.save()
    print(f'{audit.results["status"]}: {audit.results["summary"]["passed_checks"]} checks passed; {failed} failed/not run; {violations} axe violations; {incomplete} axe incomplete items. Report: {audit.args.output / "browser-results.json"}')
    return 1 if audit.results["status"] == "FAIL" else 0


if __name__ == "__main__":
    raise SystemExit(main())
