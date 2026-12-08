// Markdown -> opis dokumentu pdfmake. Czyste funkcje: bez DOM i bez sieci,
// dzięki temu te same moduły działają w przeglądarce i w testach (Node).
import MarkdownIt from './vendor/markdown-it.esm.min.mjs';

const AKCENT = '#5b43d6';
const SZARY = '#6b6a73';
const SZEROKOSC = 495; // A4 (595 pt) minus marginesy 50 + 50
const wysokoscLinii = 1.3;

const md = new MarkdownIt({ html: true, linkify: true, breaks: true });

const NAZWY_CALLOUTOW = {
  note: 'Notatka', abstract: 'Streszczenie', summary: 'Streszczenie', info: 'Informacja',
  todo: 'Do zrobienia', tip: 'Wskazówka', hint: 'Wskazówka', important: 'Ważne',
  success: 'Gotowe', check: 'Gotowe', done: 'Gotowe', question: 'Pytanie', help: 'Pytanie',
  faq: 'Pytanie', warning: 'Uwaga', caution: 'Uwaga', attention: 'Uwaga', failure: 'Błąd',
  fail: 'Błąd', missing: 'Brak', danger: 'Niebezpieczeństwo', error: 'Błąd', bug: 'Błąd',
  example: 'Przykład', quote: 'Cytat', cite: 'Cytat',
};

// Emoji, których nie ma w czcionkach PDF, zamieniamy na podobne znaki.
const ZAMIANY = new Map([
  ['✅', '✔'], ['☑️', '☑'], ['✔️', '✔'], ['❌', '✗'], ['❎', '✗'], ['⚠️', '⚠'],
  ['➡️', '→'], ['⬅️', '←'], ['⬆️', '↑'], ['⬇️', '↓'], ['👉', '→'], ['⭐', '★'],
  ['❗', '!'], ['❓', '?'], ['💡', '★'], ['📌', '•'], ['🔹', '•'], ['🔸', '•'],
]);

