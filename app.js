import { validRange, estimateBytes, formatBytes, outputName, targetBitrate, clock, fileFormat, FORMATS, CODEC_LABELS, defaultFormat, estimatedOutputBytes, availableCodecs, COMPAT_LIMIT, COMPAT_OUTPUT_LIMIT, automaticRates, conversionKey, calibratedEstimate, qualityPreset } from './assets/settings.js';
import { renderThumbnails } from './assets/timeline.js';

const $ = id => document.getElementById(id);
let file, info, worker, sourceUrl, resultUrl, tempName, resultTemp, started = 0;
let generation = 0, busy = false, thumbnailTask, thumbnailTimer, seekFrame, requestedSeek;
let thumbnailsReady = false, quality = 'auto', requestedAudio = 128;
let progressTimer, progressValue = null, progressStarted = 0;
let lastResult = null;
const nativeGroup = document.createElement('optgroup');
nativeGroup.label = '通常形式';
const compatGroup = document.createElement('optgroup');
compatGroup.label = '互換形式';
for (const [id,format] of Object.entries(FORMATS)) (format.compatibility?compatGroup:nativeGroup).append(new Option(format.label,id));
$('format').append(nativeGroup,compatGroup);
const trimIds = ['start','end','start-slider','end-slider','set-start','set-end','reset-trim','clear','seek'];
const removeTemp = async name => {
  if (!name || !navigator.storage?.getDirectory) return;
  try { await (await navigator.storage.getDirectory()).removeEntry(name); } catch {}
};

function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}

function stopWorker() {
  generation++;
  worker?.terminate();
  worker = null;
}

function releaseResult() {
  $('output-preview').removeAttribute('src');
  $('output-preview').load();
  $('download').removeAttribute('href');
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  void removeTemp(resultTemp);
  resultTemp = null;
  lastResult = null;
  $('result').hidden = true;
}

function setBusy(value) {
  busy = value;
  $('controls').disabled = value;
  $('file').disabled = value;
  $('run').disabled = value || !info;
  $('run').hidden = value;
  for (const id of trimIds) $(id).disabled = value;
  $('progress-box').hidden = !value;
  if (!value) {
    clearInterval(progressTimer);
    progressTimer = null;
    update();
  }
}

function currentResult(s = settings()) {
  return !!lastResult && !!resultUrl && lastResult.key === conversionKey(s);
}

function updateActionLabel() {
  const same = !!info && currentResult();
  $('run').textContent = same
    ? ($('auto-download').checked ? 'もう一度ダウンロード' : '処理結果を表示')
    : ($('mode').value === 'compress' ? '動画を圧縮' : '動画を切り取り・変換') + ($('auto-download').checked ? 'してダウンロード' : '');
}

function revealResult() {
  $('result').hidden = false;
  $('result-heading').focus({preventScroll:true});
  $('result').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  if ($('auto-download').checked) $('download').click();
}

function updateProgressTime() {
  const now = performance.now();
  let text = '経過 ' + clock((now-started)/1000);
  if (progressValue !== null && progressValue > .05 && progressValue < .99 && now-progressStarted >= 2000) {
    const remaining = (now-progressStarted)/1000 * (1-progressValue)/progressValue;
    if (Number.isFinite(remaining)) text += ' · 残り約 ' + clock(Math.ceil(remaining));
  }
  $('progress-time').textContent = text;
}

function showProgress(value) {
  if (!Number.isFinite(value)) return;
  if (progressValue === null) progressStarted = performance.now();
  progressValue = Math.max(progressValue ?? 0, Math.min(1, Math.max(0,value)));
  $('progress').value = progressValue;
  $('progress-percent').textContent = Math.floor(progressValue*100) + '%';
  $('progress-text').textContent = progressValue >= 1 ? '仕上げ中…' : '処理中…';
  updateProgressTime();
}

