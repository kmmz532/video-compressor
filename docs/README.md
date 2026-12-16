# Architecture and verification

Static HTML/CSS and ES modules. The main thread handles local file selection, object URL previews, range and settings validation, progress and downloads. A dedicated module worker performs inspection and conversion using Mediabunny 1.66.7 (MPL-2.0, https://mediabunny.dev/). The CDN dependency is loaded only after file selection. No input media is uploaded.

Compression explicitly re-encodes selected tracks. Trim mode asks Mediabunny to copy packets when possible with zero boundary/shift tolerance; otherwise it re-encodes. Resolution presets bound long/short edges without upscaling. MP4 uses fastStart=false to avoid accumulating all samples for fast-start layout. BlobSource reads on demand; OPFS StreamTarget writes incrementally when available, otherwise BufferTarget holds the output in memory. Progress updates are throttled. Terminating a worker stops the active task; temporary files are removed best-effort.

## Validation

Run npm test for pure settings and node syntax checks. Browser acceptance: use small H.264/AAC and VP9/Opus samples, verify output playback, track presence, duration, dimensions, cancellation, repeated jobs, unsupported codecs, and OPFS vs buffer paths. Compare elapsed time, output size, and memory on the same device with identical input/settings before making performance claims. CI also generates a VP9/Opus fixture, compresses and trims it through Chromium, and inspects the downloaded media with ffprobe. Real-device cross-browser and performance verification still required.

Previous product code is retained in archive-repodesk.

## UI and distribution

Explanatory content uses anchored help tooltips in the native popover top layer. Hover and keyboard focus reveal help; click/tap pins or dismisses it, Escape and outside clicks dismiss it. Position is centered on the trigger, flipped below when necessary and clamped to the viewport. The layout does not shift. Required labels, errors and output constraints remain visible. The timeline generates eight low-resolution thumbnails sequentially, cancels decoding during conversion, and retains numeric trim controls if preview fails. Target size reserves 4% for muxing overhead, subtracts audio budget, and reports actual size against the requested target; it is not a hard cap.

The scoped service worker caches the app shell atomically; the pinned media dependency is cached only on successful demand. Offline conversion requires that dependency to have been loaded with the active service worker. Local video and output bytes are never put in CacheStorage. Updates are user-triggered and must not silently discard edits. Keep the shell version in sync with public asset changes. Canonical, OGP, sitemap and robots use the intended custom-domain project path; verify after enabling Pages. robots.txt at a project subpath is informational, not an origin-level crawler directive.

## Acceptance criteria

- PWA manifest/icons resolve, shell starts offline after installation, warmed media conversion works offline.
- Help is reachable via mouse, touch, keyboard and Escape; required warnings remain visible.
- Target size recalculates when trim or audio changes; infeasible budgets disable processing.
- Real output validation remains in CI. Measure cold/warm startup, encode time and memory separately before claiming a speedup.
