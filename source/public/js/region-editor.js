/* Progressive enhancement. The textareas remain the only submitted fields. */
(() => {
  'use strict';
  const form=document.querySelector('[data-settings-form]');
  if(!form) return;
  const lang=document.documentElement.lang.split('-')[0];
  const words={
    nl:['Bezorgkosten per regio','Belasting per regio','Land','Stad','Begin postcode','Bezorgkosten','Tarief (%)','Ook op bezorgkosten','Regio toevoegen','Verwijderen','Laat stad en postcode leeg voor het hele land.','Optioneel','Kies een bezorgland','Geen afwijkende tarieven.','Regio','Alleen letters en cijfers','Voeg eerst een bezorgland toe.'],
    ckb:['کرێی گەیاندن بە پێی ناوچە','باج بە پێی ناوچە','وڵات','شار','سەرەتای کۆدی پۆستە','کرێی گەیاندن','باج (%)','باج لەسەر گەیاندنیش','زیادکردنی ناوچە','لابردن','بۆ هەموو وڵاتەکە، شار و کۆدی پۆستە بە بەتاڵی بهێڵەوە.','ئارەزوومەندانە','وڵات هەڵبژێرە','نرخی تایبەت نییە.','ناوچە','تەنها پیت و ژمارە','سەرەتا وڵاتێکی گەیاندن زیاد بکە.'],
    ar:['التوصيل حسب المنطقة','الضريبة حسب المنطقة','البلد','المدينة','بداية الرمز البريدي','رسوم التوصيل','النسبة (%)','شمول التوصيل بالضريبة','إضافة منطقة','إزالة','اترك المدينة والرمز فارغين لتطبيق القاعدة على البلد كله.','اختياري','اختر البلد','لا أسعار خاصة.','منطقة','حروف وأرقام فقط','أضف بلد التوصيل أولا.'],
    fr:['Livraison par zone','Taxe par zone','Pays','Ville','Début du code postal','Livraison','Taux (%)','Taxer la livraison','Ajouter une zone','Retirer','Pour le pays entier, laissez la ville et le code vides.','Facultatif','Choisir un pays','Aucun tarif particulier.','Zone','Lettres et chiffres uniquement','Ajoutez un pays de livraison.'],
    kmr:['کرێیا گەهاندنێ','باج ب گۆرەی ناوچەیێ','وەلات','باژێر','دەستپێکا کۆدا پۆستێ','کرێیا گەهاندنێ','باج (%)','باج ل سەر گەهاندنێ ژی','ناوچەیەکێ زێدە بکە','ژێببە','بۆ هەمی وەلاتی، باژێر و کۆد ڤالا بهێلە.','نە ناچاری','وەلاتی هەلبژێرە','بهایێ تایبەت نینە.','ناوچە','تەنێ پیت و ژمارە','پێشی وەلاتێ گەهاندنێ زێدە بکە.']
  }[lang] || ['Delivery fees by region','Tax by region','Country','City','Postal prefix','Delivery fee','Rate (%)','Tax delivery too','Add region','Remove','Leave city and postal prefix blank for the whole country.','Optional','Choose a country','No regional overrides.','Region','Letters and numbers only','Add a delivery country first.'];
  function element(tag,parent,text,cls){
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(text) node.textContent=text;
    parent.append(node);
    return node;
  }
  const countries=form.elements.deliveryCountries;
  if(!countries) return;
  const options=()=>[...new Set(countries.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  for(const key of ['shippingZoneRules','taxRules']){
    const source=form.elements[key], tax=key==='taxRules';
    const original=source?.closest('label');
    if(!original) continue;
    const lines=source.value.split('\n').map(l=>l.trim()).filter(Boolean);
    const notes=lines.filter(l=>l.startsWith('#'));
    const parsed=lines.filter(l=>!l.startsWith('#')).map(l=>l.split('|').map(v=>v.trim()));
    // Preserve malformed legacy data for direct correction without losing any fields.
    if(parsed.some(row=>row.length!==(tax?5:4)||!row[0]||tax&&!/^(yes|no|true|false|1|0)$/i.test(row[4]))) continue;
    const box=document.createElement('section');
    box.className='zone-editor';
    box.dataset.editor=key;
    box.setAttribute('data-no-translate','');
    const title=element('h3',box,words[tax?1:0]);
    title.id=key+'-title';
    box.setAttribute('aria-labelledby',title.id);
    element('p',box,words[10],'field-note');
    const list=element('div',box,null,'zone-list');
    const empty=element('p',box,null,'field-note');
    empty.setAttribute('role','status');
    const add=element('button',box,'+ '+words[8],'btn btn-light zone-add');
    add.type='button';
    const rows=[];
    function refresh(){
      rows.forEach((r,i)=>r.legend.textContent=words[14]+' '+(i+1));
      add.disabled=!options().length||rows.length>=250;
      empty.hidden=rows.length>0&&options().length>0;
      empty.textContent=options().length?words[13]:words[16];
    }
    const duplicate={nl:'Deze regio bestaat al. Pas de bestaande regel aan.',ckb:'ئەم ناوچەیە پێشتر زیاد کراوە. ڕیزەکەی بگۆڕە.',ar:'هذه المنطقة موجودة بالفعل.',fr:'Cette zone existe déjà.',kmr:'ئەڤ ناوچەیە بەری نوک هاتیە زێدەکرن.'}[lang]||'This region already exists. Edit the existing row.';
    function validate(){
      const seen=new Set();
      for(const row of rows){
        const id=[row.country.value,row.city.value,row.post.value].map(value=>value.trim().toLowerCase()).join('|');
        row.city.setCustomValidity(seen.has(id)?duplicate:'');
        seen.add(id);
      }
    }
    function sync(){
      validate();
      source.value=notes.concat(rows.map(r=>[
        r.country.value,r.city.value.trim()||'*',r.post.value.trim()||'*',r.amount.value.trim(),
        ...(tax?[r.shipping.checked?'yes':'no']:[])
      ].join(' | '))).join('\n');
      source.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function fillCountry(select,selected){
      const allowed=options();
      select.replaceChildren(new Option(words[12],''));
      for(const value of allowed) select.add(new Option(value,value));
      const match=allowed.find(x=>x.toLowerCase()===selected.toLowerCase());
      if(selected&&!match) select.add(new Option(selected,selected));
      select.value=match||selected;
      select.setCustomValidity(selected&&!match?words[12]:'');
    }
    function create(values=[]){
      const field=element('fieldset',list,null,'zone-rule');
      const legend=element('legend',field);
      function control(text,tag='input'){
        const label=element('label',field,text);
        return element(tag,label);
      }
      const country=control(words[2],'select');
      country.required=true;
      fillCountry(country,values[0]??(options().length===1?options()[0]:''));
      const city=control(words[3]),post=control(words[4]),amount=control(words[tax?6:5]);
      for(const [input,index,max] of [[city,1,100],[post,2,20],[amount,3,32]]){
        input.dir='auto';input.maxLength=max;input.autocomplete='off';
        input.value=values[index]==='*'?'':values[index]||'';
        input.pattern='[^|*]+';
        input.placeholder=index===3?'0':words[11];
      }
      post.pattern='[A-Za-z0-9٠-٩۰-۹]+';
      post.title=words[15];
      amount.required=true;
      amount.inputMode='decimal';
      amount.dir='ltr';
      let shipping;
      if(tax){
        shipping=control(words[7]);
        shipping.type='checkbox';
        shipping.checked=/^(yes|true|1)$/i.test(values[4]||'');
        shipping.parentElement.className='zone-toggle';
      }
      const remove=element('button',field,words[9],'zone-remove');
      remove.type='button';
      const row={field,legend,country,city,post,amount,shipping};
      rows.push(row);
      remove.addEventListener('click',()=>{
        const i=rows.indexOf(row);
        rows.splice(i,1);field.remove();refresh();sync();
        (rows[i]?.country||rows[i-1]?.country||add).focus();
      });
      return country;
    }
    parsed.forEach(create);
    refresh();
    box.addEventListener('input',event=>{
      if(event.target.tagName==='SELECT') event.target.setCustomValidity(options().includes(event.target.value)?'':words[12]);
      sync();
    });
    countries.addEventListener('input',()=>{
      for(const row of rows) fillCountry(row.country,row.country.value);
      refresh();sync();
    });
    add.addEventListener('click',()=>{const country=create();refresh();sync();country.focus();});
    box.addEventListener('invalid',()=>{for(let node=box.parentElement;node;node=node.parentElement) if(node.tagName==='DETAILS') node.open=true;},true);
    if(original.id){
      box.id=original.id;
      original.removeAttribute('id');
    }
    original.before(box);
    original.hidden=true;
    source.hidden=true;
  }
})();
