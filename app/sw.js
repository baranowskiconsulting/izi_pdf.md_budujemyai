// Service worker izi_pdf/.md: aplikacja działa bez internetu i przyjmuje pliki udostępnione z Androida.
// Nowa wersja: node narzedzia/wersja.mjs X.Y.Z (zmienia też tę linię).
const WERSJA = '1.1.0';
const PAMIEC = 'izi-' + WERSJA;
const UDOSTEPNIONE = 'izi-udostepnione';

const SKORUPA = [
  './', 'index.html', 'polityka-prywatnosci.html', 'styl.css', 'aplikacja.js', 'md-do-pdf.js', 'pdf-do-md.js', 'instalacja.js',
  'manifest.webmanifest', 'wersja.txt',
  'ikony/ikona-192.png', 'ikony/ikona-512.png', 'ikony/ikona-maskowalna-192.png', 'ikony/ikona-maskowalna-512.png',
  'ikony/favicon-48.png', 'ikony/apple-touch-icon.png',
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/pdfmake.min.js', 'vendor/markdown-it.esm.min.mjs',
  'vendor/fonts/zasieg.json', 'vendor/fonts/Roboto-Regular.ttf', 'vendor/fonts/Roboto-Medium.ttf',
  'vendor/fonts/Roboto-Italic.ttf', 'vendor/fonts/Roboto-MediumItalic.ttf',
  'vendor/fonts/RobotoMono-Regular.ttf', 'vendor/fonts/RobotoMono-Bold.ttf',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(PAMIEC).then((c) => c.addAll(SKORUPA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nazwa of await caches.keys()) {
      if (nazwa.startsWith('izi-') && nazwa !== PAMIEC && nazwa !== UDOSTEPNIONE) await caches.delete(nazwa);
    }
    await self.clients.claim();
  })());
});

async function odbierzUdostepnione(zadanie) {
  const dane = await zadanie.formData();
  const pamiec = await caches.open(UDOSTEPNIONE);
  let n = 0;
  for (const plik of dane.getAll('pliki')) {
    if (!(plik instanceof File)) continue;
    await pamiec.put(new Request(`./udostepnione/${Date.now()}-${n++}`), new Response(plik, {
      headers: { 'content-type': plik.type || 'application/octet-stream', 'x-nazwa': encodeURIComponent(plik.name || 'plik') },
    }));
  }
  // udostępniony sam tekst (np. notatka) -> plik .md
  const tekst = [dane.get('tytul'), dane.get('tekst')].filter(Boolean).join('\n\n');
  if (!n && tekst) {
    await pamiec.put(new Request(`./udostepnione/${Date.now()}-tekst`), new Response(tekst, {
      headers: { 'content-type': 'text/markdown', 'x-nazwa': encodeURIComponent('udostepniony-tekst.md') },
    }));
  }
  return Response.redirect('./?udostepnione=1', 303);
}

self.addEventListener('fetch', (e) => {
  const zadanie = e.request;
  const adres = new URL(zadanie.url);
  if (adres.origin !== location.origin) return; // obrazki z internetu idą wprost do sieci
  if (zadanie.method === 'POST' && adres.pathname.endsWith('/udostepnij')) {
    e.respondWith(odbierzUdostepnione(zadanie));
    return;
  }
  if (zadanie.method !== 'GET') return;
  e.respondWith((async () => {
    const pamiec = await caches.open(PAMIEC);
    // podgląd na komputerze programisty: najpierw sieć, żeby widać było zmiany
    if (['localhost', '127.0.0.1'].includes(location.hostname)) {
      try {
        const odp = await fetch(zadanie);
        if (odp.ok && odp.type === 'basic') pamiec.put(zadanie, odp.clone());
        return odp;
      } catch { /* bez sieci: pamięć poniżej */ }
    }
    // każda strona z pamięci pod własnym adresem; nieznany adres w aplikacji -> strona główna
    const zapisany = await pamiec.match(zadanie, { ignoreSearch: true })
      || (zadanie.mode === 'navigate' ? await pamiec.match('index.html') : undefined);
    if (zapisany) return zapisany;
    const odp = await fetch(zadanie);
    // reszta (czcionki zapasowe, mapy znaków, wasm) trafia do pamięci przy pierwszym użyciu
    if (odp.ok && odp.type === 'basic') pamiec.put(zadanie, odp.clone());
    return odp;
  })());
});
