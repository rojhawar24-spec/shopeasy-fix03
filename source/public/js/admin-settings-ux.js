/* ShopEasy 2.8.71: reliable, accessible feedback for the settings form. */
(() => {
  'use strict';
  const form = document.querySelector('[data-settings-form]');
  if (!form) return;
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
