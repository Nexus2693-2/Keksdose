// Setzt vor dem Veröffentlichen den Stand der Website:
// - „N Rezepte“ in den Seiten auf die tatsächliche Zahl aus public/recipes.js
// - VERSION in public/sw.js auf Datum + Commit, damit die Offline-Hülle erneuert wird
// Aufruf: node tools/stamp.mjs [--sha <commit>] [--dry]
// Ohne --sha wird der lokale Git-Stand gelesen (oder „lokal“ eingesetzt).
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const shaIndex = args.indexOf('--sha');
const givenSha = shaIndex >= 0 ? String(args[shaIndex + 1] || '') : '';

function gitSha() {
  if (givenSha) return givenSha;
  try {
    return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
  } catch (err) {
    return 'lokal';
  }
}

// Rezeptzahl direkt aus den Daten lesen – nicht aus dem Text raten.
const recipesSource = readFileSync('public/recipes.js', 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(recipesSource, sandbox, { filename: 'public/recipes.js' });
const total = Array.isArray(sandbox.window.RECIPES) ? sandbox.window.RECIPES.length : 0;
if (!total) throw new Error('Keine Rezepte in public/recipes.js gefunden.');

const COUNT_FILES = ['public/index.html', 'public/manifest.webmanifest', 'public/downloads/index.html'];
// In diesen Dateien meint jede Angabe „N Rezepte“ den ganzen Bestand.
const COUNT_PATTERNS = [
  [/\b\d{1,4} erprobte Rezepte\b/g, `${total} erprobte Rezepte`],
  [/\b\d{1,4} Rezepte\b/g, `${total} Rezepte`]
];
const changes = [];

for (const file of COUNT_FILES) {
  const before = readFileSync(file, 'utf8');
  let after = before;
  const old = [];
  for (const [pattern, replacement] of COUNT_PATTERNS) {
    const hits = after.match(pattern);
    if (hits) old.push(...hits);
    after = after.replace(pattern, replacement);
  }
  if (after !== before) {
    changes.push(`${file}: ${old.join(', ')} → ${total} Rezepte`);
    if (!dry) writeFileSync(file, after);
  }
}

const sha = gitSha();
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = `keksdose-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`
  + `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}-${sha.slice(0, 7)}`;

const swFile = 'public/sw.js';
const swBefore = readFileSync(swFile, 'utf8');
const swAfter = swBefore.replace(/const VERSION = '[^']*';/, `const VERSION = '${stamp}';`);
if (swAfter !== swBefore) {
  const old = swBefore.match(/const VERSION = '([^']*)';/);
  changes.push(`${swFile}: ${old ? old[1] : '?'} → ${stamp}`);
  if (!dry) writeFileSync(swFile, swAfter);
}

console.log(`${total} Rezepte · Offline-Version ${stamp}`);
if (changes.length) changes.forEach((line) => console.log('  ' + line));
else console.log('  alles schon auf dem neuesten Stand');
if (dry) console.log('  (Probelauf – nichts geschrieben)');
