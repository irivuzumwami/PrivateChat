const list = document.querySelector('#conversation-list');
const messagesEl = document.querySelector('#messages');
const socket = io({
    autoConnect: window.privateChatRealtimeEnabled !== false,
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 700,
    reconnectionDelayMax: 5000
});
let conversations = [];
let activeConversation = null;
let loadedMessageIds = new Set();
let unreadCounts = {};
let unreadPreviews = {};
let selectedFile = null;
let selectedPreviewUrl = null;
let notificationPollTimer = null;
let notificationPollRunning = false;
let presencePollTimer = null;
let presencePollRunning = false;
let knownOnlineMembers = null;
let pendingMessageId = null;
let pendingMessageText = null;
const MAX_UPLOAD_SIZE = 1_048_576;

function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function setConnection(connected, fallbackLabel = 'Reconnecting…') {
    document.querySelector('#connection-label').textContent = connected ? 'Connected' : fallbackLabel;
    document.querySelector('#connection-dot').classList.toggle('offline', !connected);
}
async function api(url, options, retry304 = true) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    let response;
    try {
        response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', ...options, signal: options?.signal || controller.signal });
    } catch (error) {
        if (error.name === 'AbortError') throw new Error('The request timed out. Your message stays in the composer; check your connection and retry.');
        throw new Error(navigator.onLine ? 'Could not reach PrivateChat. Check your connection and retry.' : 'You are offline. Your message stays in the composer; retry when connected.');
    } finally { window.clearTimeout(timeout); }
    if (response.status === 304) {
        if (retry304) return api(url, { ...options, cache: 'reload' }, false);
        throw new Error('The server returned an empty cached response. Please retry.');
    }
    const data = await response.json();
    if (response.status === 401) { location.replace('/login'); throw new Error('Your session has expired.'); }
    if (!response.ok) throw new Error(data.message || 'Request failed.');
    if (!socket.connected && document.body.classList.contains('chat-page')) {
        if (window.privateChatRealtimeEnabled === false) setConnection(true);
        else setConnection(false, 'Sync only');
    }
    return data;
}
function renderConversations() {
    if (!conversations.length) { list.innerHTML = '<div class="empty-list">No conversations yet.<br>Start one with a member.</div>'; return; }
    list.innerHTML = conversations.map((conversation) => `<button class="conversation-item ${activeConversation?.id === conversation.id ? 'selected' : ''}" data-id="${escapeHtml(conversation.id)}"><span class="avatar">${escapeHtml((conversation.name || 'P').slice(0, 1).toUpperCase())}</span><span class="conversation-copy"><span class="conversation-name">${escapeHtml(conversation.name)}</span><span class="conversation-preview">${escapeHtml(conversation.latestMessage?.content || (conversation.type === 'group' ? 'Group conversation' : 'No messages yet'))}</span></span>${unreadCounts[conversation.id] ? `<span class="conversation-unread" aria-label="${unreadCounts[conversation.id]} unread messages">${unreadCounts[conversation.id] > 99 ? '99+' : unreadCounts[conversation.id]}</span>` : ''}<span class="conversation-time">${conversation.latestMessage ? timeShort(conversation.latestMessage.createdAt) : ''}</span></button>`).join('');
}
function timeShort(value) { const date = new Date(value); return date.toLocaleDateString() === new Date().toLocaleDateString() ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : date.toLocaleDateString([], { month: 'short', day: 'numeric' }); }
async function loadConversations() {
    try {
        const data = await api('/api/conversations'); conversations = data.conversations;
        await Promise.all(conversations.map(async (conversation) => {
            const url = new URL(`/api/conversations/${encodeURIComponent(conversation.id)}/unread-count`, location.origin);
            const result = await api(url);
            unreadCounts[conversation.id] = result.count;
            if (result.latest) unreadPreviews[conversation.id] = result.latest;
            else delete unreadPreviews[conversation.id];
        }));
        updateNotificationUI();
    }
    catch (error) { list.innerHTML = `<div class="empty-list">${escapeHtml(error.message)}</div>`; }
    renderConversations();
}
function updateNotificationUI() {
    const total = Object.values(unreadCounts).reduce((sum, value) => sum + value, 0);
    const badge = document.querySelector('#unread-total');
    badge.textContent = total > 99 ? '99+' : String(total); badge.classList.toggle('d-none', total === 0);
    document.querySelector('#notification-bell').setAttribute('aria-label', total ? `${total} unread messages` : 'Notifications');
    document.title = total ? `(${total > 99 ? '99+' : total}) PrivateChat` : 'Messages · PrivateChat';
    if (total && navigator.setAppBadge) navigator.setAppBadge(total).catch(() => {});
    if (!total && navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    const items = conversations.filter((conversation) => unreadCounts[conversation.id]);
    document.querySelector('#notification-items').innerHTML = items.length ? items.map((conversation) => {
        const latest = unreadPreviews[conversation.id];
        return `<button class="notification-item" data-notification-id="${escapeHtml(conversation.id)}"><span class="notification-dot"></span><span><strong>${escapeHtml(latest?.senderName || 'PrivateChat')}</strong><small>${escapeHtml(latest?.preview || 'New message')}</small></span><b>${unreadCounts[conversation.id] > 99 ? '99+' : unreadCounts[conversation.id]}</b></button>`;
    }).join('') : '<p class="notification-empty">You are all caught up.</p>';
    document.querySelector('#mark-all-read').disabled = items.length === 0;
    renderConversations();
}
async function markConversationRead(conversationId) {
    const result = await api(`/api/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'POST' });
    unreadCounts[conversationId] = 0;
    delete unreadPreviews[conversationId];
    updateNotificationUI();
}
function appendMessage(message) {
    if (loadedMessageIds.has(message.id)) return;
    loadedMessageIds.add(message.id);
    const own = message.senderId === window.privateChatUserId;
    const row = document.createElement('div'); row.className = `message-row ${own ? 'own' : ''}`;
    const bubble = document.createElement('div'); bubble.className = 'message-bubble';
    const sender = document.createElement('div'); sender.className = 'message-sender'; sender.textContent = own ? 'You' : message.senderName;
    const time = document.createElement('time'); time.className = 'message-time'; time.dateTime = message.createdAt; time.textContent = new Date(message.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    bubble.append(sender);
    if (message.attachment) {
        const card = document.createElement('div'); card.className = 'attachment-card';
        if (message.attachment.mimeType.startsWith('image/')) {
            const image = document.createElement('img'); image.className = 'attachment-image'; image.src = fileUrl(message.conversationId, message.attachment.id, true); image.alt = message.attachment.originalFilename; image.loading = 'lazy';
            image.addEventListener('error', () => image.remove()); card.append(image);
        }
        const details = document.createElement('div'); details.className = 'attachment-details';
        const icon = document.createElement('span'); icon.className = 'attachment-file-icon'; icon.textContent = fileIcon(message.attachment.mimeType);
        const info = document.createElement('span'); info.className = 'attachment-file-info';
        const name = document.createElement('strong'); name.className = 'attachment-name'; name.textContent = message.attachment.originalFilename;
        const metadata = document.createElement('small'); metadata.textContent = `${message.attachment.mimeType} · ${formatFileSize(message.attachment.fileSize)}`;
        info.append(name, metadata);
        const download = document.createElement('a'); download.className = 'btn btn-sm btn-outline-primary attachment-download'; download.href = fileUrl(message.conversationId, message.attachment.id); download.setAttribute('download', message.attachment.originalFilename); download.textContent = 'Download';
        details.append(icon, info, download); card.append(details); bubble.append(card);
        if (message.content && !message.content.startsWith('📎 ')) {
            const caption = document.createElement('div'); caption.className = 'message-content'; caption.textContent = message.content; bubble.append(caption);
        }
    } else {
        const content = document.createElement('div'); content.className = 'message-content'; content.textContent = message.content;
        bubble.append(content);
    }
    bubble.append(time); row.append(bubble); messagesEl.append(row);
}
function fileUrl(conversationId, fileId, inline = false) {
    const url = `/api/conversations/${encodeURIComponent(conversationId)}/files/${encodeURIComponent(fileId)}`;
    return inline ? `${url}?inline=1` : url;
}
function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function fileIcon(mimeType) {
    if (mimeType.startsWith('image/')) return 'IMG';
    if (mimeType.includes('pdf')) return 'PDF';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'XLS';
    if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return 'PPT';
    if (mimeType.includes('word') || mimeType.includes('document')) return 'DOC';
    if (mimeType.includes('zip')) return 'ZIP';
    return 'TXT';
}
function setSelectedFile(file) {
    selectedFile = file;
    const preview = document.querySelector('#file-preview');
    if (!file) {
        preview.classList.add('d-none');
        if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
        selectedPreviewUrl = null;
        document.querySelector('#selected-image-preview').classList.add('d-none');
        document.querySelector('#selected-image-preview').removeAttribute('src');
        document.querySelector('#file-input').value = '';
        return;
    }
    document.querySelector('#file-preview-name').textContent = file.name;
    document.querySelector('#file-preview-meta').textContent = `${file.type || 'File'} · ${formatFileSize(file.size)} · 1 MB maximum`;
    const imagePreview = document.querySelector('#selected-image-preview');
    if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
    if (file.type.startsWith('image/')) {
        selectedPreviewUrl = URL.createObjectURL(file);
        imagePreview.src = selectedPreviewUrl;
        imagePreview.classList.remove('d-none');
    } else {
        selectedPreviewUrl = null;
        imagePreview.classList.add('d-none');
        imagePreview.removeAttribute('src');
    }
    preview.classList.remove('d-none');
}
function uploadSelectedFile(button, input) {
    if (!selectedFile || !activeConversation) return;
    const file = selectedFile;
    const conversationId = activeConversation.id;
    const progressWrap = document.querySelector('#upload-progress-wrap');
    const progress = document.querySelector('#upload-progress');
    const progressLabel = document.querySelector('#upload-progress-label');
    const sendError = document.querySelector('#send-error');
    if (file.size > MAX_UPLOAD_SIZE) { sendError.textContent = 'Files must be 1 MB (1,048,576 bytes) or smaller.'; sendError.classList.remove('d-none'); return; }

    button.disabled = true; document.querySelector('#attach-file').disabled = true;
    progressWrap.classList.remove('d-none'); progress.style.width = '0%'; progressLabel.textContent = 'Uploading file…';
    sendError.classList.add('d-none');
    const formData = new FormData(); formData.append('file', file, file.name); if (input.value.trim()) formData.append('caption', input.value.trim());
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/conversations/${encodeURIComponent(conversationId)}/files`);
    xhr.timeout = 30000;
    xhr.upload.addEventListener('progress', (event) => {
        if (!event.lengthComputable) return;
        const percent = Math.round((event.loaded / event.total) * 100);
        progress.style.width = `${percent}%`; progress.setAttribute('aria-valuenow', String(percent));
        progressLabel.textContent = `Uploading… ${percent}%`;
    });
    xhr.addEventListener('load', () => {
        let result;
        try { result = JSON.parse(xhr.responseText); } catch { result = { message: `The server could not process this upload (HTTP ${xhr.status}).` }; }
        if (xhr.status < 200 || xhr.status >= 300) {
            sendError.textContent = result.message || 'Upload failed. Please try again.'; sendError.classList.remove('d-none');
            progressWrap.classList.add('d-none'); button.disabled = false; document.querySelector('#attach-file').disabled = false;
            return;
        }
        progress.style.width = '100%'; progressLabel.textContent = 'Upload complete';
        if (result.message && activeConversation?.id === conversationId) {
            appendMessage(result.message);
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }
        input.value = '';
        setSelectedFile(null); document.querySelector('#attach-file').disabled = false;
        button.disabled = false;
        setTimeout(() => progressWrap.classList.add('d-none'), 800);
        loadConversations();
    });
    xhr.addEventListener('error', () => {
        sendError.textContent = 'File upload failed. Check your internet connection and try again.'; sendError.classList.remove('d-none');
        progressWrap.classList.add('d-none'); button.disabled = false; document.querySelector('#attach-file').disabled = false;
    });
    xhr.addEventListener('timeout', () => {
        sendError.textContent = 'The upload took too long. Check your connection and try again.'; sendError.classList.remove('d-none');
        progressWrap.classList.add('d-none'); button.disabled = false; document.querySelector('#attach-file').disabled = false;
    });
    xhr.send(formData);
}
async function loadHistory(conversationId) {
    let before; let beforeId; let pages = [];
    do {
        const url = new URL(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, location.origin);
        url.searchParams.set('limit', '100'); if (before) { url.searchParams.set('before', before); url.searchParams.set('beforeId', beforeId); }
        const data = await api(url, { headers: { Accept: 'application/json' } });
        pages.unshift(data.messages); before = data.messages.length === 100 ? data.messages[0].createdAt : null; beforeId = data.messages.length === 100 ? data.messages[0].id : null;
    } while (before);
    if (String(activeConversation?.id) !== String(conversationId)) return;
    messagesEl.innerHTML = ''; loadedMessageIds = new Set();
    for (const page of pages) for (const message of page) appendMessage(message);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}
async function openConversation(conversation) {
    activeConversation = conversation; renderConversations();
    document.querySelector('#chat-empty').classList.add('d-none'); document.querySelector('#active-chat').classList.remove('d-none');
    document.querySelector('#active-name').textContent = conversation.name;
    document.querySelector('#active-subtitle').textContent = conversation.type === 'group' ? 'Three member group' : 'Private conversation';
    document.querySelector('#active-avatar').textContent = (conversation.name || 'P').slice(0, 1).toUpperCase();
    document.querySelector('.chat-shell').classList.add('mobile-chat-open');
    const errorEl = document.querySelector('#send-error'); errorEl.classList.add('d-none');
    try {
        // History and HTTP file uploads work independently from the live socket.
        await loadHistory(conversation.id);
        await markConversationRead(conversation.id);
        if (window.privateChatRealtimeEnabled !== false && socket.connected) {
            socket.timeout(5000).emit('conversation:join', conversation.id, (timeoutError, joined) => {
                if (timeoutError || !joined?.success) { setConnection(false, 'Sync only'); startUnreadPolling(); }
            });
        } else if (window.privateChatRealtimeEnabled !== false) {
            setConnection(false);
        }
        document.querySelector('#message-input').focus();
    } catch (error) { errorEl.textContent = error.message; errorEl.classList.remove('d-none'); }
}
list.addEventListener('click', (event) => { const button = event.target.closest('[data-id]'); const conversation = conversations.find((item) => item.id === button?.dataset.id); if (conversation) openConversation(conversation); });
let socketConnectedBefore = false;
function showPrivateChatToast(message, conversationId = null) {
    const container = document.querySelector('#privatechat-toasts');
    const toast = document.createElement(conversationId ? 'button' : 'div');
    toast.className = 'privatechat-toast';
    if (conversationId) {
        toast.type = 'button';
        toast.addEventListener('click', () => {
            const conversation = conversations.find((item) => String(item.id) === String(conversationId));
            if (conversation) openConversation(conversation);
            toast.remove();
        });
    }
    const logo = document.createElement('img'); logo.src = '/images/privatechat.svg'; logo.alt = '';
    const text = document.createElement('span'); text.innerHTML = `<strong>PrivateChat</strong><small>${escapeHtml(message)}</small>`;
    toast.append(logo, text); container.append(toast);
    window.setTimeout(() => toast.remove(), 5500);
}
function showBrowserNotification(body, conversationId = null, tag = null) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = { body, icon: '/images/privatechat.svg', badge: '/icons/privatechat-192.png', tag: tag || (conversationId ? `privatechat-${conversationId}` : 'privatechat-presence'), data: { conversationId } };
    // ServiceWorkerRegistration.showNotification also works in installed mobile PWAs,
    // where constructing Notification directly is unsupported (notably iOS).
    const fallback = () => {
        try {
            const notice = new Notification('PrivateChat', options);
            if (conversationId) notice.onclick = () => { window.focus(); location.href = `/chat?conversation=${encodeURIComponent(conversationId)}`; notice.close(); };
        } catch {}
    };
    if ('serviceWorker' in navigator) navigator.serviceWorker.ready.then((registration) => registration.showNotification('PrivateChat', options)).catch(fallback);
    else fallback();
}
async function refreshOnlinePresence() {
    if (presencePollRunning || !navigator.onLine) return;
    presencePollRunning = true;
    try {
        const { members = [] } = await api('/api/presence/heartbeat', { method: 'POST' });
        const current = new Map(members.map((member) => [String(member.id), member]));
        if (knownOnlineMembers && window.privateChatRealtimeEnabled === false) {
            for (const [id, member] of current) {
                if (knownOnlineMembers.has(id)) continue;
                const message = `${member.fullName} is online.`;
                if (document.hidden) showBrowserNotification(message, null, `privatechat-online-${id}`);
                else showPrivateChatToast(message);
            }
        }
        knownOnlineMembers = new Set(current.keys());
    } catch (error) {
        if (error.message !== 'Your session has expired.') console.warn('Could not refresh online status:', error.message);
    } finally {
        presencePollRunning = false;
    }
}
function startPresencePolling() {
    if (presencePollTimer) return;
    refreshOnlinePresence();
    presencePollTimer = window.setInterval(refreshOnlinePresence, 15000);
}
async function refreshUnreadNotifications(showPopups = true) {
    if (notificationPollRunning) return;
    if (!navigator.onLine) { setConnection(false, 'Offline'); return; }
    notificationPollRunning = true;
    try {
        if (!conversations.length) await api('/api/auth/me');
        for (const conversation of conversations) {
            const url = new URL(`/api/conversations/${encodeURIComponent(conversation.id)}/unread-count`, location.origin);
            const result = await api(url);
            const previous = unreadCounts[conversation.id] || 0;
            unreadCounts[conversation.id] = result.count;
            if (result.latest) unreadPreviews[conversation.id] = result.latest;
            else delete unreadPreviews[conversation.id];
            if (result.count > previous) {
                if (conversation.id === activeConversation?.id && !document.hidden) {
                    await loadHistory(conversation.id);
                    await markConversationRead(conversation.id);
                } else if (showPopups) {
                    const latest = result.latest;
                    if (latest) unreadPreviews[conversation.id] = latest;
                    const notice = latest ? `${latest.senderName}: ${latest.preview}` : 'You have a new message.';
                    showPrivateChatToast(notice, conversation.id);
                    if (document.hidden) showBrowserNotification(notice, conversation.id);
                }
            }
        }
        updateNotificationUI();
    } catch (error) {
        if (!socket.connected) setConnection(false, navigator.onLine ? 'Reconnecting…' : 'Offline');
        if (error.message !== 'Your session has expired.') console.warn('Could not refresh unread messages:', error.message);
    } finally {
        notificationPollRunning = false;
    }
}
function startUnreadPolling() {
    if (notificationPollTimer) return;
    refreshUnreadNotifications(true);
    notificationPollTimer = window.setInterval(() => refreshUnreadNotifications(true), 3000);
}
function stopUnreadPolling() {
    if (notificationPollTimer) window.clearInterval(notificationPollTimer);
    notificationPollTimer = null;
}
socket.on('connect', async () => {
    setConnection(true);
    stopUnreadPolling();
    refreshUnreadNotifications(true);
    showPrivateChatToast(socketConnectedBefore ? 'Connection restored.' : 'You are online.');
    socketConnectedBefore = true;
    if (activeConversation) { const current = activeConversation; try { const result = await new Promise((resolve, reject) => socket.timeout(5000).emit('conversation:join', current.id, (error, joined) => error ? reject(error) : resolve(joined))); if (result?.success) { await loadHistory(current.id); await markConversationRead(current.id); } else startUnreadPolling(); } catch { setConnection(false, 'Sync only'); startUnreadPolling(); } }
});
socket.on('member:online', () => {
    showPrivateChatToast('A member is online.');
    if (document.hidden) showBrowserNotification('A member is online.');
});
socket.on('disconnect', () => { setConnection(false, navigator.onLine ? 'Reconnecting…' : 'Offline'); startUnreadPolling(); });
socket.on('connect_error', (error) => { setConnection(false, navigator.onLine ? 'Reconnecting...' : 'Offline'); console.warn('Live chat connection failed; using message refresh fallback.', error.message); startUnreadPolling(); });
socket.on('message:new', (message) => {
    const conversation = conversations.find((item) => item.id === message.conversationId);
    if (conversation) conversation.latestMessage = message;
    const fromOtherMember = message.senderId !== window.privateChatUserId;
    const viewingConversation = message.conversationId === activeConversation?.id && !document.hidden;
    if (message.conversationId === activeConversation?.id) { appendMessage(message); messagesEl.scrollTop = messagesEl.scrollHeight; }
    if (viewingConversation && fromOtherMember) markConversationRead(message.conversationId).catch(() => {});
    if (fromOtherMember && conversation) {
        const preview = message.content?.trim() || (message.attachment ? 'Sent an attachment' : 'New message');
        const notice = `${message.senderName}: ${preview}`;
        unreadPreviews[message.conversationId] = { senderName: message.senderName, preview, createdAt: message.createdAt };
        showPrivateChatToast(notice, message.conversationId);
        if (document.hidden) showBrowserNotification(notice, message.conversationId);
    }
    if (!viewingConversation && fromOtherMember && conversation) {
        unreadCounts[message.conversationId] = (unreadCounts[message.conversationId] || 0) + 1;
    }
    conversations.sort((a, b) => new Date(b.latestMessage?.createdAt || 0) - new Date(a.latestMessage?.createdAt || 0));
    updateNotificationUI();
});
document.querySelector('#message-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const input = document.querySelector('#message-input'); const content = input.value.trim(); const button = document.querySelector('#send-message');
    if (selectedFile) { uploadSelectedFile(button, input); return; }
    if (!content || !activeConversation) return;
    if (pendingMessageText !== content) {
        pendingMessageId = crypto.randomUUID();
        pendingMessageText = content;
    }
    button.disabled = true;
    const conversationId = activeConversation.id;
    try {
        const result = await api(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messageId: pendingMessageId, content })
        });
        const conversation = conversations.find((item) => String(item.id) === String(conversationId));
        if (conversation) conversation.latestMessage = result.message;
        appendMessage(result.message);
        messagesEl.scrollTop = messagesEl.scrollHeight;
        input.value = '';
        pendingMessageId = null; pendingMessageText = null;
        document.querySelector('#send-error').classList.add('d-none');
        updateNotificationUI();
    } catch (error) {
        const el = document.querySelector('#send-error');
        el.textContent = `${error.message} Your text is still here; tap Send to retry.`;
        el.classList.remove('d-none');
    } finally { button.disabled = false; }
});

