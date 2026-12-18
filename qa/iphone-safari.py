"""One disposable test on the fixed public shop. No customer data or screenshots."""
import hashlib
import json
import os
import re
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = 'https://shopeasy-fix03.vercel.app'
DRIVER = 'http://127.0.0.1:5139'
SESSION = ''
PHASE = 'start'
COUNT = 0


def boot():
    def simctl(*args):
        return subprocess.check_output(['xcrun', 'simctl', *args], text=True)
    devices = json.loads(simctl('list', 'devices', 'available', '-j'))['devices']
    options = []
    for runtime, sims in devices.items():
        if '.iOS-' not in runtime:
            continue
        version = tuple(int(s) for s in runtime.split('.iOS-')[-1].split('-'))
        for sim in sims:
            if version[0]!=18:
                continue
            if sim.get('isAvailable') and sim['name'].startswith('iPhone '):
                options.append(((version==(18,5),sim['name']=='iPhone 16'),version,sim['name'],sim['udid']))
    if not options:
        raise SystemExit('No installed iPhone simulator')
    _,version,name,udid=max(options)
    print('SIMULATOR',name,'iOS','.'.join(map(str,version)),flush=True)
    # Headless boot first. Running commands before SpringBoard is ready can
    # fail even after the initial boot status has been returned.
    subprocess.run(['xcrun','simctl','boot',udid],check=True,timeout=140)
    subprocess.run(['xcrun','simctl','bootstatus',udid],check=True,timeout=260)
    with open(os.environ['GITHUB_ENV'], 'a') as f:
        f.write('SIMULATOR_UDID='+udid+'\n')
    time.sleep(20)
    for i in range(3):
        try:
            subprocess.run(['xcrun','simctl','launch',udid,'com.apple.mobilesafari'],check=True,timeout=65)
            print('PASS simulator Safari process launched',flush=True)
            break
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
            print('Launch retry',i+1,flush=True)
            time.sleep(14)
    time.sleep(18)


def smoke():
    # OCR is limited to anonymous pages, before any form has been filled.
    # Never output the image, its recognized text or any browser state.
    from pathlib import Path
    from tempfile import TemporaryDirectory
    udid=os.environ['SIMULATOR_UDID']
    with TemporaryDirectory() as folder:
        prog=Path(folder,'screen.swift')
        test=Path(folder,'screen')
        shot=Path(folder,'empty.png')
        prog.write_text('''
import Foundation
import Vision
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
let handler = VNImageRequestHandler(url: URL(fileURLWithPath: CommandLine.arguments[1]), options: [:])
try handler.perform([request])
let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string.lowercased() }
let text = lines.joined(separator:" ").filter { $0.isLetter }
exit(text.contains(CommandLine.arguments[2]) ? 0 : 1)
''')
        subprocess.run(['xcrun','swiftc',str(prog),'-o',str(test)],check=True,timeout=85)
        for path,word in [('login','inloggen'),('register','accountaanmaken'),('forgot-password','herstelcode')]:
            for i in range(2):
                try:
                    subprocess.run(['xcrun','simctl','openurl',udid,BASE+'/'+path+'?lang=nl'],check=True,timeout=60)
                    time.sleep(11)
                    subprocess.run(['xcrun','simctl','io',udid,'screenshot',str(shot)],check=True,timeout=18)
                    check('Safari displays public '+path,subprocess.run([str(test),str(shot),word],timeout=18).returncode==0)
                    shot.unlink(missing_ok=True)
                    break
                except (subprocess.CalledProcessError,subprocess.TimeoutExpired,RuntimeError):
                    if i:
                        print('INCONCLUSIVE public view',path)
                    time.sleep(4)


def command(path, body=None, method=None):
    raw = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(DRIVER+SESSION+path, raw, {'Content-Type':'application/json'},method=method)
    try:
        with urllib.request.urlopen(r, timeout=150) as response:
            return json.loads(response.read())['value']
    except urllib.error.HTTPError as error:
        if path=='/session':
            print('Session setup:',json.loads(error.read()).get('value',{}).get('message','')[:300])
        raise RuntimeError('WebDriver status '+str(error.code)) from None


def js(script, *args):
    return command('/execute/sync',{'script':script,'args':list(args)})


def check(name, ok):
    global COUNT
    if not ok:
        raise RuntimeError('check failed')
    COUNT+=1
    print('PASS',name)


def wait_for(script, seconds=38):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        try:
            if js('return location.origin===arguments[0] && ('+script+');',BASE):
                return
        except RuntimeError:
            pass
        time.sleep(0.35)
    raise RuntimeError('expected page state timed out')


def navigate(path):
    command('/url',{'url':BASE+path})
    wait_for("document.readyState!=='loading' && location.pathname==="+json.dumps(path.split('?')[0]))
    check('revision '+path.split('?')[0],js("return !!Array.from(document.scripts).find(s=>s.src.includes(arguments[0]))",os.environ['STOREFRONT_REVISION']))
    js("document.querySelector('[data-cookie-reject]')?.click()")


