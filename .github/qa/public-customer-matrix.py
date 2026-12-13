"""Read-only public coverage plus one temporary anonymous cart. No order POSTs."""
import json, sys, re
from urllib.parse import urljoin, urlsplit, urlencode
from playwright.sync_api import sync_playwright

BASE="https://shopeasy-fix03.vercel.app"
HOST=urlsplit(BASE).netloc
LOCALES=("nl","en","fr","ckb","kmr","ar")
WIDTHS=(320,768,1440)
INFO=("/contact","/faq","/privacy","/terms","/shipping-returns","/imprint","/cookies","/withdrawal-form","/login","/register","/forgot-password","/order-lookup")
PRIVATE=("/account","/account/security","/admin","/admin/products","/admin/categories","/admin/orders","/admin/returns","/admin/customers","/admin/coupons","/admin/bundles","/admin/gift-cards","/admin/newsletter","/admin/reviews","/admin/stories","/admin/appearance","/admin/branding","/admin/settings","/admin/e-invoicing","/admin/staff","/admin/audit","/admin/gdpr","/admin/license")
report={"url":BASE,"scope":"public browser; anonymous session only; no real checkout submission","checks":[],"payment_methods_by_locale":{},"optional_features":{},"notes":[],"production_order_submitted":False}
def check(name, passed, **details):
    report["checks"].append({"name":name,"passed":bool(passed),**details})