/** Obsidian i zwykły Markdown -> Markdown zrozumiały dla markdown-it. */
export function przygotujMd(tekst) {
  let t = String(tekst).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  // frontmatter YAML na początku pliku
  t = t.replace(/^---\n[\s\S]*?\n---[ \t]*(\n|$)/, '');
  // komentarze Obsidiana %% ... %%
  t = t.replace(/%%[\s\S]*?%%/g, '');
  // osadzenia obrazków ![[plik.png|300]] -> ![plik.png](plik.png)
  t = t.replace(/!\[\[([^\]|#]+?\.(?:png|jpe?g|gif|webp|svg|bmp|avif))(?:[|#][^\]]*)?\]\]/gi,
    (_, plik) => `![${plik}](${encodeURI(plik.trim())})`);
  // pozostałe osadzenia i linki wiki: ![[notatka]] / [[notatka|tekst]] -> tekst
  t = t.replace(/!?\[\[([^\]|]+?)(?:\|([^\]]+))?\]\]/g, (_, cel, opis) => (opis || cel.replace(/#.*$/, '')).trim());
  // callouty: > [!warning]- Tytuł -> > **Tytuł**
  t = t.replace(/^([ \t]*>[ \t]*)\[!([\w-]+)\][+-]?[ \t]*(.*)$/gm, (_, pocz, typ, tytul) => {
    const nazwa = tytul.trim() || NAZWY_CALLOUTOW[typ.toLowerCase()] || typ;
    return `${pocz}**${nazwa}**\n${pocz.trimEnd()}`;
  });
  // ==zakreślenie== -> pogrubienie (PDF nie ma markera)
  t = t.replace(/==([^=\n]+)==/g, '**$1**');
  return t;
}

/** Adresy obrazków z dokumentu (żeby interfejs mógł je wcześniej pobrać). */
export function zrodlaObrazkow(tekst) {
  const zrodla = new Set();
  const idz = (tokeny) => {
    for (const tk of tokeny) {
      if (tk.type === 'image') zrodla.add(tk.attrGet('src'));
      if (tk.children) idz(tk.children);
    }
  };
  idz(md.parse(przygotujMd(tekst), {}));
  return [...zrodla].filter(Boolean);
}

// ---------- czcionki zapasowe ----------

function wZasiegu(przedzialy, kod) {
  let lo = 0;
  let hi = przedzialy.length - 1;
  while (lo <= hi) {
    const s = (lo + hi) >> 1;
    if (kod < przedzialy[s][0]) hi = s - 1;
    else if (kod > przedzialy[s][1]) lo = s + 1;
    else return true;
  }
  return false;
}

function ujednolicZnaki(tekst) {
  let t = tekst;
  for (const [z, na] of ZAMIANY) t = t.split(z).join(na);
  return t.replace(/[︎️‍]/g, '');
}

/**
 * Dzieli fragment tekstu na kawałki: znaki, których brak w czcionce głównej,
 * dostają czcionkę zapasową (strzałki, ptaszki), a nieznane znaki (emoji) znikają.
 */
function rozbijNaCzcionki(fragment, zasieg, uzyte) {
  if (!zasieg || typeof fragment.text !== 'string') return [fragment];
  const glowna = fragment.font === 'RobotoMono' ? zasieg.RobotoMono : zasieg.Roboto;
  const wynik = [];
  let biezacy = null;
  let biezacaCzcionka;
  let poprzedni = '';
  let pominieto = false;
  for (const znak of ujednolicZnaki(fragment.text)) {
    const kod = znak.codePointAt(0);
    let czcionka;
    if (kod < 32 || wZasiegu(glowna, kod)) czcionka = fragment.font;
    else if (wZasiegu(zasieg.Symbole, kod)) czcionka = 'Symbole';
    else if (wZasiegu(zasieg.Matematyka, kod)) czcionka = 'Matematyka';
    else { pominieto = true; continue; } // znaku nie ma w żadnej czcionce (np. emoji)
    // po usuniętym emoji nie zostawiamy podwójnej spacji
    if (pominieto && znak === ' ' && (poprzedni === ' ' || poprzedni === '')) { pominieto = false; continue; }
    pominieto = false;
    poprzedni = znak;
    if (czcionka === 'Symbole' || czcionka === 'Matematyka') uzyte.add(czcionka);
    if (biezacy && czcionka === biezacaCzcionka) {
      biezacy.text += znak;
    } else {
      biezacy = { ...fragment, text: znak };
      if (czcionka) biezacy.font = czcionka; else delete biezacy.font;
      if (czcionka === 'Symbole' || czcionka === 'Matematyka') {
        // czcionki zapasowe mają wyższe linie niż Roboto: wyrównujemy, żeby nie rozpychały akapitu
        const w = zasieg.wysokosc || {};
        biezacy.lineHeight = (fragment.lineHeight || wysokoscLinii) * (w.Roboto || 1) / (w[czcionka] || 1);
      }
      biezacaCzcionka = czcionka;
      wynik.push(biezacy);
    }
  }
  return wynik;
}

// ---------- tekst w linii ----------

function bezTagow(html) {
  return html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/** Tokeny inline -> lista fragmentów pdfmake ({text, bold, italics, ...}). */
function fragmentyInline(dzieci, kontekst) {
  const wynik = [];
  const styl = { bold: false, italics: false, strike: false, link: null };
  const dodaj = (text, dodatki = {}) => {
    if (!text) return;
    const f = { text };
    if (styl.bold || kontekst.pogrubione) f.bold = true;
    if (styl.italics) f.italics = true;
    if (styl.strike) f.decoration = 'lineThrough';
    if (styl.link) {
      f.link = styl.link;
      f.color = AKCENT;
      f.decoration = 'underline';
    }
    Object.assign(f, dodatki);
    wynik.push(f);
  };
  for (const tk of dzieci || []) {
    switch (tk.type) {
      case 'text': dodaj(tk.content); break;
      case 'softbreak':
      case 'hardbreak': dodaj('\n'); break;
      case 'strong_open': styl.bold = true; break;
      case 'strong_close': styl.bold = false; break;
      case 'em_open': styl.italics = true; break;
      case 'em_close': styl.italics = false; break;
      case 's_open': styl.strike = true; break;
      case 's_close': styl.strike = false; break;
      case 'link_open': {
        const href = tk.attrGet('href') || '';
        styl.link = /^(https?:|mailto:|tel:)/i.test(href) ? href : null;
        break;
      }
      case 'link_close': styl.link = null; break;
      case 'code_inline':
        dodaj(tk.content, { font: 'RobotoMono', fontSize: 9.5, background: '#efedf7', color: '#2b2a33' });
        break;
      case 'image': {
        const alt = tk.content || tk.attrGet('alt') || 'obraz';
        dodaj(`[obraz: ${alt}]`, { italics: true, color: SZARY });
        break;
      }
      case 'html_inline': dodaj(bezTagow(tk.content)); break;
      default: if (tk.content) dodaj(tk.content);
    }
  }
  return wynik.flatMap((f) => rozbijNaCzcionki(f, kontekst.zasieg, kontekst.uzyte));
}

// ---------- bloki ----------

/** Zwraca indeks tokenu zamykającego dla tokenu otwierającego na pozycji i. */
function koniecBloku(tokeny, i) {
  let poziom = 0;
  for (let j = i; j < tokeny.length; j++) {
    poziom += tokeny[j].nesting;
    if (poziom === 0) return j;
  }
  return tokeny.length - 1;
}

const ROZMIARY_NAGLOWKOW = { h1: 22, h2: 17, h3: 14, h4: 12.5, h5: 11, h6: 10.5 };

function obrazekBlok(tk, kontekst) {
  const src = tk.attrGet('src');
  const dane = kontekst.obrazki?.get(src);
  const alt = tk.content || 'obraz';
  if (!dane) return { text: `[obraz: ${alt}]`, italics: true, color: SZARY, margin: [0, 0, 0, 8] };
  return { image: dane, maxWidth: SZEROKOSC, maxHeight: 640, margin: [0, 4, 0, 10] };
}

/** Akapit złożony tylko z obrazków (i odstępów) -> osobne bloki obrazków. */
function tylkoObrazki(inline) {
  const dzieci = inline.children || [];
  return dzieci.some((d) => d.type === 'image')
    && dzieci.every((d) => d.type === 'image' || d.type === 'softbreak' || d.type === 'hardbreak'
      || (d.type === 'text' && !d.content.trim()));
}

function zadanie(fragmenty) {
  // "[ ] zadanie" / "[x] zadanie" na początku punktu listy
  const pierwszy = fragmenty[0];
  if (!pierwszy || typeof pierwszy.text !== 'string') return null;
  const m = /^\[([ xX])\]\s+/.exec(pierwszy.text);
  if (!m) return null;
  pierwszy.text = pierwszy.text.slice(m[0].length);
  return m[1] === ' ' ? '☐' : '☑';
}

function bloki(tokeny, od, do_, kontekst) {
  const wynik = [];
  for (let i = od; i < do_; i++) {
    const tk = tokeny[i];
    switch (tk.type) {
      case 'heading_open': {
        const inline = tokeny[i + 1];
        const poziom = Number(tk.tag.slice(1));
        wynik.push({
          text: fragmentyInline(inline.children, { ...kontekst, pogrubione: true }),
          fontSize: ROZMIARY_NAGLOWKOW[tk.tag],
          bold: true,
          color: poziom <= 2 ? '#1b1a22' : '#2b2a33',
          margin: [0, poziom === 1 ? 6 : 12, 0, poziom <= 2 ? 8 : 5],
          headlineLevel: poziom,
          outline: poziom <= 3,
        });
        i = koniecBloku(tokeny, i);
        break;
      }
      case 'paragraph_open': {
        const inline = tokeny[i + 1];
        if (tylkoObrazki(inline)) {
          for (const d of inline.children) if (d.type === 'image') wynik.push(obrazekBlok(d, kontekst));
        } else {
          wynik.push({ text: fragmentyInline(inline.children, kontekst), margin: [0, 0, 0, kontekst.wLiscie ? 2 : 8] });
        }
        i = koniecBloku(tokeny, i);
        break;
      }
      case 'bullet_list_open':
      case 'ordered_list_open': {
        // Listy jako kolumny ze znakiem tekstowym ("•", "1."), a nie rysowanym kółkiem:
        // dzięki temu po zamianie PDF -> MD lista wraca jako lista.
        const koniec = koniecBloku(tokeny, i);
        const numerowana = tk.type === 'ordered_list_open';
        let numer = numerowana ? Number(tk.attrGet('start')) || 1 : 0;
        const punkty = [];
        for (let j = i + 1; j < koniec; j++) {
          if (tokeny[j].type !== 'list_item_open') continue;
          const kp = koniecBloku(tokeny, j);
          const tresc = bloki(tokeny, j + 1, kp, { ...kontekst, wLiscie: true });
          let znak = numerowana ? `${numer++}.` : '•';
          if (!numerowana && tresc[0] && Array.isArray(tresc[0].text)) znak = zadanie(tresc[0].text) || znak;
          const ostatni = tresc[tresc.length - 1];
          if (ostatni && !ostatni.ul && !ostatni.columns) ostatni.margin = [0, 0, 0, 2];
          punkty.push({
            columns: [
              { width: numerowana ? 16 + 5 * Math.max(0, String(numer).length - 1) : 12,
                text: rozbijNaCzcionki({ text: znak }, kontekst.zasieg, kontekst.uzyte) },
              { width: '*', stack: tresc.length ? tresc : [{ text: ' ' }] },
            ],
            columnGap: 2,
          });
          j = kp;
        }
        wynik.push({ stack: punkty, margin: [kontekst.wLiscie ? 2 : 6, 0, 0, kontekst.wLiscie ? 0 : 8] });
        i = koniec;
        break;
      }
      case 'blockquote_open': {
        const koniec = koniecBloku(tokeny, i);
        const tresc = bloki(tokeny, i + 1, koniec, kontekst);
        if (tresc.length) {
          const ostatni = tresc[tresc.length - 1];
          ostatni.margin = [...(ostatni.margin || [0, 0, 0, 0]).slice(0, 3), 0];
        }
        wynik.push({
          table: { widths: ['*'], body: [[{ stack: tresc, color: '#3d3c45' }]] },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: (k) => (k === 0 ? 3 : 0),
            vLineColor: () => AKCENT,
            paddingLeft: () => 12, paddingRight: () => 8, paddingTop: () => 4, paddingBottom: () => 4,
            fillColor: () => '#f6f4fd',
          },
          margin: [0, 2, 0, 10],
        });
        i = koniec;
        break;
      }
      case 'fence':
      case 'code_block': {
        const kod = tk.content.replace(/\n$/, '');
        wynik.push({
          table: {
            widths: ['*'],
            body: [[{
              text: rozbijNaCzcionki({ text: kod, font: 'RobotoMono', lineHeight: 1.15 }, kontekst.zasieg, kontekst.uzyte),
              font: 'RobotoMono', fontSize: 8.5, lineHeight: 1.15, preserveLeadingSpaces: true, color: '#22212a',
            }]],
          },
          layout: {
            hLineWidth: () => 0, vLineWidth: () => 0,
            paddingLeft: () => 10, paddingRight: () => 10, paddingTop: () => 8, paddingBottom: () => 8,
            fillColor: () => '#f3f2f0',
          },
          margin: [0, 2, 0, 10],
        });
        break;
      }
      case 'hr':
        wynik.push({
          canvas: [{ type: 'line', x1: 0, y1: 0, x2: SZEROKOSC - (kontekst.wLiscie ? 30 : 0), y2: 0, lineWidth: 0.8, lineColor: '#d9d6cf' }],
          margin: [0, 8, 0, 14],
        });
        break;
      case 'table_open': {
        const koniec = koniecBloku(tokeny, i);
        const wiersze = [];
        let naglowkowe = 0;
        let wiersz = null;
        let wNaglowku = false;
        for (let j = i + 1; j < koniec; j++) {
          const t = tokeny[j];
          if (t.type === 'thead_open') wNaglowku = true;
          else if (t.type === 'thead_close') wNaglowku = false;
          else if (t.type === 'tr_open') wiersz = [];
          else if (t.type === 'tr_close') {
            wiersze.push(wiersz);
            if (wNaglowku) naglowkowe++;
          } else if (t.type === 'th_open' || t.type === 'td_open') {
            const wyr = /text-align:\s*(left|right|center)/.exec(t.attrGet('style') || '');
            const komorka = { text: fragmentyInline(tokeny[j + 1].children, { ...kontekst, pogrubione: t.type === 'th_open' }) };
            if (wyr) komorka.alignment = wyr[1];
            if (t.type === 'th_open') komorka.fillColor = '#efedf7';
            wiersz.push(komorka);
            j = koniecBloku(tokeny, j);
          }
        }
        const kolumny = Math.max(1, ...wiersze.map((w) => w.length));
        for (const w of wiersze) while (w.length < kolumny) w.push({ text: '' });
        if (wiersze.length) {
          wynik.push({
            table: { headerRows: naglowkowe, widths: Array(kolumny).fill('*'), body: wiersze },
            layout: {
              hLineWidth: () => 0.6, vLineWidth: () => 0.6,
              hLineColor: () => '#d9d6cf', vLineColor: () => '#d9d6cf',
              paddingLeft: () => 6, paddingRight: () => 6, paddingTop: () => 4, paddingBottom: () => 4,
            },
            fontSize: 9.5,
            margin: [0, 2, 0, 10],
          });
        }
        i = koniec;
        break;
      }
      case 'html_block': {
        const tekst = bezTagow(tk.content).trim();
        if (tekst) wynik.push({ text: fragmentyInline([{ type: 'text', content: tekst }], kontekst), margin: [0, 0, 0, 8] });
        break;
      }
      default:
        if (tk.nesting === 1) i = koniecBloku(tokeny, i);
    }
  }
  return wynik;
}

/**
 * Markdown -> { dokument, czcionki } dla pdfmake.
 * opcje.zasieg — zawartość vendor/fonts/zasieg.json,
 * opcje.obrazki — Map(adres -> dataURL PNG/JPEG), opcje.tytul — tytuł PDF.
 */
export function mdNaDokument(tekst, opcje = {}) {
  const uzyte = new Set();
  const kontekst = { zasieg: opcje.zasieg, obrazki: opcje.obrazki, uzyte, wLiscie: false };
  const tokeny = md.parse(przygotujMd(tekst), {});
  const tresc = bloki(tokeny, 0, tokeny.length, kontekst);
  if (!tresc.length) tresc.push({ text: ' ' });
  const dokument = {
    pageSize: 'A4',
    pageMargins: [50, 50, 50, 56],
    info: { title: opcje.tytul || 'Dokument', creator: 'izi_pdf/.md BudujemyAI', producer: 'izi_pdf/.md BudujemyAI' },
    content: tresc,
    defaultStyle: { font: 'Roboto', fontSize: 10.5, lineHeight: wysokoscLinii, color: '#22212a' },
    footer: (strona, stron) => ({ text: `${strona} / ${stron}`, alignment: 'center', fontSize: 8, color: '#9a99a3', margin: [0, 20, 0, 0] }),
    // nagłówek nie zostaje sam na dole strony
    pageBreakBefore: (wezel, pozniej) => Boolean(wezel.headlineLevel)
      && wezel.startPosition.top > 680 && pozniej.length > 0
      && !pozniej[0].headlineLevel && wezel.pageNumbers.length === 1,
  };
  return { dokument, czcionki: czcionkiPdf(opcje.adresCzcionek || '', uzyte) };
}

/** Definicje czcionek pdfmake; zapasowe dołączane tylko, gdy są potrzebne. */
export function czcionkiPdf(baza, uzyte = new Set()) {
  const jedna = (plik) => ({ normal: baza + plik, bold: baza + plik, italics: baza + plik, bolditalics: baza + plik });
  const czcionki = {
    Roboto: {
      normal: baza + 'Roboto-Regular.ttf',
      bold: baza + 'Roboto-Medium.ttf',
      italics: baza + 'Roboto-Italic.ttf',
      bolditalics: baza + 'Roboto-MediumItalic.ttf',
    },
    RobotoMono: {
      normal: baza + 'RobotoMono-Regular.ttf',
      bold: baza + 'RobotoMono-Bold.ttf',
      italics: baza + 'RobotoMono-Regular.ttf',
      bolditalics: baza + 'RobotoMono-Bold.ttf',
    },
  };
  if (uzyte.has('Symbole')) czcionki.Symbole = jedna('NotoSansSymbols2-Regular.ttf');
  if (uzyte.has('Matematyka')) czcionki.Matematyka = jedna('NotoSansMath-Regular.ttf');
  return czcionki;
}
