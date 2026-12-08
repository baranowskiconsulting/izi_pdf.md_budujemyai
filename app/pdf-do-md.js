// PDF -> Markdown. Dwie części:
//  1) odczytajPdf(dane, pdfjs) — wyciąga z PDF elementy tekstu z pozycją i czcionką (pdf.js),
//  2) ukladNaMd(strony) — czyste heurystyki: linie -> bloki -> Markdown (testowane bez PDF).

const ZNAKI_LISTY = /^([•●▪◦‣∙·○■□–—*-])\s*/;
const ZNAKI_ZADAN = { '☐': '[ ]', '☑': '[x]', '☒': '[x]' };
const NUMER_LISTY = /^(\d{1,3}|[a-z])[.)]\s+/;
const NUMER_STRONY = /^(strona\s+)?\d{1,4}(\s*(\/|z|of|из)\s*\d{1,4})?$|^-\s*\d{1,4}\s*-$|^page\s+\d+(\s+of\s+\d+)?$/i;

const mediana = (liczby) => {
  if (!liczby.length) return 0;
  const p = [...liczby].sort((a, b) => a - b);
  const s = p.length >> 1;
  return p.length % 2 ? p[s] : (p[s - 1] + p[s]) / 2;
};
const zaokr = (x) => Math.round(x * 2) / 2;

// ---------------------------------------------------------------- 1) odczyt PDF

/**
 * Czyta PDF przez pdf.js. Zwraca [{szerokosc, wysokosc, elementy:[{tekst,x,y,szer,rozmiar,bold,italic,mono,link}]}].
 * Współrzędne jak w PDF: y rośnie do góry.
 */
export async function odczytajPdf(dane, pdfjs, postep = () => {}, opcjeDokumentu = {}) {
  const zadanie = pdfjs.getDocument({
    data: dane, fontExtraProperties: true, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
    ...opcjeDokumentu,
  });
  const doc = await zadanie.promise;
  const strony = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      postep(n, doc.numPages);
      const strona = await doc.getPage(n);
      const [x0, y0, x1, y1] = strona.view;
      const tekst = await strona.getTextContent();
      // lista operacji ładuje też czcionki (nazwy -> pogrubienie, kursywa)
      const operacje = await strona.getOperatorList();
      const kropki = znajdzKropki(operacje, pdfjs.OPS, x0, y0);
      const linki = (await strona.getAnnotations())
        .filter((a) => a.subtype === 'Link' && a.url)
        .map((a) => ({ url: a.url, rect: a.rect }));
      const czcionki = new Map();
      const czcionka = (id) => {
        if (!czcionki.has(id)) {
          let nazwa = '';
          let mono = false;
          try {
            const f = strona.commonObjs.get(id);
            nazwa = f?.name || '';
            mono = Boolean(f?.isMonospace);
          } catch { /* czcionka niezaładowana */ }
          const rodzina = tekst.styles[id]?.fontFamily || '';
          czcionki.set(id, {
            bold: /bold|black|heavy|semibold|demi|medium|\bbd\b/i.test(nazwa),
            italic: /italic|oblique|\bit\b/i.test(nazwa),
            mono: mono || /mono|courier|consol|menlo|monaco|code/i.test(nazwa) || rodzina === 'monospace',
          });
        }
        return czcionki.get(id);
      };
      const elementy = [];
      for (const it of tekst.items) {
        if (!('str' in it) || !it.str) continue;
        const [a, b, c, d, e, f] = it.transform;
        const rozmiar = Math.hypot(c, d) || Math.hypot(a, b);
        if (rozmiar < 1) continue;
        const cz = czcionka(it.fontName);
        const el = { tekst: it.str, x: e - x0, y: f - y0, szer: it.width, rozmiar, bold: cz.bold, italic: cz.italic, mono: cz.mono, link: null };
        elementy.push(...podzielLinkami(el, linki.map((l) => ({
          url: l.url, x0: l.rect[0] - x0, x1: l.rect[2] - x0, y0: l.rect[1] - y0, y1: l.rect[3] - y0,
        }))));
      }
      strony.push({ szerokosc: x1 - x0, wysokosc: y1 - y0, elementy, kropki });
      strona.cleanup();
    }
  } finally {
    await zadanie.destroy();
  }
  return strony;
}

