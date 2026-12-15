const assert = require('node:assert/strict');
const aesthetic = require('../mac-ui/aesthetic-triage.js');
const checklist = require('../mac-ui/test-checklist.js');

function filled() {
  const record = aesthetic.createRecord();
  record.parts.forEach(part => { part.status = 'perfect'; });
  return record;
}
function set(record, id, status, note = '') {
  const part = record.parts.find(entry => entry.id === id);
  part.status = status;
  part.note = note;
  part.marks = [{ x: .25, y: .5 }];
  return part;
}

assert.equal(aesthetic.evaluate(filled()).grade, 'A');
for (const [id, status, grade] of [
  ['lid', 'light', 'A'],
  ['lid', 'dented', 'C'],
  ['lid', 'deep_scratches', 'C'],
  ['lid', 'adhesive_marks', 'C'],
  ['lid', 'broken', 'D'],
  ['bezel', 'visible', 'C'],
  ['bezel', 'broken', 'D'],
  ['display', 'keyboard_stain_light', 'B'],
  ['display', 'screen_stain_medium', 'C'],
  ['display', 'screen_stain_strong', 'D'],
  ['display', 'bright_spot', 'D'],
]) {
  const record = filled();
  set(record, id, status);
  assert.equal(aesthetic.evaluate(record).grade, grade, `${id}: ${status}`);
  assert.match(aesthetic.buildReport(record), new RegExp(aesthetic.conditionsByPart[id].find(([value]) => value === status)[1]));
}
const record = filled();
set(record, 'lid', 'light');
set(record, 'deck', 'light');
assert.equal(aesthetic.evaluate(record).grade, 'B');
set(record, 'hinges', 'light');
set(record, 'bottom', 'light');
assert.equal(aesthetic.evaluate(record).grade, 'C');
set(record, 'hinges', 'damage');
assert.equal(aesthetic.evaluate(record).grade, 'D');
record.parts.find(part => part.id === 'hinges').marks = [];
assert.equal(aesthetic.validate(record).ok, false);
set(record, 'hinges', 'damage');
record.gradeOverride = 'C';
assert.equal(aesthetic.validate(record).ok, false);
record.overrideReason = 'Revisado pelo responsável';
assert.equal(aesthetic.validate(record).ok, true);
assert.match(aesthetic.buildReport(record), /Grade confirmada: PENDENTE/);
record.gradeConfirmedFor = 'D';
assert.equal(aesthetic.gradeStatus(record).state, 'confirmed');
assert.equal(aesthetic.gradeStatus(record).grade, 'C');
const oldData = { technician: 'T', serial: 'S', items: [], mode: 'REGISTRADO', notes: '' };
assert.notEqual(checklist.fingerprint(oldData), checklist.fingerprint({ ...oldData, aesthetic: record }));

const bottom = filled();
set(bottom, 'bottom', 'visible');
bottom.parts.find(part => part.id === 'bottom').marks = [];
assert.match(aesthetic.validate(bottom).errors.join(' '), /Marque o local observado/);
bottom.parts.find(part => part.id === 'bottom').note = 'Risco na base inferior';
assert.equal(aesthetic.validate(bottom).ok, false);
bottom.parts.find(part => part.id === 'bottom').marks = [{ x: .25, y: .5 }];
assert.equal(aesthetic.validate(bottom).ok, true);
const unmarkedScreen = filled();
set(unmarkedScreen, 'display', 'screen_stain_medium').marks = [];
assert.equal(aesthetic.gradeStatus(unmarkedScreen).state, 'in_progress');
assert.match(aesthetic.validate(unmarkedScreen).errors.join(' '), /Marque o local observado em Tela/);

const legacy = filled();
legacy.rulesVersion = 'aesthetic-v2';
set(legacy, 'lid', 'visible', 'Riscos antigos');
set(legacy, 'display', 'light', 'Marca antiga');
set(legacy, 'deck', 'light', 'Desgaste no apoio');
legacy.gradeConfirmedFor = 'C';
const upgraded = aesthetic.upgradeRecord(legacy);
assert.equal(upgraded.rulesVersion, 'aesthetic-v4');
assert.equal(upgraded.parts.find(part => part.id === 'lid').status, '');
assert.equal(upgraded.parts.find(part => part.id === 'lid').note, 'Riscos antigos');
assert.equal(upgraded.parts.find(part => part.id === 'display').status, '');
assert.equal(upgraded.parts.find(part => part.id === 'deck').status, 'light');
assert.equal(upgraded.gradeConfirmedFor, '');
assert.equal(aesthetic.upgradeRecord(upgraded), upgraded);

const previous = filled();
previous.rulesVersion = 'aesthetic-v3';
set(previous, 'display', 'screen_stain_strong', 'Mancha anterior');
previous.parts.push({ id: 'ports', status: 'light', marks: [{ x: .2, y: .3 }], note: '' });
previous.gradeConfirmedFor = 'D';
const migrated = aesthetic.upgradeRecord(previous);
assert.equal(migrated.parts.find(part => part.id === 'display').status, 'screen_stain_strong');
assert.equal(migrated.parts.some(part => part.id === 'ports'), false);
assert.equal(migrated.gradeConfirmedFor, '');

assert.equal(aesthetic.references.parts.bottom.simulated, true, 'base ilustrada deve ser identificada como simulação');
assert.ok(Object.entries(aesthetic.references.parts).every(([id, ref]) => id === 'bottom' || !ref.simulated));
assert.equal(aesthetic.parts.length, 6);
console.log('PASS: estados por peça, grades, marcações obrigatórias e migração v2/v3→v4.');
