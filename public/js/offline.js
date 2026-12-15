const retryButton = document.querySelector('#retry-connection');
const retryStatus = document.querySelector('#retry-status');
let retryInProgress = false;

async function retryConnection() {
    if (retryInProgress) return;
    retryInProgress = true;
    if (retryButton) {
        retryButton.disabled = true;
        retryButton.textContent = 'Checking connection…';
    }
    retryStatus.textContent = '';

    try {
        const response = await fetch('/login', { cache: 'no-store', headers: { Accept: 'text/html' } });
        if (response.ok || response.redirected) {
            // This screen is /offline.html. Reloading it only reloads this cached
            // screen again; leave it and navigate to the page we just confirmed.
            location.replace('/login');
            return;
        }
        retryStatus.textContent = response.status === 503
            ? 'PrivateChat is responding but temporarily unavailable. Try again shortly.'
            : `PrivateChat could not open (server response ${response.status}). Try again shortly.`;
    } catch {
        retryStatus.textContent = 'The server is still unreachable. Check your connection or deployment status, then retry.';
    } finally {
        retryInProgress = false;
        if (retryButton) {
            retryButton.disabled = false;
            retryButton.textContent = 'Try again';
        }
    }
}

retryButton?.addEventListener('click', retryConnection);
// Recover automatically after brief Wi-Fi, mobile-data, or deployment interruptions.
window.addEventListener('online', retryConnection);
window.setInterval(retryConnection, 12000);