document.querySelector('#attach-file').addEventListener('click', () => document.querySelector('#file-input').click());
document.querySelector('#file-input').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file && file.size > MAX_UPLOAD_SIZE) {
        const error = document.querySelector('#send-error'); error.textContent = 'Files must be 1 MB (1,048,576 bytes) or smaller.'; error.classList.remove('d-none');
        setSelectedFile(null); return;
    }
    document.querySelector('#send-error').classList.add('d-none'); setSelectedFile(file || null);
});
document.querySelector('#cancel-file').addEventListener('click', () => setSelectedFile(null));

document.querySelector('#new-chat').addEventListener('click', async () => {
    try {
        const { users } = await api('/api/conversations/people');
        const options = document.querySelector('#people-options');
        const groupOption = `<label class="people-option ${users.length ? '' : 'people-option-disabled'}"><input type="radio" name="chatChoice" value="group" ${users.length ? '' : 'disabled'}><span><strong>All members</strong><small>${users.length ? 'Open the shared group conversation' : 'A group needs at least two active accounts.'}</small></span></label>`;
        options.innerHTML = groupOption + users.map((user) => `<label class="people-option"><input type="radio" name="chatChoice" value="${escapeHtml(user.id)}"><span><strong>${escapeHtml(user.fullName)}</strong><small>Private conversation</small></span></label>`).join('');
        document.querySelector('#create-chat-error').classList.add('d-none');
        bootstrap.Modal.getOrCreateInstance(document.querySelector('#new-chat-modal')).show();
    } catch (error) { const el = document.querySelector('#send-error'); el.textContent = error.message; el.classList.remove('d-none'); }
});
document.querySelector('#new-chat-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const choice = event.currentTarget.querySelector('input[name="chatChoice"]:checked'); const error = document.querySelector('#create-chat-error');
    if (!choice) { error.textContent = 'Choose a member or the group.'; error.classList.remove('d-none'); return; }
    try {
        const type = choice.value === 'group' ? 'group' : 'private';
        const { conversation: created } = await api('/api/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, memberIds: type === 'group' ? [] : [choice.value] }) });
        bootstrap.Modal.getInstance(document.querySelector('#new-chat-modal')).hide(); await loadConversations();
        const conversation = conversations.find((item) => String(item.id) === String(created.id));
        if (conversation) openConversation(conversation);
    } catch (err) {
        error.textContent = err.message; error.classList.remove('d-none');
    }
});
document.querySelector('#back-to-list').addEventListener('click', () => document.querySelector('.chat-shell').classList.remove('mobile-chat-open'));
async function removePushSubscription() {
    if (!('serviceWorker' in navigator)) return;
    try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager?.getSubscription();
        if (subscription) {
            await fetch('/api/push/subscriptions', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: subscription.endpoint })
            });
            await subscription.unsubscribe();
        }
    } catch {}
}

