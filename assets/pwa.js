const install = document.getElementById('install-app');
const update = document.getElementById('update-app');
let promptEvent;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  install.hidden = false;
});
install.addEventListener('click', async () => {
  if (!promptEvent) return;
  const event = promptEvent;
  promptEvent = null;
  install.hidden = true;
  await event.prompt();
});
window.addEventListener('appinstalled', () => { install.hidden = true; promptEvent = null; });
if ('serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('./sw.js').then(reg => {
    const showUpdate = () => { update.hidden = !reg.waiting; };
    showUpdate();
    reg.addEventListener('updatefound', () => {
      reg.installing?.addEventListener('statechange', showUpdate);
    });
    let reload = false;
    update.addEventListener('click', () => {
      if (!reg.waiting) return;
      if (!document.getElementById('editor').hidden && !confirm('現在の動画と編集内容を閉じて更新するか？')) return;
      reload = true;
      reg.waiting.postMessage('SKIP_WAITING');
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reload) location.reload(); });
    reg.update().catch(() => {});
  }).catch(error => console.warn('PWA registration failed', error));
}