function settings() {
  const start = $('start').valueAsNumber, end = $('end').valueAsNumber;
  const target = $('rate-mode').value === 'size' ? $('target-size').valueAsNumber : null;
  const hasAudio = info?.hasAudio && !$('mute').checked;
  const auto = $('rate-mode').value === 'auto' && info;
  const rates = auto ? automaticRates(info, file.size, +$('resolution').value, +$('fps').value, qualityPreset(quality, info, file.size).factor, hasAudio ? requestedAudio : 0) : null;
  const audioBitrate = rates && hasAudio ? rates.audioBitrate : +$('audio-bitrate').value;
  const bitrate = rates ? rates.bitrate : target !== null ? targetBitrate(target, end-start, hasAudio ? audioBitrate : 0) : $('bitrate').valueAsNumber;
  return {
    start, end,
    mode: $('mode').value, format: $('format').value, codec: $('codec').value,
    acceleration: $('acceleration').value,
    resolution: +$('resolution').value, fps: +$('fps').value,
    bitrate, audioBitrate, target,
    mute: $('mute').checked, strip: $('strip').checked,
  };
}

function update() {
  if (!info) return;
  const s = settings();
  const valid = validRange(s.start, s.end, info.duration);
  $('compression').hidden = s.mode !== 'compress';
  for (const el of $('compression').querySelectorAll('input,select')) el.disabled = s.mode !== 'compress' || busy;
  const targetMode = $('rate-mode').value === 'size';
  const auto = $('rate-mode').value === 'auto';
  $('quality-row').hidden = s.mode !== 'compress';
  $('preset').disabled = busy || s.mode !== 'compress';
  $('mute-row').hidden = !info.hasAudio;
  if (auto) {
    $('bitrate').value = Number.isFinite(s.bitrate) ? s.bitrate : '';
    if (!s.mute && info.hasAudio) $('audio-bitrate').value = s.audioBitrate;
  }
  $('bitrate-setting').hidden = targetMode;
  $('target-setting').hidden = !targetMode;
  $('bitrate').disabled = busy || s.mode !== 'compress' || targetMode || auto;
  $('target-size').disabled = busy || s.mode !== 'compress' || !targetMode;
  $('seek').disabled = busy || $('preview').readyState < 1;
  $('mute').disabled = !info.hasAudio || busy;
  $('audio-setting').hidden = s.mute || !info.hasAudio;
  $('audio-bitrate').disabled = busy || s.mode !== 'compress' || s.mute || !info.hasAudio;
  $('set-start').disabled = $('set-end').disabled = busy || $('preview').readyState < 1;
  $('run').disabled = busy || !valid || (s.mode === 'compress' && (!Number.isFinite(s.bitrate) || s.bitrate < .1 || s.bitrate > 100));
  updateActionLabel();
  $('clip-info').textContent = valid ? '切り取り後: ' + (s.end - s.start).toFixed(2) + ' 秒' : '開始・終了時刻を確認してほしい。';
  if (valid) {
    $('selection').style.left = (100 * s.start / info.duration) + '%';
    $('selection').style.width = (100 * (s.end - s.start) / info.duration) + '%';
  } else $('selection').style.width = '0';
  const bytes = valid && s.mode === 'compress' && Number.isFinite(s.bitrate) && s.bitrate >= .1 && s.bitrate <= 100
    ? estimatedOutputBytes(s.end-s.start,s.bitrate,s.mute || !info.hasAudio ? 0 : s.audioBitrate) : null;
  const compat = info.compatibility || FORMATS[s.format].compatibility;
  $('acceleration-setting').hidden = !!compat;
  $('acceleration').disabled = busy || !!compat;
  const oversized = compat && (file.size > COMPAT_LIMIT || (bytes !== null && bytes > COMPAT_OUTPUT_LIMIT));
  $('compat-note').hidden = !compat;
  $('compat-note').textContent = oversized ? '互換処理の容量上限を超えている' : '互換処理 · 通常より時間がかかる場合がある';
  if (oversized) $('run').disabled = true;
  const same = currentResult(s);
  $('result-heading').textContent = same ? '処理結果' : '前回の処理結果';
  const prediction = bytes === null ? null : calibratedEstimate(bytes,conversionKey(s),lastResult);
  const displayBytes = same ? lastResult.bytes : prediction?.bytes;
  const measured = same || prediction?.measured;
  $('estimate-label').textContent = measured ? '処理後の容量' : '推定容量';
  $('estimate').textContent = !valid ? '範囲を確認'
    : displayBytes != null ? formatBytes(file.size) + ' → ' + (measured ? '' : '約 ') + formatBytes(displayBytes) + '（' + Math.abs(Math.round((1-displayBytes/file.size)*100)) + '% ' + (displayBytes <= file.size ? '削減' : '増加') + '）' + (targetMode && !measured ? ' · ' + s.bitrate.toFixed(2) + ' Mbps' : '')
    : s.mode !== 'compress' ? '再圧縮の有無により変動'
    : auto ? 'これ以上の圧縮は困難' : '指定容量が対応範囲外';
  if(same && !busy) $('run').disabled = false;
}

