const list = document.querySelector('#account-list');
const requestList = document.querySelector('#request-list');
const count = document.querySelector('#account-count');
const notice = document.querySelector('#notice');
function showNotice(message, type = 'danger') { notice.className = `alert alert-${type}`; notice.textContent = message; }
async function request(url, options) { const response = await fetch(url, { cache: 'no-store', ...options }); const data = await response.json(); if (response.status === 401) { location.replace('/login'); throw new Error('Your session expired. Please sign in again.'); } if (!response.ok) throw new Error(data.message || 'Request failed.'); return data; }
function render(users) {
    count.textContent = users.length;
    if (!users.length) { list.innerHTML = '<tr><td colspan="4" class="text-center py-4 muted">No accounts found.</td></tr>'; return; }
    list.innerHTML = users.map((user) => `<tr><td><div class="person">${escapeHtml(user.fullName)}</div><div class="email-text">${escapeHtml(user.email)}</div></td><td><span class="role-pill role-${user.role}">${user.role === 'admin' ? 'Administrator' : 'Member'}</span></td><td><span class="status-pill status-${user.status}">${user.status === 'active' ? 'Active' : 'Deactivated'}</span></td><td class="text-end">${user.role === 'member' ? `<button class="btn btn-sm btn-outline-primary" data-password-id="${escapeHtml(user.id)}" data-name="${escapeHtml(user.fullName)}">Update password</button> <button class="btn btn-sm btn-outline-secondary btn-access" data-id="${escapeHtml(user.id)}" data-status="${user.status === 'active' ? 'disabled' : 'active'}">${user.status === 'active' ? 'Deactivate' : 'Activate'}</button> <button class="btn btn-sm btn-outline-danger" data-delete-id="${escapeHtml(user.id)}">Delete</button>` : '<span class="muted small">Owner</span>'}</td></tr>`).join('');
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
async function loadUsers() { try { const [data, pending] = await Promise.all([request('/api/users'), request('/api/users/requests')]); render(data.users); renderRequests(pending.requests); } catch (error) { showNotice(error.message); } }
function renderRequests(requests) {
    if (!requests.length) { requestList.innerHTML = '<tr><td colspan="4" class="text-center py-4 muted">No pending requests.</td></tr>'; return; }
    requestList.innerHTML = requests.map((item) => `<tr><td>${escapeHtml(item.fullName)}</td><td>${escapeHtml(item.email)}</td><td>${new Date(item.createdAt).toLocaleDateString()}</td><td class="text-end"><button class="btn btn-sm btn-primary me-1" data-request-id="${escapeHtml(item.id)}" data-action="approve">Approve</button><button class="btn btn-sm btn-outline-secondary" data-request-id="${escapeHtml(item.id)}" data-action="reject">Reject</button></td></tr>`).join('');
}
requestList.addEventListener('click', async (event) => { const button = event.target.closest('[data-request-id]'); if (!button) return; button.disabled = true; try { const data = await request(`/api/users/requests/${encodeURIComponent(button.dataset.requestId)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: button.dataset.action }) }); showNotice(data.message, 'success'); await loadUsers(); } catch (error) { showNotice(error.message); button.disabled = false; } });
list.addEventListener('click', async (event) => { const button = event.target.closest('[data-id]'); if (!button) return; const action = button.dataset.status === 'disabled' ? 'deactivate' : 'activate'; if (!window.confirm(`Are you sure you want to ${action} this account?`)) return; button.disabled = true; try { const data = await request(`/api/users/${encodeURIComponent(button.dataset.id)}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: button.dataset.status }) }); showNotice(data.message, 'success'); await loadUsers(); } catch (error) { showNotice(error.message); button.disabled = false; } });
list.addEventListener('click', async (event) => { const button = event.target.closest('[data-delete-id]'); if (!button) return; if (!window.confirm('Permanently delete this member? Their account, sent messages and shared files will be deleted. Private conversations with only one remaining member will also be removed.')) return; button.disabled = true; try { const data = await request(`/api/users/${encodeURIComponent(button.dataset.deleteId)}`, { method: 'DELETE' }); showNotice(data.message, 'success'); await loadUsers(); } catch (error) { showNotice(error.message); button.disabled = false; } });
const passwordDialog = document.querySelector('#password-dialog');
const passwordForm = document.querySelector('#update-password-form');
list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-password-id]');
    if (!button) return;
    passwordForm.reset();
    passwordForm.elements.userId.value = button.dataset.passwordId;
    document.querySelector('#password-dialog-title').textContent = `Update password for ${button.dataset.name}`;
    passwordDialog.showModal();
});
document.querySelector('#cancel-password-update').addEventListener('click', () => passwordDialog.close());
passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!passwordForm.reportValidity()) return;
    const password = passwordForm.elements.password.value;
    if (password !== passwordForm.elements.confirmPassword.value) {
        showNotice('The passwords do not match.');
        passwordForm.elements.confirmPassword.focus();
        return;
    }
    const submit = passwordForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
        const data = await request(`/api/users/${encodeURIComponent(passwordForm.elements.userId.value)}/password`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
        passwordDialog.close();
        passwordForm.reset();
        showNotice(data.message, 'success');
    } catch (error) { showNotice(error.message); }
    finally { submit.disabled = false; }
});
document.querySelector('#member-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = event.currentTarget; if (!form.reportValidity()) return; const button = form.querySelector('button[type="submit"]'); button.disabled = true; try { const data = await request('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullName: form.fullName.value.trim(), email: form.email.value.trim(), password: form.password.value }) }); form.reset(); showNotice(data.message, 'success'); await loadUsers(); } catch (error) { showNotice(error.message); } finally { button.disabled = false; } });
document.querySelector('#logout').addEventListener('click', async () => { try { await fetch('/api/auth/logout', { method: 'POST' }); } finally { location.replace('/sign-out'); } });
loadUsers();
