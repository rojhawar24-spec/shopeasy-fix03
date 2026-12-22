/* ShopEasy 2027: progressive enhancement only. No network libraries, trackers or
   writes to order, payment, auth or customer-data endpoints. */
(() => {
  'use strict';
  const safeSession = {
    read(key) { try {return JSON.parse(sessionStorage.getItem(key)||'null');} catch {return null;} },
    write(key,value) {try {sessionStorage.setItem(key,JSON.stringify(value));}catch{/* browser storage blocked */}}
  };
  const safeLocal = {
    read(key) {try {return localStorage.getItem(key);}catch {return null;}},
    write(key,value) {try {localStorage.setItem(key,value);}catch{/* private mode */}}
  };
  const safeProductHref = value => typeof value==='string' && /^\/product\/[a-zA-Z0-9_%\-\.]+(?:\?[^#<>]*)?$/.test(value) ? value : '';
  const safeImageHref = value => typeof value==='string' && (/^\/(?:assets|uploads)\/[a-z0-9_\-./]+$/i.test(value) || /^https:\/\/[a-z0-9.-]+(?:\:[0-9]{1,5})?\/[^<>]*$/i.test(value)) ? value : '/assets/product-placeholder.svg';
  const text = (tag,value,className) => {const el=document.createElement(tag);el.textContent=String(value??'');if(className)el.className=className;return el;};
  const sellerText = (tag,value,className) => {
    const element=text(tag,value,className);
    element.setAttribute('data-no-translate','');
    element.setAttribute('translate','no');
    return element;
  };
  const q = selector => document.querySelector(selector);
  const setSellerText = (selector,value) => {
    const element=q(selector);
    if (!element) return;
    // Protect the destination before MutationObserver sees the inserted seller text.
    element.setAttribute('data-no-translate','');
    element.setAttribute('translate','no');
    element.textContent=String(value??'');
  };

  // HOME ARRIVALS START
  // Pausing switches to a single, horizontally scrollable set of real products.
  // The duplicate set exists only for the seamless rightward animation.
  const arrivalSection = q('#new-arrivals');
  const arrivalRibbon = arrivalSection?.querySelector('.arrival-ribbon');
  const arrivalTrack = arrivalRibbon?.querySelector('.arrival-ribbon-track');
  const arrivalPause = arrivalSection?.querySelector('[data-arrival-pause]');
  const arrivalCopy = arrivalTrack?.querySelector('[data-arrival-copy]');
  if (arrivalRibbon && arrivalTrack && arrivalPause && arrivalCopy) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const label = arrivalPause.closest('label');
    let manual = null;
    const syncArrivalMotion = () => {
      const next = arrivalPause.checked || reducedMotion.matches;
      if (label) label.title = arrivalPause.checked
        ? arrivalPause.dataset.resumeLabel : arrivalPause.dataset.pauseLabel;
      if (manual === next) return;
      if (next) {
        const offset = manual===null ? 0 : Math.max(0, arrivalRibbon.getBoundingClientRect().left
          - arrivalTrack.getBoundingClientRect().left);
        arrivalTrack.style.animation = 'none';
        arrivalTrack.style.transform = 'none';
        arrivalTrack.style.willChange = 'auto';
        arrivalRibbon.style.overflowX = 'auto';
        arrivalCopy.style.display = 'none';
        if(manual!==null)arrivalRibbon.scrollLeft = Math.min(offset,
          Math.max(0, arrivalRibbon.scrollWidth - arrivalRibbon.clientWidth));
      } else {
        if(manual!==null&&arrivalRibbon.scrollLeft!==0)arrivalRibbon.scrollLeft = 0;
        for (const property of ['animation', 'transform', 'will-change']) {
          arrivalTrack.style.removeProperty(property);
        }
        arrivalRibbon.style.removeProperty('overflow-x');
        arrivalCopy.style.removeProperty('display');
      }
      manual = next;
    };
    arrivalPause.addEventListener('change', syncArrivalMotion);
    if (reducedMotion.addEventListener) reducedMotion.addEventListener('change', syncArrivalMotion);
    else reducedMotion.addListener?.(syncArrivalMotion);
    // Duplicate links remain pointer-clickable, but must not receive focus and
    // collapse the moving row before the visitor can follow the product link.
    arrivalCopy.addEventListener('mousedown', event => {
      if (event.target.closest('a')) event.preventDefault();
    });
    arrivalRibbon.addEventListener('focusout', event => {
      if (!manual && !arrivalRibbon.contains(event.relatedTarget)) arrivalRibbon.scrollLeft = 0;
    });
    syncArrivalMotion();
    // Avoid starting the below-the-fold compositor animation during initial paint.
    const startArrivalMotion=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>arrivalSection.classList.add('arrival-motion-ready')));
    if(document.readyState==='complete')startArrivalMotion();
    else window.addEventListener('load',startArrivalMotion,{once:true});
  }
  // HOME ARRIVALS END



  // User-initiated theme preference; not analytics and never sent to the server.
  const themeButtons=[...document.querySelectorAll('[data-theme-toggle]')];
  if(themeButtons.length){
    const setTheme = mode => {
      const dark=mode==='dark';
      if(dark)document.documentElement.dataset.theme='dark';else delete document.documentElement.dataset.theme;
      for(const button of themeButtons){
        const language=String(document.documentElement.lang||'en').split('-')[0];
        const labels={kmr:['دۆخێ رووناک بکاربینە','دۆخێ تاری بکاربینە'],en:['Use light mode','Use dark mode'],ckb:['دۆخی ڕوون بەکاربهێنە','دۆخی تاریک بەکاربهێنە'],ar:['استخدام الوضع الفاتح','استخدام الوضع الداكن'],nl:['Lichte modus gebruiken','Donkere modus gebruiken'],fr:['Activer le mode clair','Activer le mode sombre']};
        const label=(labels[language]||labels.en)[dark?0:1];
        button.setAttribute('data-no-translate','');
        const icon=button.querySelector('[data-theme-icon]');
        if(icon) {
          if(!icon.querySelector('svg')) icon.textContent=dark?'☀':'☾';
        }
        else button.textContent=dark?'☀':'☾';
        button.setAttribute('aria-pressed',String(dark));
        const labelNode=button.querySelector('[data-theme-label]');
        if(labelNode) labelNode.textContent=label;
        button.setAttribute('aria-label',label);
        button.title=label;
      }
      document.documentElement.style.colorScheme=dark?'dark':'light';
      const chromeTheme=q('meta[name="theme-color"]');if(chromeTheme)chromeTheme.content=dark?'#101713':'#F7F6F2';
    };
    setTheme(safeLocal.read('shopeasy-theme-2027')==='dark'?'dark':'light');
    for(const button of themeButtons){
      button.addEventListener('click',()=>{
        const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
        safeLocal.write('shopeasy-theme-2027',next);
        setTheme(next);
      });
    }
  }

  // The language selector is submitted once by app.js; a second listener here
  // caused duplicate POST requests on one change.

  // Explicit localized strings also cover the runtime messages missing from
  // the dictionary-based translator. Merchant text is still protected.
  const retailLocale=String(document.documentElement.lang||'en').split('-')[0];
  const retailCopy={
    en:{compare:'Compare +',remove:'Remove −',action:'Remove',available:'Availability confirmed on product page',soldOut:'Currently out of stock',limit:'Choose up to three products. Remove one first.',loading:'Loading current prices…',failed:'Current prices are unavailable. Close and reopen the comparison to retry.',unavailable:'Product unavailable'},
    nl:{compare:'Vergelijken +',remove:'Verwijderen −',action:'Verwijderen',available:'Bekijk de actuele voorraad op de productpagina',soldOut:'Momenteel uitverkocht',limit:'Kies maximaal drie producten. Verwijder er eerst één.',loading:'Actuele prijzen laden…',failed:'Actuele prijzen zijn niet beschikbaar. Sluit de vergelijking en open deze opnieuw.',unavailable:'Product niet beschikbaar'},
    fr:{compare:'Comparer +',remove:'Retirer −',action:'Retirer',available:'Vérifiez le stock actuel sur la fiche produit',soldOut:'Actuellement en rupture de stock',limit:'Choisissez trois produits au maximum. Retirez-en un d’abord.',loading:'Chargement des prix actuels…',failed:'Les prix actuels sont indisponibles. Fermez puis rouvrez la comparaison.',unavailable:'Produit indisponible'},
    ar:{compare:'مقارنة +',remove:'إزالة −',action:'إزالة',available:'تحقق من المخزون الحالي في صفحة المنتج',soldOut:'نفد المخزون حاليًا',limit:'اختر ثلاثة منتجات كحد أقصى. أزل منتجًا أولًا.',loading:'جارٍ تحميل الأسعار الحالية…',failed:'الأسعار الحالية غير متاحة. أغلق المقارنة وافتحها مجددًا.',unavailable:'المنتج غير متاح'},
    ckb:{compare:'بەراوردکردن +',remove:'سڕینەوە −',action:'سڕینەوە',available:'بەردەستبوونی ئێستا لە پەڕەی بەرهەم بپشکنە',soldOut:'ئێستا لە کۆگا نەماوە',limit:'زۆرترین سێ بەرهەم هەڵبژێرە. سەرەتا یەکێک بسڕەوە.',loading:'بارکردنی نرخەکانی ئێستا…',failed:'نرخەکانی ئێستا بەردەست نین. بەراوردەکە دابخە و دووبارە بیکەرەوە.',unavailable:'بەرهەم بەردەست نییە'},
    kmr:{compare:'بەراوردکرن +',remove:'ژێبرن −',action:'ژێبرن',available:'ستۆکا نوکە ل پەڕا بەرهەمی بپشکنە',soldOut:'نوکە ل کۆگایێ نەماوە',limit:'تەنێ سێ بەرهەمان هەلبژێرە. پێشی ئێکی ژێ ببە.',loading:'بهایێن نوکە دهێنە بارکرن…',failed:'بهایێن نوکە بەردەست نینن. بەراوردکرنێ بگرە و دووبارە ڤەکە.',unavailable:'بەرهەم بەردەست نینە'}
  };
  const labels=retailCopy[retailLocale]||retailCopy.en;
  const quickView=q('[data-quick-dialog]');
  if(quickView && typeof quickView.showModal==='function'){
    let opener=null;
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-quick-view]');
      if(!button)return;
      const url=safeProductHref(button.dataset.quickUrl);
      if(!url)return;
      opener=button;
      const img=q('[data-quick-photo]');
      img.setAttribute('data-no-translate','');
      img.src=safeImageHref(button.dataset.quickImage);img.alt=button.dataset.quickName||'';
      setSellerText('[data-quick-title]',button.dataset.quickName);
      setSellerText('[data-quick-category]',button.dataset.quickCategory);
      setSellerText('[data-quick-price]',button.dataset.quickPrice);
      q('[data-quick-stock]').textContent=Number(button.dataset.quickStock)>0 ? labels.available:labels.soldOut;
      q('[data-quick-link]').href=url;
      quickView.showModal();q('[data-quick-close]').focus();
    });
    q('[data-quick-close]').addEventListener('click',()=>quickView.close());
    quickView.addEventListener('click',event=>{if(event.target===quickView)quickView.close();});
    quickView.addEventListener('close',()=>opener?.focus());
  }
  // Explicit compare action is the only writer to the session selection.
  const compareTray=q('[data-compare-tray]');
  if(compareTray){
    const storageKey='shopeasy-compare-2027';
    const compareSlug=url=>{
      const href=safeProductHref(url);if(!href)return '';
      try{const slug=decodeURIComponent(href.slice('/product/'.length).split('?')[0]);return /^[\p{L}\p{N}][\p{L}\p{N}\p{M}._-]{0,99}$/u.test(slug)?slug:'';}catch{return '';}
    };
    const stored=safeSession.read(storageKey);
    let items=[];
    if(Array.isArray(stored))for(const item of stored){
      const slug=compareSlug(item?.url);
      if(!slug||items.some(p=>p.slug===slug))continue;
      items.push({slug,url:'/product/'+encodeURIComponent(slug),name:String(item.name||'').slice(0,150)});
      if(items.length===3)break;
    }
    const compareButton=q('[data-compare-open]'),compareList=q('[data-compare-list]');
    const view=q('[data-compare-dialog]'),note=q('[data-compare-note]');
    const status=q('[data-compare-status]'),container=q('[data-compare-columns]');
    let controller=null,version=0;
    function save(){safeSession.write(storageKey,items);}
    function render(){
      compareTray.hidden=items.length===0;compareList.replaceChildren();
      if(note)note.textContent='';
      q('[data-compare-count]').textContent=String(items.length);
      document.querySelectorAll('[data-compare-add]').forEach(button=>{
        const active=items.some(item=>item.slug===compareSlug(button.dataset.compareUrl));
        button.setAttribute('aria-pressed',String(active));
        const label=button.querySelector('[data-compare-label]');
        if(label)label.textContent=active?labels.remove:labels.compare;
      });
      for(const item of items){
        const button=document.createElement('button');button.type='button';
        const symbol=text('span','× ');symbol.setAttribute('aria-hidden','true');
        button.append(symbol,text('span',labels.action+' ','sr-only'),sellerText('span',item.name));
        button.addEventListener('click',()=>{items=items.filter(p=>p.slug!==item.slug);save();render();});
        compareList.append(button);
      }
    }
    document.addEventListener('click',event=>{
      const button=event.target.closest('[data-compare-add]');if(!button)return;
      const slug=compareSlug(button.dataset.compareUrl);if(!slug)return;
      if(items.some(item=>item.slug===slug))items=items.filter(item=>item.slug!==slug);
      else {
        if(items.length>=3){if(note)note.textContent=labels.limit;return;}
        items.push({slug,url:'/product/'+encodeURIComponent(slug),name:String(button.dataset.compareName||'').slice(0,150)});
      }
      save();render();
    });
    function setStatus(message){if(status){status.textContent=message;status.hidden=!message;}}
    function renderProducts(selected,results){
      container.replaceChildren();
      const bySlug=new Map(results.map(item=>[item.slug,item]));
      for(const item of selected){
        const current=bySlug.get(item.slug);
        const cell=document.createElement('div');cell.className='compare-product';
        if(!current){cell.append(sellerText('strong',item.name),text('span',labels.unavailable));container.append(cell);continue;}
        const img=document.createElement('img');img.src=safeImageHref(current.image);img.width=100;img.height=120;img.loading='lazy';img.alt='';
        const link=sellerText('a',current.name);link.href=item.url;
        cell.append(img,link,sellerText('strong',current.price));container.append(cell);
      }
    }
    if(compareButton&&view&&container&&status&&typeof view.showModal==='function'){
      compareButton.addEventListener('click',async()=>{
        if(!items.length||view.open)return;
        const selected=items.slice(),currentVersion=++version;
        controller?.abort();const requestController=new AbortController();controller=requestController;
        container.replaceChildren();setStatus(labels.loading);
        view.showModal();q('[data-compare-close]').focus();
        const params=new URLSearchParams();selected.forEach(item=>params.append('slug',item.slug));
        const timeout=setTimeout(()=>requestController.abort(),10000);
        try{
          const response=await fetch('/api/compare?'+params.toString(),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:requestController.signal});
          if(!response.ok)throw Error('compare');
          const data=await response.json();
          if(currentVersion!==version||!view.open)return;
          if(requestController.signal.aborted||!Array.isArray(data.results))throw Error('compare');
          renderProducts(selected,data.results);setStatus('');
        }catch(error){if(currentVersion===version&&view.open){container.replaceChildren();setStatus(labels.failed);}}
        finally{clearTimeout(timeout);if(controller===requestController)controller=null;}
      });
      q('[data-compare-close]').addEventListener('click',()=>view.close());
      view.addEventListener('click',event=>{if(event.target===view)view.close();});
      view.addEventListener('close',()=>{++version;controller?.abort();controller=null;compareButton.focus();});
    }
    // Legacy price snapshots are ignored. Persist only after explicit user action.
    render();
  }

  // Retire only the former browsing-history key; never modify cart or comparison data.
  try { sessionStorage.removeItem('shopeasy-recent-2027'); } catch { /* browser storage blocked */ }

  // Accessible drawer: the original /cart link still works if script/fetch fails.
  const drawer=q('[data-cart-drawer]');
  if(drawer && typeof drawer.showModal==='function'){
    let opener=null;
    let requestVersion=0;
    let controller=null;
    const close=q('[data-cart-drawer-close]');
    const list=q('[data-cart-drawer-items]'),status=q('[data-cart-drawer-message]'),total=q('[data-cart-drawer-total]');
    const checkout=q('[data-cart-drawer-checkout]');
    const fmt=(value,currency)=>{
      const code=String(currency||'EUR').trim().toUpperCase();
      const pinnedDigits={IQD:3,BHD:3,JOD:3,KWD:3,OMR:3,TND:3,CLP:0,ISK:0,JPY:0,KRW:0,VND:0};
      let digits=pinnedDigits[code]??2;
      try{
        if(!Object.hasOwn(pinnedDigits,code)) digits=new Intl.NumberFormat('en',{style:'currency',currency:code}).resolvedOptions().maximumFractionDigits;
        return new Intl.NumberFormat(document.documentElement.lang||'en',{style:'currency',currency:code,minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value/10**digits);
      }catch{return `${(value/10**digits).toFixed(digits)} ${code}`;}
    };
    const invalidateRequest=()=>{requestVersion++;controller?.abort();list.removeAttribute('aria-busy');};
    const restoreOpenerFocus=()=>{
      // A mobile navigation link becomes hidden when its drawer opens.
      // Resolve the visible fallback at close time (including resize).
      const link=opener;opener=null;
      const target=link?.getClientRects().length ? link
        : link?.closest('[data-nav]') ? q('[data-menu-toggle]') : null;
      if(target?.isConnected && target.getClientRects().length)target.focus();
    };
    const closeDrawer=()=>{
      if(!drawer.open)return;
      invalidateRequest();
      drawer.close();
      // Native close events are queued. Restore focus before returning so
      // keyboard users never briefly lose their place to a hidden nav link.
      restoreOpenerFocus();
    };
    document.addEventListener('click',async event=>{
      const link=event.target.closest('[data-cart-drawer-trigger]');
      if(!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0)return;
      event.preventDefault();opener=link;
      invalidateRequest();
      const version=requestVersion;
      controller=new AbortController();
      if(!drawer.open)drawer.showModal();
      close.focus();list.replaceChildren();list.setAttribute('aria-busy','true');total.textContent='';status.hidden=false;status.textContent=drawer.dataset.loadingLabel||'Loading cart…';
      checkout.hidden=true;checkout.href='/cart';
      try{
        const response=await fetch('/api/cart/preview',{credentials:'same-origin',headers:{Accept:'application/json'},cache:'no-store',signal:controller.signal});
        if(!response.ok)throw new Error('Request failed');
        const data=await response.json();
        if(version!==requestVersion || !drawer.open)return;
        if(!Array.isArray(data.items))throw new Error('Invalid cart response');
        status.textContent=data.items.length?'':(drawer.dataset.emptyLabel||'Your bag is currently empty.');
        const lines=[];
        for(const item of data.items){
          const line=document.createElement('li');line.append(sellerText('strong',item.name),text('span',` × ${item.quantity}`),sellerText('strong',fmt(item.total,data.currency)));
          lines.push(line);
        }
        list.replaceChildren(...lines);
        total.textContent=data.items.length?`${drawer.dataset.totalLabel||'Total before address-specific adjustments:'} ${fmt(data.total,data.currency)}`:'';
        checkout.hidden=!!data.hasStockIssues || data.items.length===0;
        checkout.href=data.checkoutHref==='/checkout'?'/checkout':'/cart';
      }catch(error){if(version===requestVersion && drawer.open && error?.name!=='AbortError')status.textContent=drawer.dataset.errorLabel||'Cart preview is unavailable. Open your bag to continue.';}
      finally{if(version===requestVersion)list.removeAttribute('aria-busy');}
    });
    close.addEventListener('click',closeDrawer);
    drawer.addEventListener('click',event=>{if(event.target===drawer)closeDrawer();});
    drawer.addEventListener('cancel',event=>{
      event.preventDefault();
      closeDrawer();
    });
    drawer.addEventListener('close',()=>{
      // Handle a native/external close too, but never let a queued event from
      // our own close steal focus from a newly opened drawer or another control.
      if(drawer.open||!opener)return;
      invalidateRequest();
      restoreOpenerFocus();
    });
  }
  // The sticky shortcut uses the original purchase form (with original CSRF and variants).
  const mobilePurchase=q('[data-purchase-focus]');
  if(mobilePurchase){
    const buy=q('form[data-product-variant-form]');
    if(!buy)mobilePurchase.closest('.product-mobile-purchase')?.remove();
    else {
      const shortcut=mobilePurchase.closest('.product-mobile-purchase');
      const submit=buy.querySelector('[data-variant-submit]');
      if(shortcut && submit && 'IntersectionObserver' in window){
        // Keep the shortcut out of the way while the real button is visible.
        new IntersectionObserver(([entry])=>{
          shortcut.hidden=entry.isIntersecting;
        },{rootMargin:'-80px 0px -80px 0px'}).observe(submit);
      }
      mobilePurchase.addEventListener('click',()=>{
        const motion=document.body.dataset.motion==='on'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const missing=Array.from(buy.querySelectorAll('select')).find(field=>!field.disabled&&!field.value);
        const chip=missing?.closest('.product-attribute-select')?.querySelector('.product-option-chips:not([hidden]) button:not(:disabled)');
        const control=chip||missing||submit;
        control?.focus({preventScroll:true});
        (control||buy).scrollIntoView({behavior:motion?'smooth':'instant',block:'center'});
      });
    }
  }
})();
