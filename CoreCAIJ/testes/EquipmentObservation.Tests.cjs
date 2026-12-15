const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sent = [];
const synced = [];
const window = {
  location: { protocol: 'http:', origin: 'http://fixture.invalid' },
  CAIJ_NATIVE_RUNTIME: {
    platform: 'windows', serverUrl: 'http://fixture.invalid',
    info: { modelo: 'Notebook host', serial: 'HOST-123', cpu: 'Intel Core i7-1165G7', disco: '512GB SSD', ram: '16GB', gpu: 'Intel Iris Xe' },
  },
};
for (const name of ['storage.js', 'observation.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'mac-ui', name), 'utf8'), { window });
}
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'mac-ui', 'portable.js'), 'utf8'), {
  window, AbortController, setTimeout, clearTimeout, URLSearchParams,
  fetch: async (url, options = {}) => {
    if (url.endsWith('/criar-os-altertag')) sent.push(JSON.parse(options.body));
    if (url.endsWith('/sincronizar-rastreador')) synced.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ status: 'ok', osNumero: 123, proximoDisponivel: 124 }) };
  },
});

const base = {
  tecnico: 'Vitor', referencia: 'GRADE A',
  produto: { idProduto: 1, codigo: 'T001', descricao: 'Equipamento teste' },
  observacao: 'Conferido visualmente',
};

(async () => {
  const create = async (type, info) => {
    await window.CAIJ_PORTABLE_API('/api/create-os', { ...base, serial: info.serial, equipmentType: type, info });
    return sent.at(-1).observacao;
  };
  const phone = await create('Celular', { modelo: 'Galaxy A54', serial: 'GAL-123', imei: '123456789012345', disco: '128GB', ram: '8GB' });
  assert.match(phone, /IMEI: 123456789012345/);
  assert.match(phone, /ARMAZ: 128GB/);
  assert.doesNotMatch(phone, /CONFIG:|I7|512GB|16GB|IRIS XE|Notebook host/i);

  const monitor = await create('Monitor', { modelo: 'Dell P2422H', serial: 'MON-123', monitorTamanho: '24"' });
  assert.match(monitor, /Conferido visualmente/);
  assert.doesNotMatch(monitor, /CONFIG:|I7|512GB|16GB|IRIS XE|Notebook host/i);

  const other = await create('Outro', { modelo: 'Outro aparelho', serial: 'OUT-123' });
  assert.doesNotMatch(other, /CONFIG:|I7|512GB|16GB|IRIS XE|Notebook host/i);

  const notebook = await create('Notebook', { modelo: 'ThinkPad E14', serial: 'E14-123', cpu: 'Ryzen 7 5700U', disco: '480GB SSD', ram: '16GB', gpu: 'Radeon Graphics' });
  assert.match(notebook, /CONFIG:.*RYZEN 7 5700U.*480GB SSD.*16GB RAM.*RADEON GRAPHICS/i);
  await window.CAIJ_PORTABLE_API('/api/print', {
    grade: 'GRADE B', obs: 'Obs.: riscos na tela',
    syncObservation: 'Observações: riscos na tela',
    detalheGrade: 'riscos na tela', includeOs: true, osNumero: 123,
    equipmentType: 'Celular', info: { modelo: 'Galaxy A54', serial: 'GAL-123' },
  });
  await new Promise(setImmediate);
  assert.equal(synced.at(-1).observacao, 'Observações: riscos na tela');
  assert.doesNotMatch(synced.at(-1).observacao, /Obs\.:/);
  console.log('PASS: observacao da OS usa apenas a configuracao do tipo cadastrado.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
