import { setTimeout as delay } from 'node:timers/promises';
import { rainApi } from '../../shared/rainnexus.ts';
import { readBoundedResponse } from '../projects/prism-templates.ts';
import { validateProviderMediaInput } from '../media/validate-media.ts';
import { compatHeaders, compatibleFetch, readCompatibleImage } from './compatible.ts';
import { editInputs } from './compatible-image.ts';
import type { ImageGenerationRequest } from './image-request.ts';
import type { VideoGenerationRequest } from './video-request.ts';
import { videoForm } from './video-submission.ts';
import { lookupVideoJob } from './video-lookup.ts';

export const rainVideoApi = rainApi + '/minimaxh3-video/v1';

export function signedResult(value: unknown) {
  const url = typeof value === 'string' && URL.parse(value);
  if (!url || url.protocol !== 'https:' || url.username || url.password) throw new Error('Missing or expired RainNexus result.');
  return url.href;
}

type ImageTask = { code?: number; data?: { status?: string; result?: { images?: { url?: string }[] } } };

export async function rainImage(opts: ImageGenerationRequest & { model: string; apiKey?: string; n?: number }, prompt: string, size?: string) {
  if (!opts.apiKey?.trim() || !prompt.trim() || opts.resolvedMask || (opts.n ?? 1) !== 1) {
    throw new Error('RainNexus requires an API key, a prompt and one unmasked image output.');
  }
  if (opts.negativePrompt && opts.model !== 'moss-image') throw new Error('Only MOSS Image accepts a negative prompt.');
  const { images } = await editInputs(opts.referenceImages ?? [], false, opts.signal);
  const body = JSON.stringify({
    model: opts.model, prompt, size, n: 1, resolution: opts.resolution?.toLowerCase() || '1k', output_format: 'png',
    rgba: opts.background === 'transparent' ? true : undefined, negative_prompt: opts.negativePrompt || undefined,
    images: images.length ? images.map(source => {
      if (typeof source === 'string') throw new Error('Use local reference images with RainNexus.');
      return source.buffer.toString('base64');
    }) : undefined,
  });
  const timeout = AbortSignal.timeout(45 * 60_000);
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
  signal.throwIfAborted();
  await opts.beforeDispatch?.();
  const response = await compatibleFetch(rainApi + '/v1/images/generations', {
    method: 'POST', headers: compatHeaders(opts.apiKey, { 'Content-Type': 'application/json' }), body, signal, redirect: 'error',
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`RainNexus image request failed (HTTP ${response.status}).`);
  }
  const submission = await response.json() as { code?: number; data?: { task_id?: string }[] };
  const id = submission.data?.[0]?.task_id;
  if (submission.code !== 200 || !id || id === '.' || id === '..') throw new Error('RainNexus did not return a valid image task ID.');
  for (;;) {
    const task = await lookupVideoJob(rainApi + '/v1/tasks/' + encodeURIComponent(id), opts.apiKey, signal, 3000, 60_000, async res => {
      if (!res.ok) { await res.body?.cancel(); throw new Error(`RainNexus image status failed (HTTP ${res.status}).`); }
      return await res.json() as ImageTask;
    });
    if (task.code !== 200) throw new Error('RainNexus image status unavailable.');
    const status = task.data?.status;
    if (status === 'completed') {
      const url = signedResult(task.data?.result?.images?.[0]?.url);
      const media = await compatibleFetch(url, { signal });
      if (!media.ok) { await media.body?.cancel(); throw new Error('RainNexus image download failed.'); }
      const buffer = await readBoundedResponse(media, 64 * 1024 * 1024);
      await validateProviderMediaInput(buffer, 'image', { signal });
      return [{ buffer, mimeType: 'image/png' }];
    }
    if (!status || !['in_progress', 'submitted', 'queued', 'processing'].includes(status)) throw new Error('RainNexus image task failed.');
    await opts.onProgress?.(status);
    await delay(3000, undefined, { signal });
  }
}

export async function rainVideoPayload(opts: VideoGenerationRequest, signal: AbortSignal) {
  const duration = opts.duration ?? 5;
  const resolution = opts.resolution?.toLowerCase() ?? '720p';
  const seed = opts.extraParams?.seed;
  if (!opts.prompt.trim() || opts.prompt.length > 8192 || opts.video || opts.audio || (opts.lastImage && !opts.image) ||
      opts.referenceImages?.some(image => image !== opts.image && image !== opts.lastImage) ||
      (opts.aspectRatio && opts.aspectRatio !== '16:9') || opts.generateAudio === false ||
      Object.entries(opts.extraParams ?? {}).some(([k, v]) => k !== 'seed' && v !== undefined) ||
      (seed !== undefined && (typeof seed !== 'number' || !Number.isSafeInteger(seed) || seed < -1))) {
    throw new Error('RainNexus H3 requires landscape video with audio and accepts a prompt or first/last frames.');
  }
  if (!['480p', '720p', '1080p'].includes(resolution) || !Number.isInteger(duration) || duration < 1 || duration > (resolution === '1080p' ? 8 : 15)) {
    throw new Error('Unsupported H3 resolution or duration.');
  }
  const parameters = { prompt: opts.prompt, resolution, duration, seed };
  const form = videoForm();
  form.append('parameters', JSON.stringify(parameters));
  const urls: Record<string, string> = {};
  let files = 0;
  for (const [field, value] of [['first_frame', opts.image], ['last_frame', opts.lastImage]] as const) {
    if (!value) continue;
    const input = await readCompatibleImage(value);
    if (typeof input === 'string') urls[field] = signedResult(input);
    else {
      if (!['png','jpeg','webp'].includes(input.format)) throw new Error('Use PNG/JPEG/WebP frames.');
      await validateProviderMediaInput(input.bytes, 'image', { signal });
      form.append(field, input.bytes, field + '.' + input.format, 'image/' + input.format);
      files++;
    }
  }
  if (files && Object.keys(urls).length) throw new Error('Use either local or remote frames.');
  if (files) return form.payload();
  const body = JSON.stringify({ ...parameters, ...urls });
  return { body, identity: body };
}
