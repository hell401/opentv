import type { CompatibleModelDeclaration, ModelDescriptor } from './types.ts';

export const rainOrigin = 'https://nexus.raindroprule.com';
export const rainApi = new URL('api', rainOrigin).href;
export const rainBase = rainOrigin + '/v1';
export const rainVideo = 'minimaxh3-video-tela';
export const rainSpeech = 'IndexTTS-2.5';
export const rainImages = new Map([
  ['qwen-image-2.1', ['1K', '2K']],
  ['minimaxh3-image-tela', ['1K', '2K', '4K']],
  ['moss-image', ['1K']],
]);
export const rainRatios = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3'];

export function isRainNexus(base: string) {
  return base.trim().replace(/\/+$/, '') === rainBase;
}

// The OpenAI catalog contains language models. Media products have independent endpoints.
export function rainCatalog(rows: ReadonlyMap<string, CompatibleModelDeclaration>) {
  const models = new Map(rows);
  for (const id of rainImages.keys()) {
    const edit = id !== 'moss-image';
    models.set(id, { modality: 'image', protocol: edit ? 'openai-images-edit-json' : 'images',
      supportsImageEdits: edit, supportsReferenceImages: edit, maxInputImages: edit ? 16 : 0 });
  }
  models.set(rainVideo, { modality: 'video', protocol: 'openai-videos', audioControl: 'always-on',
    supportsFirstFrame: true, supportsFirstLastFrame: true, supportsReferenceImages: false, maxInputImages: 2 });
  models.set(rainSpeech, { modality: 'audio', protocol: 'openai-speech', audioTask: 'speech' });
  return models;
}

export function rainCapabilities(model: ModelDescriptor) {
  const tiers = rainImages.get(model.id);
  if (tiers && model.modality === 'image') {
    model.capabilities = { ...model.capabilities, resolutions: [...tiers], defaultResolution: '1K', aspectRatios: [...rainRatios] };
  }
  if (model.id === rainVideo && model.supportedModes?.includes('image-to-video')) {
    model.supportedModes.push('first-last-frame');
    model.supportsFirstLastFrame = true;
    model.capabilities = { ...model.capabilities, maxInputImages: 2, aspectRatios: ['16:9'], defaultAspectRatio: '16:9',
      resolutions: ['480p', '720p', '1080p'], defaultResolution: '720p',
      durations: Array.from({ length: 15 }, (_, i) => i + 1), defaultDuration: 5 };
  }
  if (model.id === rainSpeech && model.modality === 'audio') {
    model.capabilities = { ...model.capabilities, voices: ['xiaohe'], defaultVoice: 'xiaohe', maxTextLength: 2000 };
  }
  return model;
}
