# Architecture and verification

Static HTML/CSS and ES modules. The main thread handles local file selection, object URL previews, range and settings validation, progress and downloads. A dedicated module worker retains the selected Input and parsed metadata across inspection and consecutive conversions using Mediabunny 1.66.7 (MPL-2.0, https://mediabunny.dev/). The CDN dependency is loaded only after file selection. No input media is uploaded.

Compression explicitly re-encodes selected tracks. Trim mode asks Mediabunny to copy packets when possible with zero boundary/shift tolerance; otherwise it re-encodes. Resolution presets bound long/short edges without upscaling. MP4 uses fastStart=false to avoid accumulating all samples for fast-start layout. BlobSource reads on demand; Small compression jobs (input and estimated output at most 8 MiB) use BufferTarget to avoid filesystem setup; other jobs use chunked OPFS StreamTarget when available. BufferTarget is also used when OPFS is unavailable. Estimates are not hard memory caps. Progress updates are throttled. Changing the input, canceling, or errors terminate the worker and release its session; successful conversion retains it. Temporary files are removed best-effort. WebM VP8 is an explicit speed-oriented alternative to VP9; compression efficiency can differ. Hardware selection remains WebCodecs' default rather than forcing unsupported hardware.

## Validation

Run npm test for pure settings and node syntax checks. Browser acceptance: use small H.264/AAC and VP9/Opus samples, verify output playback, track presence, duration, dimensions, cancellation, repeated jobs, unsupported codecs, and OPFS vs buffer paths. Compare elapsed time, output size, and memory on the same device with identical input/settings before making performance claims. CI also generates a VP9/Opus fixture, compresses and trims it through Chromium, and inspects the downloaded media with ffprobe. Real-device cross-browser and performance verification still required.

Previous product code is retained in archive-repodesk.

## UI and distribution

Explanatory content uses anchored help tooltips in the native popover top layer. Hover and keyboard focus reveal help; click/tap pins or dismisses it, Escape and outside clicks dismiss it. Position is centered on the trigger, flipped below when necessary and clamped to the viewport. The layout does not shift. Required labels, errors and output constraints remain visible. The timeline waits 450 ms before generating eight low-resolution thumbnails sequentially, coalesces interactive seeks per animation frame, cancels decoding during conversion, and retains numeric trim controls if preview fails. Target size reserves 4% for muxing overhead, subtracts audio budget, and reports actual size against the requested target; it is not a hard cap.

The scoped service worker caches the app shell atomically; the pinned media dependency is cached only on successful demand. Offline conversion requires that dependency to have been loaded with the active service worker. Local video and output bytes are never put in CacheStorage. Updates are user-triggered and must not silently discard edits. Keep the shell version in sync with public asset changes. Canonical, OGP, sitemap and robots use the intended custom-domain project path; verify after enabling Pages. robots.txt at a project subpath is informational, not an origin-level crawler directive.

## Acceptance criteria

- PWA manifest/icons resolve, shell starts offline after installation, warmed media conversion works offline.
- Help is reachable via mouse, touch, keyboard and Escape; required warnings remain visible.
- Target size recalculates when trim or audio changes; infeasible budgets disable processing.
- Real output validation remains in CI. Measure cold/warm startup, encode time and memory separately before claiming a speedup.

Performance instrumentation: conversion logs include encoder/execute time, end-to-end time, output bytes, codec, storage strategy and input reuse. Browser CI checks that inspection and three conversions use one worker and validates the VP8 stream. These measurements are diagnostics, not comparative speed claims. Relevant APIs: https://mediabunny.dev/api/ConversionVideoOptions and https://mediabunny.dev/guide/writing-media-files.

## Output settings

The main UI shows container, five quality presets, audio removal and estimated size. All technical controls are in a collapsed disclosure. Presets set resolution/FPS/audio bitrate and an automatic video bitrate factor; the video bitrate scales with input average bitrate, output pixel count and FPS. FPS is sampled from at most 32 packets. Estimates include 4% overhead allowance; manual bitrate and target-size modes intentionally do not change size when only resolution/FPS changes. Quality is a heuristic, not a perceptual quality guarantee. Output extensions default to the matching input extension when available; unsupported extensions use a matching MIME or MP4 with a visible note. Output codecs are container-filtered; auto leaves selection to Mediabunny. Local inputs use ALL_FORMATS excluding HLS playlists. ISOBMFF aliases (3GP/3G2/fragmented MP4) depend on actual codecs. Standalone audio-only media are not supported. See https://mediabunny.dev/guide/supported-formats-and-codecs. CI validates preset updates, default format, VP8 and MKV output; additional codecs require browser support and real-device validation.

## Compatibility engine

Legacy inputs (AVI, FLV, WMV, ASF, MPEG, VOB, OGV and selected other legacy extensions) and legacy output containers dispatch to a lazy-loaded single-thread FFmpeg core 0.12.10. Modern inputs/outputs retain the existing WebCodecs path. The core uses WORKERFS for the input and MEMFS for output; input is capped at 256 MiB, estimated and completed output at 128 MiB. Estimate caps are not hard heap limits. Cancellation terminates the worker. Legacy conversion always re-encodes to honor trim boundaries; MPEG-2 output uses 25 fps. Supported encoders differ between engines. First use downloads the core, and offline reuse depends on cache availability. CI covers AVI input and AVI/MP4/FLV/WMV output with ffprobe; other formats/codecs remain to be tested individually. The native engine is not silently retried on arbitrary errors. See [FFmpeg.wasm core sources and build](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/v12.15), [core package](https://www.npmjs.com/package/@ffmpeg/core/v/0.12.10), GPL-2.0-or-later. The app references the unmodified published core on CDN rather than distributing a modified binary. Refer to upstream for license notices and corresponding source.
