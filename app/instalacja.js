// Instrukcja instalacji zależnie od przeglądarki. Czyste funkcje (testowane w Node).
// Chrome i Edge mają własne okno instalacji (beforeinstallprompt); reszta dostaje instrukcję,
// a Opera i Firefox na komputerze — podpowiedź, żeby otworzyć adres w Edge albo Chrome.

/** Rodzaj przeglądarki z napisu User-Agent. */
export function rodzajPrzegladarki(ua = '', dotykowyMac = false) {
  const telefonApple = /iPhone|iPad|iPod/.test(ua) || (dotykowyMac && /Macintosh/.test(ua));
  if (telefonApple) return 'ios';
  const android = /Android/.test(ua);
  let nazwa = 'inna';
  if (/OPR\/|OPT\/|Opera/.test(ua)) nazwa = 'opera';
  else if (/Edg(A|iOS)?\//.test(ua)) nazwa = 'edge';
  else if (/SamsungBrowser\//.test(ua)) nazwa = 'samsung';
  else if (/Firefox\/|FxiOS\//.test(ua)) nazwa = 'firefox';
  else if (/Chrome\/|CriOS\//.test(ua)) nazwa = 'chrome';
  else if (/Macintosh/.test(ua) && /Safari\//.test(ua)) nazwa = 'safari';
  return `${nazwa}-${android ? 'android' : 'komputer'}`;
}

const NAZWY = { opera: 'Opery', firefox: 'Firefoksa', safari: 'Safari', samsung: 'Samsung Internet', inna: 'tej przeglądarki' };

const KROKI_CHROME_ANDROID = ['W Chrome stuknij menu ⋮ (prawy górny róg).', 'Wybierz „Dodaj do ekranu głównego”, potem „Zainstaluj”.'];
const JUZ_ZAINSTALOWANA = 'Jeśli tej opcji nie ma, izi jest już zainstalowana — otwórz ją ze skrótu na pulpicie albo z menu Start.';

/** { tytul, kroki: [..], uwaga, kopiujAdres } dla danego rodzaju przeglądarki. */
export function instrukcjaInstalacji(rodzaj) {
  const [nazwa, system] = rodzaj.split('-');
  if (rodzaj === 'ios') {
    return {
      tytul: 'Dodaj izi do ekranu początkowego',
      kroki: ['Stuknij przycisk Udostępnij (kwadrat ze strzałką).', 'Wybierz „Do ekranu początkowego”, potem „Dodaj”.'],
      uwaga: 'Na iPhonie izi nie pojawi się w menu Udostępnij innych aplikacji — pliki wybierasz w samej aplikacji.',
      kopiujAdres: false,
    };
  }
  if (system === 'android') {
    if (nazwa === 'chrome') {
      return {
        tytul: 'Zainstaluj izi na telefonie',
        kroki: KROKI_CHROME_ANDROID,
        uwaga: 'Po instalacji izi pojawi się w menu Udostępnij — np. PDF z Gmaila wyślesz prosto do aplikacji.',
        kopiujAdres: false,
      };
    }
    return {
      tytul: 'Najlepiej zainstalować z Chrome',
      kroki: ['Skopiuj adres przyciskiem poniżej i otwórz go w Chrome.', ...KROKI_CHROME_ANDROID],
      uwaga: `Z ${NAZWY[nazwa] || NAZWY.inna} da się najwyżej dodać skrót do ekranu, ale wtedy izi nie pojawi się w menu Udostępnij.`,
      kopiujAdres: true,
    };
  }
  if (nazwa === 'chrome') {
    return {
      tytul: 'Zainstaluj izi w Chrome',
      kroki: ['Kliknij ikonkę monitora ze strzałką po prawej stronie paska adresu.', 'Albo: menu ⋮ → „Przesyłaj, zapisuj i udostępniaj” → „Zainstaluj stronę jako aplikację”.'],
      uwaga: JUZ_ZAINSTALOWANA,
      kopiujAdres: false,
    };
  }
  if (nazwa === 'edge') {
    return {
      tytul: 'Zainstaluj izi w Edge',
      kroki: ['Kliknij ikonkę „Aplikacja dostępna” po prawej stronie paska adresu.', 'Albo: menu ⋯ → „Aplikacje” → „Zainstaluj tę witrynę jako aplikację”.'],
      uwaga: JUZ_ZAINSTALOWANA,
      kopiujAdres: false,
    };
  }
  if (nazwa === 'safari') {
    return {
      tytul: 'Dodaj izi do Docka',
      kroki: ['W Safari wybierz menu „Plik” → „Dodaj do Docka”.'],
      uwaga: 'Pliki .pdf i .md przez „Otwórz za pomocą” otworzysz tylko po instalacji z Chrome albo Edge.',
      kopiujAdres: false,
    };
  }
  const ta = NAZWY[nazwa] || NAZWY.inna;
  const kto = { opera: 'Opera', firefox: 'Firefox' }[nazwa] || 'Ta przeglądarka';
  return {
    tytul: `${kto} nie instaluje aplikacji na komputerze`,
    kroki: ['Skopiuj adres przyciskiem poniżej.', 'Otwórz go w Edge albo Chrome.', 'Kliknij ikonkę instalacji po prawej stronie paska adresu.'],
    uwaga: `Potem możesz dalej korzystać z ${ta}, a izi uruchamiać ze skrótu na pulpicie albo z menu Start.`,
    kopiujAdres: true,
  };
}
