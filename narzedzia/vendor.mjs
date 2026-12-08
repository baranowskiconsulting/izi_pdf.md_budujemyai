// Kopiuje biblioteki z node_modules do app/vendor/ (aplikacja nie ma kroku budowania).
// Uruchom po zmianie wersji w package.json: node narzedzia/vendor.mjs
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const glowny = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(glowny, 'node_modules');
const cel = join(glowny, 'app', 'vendor');

const pliki = [
  ['pdfjs-dist/build/pdf.min.mjs', 'pdf.min.mjs'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['pdfjs-dist/LICENSE', 'licencje/pdfjs-LICENSE.txt'],
  ['pdfmake/build/pdfmake.min.js', 'pdfmake.min.js'],
  ['pdfmake/LICENSE', 'licencje/pdfmake-LICENSE.txt'],
  ['markdown-it/dist/browser/markdown-it.esm.min.mjs', 'markdown-it.esm.min.mjs'],
  ['markdown-it/LICENSE', 'licencje/markdown-it-LICENSE.txt'],
  ['pdfmake/build/fonts/Roboto/Roboto-Regular.ttf', 'fonts/Roboto-Regular.ttf'],
  ['pdfmake/build/fonts/Roboto/Roboto-Medium.ttf', 'fonts/Roboto-Medium.ttf'],
  ['pdfmake/build/fonts/Roboto/Roboto-Italic.ttf', 'fonts/Roboto-Italic.ttf'],
  ['pdfmake/build/fonts/Roboto/Roboto-MediumItalic.ttf', 'fonts/Roboto-MediumItalic.ttf'],
  ['@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf', 'fonts/RobotoMono-Regular.ttf'],
  ['@expo-google-fonts/roboto-mono/700Bold/RobotoMono_700Bold.ttf', 'fonts/RobotoMono-Bold.ttf'],
  ['@expo-google-fonts/roboto-mono/LICENSE_FONT', 'licencje/roboto-mono-OFL.txt'],
  ['@expo-google-fonts/noto-sans-symbols-2/400Regular/NotoSansSymbols2_400Regular.ttf', 'fonts/NotoSansSymbols2-Regular.ttf'],
  ['@expo-google-fonts/noto-sans-symbols-2/LICENSE_FONT', 'licencje/noto-sans-symbols-2-OFL.txt'],
  ['@expo-google-fonts/noto-sans-math/400Regular/NotoSansMath_400Regular.ttf', 'fonts/NotoSansMath-Regular.ttf'],
  ['@expo-google-fonts/noto-sans-math/LICENSE_FONT', 'licencje/noto-sans-math-OFL.txt'],
];

// pdf.js: mapy znaków (CMap) dla czcionek CID i dekodery wasm (ładowane tylko, gdy PDF ich potrzebuje)
for (const plik of ['openjpeg.wasm', 'openjpeg_nowasm_fallback.js', 'jbig2.wasm', 'jbig2_nowasm_fallback.js', 'qcms_bg.wasm',
  'LICENSE_OPENJPEG', 'LICENSE_PDFJS_OPENJPEG', 'LICENSE_JBIG2', 'LICENSE_PDFJS_JBIG2', 'LICENSE_QCMS', 'LICENSE_PDFJS_QCMS']) {
  pliki.push([`pdfjs-dist/wasm/${plik}`, `wasm/${plik}`]);
}

rmSync(cel, { recursive: true, force: true });
for (const [z, na] of pliki) {
  mkdirSync(dirname(join(cel, na)), { recursive: true });
  cpSync(join(nm, z), join(cel, na));
  console.log('vendor/' + na);
}
cpSync(join(nm, 'pdfjs-dist/cmaps'), join(cel, 'cmaps'), { recursive: true });
console.log('vendor/cmaps/');

// Zasieg znakow czcionek (przedzialy kodow), zeby md-do-pdf.js wiedzial,
// ktore znaki pisac czcionka zapasowa (strzalki, ptaszki) albo pominac.
const fontkit = createRequire(import.meta.url)('fontkit');
function zasieg(plik) {
  const font = fontkit.openSync(join(cel, 'fonts', plik));
  const kody = [...font.characterSet].filter((k) => k > 31).sort((a, b) => a - b);
  const przedzialy = [];
  for (const k of kody) {
    const ost = przedzialy[przedzialy.length - 1];
    if (ost && k === ost[1] + 1) ost[1] = k; else przedzialy.push([k, k]);
  }
  return przedzialy;
}
const mapa = {
  Roboto: zasieg('Roboto-Regular.ttf'),
  RobotoMono: zasieg('RobotoMono-Regular.ttf'),
  Symbole: zasieg('NotoSansSymbols2-Regular.ttf'),
  Matematyka: zasieg('NotoSansMath-Regular.ttf'),
};
// wysokość linii czcionki tak, jak liczy ją pdfkit: (ascent - descent) / unitsPerEm
const wysokosc = (plik) => {
  const font = fontkit.openSync(join(cel, 'fonts', plik));
  return Number(((font.ascent - font.descent) / font.unitsPerEm).toFixed(4));
};
mapa.wysokosc = {
  Roboto: wysokosc('Roboto-Regular.ttf'),
  RobotoMono: wysokosc('RobotoMono-Regular.ttf'),
  Symbole: wysokosc('NotoSansSymbols2-Regular.ttf'),
  Matematyka: wysokosc('NotoSansMath-Regular.ttf'),
};
console.log('wysokosci linii', mapa.wysokosc);
writeFileSync(join(cel, 'fonts', 'zasieg.json'), JSON.stringify(mapa));
console.log('vendor/fonts/zasieg.json');