function setRange(start, end) {
  $('start').value = $('start-slider').value = start;
  $('end').value = $('end-slider').value = end;
  update();
}

function stopThumbnails() {
  clearTimeout(thumbnailTimer);
  thumbnailTimer = null;
  thumbnailTask?.abort();
  thumbnailTask = null;
}
function startThumbnails() {
  if (!file || !info || busy || thumbnailsReady || thumbnailTask || thumbnailTimer) return;
  thumbnailTimer = setTimeout(() => {
    thumbnailTimer = null;
    if (!file || !info || busy || thumbnailTask) return;
    const task = new AbortController();
    thumbnailTask = task;
    renderThumbnails(file, $('thumbnails'), info.duration, task.signal)
      .catch(() => {})
      .finally(() => {
        if (!task.signal.aborted) thumbnailsReady = true;
        if (thumbnailTask === task) thumbnailTask = null;
      });
  }, 450);
}
function updatePlayhead() {
  if (!info) return;
  const time = Math.min(info.duration, $('preview').currentTime || 0);
  $('seek').value = time;
  $('playhead').style.left = (100 * time / info.duration) + '%';
  $('timeline-time').textContent = clock(time);
}
function clearSource() {
  cancelAnimationFrame(seekFrame);
  seekFrame = null;
  requestedSeek = null;
  stopThumbnails();
  thumbnailsReady = false;
  $('thumbnails').getContext('2d').clearRect(0,0,$('thumbnails').width,$('thumbnails').height);
  stopWorker();
  releaseResult();
  $('preview').removeAttribute('src');
  $('preview').load();
  if (sourceUrl) URL.revokeObjectURL(sourceUrl);
  sourceUrl = null;
  file = info = null;
  $('file').value = '';
  $('editor').hidden = true;
  $('drop').hidden = false;
  $('drop').after($('status'));
  setBusy(false);
}

function launch(data, handler) {
  if (!worker) {
    worker = new Worker(new URL('./assets/media-worker.js', import.meta.url), { type: 'module' });
    data.file = file;
  }
  const id = ++generation;
  worker.onmessage = e => { if (id === generation) handler(e.data); };
  worker.onerror = () => { if (id === generation) handler({ type: 'error', message: '動画処理を開始できない。ネット接続またはブラウザの対応状況を確認してほしい。' }); };
  worker.postMessage(data);
}

function seekPreview(time) {
  requestedSeek = time;
  if (seekFrame != null) return;
  seekFrame = requestAnimationFrame(() => {
    seekFrame = null;
    if (!busy && $('preview').readyState >= 1) $('preview').currentTime = requestedSeek;
  });
}

