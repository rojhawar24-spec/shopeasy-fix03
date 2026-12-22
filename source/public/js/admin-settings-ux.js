/* ShopEasy 2.8.71: reliable, accessible feedback for the settings form. */
(() => {
  'use strict';
  const form = document.querySelector('[data-settings-form]');
  if (!form) return;
  const summary=form.querySelector('[data-payment-summary]');
  if (summary) {
    const title=summary.querySelector('[data-payment-title]');
    const checks=summary.querySelector('[data-payment-checks]');
    const controls=['paymentMode','paymentProvider','paymentMerchantCountry','currency'].map(name=>form.elements.namedItem(name));
    const initial=controls.map(field=>field?.value);
    const original=title.textContent;
    const wasReady=summary.classList.contains('is-ready');
    const sync=()=>{
      const dirty=controls.some((field,i)=>field?.value!==initial[i]);
      const [mode,provider,country]=controls;
      checks.hidden=dirty;
      summary.classList.toggle('is-ready',!dirty && wasReady);
      summary.classList.toggle('is-blocked',dirty || !wasReady);
      title.textContent=!dirty?original:mode?.value==='cash_on_delivery'?summary.dataset.cash:
        provider?.value==='mollie' && country?.value?summary.dataset.verify:summary.dataset.choose;
    };
    for (const control of controls) control?.addEventListener('change',sync);
    form.addEventListener('reset',()=>setTimeout(sync,0));
    window.addEventListener('pageshow',sync);
  }
  const state = form.querySelector('[data-save-state]');
  const help = form.querySelector('[data-save-help]');
  const button = form.querySelector('[data-save-button]');
  if (!state || !help || !button) return;

  const dutch = document.documentElement?.lang?.toLowerCase().split('-')[0] === 'nl';
  const idleLabel = dutch ? 'Instellingen opslaan' : button.textContent;
  let submitting = false;
  let lastDirty;
  const signature = () => {
    const parts = [];
    for (const [key, value] of new FormData(form).entries()) {
      if (key === '_csrf') continue;
      // Keep field boundaries explicit: a literal '&field=' inside a policy or
      // business name must not hide a real change to a different field.
      parts.push([key, typeof value === 'string' ? value : value.name]);
    }
    return JSON.stringify(parts);
  };
  const initialSignature = signature();

  // A saved example mixed with new text is still an example. Let the manager
  // select the whole value in one gesture without erasing any stored content.
  const tools = form.querySelector('[data-correction-tools]');
  if (tools) {
    const rules = JSON.parse(tools.dataset.exampleRules);
    const example = new RegExp(rules.text, 'i');
    const email = new RegExp(rules.email, 'i');
    const phone = new RegExp(rules.phone);
    const list = document.querySelector('[data-example-check]');
    const count = list.querySelector('[data-example-count]');
    const hint = list.querySelector('[data-correction-hint]');
    const instruction = hint.textContent;
    const next = form.querySelector('[data-next-example]');
    const start = document.querySelector('[data-open-settings]');
    const selectValue = field => {
      for (let node = field.parentElement; node; node = node.parentElement) {
        if (node.tagName === 'DETAILS') node.open = true;
      }
      field.focus({preventScroll:true});
      field.select();
      field.scrollIntoView({block:'center',behavior:'instant'});
    };
    const fields = Array.from(form.querySelectorAll('[data-replace]'), note => {
      const field = form.elements.namedItem(note.dataset.replace);
      const item = list.querySelector('[data-example-item="' + field.name + '"]');
      const select = document.createElement('button');
      select.type = 'button';
      select.className = 'btn btn-light';
      select.textContent = tools.dataset.selectLabel;
      select.setAttribute('data-select-example', field.name);
      select.setAttribute('aria-controls', field.id);
      select.setAttribute('aria-label', tools.dataset.selectLabel + ' · ' + item.textContent.replace('→','').trim());
      const label = field.closest('label');
      const group = document.createElement('div');
      group.className = 'form-stack';
      label.before(group);
      group.append(label, select);
      select.addEventListener('click', () => selectValue(field));
      item.querySelector('a').addEventListener('click', event => {
        event.preventDefault();
        selectValue(field);
      });
      return {field, item, note, select};
    });
    let target;
    const refresh = () => {
      const active = fields.filter(({field, item, note, select}) => {
        const value = field.value.trim();
        const blocked = example.test(value)
          || (field.name === 'supportEmail' && email.test(value))
          || (field.name === 'businessPhone' && phone.test(value.replace(/[\s()-]/g, '')));
        item.hidden = note.hidden = select.hidden = !blocked;
        return blocked;
      });
      target = active[0]?.field;
      count.textContent = String(active.length);
      hint.textContent = target ? instruction : tools.dataset.complete;
      next.hidden = !target;
      if (target) {
        next.href = '#' + target.id;
        next.textContent = tools.dataset.next + ' (' + active.length + ') →';
      }
      if (start) start.href = target ? '#' + target.id : '#sales-checklist';
    };
    const goToExample = event => {
      if (!target) return;
      event.preventDefault();
      selectValue(target);
    };
    next.addEventListener('click', goToExample);
    if (start) start.addEventListener('click', goToExample);
    form.addEventListener('input', refresh);
    window.addEventListener('pageshow', refresh);
    refresh();
  }
  const hasServerError = form.dataset.saveFailed === 'true';
  const savedBanner = document.querySelector('.form-page .success-alert');
  const update = () => {
    if (submitting) return;
    const dirty = signature() !== initialSignature;
    // A field may fire change on blur between pointerdown and click in WebKit.
    // Replacing the pressed button's text can cancel that click.
    if (lastDirty === dirty) return;
    lastDirty = dirty;
    state.textContent = dutch ? (dirty ? 'Niet-opgeslagen wijzigingen' : (hasServerError ? 'Opslaan niet gelukt' : 'Alle wijzigingen opgeslagen')) : dirty ? 'Unsaved changes' : (hasServerError ? 'Save needs attention' : 'All changes saved');
    help.textContent = dutch ? (dirty ? 'Sla je wijzigingen op om ze te bewaren.' : (hasServerError ? 'Controleer de gemarkeerde velden.' : 'Je kunt ook tussentijds opslaan.')) : dirty ? 'Select Save settings to store your updates.' : (hasServerError ? 'Your entries are not confirmed as saved. Correct the reported errors and try again.' : 'You can save a draft before checkout is ready.');
    form.dataset.dirty = dirty ? 'true' : 'false';
  };
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', event => {
    if (submitting) { event.preventDefault(); return; }
    if (!form.reportValidity()) { event.preventDefault(); return; }
    submitting = true;
    button.disabled = true;
    button.textContent = dutch ? 'Opslaan…' : 'Saving…';
    state.textContent = dutch ? 'Instellingen opslaan…' : 'Saving settings…';
    help.textContent = dutch ? 'Laat deze pagina open tot het opslaan klaar is.' : 'Saving your settings now. Keep this page open until the save finishes.';
    form.setAttribute('aria-busy', 'true');
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    // Back/Forward can restore the exact submitted document without rerunning
    // this script. Restore controls while retaining its unsaved-change baseline.
    submitting = false;
    button.disabled = false;
    button.textContent = idleLabel;
    lastDirty = undefined;
    form.removeAttribute('aria-busy');
    update();
  });
  window.addEventListener('beforeunload', event => {
    if ((form.dataset.dirty === 'true' || hasServerError) && !submitting) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  if (savedBanner) {
    savedBanner.setAttribute('tabindex', '-1');
    // Do not steal focus from a user who is navigating with assistive technology.
  }
  update();
})();
