// Run locally with WHOA_BROADCAST_PASSWORD set. Never publish the source manifest.
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto: crypto} = require('node:crypto');

(async () => {
  const root = path.resolve(__dirname, '..');
  const password = process.env.WHOA_BROADCAST_PASSWORD;
  if (!password) throw new Error('Set WHOA_BROADCAST_PASSWORD before packaging');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, '.private/broadcast/20261209/private-session.json'), 'utf8').replace(/^\uFEFF/, ''));
  if (Date.parse(manifest.expiresAt) <= Date.now()) throw new Error('Renew the source session before packaging');
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode('sbs\0' + password), 'PBKDF2', false, ['deriveKey']);
  const iterations = 310000;
  const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, ['encrypt']);
  const encrypted = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: encoder.encode('whoa-broadcast:sbs')}, key, encoder.encode(JSON.stringify(manifest)));
  const base64 = bytes => Buffer.from(bytes).toString('base64');
  const bundle = {version: 1, iterations, salt: base64(salt), iv: base64(iv), ciphertext: base64(encrypted)};
  fs.writeFileSync(path.join(root, 'docs/broadcast-private/session.enc.json'), JSON.stringify(bundle));
  console.log('Encrypted broadcast login bundle packaged; source session unchanged');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