function openFile(selected) {
  if (!selected || busy) return;
  clearSource();
  file = selected;
  status('動画情報を読み込み中…');
  launch({ type: 'inspect', file }, message => {
    if (message.type === 'error') {
      stopWorker(); status(message.message, true); return;
    }
    if (message.type !== 'metadata') return;
    info = message.info;
    $('source-info').textContent = file.name + ' · ' + formatBytes(file.size) + ' · ' + info.width + ' × ' + info.height + ' · ' + info.duration.toFixed(2) + ' 秒';
    for (const id of ['start','end','start-slider','end-slider']) $(id).max = info.duration;
    $('mute').checked = false;
    $('mode').value = 'compress';
    $('format').value = defaultFormat(file.name, file.type);
    $('codec').value = 'auto';
    $('acceleration').value = 'no-preference';
    updateCodecs();
    const ext = file.name.split('.').pop().toLowerCase();
    $('format-note').hidden = ext === $('format').value || !file.name.includes('.');
    $('format-note').textContent = '元の拡張子では出力できないため ' + FORMATS[$('format').value].label + ' を選択した。';
    $('advanced').open = false;
    applyPreset('auto');
    $('preview-note').hidden = true;
    sourceUrl = URL.createObjectURL(file);
    $('preview').src = sourceUrl;
    $('editor').hidden = false;
    $('drop').hidden = true;
    $('action-status').append($('status'));
    $('seek').max = info.duration;
    $('timeline-end').textContent = clock(info.duration);
    setRange(0, info.duration);
    updatePlayhead();
    startThumbnails();
    status('');
  });
}

$('file').addEventListener('change', e => openFile(e.target.files[0]));
$('drop').addEventListener('dragover', e => { e.preventDefault(); if (!busy) $('drop').classList.add('drag'); });
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('drag'));
$('drop').addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('drag'); openFile(e.dataTransfer.files[0]); });
$('clear').onclick = () => { clearSource(); status(''); $('file').focus(); };
$('preview').addEventListener('error', () => { $('preview-note').hidden = !sourceUrl; update(); });
$('preview').addEventListener('loadedmetadata', update);
$('preview').addEventListener('timeupdate', updatePlayhead);
$('seek').addEventListener('input', () => {
  if (!busy && $('preview').readyState >= 1) {
    seekPreview(+$('seek').value);
  }
});
$('reset-trim').onclick = () => setRange(0, info.duration);
$('set-start').onclick = () => setRange(Math.min($('preview').currentTime, Math.max(0, +$('end').value - .001)), +$('end').value);
$('set-end').onclick = () => setRange(+$('start').value, Math.min(info.duration, Math.max(+$('start').value + .001, $('preview').currentTime)));
for (const id of ['start','end']) $(id).addEventListener('input', () => { $(id + '-slider').value = $(id).value; update(); });
for (const id of ['start','end']) $(id+'-slider').addEventListener('input', () => {
  const start = id === 'start' ? Math.min(+$(id+'-slider').value, Math.max(0, +$('end').value - .001)) : +$('start').value;
  const end = id === 'end' ? Math.max(+$(id+'-slider').value, Math.min(info.duration, +$('start').value + .001)) : +$('end').value;
  setRange(start,end);
  if ($('preview').readyState >= 1) seekPreview(id === 'start' ? start : end);
});
function updateCodecs() {
  const old = $('codec').value;
  const codecs = availableCodecs($('format').value, info?.compatibility || FORMATS[$('format').value].compatibility);
  $('codec').replaceChildren(new Option('自動','auto'), ...codecs.map(codec => new Option(CODEC_LABELS[codec], codec)));
  if (codecs.includes(old)) $('codec').value = old;
}
function applyPreset(name) {
  if (!info || !file) return;
  const preset = qualityPreset(name, info, file.size);
  if (!preset) return;
  quality = name;
  $('preset').value = name;
  $('rate-mode').value = 'auto';
  $('codec').value = 'auto';
  $('resolution').value = preset.resolution;
  $('fps').value = preset.fps && info?.fps > 0 && info.fps <= preset.fps ? 0 : preset.fps;
  requestedAudio = preset.audioBitrate;
  $('audio-bitrate').value = requestedAudio;
  update();
}
$('preset').addEventListener('change', () => applyPreset($('preset').value));
for (const id of ['resolution','bitrate','fps','audio-bitrate','rate-mode','target-size','codec']) $(id).addEventListener('input', () => {
  if (id === 'audio-bitrate') requestedAudio = +$('audio-bitrate').value;
  $('preset').value = 'custom'; update();
});
$('format').addEventListener('change', () => { updateCodecs(); $('format-note').hidden = true; update(); });
for (const id of ['mode','mute','strip','acceleration']) $(id).addEventListener('change', update);
$('auto-download').addEventListener('change', updateActionLabel);

