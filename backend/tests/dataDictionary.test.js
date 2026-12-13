// Veri sözlüğü ve ER diyagramı şemayla aynı mı (#169)?
// docs/er/veri-sozlugu.md'deki tablo, alan, tür, boş olabilirlik ve enum listeleri Prisma'nın şema
// modeliyle (DMMF) iki yönde karşılaştırılır. docs/er/er-diagram.md'deki varlık ve alanlar da
// şemayla karşılaştırılır. Şemada bir alan değişip belgeler güncellenmezse test kırılır.
const fs = require('fs');
const path = require('path');
const { Prisma } = require('@prisma/client');

const DOCS = path.join(__dirname, '../../docs/er');
const dictionary = fs.readFileSync(path.join(DOCS, 'veri-sozlugu.md'), 'utf8');
const erDiagram = fs.readFileSync(path.join(DOCS, 'er-diagram.md'), 'utf8');
const { models, enums } = Prisma.dmmf.datamodel;

const scalarFields = (model) => model.fields.filter((field) => field.kind !== 'object');

// Belgedeki tür yazımı: text, timestamp(3), date, integer, boolean, jsonb, text[] ya da enum adı
function expectedType(field) {
  if (field.kind === 'enum') return field.type;
  const base = {
    String: 'text',
    Int: 'integer',
    Boolean: 'boolean',
    Json: 'jsonb',
    DateTime: field.nativeType?.[0] === 'Date' ? 'date' : 'timestamp(3)',
  }[field.type];
  if (!base) throw new Error(`Testte karşılığı olmayan tür: ${field.type}`);
  return field.isList ? `${base}[]` : base;
}

// "### `users` (User)" başlıkları ve altındaki "| `alan` | tür | Boş | ..." satırları
function parseDictionaryTables() {
  const tables = {};
  let current = null;
  for (const line of dictionary.split('\n')) {
    const heading = line.match(/^### `(\w+)` \((\w+)\)$/);
    if (heading) {
      current = { table: heading[1], fields: {} };
      tables[heading[2]] = current;
      continue;
    }
    if (/^#{1,3} /.test(line)) current = null;
    if (!current) continue;
    const row = line.match(/^\| `(\w+)` \| (.+?) \| (Evet¹?|Hayır) \|/);
    if (row) {
      const type = row[2].match(/^\[`(\w+)`\]\(#enum-\w+\)$/)?.[1] ?? row[2].match(/^`([^`]+)`$/)?.[1] ?? row[2];
      current.fields[row[1]] = { type, nullable: row[3] !== 'Hayır', listNote: row[3] === 'Evet¹' };
    }
  }
  return tables;
}

// "#### <a id="enum-x"></a>`Name`" başlıkları ve altındaki "| `DEĞER` |" satırları
function parseDictionaryEnums() {
  const result = {};
  let current = null;
  for (const line of dictionary.split('\n')) {
    const heading = line.match(/^#### <a id="enum-\w+"><\/a>`(\w+)`$/);
    if (heading) {
      current = heading[1];
      result[current] = [];
      continue;
    }
    if (/^#{1,4} /.test(line)) current = null;
    const row = current && line.match(/^\| `(\w+)` \|/);
    if (row) result[current].push(row[1]);
  }
  return result;
}

// Mermaid erDiagram varlık blokları: "    USERS {" ... "        uuid id PK" ... "    }"
function parseErEntities() {
  const entities = {};
  let current = null;
  for (const line of erDiagram.split('\n')) {
    const open = line.match(/^ {4}([A-Z_]+) \{$/);
    if (open) {
      current = open[1];
      entities[current] ||= [];
      continue;
    }
    if (/^ {4}\}$/.test(line)) {
      current = null;
      continue;
    }
    const field = current && line.match(/^ {8}\S+ (\w+)/);
    if (field) entities[current].push(field[1]);
  }
  return entities;
}

const tables = parseDictionaryTables();

test('sözlükteki tablolar şemadakilerle aynı', () => {
  const inSchema = models.map((model) => `${model.name} (${model.dbName})`).sort();
  const inDoc = Object.entries(tables).map(([name, t]) => `${name} (${t.table})`).sort();
  expect(inDoc).toEqual(inSchema);
});

test('sözlükteki alanlar şemadakilerle aynı (iki yönde)', () => {
  const missingInDoc = [];
  const extraInDoc = [];
  for (const model of models) {
    const documented = tables[model.name]?.fields ?? {};
    const names = scalarFields(model).map((field) => field.name);
    for (const name of names) if (!documented[name]) missingInDoc.push(`${model.name}.${name}`);
    for (const name of Object.keys(documented)) if (!names.includes(name)) extraInDoc.push(`${model.name}.${name}`);
  }
  expect({ missingInDoc, extraInDoc }).toEqual({ missingInDoc: [], extraInDoc: [] });
});

test('alanların türü ve boş olabilirliği şemayla aynı', () => {
  const wrong = [];
  for (const model of models) {
    for (const field of scalarFields(model)) {
      const documented = tables[model.name]?.fields[field.name];
      if (!documented) continue;
      if (documented.type !== expectedType(field)) wrong.push(`${model.name}.${field.name}: tür ${documented.type} != ${expectedType(field)}`);
      // Prisma liste alanları veritabanında NULL olabilir ama Prisma her zaman dizi yazar (¹ notu).
      const nullable = field.isList ? documented.listNote : !field.isRequired;
      if (documented.nullable !== nullable) wrong.push(`${model.name}.${field.name}: boş olabilirlik`);
    }
  }
  expect(wrong).toEqual([]);
});

test('enumlar ve değerleri şemayla aynı', () => {
  const inSchema = Object.fromEntries(enums.map((e) => [e.name, e.values.map((v) => v.name)]));
  expect(parseDictionaryEnums()).toEqual(inSchema);
});

test('ER diyagramındaki varlık ve alanlar şemayla çelişmiyor', () => {
  const entities = parseErEntities();
  const problems = [];
  const byEntity = Object.fromEntries(models.map((model) => [model.dbName.toUpperCase(), model]));
  for (const entity of Object.keys(entities)) if (!byEntity[entity]) problems.push(`şemada olmayan varlık: ${entity}`);
  for (const [entity, model] of Object.entries(byEntity)) {
    const shown = entities[entity];
    if (!shown) {
      problems.push(`diyagramda olmayan tablo: ${entity}`);
      continue;
    }
    const names = scalarFields(model).map((field) => field.name);
    for (const name of shown) if (!names.includes(name)) problems.push(`${entity}.${name}: şemada yok`);
    // Diyagram okunabilirlik için createdAt ve updatedAt göstermez (er-diagram.md başındaki not).
    for (const name of names) {
      if (!['createdAt', 'updatedAt'].includes(name) && !shown.includes(name)) problems.push(`${entity}.${name}: diyagramda yok`);
    }
  }
  expect(problems).toEqual([]);
});
