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
    # A cold iOS simulator can take several minutes to start Safari.
    for i in range(9):
        time.sleep(15)
        try:
            subprocess.run(['xcrun','simctl','openurl',udid,BASE+'/login?lang=nl'],check=True,timeout=60)
            print('Safari warmup ready',flush=True)
            time.sleep(25)
            return
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
            print('Launch retry',i+1,flush=True)
    time.sleep(15)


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
    # Keep this authenticated session to generate the customer's saved code.
    # Sign out immediately after issuance to test recovery as a guest.
    PHASE='protect account'
    navigate('/account/recovery-code?lang=nl')
    check('recovery belongs to signed-in customer',js("return document.querySelector('input[name=email]')?.value===arguments[0]",addr))
    submit('/account/recovery-code',dict(currentPassword=pw))
    wait_for("!!document.querySelector('[data-recovery-secret]')")
    saved=js("return document.querySelector('[data-recovery-secret]').value")
    check('one-time recovery code issued',re.fullmatch(r'[A-F0-9]{8}(?:-[A-F0-9]{8}){3}',saved))
    check('code excluded from URL',js('return !location.href.includes(arguments[0])',saved))
    logout()
    PHASE='recover via the forgot password link'
    navigate('/login?lang=nl')
    js("""setTimeout(()=>document.querySelector('a[href^="/forgot-password"]').click(),30)""")
    wait_for("""location.pathname==='/forgot-password' && !!document.querySelector('form[action="/forgot-password/saved"]')""")
    check('forgot password form visible in Safari',js("return !!document.querySelector('details[data-saved-recovery][open]') && document.documentElement.scrollWidth<=innerWidth+1"))
    new=secrets.token_hex(16)+'Xg!7'
    fields=dict(email=addr,recoveryCode=saved,password=new,confirmPassword=new)
    submit('/forgot-password/saved',fields)
    wait_for("!!document.querySelector('.success-alert') && !!document.querySelector('[data-recovery-secret]')")
    check('reset and rotate recovery code',js("return document.querySelector('[data-recovery-secret]').value.length===35 && document.querySelector('[data-recovery-secret]').value!==arguments[0]",saved))
    PHASE='recovery replay rejected'
    navigate('/forgot-password?lang=nl')
    submit('/forgot-password/saved',fields)
    wait_for("!!document.getElementById('saved-error')")
    check('used recovery code refused',True)
    PHASE='old password rejected'
    navigate('/login?lang=nl')
    submit('/login',dict(email=addr,password=pw))
    wait_for("!!document.getElementById('auth-error')")
    check('old password refused',True)
    PHASE='sign in with new password'
    navigate('/login?lang=nl')
    submit('/login',dict(email=addr,password=new))
    account(addr)
    command('/refresh',{})
    account(addr)
    logout()
    print('SAFARI_OK',COUNT)


if __name__=='__main__':
    if sys.argv[1]=='boot':
        boot()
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