$('settings').addEventListener('submit', event => {
  event.preventDefault();
  if (busy || !file || !info || $('run').disabled) return;
  const s = settings();
  if (!validRange(s.start,s.end,info.duration)) return;
  if (currentResult(s)) { revealResult(); return; }
  releaseResult();
  stopThumbnails();
  $('preview').pause();
  setBusy(true);
  status('');
  $('progress').removeAttribute('value');
  $('progress-text').textContent = '処理の準備中…';
  $('progress-percent').textContent = '';
  progressValue = null;
  progressStarted = 0;
  started = performance.now();
  updateProgressTime();
  progressTimer = setInterval(updateProgressTime, 500);
  tempName = 'video-compressor-' + crypto.randomUUID() + '.' + fileFormat(s.format);
  launch({ type: 'convert', settings: s, tempName }, message => {
    if (message.type === 'progress') {
      showProgress(message.value);
      return;
    }
    if (message.type !== 'error' && message.type !== 'done') return;
    if (message.type === 'error') {
      stopWorker();
      void removeTemp(tempName);
      status(message.message, true);
    } else {
      const blob = message.blob.type === message.mime ? message.blob : message.blob.slice(0, message.blob.size, message.mime);
      resultTemp = message.tempName;
      resultUrl = URL.createObjectURL(blob);
      lastResult = {key:conversionKey(s),bytes:blob.size};
      $('download').href = resultUrl;
      $('download').download = outputName(file.name,fileFormat(s.format),s.mode);
      $('output-preview').src = resultUrl;
      const reduction = (1 - blob.size / file.size) * 100;
      $('result-info').textContent = formatBytes(file.size) + ' → ' + formatBytes(blob.size) + ' · ' + (reduction >= 0 ? reduction.toFixed(1) + '% 削減' : (-reduction).toFixed(1) + '% 増加') + ' · ' + ((performance.now()-started)/1000).toFixed(1) + ' 秒';
      $('target-result').hidden = s.mode !== 'compress' || s.target === null;
      if (!$('target-result').hidden) {
        const targetBytes = s.target * 1024 ** 2;
        $('target-result').textContent = '目標: ' + formatBytes(targetBytes) + (blob.size <= targetBytes ? ' · 目標以内' : ' · ' + formatBytes(blob.size-targetBytes) + ' 超過');
      }
      $('result').hidden = false;
      console.info('Video conversion metrics', { ...message.metrics, totalMs: performance.now()-started, inputBytes: file.size, outputBytes: blob.size, estimatedBytes: s.mode === 'compress' ? estimatedOutputBytes(s.end-s.start,s.bitrate,s.mute || !info.hasAudio ? 0 : s.audioBitrate) : null });
      status('');
    }
    tempName = null;
    setBusy(false);
    if (message.type === 'done') {
      revealResult();
    }
    startThumbnails();
  });
});

$('cancel').onclick = () => {
  stopWorker();
  void removeTemp(tempName);
  tempName = null;
  setBusy(false);
  status('処理をキャンセルした。');
  startThumbnails();
};
window.addEventListener('pagehide', e => {
  if (e.persisted) return;
  clearInterval(progressTimer);
  stopThumbnails();
  stopWorker();
  void removeTemp(tempName);
  void removeTemp(resultTemp);
});
if (!window.isSecureContext || !('Worker' in window)) status('HTTPSとWeb Workerに対応したブラウザが必要である。', true);
