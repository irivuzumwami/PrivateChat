const installButton = document.querySelector('#install-app');
const installHelp = document.querySelector('#install-help');
let installPrompt = null;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/service-worker.js', { scope: '/', updateViaCache: 'none' })
            .then((registration) => registration.update())
            .catch(() => {
                if (installHelp) installHelp.textContent = 'App installation needs a secure HTTPS connection.';
            });
    });
}

const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isSignedInPage = document.body.classList.contains('chat-page') || document.body.classList.contains('dashboard-page');

function showInstallHelp(message) {
    if (!installHelp) return;
    installHelp.textContent = message;
    installHelp.classList.remove('d-none');
}

if (!isStandalone && (isSignedInPage || installButton)) {
    installButton?.classList.remove('d-none');
}

if (!isStandalone && isAppleMobile) {
    installButton?.classList.remove('d-none');
    showInstallHelp('On iPhone or iPad, tap Share, then Add to Home Screen.');
}

if (isStandalone) {
    installButton?.classList.add('d-none');
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton?.classList.remove('d-none');
    if (installHelp && !isAppleMobile) {
        showInstallHelp('Install the PrivateChat app on this device.');
    }
});

installButton?.addEventListener('click', async () => {
    if (!installPrompt) {
        showInstallHelp(isAppleMobile
            ? 'Tap Share in your browser, then choose Add to Home Screen.'
            : 'Open your browser menu and choose Install app or Add to Home screen.');
        return;
    }
    const prompt = installPrompt;
    installPrompt = null;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice?.outcome === 'dismissed') {
        showInstallHelp('You can install PrivateChat later from this button or your browser menu.');
    }
});

window.addEventListener('appinstalled', () => {
    installButton?.classList.add('d-none');
    if (installHelp) installHelp.textContent = 'PrivateChat is installed on this device.';
});
