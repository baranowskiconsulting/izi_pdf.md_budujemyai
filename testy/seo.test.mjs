// SEO: pliki dla wyszukiwarek, znaczniki w <head>, dane strukturalne zgodne z widoczną treścią.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
const czytaj = (plik) => readFileSync(join(app, plik), 'utf8');
const DOMENA = 'https://pdf.md.budujemyai.pl/';
const odkoduj = (t) => t.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const index = czytaj('index.html');

test('robots.txt i sitemap.xml wskazują publiczną domenę, nie vercel.app', () => {
  const robots = czytaj('robots.txt');
  assert.match(robots, /^Sitemap: https:\/\/pdf\.md\.budujemyai\.pl\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /Disallow:\s*\/\s*$/m);
  const adresy = [...czytaj('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(adresy, [DOMENA, DOMENA + 'polityka-prywatnosci.html']);
  assert.ok(!/vercel\.app/.test(robots + czytaj('sitemap.xml') + index));
});

test('strona główna: tytuł, opis, canonical, Open Graph, jedna h1', () => {
  const tytul = odkoduj(/<title>([^<]+)<\/title>/.exec(index)[1]);
  const opis = odkoduj(/<meta name="description" content="([^"]+)"/.exec(index)[1]);
  assert.ok(tytul.length <= 60, tytul);
  assert.ok(opis.length >= 140 && opis.length <= 160, `${opis.length}: ${opis}`);
  assert.match(index, /<link rel="canonical" href="https:\/\/pdf\.md\.budujemyai\.pl\/">/);
  for (const w of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card']) assert.ok(index.includes(w), w);
  assert.equal((index.match(/<h1[\s>]/g) || []).length, 1);
  const png = readFileSync(join(app, 'og.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('polityka prywatności: canonical i jedna h1', () => {
  const p = czytaj('polityka-prywatnosci.html');
  assert.match(p, /<link rel="canonical" href="https:\/\/pdf\.md\.budujemyai\.pl\/polityka-prywatnosci\.html">/);
  assert.equal((p.match(/<h1[\s>]/g) || []).length, 1);
});

test('JSON-LD: poprawny JSON, wspólne @id z danielbaranowski.pl, FAQ = widoczne pytania', () => {
  const blok = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(index)[1];
  const dane = JSON.parse(blok.replace(/<\\\//g, '</'));
  const typy = dane['@graph'].map((x) => x['@type']);
  assert.deepEqual(typy, ['WebApplication', 'Person', 'Organization', 'WebSite', 'FAQPage']);
  const aplikacja = dane['@graph'][0];
  assert.equal(aplikacja.author['@id'], 'https://danielbaranowski.pl/#daniel');
  assert.equal(aplikacja.publisher['@id'], 'https://budujemyai.pl/#organizacja');
  assert.equal(aplikacja.offers.price, '0');

  const zSchematu = dane['@graph'][4].mainEntity.map((q) => [q.name, q.acceptedAnswer.text]);
  const naStronie = [...index.matchAll(/<summary>([^<]+)<\/summary>\s*<p>([^<]+)<\/p>/g)].map((m) => [odkoduj(m[1]), odkoduj(m[2])]);
  assert.equal(zSchematu.length, 6);
  assert.deepEqual(naStronie, zSchematu); // Google wymaga zgodności widocznej treści ze schematem
});

test('nagłówek: przycisk Autor prowadzi do danielbaranowski.pl, obok RepoGithub', () => {
  for (const strona of [index, czytaj('polityka-prywatnosci.html')]) {
    assert.match(strona, /<a class="przycisk maly autor" href="https:\/\/danielbaranowski\.pl"[^>]*><small>Autor:<\/small><span>Daniel Baranowski<\/span><\/a>/);
  }
  assert.ok(index.indexOf('class="przycisk maly autor"') < index.indexOf('>RepoGithub<'));
});

test('vercel.json: adres vercel.app przekierowuje na domenę na stałe, także stronę główną', () => {
  // „/(.*)”, nie „/:path*” — ta druga postać na Vercelu nie łapie samej strony głównej „/” (sprawdzone 2026-12-19)
  const v = JSON.parse(czytaj('vercel.json'));
  const r = v.redirects.find((x) => x.has?.[0]?.value === 'pdf-md-budujemyai.vercel.app');
  assert.ok(r);
  assert.equal(r.source, '/(.*)');
  assert.equal(r.destination, DOMENA + '$1');
  assert.equal(r.permanent, true);
});
