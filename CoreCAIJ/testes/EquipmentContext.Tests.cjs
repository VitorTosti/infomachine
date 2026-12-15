const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync(`${__dirname}/../mac-ui/app.js`, 'utf8');
const state = { equipmentType: 'Notebook', device3u: null, info: { modelo: 'Host PC', cpu: 'i7', ram: '16GB', disco: '256GB', bateria: '90%' } };
const context = vm.createContext({ state });
vm.runInContext(app.slice(app.indexOf('function productDescription('), app.indexOf('function batteryWithoutCycles(')) + app.slice(app.indexOf('function labelContextFromCreate('), app.indexOf('function applyGradeFromReference(')), context);
const monitor = context.labelContextFromCreate({ produto: { descricao: 'Monitor Dell 24"' }, serial: 'MON123', device3u: { modelo: 'old iPhone' } });
assert.equal(monitor.equipmentType, 'Monitor');
assert.equal(monitor.info.ram, '');
assert.equal(monitor.info.serial, 'MON123');
const phone = context.labelContextFromCreate({ produto: { descricao: 'iPad 9' }, serial: 'IPAD123' });
assert.equal(phone.info.disco, '');
assert.equal(phone.info.cpu, '');
assert.equal(state.info.disco, '256GB', 'Host information must remain intact');
const notebook = context.labelContextFromCreate({ produto: { descricao: 'Notebook Lenovo' }, serial: 'NB123' });
assert.equal(notebook.info.ram, '16GB');
state.equipmentType = 'Celular';
state.info = { disco: '64GB', ram: '3GB' };
const manual = context.labelContextFromCreate({ produto: { descricao: 'iPad 9' }, serial: 'IPAD123' });
assert.equal(manual.info.disco, '64GB', 'Keep phone-specific manual data');
const inputs = {
  createEquipmentType: { value: 'Celular' }, createModel: { value: 'Galaxy A54' },
  createSerial: { value: 'GAL123' }, createImei: { value: '123456789012345' },
  createStorage: { value: '128GB' }, createRam: { value: '8GB' },
  createBattery: { value: '91%' }, createCycles: { value: '42' },
  createMonitorSize: { value: '' }, createMonitorInputs: { value: '' },
};
context.qs = (id) => inputs[id];
state.hostInfo = { modelo: 'Host PC', serial: 'HOST123', cpu: 'i7', ram: '16GB', disco: '256GB', bateria: '90%' };
const phoneInfo = context.createInfoFromForm();
const phoneContext = context.labelContextFromCreate({ produto: { descricao: 'Samsung Galaxy A54' }, serial: 'GAL123', equipmentType: 'Celular', info: phoneInfo });
assert.equal(phoneContext.info.modelo, 'Galaxy A54');
assert.equal(phoneContext.info.imei, '123456789012345');
assert.equal(phoneContext.info.disco, '128GB');
assert.equal(phoneContext.info.cpu, '');
assert.equal(phoneContext.info.serial, 'GAL123');
assert.equal(state.hostInfo.modelo, 'Host PC', 'Phone registration must not replace host data');
inputs.createEquipmentType.value = 'Monitor';
inputs.createModel.value = 'Dell P2422H';
inputs.createSerial.value = 'MON456';
inputs.createMonitorSize.value = '24"';
inputs.createMonitorInputs.value = 'HDMI / DP';
const monitorContext = context.labelContextFromCreate({ produto: { descricao: 'Monitor Dell 24"' }, serial: 'MON456', equipmentType: 'Monitor', info: context.createInfoFromForm() });
assert.equal(monitorContext.info.modelo, 'Dell P2422H');
assert.equal(monitorContext.info.monitorEntradas, 'HDMI / DP');
assert.equal(monitorContext.info.cpu, '');
console.log('Equipment context isolation tests passed.');
