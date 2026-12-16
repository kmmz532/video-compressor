import test from 'node:test';
import assert from 'node:assert/strict';
import { dimensions, validRange, estimateBytes, formatBytes, outputName, targetBitrate, clock } from '../assets/settings.js';

test('landscape and portrait dimensions without upscaling', () => {
  assert.deepEqual(dimensions(1920,1080,1280), {width:1280,height:720,fit:'contain'});
  assert.deepEqual(dimensions(1080,1920,1280), {width:720,height:1280,fit:'contain'});
  assert.deepEqual(dimensions(640,360,1280), {});
  assert.deepEqual(dimensions(1920,1080,0), {});
  assert.equal(dimensions(2001,1001,1280).height % 2, 0);
});
test('range validation', () => {
  assert.equal(validRange(0,10,10),true);
  for (const args of [[-1,10,10],[5,5,10],[0,11,10],[NaN,10,10],[0,Infinity,10]]) assert.equal(validRange(...args),false);
});
test('estimate and filename', () => {
  assert.equal(estimateBytes(10,2.5,128),3285000);
  assert.equal(formatBytes(1024),'1.0 KiB');
  assert.equal(outputName('my.video.mov','mp4','compress'),'my.video-compressed.mp4');
  assert.equal(outputName('clip','webm','trim'),'clip-edited.webm');
});

test('size budgets account for audio and container overhead', () => {
  assert.equal(targetBitrate(10,10,128),7.925063);
  assert.ok(targetBitrate(10,10,0) > targetBitrate(10,10,128));
  assert.ok(Number.isNaN(targetBitrate(.01,100,128)));
  assert.ok(Number.isNaN(targetBitrate(10,0,128)));
  assert.equal(clock(3661),'1:01:01');
});

test('fast codec and output storage policy', async () => {
  const { videoCodec, fileFormat, preferMemory } = await import('../assets/settings.js');
  assert.equal(videoCodec('webm-vp8'), 'vp8');
  assert.equal(fileFormat('webm-vp8'), 'webm');
  assert.equal(videoCodec('webm'), 'vp9');
  assert.equal(videoCodec('mp4'), 'avc');
  assert.throws(() => videoCodec('bad'));
  const s = {mode:'compress',start:0,end:2,bitrate:1,audioBitrate:128,mute:false};
  assert.equal(preferMemory(1e6,s,true),true);
  assert.equal(preferMemory(20e6,s,true),false);
  assert.equal(preferMemory(1e6,{...s,end:100},true),false);
  assert.equal(preferMemory(1e6,{...s,mode:'trim'},true),false);
});
