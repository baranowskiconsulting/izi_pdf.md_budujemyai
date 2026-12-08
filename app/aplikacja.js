// izi_pdf/.md BudujemyAI — interfejs. Wszystko dzieje się w przeglądarce, nic nie jest wysyłane.
import { mdNaDokument, zrodlaObrazkow } from './md-do-pdf.js';
import { pdfNaMd } from './pdf-do-md.js';
import { rodzajPrzegladarki, instrukcjaInstalacji } from './instalacja.js';

const BAZA = new URL('./', location.href).href;
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- biblioteki (ładowane przy pierwszym użyciu)

let _pdfjs;
let _pdfmake;
let _zasieg;
const pdfjs = () => (_pdfjs ||= import('./vendor/pdf.min.mjs').then((m) => {
  m.GlobalWorkerOptions.workerSrc = BAZA + 'vendor/pdf.worker.min.mjs';
  return m;
}));
const pdfmake = () => (_pdfmake ||= new Promise((ok, zle) => {
  const s = document.createElement('script');
  s.src = BAZA + 'vendor/pdfmake.min.js';
  s.onload = () => {
    const pm = window.pdfMake;
    pm.setUrlAccessPolicy((adres) => adres.startsWith(BAZA)); // czcionki tylko z tej aplikacji
    ok(pm);
  };
  s.onerror = () => zle(new Error('Nie udało się wczytać modułu PDF.'));
  document.head.append(s);
}));
const zasieg = () => (_zasieg ||= fetch(BAZA + 'vendor/fonts/zasieg.json').then((r) => r.json()));
const OPCJE_PDFJS = { cMapUrl: BAZA + 'vendor/cmaps/', cMapPacked: true, wasmUrl: BAZA + 'vendor/wasm/' };

// ---------------------------------------------------------------- pomocnicze

const rozszerzenie = (nazwa) => (/\.([^.]+)$/.exec(nazwa)?.[1] || '').toLowerCase();
const bezRozszerzenia = (nazwa) => nazwa.replace(/\.[^.]+$/, '') || 'dokument';
const czyPdf = (p) => rozszerzenie(p.name) === 'pdf' || p.type === 'application/pdf';
const czyMd = (p) => ['md', 'markdown', 'txt'].includes(rozszerzenie(p.name)) || p.type === 'text/markdown';
const czyObraz = (p) => p.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'].includes(rozszerzenie(p.name));
// telefon (także poziomo): Chrome na Androidzie nie pokazuje PDF w ramce
const naTelefonie = () => matchMedia('(max-width: 600px), (pointer: coarse)').matches;

let komunikatCzas;
function komunikat(tekst) {
  const k = $('komunikat');
  k.textContent = tekst;
  k.hidden = false;
  clearTimeout(komunikatCzas);
  komunikatCzas = setTimeout(() => { k.hidden = true; }, 3200);
}

function element(tag, klasy, tekst) {
  const e = document.createElement(tag);
  if (klasy) e.className = klasy;
  if (tekst != null) e.textContent = tekst;
  return e;
}

function przycisk(tekst, akcja, klasy = 'przycisk maly') {
  const b = element('button', klasy, tekst);
  b.type = 'button';
  b.addEventListener('click', akcja);
  return b;
}

function pobierz(blob, nazwa) {
  const a = element('a');
  a.href = URL.createObjectURL(blob);
  a.download = nazwa;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// ---------------------------------------------------------------- obrazki do MD -> PDF

const wczytajJakoDataUrl = (blob) => new Promise((ok, zle) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => zle(r.error);
  r.readAsDataURL(blob);
});

/** PNG i JPEG przechodzą bez zmian; inne formaty (WebP, GIF, SVG…) zamieniamy na PNG przez canvas. */
async function obrazDlaPdf(blob) {
  if (/^image\/(png|jpe?g)$/.test(blob.type)) return wczytajJakoDataUrl(blob);
  const adres = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, zle) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => zle(new Error('obraz'));
      i.src = adres;
    });
    const skala = Math.min(1, 2400 / Math.max(img.naturalWidth || 800, img.naturalHeight || 600));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round((img.naturalWidth || 800) * skala));
    c.height = Math.max(1, Math.round((img.naturalHeight || 600) * skala));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(adres);
  }
}

