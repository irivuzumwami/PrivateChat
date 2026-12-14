const form = document.querySelector('#request-form');
const notice = document.querySelector('#notice');
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
        const response = await fetch('/api/auth/account-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fullName: form.fullName.value.trim(), email: form.email.value.trim(), password: form.password.value })
        });
        const data = await response.json();
        notice.className = `alert alert-${response.ok ? 'success' : 'danger'}`;
        notice.textContent = data.message || 'Could not submit account request.';
        if (response.ok) form.reset();
    } catch {
        notice.className = 'alert alert-danger';
        notice.textContent = 'Could not reach PrivateChat. Try again.';
    } finally { button.disabled = false; }
});
