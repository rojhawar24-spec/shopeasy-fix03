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
      garment: link.classList.contains('arrival-clothing'),
      side: pictures[2],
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
  let active = Math.floor((count - 1) / 2);
  let onScreen = !window.IntersectionObserver, timer = null, paused = !play || motion.matches;
  let drag = null, lastSwipe = -Infinity;
  const wrap = value => (value + count) % count;

  function schedule() {
    clearTimeout(timer);
    if (!play) return;
    play.hidden = motion.matches;
    play.dataset.paused = String(paused);
    play.setAttribute('aria-label', paused ? play.dataset.start : play.dataset.stop);
    play.title = play.getAttribute('aria-label');
    get('.rail-focus').setAttribute('aria-live', paused ? 'polite' : 'off');
    if (!paused && !motion.matches && onScreen && !document.hidden && !modal.open) {
      timer = setTimeout(() => { select(active + 1); schedule(); }, 5200);
    }
  }
  function stop() {
    if (!paused) { paused = true; schedule(); }
  }

  function detail(item) {
    stop();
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
    const label = [item.name, item.price, item.discount, (index + 1) + ' / ' + count].filter(Boolean).join(', ');
    button.setAttribute('aria-label', label);
    button.classList.toggle('rail-garment', item.garment);
    button.querySelector('.rail-tag').textContent = item.price;
    // A third product view can show the profile. Never invent a reverse side.
    img.addEventListener('error', () => {
      if (item.side && img.getAttribute('src') === item.side) {
        item.side = '';
        img.src = item.photos[0];
      }
    });
    button.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && !drag && !rail.matches(':focus-within') && !compact() && index !== active) {
        stop();
        select(index);
      }
    });
    button.addEventListener('click', event => {
      if (event.detail && performance.now() - lastSwipe < 350) return;
      stop();
      const preview = index === active || !compact();
      select(index);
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
  function compact() { return stage.clientWidth < 740; }
  function select(index, focus = false) {
    active = wrap(index);
    slots.forEach(({button, img, dot}, i) => {
      const current = i === active, item = items[i];
      let distance = i - active;
      if (Math.abs(distance) > count / 2) distance -= Math.sign(distance) * count;
      button.dataset.offset = String(distance * rtl);
      button.tabIndex = current ? 0 : -1;
      button.setAttribute('aria-current', String(current));
      const photo = !current && item.side ? item.side : item.photos[0];
      if (img.getAttribute('src') !== photo) img.src = photo;
      dot?.setAttribute('aria-current', String(current));
    });
    const item = items[active];
    link.textContent = item.name;
    link.href = item.href;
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
  // Leave vertical scrolling and pinch zoom to the browser.
  stage.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || count < 2) return;
    stop();
    drag = {x:event.clientX, y:event.clientY, id:event.pointerId};
  });
  stage.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(event.clientY - drag.y)) {
      if (!stage.hasPointerCapture(event.pointerId)) stage.setPointerCapture(event.pointerId);
      track.style.setProperty('--swipe', Math.max(-65, Math.min(65, dx * 0.6)) + 'px');
    }
  });
  function release(event) {
    // Touch starts with implicit capture on a child. Acquiring it on the stage
    // bubbles a lostpointercapture from that child before the swipe finishes.
    if (event.type === 'lostpointercapture' && event.target !== stage) return;
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    drag = null;
    track.style.removeProperty('--swipe');
    if (event.type === 'pointerup' && Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
      lastSwipe = performance.now();
      select(active - Math.sign(dx) * rtl);
    }
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(name, release);
  stage.addEventListener('pointerleave', event => {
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
