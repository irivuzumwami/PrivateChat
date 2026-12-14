const installButton = document.querySelector('#install-app');
const installHelp = document.querySelector('#install-help');
let installPrompt = null;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/service-worker.js', { scope: '/' }).catch(() => {
            if (installHelp) installHelp.textContent = 'App installation needs a secure HTTPS connection.';
        });
    });
}

const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if (installHelp && isAppleMobile && !isStandalone) {
    installHelp.textContent = 'On iPhone or iPad, tap Share, then Add to Home Screen.';
    installHelp.classList.remove('d-none');
}

if (isStandalone) {
    installButton?.classList.add('d-none');
}

window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    installButton?.classList.remove('d-none');
    if (installHelp && !isAppleMobile) {
        installHelp.textContent = 'Install the PrivateChat app on this device.';
        installHelp.classList.remove('d-none');
    }
});

installButton?.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null;
    installButton.classList.add('d-none');
});

window.addEventListener('appinstalled', () => {
    installButton?.classList.add('d-none');
    if (installHelp) installHelp.textContent = 'PrivateChat is installed on this device.';
});
