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
  const values = {lcpMs: null, cls: 0, shiftStart: null, lastShift: null, shiftSum: 0, longTasks: []};
  window.__shopLab = values;
  const observe = (type, fn) => { if (PerformanceObserver.supportedEntryTypes.includes(type)) new PerformanceObserver(list => list.getEntries().forEach(fn)).observe({type, buffered:true}); };
  observe('largest-contentful-paint', e => { values.lcpMs = e.startTime; });
  observe('layout-shift', e => {
    if (e.hadRecentInput) return;
    if (values.shiftStart === null || e.startTime - values.lastShift > 1000 || e.startTime - values.shiftStart > 5000) { values.shiftStart=e.startTime; values.shiftSum=0; }
    values.shiftSum+=e.value; values.lastShift=e.startTime; values.cls=Math.max(values.cls,values.shiftSum);
  });
  observe('longtask', e => values.longTasks.push(e.duration));
}"""
COLLECT = """() => {
  const v=window.__shopLab, n=performance.getEntriesByType('navigation')[0], p=performance.getEntriesByName('first-contentful-paint')[0], resources=performance.getEntriesByType('resource').filter(e=>new URL(e.name).origin===location.origin);
  const round=x=>Number(x.toFixed(2));
  return {ttfbMs:round(n.responseStart-n.requestStart),domContentLoadedMs:round(n.domContentLoadedEventEnd),loadMs:round(n.loadEventEnd),
    fcpMs:p?round(p.startTime):null,lcpMs:v.lcpMs===null?null:round(v.lcpMs),cls:round(v.cls),longTaskCount:v.longTasks.length,
    longTaskTotalMs:round(v.longTasks.reduce((a,b)=>a+b,0)),blockingOver50Ms:round(v.longTasks.reduce((a,b)=>a+Math.max(0,b-50),0)),resourceCount:resources.length,
    sameOriginTransferBytes:n.transferSize+resources.reduce((a,b)=>a+b.transferSize,0),horizontalOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
}"""

def main():
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node executable unavailable")
    args = SimpleNamespace(node=node, app_root=Path(__file__).resolve().parent.parent, simulated_email=False, cart_drawer=False)
    results = []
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
                            try:
                                # Prevent all external browser traffic, including any external asset.
                                context.route("**/*",lambda req: req.continue_() if urlsplit(req.request.url).netloc==urlsplit(fixture.base).netloc else req.abort())
                                page=context.new_page()
                                page.add_init_script("("+OBSERVER+")()")
                                cdp=context.new_cdp_session(page)
                                cdp.send("Network.enable")
                                cdp.send("Network.setCacheDisabled",{"cacheDisabled":True})
                                if mobile:
                                    cdp.send("Network.emulateNetworkConditions",{"offline":False,"latency":100,"downloadThroughput":200000,"uploadThroughput":93750,"connectionType":"cellular4g"})
                                    cdp.send("Emulation.setCPUThrottlingRate",{"rate":4})
                                url=fixture.base+route+("?lang="+locale)
                                response=page.goto(url,wait_until="load",timeout=30000)
                                if response is None or response.status!=200: raise RuntimeError("Browser route did not return 200")
                                page.wait_for_timeout(1000)
                                values=page.evaluate(COLLECT)
                                lang=page.locator("html").get_attribute("lang") or ""
                                direction=page.locator("html").get_attribute("dir")
                                if not lang.startswith(locale) or (locale=="kmr" and direction!="rtl"): raise RuntimeError("Unexpected locale or direction")
                                if values["lcpMs"] is None or values["fcpMs"] is None: raise RuntimeError("Required paint measurement unavailable")
                                result={"profile":profile,"locale":locale,"route":route,"repeat":repeat+1,**values}
                                results.append(result)
                                print("PERF_BROWSER_SAMPLE "+json.dumps(result,separators=(",",":")),flush=True)
                            finally:
                                context.close()
        finally:
            browser.close()
        fingerprint=fixture.source_fingerprint
        browser_version=browser.version
    # The laboratory reports each measurement; it never equates it with field
    # Core Web Vitals. Fail explicit budgets, not missing or slow measurements.
    violations=[{"profile":r["profile"],"locale":r["locale"],"route":r["route"],"repeat":r["repeat"]} for r in results if r["lcpMs"]>2500 or r["cls"]>0.1 or r["horizontalOverflow"]>1]
    report={"scope":"disposable local SQLite / headless Chromium; cold per route; mobile 100ms latency, 1.6Mbps download, 4x CPU throttle","browser":browser_version,"source":fingerprint,"samples":len(results),"budgetViolations":violations,"fieldINP":"NOT MEASURED","fieldCWV":"NOT MEASURED"}
    print("PERF_BROWSER_SUMMARY "+json.dumps(report,separators=(",",":")),flush=True)
    return 1 if violations or len(results)!=24 else 0

if __name__=="__main__":
    try:
        sys.exit(main())
    except Exception as error:
        # Never log Playwright exceptions: they may contain browser state.
        print("PERF_BROWSER_FAILED "+type(error).__name__,file=sys.stderr)
        sys.exit(1)