async function przygotujObrazki(zrodla, lokalne) {
  const mapa = new Map();
  await Promise.all(zrodla.map(async (src) => {
    try {
      let blob = null;
      if (/^data:image\//i.test(src)) {
        blob = await (await fetch(src)).blob();
      } else if (/^https?:\/\//i.test(src)) {
        const kontroler = new AbortController();
        const czas = setTimeout(() => kontroler.abort(), 8000);
        try {
          const r = await fetch(src, { mode: 'cors', signal: kontroler.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (r.ok) blob = await r.blob();
        } finally {
          clearTimeout(czas);
        }
      } else {
        let nazwa = src.split(/[\\/]/).pop();
        try { nazwa = decodeURIComponent(nazwa); } catch { /* zostaje jak jest */ }
        blob = lokalne.get(nazwa.toLowerCase()) || null;
      }
      if (blob && (blob.type.startsWith('image/') || /^data:image\//i.test(src) || blob.type === '')) {
        mapa.set(src, await obrazDlaPdf(blob));
      }
    } catch { /* obrazek niedostępny -> w PDF zostanie tekst zastępczy */ }
  }));
  return mapa;
}

// ---------------------------------------------------------------- konwersje

async function mdDoPdf(plik, lokalneObrazki, karta) {
  const tekst = await plik.text();
  karta.stan('Składam PDF…');
  const tytul = /^#\s+(.+)$/m.exec(tekst)?.[1]?.trim() || bezRozszerzenia(plik.name);
  const zrodla = zrodlaObrazkow(tekst);
  const obrazki = zrodla.length ? await przygotujObrazki(zrodla, lokalneObrazki) : new Map();
  const { dokument, czcionki } = mdNaDokument(tekst, {
    zasieg: await zasieg(), obrazki, tytul, adresCzcionek: BAZA + 'vendor/fonts/',
  });
  const pm = await pdfmake();
  pm.setFonts(czcionki);
  const blob = await pm.createPdf(dokument).getBlob();
  const brakujace = zrodla.filter((z) => !obrazki.has(z)).length;
  return {
    blob: new Blob([blob], { type: 'application/pdf' }),
    nazwa: bezRozszerzenia(plik.name) + '.pdf',
    uwaga: brakujace ? `Bez ${brakujace} ${brakujace === 1 ? 'obrazka' : 'obrazków'} — dodaj ${brakujace === 1 ? 'go' : 'je'} razem z plikiem .md.` : '',
  };
}

async function pdfDoMd(plik, karta) {
  const dane = new Uint8Array(await plik.arrayBuffer());
  const biblioteka = await pdfjs();
  const wynik = await pdfNaMd(dane, biblioteka, (n, z) => karta.stan(`Czytam stronę ${n} z ${z}…`, n / z), OPCJE_PDFJS);
  if (wynik.bezTekstu) {
    throw new Error('Ten PDF to obraz (np. skan) i nie ma w nim tekstu do odczytania. Rozpoznawanie tekstu ze skanów (OCR) nie jest w tej wersji.');
  }
  return {
    blob: new Blob([wynik.md], { type: 'text/markdown;charset=utf-8' }),
    nazwa: bezRozszerzenia(plik.name) + '.md',
    md: wynik.md,
    uwaga: `${wynik.stron} ${wynik.stron === 1 ? 'strona' : wynik.stron < 5 ? 'strony' : 'stron'}`,
  };
}

function opisBledu(e) {
  const nazwa = e?.name || '';
  if (nazwa === 'PasswordException') return 'Ten PDF jest zabezpieczony hasłem. Zdejmij hasło i spróbuj ponownie.';
  if (nazwa === 'InvalidPDFException') return 'To nie jest poprawny plik PDF (albo jest uszkodzony).';
  return e?.message || 'Coś poszło nie tak.';
}

// ---------------------------------------------------------------- karty plików

const gotowe = [];

function nowaKarta(plik, kierunek) {
  const karta = element('article', 'plik');
  const gora = element('div', 'plik-gora');
  const znaczek = element('span', 'znaczek', kierunek === 'pdf' ? 'PDF → MD' : 'MD → PDF');
  const nazwy = element('div', 'plik-nazwy');
  const nazwa = element('div', 'plik-nazwa', plik.name);
  nazwa.title = plik.name;
  const stan = element('div', 'plik-stan', 'Czekam…');
  nazwy.append(nazwa, stan);
  gora.append(znaczek, nazwy);
  const pasek = element('div', 'pasek ciagly');
  pasek.append(element('i'));
  karta.append(gora, pasek);
  $('lista').prepend(karta);
  $('lista-stopka').hidden = false;
  return {
    stan(tekst, ulamek) {
      stan.textContent = tekst;
      if (ulamek != null) {
        pasek.classList.remove('ciagly');
        pasek.firstChild.style.width = `${Math.round(ulamek * 100)}%`;
      }
    },
    blad(tekst) {
      pasek.remove();
      karta.classList.add('blad');
      stan.textContent = tekst;
    },
    gotowe(wynik) {
      pasek.remove();
      karta.classList.add('gotowy');
      nazwa.textContent = wynik.nazwa;
      nazwa.title = wynik.nazwa;
      stan.textContent = ['Gotowe', wynik.uwaga].filter(Boolean).join(' · ');
      const akcje = element('div', 'plik-akcje');
      akcje.append(przycisk(`Pobierz .${rozszerzenie(wynik.nazwa)}`, () => pobierz(wynik.blob, wynik.nazwa), 'przycisk maly glowny'));
      const plikWyniku = new File([wynik.blob], wynik.nazwa, { type: wynik.blob.type });
      if (navigator.canShare?.({ files: [plikWyniku] })) {
        akcje.append(przycisk('Udostępnij', async () => {
          try {
            await navigator.share({ files: [plikWyniku], title: wynik.nazwa });
          } catch (e) {
            if (e.name !== 'AbortError') komunikat('Nie udało się udostępnić pliku.');
          }
        }));
      }
      if (wynik.md != null) {
        akcje.append(przycisk('Kopiuj tekst', async () => {
          try {
            await navigator.clipboard.writeText(wynik.md);
            komunikat('Skopiowano Markdown do schowka.');
          } catch {
            komunikat('Nie udało się skopiować — użyj „Pobierz”.');
          }
        }));
      }
      if (wynik.md != null || !naTelefonie()) {
        let podglad = null;
        const b = przycisk('Podgląd', () => {
          if (podglad) {
            podglad.remove();
            podglad = null;
            b.textContent = 'Podgląd';
            return;
          }
          podglad = element('div', 'podglad');
          if (wynik.md != null) {
            podglad.append(element('pre', '', wynik.md.length > 200_000 ? wynik.md.slice(0, 200_000) + '\n…' : wynik.md));
          } else {
            podglad.classList.add('pdf');
            const ramka = element('iframe');
            ramka.title = 'Podgląd PDF';
            ramka.src = URL.createObjectURL(wynik.blob);
            podglad.append(ramka);
          }
          karta.append(podglad);
          b.textContent = 'Zwiń podgląd';
        });
        akcje.append(b);
      }
      karta.insertBefore(akcje, karta.children[1] || null);
      gotowe.push(wynik);
    },
  };
}

// ---------------------------------------------------------------- kolejka

let kolejka = Promise.resolve();

function dodajPliki(lista) {
  const pliki = [...lista];
  const lokalneObrazki = new Map(pliki.filter(czyObraz).map((p) => [p.name.toLowerCase(), p]));
  const doZamiany = pliki.filter((p) => czyPdf(p) || czyMd(p));
  if (!doZamiany.length) {
    komunikat(pliki.length ? 'Wybierz plik .pdf albo .md (obrazki dodaj razem z plikiem .md).' : 'Nie wybrano plików.');
    return;
  }
  for (const plik of doZamiany) {
    const kierunek = czyPdf(plik) ? 'pdf' : 'md';
    const karta = nowaKarta(plik, kierunek);
    // jeden plik naraz: telefon ma mało pamięci
    kolejka = kolejka.then(async () => {
      try {
        karta.stan(kierunek === 'pdf' ? 'Otwieram PDF…' : 'Czytam Markdown…');
        const wynik = kierunek === 'pdf' ? await pdfDoMd(plik, karta) : await mdDoPdf(plik, lokalneObrazki, karta);
        karta.gotowe(wynik);
      } catch (e) {
        console.error(e);
        karta.blad(opisBledu(e));
      }
    });
  }
}

// ---------------------------------------------------------------- zdarzenia

$('wybor').addEventListener('change', (e) => {
  dodajPliki(e.target.files);
  e.target.value = '';
});

const strefa = $('strefa');
strefa.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    $('wybor').click();
  }
});

