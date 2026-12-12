#!/usr/bin/env node
// H8-9 (#160): Kullanılabilirlik oturumlarının sonuç tablolarını (docs/test/kullanilabilirlik.md,
// B2–B5) gözlem formlarından girilen CSV dosyalarından üretir. Rapora elle sayı yazılmaz;
// tablolar bu betiğin çıktısından kopyalanır.
//
//   node scripts/usability/sus-ozet.js <klasör>
//
// Klasörde üç dosya beklenir (boş şablonlar: scripts/usability/sablon/):
//   katilimcilar.csv  kod,rol,yas_araligi,sus1..sus10
//   gorevler.csv      kod,gorev,basari,sure_sn,hata
//   kagit.csv         kod,once,kagit_sure_sn,kagit_hata,sistem_sure_sn,sistem_hata
// Ayırıcı virgül ya da noktalı virgül olabilir (Türkçe Excel noktalı virgülle kaydeder).
// Yalnızca Node'un kendi modülleri kullanılır.

const fs = require('node:fs');
const path = require('node:path');

const ROLES = {
  calisan: 'Çalışan',
  yonetici: 'Yönetici',
  resepsiyon: 'Resepsiyon',
  admin: 'Admin',
  ziyaretci: 'Ziyaretçi (yalnızca kiosk)',
};
const AGE_RANGES = ['18-24', '25-34', '35-44', '45+'];
const OUTCOMES = ['B', 'Y', 'X'];
const TASKS = Array.from({ length: 10 }, (_, i) => `G${i + 1}`);
const ORDERS = ['kagit', 'sistem'];
const CODE_PATTERN = /^K\d{2,}$/;

// --- CSV -------------------------------------------------------------------------------------

function parseCsv(text, file) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const headerLine = lines[0] ?? '';
  const delimiter = headerLine.includes(';') ? ';' : ',';
  const header = headerLine.split(delimiter).map((cell) => cell.trim());
  const rows = [];
  lines.slice(1).forEach((line, index) => {
    if (!line.trim()) return;
    const cells = line.split(delimiter).map((cell) => cell.trim());
    const row = { _line: index + 2, _file: file };
    header.forEach((name, i) => {
      row[name] = cells[i] ?? '';
    });
    rows.push(row);
  });
  return { header, rows };
}

function readCsv(dir, file, expectedHeader, errors) {
  const full = path.join(dir, file);
  if (!fs.existsSync(full)) {
    errors.push(`${file}: dosya yok`);
    return [];
  }
  const { header, rows } = parseCsv(fs.readFileSync(full, 'utf8'), file);
  const missing = expectedHeader.filter((name) => !header.includes(name));
  if (missing.length) {
    errors.push(`${file}: başlıkta eksik sütun: ${missing.join(', ')}`);
    return [];
  }
  return rows;
}

// --- Doğrulama -------------------------------------------------------------------------------

const where = (row) => `${row._file} satır ${row._line}`;

function intIn(value, min, max) {
  if (!/^\d+$/.test(value)) return null;
  const number = Number(value);
  return number >= min && number <= max ? number : null;
}

// Brooke (1996): tek maddeler puan − 1, çift maddeler 5 − puan, toplam × 2,5.
function susScore(answers) {
  if (answers.some((answer) => answer === null)) return null;
  const sum = answers.reduce((total, answer, i) => total + (i % 2 === 0 ? answer - 1 : 5 - answer), 0);
  return sum * 2.5;
}

function validateParticipants(rows, errors) {
  const participants = new Map();
  for (const row of rows) {
    if (!CODE_PATTERN.test(row.kod)) {
      errors.push(`${where(row)}: kod "${row.kod}" K01 biçiminde değil`);
      continue;
    }
    if (participants.has(row.kod)) {
      errors.push(`${where(row)}: ${row.kod} ikinci kez yazılmış`);
      continue;
    }
    if (!ROLES[row.rol]) {
      errors.push(`${where(row)}: rol "${row.rol}" geçersiz (${Object.keys(ROLES).join(', ')})`);
      continue;
    }
    if (!AGE_RANGES.includes(row.yas_araligi)) {
      errors.push(`${where(row)}: yaş aralığı "${row.yas_araligi}" geçersiz (${AGE_RANGES.join(', ')})`);
      continue;
    }
    const answers = [];
    let invalid = false;
    for (let i = 1; i <= 10; i += 1) {
      const raw = row[`sus${i}`];
      if (raw === '') {
        answers.push(null); // Boş madde: SUS hesaplanmaz, katılımcı yine de sayılır.
        continue;
      }
      const value = intIn(raw, 1, 5);
      if (value === null) {
        errors.push(`${where(row)}: sus${i} = "${raw}" 1–5 arası değil`);
        invalid = true;
      }
      answers.push(value);
    }
    if (invalid) continue;
    participants.set(row.kod, { code: row.kod, role: row.rol, age: row.yas_araligi, sus: susScore(answers) });
  }
  return participants;
}

