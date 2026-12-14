const form = document.querySelector('#login-form');
const notice = document.querySelector('#notice');
function showNotice(message, type = 'danger') { notice.className = `alert alert-${type}`; notice.textContent = message; }
fetch('/api/auth/me').then(async (response) => { if (response.ok) { const data = await response.json(); window.location.replace(data.user.role === 'admin' ? '/admin' : '/chat'); } }).catch(() => {});
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector('button'); button.disabled = true; button.textContent = 'Signing in…';
    try {
        const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: form.email.value.trim(), password: form.password.value }) });
        const data = await response.json();
        if (!response.ok) { showNotice(data.message || 'Sign in failed.'); return; }
        window.location.assign(data.user.role === 'admin' ? '/admin' : '/chat');
    } catch { showNotice('Could not reach PrivateChat. Check your connection and try again.'); }
    finally { button.disabled = false; button.innerHTML = 'Sign in <span aria-hidden="true">→</span>'; }
});