let licznikPrzeciagania = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  licznikPrzeciagania++;
  $('upusc').hidden = false;
  strefa.classList.add('nad');
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
window.addEventListener('dragleave', () => {
  licznikPrzeciagania = Math.max(0, licznikPrzeciagania - 1);
  if (!licznikPrzeciagania) {
    $('upusc').hidden = true;
    strefa.classList.remove('nad');
  }
});
window.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  licznikPrzeciagania = 0;
  $('upusc').hidden = true;
  strefa.classList.remove('nad');
  dodajPliki(e.dataTransfer.files);
});

$('wklej-pokaz').addEventListener('click', () => {
  const sekcja = $('wklejanie');
  sekcja.hidden = !sekcja.hidden;
  $('wklej-pokaz').textContent = sekcja.hidden ? 'Wklej tekst .md' : 'Schowaj wklejanie';
  if (!sekcja.hidden) $('wklej-tekst').focus();
});
$('wklej-zrob').addEventListener('click', () => {
  const tekst = $('wklej-tekst').value;
  if (!tekst.trim()) {
    komunikat('Wklej najpierw tekst Markdown.');
    return;
  }
  // bez wpisanej nazwy: z pierwszego nagłówka, a gdy go nie ma — "dokument"
  const zTytulu = /^#{1,3}\s+(.+)$/m.exec(tekst)?.[1].replace(/[*_`[\]]/g, '').trim().slice(0, 80);
  const nazwa = ($('wklej-nazwa').value.trim() || zTytulu || 'dokument').replace(/[\\/:*?"<>|]+/g, '-').replace(/\.(md|pdf)$/i, '');
  dodajPliki([new File([tekst], nazwa + '.md', { type: 'text/markdown' })]);
});

$('wyczysc').addEventListener('click', () => {
  $('lista').replaceChildren();
  gotowe.length = 0;
  $('lista-stopka').hidden = true;
});
$('pobierz-wszystkie').addEventListener('click', async () => {
  if (!gotowe.length) {
    komunikat('Nie ma jeszcze gotowych plików.');
    return;
  }
  for (const w of gotowe) {
    pobierz(w.blob, w.nazwa);
    await new Promise((r) => setTimeout(r, 350)); // przeglądarki blokują wiele pobrań naraz
  }
});

$('pomoc').addEventListener('click', () => $('okno-pomocy').showModal());
$('okno-pomocy').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.close(); // klik w tło zamyka
});

