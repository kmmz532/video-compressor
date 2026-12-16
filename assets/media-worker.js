import { dimensions, validRange } from './settings.js';

const library = () => import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.7/+esm');
let active = false;

async function metadata(input) {
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('映像トラックが見つからない。');
  const audio = await input.getPrimaryAudioTrack();
  const tracks = audio ? [video, audio] : [video];
  const offset = Math.max(0, await input.getFirstTimestamp(tracks));
  const end = await input.computeDuration(tracks);
  const duration = end - offset;
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('動画の長さを取得できない。');
  return { video, audio, info: { duration, offset, width: await video.getDisplayWidth(), height: await video.getDisplayHeight(), hasAudio: !!audio } };
}

self.onmessage = async ({ data }) => {
  if (active) return;
  active = true;
  let input, output, conversion, writable, tempRoot, tempFile, keepTemp = false;
  try {
    const m = await library();
    input = new m.Input({ source: new m.BlobSource(data.file), formats: [m.MP4, m.QTFF, m.MATROSKA, m.WEBM, m.MPEG_TS, m.OGG, m.AVI].filter(Boolean) });
    const { video, audio, info } = await metadata(input);
    if (data.type === 'inspect') {
      self.postMessage({ type: 'metadata', info });
      return;
    }
    const s = data.settings;
    if (!validRange(s.start, s.end, info.duration)) throw new Error('切り取り範囲が正しくない。');
    if (!['mp4','webm'].includes(s.format)) throw new Error('出力形式が正しくない。');
    if (s.mode === 'compress' && (!Number.isFinite(s.bitrate) || s.bitrate < .1 || s.bitrate > 100)) throw new Error('ビットレートが正しくない。');

    // OPFS keeps large output out of the JS heap. If unavailable, use a buffer.
    if (data.tempName && navigator.storage?.getDirectory) {
      try {
        tempRoot = await navigator.storage.getDirectory();
        tempFile = await tempRoot.getFileHandle(data.tempName, { create: true });
        writable = await tempFile.createWritable();
      } catch {
        if (tempRoot) await tempRoot.removeEntry(data.tempName).catch(() => {});
        tempFile = null;
      }
    }
    const target = writable ? new m.StreamTarget(writable, { chunked: true }) : new m.BufferTarget();
    const mp4 = s.format === 'mp4';
    output = new m.Output({ format: mp4 ? new m.Mp4OutputFormat({ fastStart: false }) : new m.WebMOutputFormat(), target });
    const trim = {};
    if (s.start > 0) trim.start = info.offset + s.start;
    if (s.end < info.duration) trim.end = info.offset + s.end;
    const compress = s.mode === 'compress';
    const v = { codec: mp4 ? 'avc' : 'vp9' };
    const a = s.mute ? { discard: true } : { codec: mp4 ? 'aac' : 'opus' };
    if (compress) {
      Object.assign(v, dimensions(info.width, info.height, s.resolution), { bitrate: Math.round(s.bitrate * 1e6), forceTranscode: true });
      if (s.fps) v.frameRate = s.fps;
      if (!s.mute) Object.assign(a, { bitrate: s.audioBitrate * 1000, forceTranscode: true });
    }
    conversion = await m.Conversion.init({
      input, output, tracks: 'primary', video: v, audio: a, trim,
      ...(s.strip ? { tags: {} } : {}),
      // A cut must never silently include material outside the chosen range.
      copy: { boundaryTolerance: 0, shiftTolerance: 0 },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.includes(video) || (audio && !s.mute && !conversion.utilizedTracks.includes(audio))) {
      const reasons = conversion.discardedTracks.map(t => t.reason).join(', ');
      throw new Error('このブラウザでは選択した映像・音声コーデックを処理できない。別の形式を試してほしい。' + (reasons ? ' (' + reasons + ')' : ''));
    }
    let last = -Infinity;
    conversion.onProgress = value => {
      const now = performance.now();
      if (now - last >= 100) {
        last = now;
        self.postMessage({ type: 'progress', value });
      }
    };
    self.postMessage({ type: 'progress', value: 0, disk: !!writable });
    await conversion.execute();
    const mime = mp4 ? 'video/mp4' : 'video/webm';
    if (tempFile) {
      const file = await tempFile.getFile();
      self.postMessage({ type: 'done', blob: file, tempName: data.tempName, mime });
      keepTemp = true;
    } else {
      self.postMessage({ type: 'done', blob: new Blob([target.buffer], { type: mime }), mime });
    }
  } catch (error) {
    if (conversion && conversion.state !== 'done') await conversion.cancel().catch(() => {});
    else if (output) await output.cancel().catch(() => {});
    if (writable) await writable.abort().catch(() => {});
    self.postMessage({ type: 'error', message: error?.message || String(error) });
  } finally {
    input?.dispose();
    if (tempRoot && !keepTemp) await tempRoot.removeEntry(data.tempName).catch(() => {});
    active = false;
  }
};
