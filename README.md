# izi_pdf/.md BudujemyAI

Prosta aplikacja do zamiany **PDF → Markdown (.md)** i **Markdown → PDF**. Działa w przeglądarce na komputerze i na Androidzie (Chrome), da się ją zainstalować jak zwykłą aplikację i działa bez internetu.

**Pliki nie opuszczają urządzenia.** Serwer wysyła tylko samą aplikację; konwersja dzieje się w przeglądarce.

Adres: **https://pdf.md.budujemyai.pl**

## Co potrafi

- **PDF → MD**: nagłówki (po wielkości czcionki), akapity, listy (także z kropkami rysowanymi przez Chrome/Word), zadania ☐/☑, pogrubienie, kursywa, kod, linki, proste tabele, cytaty. Usuwa numery stron i powtarzające się stopki, skleja dzielone wyrazy, rozpoznaje układ dwukolumnowy.
- **MD → PDF**: A4 z polskimi literami, nagłówki z zakładkami PDF, listy (zagnieżdżone i zadaniowe), tabele, cytaty, kod, linki, obrazki. Notatki z Obsidiana: frontmatter, `[[linki]]`, `![[obrazki]]`, callouty, `==zakreślenia==`. Strzałki i znaczki (→ ✔ ★) z czcionek zapasowych, emoji bez odpowiednika są pomijane.
- Kilka plików naraz, przeciąganie, wklejanie tekstu Markdown, pobieranie, kopiowanie, udostępnianie.
- Polityka prywatności z opisem „jak to działa” (`app/polityka-prywatnosci.html`), dostępna też offline.
- **Android**: po instalacji aplikacja jest w menu *Udostępnij* (np. PDF z Gmaila → izi).
- **Komputer**: po instalacji z Chrome/Edge — skrót na pulpicie, *Otwórz za pomocą* dla `.pdf` i `.md`.

Ograniczenia: skany bez warstwy tekstu (brak OCR), złożone tabele i nietypowe układy wychodzą jako zwykły tekst.

## Instalacja (dla użytkownika)

- **Android (Chrome)**: wejdź na adres → menu ⋮ → *Dodaj do ekranu głównego* → *Zainstaluj*.
- **Windows / Mac (Chrome lub Edge)**: wejdź na adres → ikonka instalacji w pasku adresu (albo przycisk *Zainstaluj* w aplikacji).

## Budowa

Bez kroku budowania: czysty HTML/CSS/JS w `app/`, biblioteki w `app/vendor/` (bez CDN).

| Plik | Rola |
|---|---|
| `app/index.html`, `app/styl.css`, `app/aplikacja.js` | interfejs |
| `app/pdf-do-md.js` | PDF → MD: odczyt przez pdf.js + heurystyki (czyste funkcje) |
| `app/md-do-pdf.js` | MD → PDF: markdown-it → opis dokumentu pdfmake |
| `app/sw.js`, `app/manifest.webmanifest` | PWA: offline, instalacja, udostępnianie, „Otwórz za pomocą” |
| `app/vercel.json` | nagłówki dla Vercela |
| `narzedzia/vendor.mjs` | kopiuje biblioteki z `node_modules` do `app/vendor/` i liczy zasięg znaków czcionek |
| `narzedzia/ikony.py` | rysuje ikony (Pillow) |
| `narzedzia/wersja.mjs` | ustawia numer wersji (`wersja.txt`, `sw.js`, `package.json`) |
| `testy/` | testy `node --test` (heurystyki, MD → PDF → MD w obie strony) |

## Praca nad kodem

```powershell
npm install
npm test
```

Podgląd lokalny: `python -m http.server 8812 --directory app` → http://localhost:8812 (na `localhost` service worker najpierw pyta sieć, więc zmiany widać od razu).

Zmiana wersji bibliotek: popraw wersję w `package.json` → `npm install` → `node narzedzia/vendor.mjs` → testy.

## Wdrożenie (Vercel)

1. `node narzedzia/wersja.mjs X.Y.Z` (nowa wersja = nowa pamięć offline u użytkowników), testy, commit.
2. Skopiuj `app/` **poza repozytorium** (Vercel blokuje wdrożenia po autorze commita) i z tej kopii:
   `npx vercel@68.0.0 deploy --prod --yes --scope daniel-baranowski-budujemy-ai` (projekt `pdf-md-budujemyai`).
3. Domena `pdf.md.budujemyai.pl`: rekord CNAME `pdf.md` w DNS budujemyai.pl na adres podany przez Vercel.

## SEO i wyszukiwarki

- `app/index.html`: tytuł i opis pod frazy „PDF na Markdown / Markdown na PDF”, `canonical`, Open Graph (`app/og.png`, rysuje `narzedzia/og.py`), JSON-LD (`WebApplication`, `WebSite`, `FAQPage`; autor i wydawca z tymi samymi `@id` co na danielbaranowski.pl i budujemyai.pl).
- Pod narzędziem jest widoczna treść (do czego, jak zamienić, porównanie, pytania, autor). **Pytania FAQ na stronie i w JSON-LD muszą być identyczne** — pilnuje tego `testy/seo.test.mjs`.
- `app/robots.txt`, `app/sitemap.xml` (przy zmianie treści popraw `lastmod`), `app/llms.txt` (opis dla wyszukiwarek AI).
- `app/vercel.json` przekierowuje `pdf-md-budujemyai.vercel.app` na domenę.
- Google Search Console: właściwość „Domena” `budujemyai.pl` obejmuje subdomenę; mapa strony: `https://pdf.md.budujemyai.pl/sitemap.xml`.

## Licencja

Apache 2.0 — zob. `LICENSE`. Biblioteki i czcionki w `app/vendor/` mają własne licencje (zob. `NOTICE`).