// instalacja: Chrome i Edge mają własne okno, inne przeglądarki dostają instrukcję
let prosbaInstalacji = null;
const zainstalowana = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
$('zainstaluj').hidden = zainstalowana;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  prosbaInstalacji = e;
  $('zainstaluj').hidden = false;
});

function pokazInstrukcje() {
  const rodzaj = rodzajPrzegladarki(navigator.userAgent, navigator.maxTouchPoints > 1);
  const { tytul, kroki, uwaga, kopiujAdres } = instrukcjaInstalacji(rodzaj);
  const tresc = $('instalacja-tresc');
  const lista = element('ol');
  for (const k of kroki) lista.append(element('li', '', k));
  tresc.replaceChildren(element('h2', '', tytul), lista, element('p', 'uwaga', uwaga));
  if (kopiujAdres) {
    const adres = location.origin + '/';
    const wiersz = element('div', 'wiersz-adresu');
    wiersz.append(element('code', '', adres), przycisk('Kopiuj adres', async () => {
      try {
        await navigator.clipboard.writeText(adres);
        komunikat('Skopiowano adres — wklej go w Edge albo Chrome.');
      } catch {
        komunikat('Nie udało się skopiować — przepisz adres ręcznie.');
      }
    }, 'przycisk maly glowny'));
    tresc.append(wiersz);
  }
  $('okno-instalacji').showModal();
}

$('zainstaluj').addEventListener('click', async () => {
  if (!prosbaInstalacji) {
    pokazInstrukcje();
    return;
  }
  prosbaInstalacji.prompt();
  const { outcome } = await prosbaInstalacji.userChoice;
  prosbaInstalacji = null;
  if (outcome === 'accepted') $('zainstaluj').hidden = true;
});
$('okno-instalacji').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.close();
});
window.addEventListener('appinstalled', () => {
  $('zainstaluj').hidden = true;
  komunikat('Zainstalowano izi_pdf/.md.');
});

// pliki otwarte przez „Otwórz za pomocą” (zainstalowana aplikacja na komputerze)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (parametry) => {
    if (!parametry.files?.length) return;
    dodajPliki(await Promise.all(parametry.files.map((u) => u.getFile())));
  });
}

// pliki udostępnione z innych aplikacji (Android) — odbiera je service worker
async function odbierzUdostepnione() {
  if (!new URLSearchParams(location.search).has('udostepnione')) return;
  history.replaceState(null, '', location.pathname);
  try {
    const pamiec = await caches.open('izi-udostepnione');
    const klucze = await pamiec.keys();
    const pliki = [];
    for (const k of klucze) {
      const odp = await pamiec.match(k);
      const nazwa = decodeURIComponent(odp.headers.get('x-nazwa') || 'plik');
      pliki.push(new File([await odp.blob()], nazwa, { type: odp.headers.get('content-type') || '' }));
      await pamiec.delete(k);
    }
    if (pliki.length) dodajPliki(pliki);
    else komunikat('Nie dotarł żaden plik — spróbuj udostępnić jeszcze raz.');
  } catch {
    komunikat('Nie udało się odebrać udostępnionego pliku.');
  }
}

// service worker: działanie bez internetu, instalacja, udostępnianie
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  let przeladowano = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // nowa wersja: przeładuj tylko, gdy nic nie jest na liście
    if (przeladowano || $('lista').children.length) return;
    przeladowano = true;
    location.reload();
  });
}
odbierzUdostepnione();

fetch(BAZA + 'wersja.txt').then((r) => (r.ok ? r.text() : null)).then((w) => {
  if (w) $('wersja').textContent = w.trim();
}).catch(() => {});
