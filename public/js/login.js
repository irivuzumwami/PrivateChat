const form = document.querySelector('#login-form');
const notice = document.querySelector('#notice');
const password = document.querySelector('#password');
const passwordToggle = document.querySelector('#toggle-password');
function showNotice(message, type = 'danger') { notice.className = `alert alert-${type}`; notice.textContent = message; }
passwordToggle?.addEventListener('click', () => {
    const showing = password.type === 'password';
    password.type = showing ? 'text' : 'password';
    passwordToggle.textContent = showing ? 'Hide' : 'Show';
    passwordToggle.setAttribute('aria-pressed', String(showing));
});
const oauthErrors = { 'google-not-configured': 'Google sign-in is not configured yet.', 'google-unapproved': 'This Google email is not an approved PrivateChat account.', 'google-denied': 'Google sign-in was cancelled or denied.', 'google-state': 'Google sign-in could not be verified. Please try again.', 'google-verification': 'Google did not verify the email for this sign-in.', 'google-session': 'Could not create a secure sign-in session.', 'google-failed': 'Google sign-in failed. Please try again.' };
const oauthError = new URLSearchParams(location.search).get('error');
if (oauthError && oauthErrors[oauthError]) showNotice(oauthErrors[oauthError]);
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = 'Signing in…';
    try {
        const response = await fetch('/api/auth/login', { method: 'POST', cache: 'no-store', credentials: 'same-origin', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value }) });
        const data = await response.json();
        if (!response.ok) { showNotice(data.message || 'Sign in failed.'); return; }
        window.location.assign(data.user.role === 'admin' ? '/admin' : '/chat');
    } catch (error) { showNotice(error.name === 'AbortError' ? 'The sign in request timed out. Check your connection and try again.' : 'Could not reach PrivateChat. Check your connection and try again.'); }
    finally { window.clearTimeout(timeout); button.disabled = false; button.innerHTML = 'Sign in <span aria-hidden="true">→</span>'; }
});
