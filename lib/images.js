// GPT image generation, ported from the old project's app.py.
//
// Settings resolve from env first, then .state/openai_provider.json (the old
// project's config file, which carries a working techrealm proxy key).
// The techrealm proxy serves images through the streaming Responses API with
// an image_generation tool; a vanilla OpenAI base URL uses /images/generations.
// Requests are single-flight — the proxy dislikes concurrency.

const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, '..', '.state', 'openai_provider.json');
const SUPPORTED_SIZES = new Set(['1024x1024', '1536x1024', '1024x1536', 'auto']);
const IMAGE_TIMEOUT_MS = Number(process.env.OPENAI_IMAGE_TIMEOUT_MS || 150000);
const DEFAULT_IMAGE_MODEL = 'gpt-image-1-mini';

function imageSettings() {
  let config = {};
  try { config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch {}

  const apiKey = (
    process.env.OPENAI_IMAGE_API_KEY ||
    process.env.TECHREALM_IMAGE_API_KEY ||
    config.image_api_key ||
    config.api_key ||
    ''
  ).trim();
  if (!apiKey) return null;

  const baseUrl = (
    process.env.OPENAI_IMAGE_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    config.image_base_url ||
    config.base_url ||
    'https://api.openai.com/v1'
  ).replace(/\/+$/, '');

  const model =
    process.env.OPENAI_IMAGE_MODEL ||
    config.image_model ||
    (baseUrl.includes('open.techrealm.ai') ? config.model : '') ||
    DEFAULT_IMAGE_MODEL;

  return { apiKey, baseUrl, model };
}

function resolveSize(size) {
  return SUPPORTED_SIZES.has(size) ? size : '1536x1024';
}

// Single-flight queue.
let chain = Promise.resolve();
function generateImage(prompt, size) {
  const run = chain.then(() => generateImageNow(prompt, size));
  chain = run.catch(() => {});
  return run;
}

async function generateImageNow(prompt, size) {
  const settings = imageSettings();
  if (!settings) throw new Error('image generation not configured (no API key)');
  const useResponses =
    (process.env.OPENAI_IMAGE_ENDPOINT || '').toLowerCase() === 'responses' ||
    settings.baseUrl.includes('open.techrealm.ai');
  return useResponses
    ? viaResponsesApi(prompt, size, settings)
    : viaImagesApi(prompt, size, settings);
}

async function viaImagesApi(prompt, size, { apiKey, baseUrl, model }) {
  const res = await fetchWithTimeout(`${baseUrl}/images/generations`, apiKey, {
    model,
    prompt,
    size: resolveSize(size),
    quality: process.env.OPENAI_IMAGE_QUALITY || 'low',
    n: 1,
  });
  const payload = await res.json();
  const first = (payload.data || [])[0] || {};
  if (first.b64_json) return Buffer.from(first.b64_json, 'base64');
  if (first.url) {
    const img = await fetch(first.url);
    if (!img.ok) throw new Error(`image download failed: ${img.status}`);
    return Buffer.from(await img.arrayBuffer());
  }
  throw new Error('image API returned neither b64_json nor url');
}

async function viaResponsesApi(prompt, size, { apiKey, baseUrl, model }) {
  const res = await fetchWithTimeout(`${baseUrl}/responses`, apiKey, {
    model,
    stream: true,
    input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }] }],
    tools: [{
      type: 'image_generation',
      size: resolveSize(size),
      output_format: 'png',
      partial_images: 1,
    }],
  }, 'text/event-stream,application/json');

  // Scan the SSE stream for the first event carrying a base64 image.
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      let event;
      try { event = JSON.parse(data); } catch { continue; }
      const b64 = extractBase64Image(event);
      if (b64) {
        reader.cancel().catch(() => {});
        return Buffer.from(b64, 'base64');
      }
    }
  }
  throw new Error('responses image API returned no image data');
}

function extractBase64Image(value) {
  if (!value || typeof value !== 'object') return null;
  for (const key of ['result', 'partial_image_b64', 'b64_json']) {
    if (typeof value[key] === 'string' && value[key].length > 40) return value[key];
  }
  for (const v of Object.values(value)) {
    if (typeof v === 'object') {
      const found = extractBase64Image(v);
      if (found) return found;
    }
  }
  return null;
}

async function fetchWithTimeout(url, apiKey, body, accept = 'application/json') {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: accept,
      'User-Agent': 'AIWebsiteMaker/1.0',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`image API error ${res.status}: ${text.slice(0, 300)}`);
  }
  return res;
}

module.exports = { generateImage, imageSettings };
