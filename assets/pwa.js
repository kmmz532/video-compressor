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
    configureStorage(reg);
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

function configureStorage(reg) {
  if (!('caches' in window)) return;
  const dialog = document.getElementById('storage-dialog');
  const button = document.getElementById('storage-app');
  const checkbox = document.getElementById('cache-compat');
  const status = document.getElementById('storage-status');
  const cacheName = 'video-compressor:' + reg.scope + ':compat-0.12.10';
  async function refresh() {
    checkbox.checked = await caches.has(cacheName);
    status.textContent = '';
  }
  button.hidden = false;
  button.addEventListener('click', async () => {
    if (button.disabled || dialog.open) return;
    button.disabled = true;
    try { await refresh(); }
    catch { status.textContent = 'ストレージを確認できない。'; }
    finally { button.disabled = false; }
    if (!dialog.open) dialog.showModal();
  });
  document.getElementById('storage-close').addEventListener('click', () => dialog.close());
  checkbox.addEventListener('change', async () => {
    checkbox.disabled = true;
    try {
      if (checkbox.checked) {
        await caches.open(cacheName);
        status.textContent = '次回使用時に保存する。';
      } else {
        await caches.delete(cacheName);
        status.textContent = '互換キャッシュを削除した。';
      }
    } catch {
      checkbox.checked = await caches.has(cacheName).catch(()=>false);
      status.textContent = 'ストレージ設定を変更できない。';
    } finally { checkbox.disabled = false; }
  });
}
