(() => {
  document.querySelectorAll('[data-password-toggle]').forEach(toggle => {
    const password = document.getElementById(toggle.getAttribute('aria-controls'));
    if (!password) return;
    const labels = JSON.parse(toggle.dataset.labels);
    toggle.hidden = false;
    function setVisible(visible) {
      password.type = visible ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(visible));
      toggle.textContent = visible ? labels.hide : labels.show;
    }
    toggle.addEventListener('click', () => setVisible(password.type === 'password'));
    window.addEventListener('pagehide', () => setVisible(false));
  });
  const registerForm = document.querySelector('[data-register-feedback]');
  if (registerForm) {
    const rules = JSON.parse(registerForm.dataset.passwordRules || 'null');
    const words = JSON.parse(registerForm.dataset.passwordFeedback || 'null');
    const password = registerForm.elements.namedItem('password');
    const confirm = registerForm.elements.namedItem('confirmPassword');
    const status = document.getElementById('register-password-feedback');
    const confirmStatus = document.getElementById('register-confirm-feedback');
    if (rules && words && password && confirm && status && confirmStatus) {
      // Mirror the public server rules. Never send or store a password for feedback.
      function passwordIssue(value) {
        if ([...value.trim()].length < rules.min) return 'short';
        if (value.length > rules.max) return 'long';
        const compact = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, '');
        if (!compact || rules.common.includes(compact)) return 'common';
        if (/^(.{1,4})\1+$/u.test(compact)) return 'repeated';
        return '';
      }
      function show(field, node, key, invalid) {
        const message = key ? words[key] : '';
        if (node.textContent !== message) node.textContent = message;
        field.setAttribute('aria-invalid', String(invalid));
        node.classList.toggle('auth-feedback-invalid', invalid);
        node.classList.toggle('auth-feedback-valid', !invalid && Boolean(key));
      }
      function refresh(force = false) {
        const issue = passwordIssue(password.value);
        const confirmIssue = password.value !== confirm.value || !confirm.value;
        const showPassword = force || Boolean(password.value);
        const showConfirm = force || Boolean(confirm.value);
        show(password, status, showPassword ? (issue || 'valid') : '', showPassword && Boolean(issue));
        show(confirm, confirmStatus, showConfirm ? (confirmIssue ? 'mismatch' : 'match') : '', showConfirm && confirmIssue);
        return {issue, confirmIssue};
      }
      for (const field of [password, confirm]) {
        field.addEventListener('input', () => refresh());
        field.addEventListener('change', () => refresh());
      }
      // Capture before the existing asynchronous CSRF-refresh submit handler.
      registerForm.addEventListener('submit', event => {
        const result = refresh(true);
        if (!result.issue && !result.confirmIssue) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        (result.issue ? password : confirm).focus();
      }, true);
      // Do not change the browser's native constraints or interfere with autofill.
      window.addEventListener('pageshow', () => { if (password.value || confirm.value) refresh(); });
    }
  }
  document.querySelector('[data-auth-error]')?.focus();
})();