function validateTasks(rows, participants, errors) {
  const results = [];
  const seen = new Set();
  for (const row of rows) {
    if (!participants.has(row.kod)) {
      errors.push(`${where(row)}: ${row.kod} katilimcilar.csv içinde yok`);
      continue;
    }
    if (!TASKS.includes(row.gorev)) {
      errors.push(`${where(row)}: görev "${row.gorev}" G1–G10 değil`);
      continue;
    }
    const key = `${row.kod}/${row.gorev}`;
    if (seen.has(key)) {
      errors.push(`${where(row)}: ${row.kod} için ${row.gorev} ikinci kez yazılmış`);
      continue;
    }
    if (!OUTCOMES.includes(row.basari)) {
      errors.push(`${where(row)}: başarı "${row.basari}" B, Y ya da X değil`);
      continue;
    }
    const seconds = intIn(row.sure_sn, 1, 3600);
    const mistakes = intIn(row.hata, 0, 1000);
    if (seconds === null || mistakes === null) {
      errors.push(`${where(row)}: süre (sn) ve hata tam sayı olmalı`);
      continue;
    }
    seen.add(key);
    results.push({ code: row.kod, task: row.gorev, outcome: row.basari, seconds, mistakes });
  }
  return results;
}

function validatePaper(rows, participants, errors, warnings) {
  const results = [];
  const seen = new Set();
  for (const row of rows) {
    if (!participants.has(row.kod)) {
      errors.push(`${where(row)}: ${row.kod} katilimcilar.csv içinde yok`);
      continue;
    }
    if (seen.has(row.kod)) {
      errors.push(`${where(row)}: ${row.kod} ikinci kez yazılmış`);
      continue;
    }
    if (!ORDERS.includes(row.once)) {
      errors.push(`${where(row)}: once "${row.once}" kagit ya da sistem değil`);
      continue;
    }
    const values = ['kagit_sure_sn', 'kagit_hata', 'sistem_sure_sn', 'sistem_hata'].map((name) =>
      intIn(row[name], name.endsWith('_sn') ? 1 : 0, name.endsWith('_sn') ? 3600 : 1000)
    );
    if (values.includes(null)) {
      errors.push(`${where(row)}: süreler ve hata sayıları tam sayı olmalı`);
      continue;
    }
    // A6: tek numaralılar önce kâğıt, çift numaralılar önce sistem.
    const expected = Number(row.kod.slice(1)) % 2 === 1 ? 'kagit' : 'sistem';
    if (row.once !== expected) {
      warnings.push(`${where(row)}: ${row.kod} için A6 sırası "${expected}" olmalıydı, "${row.once}" yazılmış`);
    }
    seen.add(row.kod);
    const [paperSeconds, paperMistakes, systemSeconds, systemMistakes] = values;
    results.push({ code: row.kod, paperSeconds, paperMistakes, systemSeconds, systemMistakes });
  }
  return results;
}

// --- İstatistik ------------------------------------------------------------------------------

const sum = (list) => list.reduce((a, b) => a + b, 0);
const mean = (list) => sum(list) / list.length;