document.querySelector('#logout').addEventListener('click', async () => { try { await removePushSubscription(); await fetch('/api/auth/logout', { method: 'POST' }); } finally { socket.disconnect(); location.replace('/sign-out'); } });
const bell = document.querySelector('#notification-bell');
bell.addEventListener('click', () => { const menu = document.querySelector('#notification-menu'); const opening = menu.classList.contains('d-none'); menu.classList.toggle('d-none', !opening); bell.setAttribute('aria-expanded', String(opening)); });
document.addEventListener('click', (event) => { if (!event.target.closest('.notification-wrap')) { document.querySelector('#notification-menu').classList.add('d-none'); bell.setAttribute('aria-expanded', 'false'); } });
document.querySelector('#notification-items').addEventListener('click', (event) => { const button = event.target.closest('[data-notification-id]'); const conversation = conversations.find((item) => item.id === button?.dataset.notificationId); if (conversation) { document.querySelector('#notification-menu').classList.add('d-none'); openConversation(conversation); } });
document.querySelector('#mark-all-read').addEventListener('click', async () => { try { await Promise.all(conversations.filter((item) => unreadCounts[item.id]).map((item) => markConversationRead(item.id))); } catch (error) { const el = document.querySelector('#send-error'); el.textContent = error.message; el.classList.remove('d-none'); } });
function applicationServerKeyToBytes(value) {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

document.querySelector('#enable-browser-notifications').addEventListener('click', async () => {
    const note = document.querySelector('#notification-permission-note');
    if (!('Notification' in window)) { note.textContent = 'Desktop notifications are not supported by this browser.'; return; }
    if (Notification.permission === 'denied') { note.textContent = 'Notifications are blocked in browser settings.'; return; }
    try {
        const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission !== 'granted') { note.textContent = 'Browser notifications were not enabled.'; return; }
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) { note.textContent = 'This browser supports alerts only while PrivateChat is open.'; return; }
        const { publicKey } = await api('/api/push/public-key');
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKeyToBytes(publicKey)
        });
        await api('/api/push/subscriptions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscription.toJSON())
        });
        note.textContent = 'Browser and background notifications are enabled.';
    } catch (error) {
        note.textContent = error.message || 'Could not enable notifications on this device.';
    }
});
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        refreshOnlinePresence();
        if (!socket.connected) refreshUnreadNotifications(true);
    }
});
window.addEventListener('offline', () => { setConnection(false, 'Offline'); startUnreadPolling(); });
window.addEventListener('online', () => {
    setConnection(false, 'Reconnecting…');
    startUnreadPolling();
    refreshUnreadNotifications(true);
    refreshOnlinePresence();
    if (window.privateChatRealtimeEnabled !== false && !socket.connected) socket.connect();
});
api('/api/auth/me').then(async ({ user }) => {
    window.privateChatUserId = user.id;
    startPresencePolling();
    await loadConversations();
    if (!socket.connected) startUnreadPolling();
    const requestedConversation = new URLSearchParams(location.search).get('conversation');
    const selected = conversations.find((item) => item.id === requestedConversation);
    if (selected) openConversation(selected);
}).catch(() => location.replace('/login'));
