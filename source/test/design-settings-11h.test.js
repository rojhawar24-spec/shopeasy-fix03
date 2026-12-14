import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ejs from 'ejs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const view=name=>read('views/admin/'+name+'.ejs');
const locales=['en','nl','fr','ckb','kmr','ar'];
const maps=[
 ['appearance','designStudioCopyMap','designStudioCopy'],
 ['settings','settingsNavCopyMap','settingsNavCopy'],
 ['e-invoicing','invoiceUiCopyMap','invoiceUiCopy']
];
function extract(source,mapName){
 const anchor='const '+mapName+'=';
 const start=source.indexOf(anchor);
 assert.ok(start>=0,mapName);
 const json=source.slice(start+anchor.length).match(/^\{.*?\};/);
 assert.ok(json,mapName);
 return JSON.parse(json[0].slice(0,-1));
}
function renderCopy(source,mapName,expression,locale){
 const start=source.indexOf('const '+mapName+'=');
 const end=source.indexOf('%>',start);
 assert.ok(start>=0&&end>start,mapName);
 return JSON.parse(ejs.render('<% '+source.slice(start,end)+' %><%- JSON.stringify('+expression+') %>',{locale}));
}
for(const locale of locales){
 test('Design and settings critical guidance resolves in '+locale,()=>{
  for(const [file,mapName,expression] of maps){
   const source=view(file);
   const map=extract(source,mapName);
   const copy=map[locale];
   assert.ok(copy,mapName+' '+locale);
   assert.ok(Object.values(copy).every(v=>typeof v==='string'&&v.trim()));
   assert.deepEqual(renderCopy(source,mapName,expression,locale),copy);
   if(locale!=='en')assert.notDeepEqual(copy,map.en);
  }
  assert.equal(extract(view('settings'),'settingsNavCopyMap')[locale].length,9);
  assert.match(extract(view('appearance'),'designStudioCopyMap')[locale].contrast,/\{ratio\}/);
 });
}
test('Design preview contrast, validity and reset remain local and use localized messages',()=>{
 const map=extract(view('appearance'),'designStudioCopyMap').nl;
 const mock=value=>({value,events:{},validity:'',addEventListener(name,fn){this.events[name]=fn},setCustomValidity(message){this.validity=message}});
 const primary=mock('#244c40'),accent=mock('#d8b68a'),font=mock('inter'),reset=mock('');
 const props={};
 const sample={style:{setProperty(key,value){props[key]=value}}};
 const status={dataset:{contrastTemplate:map.contrast,contrastPass:map.pass,contrastFail:map.fail,contrastInvalid:map.invalid}};
 const nodes={'[name="brandPrimary"]':primary,'[name="brandAccent"]':accent,'[name="font"]':font,'[data-design-sample]':sample,'[data-design-contrast]':status,'[data-design-reset]':reset};
 const form={querySelector:key=>nodes[key]};
 const document={querySelector:key=>key==='[data-design-form]'?form:null};
 const code=read('public/js/manager-content-easy.js').split('/* Scoped record filtering')[0];
 vm.runInNewContext(code,{document});
 assert.ok(status.textContent.includes(map.pass));
 assert.equal(primary.validity,'');
 primary.value='#ffffff';primary.events.input();
 assert.equal(primary.validity,map.invalid);
 assert.ok(status.textContent.includes(map.fail));
 reset.events.click();
 assert.equal(primary.value,'#244c40');
 assert.equal(accent.value,'#d8b68a');
 assert.equal(font.value,'inter');
 assert.equal(props['--preview-primary'],'#244c40');
 assert.equal(primary.validity,'');
 assert.match(view('appearance'),/data-design-contrast[^>]*role="status"/);
});
test('Branding preserves image revisions and all language-specific form fields',()=>{
 const branding=view('branding'),spotlight=view('homepage-spotlight-settings');
 assert.match(branding,/name="storeName" dir="auto"/);
 assert.match(branding,/data-branding-preview-name dir="auto"/);
 for(const code of locales){
  const dir=['ckb','kmr','ar'].includes(code)?'rtl':'ltr';
  const language={code,dir,eyebrow:'Example',title:'Example title',accent:'Example accent',description:'Example description'};
  for(const field of ['Eyebrow','Title','Accent','Description']){
   const sourceLine=branding.split('\n').find(line=>line.includes('name="hero'+field+'_<%= language.code %>"'));
   assert.ok(sourceLine,field);
   const html=ejs.render(sourceLine,{language});
   assert.match(html,new RegExp('name="hero'+field+'_'+code+'"[^>]*dir="'+dir+'"'));
   assert.match(html,/\brequired\b/);
  }
 }
 assert.match(spotlight,/data-spotlight-search dir="auto"/);
 assert.match(spotlight,/name="alt" dir="auto"/);
 assert.match(spotlight,/name="expectedRevision"/);
 assert.match(spotlight,/name="expectedTargetRevision"/);
 assert.match(spotlight,/realPhoto\(product.image_url\)/);
});
test('Settings jump links, direction and draft-save boundaries preserve the existing server contract',()=>{
 const settings=view('settings');
 for(const id of ['manager-market-setup','manager-language-settings','manager-business-identity','manager-market-delivery','checkout-payments','optional-storefront-features','customer-policies','manager-settings-summary'])assert.ok(settings.includes('id="'+id+'"'));
 for(const name of ['legalName','businessAddress','bankTransferAccountHolder','deliveryCountries','bankTransferInstructions'])assert.ok(settings.includes('name="'+name+'" dir="auto"'));
 for(const name of ['supportEmail','businessPhone','enterpriseNumber','vatNumber','bankTransferAccount','bankTransferBic','bankContactEmail'])assert.ok(settings.includes('name="'+name+'" dir="ltr"'));
 assert.match(settings,/aria-label="<%= settingsNavCopy\[0\] %>"/);
 assert.match(settings,/Saving a draft does not open checkout/);
 assert.match(settings,/data-save-failed=/);
 assert.match(settings,/UNVERIFIED SUBMISSION/);
 assert.match(settings,/name="confirmCurrencyPriceReview"/);
});
test('Invoice validation and submission remain separate with explicit approval and privacy',()=>{
 const invoice=view('e-invoicing'),server=read('src/server.js');
 assert.match(invoice,/const canValidate=Boolean\(configured&&adapterEnabled\)/);
 assert.match(invoice,/const canSend=canValidate&&typeof sendApproved/);
 assert.match(invoice,/name="action" value="validate" <%= canValidate\?'':'disabled' %>/);
 assert.match(invoice,/name="action" value="send" <%= canSend\?'':'disabled' %>/);
 assert.match(invoice,/name="confirmation" dir="ltr" spellcheck="false" maxlength="20" autocomplete="off"/);
 assert.match(invoice,/name="iban" dir="ltr" spellcheck="false" maxlength="34" required autocomplete="off">/);
 assert.match(invoice,/invoiceUiCopy\.validate/);
 assert.match(invoice,/invoiceUiCopy\.submit/);
 assert.match(invoice,/invoiceUiCopy\.locked/);
 assert.match(server,/app.post\('\/admin\/e-invoicing',requireManager,verifyCsrf/);
 assert.match(server,/app.post\('\/admin\/e-invoicing\/toggle',requireManager,verifyCsrf/);
 assert.match(server,/String\(req.body.confirmation\|\|''\)!=='SEND PEPPOL'/);
 assert.match(server,/process.env.PEPPOL_SEND_APPROVED!=='1'/);
 assert.match(server,/process.env.PEPPOL_PRODUCTION_SEND_APPROVED!=='1'/);
});
test('Manager scroll regions remain keyboard reachable before EJS labels and new CSS stays scoped',()=>{
 for(const [name,expression,hint] of [['orders','orderListCopy.table','order-table-scroll-hint'],['customers','customerTableCopy[0]','customer-table-scroll-hint']]){
  const source=view(name);
  assert.ok(source.includes('role="region" tabindex="0" aria-label="<%= '+expression+' %>" aria-describedby="'+hint+'"'));
  assert.ok(source.includes('id="'+hint+'"'));
 }
 const css=read('public/css/manager-content-easy.css').split('/* 11H:')[1];
 assert.ok(css);
 for(const name of ['.appearance-form','[data-branding-form]','.spotlight-manager','.settings-form-v271','.e-invoicing-page','min-block-size:44px',':focus-visible','prefers-reduced-motion:reduce','overflow-wrap:anywhere'])assert.ok(css.includes(name),name);
 assert.doesNotMatch(read('views/partials/admin-nav.ejs'),/\/admin\/license/);
});
