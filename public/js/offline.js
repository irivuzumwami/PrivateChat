const retryButton = document.querySelector('#retry-connection');
const retryStatus = document.querySelector('#retry-status');

retryButton?.addEventListener('click', async () => {
    retryButton.disabled = true;
    retryButton.textContent = 'Checking connection…';
    retryStatus.textContent = '';

    try {
        const response = await fetch('/login', { cache: 'no-store', headers: { Accept: 'text/html' } });
        if (response.ok) {
            location.reload();
            return;
        }
        retryStatus.textContent = response.status === 503
            ? 'PrivateChat is responding but temporarily unavailable. Try again shortly.'
            : `PrivateChat could not open (server response ${response.status}). Try again shortly.`;
    } catch {
        retryStatus.textContent = 'The server is still unreachable. Check your connection or deployment status, then retry.';
    } finally {
        retryButton.disabled = false;
        retryButton.textContent = 'Try again';
    }
});
