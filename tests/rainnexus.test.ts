import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { compatibleCatalog } from '../shared/compatible-capabilities.ts';
import { rainBase, rainApi, rainVideo, rainSpeech } from '../shared/rainnexus.ts';
import { generateCompatibleImage, generateCompatibleSpeech } from '../server/providers/compatible.ts';
import { generateCompatibleVideo } from '../server/providers/compatible-video.ts';
import { rainVideoPayload } from '../server/providers/rainnexus.ts';
import { resolveMediaBinaries } from '../server/media/ffmpeg.ts';
import { makeValidWav, makeValidPng } from './fixtures/media.ts';

const channel = { providerId: 'custom-studio', baseUrl: rainBase };
const options = { ...channel, apiKey: 'example', prompt: 'A lighthouse' };
const models = compatibleCatalog(channel, new Map());
const find = (id: string) => models.find(m => m.id === id)!;

test('RainNexus media presets are scoped to the exact channel', () => {
  assert.equal(models.length, 5);
  assert.ok(models.every(model => model.available !== false));
  assert.equal(compatibleCatalog({ ...channel, baseUrl: rainBase + '.invalid' }, new Map()).length, 0);
  assert.equal(find('moss-image').supportsReferenceImages, false);
  assert.equal(find('minimaxh3-image-tela').capabilities?.maxInputImages, 16);
  assert.equal(find(rainVideo).supportsAudioOutput, true);
  assert.ok(find(rainVideo).supportedModes?.includes('first-last-frame'));
});

test('RainNexus reference editing polls without ever sending the model key to asset storage', async t => {
  const model = 'qwen-image-2.1';
  const png = makeValidPng(255, 20, 5, 32, 32);
  const task = { status: 'completed', result: { images: [{ url: 'https://asset.test/output.png' }] } };
  const send = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === rainApi + '/v1/images/generations') {
      const body = JSON.parse(String(init.body));
      assert.deepEqual(body.images, [png.toString('base64')]);
      assert.equal(body.rgba, true);
      return Response.json({ code: 200, data: [{ task_id: 'img' }] });
    }
    if (url === rainApi + '/v1/tasks/img') return Response.json({ code: 200, data: task });
    assert.equal(url, 'https://asset.test/output.png');
    assert.equal(new Headers(init.headers).has('Authorization'), false);
    return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
  });
  const result = await generateCompatibleImage({ ...options, model, descriptor: find(model), referenceImages: [png], background: 'transparent' });
  assert.deepEqual(result[0].buffer, png);
  assert.equal(send.mock.callCount(), 3);
  await assert.rejects(generateCompatibleImage({ ...options, model, descriptor: find(model), resolution: '4K' }));
  assert.equal(send.mock.callCount(), 3);
});

test('RainNexus IndexTTS uses WAV with the preset voice', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, rainApi + '/indextts/audio/speech');
    const body = JSON.parse(String(init.body));
    assert.equal(body.voice, 'xiaohe');
    assert.equal(body.response_format, 'wav');
    return new Response(new Uint8Array(makeValidWav()), { headers: { 'content-type': 'audio/wav' } });
  });
  const audio = await generateCompatibleSpeech({ ...options, model: find(rainSpeech), input: 'A lighthouse.' });
  assert.equal(audio.mimeType, 'audio/wav');
});

test('enhanced H3 retains the accepted task and downloads the signed MP4 without credentials', async t => {
  const ffmpeg = (await resolveMediaBinaries()).ffmpeg!;
  const mp4 = execFileSync(ffmpeg, ['-loglevel','error','-f','lavfi','-i','color=s=64x64:d=1','-movflags','frag_keyframe+empty_moov','-f','mp4','-']);
  const signal = new AbortController().signal;
  const image = makeValidPng(255, 50, 10, 64, 64);
  const { body } = await rainVideoPayload({ ...options, image, lastImage: image }, signal);
  assert.ok(body instanceof FormData && body.has('first_frame') && body.has('last_frame'));
  await assert.rejects(rainVideoPayload({ ...options, resolution: '1080p', duration: 9 }, signal));
  const statuses: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === rainApi + '/minimaxh3-video/v1/videos') {
      assert.ok(new Headers(init.headers).has('Idempotency-Key'));
      assert.equal(JSON.parse(String(init.body)).model, undefined);
      return Response.json({ code: 200, data: { id: 'clip', status: 'created' } });
    }
    if (url === rainApi + '/minimaxh3-video/v1/predictions/clip/result') {
      return Response.json({ code: 200, data: { status: 'completed', outputs: ['https://asset.test/clip.mp4'] } });
    }
    assert.equal(url, 'https://asset.test/clip.mp4');
    assert.equal(new Headers(init.headers).has('Authorization'), false);
    return new Response(new Uint8Array(mp4));
  });
  const result = await generateCompatibleVideo({ ...options, model: rainVideo, descriptor: find(rainVideo),
    mode: 'text-to-video', onReceipt: async receipt => { statuses.push(receipt.status); } }, new Map());
  assert.deepEqual(statuses, ['pending', 'succeeded']);
  assert.equal(result.predictionId, 'clip');
});