/**
 * Małe wypełnione kształty (kółka, kwadraciki) = kropki list narysowane jako grafika
 * (tak drukują m.in. Chrome i Word). Zwraca [{x, y}] środków w układzie strony.
 */
export function znajdzKropki(operacje, OPS, x0 = 0, y0 = 0) {
  if (!OPS) return [];
  const kropki = [];
  const stos = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const { fnArray, argsArray } = operacje;
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];
    if (fn === OPS.save) stos.push(ctm);
    else if (fn === OPS.restore) ctm = stos.pop() || ctm;
    else if (fn === OPS.transform) {
      const [a, b, c, d, e, f] = args;
      const [A, B, C, D, E, F] = ctm;
      ctm = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
    } else if (fn === OPS.constructPath) {
      const [op, , minMax] = args || [];
      if (!minMax || op === OPS.endPath) continue;
      const [mx0, my0, mx1, my1] = minMax;
      const punkty = [[mx0, my0], [mx1, my1], [mx0, my1], [mx1, my0]].map(([x, y]) => [
        ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5],
      ]);
      const xs = punkty.map((q) => q[0]);
      const ys = punkty.map((q) => q[1]);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      if (w >= 1.5 && w <= 12 && h >= 1.5 && h <= 12 && w / h > 0.6 && w / h < 1.6) {
        kropki.push({ x: (Math.max(...xs) + Math.min(...xs)) / 2 - x0, y: (Math.max(...ys) + Math.min(...ys)) / 2 - y0 });
      }
    }
  }
  return kropki;
}

/** Linie, przed którymi stoi narysowana kropka, dostają pole kropka = x kropki. */
function oznaczKropki(linie, kropki = []) {
  if (!kropki.length) return linie;
  return linie.map((l) => {
    const srodekY = l.y + l.rozmiar * 0.33;
    const k = kropki.find((q) => q.x < l.x - 2 && l.x - q.x <= 30 && Math.abs(q.y - srodekY) <= l.rozmiar * 0.6);
    return k ? { ...l, kropka: k.x } : l;
  });
}

/**
 * Element tekstu, który tylko częściowo leży w obszarze linku, dzielimy na kawałki
 * (pozycje znaków szacujemy proporcjonalnie do szerokości).
 */
export function podzielLinkami(el, linki) {
  const sy = el.y + el.rozmiar * 0.3;
  const trafione = linki.filter((l) => sy >= l.y0 - 2 && sy <= l.y1 + 2 && l.x1 > el.x && l.x0 < el.x + el.szer);
  if (!trafione.length) return [el];
  const znaki = [...el.tekst];
  const szerZnaku = el.szer / Math.max(1, znaki.length);
  const linkZnaku = znaki.map((_, i) => {
    const srodek = el.x + (i + 0.5) * szerZnaku;
    return trafione.find((l) => srodek >= l.x0 && srodek <= l.x1)?.url || null;
  });
  // granica linku w środku słowa -> przesuwamy do najbliższej spacji (szacunek pozycji bywa niedokładny)
  for (let i = 1; i < znaki.length; i++) {
    if (linkZnaku[i] === linkZnaku[i - 1] || !znaki[i].trim() || !znaki[i - 1].trim()) continue;
    let lewo = i;
    while (lewo > 0 && znaki[lewo - 1].trim()) lewo--;
    let prawo = i;
    while (prawo < znaki.length && znaki[prawo].trim()) prawo++;
    const [od, do_, wartosc] = i - lewo <= prawo - i ? [lewo, i, linkZnaku[i]] : [i, prawo, linkZnaku[i - 1]];
    for (let k = od; k < do_; k++) linkZnaku[k] = wartosc;
  }
  const wynik = [];
  let start = 0;
  for (let i = 1; i <= znaki.length; i++) {
    if (i === znaki.length || linkZnaku[i] !== linkZnaku[start]) {
      wynik.push({ ...el, tekst: znaki.slice(start, i).join(''), x: el.x + start * szerZnaku, szer: (i - start) * szerZnaku, link: linkZnaku[start] });
      start = i;
    }
  }
  return wynik;
}

