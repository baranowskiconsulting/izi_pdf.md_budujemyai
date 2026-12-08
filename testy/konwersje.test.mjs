// Testy: node --test testy/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { przygotujMd, mdNaDokument, zrodlaObrazkow } from '../app/md-do-pdf.js';
import { ukladNaMd, pdfNaMd, scalRozstrzelone, podzielLinkami } from '../app/pdf-do-md.js';

const glowny = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pdfmake = require('pdfmake');
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const zasieg = JSON.parse(readFileSync(join(glowny, 'app/vendor/fonts/zasieg.json'), 'utf8'));
const FONTY = join(glowny, 'app/vendor/fonts/').replace(/\\/g, '/');

async function mdNaPdf(md) {
  const { dokument, czcionki } = mdNaDokument(md, { zasieg, adresCzcionek: FONTY, tytul: 'Test' });
  pdfmake.setFonts(czcionki);
  pdfmake.setUrlAccessPolicy(() => false);
  pdfmake.setLocalAccessPolicy((sciezka) => sciezka.replace(/\\/g, '/').startsWith(FONTY));
  return new Uint8Array(await pdfmake.createPdf(dokument).getBuffer());
}

// ---------------------------------------------------------------- MD -> PDF

test('przygotujMd: frontmatter, linki wiki, osadzenia, callouty, komentarze', () => {
  const md = przygotujMd('---\ntytul: x\n---\nA [[Notatka|opis]] i [[Inna#sekcja]] %%ukryte%%\n![[foto.png|200]]\n\n> [!warning]\n> treść\n');
  assert.ok(!md.includes('tytul'));
  assert.match(md, /A opis i Inna/);
  assert.ok(!md.includes('ukryte'));
  assert.match(md, /!\[foto\.png\]\(foto\.png\)/);
  assert.match(md, /> \*\*Uwaga\*\*\n>\n> treść/);
});

test('przygotujMd: callout po pustej linii nie rozbija cytatu', () => {
  const md = przygotujMd('Tekst\n\n> [!tip] Rada\n> treść\n');
  assert.equal(md, 'Tekst\n\n> **Rada**\n>\n> treść\n');
});

test('zrodlaObrazkow zbiera adresy obrazków', () => {
  assert.deepEqual(zrodlaObrazkow('![a](x.png) tekst ![b](https://e.pl/y.jpg)\n![[z.webp]]'), ['x.png', 'https://e.pl/y.jpg', 'z.webp']);
});

test('mdNaDokument: nagłówki, zadania, tabela, czcionki zapasowe i emoji', () => {
  const { dokument, czcionki } = mdNaDokument('# Tytuł\n\n- [ ] a\n- [x] b\n\n| A | B |\n|---|--:|\n| 1 | 2 |\n\nStrzałka → i 🚀 rakieta', { zasieg });
  const [h1, lista, tabela, akapit] = dokument.content;
  assert.equal(h1.headlineLevel, 1);
  assert.equal(h1.fontSize, 22);
  const znaki = lista.stack.map((p) => p.columns[0].text.map((t) => t.text).join(''));
  assert.deepEqual(znaki, ['☐', '☑']);
  assert.equal(tabela.table.body.length, 2);
  assert.equal(tabela.table.body[1][1].alignment, 'right');
  const tekst = akapit.text.map((t) => t.text).join('');
  assert.equal(tekst, 'Strzałka → i rakieta');
  assert.ok(akapit.text.some((t) => t.font === 'Matematyka' && t.text === '→'));
  assert.ok(czcionki.Symbole && czcionki.Matematyka);
});

test('mdNaDokument: bez symboli nie dołącza czcionek zapasowych', () => {
  const { czcionki } = mdNaDokument('Zwykły tekst ąęł.', { zasieg });
  assert.deepEqual(Object.keys(czcionki), ['Roboto', 'RobotoMono']);
});

test('mdNaDokument: obrazek z mapy trafia do PDF, brakujący jako tekst', () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const { dokument } = mdNaDokument('![a](jest.png)\n\n![b](brak.png)', { zasieg, obrazki: new Map([['jest.png', png]]) });
  assert.equal(dokument.content[0].image, png);
  assert.match(dokument.content[1].text, /obraz: b/);
});

// ---------------------------------------------------------------- PDF -> MD (heurystyki)

const el = (tekst, x, y, o = {}) => ({ tekst, x, y, szer: tekst.length * 5, rozmiar: 10, bold: false, italic: false, mono: false, link: null, ...o });

test('ukladNaMd: dzielenie wyrazów, akapity, numer strony', () => {
  const strony = [{
    szerokosc: 600, wysokosc: 800,
    elementy: [
      el('To jest dłuższy akapit, w którym wy-', 50, 700),
      el('raz został podzielony.', 50, 687),
      el('Drugi akapit po przerwie.', 50, 650),
      el('3', 300, 30),
    ],
  }];
  assert.equal(ukladNaMd(strony), 'To jest dłuższy akapit, w którym wyraz został podzielony.\n\nDrugi akapit po przerwie.\n');
});

