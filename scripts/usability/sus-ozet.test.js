// sus-ozet.js testleri: node --test scripts/usability/sus-ozet.test.js
// Buradaki satırlar yalnızca betiği sınamak için uydurulmuş sentetik değerlerdir;
// kullanılabilirlik raporunda kullanılmaz.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseCsv, susScore, median, sampleSd, summarize } = require('./sus-ozet');

function writeDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sus-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

const HEADER_P = 'kod,rol,yas_araligi,sus1,sus2,sus3,sus4,sus5,sus6,sus7,sus8,sus9,sus10\n';
const HEADER_T = 'kod,gorev,basari,sure_sn,hata\n';
const HEADER_K = 'kod,once,kagit_sure_sn,kagit_hata,sistem_sure_sn,sistem_hata\n';

test('SUS puanı Brooke formülüyle hesaplanır', () => {
  assert.equal(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), 100);
  assert.equal(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), 0);
  assert.equal(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), 50);
  assert.equal(susScore([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]), 75);
  assert.equal(susScore([4, 2, null, 2, 4, 2, 4, 2, 4, 2]), null);
});

test('ortanca ve örneklem standart sapması', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(sampleSd([5]), null);
  assert.equal(sampleSd([2, 4, 4, 4, 5, 5, 7, 9]).toFixed(4), '2.1381');
});

test('noktalı virgüllü ve BOM içeren CSV okunur', () => {
  const { header, rows } = parseCsv('﻿kod;gorev\r\nK01;G1\r\n\r\n', 'x.csv');
  assert.deepEqual(header, ['kod', 'gorev']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].gorev, 'G1');
  assert.equal(rows[0]._line, 2);
});

test('geçerli veriden B2–B5 tabloları üretilir', () => {
  const dir = writeDir({
    'katilimcilar.csv':
      HEADER_P +
      'K01,calisan,25-34,4,2,4,2,4,2,4,2,4,2\n' +
      'K02,resepsiyon,18-24,5,1,5,1,5,1,5,1,5,1\n' +
      'K03,calisan,25-34,3,3,3,3,,3,3,3,3,3\n',
    'gorevler.csv': HEADER_T + 'K01,G1,B,60,0\nK02,G1,Y,90,2\nK02,G3,X,120,3\n',
    'kagit.csv': HEADER_K + 'K01,kagit,100,1,50,0\nK02,sistem,80,0,40,1\n',
  });
  const { errors, warnings, markdown } = summarize(dir);
  assert.deepEqual(errors, []);
  assert.ok(warnings.some((w) => w.includes('en az 15')));
  assert.match(markdown, /\| Çalışan \| 2 \| 25-34: 2 \|/);
  assert.match(markdown, /\| Geçerli yanıt sayısı \| 2 \(eksik maddeli: K03\) \|/);
  assert.match(markdown, /\| Ortalama \| 87\.5 \|/);
  assert.match(markdown, /\| K03 \| Çalışan \| hesaplanmadı \(boş madde\) \|/);
  assert.match(markdown, /\| G1 \| 2 \| 1 \| 1 \| 0 \| 75\.0 \| 1\.00 \|/);
  assert.match(markdown, /\| Ortanca süre \(sn\) \| 90\.0 \| 45\.0 \|/);
});

test('hatalı satırlar satır numarasıyla bildirilir', () => {
  const dir = writeDir({
    'katilimcilar.csv': HEADER_P + 'Ahmet,calisan,25-34,4,2,4,2,4,2,4,2,4,2\nK02,misafir,25-34,4,2,4,2,4,2,4,2,4,2\nK03,admin,25-34,6,2,4,2,4,2,4,2,4,2\n',
    'gorevler.csv': HEADER_T + 'K09,G1,B,60,0\n',
    'kagit.csv': HEADER_K,
  });
  const { errors } = summarize(dir);
  assert.ok(errors.some((e) => e.includes('satır 2') && e.includes('K01 biçiminde değil')));
  assert.ok(errors.some((e) => e.includes('satır 3') && e.includes('rol "misafir"')));
  assert.ok(errors.some((e) => e.includes('satır 4') && e.includes('sus1 = "6"')));
  assert.ok(errors.some((e) => e.includes('K09 katilimcilar.csv içinde yok')));
});

test('A6 sırasına uymayan karşılaştırma uyarı verir', () => {
  const dir = writeDir({
    'katilimcilar.csv': HEADER_P + 'K01,calisan,25-34,4,2,4,2,4,2,4,2,4,2\n',
    'gorevler.csv': HEADER_T,
    'kagit.csv': HEADER_K + 'K01,sistem,100,1,50,0\n',
  });
  const { errors, warnings } = summarize(dir);
  assert.deepEqual(errors, []);
  assert.ok(warnings.some((w) => w.includes('"kagit" olmalıydı')));
});

test('boş şablonlar hatasız okunur', () => {
  const { errors } = summarize(path.join(__dirname, 'sablon'));
  assert.deepEqual(errors, []);
});
