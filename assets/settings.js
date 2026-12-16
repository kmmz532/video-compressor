export const PRESETS = {
  small: { resolution: 854, bitrate: 1, fps: 30, audioBitrate: 96 },
  balanced: { resolution: 1280, bitrate: 2.5, fps: 0, audioBitrate: 128 },
  high: { resolution: 1920, bitrate: 6, fps: 0, audioBitrate: 192 },
};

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

export function videoCodec(format) {
  if (format === 'mp4') return 'avc';
  if (format === 'webm-vp8') return 'vp8';
  if (format === 'webm') return 'vp9';
  throw new Error('出力形式が正しくない。');
}

export function fileFormat(format) {
  return format === 'mp4' ? 'mp4' : 'webm';
}

// Avoid disk setup for small jobs; keep large/uncertain jobs streaming.
export function preferMemory(sourceBytes, settings, hasAudio) {
  const limit = 8 * 1024 ** 2;
  return settings.mode === 'compress' && sourceBytes <= limit &&
    estimateBytes(settings.end - settings.start, settings.bitrate,
      settings.mute || !hasAudio ? 0 : settings.audioBitrate) <= limit;
}