test('ukladNaMd: powtarzająca się stopka znika, nagłówki po wielkości', () => {
  const strony = [1, 2, 3].map((n) => ({
    szerokosc: 600, wysokosc: 800,
    elementy: [
      el('Raport kwartalny', 50, 780, { rozmiar: 8 }),
      el(`Rozdział ${n}`, 50, 700, { rozmiar: 18 }),
      el('Treść rozdziału jest tutaj.', 50, 670),
      el('Treść rozdziału ciąg dalszy.', 50, 657),
      el(`Strona ${n} z 3`, 280, 30, { rozmiar: 8 }),
    ],
  }));
  const md = ukladNaMd(strony);
  assert.ok(!md.includes('Raport kwartalny'));
  assert.ok(!md.includes('Strona'));
  assert.match(md, /^# Rozdział 1\n\nTreść rozdziału jest tutaj\. Treść rozdziału ciąg dalszy\.\n\n# Rozdział 2/);
});

test('ukladNaMd: listy ze znakami, numerami i kropkami rysowanymi', () => {
  const strony = [{
    szerokosc: 600, wysokosc: 800,
    elementy: [
      el('Tekst główny akapitu.', 50, 720),
      el('•', 56, 700), el('pierwszy', 68, 700),
      el('•', 56, 687), el('drugi', 68, 687),
      el('1.', 56, 650), el('numer', 72, 650),
      el('punkt z kropką narysowaną', 68, 620),
    ],
    kropki: [{ x: 58, y: 623.3 }],
  }];
  assert.equal(ukladNaMd(strony), 'Tekst główny akapitu.\n\n- pierwszy\n- drugi\n\n1. numer\n\n- punkt z kropką narysowaną\n');
});

test('ukladNaMd: pogrubienie, kursywa i kod w linii', () => {
  const strony = [{
    szerokosc: 600, wysokosc: 800,
    elementy: [el('Zwykły', 50, 700), el('gruby', 90, 700, { bold: true }), el('pochyły', 125, 700, { italic: true }), el('npm', 165, 700, { mono: true })],
  }];
  assert.equal(ukladNaMd(strony), 'Zwykły **gruby** *pochyły* `npm`\n');
});

test('scalRozstrzelone i podzielLinkami', () => {
  assert.equal(scalRozstrzelone('R O Z D Z I A Ł  1'), 'ROZDZIAŁ 1');
  assert.equal(scalRozstrzelone('To jest zdanie'), 'To jest zdanie');
  const czesci = podzielLinkami(el('Link do strony teraz', 0, 100), [{ url: 'https://x.pl', x0: 40, x1: 72, y0: 98, y1: 110 }]);
  assert.deepEqual(czesci.map((c) => [c.tekst, c.link]), [['Link do ', null], ['strony', 'https://x.pl'], [' teraz', null]]);
});

// ---------------------------------------------------------------- w obie strony

test('w obie strony: przykład.md -> PDF -> MD zachowuje strukturę', async () => {
  const zrodlo = readFileSync(join(glowny, 'testy/przyklady/przyklad.md'), 'utf8');
  const pdf = await mdNaPdf(zrodlo);
  const { md, stron, bezTekstu } = await pdfNaMd(pdf, pdfjs);
  assert.equal(stron, 1);
  assert.equal(bezTekstu, false);
  for (const fragment of [
    '# Wdrożenie AI w małej firmie',
    'Zażółć gęślą jaźń — **pogrubienie**, *kursywa*',
    '`kod w linii`',
    '[strony BudujemyAI](https://budujemyai.pl/)',
    '## Lista kroków',
    '1. Sprawdź procesy w firmie\n2. Wybierz jedno narzędzie\n   - ChatGPT albo Claude\n   - automatyzacja w n8n\n3. Zmierz efekt → zapisz wnioski ✔',
    '- [ ] zadanie do zrobienia\n- [x] zadanie zrobione',
    '### Tabela kosztów',
    '| Narzędzie | Koszt miesięczny | Uwagi |\n| --- | --- | --- |\n| Claude | 90 zł | plan Pro |',
    '> Zaczynaj od jednego procesu, który zabiera najwięcej czasu.',
    '```\ndef przywitaj(imie):\n    return f"Cześć, {imie}!"\n```',
    'Ostatni akapit z emoji i strzałką ⇒ koniec.',
  ]) {
    assert.ok(md.includes(fragment), `brak w wyniku:\n${fragment}\n\n--- wynik ---\n${md}`);
  }
  assert.ok(!md.includes('1 / 1'), 'numer strony powinien zniknąć');
});

test('w obie strony: długi dokument na kilka stron bez numerów stron', async () => {
  const akapit = 'To jest zdanie testowe o wdrażaniu AI w firmie, które powtarza się wiele razy. ';
  const zrodlo = Array.from({ length: 12 }, (_, i) => `## Część ${i + 1}\n\n${akapit.repeat(8)}`).join('\n\n');
  const { md, stron } = await pdfNaMd(await mdNaPdf(zrodlo), pdfjs);
  assert.ok(stron >= 3);
  // poziom nagłówka liczony od największej czcionki w pliku: tu same "##" -> "#"
  assert.equal((md.match(/^# Część \d+$/gm) || []).length, 12, md.slice(0, 600));
  assert.ok(!/^\d+ \/ \d+$/m.test(md));
  // akapit przechodzący przez stronę zostaje jednym akapitem
  assert.equal((md.match(/^To jest zdanie/gm) || []).length, 12);
});

test('PDF bez tekstu (skan) jest rozpoznany', async () => {
  const pdf = await new Promise((ok, zle) => {
    pdfmake.setFonts({ Roboto: { normal: FONTY + 'Roboto-Regular.ttf' } });
    pdfmake.createPdf({ content: [{ canvas: [{ type: 'rect', x: 0, y: 0, w: 200, h: 100, color: '#888' }] }] }).getBuffer().then(ok, zle);
  });
  const wynik = await pdfNaMd(new Uint8Array(pdf), pdfjs);
  assert.equal(wynik.bezTekstu, true);
});