def submit(path, fields):
    selector='form[action="'+path+'"]'
    # Fill the actual form controls and drive the same validation, submit event,
    # same-origin CSRF fetch and redirects as the storefront button.
    result=js("""
        const form=document.querySelector(arguments[0]);
        if(!form || location.origin!==arguments[2] || new URL(form.action).origin!==arguments[2])return false;
        for(const [key,value] of Object.entries(arguments[1])){
            const input=form.elements.namedItem(key);
            if(!input)return false;
            if(input.type==='checkbox')input.checked=true;
            else input.value=value;
            for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));
        }
        if(!form.checkValidity())return false;
        const button=form.querySelector('button[type="submit"]');
        if(!button || button.disabled)return false;
        button.scrollIntoView({block:'center'});
        setTimeout(()=>button.click(),50);
        return true;
    """,selector,fields,BASE)
    check('valid browser form '+path,result)


def account(email):
    wait_for("location.pathname==='/account' && !!document.querySelector('.account-email strong')")
    check('private account belongs to fixture',js("return document.querySelector('.account-email strong').textContent.trim()===arguments[0]",email))


def logout():
    js("""const form=document.querySelector('form[action="/logout"]');
        if(!form) return false;
        setTimeout(()=>form.requestSubmit(),50);return true;""")
    wait_for("location.pathname==='/' && !document.querySelector('form[action=\"/logout\"]')")
    command('/url',{'url':BASE+'/account'})
    wait_for("location.pathname==='/login' && !!document.querySelector('form[action=\"/login\"]')")
    check('logout blocks private page',True)


def verify():
    global SESSION, PHASE
    PHASE='WebDriver startup'
    for _ in range(25):
        try:
            if command('/status') is not None:
                break
        except (OSError, RuntimeError):
            time.sleep(0.4)
    PHASE='iOS session'
    match={'platformName':'iOS','browserName':'Safari','safari:useSimulator':True,
           'safari:deviceType':'iPhone','safari:deviceUDID':os.environ['SIMULATOR_UDID']}
    v=command('/session',{'capabilities':{'alwaysMatch':match}})
    SESSION='/session/'+v['sessionId']
    caps=v['capabilities']
    print('ENGINE',caps.get('browserName'),caps.get('browserVersion'),caps.get('platformName'))
    check('Apple iOS Safari session',caps['platformName'].lower()=='ios' and caps['browserName'].lower()=='safari')
    PHASE='registration screen'
    navigate('/register?lang=nl')
    check('iPhone user agent',js("return navigator.userAgent.includes('iPhone') && navigator.userAgent.includes('Safari')"))
    check('registration fits viewport',js('return document.documentElement.scrollWidth<=innerWidth+1'))
    addr='esqa-'+secrets.token_hex(13)+'@example.invalid'
    pw=secrets.token_hex(16)+'Xg!7'
    print('FIXTURE_SHA256',hashlib.sha256(addr.encode()).hexdigest())
    fields=dict(email=addr,password=pw,confirmPassword=pw,fullName='EasyShop kwaliteitscontrole',termsAccepted=True)
    PHASE='new account to signed-in home'
    submit('/register',fields)
    wait_for("location.pathname==='/' && !!document.querySelector('form[action=\"/logout\"]')")
    check('registration goes directly to signed-in home',True)
    PHASE='account reload'
    navigate('/account')
    account(addr)
    command('/refresh',{})
    account(addr)
    PHASE='logout after registration'
    logout()
    PHASE='sign in'
    navigate('/login?lang=nl')
    check('login fits viewport',js('return document.documentElement.scrollWidth<=innerWidth+1'))
    submit('/login',dict(email=addr,password=pw))
    account(addr)
    PHASE='logout after sign-in'
    logout()
    PHASE='returning registration'
    navigate('/register?lang=nl')
    submit('/register',fields)
    wait_for("location.pathname==='/' && !!document.querySelector('form[action=\"/logout\"]')")
    check('returning customer reaches home',True)
    navigate('/account')
    account(addr)
    logout()
    print('SAFARI_OK',COUNT)


if __name__=='__main__':
    if sys.argv[1]=='boot':
        boot()
    elif sys.argv[1]=='smoke':
        smoke()
    elif sys.argv[1]=='verify':
        assert re.fullmatch('[a-f0-9]{12}',os.environ['STOREFRONT_REVISION'])
        driver=subprocess.Popen(['/usr/bin/safaridriver','--port','5139'], stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            verify()
        except Exception as exc:
            print('FAIL',PHASE,type(exc).__name__)
            sys.exit(1)
        finally:
            if SESSION:
                try:
                    command('',method='DELETE')
                except Exception:
                    pass
            driver.terminate()