// ---------------------------------------------------------------- 2) heurystyki

/** Elementy strony -> linie (sortowane od góry), z fragmentami w kolejności od lewej. */
export function zlozLinie(elementy) {
  const posortowane = [...elementy].sort((p, q) => q.y - p.y || p.x - q.x);
  const linie = [];
  for (const el of posortowane) {
    if (!el.tekst) continue;
    // ta sama linia: bliskie y względem wielkości czcionki
    let linia = null;
    for (let k = linie.length - 1; k >= 0 && k >= linie.length - 3; k--) {
      const l = linie[k];
      if (Math.abs(l.y - el.y) < Math.min(l.rozmiar, el.rozmiar) * 0.45) { linia = l; break; }
    }
    if (!linia) {
      linia = { y: el.y, rozmiar: el.rozmiar, elementy: [] };
      linie.push(linia);
    }
    linia.elementy.push(el);
  }
  return linie.map(dokonczLinie).filter((l) => l.tekst.trim());
}

function dokonczLinie(linia) {
  // pdf.js dokłada „spacje” o szerokości całej przerwy — pomijamy je, przerwy liczymy sami
  const el = linia.elementy.filter((e) => e.tekst.trim()).sort((p, q) => p.x - q.x);
  if (!el.length) return { tekst: '', fragmenty: [] };
  // ...ale ich położenie mówi, że między wyrazami była spacja (ciasne kroje nagłówków)
  const spacje = linia.elementy.filter((e) => !e.tekst.trim()).map((e) => e.x);
  const fragmenty = [];
  let koniec = null;
  for (const e of el) {
    let tekst = scalRozstrzelone(e.tekst);
    const rozstrzelony = tekst !== e.tekst;
    if (koniec !== null) {
      const przerwa = e.x - koniec;
      const poprzedni = fragmenty[fragmenty.length - 1];
      const bylaSpacja = spacje.some((x) => x >= koniec - 1 && x <= e.x + 1);
      // dalszy ciąg rozstrzelonego słowa ("KTÓR" + "Ą") — bez spacji
      const ciagRozstrzelenia = poprzedni.rozstrzelony && (rozstrzelony || [...tekst.trim()].length === 1)
        && przerwa < e.rozmiar * 0.5;
      if ((przerwa > e.rozmiar * 0.15 || bylaSpacja) && !ciagRozstrzelenia && !/\s$/.test(poprzedni.tekst) && !/^\s/.test(tekst)) {
        tekst = (przerwa > e.rozmiar * 1.1 ? '\t' : ' ') + tekst; // \t = wyraźna przerwa (kolumny tabeli)
      }
    }
    fragmenty.push({ ...e, tekst, rozstrzelony: rozstrzelony || (fragmenty[fragmenty.length - 1]?.rozstrzelony && [...tekst.trim()].length === 1) });
    koniec = Math.max(koniec ?? -Infinity, e.x + e.szer);
  }
  // rozmiar i styl linii: przeważające (liczone po znakach)
  const wagi = new Map();
  let znakow = 0;
  let pogrubionych = 0;
  let mono = 0;
  for (const f of fragmenty) {
    const n = f.tekst.trim().length;
    if (!n) continue;
    znakow += n;
    if (f.bold) pogrubionych += n;
    if (f.mono) mono += n;
    const r = zaokr(f.rozmiar);
    wagi.set(r, (wagi.get(r) || 0) + n);
  }
  const rozmiar = [...wagi.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? zaokr(linia.rozmiar);
  return {
    y: Math.max(...el.map((e) => e.y)),
    x: el[0].x,
    koniecX: koniec,
    rozmiar,
    tekst: fragmenty.map((f) => f.tekst).join(''),
    fragmenty,
    pogrubiona: znakow > 0 && pogrubionych / znakow > 0.9,
    mono: znakow > 0 && mono / znakow > 0.9,
  };
}

/** Wykrywa układ dwukolumnowy i zwraca linie w kolejności czytania. */
function kolejnoscCzytania(elementy, szerokosc) {
  const linie = zlozLinie(elementy);
  const srodek = szerokosc / 2;
  // ile linii ma wyraźną przerwę przy środku strony
  const zPrzerwa = linie.filter((l) => {
    const czesci = l.tekst.split('\t');
    if (czesci.length !== 2) return false;
    const prawy = l.fragmenty.find((f) => f.tekst.startsWith('\t'));
    return prawy && Math.abs(prawy.x - srodek) < szerokosc * 0.12 && czesci.every((c) => c.trim().length > 25);
  });
  if (linie.length < 8 || zPrzerwa.length < linie.length * 0.4) return linie;
  const granica = mediana(zPrzerwa.map((l) => l.fragmenty.find((f) => f.tekst.startsWith('\t')).x)) - 2;
  const lewa = elementy.filter((e) => e.x < granica);
  const prawa = elementy.filter((e) => e.x >= granica);
  return [...zlozLinie(lewa), ...zlozLinie(prawa)];
}

const wzorzecPowtorzen = (t) => t.trim().toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');

/** Usuwa numery stron oraz stopki/nagłówki powtarzające się na stronach. */
function bezStopek(stronyLinii, strony) {
  const liczbaStron = stronyLinii.length;
  const wystapienia = new Map();
  stronyLinii.forEach((linie, n) => {
    const wys = strony[n].wysokosc;
    const widziane = new Set();
    for (const l of linie) {
      if (l.y > wys * 0.08 && l.y < wys * 0.92) continue;
      const w = wzorzecPowtorzen(l.tekst);
      if (!widziane.has(w)) {
        widziane.add(w);
        wystapienia.set(w, (wystapienia.get(w) || 0) + 1);
      }
    }
  });
  return stronyLinii.map((linie, n) => {
    const wys = strony[n].wysokosc;
    return linie.filter((l) => {
      const wStrefie = l.y <= wys * 0.08 || l.y >= wys * 0.92;
      if (!wStrefie) return true;
      if (NUMER_STRONY.test(l.tekst.trim())) return false;
      return !(liczbaStron >= 3 && wystapienia.get(wzorzecPowtorzen(l.tekst)) >= Math.max(3, liczbaStron * 0.5));
    });
  });
}

/** Fragmenty linii -> Markdown w linii (pogrubienie, kursywa, kod, linki). */
function mdFragmentow(fragmenty, { bezPogrubienia = false } = {}) {
  // scal sąsiednie fragmenty o tym samym stylu
  const scalone = [];
  for (const f of fragmenty) {
    const styl = { bold: f.bold && !bezPogrubienia, italic: f.italic, mono: f.mono, link: f.link };
    const ost = scalone[scalone.length - 1];
    const pusty = !f.tekst.trim();
    if (ost && (pusty || (ost.bold === styl.bold && ost.italic === styl.italic && ost.mono === styl.mono && ost.link === styl.link))) {
      ost.tekst += f.tekst;
    } else {
      scalone.push({ ...styl, tekst: f.tekst });
    }
  }
  let wynik = '';
  for (const s of scalone) {
    const tekst = s.tekst.replace(/\t/g, ' ');
    const [, przed, srodek, po] = /^(\s*)([\s\S]*?)(\s*)$/.exec(tekst);
    if (!srodek) { wynik += tekst; continue; }
    let t = s.mono ? '`' + srodek.replace(/`/g, "'") + '`' : uciekaj(srodek);
    if (!s.mono) {
      if (s.italic) t = `*${t}*`;
      if (s.bold) t = `**${t}**`;
    }
    if (s.link) t = `[${t}](${s.link})`;
    wynik += przed + t + po;
  }
  return wynik.replace(/ {2,}/g, ' ');
}

function uciekaj(t) {
  return t.replace(/[*`]/g, '\\$&')
    .replace(/(^|[^\p{L}\p{N}])_|_(?=[^\p{L}\p{N}]|$)/gu, (m) => m.replace('_', '\\_'))
    .replace(/\]\(/g, ']\\(')
    .replace(/</g, '&lt;');
}

/** "R O Z D Z I A Ł  1" -> "ROZDZIAŁ 1" (tekst rozstrzelony spacjami). */
export function scalRozstrzelone(t) {
  const tokeny = t.trim().split(/ +/);
  if (tokeny.length < 4) return t;
  const pojedyncze = tokeny.filter((x) => [...x].length === 1).length;
  if (pojedyncze / tokeny.length < 0.7) return t;
  const [, przed, srodek, po] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t);
  return przed + srodek.replace(/ {2,}/g, '\u0000').replace(/ /g, '').replace(/\u0000/g, ' ') + po;
}

/** Typ linii: punkt listy / zadanie / zwykła. */
function rozpoznajPunkt(linia) {
  const t = linia.tekst.trimStart();
  const pierwszy = [...t][0];
  if (ZNAKI_ZADAN[pierwszy]) return { typ: 'zadanie', znak: ZNAKI_ZADAN[pierwszy], dlugosc: 1 };
  const m = ZNAKI_LISTY.exec(t);
  // "-" i "*" uznajemy za punkt tylko ze spacją po nich (inaczej to np. minus)
  if (m && (!/[-*–—]/.test(m[1]) || /^[-*–—]\s/.test(t)) && t.length > m[0].length) return { typ: 'ul', dlugosc: m[1].length };
  const n = NUMER_LISTY.exec(t);
  if (n) return { typ: 'ol', numer: n[1], dlugosc: n[0].trim().length };
  if (linia.kropka != null) return { typ: 'ul', dlugosc: 0 };
  return null;
}

/** Usuwa z początku fragmentów znacznik listy (n znaków innych niż odstępy). */
function obetnijPoczatek(fragmenty, n) {
  const wynik = fragmenty.map((f) => ({ ...f }));
  let zostalo = n;
  for (const f of wynik) {
    if (zostalo <= 0) break;
    const znaki = [...f.tekst];
    let i = 0;
    while (i < znaki.length && zostalo > 0) {
      if (znaki[i].trim()) zostalo--;
      i++;
    }
    f.tekst = znaki.slice(i).join('');
  }
  while (wynik.length && !wynik[0].tekst.trim()) wynik.shift();
  if (wynik.length) wynik[0].tekst = wynik[0].tekst.trimStart();
  return wynik;
}

/** Łączy linie akapitu: dzielenie wyrazów "przy-\nkład" i spacje. */
function polaczFragmenty(linie) {
  const wynik = [];
  linie.forEach((l, k) => {
    const fr = l.fragmenty.map((f) => ({ ...f }));
    if (k > 0 && wynik.length) {
      const ost = wynik[wynik.length - 1];
      const nastepny = fr.find((f) => f.tekst.trim());
      if (/\p{L}-$/u.test(ost.tekst.trimEnd()) && nastepny && /^\s*\p{Ll}/u.test(nastepny.tekst)) {
        ost.tekst = ost.tekst.trimEnd().slice(0, -1);
        nastepny.tekst = nastepny.tekst.trimStart();
      } else if (!/\s$/.test(ost.tekst)) {
        ost.tekst += ' ';
      }
    }
    wynik.push(...fr);
  });
  return wynik;
}

/** Linia rozbita na komórki po wyraźnych przerwach (\t). */
const komorki = (linia) => linia.tekst.split('\t').map((c) => c.trim()).filter(Boolean);

/** Komórki z położeniem: [{x0, x1}] — do sprawdzenia, czy kolumny są wyrównane. */
function polozenieKomorek(linia) {
  const wynik = [];
  for (const f of linia.fragmenty) {
    if (!wynik.length || f.tekst.startsWith('\t')) wynik.push({ x0: f.x, x1: f.x + f.szer });
    else wynik[wynik.length - 1].x1 = f.x + f.szer;
  }
  return wynik;
}

/** Prawdziwa tabela: każda kolumna wyrównana do lewej, prawej albo do środka we wszystkich wierszach. */
function kolumnyWyrownane(linie) {
  const wiersze = linie.map(polozenieKomorek);
  const kol = Math.min(...wiersze.map((w) => w.length));
  for (let j = 1; j < kol; j++) {
    const rozrzut = (f) => {
      const v = wiersze.map((w) => f(w[j]));
      return Math.max(...v) - Math.min(...v);
    };
    if (rozrzut((c) => c.x0) > 4 && rozrzut((c) => c.x1) > 4 && rozrzut((c) => (c.x0 + c.x1) / 2) > 4) return false;
  }
  return true;
}

/**
 * Główna funkcja heurystyk: strony z elementami -> tekst Markdown.
 * strony: [{szerokosc, wysokosc, elementy}] (jak z odczytajPdf).
 */
export function ukladNaMd(strony) {
  const stronyLinii = bezStopek(strony.map((s) => oznaczKropki(kolejnoscCzytania(s.elementy, s.szerokosc), s.kropki)), strony);
  const wszystkie = [];
  stronyLinii.forEach((linie, n) => linie.forEach((l) => wszystkie.push({ ...l, strona: n })));
  if (!wszystkie.length) return '';

  // wielkość tekstu głównego = najczęstsza (po znakach)
  const wagi = new Map();
  for (const l of wszystkie) wagi.set(l.rozmiar, (wagi.get(l.rozmiar) || 0) + l.tekst.length);
  const tekstGlowny = [...wagi.entries()].sort((p, q) => q[1] - p[1])[0][0];
  // większe rozmiary -> poziomy nagłówków (maks. 4 poziomy po wielkości)
  const wieksze = [...new Set(wszystkie.filter((l) => l.rozmiar >= tekstGlowny * 1.15 && l.tekst.trim().length <= 200).map((l) => l.rozmiar))]
    .sort((p, q) => q - p).slice(0, 4);
  const poziomNaglowka = (l) => {
    const k = wieksze.indexOf(l.rozmiar);
    return k === -1 ? 0 : k + 1;
  };
  // typowy odstęp między liniami tekstu głównego
  const odstepy = [];
  for (let k = 1; k < wszystkie.length; k++) {
    const a = wszystkie[k - 1];
    const b = wszystkie[k];
    if (a.strona === b.strona && a.rozmiar === tekstGlowny && b.rozmiar === tekstGlowny && a.y > b.y) odstepy.push(a.y - b.y);
  }
  // dolny percentyl: w krótkich dokumentach dużo odstępów to przerwy między akapitami
  odstepy.sort((p, q) => p - q);
  const typowyOdstep = odstepy.filter((o) => o >= tekstGlowny * 0.9)[Math.floor(odstepy.length * 0.1)] || tekstGlowny * 1.3;
  const glowne = wszystkie.filter((l) => l.rozmiar === tekstGlowny && !rozpoznajPunkt(l));
  const liczbyX = new Map();
  for (const l of glowne) liczbyX.set(Math.round(l.x), (liczbyX.get(Math.round(l.x)) || 0) + l.tekst.length);
  const lewyMargines = [...liczbyX.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? 0;
  // tekst wyśrodkowany na stronie (np. okładka) to nie cytat
  const wysrodkowana = (l) => Math.abs((l.x + l.koniecX) / 2 - strony[l.strona].szerokosc / 2) < 8;

  // ---- bloki
  const blokiMd = [];
  let biezacy = null; // { typ, linie, ... }
  const zamknij = () => {
    if (biezacy) blokiMd.push(biezacy);
    biezacy = null;
  };

  for (let k = 0; k < wszystkie.length; k++) {
    const l = wszystkie[k];
    const poprz = wszystkie[k - 1];
    const ta = poprz && poprz.strona === l.strona;
    const przerwa = ta ? poprz.y - l.y : Infinity;
    const zmianaStrony = poprz && !ta;
    const duzaPrzerwa = przerwa > typowyOdstep * 1.45 || przerwa < 0;
    const poziom = poziomNaglowka(l);
    const punkt = rozpoznajPunkt(l);
    const kom = komorki(l);

    if (l.mono) {
      if (biezacy?.typ !== 'kod' || (duzaPrzerwa && przerwa > typowyOdstep * 2.5)) {
        zamknij();
        biezacy = { typ: 'kod', linie: [] };
      }
      biezacy.linie.push(l);
      continue;
    }
    if (poziom) {
      // zawinięty nagłówek (kilka linii tej samej wielkości) -> jeden nagłówek
      if (biezacy?.typ === 'naglowek' && biezacy.poziom === poziom && ta && przerwa < l.rozmiar * 1.6) {
        biezacy.linie.push(l);
      } else {
        zamknij();
        biezacy = { typ: 'naglowek', poziom, linie: [l] };
      }
      continue;
    }
    if (kom.length >= 2 && kom.every((c) => c.length <= 60)) {
      if (biezacy?.typ !== 'tabela' || (biezacy.kolumny !== kom.length && Math.abs(biezacy.kolumny - kom.length) > 1)) {
        zamknij();
        biezacy = { typ: 'tabela', kolumny: kom.length, linie: [] };
      }
      biezacy.linie.push(l);
      continue;
    }
    if (punkt) {
      zamknij();
      biezacy = { typ: 'punkt', punkt, x: l.kropka ?? l.x, linie: [l] };
      continue;
    }
    // ciąg dalszy punktu listy: wcięty tekst zaraz pod punktem
    if (biezacy?.typ === 'punkt' && !duzaPrzerwa && l.x > biezacy.x + 2 && l.rozmiar === biezacy.linie[0].rozmiar) {
      biezacy.linie.push(l);
      continue;
    }
    if (biezacy?.typ === 'akapit' && !duzaPrzerwa && l.rozmiar === biezacy.linie[0].rozmiar
      && (!zmianaStrony || !/[.!?:]$/.test(biezacy.linie[biezacy.linie.length - 1].tekst.trim()))) {
      biezacy.linie.push(l);
      continue;
    }
    if (biezacy?.typ === 'akapit' && zmianaStrony && !/[.!?:]$/.test(biezacy.linie[biezacy.linie.length - 1].tekst.trim())
      && l.rozmiar === biezacy.linie[0].rozmiar) {
      biezacy.linie.push(l); // akapit przechodzi na następną stronę
      continue;
    }
    zamknij();
    biezacy = { typ: 'akapit', linie: [l] };
  }
  zamknij();

  // tabela z jednym wierszem to raczej zwykła linia z odstępem
  for (const b of blokiMd) {
    if (b.typ === 'tabela' && (b.linie.length < 2 || !kolumnyWyrownane(b.linie))) b.typ = 'akapit';
  }

  // ---- poziomy zagnieżdżenia list: stos wcięć w obrębie jednej listy
  let stosWciec = [];
  for (const b of blokiMd) {
    if (b.typ !== 'punkt') { stosWciec = []; continue; }
    while (stosWciec.length && b.x < stosWciec[stosWciec.length - 1] - 3) stosWciec.pop();
    if (!stosWciec.length || b.x > stosWciec[stosWciec.length - 1] + 3) stosWciec.push(b.x);
    b.poziom = stosWciec.length - 1;
  }

  // ---- pojedyncza linia czcionką o stałej szerokości bez znamion kodu = zwykły tekst (etykiety, stopki)
  for (const b of blokiMd) {
    if (b.typ === 'kod' && b.linie.length === 1 && !/[{}();=<>[\]$\\]|^\s*(def|function|const|let|var|import|class|return|if|for|npm|git|cd|pip)\b/.test(b.linie[0].tekst)) {
      b.typ = 'akapit';
      b.linie = b.linie.map((l) => ({ ...l, mono: false, fragmenty: l.fragmenty.map((f) => ({ ...f, mono: false })) }));
    }
  }

  // ---- Markdown
  const wyjscie = [];
  let poprzedniTyp = null;
  let poprzedniPoziom = -1;
  for (const b of blokiMd) {
    let md = '';
    if (b.typ === 'naglowek') {
      md = '#'.repeat(b.poziom) + ' ' + mdFragmentow(polaczFragmenty(b.linie), { bezPogrubienia: true }).trim();
    } else if (b.typ === 'kod') {
      const szerZnaku = mediana(b.linie.flatMap((l) => l.fragmenty.filter((f) => f.tekst.trim()).map((f) => f.szer / Math.max(1, f.tekst.trimStart().length)))) || 5;
      const x0 = Math.min(...b.linie.map((l) => l.x));
      // odstępy w kodzie odtwarzamy z pozycji (czcionka o stałej szerokości)
      const liniaKodu = (l) => {
        let t = '';
        for (const f of l.fragmenty) {
          const kolumna = Math.round((f.x - x0) / szerZnaku);
          const tekst = f.tekst.replace(/^[\t ]+/, '');
          if (kolumna > t.length) t += ' '.repeat(kolumna - t.length);
          else if (t && !/\s$/.test(t) && /^[\t ]/.test(f.tekst)) t += ' ';
          t += tekst;
        }
        return t;
      };
      md = '```\n' + b.linie.map(liniaKodu).join('\n') + '\n```';
    } else if (b.typ === 'tabela') {
      const wiersze = b.linie.map(komorki);
      const kol = Math.max(...wiersze.map((w) => w.length));
      const wiersz = (w) => '| ' + Array.from({ length: kol }, (_, i) => (w[i] || '').replace(/\|/g, '\\|')).join(' | ') + ' |';
      md = [wiersz(wiersze[0]), '|' + ' --- |'.repeat(kol), ...wiersze.slice(1).map(wiersz)].join('\n');
    } else if (b.typ === 'punkt') {
      const poziom = b.poziom || 0;
      const fr = obetnijPoczatek(polaczFragmenty(b.linie), b.punkt.dlugosc);
      const znacznik = b.punkt.typ === 'ol' ? `${/^\d+$/.test(b.punkt.numer) ? b.punkt.numer : '1'}.`
        : b.punkt.typ === 'zadanie' ? `- ${b.punkt.znak}` : '-';
      md = '   '.repeat(poziom) + znacznik + ' ' + mdFragmentow(fr).trim();
    } else {
      const fr = polaczFragmenty(b.linie);
      const calyPogrubiony = b.linie.every((l) => l.pogrubiona);
      const tekst = b.linie.map((l) => l.tekst).join(' ').trim();
      // krótka, cała pogrubiona linia bez kropki na końcu = podtytuł
      if (calyPogrubiony && b.linie.length === 1 && tekst.length <= 80 && !/[.,;:]$/.test(tekst)) {
        md = '#'.repeat(Math.min(6, wieksze.length + 1)) + ' ' + mdFragmentow(fr, { bezPogrubienia: true }).trim();
      } else {
        md = mdFragmentow(fr).trim()
          .replace(/^(#{1,6}\s|>\s?)/, '\\$1')
          .replace(/^(\d+)\.(\s)/, '$1\\.$2');
        // cały akapit wcięty względem tekstu głównego = cytat
        if (b.linie.every((l) => l.x > lewyMargines + 10 && l.x < lewyMargines + 60 && !wysrodkowana(l)) && b.linie[0].rozmiar <= tekstGlowny) md = '> ' + md;
      }
    }
    // punkty jednej listy bez pustej linii między sobą
    const rodzina = b.typ === 'punkt' ? (b.punkt.typ === 'ol' ? 'ol' : 'ul') : b.typ;
    const poziomPunktu = b.typ === 'punkt' ? b.poziom || 0 : -1;
    const sklejaj = b.typ === 'punkt' && poprzedniPoziom >= 0
      && (rodzina === poprzedniTyp || poziomPunktu !== poprzedniPoziom);
    if (wyjscie.length) wyjscie.push(sklejaj ? '\n' : '\n\n');
    wyjscie.push(md);
    poprzedniTyp = rodzina;
    poprzedniPoziom = poziomPunktu;
  }
  return wyjscie.join('').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

/** Całość: dane PDF -> { md, stron, bezTekstu }. */
export async function pdfNaMd(dane, pdfjs, postep, opcjeDokumentu) {
  const strony = await odczytajPdf(dane, pdfjs, postep, opcjeDokumentu);
  const znakow = strony.reduce((s, st) => s + st.elementy.reduce((a, e) => a + e.tekst.trim().length, 0), 0);
  if (znakow < 10) return { md: '', stron: strony.length, bezTekstu: true };
  return { md: ukladNaMd(strony), stron: strony.length, bezTekstu: false };
}
