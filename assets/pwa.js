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
  const usage = document.getElementById('compat-usage');
  // Published uncompressed ESM asset sizes for the pinned version.
  // https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/?meta
  const sizes = new Map([
    ['https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.js',111804],
    ['https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm',32232419],
  ]);
  const total = [...sizes.values()].reduce((sum,size)=>sum+size,0);
  const mib = bytes => bytes ? (bytes / 1024 ** 2).toFixed(2) + ' MiB' : '0 B';
  let pending, snapshot, changing = false;
  async function readStorage() {
    const enabled = await caches.has(cacheName);
    const urls = enabled ? new Set((await (await caches.open(cacheName)).keys()).map(req=>req.url)) : new Set();
    const stored = [...sizes].reduce((sum,[url,size])=>sum+(urls.has(url)?size:0),0);
    return {enabled,stored};
  }
  function showSnapshot(value) {
    snapshot = value;
    checkbox.checked = value.enabled;
    usage.textContent = '保存済み（概算）: ' + mib(value.stored) + ' / ' + mib(total);
  }
  function refresh() {
    if (pending) return pending;
    checkbox.disabled = true;
    // Cache metadata may be delayed by the browser. Bound the wait; never read WASM bodies.
    let timer;
    pending = Promise.race([
      readStorage(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Cache lookup timed out')),2000);}),
    ]).then(value=>{
      showSnapshot(value);
      status.textContent = '';
    }).catch(()=>{
      if (!snapshot) usage.textContent = '保存済み容量: 不明 / ' + mib(total);
      status.textContent = '保存状況を確認できない。開き直して再確認できる。';
      snapshot = null;
    }).finally(()=>{
      clearTimeout(timer);
      pending = null;
      checkbox.disabled = changing || !snapshot;
    });
    return pending;
  }
  button.hidden = false;
  void refresh();
  button.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    if (!changing) void refresh();
  });
  document.getElementById('storage-close').addEventListener('click', () => dialog.close());
  checkbox.addEventListener('change', async () => {
    changing = true;
    checkbox.disabled = true;
    try {
      const enabled = checkbox.checked;
      if (enabled) await caches.open(cacheName);
      else await caches.delete(cacheName);
      // Enabling an empty cache or deleting it has a known immediate result.
      showSnapshot({enabled,stored:enabled ? snapshot?.stored ?? 0 : 0});
      status.textContent = enabled ? '次回使用時に保存する。' : '互換キャッシュを削除した。';
    } catch {
      if (snapshot) checkbox.checked = snapshot.enabled;
      status.textContent = 'ストレージ設定を変更できない。';
    } finally {
      changing = false;
      checkbox.disabled = !snapshot;
    }
  });
}
