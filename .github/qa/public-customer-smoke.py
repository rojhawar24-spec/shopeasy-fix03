"""Anonymous production smoke: at most one temporary cart item; never order."""
import json
import sys
from urllib.parse import urljoin, urlsplit
from playwright.sync_api import sync_playwright, TimeoutError as BrowserTimeout

BASE = "https://shopeasy-fix03.vercel.app"
HOST = urlsplit(BASE).netloc
report = {"url": BASE, "scope": "anonymous visitor, temporary cart only", "checks": {}, "order_posts_allowed": 0}
allowed = {"/cart/add", "/cart/remove"}
fail = None

def require(condition, label):
    report["checks"][label] = bool(condition)
    if not condition:
        raise RuntimeError(label)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context(locale="nl-BE", viewport={"width": 390, "height": 844}, service_workers="block")
    page = context.new_page()
    page.set_default_timeout(12000)
    mutations = []
    def gate(route):
        u = urlsplit(route.request.url)
        if route.request.method in ("GET", "HEAD", "OPTIONS"):
            route.continue_()
        elif u.scheme == "https" and u.netloc == HOST and u.path in allowed and route.request.method == "POST":
            mutations.append(u.path)
            route.continue_()
        else:
            route.abort()
    context.route("**/*", gate)
    def visit(path):
        response = page.goto(urljoin(BASE, path), wait_until="domcontentloaded", timeout=35000)
        return response.status if response else 0
    cart_added = False
    try:
        status = visit("/")
        report["homepage_status"] = status
        require(status == 200 and urlsplit(page.url).netloc == HOST and page.locator("main").count() > 0, "public_homepage")
        status = visit("/shop")
        report["shop_status"] = status
        require(status == 200 and urlsplit(page.url).netloc == HOST and urlsplit(page.url).path == "/shop" and page.locator("main").count() > 0, "public_shop")
        require(visit("/cart") == 200, "anonymous_cart")
        require(page.locator("article.cart-item").count() == 0, "fresh_cart_empty")
        require(visit("/shop") == 200, "catalogue_available")
        links = page.locator('main a[href^="/product/"]').evaluate_all("els=>[...new Set(els.map(e=>e.getAttribute('href')))].slice(0,8)")
        report["candidate_products"] = len(links)
        require(bool(links), "catalogue_has_products")
        for path in links:
            if not isinstance(path, str) or not path.startswith("/product/") or path.startswith("//"):
                continue
            if visit(path) != 200:
                continue
            form = page.locator('form[action="/cart/add"]').first
            if form.count() == 0:
                continue
            try:
                variants = json.loads(form.get_attribute("data-variant-map") or "[]")
                if variants:
                    variant = next((v for v in variants if float(v.get("stock", 0)) > 0), None)
                    if not variant:
                        continue
                    one = form.locator("[data-option-one-select]")
                    if one.count():
                        one.select_option(value=str(variant["value"]), timeout=5000)
                    two = form.locator("[data-option-two-select]")
                    if two.count():
                        two.select_option(value=str(variant.get("value2", "")), timeout=5000)
                button = form.locator("[data-variant-submit]").first
                if button.count() == 0 or not button.is_enabled():
                    continue
                require(form.evaluate("f=>f.checkValidity()"), "product_form_valid")
                button.click(timeout=10000)
                page.wait_for_timeout(600)
                cart_added = True
                break
            except BrowserTimeout:
                if "/cart/add" in mutations:
                    cart_added = True
                    break
                continue
        require(cart_added, "cart_add_attempted")
        require(visit("/cart") == 200, "cart_after_add")
        require(page.locator("article.cart-item").count() == 1, "one_cart_line")
        status = visit("/checkout")
        report["checkout_status"] = status
        form = page.locator('form[action="/checkout"]')
        require(status == 200 and urlsplit(page.url).path == "/checkout" and form.count() == 1, "checkout_page")
        report["payment_methods_visible"] = form.locator('input[name="paymentMethod"]').evaluate_all("els=>els.filter(e=>!e.disabled&&e.getClientRects().length>0).map(e=>e.value)")
        report["payment_methods_rendered"] = form.locator('input[name="paymentMethod"]').evaluate_all("els=>els.map(e=>({value:e.value,disabled:e.disabled}))")
        report["checkout_closed_notice"] = page.locator("[data-public-orders-closed]").count() > 0
        report["checkout_submit_enabled"] = form.locator('button[type="submit"]').first.is_enabled() if form.locator('button[type="submit"]').count() else None
        report["card_method_rendered"] = form.locator('input[name="paymentMethod"][value="card"]').count() > 0
    except Exception as e:
        fail = type(e).__name__ + ": " + str(e).split("\n")[0][:160]
        report["failure"] = fail
    finally:
        if "/cart/add" in mutations:
            try:
                visit("/cart")
                forms = page.locator('form[action="/cart/remove"]')
                for i in range(forms.count()):
                    form = forms.nth(i)
                    fields = form.evaluate("el=>Object.fromEntries(new FormData(el))")
                    # This request uses only the fresh anonymous browser's own session.
                    response = context.request.post(BASE + "/cart/remove", form=fields, max_redirects=0, timeout=10000)
                    if response.status not in (200, 302, 303):
                        raise RuntimeError("cart cleanup HTTP " + str(response.status))
                visit("/cart")
                report["checks"]["cart_cleaned"] = page.locator("article.cart-item").count() == 0
            except Exception:
                report["checks"]["cart_cleaned"] = False
        report["browser_cart_add_requests"] = mutations.count("/cart/add")
        report["production_order_submitted"] = False
        context.close()
        browser.close()
print(json.dumps(report, ensure_ascii=False, indent=2))
if fail or report["checks"].get("cart_cleaned") is False:
    sys.exit(1)
