#!/usr/bin/env node
/**
 * Seal a private page so it can live in this (public) repo.
 *
 * The page is encrypted with a passphrase (PBKDF2-SHA256 → AES-256-GCM) and
 * written as a small lock screen. GitHub and Vercel only ever see ciphertext;
 * the browser decrypts it after the passphrase is entered.
 *
 *   node scripts/seal-private-page.mjs <plain.html> <out-dir>
 *
 * The passphrase is asked for (hidden), or read from SEAL_PASSPHRASE.
 * Never commit the plain HTML file.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { webcrypto as crypto } from 'node:crypto';
import readline from 'node:readline';

const ITERATIONS = 600000;
const APP_NAME = 'Academy';

const [, , inPath, outDir] = process.argv;
if (!inPath || !outDir) {
  console.error('Usage: node scripts/seal-private-page.mjs <plain.html> <out-dir>');
  process.exit(1);
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.startsWith(question)) process.stdout.write(question); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

async function getPassphrase() {
  if (process.env.SEAL_PASSPHRASE) return process.env.SEAL_PASSPHRASE;
  console.log('\nChoose a passphrase (at least 8 characters).');
  console.log('Nothing will appear on screen while you type. That is normal.\n');
  for (;;) {
    const a = await askHidden('Type your passphrase, then press Return: ');
    if (a.length < 8) { console.log('That was shorter than 8 characters. Try again.\n'); continue; }
    const b = await askHidden('Type it once more, then press Return: ');
    if (a !== b) { console.log('Those two did not match. Start again.\n'); continue; }
    return a;
  }
}

// What the unlocked page needs in its own <head> so "Add to Home Screen"
// picks up the right name and icon, and search engines stay away.
const HEAD_EXTRAS = [
  '<meta name="robots" content="noindex,nofollow,noarchive">',
  `<meta name="apple-mobile-web-app-title" content="${APP_NAME}">`,
  '<link rel="apple-touch-icon" href="icon-180.png">',
  '<link rel="manifest" href="manifest.webmanifest">',
].join('');

const b64 = (buf) => Buffer.from(buf).toString('base64');

async function main() {
  let html = readFileSync(inPath, 'utf8');
  html = html.replace(/<head>/i, `<head>${HEAD_EXTRAS}`);
  html = html.replace(/<title>[^<]*<\/title>/i, `<title>${APP_NAME}</title>`);

  const pass = await getPassphrase();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(html));

  const sealed = { v: 1, it: ITERATIONS, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  const shell = readFileSync(new URL('./private-page-shell.html', import.meta.url), 'utf8')
    .replace('__SEALED__', JSON.stringify(sealed));

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'index.html'), shell);
  console.log(`Sealed ${inPath} → ${join(outDir, 'index.html')} (${Math.round(shell.length / 1024)} KB)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
