const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(`${__dirname}/../mac-ui/app.js`, 'utf8');
const openTestSource = source.slice(source.indexOf('function openUsbTest('), source.indexOf('function closeScreenTest('));

async function scenario(test, pendingReads) {
  const listeners = {};
  const elements = new Map();
  let timerTick = null;
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      textContent: '', disabled: false, scrollTop: 0, innerHTML: '',
      classList: { add() {}, remove() {} },
      addEventListener(name, callback) { listeners[id + ':' + name] = callback; },
      click() { this.lastClickPromise = listeners[id + ':click']?.(); return this.lastClickPromise; },
      insertAdjacentHTML() {},
      querySelectorAll() { return []; },
      contains(child) { return !this.removed && child === elements.get(test === 'network' ? 'networkStatus' : test === 'usb' ? 'usbDetectionStatus' : 'powerStatus'); },
      scrollIntoView() {},
    });
    return elements.get(id);
  };
  const checklist = [{ id: 'network.ethernet' }, { id: 'network.wifi' }, { id: 'charger.connectors', result: 'pending' }, { id: 'usb.inventory', testId: 'usb', result: 'pending' }];
  const state = { info: { serial: 'OLD' }, testSessionSerial: 'OLD', testChecklist: checklist, activeTest: null };
  let invalidations = 0;
  const context = vm.createContext({
    state, qs: element, testLabels: { network: 'Rede', charger: 'Carregador', usb: 'Portas USB' }, isWindowsPreview: true,
    escapeHtml: value => String(value),
    stopActiveTest() {}, renderHardwareChecklist() {}, renderActiveTestNavigation() {}, renderTests() {},
    setInterval(callback) { timerTick = callback; return 1; }, clearInterval() {},
    invalidateTestConfirmation() { invalidations++; },
    api() { return new Promise((resolve, reject) => pendingReads.push({ resolve, reject })); },
  });
  vm.runInContext(openTestSource, context);
  await context.openTest(test);
  return { state, checklist, listeners, pendingReads, elements, tick() { timerTick?.(); }, get invalidations() { return invalidations; } };
}

(async () => {
  const network = await scenario('network', []);
  const request = network.elements.get('detectNetwork').lastClickPromise;
  network.state.info.serial = 'NEW';
  network.state.testSessionSerial = 'NEW';
  network.state.testChecklist = [{ id: 'network.ethernet' }];
  network.state.activeTest = 'charger';
  network.elements.get('activeTestBody').removed = true;
  network.pendingReads[0].resolve({ interfaces: [{ kind: 'ethernet', connected: true, name: 'Old NIC', ip: '192.0.2.10' }] });
  await request;
  assert.equal(network.state.testChecklist[0].evidence, undefined, 'Leitura antiga não pode contaminar outra serial');
  assert.equal(network.invalidations, 0);

  const closedPanel = await scenario('network', []);
  const closedRequest = closedPanel.elements.get('detectNetwork').lastClickPromise;
  closedPanel.state.activeTest = 'keyboard';
  closedPanel.elements.get('activeTestBody').removed = true;
  closedPanel.pendingReads[0].reject(new Error('Leitura cancelada'));
  await closedRequest;
  assert.equal(closedPanel.invalidations, 0, 'Erro de painel antigo não deve alterar a tela atual');

  const connectedEthernet = await scenario('network', []);
  connectedEthernet.pendingReads[0].resolve({ interfaces: [{ kind: 'ethernet', connected: true, name: 'NIC de teste', ip: '192.0.2.20' }] });
  await new Promise(setImmediate);
  assert.match(connectedEthernet.elements.get('activeTestBody').innerHTML, /Conecte-se ao Wi-Fi/);
  assert.equal(connectedEthernet.checklist.find((item) => item.id === 'network.ethernet').result, undefined, 'Acesso à rede ainda depende de confirmação do técnico');
  assert.equal(connectedEthernet.pendingReads.length, 2, 'A leitura de Wi-Fi deve começar sem clique');

  const power = await scenario('charger', []);
  power.pendingReads[0].resolve({ lineStatus: 'Offline' });
  await new Promise(setImmediate);
  power.tick();
  power.state.info.serial = 'NEW';
  power.state.testSessionSerial = 'NEW';
  power.state.testChecklist = [{ id: 'charger.connectors' }];
  power.elements.get('activeTestBody').removed = true;
  power.pendingReads[1].resolve({ lineStatus: 'Online' });
  await new Promise(setImmediate);
  assert.equal(power.state.testChecklist[0].evidence, undefined);
  assert.equal(power.invalidations, 0);

  const connectedPower = await scenario('charger', []);
  connectedPower.pendingReads[0].resolve({ lineStatus: 'Offline' });
  await new Promise(setImmediate);
  connectedPower.tick();
  connectedPower.pendingReads[1].resolve({ lineStatus: 'Online' });
  await new Promise(setImmediate);
  assert.equal(connectedPower.checklist.find((item) => item.id === 'charger.connectors').result, 'passed');

  const unrelatedUsb = await scenario('usb', []);
  unrelatedUsb.pendingReads[0].resolve({ devices: [] });
  await new Promise(setImmediate);
  unrelatedUsb.tick();
  unrelatedUsb.pendingReads[1].resolve({ devices: [{ instanceId: 'USB\\VID_MOUSE', portKey: 'USBROOT(0)#USB(1)', isMassStorage: false }] });
  await new Promise(setImmediate);
  assert.equal(unrelatedUsb.checklist.filter((item) => item.id.startsWith('usb.port-')).length, 0);

  const usb = await scenario('usb', []);
  usb.pendingReads[0].resolve({ devices: [] });
  await new Promise(setImmediate);
  usb.tick();
  usb.pendingReads[1].resolve({ devices: [{ instanceId: 'USB\\VID_0001', portKey: 'USBROOT(0)#USB(1)', isMassStorage: true }] });
  await new Promise(setImmediate);
  assert.equal(usb.checklist.filter((item) => item.id.startsWith('usb.port-')).length, 1);
  assert.equal(usb.checklist.find((item) => item.id === 'usb.port-1').result, 'passed');
  assert.equal(usb.checklist.find((item) => item.id === 'usb.inventory').result, 'pending');
  usb.tick();
  usb.pendingReads[2].resolve({ devices: [{ instanceId: 'USB\\VID_0001', portKey: 'USBROOT(0)#USB(2)', isMassStorage: true }] });
  await new Promise(setImmediate);
  assert.equal(usb.checklist.filter((item) => item.id.startsWith('usb.port-')).length, 2);
  usb.tick();
  usb.state.info.serial = 'NEW';
  usb.state.testSessionSerial = 'NEW';
  usb.pendingReads[3].resolve({ devices: [{ instanceId: 'USB\\VID_0001', portKey: 'USBROOT(0)#USB(3)', isMassStorage: true }] });
  await new Promise(setImmediate);
  assert.equal(usb.checklist.filter((item) => item.id.startsWith('usb.port-')).length, 2);
  console.log('PASS: USB e carregador automáticos registram conexões sem contaminar outra sessão.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
