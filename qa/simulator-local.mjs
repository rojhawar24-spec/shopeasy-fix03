// Test instrumentation for a disposable Apple simulator and isolated SQLite store.
// No HTML, cookie, credential, email, screenshot or database is saved to CI.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
const origin='http://127.0.0.1:41461';
if(process.env.GITHUB_ACTIONS!=='true'||!process.env.RUNNER_TEMP||!process.env.SIMULATOR_UDID)throw Error('Requires the disposable simulator job');
const folder=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'qa-safari-'));
Object.assign(process.env,{NODE_ENV:'test',CUSTOMER_SIGNUP_MODE:'password',RATE_LIMIT_BACKEND:'memory-single-instance',SEED_DEMO_DATA:'false',BASE_URL:origin,DATABASE_URL:pathToFileURL(path.join(folder,'qa.db')).href});
const url='/fixture-'+crypto.randomBytes(20).toString('hex');
const addr=crypto.randomBytes(16).toString('hex')+'@example.invalid';
const pw=crypto.randomBytes(18).toString('hex')+'Sq!7';
const header='views/partials/header.ejs';
const original=fs.readFileSync(header,'utf8');
if(!original.includes('</head>'))throw Error('Header missing');
fs.writeFileSync(header,original.replace('</head>','<script defer src="'+url+'.js"></script></head>'));
const {default:app}=await import(pathToFileURL(path.resolve('src/server.js')));
const expected=['safari','form','home','reload','private','logout','login','signed-in','private-after-logout'];
const seen=[];
let resolve;
const done=new Promise(r=>{resolve=r;});
const srv=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:41461'){res.writeHead(400);return res.end();}
 if(req.url===url+'.js'){
   res.setHeader('content-type','text/javascript');
   res.setHeader('cache-control','no-store');
   return res.end('('+run.toString()+')('+[url,addr,pw].map(s=>JSON.stringify(s)).join(',')+');');
 }
 if(req.method==='POST'&&req.url.startsWith(url+'/')){
   let step=req.url.slice(url.length+1);
   res.writeHead(204);res.end();
   if(step!==expected[seen.length]){resolve(false);return;}
   seen.push(step);console.log('PASS simulator-local '+step);
   if(seen.length===expected.length)resolve(true);
   return;
 }
 return app(req,res);
});
function run(report,email,password) {
  if(location.origin!=='http://127.0.0.1:41461')return;
  const signal=name=>fetch(report+'/'+name,{method:'POST',credentials:'omit'});
  const check=ok=>{if(!ok)throw Error('Unexpected browser state')};
  function form(path,fields={}) {
    const node=document.querySelector('form[action="'+path+'"]');
    check(node && new URL(node.action).origin===location.origin);
    for(const [name,value] of Object.entries(fields)){
      const input=node.elements.namedItem(name);
      if(input.type==='checkbox')input.checked=true;
      else input.value=value;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    check(node.checkValidity());
    const button=node.querySelector('button[type="submit"]');
    if(button)button.click();
    else node.requestSubmit();
  }
  window.addEventListener('load',async()=>{
    try {
      const session=sessionStorage, stage=session.stage||'register';
      const go=(next,url)=>{session.stage=next;location.href=url;};
      const logged=()=>!!document.querySelector('form[action="/logout"]');
      const own=()=>document.querySelector('.account-email strong')?.textContent.trim()===email;
      document.querySelector('[data-cookie-reject]')?.click();
      if(stage==='register'){
        check(navigator.userAgent.includes('iPhone')&&navigator.userAgent.includes('Safari'));
        await signal('safari');
        check(location.pathname==='/register'&&document.documentElement.scrollWidth<=innerWidth+1);
        await signal('form');session.stage='home';
        form('/register',{fullName:'Offline browser fixture',email,password,confirmPassword:password,termsAccepted:true});
      }else if(stage==='home'){
        check(location.pathname==='/'&&logged());await signal('home');session.stage='reload';location.reload();
      }else if(stage==='reload'){
        check(location.pathname==='/'&&logged());await signal('reload');go('private','/account');
      }else if(stage==='private'){
        check(own());await signal('private');session.stage='logout';form('/logout');
      }else if(stage==='logout'){
        check(!logged());await signal('logout');go('login','/login?lang=nl');
      }else if(stage==='login'){
        check(location.pathname==='/login');await signal('login');session.stage='signed-in';form('/login',{email,password});
      }else if(stage==='signed-in'){
        check(own());await signal('signed-in');session.stage='leave';form('/logout');
      }else if(stage==='leave'){
        go('closed','/account');
      }else if(stage==='closed'){
        check(location.pathname==='/login'&&!logged());session.clear();await signal('private-after-logout');
      }
    }catch{await signal('failed');}
  },{once:true});
}
await new Promise(r=>srv.listen(41461,'127.0.0.1',r));
const timer=setTimeout(()=>resolve(false),178000);
try {
  function open(attempt) {
    execFile('xcrun',['simctl','openurl',process.env.SIMULATOR_UDID,origin+'/register?lang=nl'],{timeout:55000},err=>{
      if(err && !seen.length && attempt===1)open(2);
    });
  }
  open(1);
  const ok=await done;
  console.log(ok?'SAFARI_LOCAL_OK':'SAFARI_LOCAL_STOPPED',seen.length);
  process.exitCode=ok?0:1;
} finally {
  clearTimeout(timer);
  fs.writeFileSync(header,original);
  srv.closeAllConnections();
  srv.close();
  fs.rmSync(folder,{recursive:true,force:true});
}
