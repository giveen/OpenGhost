'use strict';

// Image generation through the user's own OpenAI key (gpt-image-1): generations, and edits with a reference
// picture from the project folder. The key rides along with the request from the page, as with every other
// provider here; nothing is stored. An error from the service is said in its own words.
const fs = require('node:fs');
const path = require('node:path');

const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

async function readJson(response) {
 const text = await response.text().catch(() => '');
 try { return JSON.parse(text); } catch { return { error: { message: text.slice(0, 300) } }; }
}

async function generate({ key = '', prompt = '', size = '1024x1024', quality = '', model = 'gpt-image-1', refPath = '', cwd = '' } = {}) {
 if (!key) throw error('Image generation needs an OpenAI API key in Settings → Providers.', 401, 'imagegen_no_key');
 if (!String(prompt || '').trim()) throw error('A prompt is needed to generate an image.', 0, 'imagegen_no_prompt');
 const cleanSize = ['1024x1024', '1024x1792', '1792x1024'].includes(size) ? size : '1024x1024';
 let response;
 if (refPath) {
  const full = path.isAbsolute(refPath) ? refPath : path.join(cwd || process.cwd(), refPath);
  let bytes;
  try { bytes = await fs.promises.readFile(full); }
  catch { throw error(`The reference picture ${refPath} could not be read.`, 0, 'imagegen_no_ref'); }
  const form = new FormData();
  form.append('model', model);
  form.append('prompt', String(prompt));
  if (quality) form.append('quality', quality);
  form.append('size', cleanSize);
  form.append('image', new Blob([bytes], { type: 'image/png' }), path.basename(full));
  response = await fetch('https://api.openai.com/v1/images/edits', {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}` },
   body: form,
  });
 } else {
  const body = { model, prompt: String(prompt), size: cleanSize, n: 1 };
  if (quality) body.quality = quality;
  response = await fetch('https://api.openai.com/v1/images/generations', {
   method: 'POST',
   headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
   body: JSON.stringify(body),
  });
 }
 const data = await readJson(response);
 if (!response.ok) throw error(data?.error?.message || `OpenAI returned error ${response.status}`, response.status, 'imagegen_failed');
 const b64 = data?.data?.[0]?.b64_json;
 if (!b64) throw error('OpenAI answered with no image.', 0, 'imagegen_empty');
 return { dataUrl: `data:image/png;base64,${b64}` };
}

module.exports = { generate };
