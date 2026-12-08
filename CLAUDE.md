# CLAUDE.md — izi_pdf/.md BudujemyAI

Konwerter PDF ⇄ Markdown jako PWA (komputer + Android przez Chrome). Pisz do użytkownika po polsku, prosto, bez żargonu.

## Zasady przy zmianach

- Wszystko dzieje się w przeglądarce. **Żadnego wysyłania plików na serwer**, żadnej analityki, żadnych CDN w czasie działania.
- Bez kroku budowania: `app/` to gotowa strona. Biblioteki tylko przez `package.json` + `node narzedzia/vendor.mjs` (przypięte wersje). Po zmianie czcionek `vendor.mjs` przelicza `app/vendor/fonts/zasieg.json`.
- `md-do-pdf.js` i `pdf-do-md.js` to czyste funkcje (bez DOM) — działają w przeglądarce i w testach Node. Nie dodawaj do nich `document`/`window`.
- Heurystyki PDF → MD zmieniaj z testem: przykład w `testy/konwersje.test.mjs` (syntetyczne elementy albo test w obie strony). Sprawdzaj też na prawdziwych PDF-ach (np. e-booki platformy), nie tylko na wygenerowanych.
- `pdfmake` rysuje kropki list jako kółka; dlatego listy w `md-do-pdf.js` to kolumny ze znakiem tekstowym. Nie wracaj do `ul`/`ol` pdfmake, bo PDF → MD przestanie widzieć listy.
- Nowa wersja = `node narzedzia/wersja.mjs X.Y.Z` (zmienia `const WERSJA` w `sw.js`; bez tego użytkownicy zostaną na starej wersji z pamięci offline). Nowe pliki aplikacji dopisz do `SKORUPA` w `sw.js`.
- Atrybut `hidden` musi wygrywać z CSS (`[hidden] { display: none !important; }`) — nie usuwaj tej reguły.
- CSP jest w `<meta>` w `index.html`: skrypty tylko z `self` (+ `wasm-unsafe-eval` dla pdf.js). Nie dodawaj skryptów inline ani zewnętrznych.
- Teksty w `.cmd` i `.ps1` bez polskich liter; pliki `.cmd` z końcami linii CRLF.

## Sprawdzenie po zmianie

1. `npm test` — wszystkie testy przechodzą.
2. Podgląd `python -m http.server 8812 --directory app`: konwersja w obie strony (plik .pdf, plik .md, wklejony tekst), konsola bez błędów.
3. Telefon pionowo (412 px) i poziomo (ok. 860 × 390) oraz komputer; jasny i ciemny motyw.
4. Offline: po pierwszym otwarciu zatrzymaj serwer i odśwież — aplikacja ma działać.
