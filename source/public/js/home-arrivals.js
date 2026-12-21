// Enhance only the homepage's real product links. Keep them intact without JS or dialog support.
(() => {
  'use strict';
  const root = document.getElementById('new-arrivals');
  const template = root?.querySelector('[data-rail-template]');
  const hanger = root?.querySelector('[data-hanger-template]');
  if (!template || !hanger || !window.HTMLDialogElement?.prototype.showModal) return;
  const items = Array.from(root.querySelectorAll('.home-arrival-tile:not([tabindex="-1"])'), link => {
    const pictures = [link.querySelector('img').getAttribute('src'), link.dataset.second, link.dataset.third];
    return {
      href: link.getAttribute('href'),
      name: link.querySelector('.arrival-name').textContent,
      price: link.querySelector('.arrival-price').textContent,
      discount: link.querySelector('.se-ribbon-sale')?.textContent || '',
      summary: link.dataset.summary,
      department: link.dataset.department,
      garment: link.classList.contains('arrival-clothing'),
      presentation: link.dataset.presentation === 'card' ? 'card' : 'cutout',
      photos: [...new Set(pictures.filter(Boolean))]
    };
  });
  const count = items.length;
  if (!count) return;
  const rail = template.content.firstElementChild.cloneNode(true);
  const get = selector => rail.querySelector(selector);
  const stage = get('.rail-stage'), track = get('.rail-track'), dots = get('.rail-dots');
  const play = get('[data-rail-play]'), modal = get('.rail-detail'), studio = get('.rail-studio img');
  const next = get('[data-rail-forward]'), back = get('[data-rail-back]'), link = get('.rail-link');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const rtl = rail.dir === 'rtl' ? -1 : 1;
  let active = 0;
  let browsing = false;
  rail.dataset.count = String(count);
  const clothes = items.every(item => item.garment);
  rail.classList.toggle('rail-fashion', clothes);
  get('.rail-pole').hidden = !clothes;
  // Keep the hanger display for clothing collections. Mixed collections show
  // the actual category, product and price together, including on narrow screens.
  if (!clothes) {
    rail.classList.add('rail-catalogue');
    const tools = document.createElement('div');
    tools.className = 'arrival-tools';
    for (const control of [back,play,next]) if(control) tools.append(control);
    // The title is announced by the live region. Keep its link reachable
    // through the detail dialog, without an invisible tab stop.
    link.removeAttribute('href');
    link.tabIndex=-1;
    const all=get('.rail-all');
    get('.rail-mast').insertBefore(tools,all);
  }
  let onScreen = !window.IntersectionObserver, timer = null, paused = !play || motion.matches;
  let drag = null, lastSwipe = -Infinity;
  const wrap = value => (value + count) % count;

  function schedule() {
    clearTimeout(timer);
    if (!play) { get('.rail-focus').setAttribute('aria-live','polite'); return; }
    play.hidden = motion.matches;
    play.dataset.paused = String(paused);
    play.setAttribute('aria-label', paused ? play.dataset.start : play.dataset.stop);
    play.title = play.getAttribute('aria-label');
    get('.rail-focus').setAttribute('aria-live', paused ? 'polite' : 'off');
    if (!paused && !browsing && !motion.matches && onScreen && !document.hidden && !modal.open) {
      timer = setTimeout(() => { select(active + (clothes ? 1 : -rtl)); schedule(); }, 6200);
    }
  }
  function stop() {
    if (!paused) { paused = true; schedule(); }
  }

  function detail(item) {
    stop();
    modal.dataset.presentation = item.presentation;
    get('#rail-product').textContent = item.name;
    get('.rail-cost').textContent = [item.price, item.discount].filter(Boolean).join('  ·  ');
    get('.rail-description').textContent = item.summary;
    get('.rail-open').href = item.href;
    const thumbs = get('.rail-thumbs');
    thumbs.replaceChildren();
    function show(i) {
      studio.src = item.photos[i];
      studio.alt = item.name + ' · ' + (i + 1) + '/' + item.photos.length;
      Array.from(thumbs.children).forEach((el, j) => el.setAttribute('aria-pressed', String(i === j)));
    }
    if (item.photos.length > 1) {
      item.photos.forEach((url, i) => {
        const button = document.createElement('button'), img = new Image();
        button.type = 'button';
        button.setAttribute('aria-label', modal.dataset.photo + ' ' + (i + 1));
        img.alt = '';
        img.src = url;
        button.append(img);
        button.addEventListener('click', () => show(i));
        thumbs.append(button);
      });
    }
    show(0);
    modal.showModal();
    modal.scrollTop = 0;
  }
  const closeDetail = get('[data-rail-close]');
  closeDetail.addEventListener('click', () => modal.close());
  modal.addEventListener('click', event => {
    if (event.target !== modal) return;
    const box = modal.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) modal.close();
  });
  const slots = items.map((item, index) => {
    const button = hanger.content.querySelector('[data-rail-item]').cloneNode(true);
    const img = button.querySelector('img');
    const caption = [item.discount, item.department, item.name, item.price].filter(Boolean).join(' ');
    const label = caption + ', ' + (index + 1) + ' / ' + count;
    if(clothes) button.setAttribute('aria-label', label);
    button.classList.toggle('rail-garment', item.garment);
    button.dataset.presentation = item.presentation;
    if (!clothes) {
      const copy=document.createElement('span');
      copy.className='arrival-info';
      for(const [cls,text] of [['department',item.department],['title',item.name],['amount',item.price]]){
        if(!text) continue;
        const line=document.createElement('span');
        line.dir='auto';
        line.className='arrival-'+cls;
        line.textContent=text;
        copy.append(line);
      }
      const thumb=document.createElement('span');
      thumb.className='arrival-thumb';
      thumb.append(img);
      if(item.discount){
        const badge=document.createElement('span');
        badge.className='arrival-saving';
        badge.textContent=item.discount;
        thumb.append(badge);
      }
      const zoom=button.querySelector('.rail-zoom');
      // Let the browser compute the name directly from the visible caption.
      const position=document.createElement('span');
      position.className='sr-only';
      position.textContent=(index+1)+' / '+count;
      button.replaceChildren(thumb,copy,zoom,position);
    }
    img.src = item.photos[0];
    button.addEventListener('click', event => {
      if (event.detail && performance.now() - lastSwipe < 350) return;
      stop();
      const preview = !clothes || index === active;
      if (clothes) select(index);
      if (preview) detail(item);
    });
    track.append(button);
    let dot;
    if (count > 1) {
      dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', label);
      dot.addEventListener('click', () => { stop(); select(index); });
      dots.append(dot);
    }
    return {button, img, dot};
  });
  // Move fixed-size slots, never resize the row or change the selection on hover.
  // An item passing the end of the list fades in at the opposite edge.
  function select(index, focus = false) {
    active = wrap(index);
    slots.forEach(({button,dot}, i) => {
      const current = i === active;
      let distance = i - active;
      if (Math.abs(distance) > count / 2) distance -= Math.sign(distance) * count;
      const offset = distance * rtl;
      const before = Number(button.dataset.offset);
      const crossed = Math.abs(before-offset) > 1 && before*offset < 0;
      button.classList.toggle('rail-wrap', crossed);
      button.dataset.offset = String(offset);
      button.tabIndex = current ? 0 : -1;
      button.setAttribute('aria-current', String(current));
      if (current || !clothes) button.setAttribute('aria-haspopup','dialog');
      else button.removeAttribute('aria-haspopup');
      dot?.setAttribute('aria-current', String(current));
    });
    const item = items[active];
    link.textContent = item.name;
    if(clothes) link.href = item.href;
    get('.rail-amount bdi').textContent = item.price;
    get('.rail-amount small').textContent = item.discount;
    if (focus) slots[active].button.focus({preventScroll:true});
  }
  track.addEventListener('keydown', event => {
    const indices = {ArrowLeft:active - rtl, ArrowRight:active + rtl, Home:0, End:count - 1};
    if (!Object.hasOwn(indices, event.key)) return;
    event.preventDefault();
    stop();
    select(indices[event.key], true);
  });
  stage.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') { browsing = true; schedule(); }
  });
  // Leave vertical scrolling and pinch zoom to the browser.
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || count < 2) return;
    lastSwipe = -Infinity;
    drag = {x:event.clientX, y:event.clientY, id:event.pointerId, time:event.timeStamp, moving:false,
      limit:Math.max(80, Math.min(290, stage.clientWidth * (stage.clientWidth < 740 ? .48 : .24)))};
  });
  stage.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    if (!drag.moving && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(event.clientY - drag.y)) {
      drag.moving = true;
      stop();
      stage.setPointerCapture(event.pointerId);
      track.classList.add('rail-dragging');
    }
    if (drag.moving && !motion.matches) {
      track.style.setProperty('--swipe', Math.max(-drag.limit, Math.min(drag.limit, dx)) + 'px');
    }
  });
  function release(event) {
    // Touch starts with implicit capture on a child. Acquiring it on the stage
    // bubbles a lostpointercapture from that child before the swipe finishes.
    if (event.type === 'lostpointercapture' && event.target !== stage) return;
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const advance = drag.moving && Math.abs(dx) >= Math.min(50, drag.limit * .22);
    const flick = Math.abs(dx) >= 18 && event.timeStamp - drag.time < 210;
    if (drag.moving) lastSwipe = performance.now();
    drag = null;
    track.classList.remove('rail-dragging');
    track.style.removeProperty('--swipe');
    if (event.type === 'pointerup' && (advance || flick) && Math.abs(dx) > Math.abs(dy)) {
      select(active - Math.sign(dx) * rtl);
    }
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name, release);
  stage.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') { browsing = false; schedule(); }
    if (!stage.hasPointerCapture(event.pointerId)) release(event);
  });
  back?.addEventListener('click', () => { stop(); select(active - 1); });
  next?.addEventListener('click', () => { stop(); select(active + 1); });
  rail.addEventListener('focusin', event => { if (event.target !== play) stop(); });
  play?.addEventListener('click', () => { paused = !paused; schedule(); });
  motion.addEventListener('change', () => { paused = true; schedule(); });
  document.addEventListener('visibilitychange', schedule);
  select(active);
  rail.dataset.motion = String(Boolean(play));
  root.replaceChildren(rail);
  root.setAttribute('aria-labelledby','rail-title');
  if (window.IntersectionObserver && play) {
    new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; schedule(); }, {threshold:0.15}).observe(stage);
  }
  schedule();
})();
