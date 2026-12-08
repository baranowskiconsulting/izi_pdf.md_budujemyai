// Ustawia numer wersji w app/wersja.txt, app/sw.js (nowa pamięć offline) i package.json.
// Użycie: node narzedzia/wersja.mjs 1.0.1
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const wersja = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(wersja || '')) {
  console.error('Podaj wersje, np. node narzedzia/wersja.mjs 1.0.1');
  process.exit(1);
}
const glowny = join(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(glowny, 'app/wersja.txt'), wersja);
const sw = join(glowny, 'app/sw.js');
writeFileSync(sw, readFileSync(sw, 'utf8').replace(/const WERSJA = '[^']+';/, `const WERSJA = '${wersja}';`));
const pkg = join(glowny, 'package.json');
writeFileSync(pkg, readFileSync(pkg, 'utf8').replace(/"version": "[^"]+"/, `"version": "${wersja}"`));
console.log('wersja', wersja);
