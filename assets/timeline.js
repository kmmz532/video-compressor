function eventOnce(video, name, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener(name, success);
      video.removeEventListener('error', failure);
      signal.removeEventListener('abort', abort);
    };
    const success = () => { cleanup(); resolve(); };
    const failure = () => { cleanup(); reject(new Error('Video preview unavailable')); };
    const abort = () => { cleanup(); reject(new DOMException('Aborted', 'AbortError')); };
    if (signal.aborted) return abort();
    video.addEventListener(name, success, { once: true });
    video.addEventListener('error', failure, { once: true });
    signal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(failure, 8000);
  });
}
export async function renderThumbnails(file, canvas, duration, signal) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const ctx = canvas.getContext('2d', { alpha: false });
  const count = 8, cell = canvas.width / count;
  ctx.fillStyle = '#202633';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const url = URL.createObjectURL(file);
  try {
    const loaded = eventOnce(video, 'loadeddata', signal);
    video.src = url;
    await loaded;
    const limit = Math.min(duration, video.duration);
    if (!Number.isFinite(limit) || limit <= 0 || !video.videoWidth || !video.videoHeight) throw new Error('No video frames');
    const ratio = Math.max(cell / video.videoWidth, canvas.height / video.videoHeight);
    const w = video.videoWidth * ratio, h = video.videoHeight * ratio;
    for (let i = 0; i < count; i++) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      const time = (i + .5) / count * limit;
      if (Math.abs(video.currentTime - time) > .001) {
        const seeked = eventOnce(video, 'seeked', signal);
        video.currentTime = time;
        await seeked;
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(i * cell, 0, cell, canvas.height);
      ctx.clip();
      ctx.drawImage(video, i * cell + (cell-w)/2, (canvas.height-h)/2, w, h);
      ctx.restore();
    }
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
