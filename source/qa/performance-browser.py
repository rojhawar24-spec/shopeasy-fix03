#!/usr/bin/env python3
"""Real Chromium lab samples against the existing isolated, loopback-only QA fixture."""
import importlib.util
import json
from pathlib import Path
import shutil
import sys
from types import SimpleNamespace
from urllib.parse import urlsplit

spec = importlib.util.spec_from_file_location("shopeasy_qa_fixture", Path(__file__).with_name("run-browser-qa.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)
from playwright.sync_api import sync_playwright

OBSERVER = """() => {
  const values = {lcpMs: null, cls: 0, shiftStart: null, lastShift: null, shiftSum: 0, longTasks: [], shiftSources: []};
  window.__shopLab = values;
  values.scrollEvents=[]; values.visibility=[document.visibilityState];
  document.addEventListener('visibilitychange',()=>values.visibility.push(document.visibilityState));
  document.addEventListener('scroll',e=>{if(values.scrollEvents.length<10)values.scrollEvents.push({ms:performance.now(),tag:e.target?.tagName||'document',classes:[...(e.target?.classList||[])].slice(0,4)});},true);
  const observe = (type, fn) => { if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver(list => list.getEntries().forEach(fn)).observe({type, buffered:true}); };
  observe('largest-contentful-paint', e => { values.lcpMs = e.startTime; });
  observe('layout-shift', e => {
    if (e.hadRecentInput) return;
    if (values.shiftStart === null || e.startTime - values.lastShift > 1000 || e.startTime - values.shiftStart > 5000) { values.shiftStart=e.startTime; values.shiftSum=0; }
    values.shiftSum+=e.value; values.lastShift=e.startTime; values.cls=Math.max(values.cls,values.shiftSum);
    if(values.shiftSources.length<20)for(const source of e.sources||[]){const node=source.node;if(node instanceof Element)values.shiftSources.push({tag:node.tagName,classes:[...node.classList].slice(0,5),value:e.value});}
  });
  observe('longtask', e => values.longTasks.push(e.duration));
}"""
COLLECT = """() => {
  const v=window.__shopLab, n=performance.getEntriesByType('navigation')[0], p=performance.getEntriesByName('first-contentful-paint')[0], resources=performance.getEntriesByType('resource').filter(e=>new URL(e.name).origin===location.origin);
  const round=x=>Number(x.toFixed(2));
  return {ttfbMs:round(n.responseStart-n.requestStart),domContentLoadedMs:round(n.domContentLoadedEventEnd),loadMs:round(n.loadEventEnd),
    fcpMs:p?round(p.startTime):null,lcpMs:v.lcpMs===null?null:round(v.lcpMs),cls:round(v.cls),longTaskCount:v.longTasks.length,
    longTaskTotalMs:round(v.longTasks.reduce((a,b)=>a+b,0)),blockingOver50Ms:round(v.longTasks.reduce((a,b)=>a+Math.max(0,b-50),0)),resourceCount:resources.length,
    sameOriginTransferBytes:n.transferSize+resources.reduce((a,b)=>a+b.transferSize,0),layoutWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,visualViewportWidth:visualViewport?.width||innerWidth,horizontalOverflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth),shiftSources:v.shiftSources,overflowCandidates:[...document.querySelectorAll('body *')].map(e=>{const r=e.getBoundingClientRect();return {tag:e.tagName,classes:[...e.classList].slice(0,5),left:round(r.left),right:round(r.right),width:round(r.width),overflow:round(Math.max(0,-r.left,r.right-document.documentElement.clientWidth))};}).filter(r=>r.width>0&&r.overflow>1).sort((a,b)=>b.overflow-a.overflow).slice(0,8)};
}"""

def main():
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node executable unavailable")
    args = SimpleNamespace(node=node, app_root=Path(__file__).resolve().parent.parent, simulated_email=False, cart_drawer=False)
    results = []
    failures = []
    with qa.Fixture(args) as fixture, sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        try:
            # Fresh contexts per route; never read browser storage, user identities,
            # cookies, response bodies, screenshots or URLs containing tokens.
            for profile, viewport, mobile in [("desktop", {"width":1440,"height":900}, False), ("mobile", {"width":390,"height":844}, True)]:
                for locale in ("en", "kmr"):
                    for route in ("/", "/shop", "/product/qa-product-1"):
                        for repeat in range(2):
                            context=browser.new_context(viewport=viewport,device_scale_factor=1,is_mobile=mobile,has_touch=mobile)
                            stage = 'context-setup'
                            try:
                                # Prevent all external browser traffic, including any external asset.
                                context.route("**/*",lambda req: req.continue_() if urlsplit(req.request.url).netloc==urlsplit(fixture.base).netloc else req.abort())
                                page=context.new_page()
                                page.bring_to_front()
                                page.add_init_script("("+OBSERVER+")()")
                                cdp=context.new_cdp_session(page)
                                cdp.send("Network.enable")
                                cdp.send("Network.setCacheDisabled",{"cacheDisabled":True})
                                if mobile:
                                    cdp.send("Network.emulateNetworkConditions",{"offline":False,"latency":100,"downloadThroughput":200000,"uploadThroughput":93750,"connectionType":"cellular4g"})
                                    cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
                                url=fixture.base+route+("?lang="+locale)
                                stage = "navigation"
                                response=page.goto(url,wait_until="load",timeout=45000)
                                if response is None or response.status!=200:
                                    stage = "HTTP-" + str(response.status if response else 0)
                                    raise RuntimeError("Browser route did not return 200")
                                stage = "paint-observer"
                                page.wait_for_function("() => window.__shopLab?.lcpMs !== null && performance.getEntriesByName('first-contentful-paint').length > 0", timeout=15000)
                                page.wait_for_timeout(1500)
                                values=page.evaluate(COLLECT)
                                lang=page.locator("html").get_attribute("lang") or ""
                                direction=page.locator("html").get_attribute("dir")
                                stage = "locale-or-direction"
                                if not lang.startswith(locale) or (locale=="kmr" and direction!="rtl"): raise RuntimeError("Unexpected locale or direction")
                                stage = "paint-metrics"
                                if values["lcpMs"] is None or values["fcpMs"] is None: raise RuntimeError("Required paint measurement unavailable")
                                # Mobile auto-zoom must not turn a wide layout into a false pass.
                                values["horizontalOverflow"]=max(values["horizontalOverflow"], values["scrollWidth"]-viewport["width"])
                                result={"profile":profile,"locale":locale,"route":route,"repeat":repeat+1,**values}
                                # The owner requested a wrapping collection grid, not a carousel.
                                # Preserve all cold-paint budgets and test the actual mobile layout.
                                if mobile and route=="/":
                                    stage="home-collection-grid"
                                    grid=page.locator("#featured .product-grid-signature")
                                    geometry=grid.evaluate("""e=>({offset:e.scrollLeft,overflow:e.scrollWidth-e.clientWidth,display:getComputedStyle(e).display,count:e.querySelectorAll('.product-card').length,columns:getComputedStyle(e).gridTemplateColumns.split(' ').length})""")
                                    if geometry["display"]!="grid" or geometry["count"]<2 or geometry["columns"]<1 or geometry["overflow"]>1 or abs(geometry["offset"])>1:
                                        raise RuntimeError("Collection must wrap without horizontal scrolling")
                                    stage="home-collection-product-link"
                                    link=grid.locator('.product-card a[href^="/product/"]').first
                                    href=link.get_attribute("href")
                                    if not href or not href.startswith("/product/"):
                                        raise RuntimeError("Missing real product destination")
                                    result["homeCollection"]={"cards":geometry["count"],"columns":geometry["columns"],"overflow":geometry["overflow"],"productLink":True}
                                results.append(result)
                                print("PERF_BROWSER_SAMPLE "+json.dumps(result,separators=(",",":")),flush=True)
                            except Exception as error:
                                failure={"profile":profile,"locale":locale,"route":route,"repeat":repeat+1,"stage":stage,"type":type(error).__name__}
                                if stage in ("paint-observer","paint-metrics"):
                                    try:
                                        failure["paintDiagnostics"]=page.evaluate("""() => ({visibility:document.visibilityState,paint:performance.getEntriesByType('paint').map(e=>({name:e.name,ms:e.startTime})),lcp:window.__shopLab?.lcpMs??null,scrollEvents:window.__shopLab?.scrollEvents||[],visibilityHistory:window.__shopLab?.visibility||[],scrollWidth:document.documentElement.scrollWidth,hero:[...document.querySelectorAll('#homepage-title,.v17-home-copy,.v17-spotlight-image')].map(e=>{const r=e.getBoundingClientRect();return {tag:e.tagName,x:r.x,y:r.y,width:r.width,height:r.height,visibility:getComputedStyle(e).visibility,opacity:getComputedStyle(e).opacity}})})""")
                                    except Exception:
                                        failure["paintDiagnostics"]="unavailable"
                                failures.append(failure)
                                print("PERF_BROWSER_SAMPLE_FAILED "+json.dumps(failure,separators=(",",":")),flush=True)
                            finally:
                                context.close()
        finally:
            browser.close()
        fingerprint=fixture.source_fingerprint
        browser_version=browser.version
    # The laboratory reports each measurement; it never equates it with field
    # Core Web Vitals. Fail explicit budgets, not missing or slow measurements.
    violations=[{"profile":r["profile"],"locale":r["locale"],"route":r["route"],"repeat":r["repeat"]} for r in results if r["lcpMs"]>2500 or r["cls"]>0.1 or r["horizontalOverflow"]>1]
    report={"scope":"disposable local SQLite / headless Chromium; cold per route; mobile 100ms latency, 1.6Mbps download, 4x CPU throttle","browser":browser_version,"source":fingerprint,"samples":len(results),"sampleFailures":failures,"budgetViolations":violations,"fieldINP":"NOT MEASURED","fieldCWV":"NOT MEASURED"}
    print("PERF_BROWSER_SUMMARY "+json.dumps(report,separators=(",",":")),flush=True)
    return 1 if violations or failures or len(results)!=24 else 0

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as error:
        # Never log Playwright exceptions: they may contain browser state.
        print("PERF_BROWSER_FAILED "+type(error).__name__,file=sys.stderr)
        sys.exit(1)