def localized(path,lang):
    return path+("&" if "?" in path else "?")+urlencode({"lang":lang})

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True)
    context=browser.new_context(viewport={"width":1440,"height":900},locale="nl-BE",service_workers="block")
    page=context.new_page()
    page.set_default_timeout(10000)
    errors=[]
    allowed_posts=[]
    blocked_posts=0
    page.on("pageerror",lambda e: errors.append(type(e).__name__))
    def gate(route):
        global blocked_posts
        u=urlsplit(route.request.url)
        if route.request.method in ("GET","HEAD","OPTIONS"):
            route.continue_()
        elif route.request.method=="POST" and u.scheme=="https" and u.netloc==HOST and u.path in ("/cart/add","/cart/update","/cart/remove"):
            allowed_posts.append(u.path)
            route.continue_()
        else:
            blocked_posts+=1
            route.abort()
    context.route("**/*",gate)
    def visit(path):
        response=page.goto(urljoin(BASE,path),wait_until="domcontentloaded",timeout=35000)
        return response.status if response else 0
    def layout(label,lang):
        for width in WIDTHS:
            page.set_viewport_size({"width":width,"height":900})
            page.evaluate("()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
            m=page.evaluate("""()=>({
              viewport:innerWidth, scroll:document.documentElement.scrollWidth,
              lang:document.documentElement.lang.split('-')[0],
              dir:document.documentElement.dir,
              main:!!document.querySelector('main'),
              h1:!!document.querySelector('main h1'),
              title:document.title.trim().length>0
            })""")
            check(label+"/layout/"+str(width),m["scroll"]<=width+2 and m["main"] and m["title"],**m)
            check(label+"/language/"+str(width),m["lang"]==lang and m["dir"]==("rtl" if lang in ("ckb","kmr","ar") else "ltr"),actual=m["lang"],direction=m["dir"])
    def public_page(path,lang,label=None):
        label=label or lang+":"+path
        before=len(errors)
        try:
            status=visit(path)
            check(label+"/http",status==200 and urlsplit(page.url).netloc==HOST,status=status)
            if status==200 and urlsplit(page.url).netloc==HOST:
                layout(label,lang)
            check(label+"/js",len(errors)==before)
            return status
        except Exception as e:
            check(label+"/navigation",False,error=type(e).__name__)
            return 0
    def products():
        return page.locator('.product-card h3 a[href^="/product/"]').evaluate_all("els=>els.map(e=>({path:e.getAttribute('href'),name:e.textContent.trim()})).slice(0,8)")
    def post_cart(form,path,fields_override=None):
        data=form.evaluate("f=>Object.fromEntries(new FormData(f))")
        data.update(fields_override or {})
        response=context.request.post(BASE+path,form=data,max_redirects=0,timeout=15000)
        return response.status
    catalog=[]
    cart_attempt=False
    try:
        # Seed the guest's cart once, using a real storefront form.
        public_page(localized("/shop","nl"),"nl","nl:initial shop")
        catalog=products()
        check("catalogue/nonempty",bool(catalog),sample_count=len(catalog))
        for item in catalog:
            try:
                if visit(item["path"])!=200:continue
                form=page.locator('form[action="/cart/add"]').first
                if form.count()==0:continue
                variants=json.loads(form.get_attribute("data-variant-map") or "[]")
                if variants:
                    v=next((x for x in variants if float(x.get("stock",0))>0),None)
                    if not v:continue
                    one=form.locator("[data-option-one-select]")
                    if one.count():one.select_option(value=str(v["value"]),timeout=5000)
                    two=form.locator("[data-option-two-select]")
                    if two.count():two.select_option(value=str(v.get("value2","")),timeout=5000)
                button=form.locator("[data-variant-submit]").first
                if not button.count() or not button.is_enabled():continue
                if not form.evaluate("f=>f.checkValidity()"):continue
                cart_attempt=True
                button.click(timeout=10000)
                page.wait_for_timeout(400)
                break
            except Exception:
                if "/cart/add" in allowed_posts:break
        check("cart/one_add_request",allowed_posts.count("/cart/add")==1)
        if visit("/cart")==200:
            check("cart/one_line",page.locator("article.cart-item").count()==1)
            qty=page.locator('form[action="/cart/update"] input[name="quantity"]').first
            if qty.count() and int(qty.get_attribute("max") or "0")>=2:
                form=page.locator('form[action="/cart/update"]').first
                status=post_cart(form,"/cart/update",{"quantity":"2"})
                visit("/cart")
                check("cart/update_quantity",status in (200,302,303) and page.locator('form[action="/cart/update"] input[name="quantity"]').first.input_value()=="2",status=status)
                status=post_cart(page.locator('form[action="/cart/update"]').first,"/cart/update",{"quantity":"1"})
                visit("/cart")
                check("cart/restore_quantity",status in (200,302,303) and page.locator('form[action="/cart/update"] input[name="quantity"]').first.input_value()=="1",status=status)
            else:
                report["notes"].append("Quantity 2 not tested: selected product has only one available unit or cart missing.")
        # Actual public page rendering for every locale and three viewport widths.
        for lang in LOCALES:
            public_page(localized("/",lang),lang,lang+":home")
            public_page(localized("/shop",lang),lang,lang+":shop")
            if catalog:
                public_page(localized(catalog[0]["path"],lang),lang,lang+":product")
            public_page("/cart",lang,lang+":cart")
            status=public_page("/checkout",lang,lang+":checkout")
            if status==200:
                form=page.locator('form[action="/checkout"]')
                check(lang+":checkout/form",form.count()==1 and urlsplit(page.url).path=="/checkout")
                if form.count()==1:
                    methods=form.locator('input[name="paymentMethod"]').evaluate_all("els=>els.map(e=>({value:e.value,disabled:e.disabled}))")
                    report["payment_methods_by_locale"][lang]=methods
                    check(lang+":checkout/contact_fields",all(form.locator('[name="'+name+'"]').count()==1 for name in ("customerEmail","customerPhone","shippingName","shippingAddress","shippingCity","shippingCountry","termsAccepted")))
                    check(lang+":checkout/empty_required_fields_rejected",not form.evaluate("f=>f.checkValidity()"))
        # Dutch pages and catalogue interactions. No form submissions except cart.
        public_page(localized("/shop","nl"),"nl","nl:search base")
        if catalog:
            query=catalog[0]["name"][:80]
            path="/shop?"+urlencode({"search":query,"lang":"nl"})
            status=visit(path)
            results=products()
            check("search/existing_product",status==200 and any(urlsplit(x["path"]).path==urlsplit(catalog[0]["path"]).path for x in results),returned=len(results))
            status=visit("/shop?search=qa-unmatchable-catalogue-9f4b812e&lang=nl")
            check("search/no_results",status==200 and not products())
        for sort in ("newest","price_low","price_high","name"):
            status=visit("/shop?"+urlencode({"sort":sort,"lang":"nl"}))
            selector=page.locator("#sort-filter")
            check("sort/"+sort,status==200 and selector.count()==1 and selector.input_value()==sort)
        visit(localized("/shop","nl"))
        categories=page.locator('a[href^="/category/"]').evaluate_all("els=>[...new Set(els.map(e=>e.getAttribute('href')))].slice(0,3)")
        report["optional_features"]["sampled_categories"]=len(categories)
        for i,path in enumerate(categories):
            public_page(path,"nl","nl:category"+str(i+1))
        for path in INFO:
            public_page(path,"nl","nl:"+path)
        status=visit("/stories")
        report["optional_features"]["stories_http"]=status
        if status==200:layout("nl:stories","nl")
        else:check("stories/disabled_or_available",status==404,status=status)
        # Anonymous access checks: no redirects followed, no private data read.
        for path in PRIVATE:
            try:
                response=context.request.get(BASE+path,max_redirects=0,timeout=15000)
                location=response.headers.get("location","")
                local=urlsplit(urljoin(BASE,location))
                blocked=response.status in (401,403) or (response.status in (301,302,303,307,308) and local.netloc==HOST and local.path=="/login")
                check("guest_denied:"+path,blocked,status=response.status)
            except Exception as e:check("guest_denied:"+path,False,error=type(e).__name__)
    except Exception as e:
        check("unexpected_test_error",False,error=type(e).__name__)
    finally:
        if cart_attempt or "/cart/add" in allowed_posts:
            try:
                visit("/cart")
                forms=page.locator('form[action="/cart/remove"]')
                for i in range(forms.count()):
                    status=post_cart(forms.nth(i),"/cart/remove")
                    if status not in (200,302,303):raise RuntimeError("cleanup response")
                visit("/cart")
                check("cart/cleanup",page.locator("article.cart-item").count()==0)
            except Exception:check("cart/cleanup",False)
        report["browser_allowed_posts"]=allowed_posts
        report["blocked_non_cart_posts"]=blocked_posts
        report["page_error_count"]=len(errors)
        context.close()
        browser.close()
passed=sum(x["passed"] for x in report["checks"])
report["summary"]={"checks":len(report["checks"]),"passed":passed,"failed":len(report["checks"])-passed}
# Print failures and measured payment availability; all successful assertions counted.
report["failures"]=[x for x in report["checks"] if not x["passed"]]
del report["checks"]
print(json.dumps(report,ensure_ascii=False,indent=2))
sys.exit(1 if report["summary"]["failed"] else 0)
