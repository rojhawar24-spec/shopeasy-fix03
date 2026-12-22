(() => {
  'use strict';
  const create=(tag,cls,label)=>{
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(label) node.textContent=label;
    return node;
  };
  const button=(cls,label)=>{
    const node=create('button',cls,label);
    node.type='button';
    return node;
  };
  const lang=document.documentElement.lang.split('-')[0];
  const digitText=value=>value.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15));

  // One real field keeps autofill, form validation, assistive technology and paste intact.
  for(const field of document.querySelectorAll('input[name="code"][autocomplete="one-time-code"]')){
    const wasFocused=document.activeElement===field;
    const frame=create('span','code-entry');
    const slots=create('span','digit-strip');
    slots.setAttribute('aria-hidden','true');
    slots.setAttribute('data-no-translate','');
    frame.dir='ltr';
    const cells=Array.from({length:6},()=>create('span','digit-cell'));
    slots.append(...cells);
    field.before(frame);
    frame.append(field,slots);
    const paint=()=>{
      const value=digitText(field.value);
      if(field.value!==value){
        const position=field.selectionStart;
        field.value=value;
        field.setSelectionRange(position,position);
      }
      // Alphanumeric backup codes still use the standard full-length text field.
      const segmented=/^[0-9]{0,6}$/.test(value);
      frame.classList.toggle('is-segmented',segmented);
      const active=document.activeElement===field;
      cells.forEach((cell,index)=>{
        const character=segmented?value[index]||'':'';
        if(cell.textContent!==character)cell.textContent=character;
        cell.classList.toggle('has-value',Boolean(character));
        cell.classList.toggle('is-cursor',active&&index===Math.min(5,field.selectionStart));
        cell.classList.toggle('is-marked',active&&index>=field.selectionStart&&index<field.selectionEnd);
      });
    };
    field.addEventListener('paste',event=>{
      const pasted=digitText(event.clipboardData?.getData('text')||'').replace(/[\s–-]/g,'');
      if(!/^\d{6}$/.test(pasted))return;
      event.preventDefault();
      field.value=pasted;
      field.dispatchEvent(new Event('input',{bubbles:true}));
    });
    field.addEventListener('click',event=>{
      if(!event.detail||!frame.classList.contains('is-segmented')||field.selectionStart!==field.selectionEnd)return;
      const index=cells.findIndex(cell=>event.clientX<cell.getBoundingClientRect().right);
      const pos=index<0?field.value.length:Math.min(field.value.length,index);
      field.setSelectionRange(pos,pos<field.value.length?pos+1:pos);
      paint();
    });
    for(const event of ['input','change','keyup','select','focus','blur'])field.addEventListener(event,paint);
    field.form?.addEventListener('reset',()=>requestAnimationFrame(paint));
    window.addEventListener('pageshow',paint);
    if(wasFocused)field.focus({preventScroll:true});
    paint();
  }

  const tips={
    nl:['Wachtwoordtips','tekens','Meer lengte','Cijfer','Symbool','Kort of voorspelbaar','Kan sterker','Redelijk','Sterk','Tips zijn vrijblijvend. Kies een unieke wachtzin.'],
    en:['Password tips','characters','Extra length','Number','Symbol','Short or predictable','Could be stronger','Fair','Strong','Tips are optional. Choose a unique passphrase.'],
    fr:['Conseils','caractères','Plus long','Chiffre','Symbole','Court ou prévisible','À renforcer','Correct','Fort','Conseils facultatifs. Choisissez une phrase unique.'],
    ar:['نصائح لكلمة المرور','أحرف','طول إضافي','رقم','رمز','قصيرة أو متوقعة','بحاجة لتعزيز','متوسطة','قوية','نصائح اختيارية. اختر عبارة مرور فريدة.'],
    ckb:['ئامۆژگاریی وشەی نهێنی','پیت','درێژتر','ژمارە','هێما','کورت یان پێشبینیکراو','زیاتر بەهێزی بکە','مامناوەند','بەهێز','ئامۆژگارییەکان ئارەزوومەندانەن. دەستەواژەیەکی تایبەت هەڵبژێرە.'],
    kmr:['شیرەت بۆ پەیڤا نهێنی','پیت','درێژتر','ژمارە','هێما','کورت یان ساناهی','بهێزتر بکە','ناڤنجی','بهێز','ئەڤ شیرەت ل دویڤ دلێ تە نە. دەستەواژەیەکا تایبەت هەلبژێرە.']
  };
  for(const field of document.querySelectorAll('input[autocomplete="new-password"]:is([name="newPassword"],[name="password"])')){
    const t=tips[lang]||tips.en;
    const minimum=field.minLength>0?field.minLength:8;
    const longer=Math.max(minimum+4,15);
    const rules=JSON.parse(field.form?.dataset.passwordRules||'null');
    const common=new Set(rules?.common||JSON.parse(document.currentScript?.dataset.common||'[]'));
    const box=create('div','password-insights');
    box.setAttribute('data-no-translate','');
    const row=create('div','strength-caption');
    const summary=create('strong');
    summary.setAttribute('role','status');
    row.append(create('span','',t[0]),summary);
    const meter=create('div','strength-level');
    meter.setAttribute('aria-hidden','true');
    const checks=create('ul','strength-tips');
    for(const label of [minimum+'+ '+t[1],t[2]+' ('+longer+'+)',t[3],t[4]]){
      meter.append(create('span'));
      checks.append(create('li','',label));
    }
    box.append(row,meter,checks,create('small','',t[9]));
    (field.closest('label')||field).after(box);
    const update=()=>{
      const value=field.value.trim();
      const n=[...value].length;
      const compact=value.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
      const number=/\p{N}/u.test(value), symbol=/[^\s\p{L}\p{N}\p{M}]/u.test(value);
      const matches=[n>=minimum,n>=longer,number,symbol];
      matches.forEach((met,i)=>checks.children[i].classList.toggle('met',met));
      const weak=n<minimum||value.length>200||common.has(compact)||/^(.{1,4})\1+$/u.test(compact)||new Set(compact).size<5;
      const score=!n?0:weak?1:n>=longer&&(n>=20||number||symbol||/\s/u.test(value))?4:n>=12?3:2;
      if(box.dataset.level===String(score))return;
      box.dataset.level=String(score);
      summary.textContent=score?t[score+4]:'';
      [...meter.children].forEach((part,index)=>part.classList.toggle('on',index<score));
    };
    for(const event of ['change','input'])field.addEventListener(event,update);
    field.form?.addEventListener('reset',()=>requestAnimationFrame(update));
    window.addEventListener('pageshow',update);
    update();
  }

  for(const desk of document.querySelectorAll('[data-print-effect]')){
    const slip=desk.querySelector('.shop-slip');
    const actions=desk.querySelector('.slip-actions');
    if(!slip||!actions)continue;
    actions.hidden=false;
    if(document.body.dataset.motion!=='on'||!window.matchMedia)continue;
    const motion=window.matchMedia('(prefers-reduced-motion: no-preference)');
    const replay=button('paper-replay',desk.dataset.printEffect);
    actions.prepend(replay);
    let observer;
    const settle=()=>{
      observer?.disconnect();
      desk.dataset.paper='ready';
    };
    const feed=()=>{
      settle();
      if(!motion.matches||document.body.dataset.motion!=='on')return;
      // Restart even after the first CSS animation was removed by the browser.
      void slip.offsetWidth;
      desk.dataset.paper='feeding';
    };
    slip.addEventListener('animationend',event=>{
      if(event.animationName==='print-slip'&&event.target===slip)settle();
    });
    motion.addEventListener?.('change',settle);
    replay.addEventListener('click',()=>{
      if(desk.getBoundingClientRect().top<80)desk.scrollIntoView({block:'start',behavior:'instant'});
      feed();
    });
    if(!motion.matches||!('IntersectionObserver' in window)){settle();continue;}
    // Observe the fixed housing, never the translated paper. Long orders can
    // be taller than a phone screen, so a percentage of the slip is unreliable.
    const inset=Math.min(210,Math.round(window.innerHeight*.26));
    observer=new IntersectionObserver(entries=>{
      if(desk.dataset.paper==='waiting'&&entries.some(entry=>entry.isIntersecting))feed();
    },{rootMargin:'0px 0px -'+inset+'px 0px'});
    desk.dataset.paper='waiting';
    observer.observe(desk);
  }
})();
