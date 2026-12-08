import test from 'node:test';
import assert from 'node:assert/strict';
import { rodzajPrzegladarki, instrukcjaInstalacji } from '../app/instalacja.js';

const UA = {
  opera: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/126.0.0.0',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  operaAndroid: 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 OPR/90.0.0.0',
  samsung: 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
};

test('rodzajPrzegladarki rozpoznaje popularne przeglądarki', () => {
  assert.equal(rodzajPrzegladarki(UA.opera), 'opera-komputer');
  assert.equal(rodzajPrzegladarki(UA.edge), 'edge-komputer');
  assert.equal(rodzajPrzegladarki(UA.chrome), 'chrome-komputer');
  assert.equal(rodzajPrzegladarki(UA.firefox), 'firefox-komputer');
  assert.equal(rodzajPrzegladarki(UA.chromeAndroid), 'chrome-android');
  assert.equal(rodzajPrzegladarki(UA.operaAndroid), 'opera-android');
  assert.equal(rodzajPrzegladarki(UA.samsung), 'samsung-android');
  assert.equal(rodzajPrzegladarki(UA.iphone), 'ios');
  assert.equal(rodzajPrzegladarki(UA.safariMac), 'safari-komputer');
  assert.equal(rodzajPrzegladarki(UA.safariMac, true), 'ios'); // iPad udaje Maca
});

test('Opera na komputerze: podpowiedź Edge/Chrome i kopiowanie adresu', () => {
  const i = instrukcjaInstalacji('opera-komputer');
  assert.equal(i.tytul, 'Opera nie instaluje aplikacji na komputerze');
  assert.ok(i.kopiujAdres);
  assert.match(i.kroki.join(' '), /Edge albo Chrome/);
  assert.match(i.uwaga, /korzystać z Opery/);
});

test('Chrome na Androidzie bez kopiowania, inne androidowe z Chrome', () => {
  assert.equal(instrukcjaInstalacji('chrome-android').kopiujAdres, false);
  const o = instrukcjaInstalacji('opera-android');
  assert.ok(o.kopiujAdres);
  assert.match(o.uwaga, /Opery/);
  assert.match(instrukcjaInstalacji('samsung-android').uwaga, /Samsung Internet/);
});

test('każdy rodzaj ma tytuł, kroki i uwagę', () => {
  for (const r of ['chrome-komputer', 'edge-komputer', 'firefox-komputer', 'safari-komputer', 'inna-komputer', 'inna-android', 'ios']) {
    const i = instrukcjaInstalacji(r);
    assert.ok(i.tytul && i.kroki.length && i.uwaga, r);
  }
  assert.equal(instrukcjaInstalacji('inna-komputer').tytul, 'Ta przeglądarka nie instaluje aplikacji na komputerze');
});
