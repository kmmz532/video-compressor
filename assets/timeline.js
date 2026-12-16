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


const clamp = (value,min,max) => Math.max(min,Math.min(max,value));

export function normalizeTrim(start,end,duration) {
  const gap = Math.min(.001,duration);
  const a = clamp(Number.isFinite(start)?start:0,0,duration-gap);
  const b = clamp(Number.isFinite(end)?end:duration,a+gap,duration);
  return {start:a,end:b,gap};
}

export function adjustTrimBoundary(start,end,duration,side,value) {
  const r = normalizeTrim(start,end,duration);
  if (!Number.isFinite(value)) return r;
  if (side === 'start') r.start = clamp(value,0,r.end-r.gap);
  else r.end = clamp(value,r.start+r.gap,duration);
  return r;
}

export function bindTrimHandle(handle,timeline,side,getRange,onChange,onStart) {
  let drag;
  handle.addEventListener('pointerdown', event => {
    if (handle.disabled || !event.isPrimary || event.button !== 0) return;
    const range = getRange(), rect = timeline.getBoundingClientRect();
    if (!range || !rect.width) return;
    event.preventDefault();
    handle.focus({preventScroll:true});
    onStart();
    // Preserve the grab offset so the boundary does not jump when grabbed off-center.
    drag = {id:event.pointerId,offset:event.clientX-(rect.left+rect.width*range[side]/range.duration)};
    handle.setPointerCapture(event.pointerId);
  });
  function move(event) {
    if (drag?.id !== event.pointerId || handle.disabled) return;
    const range = getRange(), rect = timeline.getBoundingClientRect();
    if (range && rect.width) onChange((event.clientX-drag.offset-rect.left)/rect.width*range.duration);
  }
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',event => {
    move(event);
    if (drag?.id === event.pointerId) drag = null;
  });
  for (const name of ['pointercancel','lostpointercapture']) handle.addEventListener(name,event=>{
    if (drag?.id === event.pointerId) drag = null;
  });
  handle.addEventListener('keydown',event=>{
    const r = getRange();
    if (!r || handle.disabled) return;
    const step = event.shiftKey?1:.1;
    let value = r[side];
    switch(event.key) {
      case 'ArrowLeft': case 'ArrowDown': value-=step; break;
      case 'ArrowRight': case 'ArrowUp': value+=step; break;
      case 'PageDown': value-=r.duration/10; break;
      case 'PageUp': value+=r.duration/10; break;
      case 'Home': value=0; break;
      case 'End': value=r.duration; break;
      default: return;
    }
    event.preventDefault();
    onStart();
    onChange(value);
  });
}