function median(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Örneklem standart sapması (n − 1). Tek değerde tanımsızdır.
function sampleSd(list) {
  if (list.length < 2) return null;
  const m = mean(list);
  return Math.sqrt(sum(list.map((x) => (x - m) ** 2)) / (list.length - 1));
}

const fmt = (value, digits = 1) => (value === null || value === undefined ? '—' : value.toFixed(digits));

// --- Tablolar --------------------------------------------------------------------------------

function participantTable(participants) {
  const lines = ['| Rol | Kişi | Yaş aralıkları |', '|---|---|---|'];
  for (const [key, label] of Object.entries(ROLES)) {
    const group = [...participants.values()].filter((p) => p.role === key);
    const ages = AGE_RANGES.map((range) => [range, group.filter((p) => p.age === range).length])
      .filter(([, count]) => count > 0)
      .map(([range, count]) => `${range}: ${count}`)
      .join(', ');
    lines.push(`| ${label} | ${group.length} | ${ages || '—'} |`);
  }
  lines.push(`| **Toplam** | **${participants.size}** | |`);
  return lines.join('\n');
}

function susTables(participants) {
  const all = [...participants.values()].sort((a, b) => a.code.localeCompare(b.code, 'tr', { numeric: true }));
  const scores = all.map((p) => p.sus).filter((score) => score !== null);
  const missing = all.filter((p) => p.sus === null).map((p) => p.code);
  const summary = [
    '| Ölçü | Değer |',
    '|---|---|',
    `| Geçerli yanıt sayısı | ${scores.length}${missing.length ? ` (eksik maddeli: ${missing.join(', ')})` : ''} |`,
    `| Ortalama | ${scores.length ? fmt(mean(scores)) : '—'} |`,
    `| Ortanca | ${scores.length ? fmt(median(scores)) : '—'} |`,
    `| En düşük / en yüksek | ${scores.length ? `${fmt(Math.min(...scores))} / ${fmt(Math.max(...scores))}` : '—'} |`,
    `| Standart sapma (örneklem, n − 1) | ${fmt(sampleSd(scores))} |`,
  ];
  const rows = ['| Katılımcı | Rol | SUS |', '|---|---|---|'];
  for (const p of all) rows.push(`| ${p.code} | ${ROLES[p.role]} | ${p.sus === null ? 'hesaplanmadı (boş madde)' : fmt(p.sus)} |`);
  return `${summary.join('\n')}\n\nPuan dağılımı (her katılımcı bir satır):\n\n${rows.join('\n')}`;
}

function taskTable(tasks) {
  const lines = [
    '| Görev | Deneyen | Yardımsız başarı | Yardımla | Başarısız | Ortanca süre (sn) | Ortalama hata |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const task of TASKS) {
    const group = tasks.filter((t) => t.task === task);
    if (!group.length) continue;
    const count = (outcome) => group.filter((t) => t.outcome === outcome).length;
    lines.push(
      `| ${task} | ${group.length} | ${count('B')} | ${count('Y')} | ${count('X')} | ${fmt(median(group.map((t) => t.seconds)))} | ${fmt(mean(group.map((t) => t.mistakes)), 2)} |`
    );
  }
  return lines.length > 2 ? lines.join('\n') : '(görev kaydı yok)';
}

function paperTable(paper) {
  if (!paper.length) return '(karşılaştırma kaydı yok)';
  const col = (name) => paper.map((p) => p[name]);
  const range = (list) => `${Math.min(...list)} / ${Math.max(...list)}`;
  return [
    '| Ölçü | Kâğıt | Sistem |',
    '|---|---|---|',
    `| Katılımcı | ${paper.length} | ${paper.length} |`,
    `| Ortanca süre (sn) | ${fmt(median(col('paperSeconds')))} | ${fmt(median(col('systemSeconds')))} |`,
    `| En kısa / en uzun (sn) | ${range(col('paperSeconds'))} | ${range(col('systemSeconds'))} |`,
    `| Ortalama hata | ${fmt(mean(col('paperMistakes')), 2)} | ${fmt(mean(col('systemMistakes')), 2)} |`,
  ].join('\n');
}

// --- Giriş noktası ---------------------------------------------------------------------------

function summarize(dir) {
  const errors = [];
  const warnings = [];
  const participantRows = readCsv(dir, 'katilimcilar.csv', ['kod', 'rol', 'yas_araligi', ...Array.from({ length: 10 }, (_, i) => `sus${i + 1}`)], errors);
  const taskRows = readCsv(dir, 'gorevler.csv', ['kod', 'gorev', 'basari', 'sure_sn', 'hata'], errors);
  const paperRows = readCsv(dir, 'kagit.csv', ['kod', 'once', 'kagit_sure_sn', 'kagit_hata', 'sistem_sure_sn', 'sistem_hata'], errors);

  const participants = validateParticipants(participantRows, errors);
  const tasks = validateTasks(taskRows, participants, errors);
  const paper = validatePaper(paperRows, participants, errors, warnings);

  if (participants.size < 15) {
    warnings.push(`Katılımcı sayısı ${participants.size}; kabul ölçütü en az 15`);
  }

  const markdown = [
    '### B2. Katılımcı özeti',
    participantTable(participants),
    '### B3. SUS puanı',
    susTables(participants),
    '### B4. Görev sonuçları',
    taskTable(tasks),
    '### B5. Kâğıt ve sistem süre karşılaştırması',
    paperTable(paper),
  ].join('\n\n');

  return { errors, warnings, markdown, participants, tasks, paper };
}

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Kullanım: node scripts/usability/sus-ozet.js <klasör>');
    process.exit(2);
  }
  const { errors, warnings, markdown } = summarize(path.resolve(dir));
  for (const warning of warnings) console.error(`Uyarı: ${warning}`);
  if (errors.length) {
    for (const error of errors) console.error(`Hata: ${error}`);
    console.error(`${errors.length} hata var; tablolar yazılmadı. Satırları düzeltip yeniden çalıştırın.`);
    process.exit(1);
  }
  console.log(markdown);
}

module.exports = { parseCsv, susScore, median, sampleSd, summarize };
