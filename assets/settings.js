export const PRESETS = {
  highest: { resolution: 0, factor: .95, fps: 0, audioBitrate: 256 },
  high: { resolution: 1920, factor: .75, fps: 0, audioBitrate: 192 },
  normal: { resolution: 1280, factor: .55, fps: 30, audioBitrate: 128 },
  low: { resolution: 854, factor: .35, fps: 24, audioBitrate: 96 },
  lowest: { resolution: 640, factor: .20, fps: 15, audioBitrate: 64 },
};

export const FORMATS = {
  mp4: { label: 'MP4', mime: 'video/mp4', codecs: ['avc','hevc','av1','vp9','vp8'] },
  m4v: { label: 'M4V', mime: 'video/mp4', codecs: ['avc','hevc','av1','vp9','vp8'] },
  mov: { label: 'MOV', mime: 'video/quicktime', codecs: ['avc','hevc','av1','vp9','vp8'] },
  mkv: { label: 'MKV', mime: 'video/x-matroska', codecs: ['avc','hevc','av1','vp9','vp8'] },
  webm: { label: 'WebM', mime: 'video/webm', codecs: ['vp9','vp8','av1'] },
  ts: { label: 'TS', mime: 'video/mp2t', codecs: ['avc','hevc'] },
};
export const CODEC_LABELS = { avc: 'H.264', hevc: 'H.265 / HEVC', av1: 'AV1', vp9: 'VP9', vp8: 'VP8（速度重視）' };

export function defaultFormat(name, mime = '') {
  const ext = name.split('.').pop()?.toLowerCase();
  if (name.includes('.') && Object.hasOwn(FORMATS, ext)) return ext;
  if (['mts','m2ts','m2t'].includes(ext)) return 'ts';
  const type = mime.split(';')[0].toLowerCase();
  return Object.keys(FORMATS).find(key => FORMATS[key].mime === type) || 'mp4';
}

export function automaticBitrate(info, sourceBytes, resolution, fps, factor) {
  const d = dimensions(info.width, info.height, resolution);
  const pixels = (d.width || info.width) * (d.height || info.height);
  const originalPixels = Math.max(1, info.width * info.height);
  const sourceFPS = info.fps > 0 ? info.fps : 30;
  const frameRatio = fps ? fps / sourceFPS : 1;
  const sourceRate = Math.max(.1, sourceBytes * 8 / info.duration / 1e6 - (info.hasAudio ? .128 : 0));
  const rate = sourceRate * factor * Math.pow(pixels / originalPixels, .75) * Math.pow(frameRatio, .7);
  return Math.max(.1, Math.min(100, Math.round(rate * 1000) / 1000));
}

export function estimatedOutputBytes(seconds, videoMbps, audioKbps) {
  return Math.ceil(estimateBytes(seconds, videoMbps, audioKbps) / .96);
}

export function dimensions(width, height, limit) {
  if (!limit || !width || !height) return {};
  const shortLimit = Math.round(limit * 9 / 16);
  const scale = Math.min(1, limit / Math.max(width, height), shortLimit / Math.min(width, height));
  if (scale === 1) return {};
  const even = n => Math.max(2, Math.floor(n / 2) * 2);
  return { width: even(width * scale), height: even(height * scale), fit: 'contain' };
}

export function validRange(start, end, duration) {
  return [start, end, duration].every(Number.isFinite) && start >= 0 && end > start && end <= duration;
}

export function estimateBytes(seconds, videoMbps, audioKbps) {
  return Math.ceil(seconds * (videoMbps * 1e6 + audioKbps * 1000) / 8);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KiB';
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' MiB';
  return (bytes / 1024 ** 3).toFixed(2) + ' GiB';
}

export function outputName(name, format, mode) {
  return (name.replace(/\.[^.]+$/, '') || 'video') + (mode === 'trim' ? '-edited.' : '-compressed.') + format;
}

export function targetBitrate(targetMiB, seconds, audioKbps) {
  if (![targetMiB, seconds, audioKbps].every(Number.isFinite) || targetMiB < .01 || targetMiB > 1048576 || seconds <= 0 || audioKbps < 0) return NaN;
  const rate = (targetMiB * 1024 ** 2 * 8 * .96 / seconds - audioKbps * 1000) / 1e6;
  return rate >= .1 && rate <= 100 ? Math.floor(rate * 1e6) / 1e6 : NaN;
}
export function clock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const n = Math.floor(seconds), minutes = Math.floor(n / 60), tail = String(n % 60).padStart(2, '0');
  return minutes < 60 ? minutes + ':' + tail : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + tail;
}

export function videoCodec(format, codec = 'auto') {
  if (!Object.hasOwn(FORMATS, format)) throw new Error('出力形式が正しくない。');
  if (codec === 'auto') return undefined;
  if (!FORMATS[format].codecs.includes(codec)) throw new Error('出力形式とコーデックの組み合わせが正しくない。');
  return codec;
}

export function fileFormat(format) {
  if (!Object.hasOwn(FORMATS, format)) throw new Error('出力形式が正しくない。');
  return format;
}

// Avoid disk setup for small jobs; keep large/uncertain jobs streaming.
export function preferMemory(sourceBytes, settings, hasAudio) {
  const limit = 8 * 1024 ** 2;
  return settings.mode === 'compress' && sourceBytes <= limit &&
    estimateBytes(settings.end - settings.start, settings.bitrate,
      settings.mute || !hasAudio ? 0 : settings.audioBitrate) <= limit;
}
