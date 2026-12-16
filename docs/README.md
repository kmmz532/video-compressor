# Architecture and verification

Static HTML/CSS and ES modules. The main thread handles local file selection, object URL previews, range and settings validation, progress and downloads. A dedicated module worker performs inspection and conversion using Mediabunny 1.66.7 (MPL-2.0, https://mediabunny.dev/). The CDN dependency is loaded only after file selection. No input media is uploaded.

Compression explicitly re-encodes selected tracks. Trim mode asks Mediabunny to copy packets when possible with zero boundary/shift tolerance; otherwise it re-encodes. Resolution presets bound long/short edges without upscaling. MP4 uses fastStart=false to avoid accumulating all samples for fast-start layout. BlobSource reads on demand; OPFS StreamTarget writes incrementally when available, otherwise BufferTarget holds the output in memory. Progress updates are throttled. Terminating a worker stops the active task; temporary files are removed best-effort.

## Validation

Run npm test for pure settings and node syntax checks. Browser acceptance: use small H.264/AAC and VP9/Opus samples, verify output playback, track presence, duration, dimensions, cancellation, repeated jobs, unsupported codecs, and OPFS vs buffer paths. Compare elapsed time, output size, and memory on the same device with identical input/settings before making performance claims. CI also generates a VP9/Opus fixture, compresses and trims it through Chromium, and inspects the downloaded media with ffprobe. Real-device cross-browser and performance verification still required.

Previous product code is retained in archive-repodesk.
