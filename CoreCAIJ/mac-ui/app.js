const state = {
  info: {},
  hostInfo: null,
  hostEquipmentType: "",
  deviceReading: nativeReadingStatus(),
  equipmentType: "Notebook",
  grade: "A",
  view: "home",
  watchingOs: false,
  createOs: {
    technician: "",
    product: null,
    typeManuallySelected: false,
    choosingType: true,
    autoModel: "",
  },
  device3u: null,
  awaitingDeviceImport: false,
  osDetail: null,
  tests: {
    camera: "pending",
    keyboard: "pending",
    audio: "pending",
    screen: "pending",
    trackpad: "pending",
    usb: "pending",
    charger: "pending",
    network: "pending",
    hdmi: "pending",
  },
  testChecklist: window.CAIJ_TEST_CHECKLIST.createChecklist({ usbPorts: [] }),
  testSignature: null,
  aestheticRecord: null,
  testSessionSerial: "",
  testRecords: null,
  testRecordsDurable: false,
  testConfirmationSaving: false,
  activeTest: "",
  mediaStream: null,
  audioContext: null,
  toneContext: null,
  audioFrame: 0,
  keyboardHandler: null,
  keyboardPressed: null,
  keyboardRecentEvents: [],
  checklistNotesOpen: new Set(),
  keyboardCaptureCleanup: null,
  keyboardLayoutE14: null,
  keyboardFnOverride: null,
  keyboardProfile: null,
  keyboardCustomNumpad: false,
  mouseButtonCleanup: null,
  environment: {
    internetOnline: true,
    serverOnline: false,
  },
  lastPrint: readLastPrint(),
  printHistory: readPrintHistory(),
  operationalError: "",
  osCreatedInSession: false,
  manualOsSet: false,
  serialOsLookup: { status: "idle", serial: "", orders: [], message: "" },
};

function nativeReadingStatus() {
  return window.CAIJ_NATIVE_RUNTIME?.deviceReading || 'ready';
}

const fields = ["modelo", "serial", "cpu", "gpu", "ram", "disco", "bateria"];
const labelFields = [...fields, "imei", "ciclos", "monitorTamanho", "monitorEntradas"];
const labels = {
  modelo: "Modelo",
  serial: "Serial",
  cpu: "CPU",
  gpu: "GPU",
  ram: "RAM",
  disco: "Disco",
  bateria: "Bateria",
  imei: "IMEI",
  ciclos: "Ciclos",
  monitorTamanho: "Tela",
  monitorEntradas: "Entradas de vídeo",
};

const testLabels = {
  camera: "Câmera",
  keyboard: "Teclado",
  audio: "Som",
  screen: "Tela",
  trackpad: "Trackpad",
  usb: "Portas USB",
  charger: "Carregador",
  network: "Rede / Wi-Fi",
  hdmi: "HDMI",
};
const testSequence = ["camera", "keyboard", "audio", "screen", "trackpad", "usb", "charger", "network", "hdmi"];

const nativeRuntime = window.CAIJ_NATIVE_RUNTIME || {};
const isWindowsPreview = String(nativeRuntime.platform || "").toLowerCase() === "windows";
const testsOnlyMode = new URLSearchParams(window.location.search).get("tests") === "1" ||
  (window.location.protocol === "file:" && !window.CAIJ_NATIVE_RUNTIME);
const defaultModelName = isWindowsPreview ? "Notebook Windows" : "Apple MacBook";
let statusTimer = 0;
let osInputTimer = 0;
let osVerificationRequest = 0;
let serialOsLookupRequest = 0;
let serialOsLookupActiveRequest = 0;
let serialOsLookupTimer = 0;
let lastSerialOsLookup = "";

function applyPlatformUi() {
  if (!isWindowsPreview) return;
  document.body.classList.add("windows-preview");
  document.title = "CAIJ InfoNotebook Windows";
  qs("platformName").textContent = "Windows";
  qs("brandKicker").classList.add("hidden");
  qs("serverLine").classList.add("hidden");
  qs("versionBadge").classList.add("hidden");
  qs("devicePanelTitle").textContent = "Informações do Windows";
  qs("testsTitle").textContent = "Central de testes Windows";
  testLabels.trackpad = "Mouse / touchpad";
  document.querySelectorAll(".windows-only").forEach((element) => element.classList.remove("hidden"));
}

function qs(id) {
  return document.getElementById(id);
}

async function api(path, body) {
  if (window.CAIJ_PORTABLE_API) {
    return window.CAIJ_PORTABLE_API(path, body);
  }
  const options = body ? {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  } : {};
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok || data.ok === false) {
    throw new Error(data.message || "Não foi possível concluir a operação. Confira a conexão com o servidor.");
  }
  return data;
}

function setLoadingContent(element, message, loading = false) {
  if (!element) return;
  const label = document.createElement("span");
  label.textContent = message || "";
  element.replaceChildren(label);
  element.classList.toggle("has-bars-spinner", loading);
  if (loading) {
    const spinner = document.createElement("span");
    spinner.className = "bars-spinner";
    spinner.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 12; index++) {
      const bar = document.createElement("i");
      bar.style.setProperty("--bar-index", index);
      spinner.appendChild(bar);
    }
    element.prepend(spinner);
    element.setAttribute("aria-busy", "true");
  } else {
    element.removeAttribute("aria-busy");
  }
}

function setStatus(message, type = "") {
  const el = qs("statusLine");
  window.clearTimeout(statusTimer);
  el.className = `status-line ${type}`.trim();
  setLoadingContent(el, message, type === "busy");
  const isIdle = !String(message || "").trim() || String(message).trim().toLowerCase() === "pronto.";
  el.hidden = isIdle;
  if (!isIdle && type === "ok") {
    statusTimer = window.setTimeout(() => { el.hidden = true; }, 3200);
  }
  if (type === "warn") state.operationalError = String(message || "").trim();
  if (type === "ok") state.operationalError = "";
  renderOperationalDashboard();
}

function setButtonBusy(button, busy, busyLabel = "Processando...") {
  if (!button) return;
  if (busy) {
    if (!button.classList.contains("is-busy")) {
      button._idleContent = [...button.childNodes];
      button.dataset.wasDisabled = String(button.disabled);
    }
    setLoadingContent(button, busyLabel, true);
    button.disabled = true;
    button.classList.add("is-busy");
    button.setAttribute("aria-busy", "true");
    return;
  }
  if (button._idleContent) button.replaceChildren(...button._idleContent);
  button.classList.remove("has-bars-spinner");
  button.disabled = button.dataset.wasDisabled === "true";
  button.classList.remove("is-busy");
  button.removeAttribute("aria-busy");
  delete button._idleContent;
  delete button.dataset.wasDisabled;
}

function setPrintProgress(message, phase = "busy") {
  const element = qs("printProgress");
  if (!element) return;
  element.hidden = !message;
  element.className = `print-progress ${phase}`;
  setLoadingContent(element, message, phase === "busy" && Boolean(message));
}

async function checkPrintConnections() {
  const button = qs("checkPrintConnections");
  const panel = qs("printDiagnostics");
  if (!button || !panel || button.disabled) return;
  setButtonBusy(button, true, "Verificando...");
  panel.replaceChildren();
  try {
    const data = await api("/api/print-diagnostics");
    for (const [label, key] of [["NAS", "servidor"], ["QR", "qr"], ["Impressora", "impressora"]]) {
      const item = document.createElement("span");
      const result = data[key] || {};
      const available = result.status === "disponivel";
      item.className = available ? "available" : "unavailable";
      item.textContent = `${label}: ${available ? "disponível" : "indisponível"}`;
      item.title = result.detalhe || "Sem detalhes";
      if (result.detalhe) { const detail = document.createElement("small"); detail.textContent = result.detalhe; item.appendChild(detail); }
      panel.appendChild(item);
    }
  } catch (error) {
    const item = document.createElement("span");
    item.className = "unavailable";
    item.textContent = `Diagnóstico indisponível: ${error.message || "sem conexão"}. NAS, QR e impressora não verificados.`;
    panel.appendChild(item);
  } finally {
    setButtonBusy(button, false);
  }
}

function readLastPrint() {
  try {
    return JSON.parse(localStorage.getItem("caij:last-print") || "null");
  } catch (_) {
    return null;
  }
}

function readPrintHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem("caij:print-history") || "null");
    if (Array.isArray(saved)) return saved.filter((entry) => entry && typeof entry === "object").slice(0, 100);
  } catch (_) {}
  const legacy = readLastPrint();
  return legacy ? [legacy] : [];
}

function saveLastPrint(data) {
  const entry = { ...data, printedAt: data.printedAt || new Date().toISOString() };
  state.lastPrint = entry;
  state.printHistory = [entry, ...(state.printHistory || [])].slice(0, 100);
  try {
    localStorage.setItem("caij:last-print", JSON.stringify(entry));
    localStorage.setItem("caij:print-history", JSON.stringify(state.printHistory));
  } catch (_) {}
  renderOperationalDashboard();
}

function renderPrintHistory() {
  const allHistory = Array.isArray(state.printHistory) ? state.printHistory : [];
  const query = String(qs("printHistorySearch")?.value || "").trim().toLocaleLowerCase("pt-BR");
  const history = allHistory.map((entry, index) => ({ entry, index })).filter(({ entry }) =>
    !query || [entry.serial, entry.os, entry.modelo, entry.grade].some((value) => String(value || "").toLocaleLowerCase("pt-BR").includes(query)));

  const list = qs("printHistoryList");
  const empty = qs("printHistoryEmpty");
  if (!list || !empty) return;
  qs("printHistoryPanel").classList.toggle("is-empty", allHistory.length === 0);
  qs("printHistoryCount").textContent = query ? `${history.length} de ${allHistory.length} registros` : `${allHistory.length} ${allHistory.length === 1 ? "impressão" : "impressões"}`;
  empty.textContent = allHistory.length ? "Nenhuma etiqueta corresponde à busca." : "Nenhuma etiqueta foi registrada neste navegador. São mantidos os últimos 100 registros.";
  empty.classList.toggle("hidden", history.length > 0);
  list.classList.toggle("hidden", history.length === 0);
  list.innerHTML = history.map(({ entry, index }) => `
    <li class="print-history-item">
      <span class="print-history-order">${String(index + 1).padStart(2, "0")}</span>
      <div class="print-history-main">
        <strong>${escapeHtml(entry.modelo || "Equipamento não informado")}</strong>
        <span>${escapeHtml(entry.serial || "Serial não informado")}</span>
      </div>
      <div class="print-history-tags">
        <span class="history-os">${escapeHtml(entry.os === "Sem OS" ? "Sem rastreador" : (entry.os || "Sem rastreador"))}</span>
        <span>${escapeHtml(entry.grade ? `Grade ${entry.grade}` : "Grade não informada")}</span>
        <span>${escapeHtml(entry.tipo || "Equipamento")}</span>
      </div>
      <time>${escapeHtml(formatHistoryDate(entry))}</time>
      <button type="button" class="secondary" data-review-print="${index}">Conferir</button>
    </li>
  `).join("");
}

function formatHistoryDate(entry) {
  const date = new Date(entry.printedAt || "");
  return Number.isNaN(date.getTime()) ? (entry.horario || "Data não informada") : date.toLocaleString("pt-BR");
}

function openHistoryReview(index) {
  const entry = state.printHistory[index];
  if (!entry) return;
  const info = entry.snapshot?.info;
  const rows = [["Modelo", entry.modelo], ["Serial", entry.serial], ["Rastreador", entry.os], ["Grade", entry.grade], ["Registrada em", formatHistoryDate(entry)], ...(info ? [["CPU", info.cpu], ["RAM", info.ram], ["Disco", info.disco], ["GPU", info.gpu], ["Observações", entry.snapshot.obs]] : [])];
  qs("historyReviewContent").innerHTML = `<dl class="history-review-data">${rows.map(([name, value]) => `<div><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value || "Não informado")}</dd></div>`).join("")}</dl>${info ? "" : '<p class="dialog-note">Registro antigo: a configuração completa não foi salva nesta etiqueta.</p>'}`;
  qs("historyReviewDialog").showModal();
}

function editDeviceField(key) {
  if (!["Notebook", "Desktop"].includes(state.equipmentType)) {
    showAppView("labels");
    setLabelEditorOpen(true);
    qs("labelEditForm").elements.namedItem(key)?.focus();
    return;
  }
  if (qs("editForm").classList.contains("hidden")) qs("editToggle").click();
  const input = qs("editForm").elements.namedItem(key);
  input?.focus();
  input?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function renderDeviceReview() {
  const applicable = ["Celular", "Monitor"].includes(state.equipmentType)
    ? ["modelo", "serial"]
    : fields.filter((key) => key !== "bateria" || state.equipmentType !== "Desktop");
  const missing = applicable.filter((key) => !hasUsefulValue(state.info[key]));
  const panel = qs("deviceReview");
  panel.classList.toggle("hidden", !missing.length || state.deviceReading === "pending");
  panel.innerHTML = missing.length ? `<div><strong>Dados para conferir</strong><span>${missing.map((key) => escapeHtml(labels[key])).join(", ")} ${missing.length === 1 ? "não identificado" : "não identificados"}.</span></div><button type="button" data-edit-device="${missing[0]}">Revisar dados</button>` : "";
  qs("deviceRead").querySelectorAll(".device-spec").forEach((item) => {
    const key = applicable.find((name) => item.classList.contains(`spec-${name}`));
    item.classList.toggle("needs-review", Boolean(key && missing.includes(key)));
  });
}

function renderAppInfo() {
  const info = state.appInfo || {};
  qs("appInstalledVersion").textContent = info.version ? info.version.replace(/-preview$/, "") : "Não informada pelo inicializador";
  const date = new Date(info.versionRecordedAt || "");
  qs("appVersionRecorded").textContent = Number.isNaN(date.getTime()) ? "Data não disponível nesta instalação" : date.toLocaleString("pt-BR");
}

async function checkAppUpdates() {
  const button = qs("checkAppUpdates");
  if (button.disabled) return;
  setButtonBusy(button, true, "Consultando...");
  qs("appUpdateResult").textContent = "Consultando o servidor de atualização...";
  try {
    const data = await api("/api/update-status");
    if (!data.ok || !data.latestVersion) throw new Error(data.message || "O servidor não informou uma versão disponível.");
    qs("appLatestVersion").textContent = String(data.latestVersion);
    const current = String(state.appInfo?.version || "").replace(/-preview$/, "");
    const latest = String(data.latestVersion);
    const comparable = /^\d+(?:\.\d+)+$/.test(current) && /^\d+(?:\.\d+)+$/.test(latest);
    qs("appUpdateResult").textContent = current === latest ? "Esta instalação está na versão disponível no servidor." : !comparable ? "Versão disponível consultada. Não foi possível comparar com a instalação local." : current.localeCompare(latest, undefined, { numeric: true }) < 0 ? "Há uma versão mais recente. Feche e abra o aplicativo pelo executável para executar a atualização." : "A versão local é mais recente que a disponível no servidor.";
  } catch (error) {
    qs("appLatestVersion").textContent = "Consulta não concluída";
    qs("appUpdateResult").textContent = `Não foi possível verificar: ${error.message}. Tente novamente quando o servidor estiver disponível.`;
  } finally {
    qs("appLastChecked").textContent = new Date().toLocaleString("pt-BR");
    setButtonBusy(button, false);
  }
}

function hasUsefulValue(value) {
  const text = String(value || "").trim();
  return Boolean(text && !/^(?:N\/?A|NA|NÃO IDENTIFICAD[AO]|NAO IDENTIFICAD[AO]|UNKNOWN|DESCONHECID[AO]|INDEFINID[AO])$/i.test(text));
}

function hasSerialDivergence() {
  if (!state.osDetail) return false;
  return window.CAIJ_SERIAL_OS.shouldFlagSerialDivergence(
    state.info.serial, state.osDetail.serial, state.manualOsSet,
    state.osCreatedInSession, state.serialOsLookup.status,
  );
}

function setWorkflowStep(id, statusId, text, stateClass) {
  const step = qs(id);
  if (!step) return;
  const previousState = step.dataset.workflowState || "";
  const nextState = stateClass || "";
  step.classList.remove("complete", "warning", "failed");
  if (stateClass) step.classList.add(stateClass);
  step.dataset.workflowState = nextState;
  if (previousState && previousState !== nextState && nextState === "complete") {
    step.classList.remove("just-completed");
    void step.offsetWidth;
    step.classList.add("just-completed");
  } else if (nextState !== "complete") step.classList.remove("just-completed");
  qs(statusId).textContent = text;
}

function renderOperationalDashboard() {
  if (!qs("workflowOverall")) return;
  const computer = ["Notebook", "Desktop"].includes(state.equipmentType);
  const requiredFields = computer ? fields : ["modelo", "serial"];
  const infoCount = requiredFields.filter((key) => hasUsefulValue(state.info[key])).length;
  const testValues = Object.values(state.tests);
  const testsDone = testValues.filter((value) => value !== "pending").length;
  const testsFailed = testValues.filter((value) => value === "failed").length;
  const osNumber = osNumberFromInput();
  const osLabel = osNumber ? `C${String(osNumber).padStart(6, "0")}` : "Não selecionada";
  const createCurrentOs = qs("createCurrentOs");
  if (createCurrentOs && document.activeElement !== createCurrentOs) createCurrentOs.value = osLabel;
  const osVerified = Boolean(state.osDetail && state.osDetail.online && !hasSerialDivergence());
  const osReady = isWindowsPreview ? osVerified : state.osCreatedInSession;
  const obsRequired = window.CAIJ_OBSERVATION.requiresDetail(state.grade);
  const labelReady = hasUsefulValue(state.info.modelo) && hasUsefulValue(state.info.serial) &&
    (!obsRequired || qs("obs").value.trim()) &&
    window.CAIJ_OBSERVATION.fitsLabel(observationText("labelServiceChecklist", "obs", true));
  const readComplete = infoCount === requiredFields.length;
  const testsComplete = !computer || validTestSignature();
  const aestheticComplete = !computer || aestheticState() === "confirmed";

  qs("equipmentSummaryText").textContent = `${infoCount} de ${requiredFields.length} informações identificadas`;
  qs("homeTestsPanel").classList.toggle("hidden", !computer);
  qs("homeTestProgress").textContent = `${testsDone} de ${testValues.length} checklists preenchidos`;
  document.querySelectorAll("[data-home-test]").forEach((row) => {
    const result = state.tests[row.dataset.homeTest] || "pending";
    row.dataset.result = result;
    row.querySelector("strong").textContent = window.CAIJ_TEST_CHECKLIST.resultLabels[result];
    if (row.dataset.homeTest === "trackpad") row.querySelector("span").textContent = isWindowsPreview ? "Mouse / touchpad" : "Trackpad";
  });
  setWorkflowStep("workflowRead", "workflowReadStatus", `${infoCount} de ${requiredFields.length} identificadas`, readComplete ? "complete" : "warning");
  const confirmedWithRemarks = computer && testsComplete && state.testSignature.mode === "REGISTRADO";
  const testsWorkflowText = testsComplete ? confirmedWithRemarks ? "Confirmado com ressalvas" : "Checklist confirmado" : testsFailed ? `${testsFailed} com falha` : `${testsDone} de ${testValues.length} preenchidos`;
  setWorkflowStep("workflowTests", "workflowTestsStatus", computer ? testsWorkflowText : "Não se aplica", computer && testsFailed ? "failed" : testsComplete && !confirmedWithRemarks ? "complete" : "warning");
  setWorkflowStep("workflowAesthetic", "workflowAestheticStatus", !computer ? "Não se aplica" : aestheticComplete ? `Grade ${window.CAIJ_AESTHETIC_TRIAGE.gradeStatus(state.aestheticRecord).grade} confirmada` : state.aestheticRecord ? "Em andamento" : "Pendente", aestheticComplete ? "complete" : "warning");
  setWorkflowStep("workflowOs", "workflowOsStatus", osReady ? `${osLabel} conferido` : osLabel, osReady ? "complete" : "warning");
  setWorkflowStep("workflowLabel", "workflowLabelStatus", labelReady ? "Pronta para revisar" : "Informações pendentes", labelReady ? "complete" : "warning");
  if (isWindowsPreview) {
    qs("workflowReadStatus").textContent = readComplete ? "Concluída" : "Revisar dados";
    qs("workflowTestsStatus").textContent = !computer ? "Não se aplica" : testsComplete ? testsWorkflowText : testsFailed ? `${testsFailed} com falha` : testsDone === testValues.length ? "Confirmar checklist" : "Preencher checklist";
    qs("workflowOsStatus").textContent = osReady ? "Conferido" : "Conferir";
  }

  const completed = [readComplete, testsComplete, aestheticComplete, osReady, labelReady].filter(Boolean).length;
  const pendingSteps = 5 - completed;
  qs("workflowOverall").textContent = `${completed} de 5 etapas`;
  qs("workflowOverall").title = pendingSteps ? `${pendingSteps} ${pendingSteps === 1 ? "etapa pendente" : "etapas pendentes"}` : "Fluxo pronto para finalizar";

  let next = { action: "labels", title: "Preparar etiqueta", description: "Confira a prévia antes de imprimir.", button: "Abrir etiquetas" };
  if (!readComplete) next = { action: computer ? "edit" : "create-os", title: "Completar informações", description: `${requiredFields.length - infoCount} ${requiredFields.length - infoCount === 1 ? "campo ainda precisa" : "campos ainda precisam"} de revisão.`, button: computer ? "Revisar dados" : "Abrir cadastro" };
  else if (!testsComplete) next = { action: "tests", title: testsFailed ? "Revisar testes" : testsDone === testValues.length ? "Confirmar checklist" : "Executar testes", description: testsFailed ? "Confira os itens reprovados e registre as justificativas." : testsDone === testValues.length ? "O técnico precisa confirmar o relatório." : `${testValues.length - testsDone} ${testValues.length - testsDone === 1 ? "checklist ainda está pendente" : "checklists ainda estão pendentes"}.`, button: "Abrir testes" };
  else if (!aestheticComplete) next = { action: "aesthetic", title: "Avaliar estado estético", description: "Confira as peças e confirme a grade antes de cadastrar o rastreador.", button: "Abrir avaliação" };
  else if (!osReady) next = { action: "create-os", title: "Revisar rastreador", description: osNumber ? `Confira os dados de ${osLabel} no AlterTag antes de continuar.` : "Selecione ou cadastre o rastreador deste equipamento.", button: "Abrir cadastro" };
  qs("nextActionTitle").textContent = next.title;
  qs("nextActionDescription").textContent = next.description;
  qs("nextActionButton").textContent = next.button;
  qs("nextActionButton").dataset.workflowAction = next.action;

  const alerts = [];
  const serialDivergent = hasSerialDivergence();
  if (!state.environment.internetOnline) alerts.push("Equipamento sem conexão com a internet.");
  if (!state.environment.serverOnline) alerts.push("Conexão com o servidor CAIJ não confirmada. Verifique a conexão antes de cadastrar ou imprimir.");
  if (serialDivergent) alerts.push(`Equipamento: ${state.info.serial || "não informado"} • Rastreador: ${state.osDetail.serial || "não informado"}`);
  if (computer && testsFailed) alerts.push(`${testsFailed} teste${testsFailed > 1 ? "s" : ""} marcado${testsFailed > 1 ? "s" : ""} com falha.`);
  if (state.operationalError) alerts.push(state.operationalError);
  const uniqueAlerts = [...new Set(alerts)];
  qs("operationalAlerts").classList.toggle("hidden", uniqueAlerts.length === 0);
  qs("operationalAlertTitle").textContent = serialDivergent ? "Serial divergente" : "Revisão necessária";
  qs("reviewSerialDivergence").classList.toggle("hidden", !serialDivergent);
  qs("operationalAlertsList").innerHTML = uniqueAlerts.map((alert) => `<li>${escapeHtml(alert)}</li>`).join("");

  const last = state.lastPrint;
  qs("lastPrintValue").textContent = last ? (last.os === "Sem OS" ? "Sem rastreador" : (last.os || "Sem rastreador")) : "Nenhuma etiqueta registrada";
  qs("lastPrintMeta").textContent = last ? `${last.modelo || "Equipamento"} • ${last.horario || ""}` : "A impressão mais recente aparecerá aqui.";
  qs("reprintLast").classList.toggle("hidden", !last);
  renderPrintHistory();
}

function runWorkflowAction(action) {
  if (action === "edit") {
    showAppView("home");
    qs("deviceRead").classList.add("hidden");
    qs("deviceRead").parentElement.classList.add("hidden");
    qs("editForm").classList.remove("hidden");
    qs("editForm").querySelector("input")?.focus();
    return;
  }
  if (action === "tests") return qs("openTests").click();
  if (action === "aesthetic") return qs("openAesthetic").click();
  if (action === "create-os") return qs("openCreateOs").click();
  if (action === "labels") return qs("openLabels").click();
}

function gradeValue() {
  if (state.grade === "T") return "T - TRIAGEM";
  return state.grade;
}

function checkedServices(containerId) {
  return [...qs(containerId).querySelectorAll('input[type="checkbox"]:checked')].map((input) => input.value).filter((id) => id !== "tests" || (validTestSignature() && state.testSignature.mode === "APROVADO"));
}

function currentTestsStatus() {
  const values = Object.values(state.tests);
  if (values.includes("failed")) return "FALHOU";
  return validTestSignature() && state.testSignature.mode === "APROVADO" ? "OK" : "";
}

function observationText(containerId, noteId, label = false) {
  const type = containerId === "createServiceChecklist" ? qs("createEquipmentType").value : state.equipmentType;
  const targetSerial = containerId === "createServiceChecklist" ? qs("createSerial").value.trim() : String(state.info.serial || "").trim();
  const matchingSignature = ["Notebook", "Desktop"].includes(type) && validTestSignature() && targetSerial === state.testSignature.serial;
  const base = window.CAIJ_OBSERVATION.build({
    ids: checkedServices(containerId).filter((id) => id !== "tests" || matchingSignature),
    note: qs(noteId).value,
    testsStatus: matchingSignature ? currentTestsStatus() : "",
    label,
  });
  if (label) return base;
  const reports = [];
  if (matchingSignature) reports.push(window.CAIJ_TEST_CHECKLIST.buildReport(state.testSignature, { includeAesthetic: containerId !== "createServiceChecklist" }));
  if (containerId === "createServiceChecklist" && ["Notebook", "Desktop"].includes(type) && targetSerial && targetSerial === state.testSessionSerial && aestheticState() === "confirmed") {
    reports.push(window.CAIJ_AESTHETIC_TRIAGE.buildReport(state.aestheticRecord));
  }
  return [base, ...reports].filter(Boolean).join("\n\n");
}

function renderObservationPreviews() {
  updateGradeObservationRequirements();
  const labelText = observationText("labelServiceChecklist", "obs", true);
  const labelOutput = qs("labelObservationPreview");
  labelOutput.textContent = labelText || "Nenhum serviço selecionado ou observação preenchida.";
  qs("thermalObservation").classList.toggle("hidden", !labelText);
  qs("labelPreviewObservation").textContent = labelText;
  const fits = window.CAIJ_OBSERVATION.fitsLabel(labelText);
  labelOutput.parentElement.classList.toggle("is-over-limit", !fits);
  qs("labelObservationLimit").textContent = fits
    ? `${labelText.length}/180 caracteres; até 3 linhas na etiqueta.`
    : "Texto longo demais para a etiqueta. Resuma as observações antes de imprimir.";

  const fullText = observationText("createServiceChecklist", "createObservation");
  const technician = state.createOs.technician === "Outro"
    ? qs("otherTechnician").value.trim()
    : state.createOs.technician;
  const now = new Date();
  const date = now.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
  const time = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  qs("createObservationPreview").textContent = fullText
    ? `${date} - ${time} - ${technician || "Técnico"}: ${fullText}`
    : ["Notebook", "Desktop"].includes(qs("createEquipmentType").value)
      ? "Selecione os serviços ou escreva uma observação."
      : "Escreva uma observação, se necessário.";
}

function normalizeStorage(value) {
  return window.CAIJ_STORAGE?.normalize(value) || String(value || "").trim() || "N/A";
}

function compactCpu(value) {
  const text = String(value || "").trim().toUpperCase();
  const model = window.CAIJ_SERIAL_OS.intelCpuModel(text);
  if (model) return model;
  const intel = text.match(/\bI([3579])[-\s]?(\d{4,5})[A-Z0-9]*\b/);
  if (intel) {
    const model = intel[2];
    const firstTwo = Number(model.slice(0, 2));
    const generation = model.length >= 5 || (firstTwo >= 10 && firstTwo <= 14) ? firstTwo : Number(model[0]);
    return `I${intel[1]} ${generation}TH`;
  }
  const ryzen = text.match(/\bRYZEN\s+([3579])\s+(\d{4})/);
  if (ryzen) return `RYZEN ${ryzen[1]} ${ryzen[2]}`;
  return text.replace(/\b(INTEL|AMD|CORE|PROCESSOR|CPU)\b/g, "").replace(/\s+/g, " ").trim();
}

function compactRam(value) {
  const text = String(value || "").trim();
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*GB/i);
  if (!match) return text.toUpperCase();
  const type = text.match(/\b(LPDDR[345]|DDR[345])\b/i);
  return `${match[1]}GB ${type ? type[1].toUpperCase() : "RAM"}`;
}

function compactGpu(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/\bNVIDIA\b|\bGEFORCE\b|\bLAPTOP GPU\b|\bGRAPHICS\b|\s*\((?:DEDICADA|INTEGRADA)\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function currentConfigSummary() {
  const selectedType = qs("createEquipmentType").value;
  if (selectedType === "Monitor") return "Monitor selecionado. As configurações deste computador não serão incluídas no rastreador.";
  if (selectedType === "Celular" && !state.device3u && state.equipmentType !== "Celular") return "Celular ou tablet selecionado. Importe os dados do aparelho; as configurações deste computador não serão incluídas.";
  if (state.awaitingDeviceImport) return "Aguardando a leitura do novo aparelho conectado.";
  if (state.device3u) {
    const data = state.device3u;
    return [
      data.imei ? `IMEI: ${data.imei}` : "",
      data.armazenamento ? `ARMAZ: ${data.armazenamento}` : "",
      data.ram ? `RAM: ${data.ram}` : "",
      data.bateria ? `BATERIA: ${data.bateria}` : "",
      Number(data.ciclos) > 0 ? `CICLOS: ${data.ciclos}` : "",
    ].filter(Boolean).join(" | ");
  }
  const info = qs("createEquipmentType").value === state.hostEquipmentType ? (state.hostInfo || {}) : {};
  const items = [
    compactCpu(info.cpu),
    normalizeStorage(info.disco),
    compactRam(info.ram),
    compactGpu(info.gpu),
  ].filter((item) => item && !/^(N\/?A|NA)$/.test(item));
  return items.length ? `CONFIG: ${items.join(" | ")}` : "CONFIG: dados ainda não identificados.";
}

function renderCurrentConfig() {
  if (!isWindowsPreview) return;
  qs("currentConfigValue").textContent = currentConfigSummary();
  const info = qs("createEquipmentType").value === state.hostEquipmentType ? (state.hostInfo || {}) : {};
  qs("configCpu").value = info.cpu || "";
  qs("configDisk").value = normalizeStorage(info.disco);
  qs("configRam").value = info.ram || "";
  qs("configGpu").value = info.gpu || "";
}

function normalizeSerial(value) {
  return String(value || "").replace(/\s+/g, "").toUpperCase();
}

function renderOsVerification(detail = state.osDetail) {
  if (!isWindowsPreview) return renderOperationalDashboard();
  const panel = qs("osVerification");
  panel.classList.remove("loading", "synced", "divergent");
  setLoadingContent(qs("osVerificationStatus"), "");
  if (!detail) {
    qs("verifyOs").textContent = "—";
    qs("verifyProduct").textContent = "Aguardando rastreador";
    qs("verifyTechnician").textContent = "—";
    qs("verifySerial").textContent = "—";
    qs("osVerificationStatus").textContent = "Aguardando consulta";
    renderOperationalDashboard();
    return;
  }
  const divergent = hasSerialDivergence();
  qs("verifyOs").textContent = detail.osCodigo || "—";
  qs("verifyProduct").textContent = detail.produto || "Produto não informado";
  qs("verifyTechnician").textContent = detail.tecnico || "—";
  qs("verifySerial").textContent = detail.serial || "—";
  qs("osVerificationStatus").textContent = divergent ? "Serial divergente" : detail.online ? "Rastreador conferido" : (detail.message || "Não localizado");
  if (divergent) panel.classList.add("divergent");
  else if (detail.online) panel.classList.add("synced");
  renderOperationalDashboard();
}

async function refreshOsVerification(explicitOsNumber = 0) {
  if (!isWindowsPreview) return;
  const osNumero = Number(explicitOsNumber || osNumberFromInput());
  const requestId = ++osVerificationRequest;
  if (!osNumero) {
    state.osDetail = null;
    return renderOsVerification(null);
  }
  const panel = qs("osVerification");
  panel.classList.add("loading");
  setLoadingContent(qs("osVerificationStatus"), "Consultando o AlterTag...", true);
  try {
    const data = await api("/api/os-detail", { osNumero });
    if (requestId !== osVerificationRequest || osNumero !== osNumberFromInput()) return;
    state.osDetail = data.detail || null;
    renderOsVerification();
  } catch (error) {
    if (requestId !== osVerificationRequest || osNumero !== osNumberFromInput()) return;
    state.osDetail = { osCodigo: `C${String(osNumero).padStart(6, "0")}`, message: error.message };
    renderOsVerification();
  }
}

function scheduleOsIdentification(event) {
  window.clearTimeout(osInputTimer);
  ++serialOsLookupRequest;
  state.manualOsSet = true;
  state.serialOsLookup.status = "idle";
  renderSerialOsLookup();
  const sourceInput = event?.currentTarget || qs("osInput");
  const sourceDigits = String(sourceInput.value || "").replace(/\D/g, "");
  const input = qs("osInput");
  if (sourceInput !== input) input.value = sourceDigits ? `C${sourceDigits}` : "";
  const createCurrentOs = qs("createCurrentOs");
  if (createCurrentOs && sourceInput !== createCurrentOs && document.activeElement !== createCurrentOs) {
    createCurrentOs.value = sourceDigits ? `C${sourceDigits}` : "";
  }
  const osNumero = osNumberFromInput();
  ++osVerificationRequest;
  state.osDetail = null;
  renderOperationalDashboard();
  if (!osNumero) {
    renderOsVerification(null);
    return setStatus("Digite um número de rastreador válido.", "warn");
  }
  if (isWindowsPreview) {
    qs("osVerification").classList.add("loading");
    setLoadingContent(qs("osVerificationStatus"), "Identificando rastreador...", true);
  }
  setStatus("Identificando rastreador digitado...", "busy");
  osInputTimer = window.setTimeout(async () => {
    const expectedOs = osNumberFromInput();
    if (!expectedOs || expectedOs !== osNumero) return;
    try {
      await persistEditedOs(expectedOs);
      if (osNumberFromInput() !== expectedOs) return;
      const formattedOs = `C${String(expectedOs).padStart(6, "0")}`;
      input.value = formattedOs;
      if (createCurrentOs) createCurrentOs.value = formattedOs;
      await refreshOsVerification(expectedOs);
      renderPreview();
      setStatus(`Rastreador C${String(expectedOs).padStart(6, "0")} identificado.`, "ok");
    } catch (error) {
      if (osNumberFromInput() !== expectedOs) return;
      setStatus(error.message, "warn");
    }
  }, 550);
}

function renderDevice() {
  const read = qs("deviceRead");
  const ramDetailLines = String(state.info.ramDetalhes || "").split(/\s*·\s*/).filter(Boolean);
  const model = String(state.info.modelo || "").trim();
  const notebookModel = /\b(notebook|laptop|macbook|thinkpad|latitude|elitebook|probook|ideapad|yoga|aspire|vivobook|zenbook|pavilion|surface)\b/i.test(model);
  const differentDevice = /\b(desktop|monitor|iphone|ipad|tablet|all.in.one|optiplex|prodesk|elitedesk)\b/i.test(model);
  const showNotebookPhoto = state.equipmentType === "Notebook" && !differentDevice && (notebookModel || hasUsefulValue(state.info.bateria));
  setLoadingContent(qs("deviceModelHeading"), model || (state.deviceReading === "pending" ? "Lendo equipamento..." : "Equipamento não identificado"), state.deviceReading === "pending");
  qs("deviceSerialHeading").textContent = String(state.info.serial || "").trim() || (state.deviceReading === "pending" ? "Leitura em andamento" : "Não identificada");
  qs("devicePhoto").classList.toggle("hidden", !showNotebookPhoto);
  if (showNotebookPhoto) {
    const photo = qs("devicePhotoImage");
    const vendor = /\b(macbook|apple|macintosh)\b/i.test(model) ? "Mac"
      : /\b(dell|latitude|inspiron|vostro|precision|xps)\b/i.test(model) ? "Dell"
      : /\b(hp|hewlett[\s-]*packard|elitebook|probook|zbook|pavilion)\b/i.test(model) ? "HP"
      : /\b(lenovo|thinkpad|ideapad|yoga|legion)\b/i.test(model) ? "Lenovo"
      : "Notebook";
    const images = {
      Mac: "notebook-mac.png",
      Dell: "notebook-dell.png",
      HP: "notebook-hp.png",
      Lenovo: "notebook-illustrative.png",
      Notebook: "notebook-dell.png",
    };
    const imageUrl = images[vendor];
    if (photo.getAttribute("src") !== imageUrl) photo.setAttribute("src", imageUrl);
    photo.alt = `${vendor} ilustrativo aberto`;
  }
  read.parentElement.classList.toggle("has-photo", showNotebookPhoto);
  const phoneDetails = ["imei", "disco", "ram", "bateria", "ciclos"].filter((key) => hasUsefulValue(state.info[key]));
  const monitorDetails = ["monitorTamanho", "monitorEntradas"].filter((key) => hasUsefulValue(state.info[key]));
  const deviceFields = state.equipmentType === "Celular"
    ? ["modelo", "serial", ...phoneDetails]
    : state.equipmentType === "Monitor" ? ["modelo", "serial", ...monitorDetails]
    : state.equipmentType === "Desktop" ? ["modelo", "serial", "cpu", "disco", "gpu", "ram"]
    : fields;
  if (isWindowsPreview) {
    const windowsFields = ["modelo", "cpu", "disco", "gpu", "ram", "bateria"];
    const displayedFields = state.equipmentType === "Notebook" ? windowsFields : deviceFields;
    const spanTwo = new Set(["modelo", "cpu", "gpu"]);
    read.className = "device-specs-wrap";
    read.innerHTML = `
      <div class="device-specs">
         ${displayedFields.map((key, index) => `
          <article class="device-spec spec-${key} ${spanTwo.has(key) ? "wide" : ""} ${key === "bateria" ? "full" : ""}" style="animation-delay:${index * 28}ms">
            <span>${labels[key]}</span>
             <div class="device-spec-value"><strong>${escapeHtml(hasUsefulValue(state.info[key]) ? state.info[key] : "Não identificado")}</strong>${(!hasUsefulValue(state.info[key]) || (key === "ram" && state.equipmentType === "Notebook")) ? `<button type="button" class="field-review-button" data-edit-device="${key}">${key === "ram" && hasUsefulValue(state.info[key]) ? "Conferir posições / RAM soldada" : "Preencher dado"}</button>` : ""}${key === "ram" && state.equipmentType === "Notebook" && ramDetailLines.length ? `<small class="ram-details">${ramDetailLines.map((line) => `<span>${escapeHtml(line)}</span>`).join("")}</small>` : ""}</div>
          </article>
        `).join("")}
      </div>
    `;
  } else {
    read.className = "device-table-wrap";
  read.innerHTML = `
    <table class="device-table">
      <thead>
        <tr><th>Informação</th><th>Valor detectado</th></tr>
      </thead>
      <tbody>
         ${deviceFields.map((key, index) => `
          <tr style="animation-delay:${index * 28}ms">
            <th scope="row">${labels[key]}</th>
            <td>${escapeHtml(state.info[key] || "N/A")}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
  }

  const form = qs("editForm");
  fields.forEach((key) => {
    const input = form.elements[key];
    if (input) input.value = state.info[key] || "";
  });
  if (form.elements.ramDetalhes) form.elements.ramDetalhes.value = state.info.ramDetalhes || "";
  renderDeviceReview();
  renderPreview();
}

function renderPreview() {
  qs("labelPreviewModel").textContent = state.info.modelo || defaultModelName;
  qs("labelPreviewSerial").textContent = state.info.serial || "N/A";
  qs("labelPreviewCpu").textContent = compactCpu(state.info.cpu) || "N/A";
  qs("labelPreviewRam").textContent = compactRam(state.info.ram) || "N/A";
  qs("labelPreviewDisk").textContent = normalizeStorage(state.info.disco) || "N/A";
  qs("labelPreviewGpu").textContent = compactGpu(state.info.gpu) || "N/A";
  qs("labelPreviewBattery").textContent = state.info.bateria || "N/A";
  const previewRows = [...document.querySelectorAll(".thermal-config-list dl > div")];
  const previewTitle = document.querySelector(".thermal-section-title");
  const type = ["Notebook", "Desktop", "Celular", "Monitor"].includes(state.equipmentType) ? state.equipmentType : "Notebook";
  const valuesByType = {
    Notebook: [["CPU", compactCpu(state.info.cpu) || "N/A"], ["RAM", compactRam(state.info.ram) || "N/A"], ["DISCO", normalizeStorage(state.info.disco) || "N/A"], ["GPU", compactGpu(state.info.gpu) || "N/A"], ["BAT", state.info.bateria || "N/A"]],
    Desktop: [["CPU", compactCpu(state.info.cpu) || "N/A"], ["RAM", compactRam(state.info.ram) || "N/A"], ["DISCO", normalizeStorage(state.info.disco) || "N/A"], ["GPU", compactGpu(state.info.gpu) || "N/A"]],
    Celular: [["IMEI", state.info.imei || state.device3u?.imei || "N/A"], ["ARMAZ.", normalizeStorage(state.info.disco) || "N/A"], ["RAM", compactRam(state.info.ram) || "N/A"], ["BATERIA", batteryWithoutCycles(state.info.bateria) || "N/A"], ["CICLOS", state.info.ciclos || state.device3u?.ciclos || "N/A"]],
    Monitor: [["POLEGADAS", state.info.monitorTamanho || monitorSizeFromDescription(state.info.modelo) || "N/A"], ["ENTRADAS", state.info.monitorEntradas || "N/A"]],
  };
  const values = valuesByType[type];
  if (previewTitle) previewTitle.textContent = type === "Notebook" ? "CONFIGURACAO" : type.toUpperCase();
  previewRows.forEach((row, index) => {
    row.classList.toggle("hidden", index >= values.length);
    if (values[index]) {
      row.querySelector("dt").textContent = values[index][0];
      row.querySelector("dd").textContent = values[index][1];
    }
  });
  qs("labelEquipmentType").value = type;
  qs("labelServiceChecklist").classList.toggle("hidden", !["Notebook", "Desktop"].includes(type));
  if (qs("labelPageType")) qs("labelPageType").textContent = type;
  document.querySelectorAll(".label-data-field, .label-type-action").forEach((field) => {
    const allowed = String(field.dataset.labelTypes || "").split(/\s+/);
    field.classList.toggle("hidden", !allowed.includes(type));
  });
  qs("labelPreviewGrade").textContent = `GRADE ${gradeValue()}`;
  const formattedOs = `C${String(osNumberFromInput() || 235).padStart(6, "0")}`;
  if (qs("previewMetaGrade")) qs("previewMetaGrade").textContent = `Grade ${gradeValue()}`;
  if (qs("previewMetaOs")) qs("previewMetaOs").textContent = qs("includeOs").checked ? `Rastreador ${formattedOs}` : "Rastreador não incluído";
  qs("labelPreviewOs").textContent = qs("includeOs").checked ? formattedOs : "NÃO INCLUÍDO";
  if (window.CaijQrPreview) window.CaijQrPreview.render(qs("labelPreviewQr"),
    `PREVIA INFOMACHINE\nSerial: ${state.info.serial || "N/A"}\nRastreador: ${qs("includeOs").checked ? formattedOs : "NAO INCLUIDO"}`);
  qs("labelPreviewDate").textContent = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function syncPrintOsInput() {
  const input = qs("printOsInput");
  if (document.activeElement !== input) input.value = qs("osInput").value;
}

function populateLabelEditor() {
  const form = qs("labelEditForm");
  labelFields.forEach((key) => {
    const input = form.elements.namedItem(key);
    if (input) input.value = state.info[key] || "";
  });
}

function setLabelEditorOpen(open) {
  qs("labelEditForm").classList.toggle("hidden", !open);
  qs("toggleLabelEditor").textContent = open ? "Fechar edição da etiqueta" : "Editar dados da etiqueta";
  qs("toggleLabelEditor").classList.toggle("active", open);
  if (open) {
    populateLabelEditor();
    qs("labelEditForm").elements.namedItem("modelo")?.focus();
  }
}

function updatePrintOsAvailability() {
  const includeOs = qs("includeOs").checked;
  qs("printOsInput").disabled = !includeOs;
  qs("printOsInput").closest("label").classList.toggle("disabled", !includeOs);
  renderPreview();
}

function showAppView(view) {
  const views = {
    home: "homeView",
    labels: "labelsView",
    tests: "testsView",
    aesthetic: "aestheticView",
    createOs: "createOsView",
  };
  state.view = views[view] ? view : "home";
  Object.entries(views).forEach(([name, id]) => {
    qs(id).classList.toggle("hidden", name !== state.view);
  });
  setNavigationAction(state.view);
  if (state.view === "labels") {
    syncPrintOsInput();
    populateLabelEditor();
    renderPreview();
  }
  if (state.view === "tests") { renderTests(); syncTestsViewport(); if (!state.activeTest) void openFirstOpenStep(); }
  if (state.view === "aesthetic") mountAestheticPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setNavigationAction(action = state.view) {
  const targetId = { home: "openMenu", labels: "openLabels", tests: "openTests", aesthetic: "openAesthetic", createOs: "openCreateOs" }[action];
  ["openMenu", "openTests", "openAesthetic", "openCreateOs", "openLabels"].forEach((id) => {
    const active = id === targetId;
    qs(id).classList.toggle("active", active);
    setAttribute(qs(id), "aria-current", active ? "page" : "");
  });
}

function setAttribute(element, name, value) {
  if (value) element.setAttribute(name, value);
  else element.removeAttribute(name);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function applyState(data) {
  state.deviceReading = data.deviceReading || 'ready';
  state.info = data.info || state.info || {};
  syncTestEquipment();
  if (typeof state.info.bateria === "string") state.info.bateria = state.info.bateria.replaceAll("saÃºde", "saúde");
  state.equipmentType = data.equipmentType || state.equipmentType || "Notebook";
  if (["Notebook", "Desktop"].includes(state.equipmentType)) {
    state.hostInfo = { ...state.info };
    state.hostEquipmentType = state.equipmentType;
  }
  state.manualOsSet = Boolean(data.manualOsSet);
  if (isWindowsPreview && state.info.disco) state.info.disco = normalizeStorage(state.info.disco);
  const osFormatted = data.osFormatada || `C${String(data.osNumero || 235).padStart(6, "0")}`;
  if (document.activeElement !== qs("osInput")) qs("osInput").value = osFormatted;
  syncPrintOsInput();
  if (Number(data.pendingCreatedOs || 0) === Number(data.osNumero || 0) && Number(data.osNumero || 0) > 0) {
    state.osCreatedInSession = true;
  }
  qs("serverLine").textContent = `Servidor: ${data.serverUrl || "não configurado"} | ${data.lastServerStatus || "não verificado"}`;
  setEnvironmentStatus(data);
  renderDevice();
  renderCurrentConfig();
  renderOperationalDashboard();
  updateGradeObservationRequirements();
  updateCreateOsState();
  renderSerialOsLookup();
  refreshKeyboardLayoutForDevice();
}

function currentLookupSerial() {
  return String(state.view === "createOs" ? qs("createSerial").value : state.info.serial || "").trim();
}

function renderSerialOsLookup() {
  const lookup = state.serialOsLookup;
  const visible = lookup.status !== "idle" && lookup.serial === currentLookupSerial();
  const title = lookup.status === "searching" ? "Procurando rastreador desta serial..."
    : lookup.status === "choose" ? "Rastreadores encontrados para esta serial"
    : lookup.status === "selected" ? "Rastreador identificado pela serial"
    : lookup.status === "none" ? "Nenhum rastreador anterior encontrado"
    : "Não foi possível consultar os rastreadores";
  const buttons = lookup.status === "choose" ? lookup.orders.map((order) =>
    `<button type="button" data-serial-os="${Number(order.numero)}"><strong>${escapeHtml(order.osCodigo || `C${String(order.numero).padStart(6, "0")}`)}</strong><span>${escapeHtml(order.statusOs || "Status não informado")} · ${escapeHtml(order.dataCadastro || "Data não informada")}</span></button>`
  ).join("") : "";
  const retry = lookup.status === "error" ? '<button type="button" data-serial-os-retry="1">Tentar novamente</button>' : "";
  ["serialOsLookupHome", "serialOsLookupCreate", "serialOsLookupLabels"].forEach((id) => {
    const panel = qs(id);
    panel.classList.toggle("hidden", !visible);
    if (visible) panel.innerHTML = `<div class="serial-os-lookup-head"><span>HISTÓRICO POR SERIAL · ${escapeHtml(lookup.serial)}</span><strong>${title}</strong><small>${escapeHtml(lookup.message || "")}</small></div><div class="serial-os-options">${buttons}${retry}</div>`;
    if (visible) setLoadingContent(panel.querySelector(".serial-os-lookup-head > strong"), title, lookup.status === "searching");
  });
}

async function selectSerialOs(order, requestId = serialOsLookupRequest) {
  if (!order || requestId !== serialOsLookupRequest) return;
  const number = Number(order.numero);
  if (!Number.isInteger(number) || number < 1) return;
  const serial = state.serialOsLookup.serial;
  if (serial !== currentLookupSerial()) return;
  const data = await api("/api/set-os", { osNumero: number });
  if (requestId !== serialOsLookupRequest || serial !== currentLookupSerial()) return;
  if (data.state) applyState(data.state);
  state.serialOsLookup = { status: "selected", serial, orders: [order], message: `Rastreador ${order.osCodigo || `C${String(number).padStart(6, "0")}`} vinculado. Confira os dados antes de imprimir.` };
  renderSerialOsLookup();
  if (isWindowsPreview) void refreshOsVerification(number);
  renderPreview();
}

async function lookupExistingOs(force = false) {
  const serial = currentLookupSerial();
  const normalized = normalizeSerial(serial);
  if (normalized.length < 4 || ["N/A", "XXXXXX", "UNKNOWN"].includes(normalized)) return;
  if (!force && normalized === lastSerialOsLookup &&
      window.CAIJ_SERIAL_OS.canReuseSerialLookup(serial, state.serialOsLookup) &&
      (state.serialOsLookup.status !== "searching" || serialOsLookupActiveRequest === serialOsLookupRequest)) {
    return renderSerialOsLookup();
  }
  const requestId = ++serialOsLookupRequest;
  serialOsLookupActiveRequest = requestId;
  lastSerialOsLookup = normalized;
  state.serialOsLookup = { status: "searching", serial, orders: [], message: "O rastreador atual não será trocado até a consulta terminar." };
  renderSerialOsLookup();
  try {
    const result = await api("/api/os-by-serial", { serial });
    if (requestId !== serialOsLookupRequest || serial !== currentLookupSerial()) return;
    const decision = window.CAIJ_SERIAL_OS.decideSerialOs(serial, result.ordens, state.manualOsSet, state.osCreatedInSession ? osNumberFromInput() : 0, osNumberFromInput());
    if (decision.kind === "select") {
      state.serialOsLookup = { status: "searching", serial, orders: decision.orders, message: "Rastreador único encontrado. Vinculando..." };
      renderSerialOsLookup();
      await selectSerialOs(decision.orders[0], requestId);
    } else if (decision.kind === "already") {
      state.serialOsLookup = { status: "selected", serial, orders: decision.orders, message: `O rastreador ${decision.orders[0].osCodigo} já está selecionado para esta serial.` };
      renderSerialOsLookup();
    } else if (decision.kind === "choose") {
      state.serialOsLookup = { status: "choose", serial, orders: decision.orders, message: "Selecione o rastreador correto; a escolha atual não será alterada automaticamente." };
      renderSerialOsLookup();
    } else {
      state.serialOsLookup = { status: "none", serial, orders: [], message: "Nenhum rastreador anterior encontrado. Você pode cadastrar um novo rastreador para este equipamento." };
      renderSerialOsLookup();
    }
  } catch (error) {
    if (requestId !== serialOsLookupRequest || serial !== currentLookupSerial()) return;
    lastSerialOsLookup = "";
    state.serialOsLookup = { status: "error", serial, orders: [], message: error.message };
    renderSerialOsLookup();
  } finally {
    if (serialOsLookupActiveRequest === requestId) serialOsLookupActiveRequest = 0;
  }
}

function scheduleSerialOsLookup() {
  window.clearTimeout(serialOsLookupTimer);
  if (window.CAIJ_SERIAL_OS.canReuseSerialLookup(currentLookupSerial(), state.serialOsLookup) &&
      (state.serialOsLookup.status !== "searching" || serialOsLookupActiveRequest === serialOsLookupRequest)) {
    return renderSerialOsLookup();
  }
  ++serialOsLookupRequest;
  lastSerialOsLookup = "";
  state.serialOsLookup = { status: "idle", serial: "", orders: [], message: "" };
  renderSerialOsLookup();
  serialOsLookupTimer = window.setTimeout(() => { void lookupExistingOs(); }, 450);
}

function setEnvironmentStatus(data) {
  const runtime = window.CAIJ_NATIVE_RUNTIME || {};
  const internetOnline = runtime.internetStatus !== "offline" && navigator.onLine !== false;
  const serverOnline = String(data.lastServerStatus || "").toLowerCase() === "online";
  state.environment = { internetOnline, serverOnline };
  const internet = qs("internetBadge");
  const server = qs("serverBadge");
  internet.classList.toggle("online", internetOnline);
  internet.classList.toggle("offline", !internetOnline);
  internet.lastChild.textContent = internetOnline ? " Internet conectada" : " Sem internet";
  server.classList.toggle("online", serverOnline);
  server.classList.toggle("offline", !serverOnline);
  server.lastChild.textContent = serverOnline ? " Servidor online" : " Servidor não confirmado";
  state.appInfo = { ...state.appInfo, version: data.version || runtime.version || "", versionRecordedAt: data.versionRecordedAt || runtime.versionRecordedAt || "" };
  qs("versionBadge").textContent = state.appInfo.version ? `v${state.appInfo.version}` : "Versão local";
  renderAppInfo();
  renderOperationalDashboard();
}

function osNumberFromInput() {
  const digits = String(qs("osInput").value || "").replace(/\D/g, "");
  return Number(digits || 0);
}

async function persistEditedOs(explicitOsNumber = 0) {
  const osNumero = Number(explicitOsNumber || osNumberFromInput());
  if (!osNumero) throw new Error("Informe um número de rastreador válido.");
  const data = await api("/api/set-os", { osNumero });
  if (data.state) applyState(data.state);
  return osNumero;
}

function showOsAlert(data, localCreation = false) {
  qs("alertCreatedOs").textContent = data.osCriada || "Novo rastreador";
  qs("alertNextOs").textContent = data.proximaOs || qs("osInput").value;
  qs("osAlertTitle").textContent = localCreation ? "Rastreador criado com sucesso" : "Novo rastreador detectado";
  qs("alertCopySuffix").textContent = localCreation
    ? "Esta é a ordem vinculada ao atendimento e preparada para a etiqueta."
    : "Este rastreador foi criado em outra estação.";
  qs("printCreatedOs").classList.toggle("hidden", !localCreation);
  qs("dismissOsAlert").textContent = localCreation ? "Voltar ao menu" : "Entendido";
  qs("osAlert").classList.remove("hidden");
  (localCreation ? qs("printCreatedOs") : qs("dismissOsAlert")).focus();
}

function closeOsAlert() {
  qs("osAlert").classList.add("hidden");
}

async function closeTestsPanel() {
  if (testsOnlyMode) {
    if (!validTestSignature()) { openReview(); qs("activeTestBlockers").textContent = "Confirme o checklist antes de retornar o relatório ao InfoNotebook."; return; }
    stopActiveTest();
    await copyText(testsReport());
    document.title = "CAIJ_TESTES_CONCLUIDOS";
    qs("closeTests").textContent = "Retornando...";
    qs("closeTests").disabled = true;
    return;
  }
  stopActiveTest();
  showAppView("home");
}

function syncTestsViewport() {
  const card = document.querySelector("#testsView .tests-card");
  if (!card || qs("testsView").classList.contains("hidden")) return;
  card.style.setProperty("--tests-top", `${Math.max(0, Math.round(card.getBoundingClientRect().top + window.scrollY))}px`);
  // Whatever the shell adds below the card (margins, padding) is measured, so the page itself never scrolls.
  card.style.setProperty("--tests-bottom", "28px");
  const overflow = document.documentElement.scrollHeight - window.innerHeight;
  if (overflow > 0) card.style.setProperty("--tests-bottom", `${28 + overflow}px`);
}

function testConfirmationData() {
  const items = state.testChecklist.map((item) => ({ ...item }));
  const mode = items.some((item) => ["failed", "untested"].includes(item.result)) ? "REGISTRADO" : "APROVADO";
  return { technician: qs("testTechnician").value.trim(), serial: String(state.info.serial || (testsOnlyMode ? qs("testEquipmentSerial").value : "") || "").trim(), items, mode, notes: qs("testGeneralNotes").value.trim() };
}

function aestheticState() {
  return state.aestheticRecord && window.CAIJ_AESTHETIC_TRIAGE ? window.CAIJ_AESTHETIC_TRIAGE.gradeStatus(state.aestheticRecord).state : "not_started";
}

// A avaliação estética fica em página própria, depois dos testes: o relatório dos testes não depende dela.
function testValidation(data) {
  return window.CAIJ_TEST_CHECKLIST.validateConfirmation(data);
}

// Testes confirmados (assinatura válida) para a serial que está na etiqueta.
function testsDoneForCurrentDevice() {
  const serial = String(state.info.serial || "").trim();
  return Boolean(serial) && validTestSignature() && serial === String(state.testSignature?.serial || "").trim();
}

function validTestSignature() {
  return window.CAIJ_TEST_CHECKLIST.signatureMatches(state.testSignature, testConfirmationData());
}

function readTestHistory() {
  if (state.testRecords) return state.testRecords;
  try { const history = JSON.parse(localStorage.getItem("caij:hardware-test-records") || "[]"); return Array.isArray(history) ? history.filter((record) => record && Array.isArray(record.items) && record.serial && record.confirmedAt) : []; }
  catch (_) { return []; }
}

function invalidateTestConfirmation() {
  if (state.testSignature) {
    try { localStorage.removeItem("caij:hardware-test-last-confirmed"); } catch (_) {}
  }
  if (state.testSignature) {
    state.testSignature = null;
    qs("testConfirmationStatus").textContent = "O relatório mudou. Confira os resultados e confirme novamente.";
  }
  qs("testAttestation").checked = false;
  qs("testConfirmationWord").value = "";
  try { localStorage.removeItem("caij:mac-tests-observation"); localStorage.removeItem("caij:hardware-test-current"); } catch (_) {}
}

function syncTestEquipment() {
  const serial = String(state.info.serial || "").trim();
  if (serial !== state.testSessionSerial) {
    invalidateTestConfirmation();
    state.testSessionSerial = serial;
    state.testChecklist = window.CAIJ_TEST_CHECKLIST.createChecklist({ usbPorts: [] });
    try { state.aestheticRecord = JSON.parse(localStorage.getItem(`caij:aesthetic:${serial}`) || "null"); } catch (_) { state.aestheticRecord = null; }
    state.aestheticRecord = window.CAIJ_AESTHETIC_TRIAGE?.upgradeRecord(state.aestheticRecord) || null;
    state.keyboardFnOverride = null;
    state.keyboardProfile = null;
    state.keyboardCustomNumpad = false;
    state.keyboardPressed = null;
    state.keyboardRecentEvents = [];
    Object.keys(state.tests).forEach((key) => state.tests[key] = "pending");
    stopActiveTest();
    qs("testGeneralNotes").value = "";
    // Only restore the explicitly confirmed current session for this exact equipment.
    try {
      const record = JSON.parse(localStorage.getItem("caij:hardware-test-last-confirmed") || "null");
      if (record?.serial === serial && window.CAIJ_TEST_CHECKLIST.validateConfirmation(record).ok && window.CAIJ_TEST_CHECKLIST.signatureMatches(record, record)) {
        state.testChecklist = record.items;
        if (record.aesthetic && !state.aestheticRecord?.parts?.some((part) => part.status)) state.aestheticRecord = window.CAIJ_AESTHETIC_TRIAGE.upgradeRecord(record.aesthetic);
        qs("testTechnician").value = record.technician;
        qs("testGeneralNotes").value = record.notes || "";
        state.testSignature = record;
      }
    } catch (_) {}
  }
  qs("testEquipmentSerial").value = serial;
  renderTests();
  if (state.view === "tests" && !state.activeTest) void openFirstOpenStep();
}

function deriveChecklistResults() {
  for (const test of testSequence) {
    const values = state.testChecklist.filter((item) => item.testId === test).map((item) => item.result);
    state.tests[test] = values.includes("pending") || !values.length ? "pending" : values.includes("failed") ? "failed" : values.includes("untested") ? "untested" : values.every((value) => value === "not_applicable") ? "not_applicable" : "passed";
  }
}

const evidenceRequiredItems = ["audio.speakers", "trackpad.movement", "trackpad.buttons", "charger.connectors", "network.ethernet", "network.wifi"];
const requiresItemEvidence = (id) => evidenceRequiredItems.includes(id) || /^usb\.port-[1-9]\d*$/.test(id);

function testBlockers(test) {
  return state.testChecklist.filter((item) => item.testId === test).flatMap((item) => {
    const reason = item.result === "pending" ? (requiresItemEvidence(item.id) && !item.evidence ? "evidence" : "pending")
      : ["failed", "untested"].includes(item.result) && !String(item.notes || "").trim() ? "justification" : "";
    return reason ? [{ id: item.id, label: item.label, reason }] : [];
  });
}

function testRailState(test) {
  const results = state.testChecklist.filter((item) => item.testId === test).map((item) => item.result);
  if (results.every((result) => result === "pending")) return "pending";
  if (testBlockers(test).length) return "incomplete";
  if (results.includes("failed")) return "failed";
  if (results.includes("untested")) return "untested";
  return results.every((result) => result === "not_applicable") ? "not_applicable" : "passed";
}

function blockersText(test) {
  const blockers = testBlockers(test);
  if (!blockers.length) return "Tudo preenchido neste teste.";
  const suffix = { evidence: " (detecção)", justification: " (justificativa)", pending: "" };
  const names = blockers.slice(0, 3).map((blocker) => `${blocker.label}${suffix[blocker.reason]}`).join(", ");
  const more = blockers.length > 3 ? ` e mais ${blockers.length - 3}` : "";
  return blockers.length === 1 ? `Falta 1 item: ${names}` : `Faltam ${blockers.length} itens: ${names}${more}`;
}

function approvePendingItems(test) {
  const needsEvidence = new Set(testBlockers(test).filter((blocker) => blocker.reason === "evidence").map((blocker) => blocker.id));
  let changed = 0;
  for (const item of state.testChecklist) {
    if (item.testId !== test || item.result !== "pending" || needsEvidence.has(item.id) || ["usb.inventory", "charger.firmness"].includes(item.id)) continue;
    item.result = "passed";
    changed += 1;
  }
  return changed;
}

const railStateLabels = { passed: ["✓", "Aprovado"], failed: ["✕", "Reprovado"], untested: ["!", "Com ressalva"], not_applicable: ["–", "Não se aplica"], incomplete: ["!", "Falta"], pending: ["○", "Pendente"] };

function renderTestRail() {
  const entries = testSequence.map((test) => {
    const railState = testRailState(test);
    const [icon, text] = railStateLabels[railState];
    const status = railState === "incomplete" ? `Falta ${testBlockers(test).length}` : text;
    return `<li data-state="${railState}"${test === state.activeTest ? ' aria-current="step"' : ""}><button type="button" data-rail-test="${test}" title="${escapeHtml(testLabels[test])}: ${status}"><span class="rail-icon" aria-hidden="true">${icon}</span><span class="rail-copy"><strong>${escapeHtml(testLabels[test])}</strong><span>${status}</span></span></button></li>`;
  });
  entries.push(`<li class="rail-review" data-state="review"${state.activeTest === "review" ? ' aria-current="step"' : ""}><button type="button" data-rail-test="review"><span class="rail-icon" aria-hidden="true">▸</span><span class="rail-copy"><strong>Revisão e confirmação</strong></span></button></li>`);
  qs("testRail").innerHTML = entries.join("");
}

function reviewSummaryHtml() {
  return testSequence.map((test) => {
    const railState = testRailState(test);
    const [icon, text] = railStateLabels[railState];
    const open = ["pending", "incomplete"].includes(railState);
    return `<li data-state="${railState}"><button type="button" data-review-test="${test}"><span class="rail-icon" aria-hidden="true">${icon}</span><span class="review-copy"><strong>${escapeHtml(testLabels[test])}</strong><span>${open ? escapeHtml(blockersText(test)) : text}</span></span></button></li>`;
  }).join("");
}

function renderHardwareChecklist() {
  const test = state.activeTest;
  const blocked = new Map(testBlockers(test).map((blocker) => [blocker.id, blocker.reason]));
  qs("hardwareChecklistItems").innerHTML = state.testChecklist.filter((item) => item.testId === test).map((item) => {
    const exception = ["failed", "untested"].includes(item.result);
    const removable = item.id.startsWith("usb.port-") ? `<button type="button" class="usb-port-remove" data-usb-remove="${item.id}" aria-label="Remover ${escapeHtml(item.label)}" title="Remover porta">×</button>` : "";
    const showNote = exception || Boolean(item.notes) || state.checklistNotesOpen.has(item.id);
    const addNote = showNote ? "" : `<button type="button" class="hardware-check-add-note" data-note-open="${item.id}">+ observação</button>`;
    const resultButton = (result, text) => `<button type="button" class="check-result-button check-result-${result}" data-check-result="${item.id}" data-check-value="${result}" aria-pressed="${item.result === result}">${text || escapeHtml(window.CAIJ_TEST_CHECKLIST.resultLabels[result])}</button>`;
    const choices = `<fieldset class="check-result-options"><legend>Resultado: ${escapeHtml(item.label)}</legend>${resultButton("passed", '<span aria-hidden="true">✓</span> Aprovado')}${resultButton("failed", '<span aria-hidden="true">✕</span> Reprovado')}${resultButton("not_applicable")}${resultButton("untested")}</fieldset>`;
    const requiresEvidence = requiresItemEvidence(item.id);
    const isSpeaker = item.id === "audio.speakers";
    const evidenceView = requiresEvidence ? `<p class="hardware-check-evidence">${item.evidence ? `${item.evidence.source === "manual" ? "Verificação manual" : isSpeaker ? "Reprodução registrada" : "Detecção registrada"}: ${escapeHtml(window.CAIJ_TEST_CHECKLIST.evidenceText(item))}` : isSpeaker ? "Reproduza a sequência nos dois lados antes de avaliar." : "Aguardando detecção automática."}</p>${item.evidence?.source === "auto" ? "" : `<button type="button" class="secondary hardware-check-manual" data-evidence-manual="${item.id}">${item.evidence?.source === "manual" ? "Alterar justificativa manual" : isSpeaker ? "O som não tocou? Registrar verificação manual" : "Detecção falhou? Registrar verificação manual"}</button>`}` : "";
    const note = showNote ? `<label class="hardware-check-note" for="note-${item.id}">${exception ? "Justificativa obrigatória" : "Observação (opcional)"}<input id="note-${item.id}" data-check-note="${item.id}" maxlength="500" value="${escapeHtml(item.notes)}"${exception ? " required" : ""} placeholder="${exception ? "Descreva o defeito ou o motivo de não ter testado" : "Detalhe observado"}"></label>` : "";
    return `<article class="hardware-check-item hardware-check-compact" data-result="${item.result}"${blocked.has(item.id) ? ` data-blocked="${blocked.get(item.id)}"` : ""}><div class="hardware-check-identity"><span class="hardware-check-label">${escapeHtml(item.label)}</span>${removable}${addNote}${evidenceView}</div>${choices}${note}</article>`;
  }).join("");
  qs("usbPortTools").classList.toggle("hidden", test !== "usb");
  qs("hardwareChecklistStatus").textContent = "";
}

function renderTestConfirmation() {
  const data = testConfirmationData();
  const validation = testValidation(data);
  const signed = validTestSignature();
  qs("testConfirmationInstruction").textContent = data.mode === "REGISTRADO"
    ? "Há item reprovado ou não testado. Digite REGISTRADO para confirmar o relatório com essas ressalvas."
    : "Digite APROVADO para confirmar os itens aplicáveis. Os itens marcados Não se aplica continuarão identificados no relatório.";
  qs("testConfirmationWord").placeholder = data.mode;
  qs("confirmHardwareTests").disabled = state.testConfirmationSaving || !validation.ok || !qs("testAttestation").checked || qs("testConfirmationWord").value !== data.mode || signed;
  if (signed) qs("testConfirmationStatus").textContent = `Confirmado por ${state.testSignature.technician} em ${new Date(state.testSignature.confirmedAt).toLocaleString("pt-BR")}. ${state.testRecordsDurable ? "Relatório salvo neste computador." : "Disponível nesta sessão. Copie o relatório antes de fechar."} O relatório será incluído na observação ao cadastrar o rastreador desta serial.`;
  else if (!validation.ok) qs("testConfirmationStatus").textContent = validation.errors[0];
  else qs("testConfirmationStatus").textContent = "Checklist preenchido. Revise os resultados, marque a declaração e digite a palavra indicada para confirmar.";
  qs("testConfirmationHistory").innerHTML = readTestHistory().slice(0, 20).map((record, index) => `<li><button type="button" class="secondary" data-copy-test-record="${index}">${escapeHtml(record.serial)} · ${escapeHtml(record.technician)} · ${escapeHtml(record.mode)} · ${escapeHtml(new Date(record.confirmedAt).toLocaleString("pt-BR"))} — copiar relatório</button></li>`).join("") || "<li>Nenhum relatório local confirmado.</li>";
  if (state.activeTest === "review") renderActionBar();
}

async function loadTestRecords() {
  if (testsOnlyMode && window.location.protocol === "file:") return;
  try {
    const data = await api("/api/test-records");
    if (data.ok && Array.isArray(data.records)) { state.testRecords = data.records.filter((record) => record && Array.isArray(record.items) && record.serial && record.confirmedAt).sort((a, b) => String(b.confirmedAt).localeCompare(String(a.confirmedAt))); state.testRecordsDurable = true; renderTestConfirmation(); }
  } catch (_) { /* The standalone browser can still return a confirmed report to the native app. */ }
}

async function confirmHardwareTests() {
  if (state.testConfirmationSaving) return;
  const data = testConfirmationData();
  const validation = testValidation(data);
  if (!validation.ok || !qs("testAttestation").checked || qs("testConfirmationWord").value !== data.mode) {
    qs("testConfirmationStatus").textContent = validation.errors[0] || "Marque a declaração e digite a palavra exatamente como indicada.";
    return;
  }
  const record = { ...data, confirmedAt: new Date().toISOString(), fingerprint: window.CAIJ_TEST_CHECKLIST.fingerprint(data) };
  const history = [record, ...readTestHistory()].slice(0, 100);
  state.testConfirmationSaving = true;
  qs("confirmHardwareTests").disabled = true;
  let durable = false;
  if (!(testsOnlyMode && window.location.protocol === "file:")) {
    try {
      const saved = await api("/api/test-records", record);
      if (!saved.ok || !saved.record) throw new Error(saved.message || "Não foi possível gravar o relatório local.");
      durable = true;
    } catch (error) {
      state.testConfirmationSaving = false;
      qs("testConfirmationStatus").textContent = `A confirmação não foi salva: ${error.message}. Tente novamente.`;
      renderTestConfirmation();
      qs("testConfirmationStatus").textContent = `A confirmação não foi salva: ${error.message}. Tente novamente.`;
      return;
    }
  }
  try {
    localStorage.setItem("caij:hardware-test-records", JSON.stringify(history));
    localStorage.setItem("caij:hardware-test-last-confirmed", JSON.stringify(record));
    localStorage.setItem("caij:mac-tests-observation", window.CAIJ_TEST_CHECKLIST.buildReport(record));
  } catch (_) {
    if (!durable) { state.testConfirmationSaving = false; qs("testConfirmationStatus").textContent = "Não foi possível salvar o registro nesta sessão. Libere armazenamento e tente novamente."; return; }
  }
  state.testConfirmationSaving = false;
  state.testRecords = history;
  state.testRecordsDurable = durable;
  state.testSignature = record;
  renderTests();
}

function testsOverall() {
  const values = Object.values(state.tests);
  return values.includes("failed") ? "FALHOU" : values.includes("pending") ? "PENDENTE" : !validTestSignature() ? "AGUARDANDO CONFIRMAÇÃO" : values.includes("untested") ? "COM RESSALVAS" : "OK";
}

function testsReport() {
  if (validTestSignature()) return window.CAIJ_TEST_CHECKLIST.buildReport(state.testSignature);
  return window.CAIJ_TEST_CHECKLIST.buildReport(testConfirmationData());
}

function testsLabelSummary() {
  return `TESTES: ${testsOverall()}`;
}

function syncCompletedTestsToRecord(pending) {
  const confirmed = validTestSignature();
  const approved = confirmed && state.testSignature.mode === "APROVADO";
  document.querySelectorAll('#labelServiceChecklist input[value="tests"], #createServiceChecklist input[value="tests"]').forEach((input) => {
    input.checked = approved;
    input.disabled = true;
    input.title = approved ? "Aprovação confirmada pelo técnico no checklist." : "Preencha o checklist e confirme o relatório para registrar aprovação.";
  });
  if (pending > 0 || !confirmed) {
    qs("finishTests").classList.add("hidden");
    qs("testsActionStatus").textContent = "Aguardando checklist e confirmação do técnico.";
    renderObservationPreviews();
    return;
  }
  qs("finishTests").classList.remove("hidden");
  qs("finishTests").textContent = testsOnlyMode ? "Concluir e voltar" : "Concluir e avaliar estética →";
  qs("testsActionStatus").textContent = "Relatório confirmado. Ele será enviado ao AlterTag ao cadastrar o rastreador desta serial.";
  renderObservationPreviews();
}

function renderTests() {
  deriveChecklistResults();
  if (state.testSignature && !validTestSignature()) invalidateTestConfirmation();
  const values = Object.values(state.tests);
  const passed = values.filter((value) => value === "passed").length;
  const failed = values.filter((value) => value === "failed").length;
  const pending = values.filter((value) => value === "pending").length;
  const done = values.length - pending;
  const completion = Math.round((done / values.length) * 100);
  qs("testsCompletion").textContent = `${done} de ${values.length}`;
  qs("testsProgress").style.width = `${completion}%`;
  qs("testsHeadSerial").textContent = qs("testEquipmentSerial").value ? `Serial ${qs("testEquipmentSerial").value}` : "";
  qs("testsReport").textContent = `${passed} ${passed === 1 ? "aprovado" : "aprovados"} · ${failed} ${failed === 1 ? "reprovado" : "reprovados"} · ${pending} ${pending === 1 ? "pendente" : "pendentes"}`;
  qs("testsReportDetails").innerHTML = reviewSummaryHtml();
  syncCompletedTestsToRecord(pending);
  renderTestConfirmation();
  renderTestRail();
  renderActionBar();
  renderOperationalDashboard();
}

function renderActionBar() {
  const review = state.activeTest === "review";
  for (const id of ["skipActiveTest", "failAndNextTest", "passAndNextTest"]) qs(id).classList.toggle("hidden", review);
  qs("confirmHardwareTests").classList.toggle("hidden", !review || validTestSignature());
  if (!review) qs("finishTests").classList.add("hidden");
  qs("testActionBar").classList.toggle("review", review);
  const status = qs("activeTestBlockers");
  if (review) { status.textContent = qs("testConfirmationStatus").textContent; status.dataset.state = "review"; return; }
  const index = testSequence.indexOf(state.activeTest);
  if (index < 0) return;
  const last = index === testSequence.length - 1;
  const blockers = testBlockers(state.activeTest);
  status.textContent = blockersText(state.activeTest);
  status.dataset.state = blockers.length ? "open" : "done";
  qs("passAndNextTest").textContent = ["usb", "charger"].includes(state.activeTest)
    ? (last ? "Revisar →" : "Próximo →")
    : blockers.some((blocker) => blocker.reason === "pending")
    ? (last ? "Aprovar tudo e revisar →" : "Aprovar tudo e próximo →") : last ? "Revisar →" : "Próximo →";
}

function showChecklistBlockers(focusId, message) {
  qs("hardwareChecklistItems").classList.add("show-blockers");
  renderHardwareChecklist();
  if (message) qs("activeTestBlockers").textContent = message;
  const bar = qs("testActionBar");
  bar.classList.remove("attention");
  void bar.offsetWidth;
  bar.classList.add("attention");
  const target = (focusId && (qs(`note-${focusId}`) || document.querySelector(`#hardwareChecklistItems [data-check-result="${focusId}"]`)))
    || document.querySelector("#hardwareChecklistItems [data-check-result]");
  target?.scrollIntoView({ block: "nearest" });
  target?.focus({ preventScroll: true });
}

function openReview() {
  closeScreenTest();
  stopActiveTest();
  state.activeTest = "review";
  qs("testPanel").classList.add("hidden");
  qs("testReviewPanel").classList.remove("hidden");
  qs("testWorkspace").scrollTop = 0;
  renderTests();
}

async function openFirstOpenStep() {
  const next = testSequence.find((test) => ["pending", "incomplete"].includes(testRailState(test)));
  if (next) await openTest(next);
  else openReview();
}

function stopActiveTest() {
  if (qs("keyboardLayoutDialog")?.open) qs("keyboardLayoutDialog").close();
  if (state.mediaStream) {
    state.mediaStream.getTracks().forEach((track) => track.stop());
    state.mediaStream = null;
  }
  if (state.audioFrame) cancelAnimationFrame(state.audioFrame);
  state.audioFrame = 0;
  if (state.audioContext) state.audioContext.close().catch(() => {});
  state.audioContext = null;
  if (state.toneContext) state.toneContext.close().catch(() => {});
  state.toneContext = null;
  state.networkPollCleanup?.();
  state.networkPollCleanup = null;
  state.usbPollCleanup?.();
  state.usbPollCleanup = null;
  state.powerPollCleanup?.();
  state.powerPollCleanup = null;
  if (state.keyboardHandler) {
    document.removeEventListener("keydown", state.keyboardHandler, true);
    document.removeEventListener("keyup", state.keyboardHandler, true);
  }
  state.keyboardHandler = null;
  state.keyboardCaptureCleanup?.();
  state.keyboardCaptureCleanup = null;
  state.keyboardLayoutE14 = null;
  state.mouseButtonCleanup?.();
  state.mouseButtonCleanup = null;
  state.activeTest = "";
  qs("activeTestBody").innerHTML = "";
}

function renderActiveTestNavigation() {
  const currentIndex = testSequence.indexOf(state.activeTest);
  if (currentIndex >= 0) {
    qs("activeTestStep").textContent = `${currentIndex + 1} de ${testSequence.length}`;
  }
  renderTestRail();
  renderActionBar();
  qs("testRail").querySelector('[aria-current="step"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

async function completeActiveTest(result) {
  const currentTest = state.activeTest;
  const currentIndex = testSequence.indexOf(currentTest);
  if (currentIndex < 0) return;
  if (result !== "pending") {
    if (result === "passed" && approvePendingItems(currentTest)) invalidateTestConfirmation();
    const hasFailure = state.testChecklist.some((item) => item.testId === currentTest && item.result === "failed");
    const blockers = testBlockers(currentTest);
    if (blockers.length || (result === "failed" && !hasFailure)) {
      closeScreenTest();
      renderTests();
      showChecklistBlockers(blockers[0]?.id, result === "failed" && !hasFailure ? "Marque Reprovado no item que falhou e descreva o defeito." : "");
      return;
    }
  }
  const nextTest = testSequence[currentIndex + 1];
  renderTests();
  closeScreenTest();
  if (nextTest) {
    await openTest(nextTest);
    return;
  }
  openReview();
}

function requestUserMedia(constraints) {
  if (!window.isSecureContext) {
    return Promise.reject(new Error("Abra o InfoNotebook pelo inicializador deste computador para usar a câmera e o microfone."));
  }
  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function") {
    return navigator.mediaDevices.getUserMedia(constraints);
  }
  const legacy = navigator.getUserMedia || navigator.webkitGetUserMedia;
  if (legacy) {
    return new Promise((resolve, reject) => legacy.call(navigator, constraints, resolve, reject));
  }
  return Promise.reject(new Error("Abra o InfoNotebook pelo inicializador para usar a câmera e o microfone."));
}

async function requestUserMediaWithStartupRetry(constraints) {
  const attempts = isWindowsPreview ? 3 : 1;
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await requestUserMedia(constraints);
    } catch (error) {
      lastError = error;
      if (attempt >= attempts - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function openTestsPage() {
  if (window.isSecureContext || isWindowsPreview) {
    showAppView("tests");
    return;
  }

  // Safari blocks camera and microphone on the hosted HTTP address. When the
  // Mac launcher is present, ask it to open the same tests from 127.0.0.1,
  // which is a trusted local origin and can request the media permissions.
  if (nativeRuntime.sessionId) {
    try {
      setStatus("Abrindo os testes neste computador...", "ok");
      await api("/api/native-command", { command: "open-tests" });
      return;
    } catch (err) {
      setStatus(err.message || "Não foi possível abrir os testes locais.", "error");
      return;
    }
  }

  setStatus("Abra o InfoNotebookMac.command para usar câmera e microfone no Safari.", "error");
}

function testError(message) {
  const permissionHelp = isWindowsPreview
    ? "Confira em Configurações do Windows > Privacidade e segurança > Câmera ou Microfone."
    : "Confira a permissão em Ajustes do Sistema > Privacidade e Segurança.";
  qs("activeTestBody").innerHTML = `<div class="test-permission-error"><strong>Não foi possível iniciar o teste.</strong><span>${escapeHtml(message)}</span><small>${escapeHtml(permissionHelp)}</small></div>`;
}

function confirmCameraTestPermission() {
  const dialog = qs("cameraPermissionDialog");
  const confirmButton = qs("confirmCameraPermission");
  const cancelButton = qs("cancelCameraPermission");

  return new Promise((resolve) => {
    let settled = false;
    const finish = (approved) => {
      if (settled) return;
      settled = true;
      confirmButton.removeEventListener("click", approve);
      cancelButton.removeEventListener("click", decline);
      dialog.removeEventListener("cancel", cancelDialog);
      if (dialog.open) dialog.close();
      resolve(approved);
    };
    const approve = () => finish(true);
    const decline = () => finish(false);
    const cancelDialog = (event) => {
      event.preventDefault();
      finish(false);
    };

    confirmButton.addEventListener("click", approve, { once: true });
    cancelButton.addEventListener("click", decline, { once: true });
    dialog.addEventListener("cancel", cancelDialog, { once: true });
    try { dialog.showModal(); } catch (_) { dialog.setAttribute("open", ""); }
  });
}

async function openCameraTest() {
  qs("activeTestBody").innerHTML = '<div class="camera-permission-idle"><span aria-hidden="true">●</span><div><strong>Aguardando sua autorização</strong><small>A câmera ainda não foi ativada.</small></div></div>';
  const approved = await confirmCameraTestPermission();
  if (state.activeTest !== "camera") return;
  if (!approved) {
    qs("activeTestBody").innerHTML = '<div class="camera-permission-idle"><span aria-hidden="true">○</span><div><strong>Câmera não ativada</strong><small>Ative a câmera para conferir a imagem, ou marque Não testado no checklist.</small></div><button type="button" class="secondary" id="retryCameraPermission">Ativar câmera</button></div>';
    qs("retryCameraPermission").addEventListener("click", openCameraTest);
    return;
  }
  qs("activeTestBody").innerHTML = '<div class="camera-stage"><video id="cameraPreview" autoplay muted playsinline></video><span>Imagem ao vivo</span></div>';
  try {
    const stream = await requestUserMediaWithStartupRetry({ video: true, audio: false });
    if (state.activeTest !== "camera" || !qs("cameraPreview")) { stream.getTracks().forEach((track) => track.stop()); return; }
    state.mediaStream = stream;
    qs("cameraPreview").srcObject = state.mediaStream;
  } catch (err) {
    if (state.activeTest === "camera") testError(err.message || "Não foi possível ativar a câmera. Confira a permissão e tente novamente.");
  }
}

function normalizeKeyboardEvent(event) {
  const physicalKeys = {
    Escape: "ESC",
    Quote: "'",
    Slash: "/",
    IntlRo: isWindowsPreview ? "INTLRO" : "/",
    NumpadDivide: "/",
    Semicolon: ";",
    Comma: ",",
    Period: ".",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backquote: "BACKQUOTE",
    Backslash: "BACKSLASH",
    IntlBackslash: "BACKSLASH",
    Backspace: "BACKSPACE",
    Tab: "TAB",
    Enter: "ENTER",
    CapsLock: "CAPSLOCK",
    ShiftLeft: "SHIFT",
    ShiftRight: "SHIFT",
    ControlLeft: "CONTROL",
    ControlRight: "CONTROL",
    AltLeft: "ALT",
    AltRight: "ALT",
    MetaLeft: isWindowsPreview ? "WINDOWS" : "META",
    MetaRight: isWindowsPreview ? "WINDOWS" : "META",
    ContextMenu: "MENU",
    PrintScreen: "PRINTSCREEN",
    ScrollLock: "SCROLLLOCK",
    Pause: "PAUSE",
    Insert: "INSERT",
    Delete: "DELETE",
    Home: "HOME",
    End: "END",
    PageUp: "PAGEUP",
    PageDown: "PAGEDOWN",
    Space: "SPACE",
    Numpad0: "NUM0",
    Numpad1: "NUM1",
    Numpad2: "NUM2",
    Numpad3: "NUM3",
    Numpad4: "NUM4",
    Numpad5: "NUM5",
    Numpad6: "NUM6",
    Numpad7: "NUM7",
    Numpad8: "NUM8",
    Numpad9: "NUM9",
    NumpadAdd: "NUMADD",
    NumpadSubtract: "NUMSUBTRACT",
    NumpadMultiply: "NUMMULTIPLY",
    NumpadDivide: "NUMDIVIDE",
    NumpadDecimal: "NUMDECIMAL",
    NumpadEnter: "NUMENTER",
    NumLock: "NUMLOCK",
  };
  // Muitos notebooks entregam o Fn ao navegador sem codigo fisico ("Unidentified").
  if (isWindowsPreview && (["Fn", "FnLock"].includes(event.key) || event.code === "Fn" || (event.key === "Unidentified" && !event.code))) return "FN";
  if (isWindowsPreview) {
    const sidedKeys = {
      ShiftLeft: "SHIFTLEFT", ShiftRight: "SHIFTRIGHT",
      ControlLeft: "CONTROLLEFT", ControlRight: "CONTROLRIGHT",
      AltLeft: "ALTLEFT", AltRight: "ALTRIGHT",
      MetaLeft: "WINDOWSLEFT", MetaRight: "WINDOWSRIGHT",
    };
    if (sidedKeys[event.code]) return sidedKeys[event.code];
  }
  if (/^F(?:[1-9]|1[0-2])$/.test(event.code)) return event.code;
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit[0-9]$/.test(event.code)) return event.code.slice(5);
  if (physicalKeys[event.code]) return physicalKeys[event.code];
  const aliases = { " ": "SPACE", ESCAPE: "ESC", CMD: "META", OS: "META", DEAD: "'" };
  return aliases[String(event.key || "").toUpperCase()] || String(event.key || "").toUpperCase();
}

function listenForMouseButtons(target, onButton, allowedButtons = [0, 1, 2]) {
  let lastButton = -1;
  let lastTime = 0;
  let lastPhysicalRight = 0;
  let middleHeld = false;
  const record = (event, button) => {
    if (event.target?.closest?.("button")) return;
    if (!allowedButtons.includes(button)) return;
    if (event.type === "click" && event.detail === 0) return;
    if (event.type === "contextmenu" && Date.now() - lastPhysicalRight > 500) return;
    if ((event.type === "pointerdown" || event.type === "mousedown") && button === 1) middleHeld = true;
    if ((event.type === "pointerdown" || event.type === "mousedown") && button === 2) lastPhysicalRight = Date.now();
    event.preventDefault();
    const now = Date.now();
    if (lastButton === button && now - lastTime < 250) return;
    lastButton = button;
    lastTime = now;
    onButton(button, event);
  };
  const handlers = [
    ["pointerdown", (event) => record(event, event.button)],
    ["pointermove", (event) => { if ((event.buttons & 4) && !middleHeld) { middleHeld = true; record(event, 1); } else if (!(event.buttons & 4)) middleHeld = false; }],
    ["pointerup", (event) => { if (event.button === 1 || !(event.buttons & 4)) middleHeld = false; }],
    ["mousedown", (event) => record(event, event.button)],
    ["click", (event) => record(event, 0)],
    ["auxclick", (event) => record(event, event.button)],
    ["contextmenu", (event) => record(event, 2)],
  ];
  handlers.forEach(([name, handler]) => target.addEventListener(name, handler));
  return () => handlers.forEach(([name, handler]) => target.removeEventListener(name, handler));
}

function openKeyboardTest() {
  const profile = state.keyboardProfile || (state.keyboardFnOverride != null ? (state.keyboardFnOverride ? "fn" : "compact") : /\bE14\b/i.test(state.info?.modelo || "") ? "fn" : "compact");
  const isE14Keyboard = isWindowsPreview && (profile === "fn" || (profile === "custom" && state.keyboardFnOverride === true));
  const hasNumpad = isWindowsPreview && (profile === "numpad" || (profile === "custom" && state.keyboardCustomNumpad));
  const layoutKey = `${profile}:${isE14Keyboard}:${hasNumpad}`;
  state.mouseButtonCleanup?.();
  state.mouseButtonCleanup = null;
  state.keyboardCaptureCleanup?.();
  state.keyboardCaptureCleanup = null;
  if (state.keyboardHandler) {
    document.removeEventListener("keydown", state.keyboardHandler, true);
    document.removeEventListener("keyup", state.keyboardHandler, true);
  }
  const pressed = state.keyboardPressed || new Set();
  state.keyboardPressed = pressed;
  state.keyboardLayoutE14 = layoutKey;
  const macKeyboardRows = [
    ["ESC","F1","F2","F3","F4","F5","F6","F7","F8","F9","F10","F11","F12"],
    ["BACKQUOTE","1","2","3","4","5","6","7","8","9","0","-","=","BACKSPACE"],
    ["TAB","Q","W","E","R","T","Y","U","I","O","P","[","]","BACKSLASH"],
    ["CAPSLOCK","A","S","D","F","G","H","J","K","L",";","'","ENTER"],
    ["SHIFT","Z","X","C","V","B","N","M",",",".","/","CONTROL","ALT","META","SPACE","ARROWLEFT","ARROWUP","ARROWDOWN","ARROWRIGHT"],
  ];
  const keyNames = {
    SPACE: "ESPAÇO", WINDOWSLEFT: "WIN", WINDOWSRIGHT: "WIN", PRINTSCREEN: "Prt<br>Sc", SCROLLLOCK: "Scr<br>Lk", PAUSE: "Pause<br>break", HOME: "Home", END: "End",
    PAGEUP: "Page<br>up", PAGEDOWN: "Page<br>down", INSERT: "ins", DELETE: "del", META: "COMMAND", BACKQUOTE: isWindowsPreview ? "~<br>`" : "`", BACKSLASH: isWindowsPreview ? "|<br>\\" : "\\",
    BACKSPACE: isWindowsPreview ? "←" : "BACKSPACE", CAPSLOCK: isWindowsPreview ? "Caps Lock" : "CAPSLOCK", MENU: '<svg viewBox="0 0 40 40" width="36" height="36" aria-label="Menu"><path d="M3 3h34v34H3zM8 11h24M8 18h24M8 25h24" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    SHIFTLEFT: "SHIFT", SHIFTRIGHT: "SHIFT", CONTROLLEFT: "CTRL", CONTROLRIGHT: "CTRL", ALTLEFT: "ALT", ALTRIGHT: isE14Keyboard ? "ALT GR" : "ALT", INTLRO: "? / °", FN: "Fn",
    NUMLOCK: "Num Lock", NUMDIVIDE: "/", NUMMULTIPLY: "*", NUMSUBTRACT: "−", NUMADD: "+", NUMDECIMAL: ".", NUMENTER: "Enter",
    ARROWLEFT: "←", ARROWUP: "↑", ARROWDOWN: "↓", ARROWRIGHT: "→",
  };
  const renderKey = (key, className = "") => {
    const canConfirmWithClick = (!isWindowsPreview && key === "F11") || (isWindowsPreview && ["PRINTSCREEN", "FN"].includes(key));
    const manualAttributes = canConfirmWithClick
      ? ` role="button" tabindex="0" title="${key === "PRINTSCREEN" ? "Clique somente se a tecla Prt Sc abriu a ferramenta de captura do Windows" : key === "FN" ? "Depois de testar Fn com uma tecla de função, clique aqui para confirmar manualmente" : "Clique para confirmar o F11 sem acionar o controle de tela do macOS"}" data-manual-confirm="true"`
      : "";
    return `<kbd class="${className}${canConfirmWithClick ? " manual-confirm" : ""}" data-key="${key}"${manualAttributes}>${keyNames[key] || key.replace(/^NUM/, "")}</kbd>`;
  };
  let keyboardMarkup = "";
  let totalKeys = 0;
  if (isWindowsPreview) {
    const functionKeys = ["ESC","F1","F2","F3","F4","F5","F6","F7","F8","F9","F10","F11","F12","PRINTSCREEN", ...(hasNumpad ? ["SCROLLLOCK","PAUSE"] : [])];
    const mainRows = [
      ["BACKQUOTE","1","2","3","4","5","6","7","8","9","0","-","=","BACKSPACE"],
      ["TAB","Q","W","E","R","T","Y","U","I","O","P","[","]","BACKSLASH"],
      ["CAPSLOCK","A","S","D","F","G","H","J","K","L",";","'","ENTER"],
      ["SHIFTLEFT","Z","X","C","V","B","N","M",",",".","/","SHIFTRIGHT"],
      isE14Keyboard
        ? ["FN","CONTROLLEFT","WINDOWSLEFT","ALTLEFT","SPACE","ALTRIGHT","PRINTSCREEN","INTLRO","CONTROLRIGHT"]
        : hasNumpad
          ? ["CONTROLLEFT","WINDOWSLEFT","ALTLEFT","SPACE","ALTRIGHT","MENU","CONTROLRIGHT"]
          : ["CONTROLLEFT","WINDOWSLEFT","ALTLEFT","SPACE","ALTRIGHT","PRINTSCREEN","INTLRO"],
    ];
    const navigationKeys = ["INSERT","PAGEUP","DELETE","PAGEDOWN","ARROWUP","ARROWLEFT","ARROWDOWN","ARROWRIGHT", ...(hasNumpad ? ["HOME","END"] : [])];
    const numpadKeys = hasNumpad ? ["NUMLOCK","NUMDIVIDE","NUMMULTIPLY","NUMSUBTRACT","NUM7","NUM8","NUM9","NUMADD","NUM4","NUM5","NUM6","NUM1","NUM2","NUM3","NUMENTER","NUM0","NUMDECIMAL"] : [];
    totalKeys = new Set([...functionKeys, ...mainRows.flat(), ...navigationKeys, ...numpadKeys]).size;
    keyboardMarkup = `
      <div class="keyboard-map windows-keyboard${hasNumpad ? "" : " without-numpad"}" aria-label="Mapa das teclas presentes no equipamento">
        <div class="windows-function-row">
          <div class="windows-function-main">${functionKeys.slice(0, 13).map((key) => renderKey(key, ["F1","F5","F9"].includes(key) ? `function-${key.toLowerCase()}` : "")).join("")}</div>
          <div class="windows-function-end">${(hasNumpad ? (isE14Keyboard ? [null,"SCROLLLOCK","PAUSE","HOME","END"] : ["PRINTSCREEN","SCROLLLOCK","PAUSE","HOME","END"]) : [null]).map((key) => key ? renderKey(key) : '<span class="keyboard-empty" aria-hidden="true"></span>').join("")}</div>
        </div>
        <div class="windows-keyboard-grid">
          <div class="windows-main-keys">${mainRows.map((row) => `<div class="keyboard-row">${row.map((key) => renderKey(key)).join("")}</div>`).join("")}</div>
          <div class="windows-navigation-keys">
            ${["PAGEUP","PAGEDOWN","INSERT","DELETE","ARROWUP"].map((key) => renderKey(key)).join("")}
          </div>
          <div class="windows-numpad${hasNumpad ? "" : " hidden"}">
            ${numpadKeys.map((key) => renderKey(key, key === "NUMADD" ? "numpad-add" : key === "NUMENTER" ? "numpad-enter" : key === "NUM0" ? "numpad-zero" : "")).join("")}
          </div>
        </div>
        <div class="windows-keyboard-footer">
          <div class="windows-arrow-keys">${["ARROWLEFT","ARROWDOWN","ARROWRIGHT"].map((key) => renderKey(key)).join("")}</div>
        </div>
      </div>`;
  } else {
    totalKeys = new Set(macKeyboardRows.flat()).size;
    keyboardMarkup = `<div class="keyboard-map mac-keyboard">${macKeyboardRows.map((row) => `<div class="keyboard-row">${row.map((key) => renderKey(key)).join("")}</div>`).join("")}</div>`;
  }
  const keyboardHelp = isWindowsPreview
    ? "Escolha o layout da máquina e teste as teclas presentes. Fn deve ser confirmada após uso com uma tecla de função; Prt Sc pode exigir confirmação manual. Observe a sequência para identificar repetições."
    : "Pressione cada tecla. Se F11 controlar a tela do Mac, clique em F11 no mapa para confirmar.";
  const layoutControls = isWindowsPreview ? `<label class="keyboard-layout-choice">Layout do teclado<select id="keyboardProfile"><option value="compact" ${profile === "compact" ? "selected" : ""}>Compacto</option><option value="fn" ${profile === "fn" ? "selected" : ""}>Compacto com Fn (E14)</option><option value="numpad" ${profile === "numpad" ? "selected" : ""}>Completo (com numérico)</option><option value="custom" ${profile === "custom" ? "selected" : ""}>Personalizado</option></select></label>${profile === "custom" ? `<label class="keyboard-layout-choice"><input type="checkbox" id="keyboardHasFn" ${isE14Keyboard ? "checked" : ""}> Fn à esquerda</label><label class="keyboard-layout-choice"><input type="checkbox" id="keyboardHasNumpad" ${hasNumpad ? "checked" : ""}> Teclado numérico</label>` : ""}` : "";
  qs("activeTestBody").innerHTML = `<div class="keyboard-progress"><div><span>Teclas reconhecidas</span><small>${keyboardHelp}</small>${isWindowsPreview ? '<small id="keyboardLastEvent" aria-live="polite">Última tecla: aguardando</small>' : ""}</div><strong id="keyboardCount">0 / ${totalKeys}</strong></div><div class="keyboard-recent"><span>Últimas teclas recebidas</span><div id="keyboardRecentKeys" class="keyboard-recent-line" aria-label="Sequência das últimas teclas recebidas"></div></div><div class="keyboard-capture-controls"><button type="button" class="secondary" id="focusKeyboardCapture">Focar área do teclado</button><p id="keyboardCaptureStatus" role="status"></p>${layoutControls}</div>${keyboardMarkup}`;
  if (isWindowsPreview) {
    const layoutDescription = (selected, fn, numpad) => ({ compact: "Compacto", fn: "Compacto com Fn", numpad: "Completo (com numérico)", custom: `Personalizado (Fn: ${fn ? "sim" : "não"}; numérico: ${numpad ? "sim" : "não"})` })[selected];
    const updateLayout = (nextProfile, fn, numpad) => {
      state.keyboardPressed = null;
      state.keyboardRecentEvents = [];
      state.keyboardProfile = nextProfile;
      state.keyboardFnOverride = fn;
      state.keyboardCustomNumpad = numpad;
      const item = state.testChecklist?.find((entry) => entry.id === "keyboard.keys");
      if (item) { item.result = "pending"; item.layout = layoutDescription(nextProfile, fn, numpad); delete item.keyboardKeys; }
      invalidateTestConfirmation();
      openKeyboardTest();
      renderHardwareChecklist();
      renderTests();
    };
    qs("keyboardProfile").addEventListener("change", (event) => updateLayout(event.target.value, false, state.keyboardCustomNumpad));
    if (profile === "custom") {
      qs("keyboardHasFn").addEventListener("change", (event) => updateLayout("custom", event.target.checked, state.keyboardCustomNumpad));
      qs("keyboardHasNumpad").addEventListener("change", (event) => updateLayout("custom", state.keyboardFnOverride, event.target.checked));
    }
    const item = state.testChecklist?.find((entry) => entry.id === "keyboard.keys");
    if (item && !item.layout) item.layout = layoutDescription(profile, isE14Keyboard, hasNumpad);
  }
  const recentEvents = state.keyboardRecentEvents || [];
  state.keyboardRecentEvents = recentEvents;
  const renderRecentKeys = () => {
    const line = qs("keyboardRecentKeys");
    if (!line) return;
    line.innerHTML = recentEvents.length ? recentEvents.map((entry) => `<span class="keyboard-recent-key${entry.rapid ? " rapid" : ""}${entry.held ? " held" : ""}" title="${entry.held ? "Repetição ao segurar a tecla" : entry.rapid ? "Dois acionamentos rápidos" : "Tecla recebida"}">${escapeHtml(entry.label)}${entry.held ? " ↻" : ""}</span>`).join("") : '<small>Pressione uma tecla para iniciar a sequência.</small>';
    line.scrollLeft = line.scrollWidth;
  };
  renderRecentKeys();
  const visibleKeys = new Set([...qs("activeTestBody").querySelectorAll("kbd[data-key]")].map((item) => item.dataset.key));
  for (const key of pressed) if (!visibleKeys.has(key)) pressed.delete(key);
  qs("activeTestBody").querySelectorAll("kbd[data-key]").forEach((item) => {
    if (pressed.has(item.dataset.key)) item.classList.add("pressed");
  });
  qs("keyboardCount").textContent = `${pressed.size} / ${totalKeys}`;
  const confirmKey = (key, manual = false) => {
    const elements = [...qs("activeTestBody").querySelectorAll("kbd[data-key]")]
      .filter((item) => item.dataset.key === key);
    if (!elements.length) return;
    elements.forEach((element) => {
      element.classList.remove("active-key");
      element.classList.add("pressed");
    });
    pressed.add(key);
    const checklistItem = state.testChecklist?.find((entry) => entry.id === "keyboard.keys");
    if (checklistItem) {
      const manualKeys = new Set(checklistItem.keyboardKeys?.manual || []);
      if (manual) manualKeys.add(key);
      checklistItem.keyboardKeys = { recognized: pressed.size, present: totalKeys, manual: [...manualKeys] };
      invalidateTestConfirmation();
    }
    qs("keyboardCount").textContent = `${pressed.size} / ${totalKeys}`;
  };
  state.keyboardHandler = (event) => {
    if (event.target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    const control = event.target?.closest?.('button, a, [role="button"]');
    const manualConfirm = event.target?.dataset?.manualConfirm === "true";
    if (control && (event.key === "Tab" || (!manualConfirm && ["Enter", " "].includes(event.key)))) return;
    if (manualConfirm && ["Enter", " "].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.type === "keydown" && !event.repeat) confirmKey(event.target.dataset.key, true);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const key = normalizeKeyboardEvent(event);
    if (event.type === "keydown") {
      const now = Date.now();
      const previous = recentEvents[recentEvents.length - 1];
      recentEvents.push({ label: key === "FN" ? "Fn" : visibleKeys.has(key) ? key : String(event.key || event.code || "?"), code: event.code, at: now, rapid: !event.repeat && previous?.code === event.code && now - previous.at <= 150, held: Boolean(event.repeat) });
      if (recentEvents.length > 24) recentEvents.shift();
      renderRecentKeys();
    }
    if (isWindowsPreview && event.type === "keydown") {
      const lastEvent = qs("keyboardLastEvent");
      if (lastEvent) lastEvent.textContent = `Última tecla: código físico ${event.code || "indisponível"} · caractere ${event.key || "indisponível"} · mapa ${visibleKeys.has(key) ? key : "não identificado"}`;
    }
    const elements = [...qs("activeTestBody").querySelectorAll("kbd[data-key]")]
      .filter((item) => item.dataset.key === key);
    if (elements.length) {
      if (event.type === "keydown") {
        elements.forEach((element) => element.classList.add("active-key"));
        pressed.add(key);
        qs("keyboardCount").textContent = `${pressed.size} / ${totalKeys}`;
      } else {
        confirmKey(key);
        if (key === "ESC") qs("focusKeyboardCapture")?.focus({ preventScroll: true });
      }
    }
  };
  qs("activeTestBody").querySelectorAll('kbd[data-manual-confirm="true"]').forEach((item) => {
    item.addEventListener("click", () => confirmKey(item.dataset.key, true));
  });
  const keyboardMap = qs("activeTestBody").querySelector(".keyboard-map");
  keyboardMap.tabIndex = 0;
  keyboardMap.setAttribute("aria-label", isWindowsPreview ? "Área de teste do teclado Windows" : "Área de teste do teclado Mac");
  keyboardMap.setAttribute("aria-describedby", "keyboardCaptureStatus");
  const captureStatus = () => {
    const message = !document.hasFocus() ? "Janela sem foco. Volte ao aplicativo para continuar; o progresso foi mantido."
      : document.activeElement?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]') ? "Captura pausada durante a edição. Clique em Focar área do teclado para continuar o teste."
      : "Captura ativa. Clique no mapa para testar Tab, Enter e espaço. Pressione Esc para voltar aos controles. Fn e atalhos do sistema podem exigir conferência manual.";
    qs("keyboardCaptureStatus").textContent = message;
  };
  const focusMap = () => { keyboardMap.focus({ preventScroll: true }); captureStatus(); };
  const clearActiveKeys = () => {
    keyboardMap.querySelectorAll(".active-key").forEach((key) => { key.classList.remove("active-key"); key.classList.toggle("pressed", pressed.has(key.dataset.key)); });
    captureStatus();
  };
  const onFocusIn = () => {
    if (document.activeElement?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) clearActiveKeys();
    else captureStatus();
  };
  const onVisibilityChange = () => { if (document.hidden) clearActiveKeys(); else captureStatus(); };
  const onMapClick = (event) => { if (!event.target.closest('[data-manual-confirm="true"]')) focusMap(); };
  qs("focusKeyboardCapture").addEventListener("click", focusMap);
  keyboardMap.addEventListener("click", onMapClick);
  window.addEventListener("blur", clearActiveKeys);
  window.addEventListener("focus", captureStatus);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("visibilitychange", onVisibilityChange);
  state.keyboardCaptureCleanup = () => {
    window.removeEventListener("blur", clearActiveKeys);
    window.removeEventListener("focus", captureStatus);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
  document.addEventListener("keydown", state.keyboardHandler, true);
  document.addEventListener("keyup", state.keyboardHandler, true);
  focusMap();
}

function openKeyboardLayoutChooser() {
  if (!isWindowsPreview) { openKeyboardTest(); return; }
  const profile = state.keyboardProfile || (/\bE14\b/i.test(state.info?.modelo || "") ? "fn" : "compact");
  const dialog = qs("keyboardLayoutDialog");
  const form = qs("keyboardLayoutForm");
  const custom = qs("keyboardLayoutCustom");
  qs("activeTestBody").innerHTML = '<div class="keyboard-layout-intro"><h4>Escolha o teclado antes de começar</h4><p>O mapa mostrará apenas as teclas do formato selecionado.</p><button type="button" class="primary" id="chooseKeyboardLayout">Escolher tipo de teclado</button></div>';
  const show = () => {
    form.elements.keyboardLayout.value = profile;
    qs("keyboardLayoutFn").checked = state.keyboardFnOverride === true;
    qs("keyboardLayoutNumpad").checked = Boolean(state.keyboardCustomNumpad);
    custom.hidden = form.elements.keyboardLayout.value !== "custom";
    if (!dialog.open) dialog.showModal();
  };
  qs("chooseKeyboardLayout").addEventListener("click", show);
  form.onchange = () => { custom.hidden = form.elements.keyboardLayout.value !== "custom"; };
  qs("cancelKeyboardLayout").onclick = () => dialog.close();
  form.onsubmit = (event) => {
    event.preventDefault();
    if (state.activeTest !== "keyboard") { dialog.close(); return; }
    const selected = form.elements.keyboardLayout.value;
    const fn = selected === "custom" && qs("keyboardLayoutFn").checked;
    const numpad = selected === "custom" && qs("keyboardLayoutNumpad").checked;
    if (selected !== state.keyboardProfile || fn !== state.keyboardFnOverride || numpad !== state.keyboardCustomNumpad) {
      state.keyboardPressed = null;
      state.keyboardRecentEvents = [];
      const item = state.testChecklist?.find((entry) => entry.id === "keyboard.keys");
      if (item) { item.result = "pending"; delete item.keyboardKeys; delete item.layout; }
      invalidateTestConfirmation();
    }
    state.keyboardProfile = selected;
    state.keyboardFnOverride = fn;
    state.keyboardCustomNumpad = numpad;
    dialog.close();
    openKeyboardTest();
    renderHardwareChecklist();
    renderTests();
  };
  show();
}

function refreshKeyboardLayoutForDevice() {
  if (!isWindowsPreview || state.activeTest !== "keyboard" || !state.keyboardHandler) return;
  const profile = state.keyboardProfile || (state.keyboardFnOverride != null ? (state.keyboardFnOverride ? "fn" : "compact") : /\bE14\b/i.test(state.info?.modelo || "") ? "fn" : "compact");
  const layoutKey = `${profile}:${profile === "fn" || (profile === "custom" && state.keyboardFnOverride === true)}:${profile === "numpad" || (profile === "custom" && state.keyboardCustomNumpad)}`;
  if (layoutKey !== state.keyboardLayoutE14) openKeyboardTest();
}

const audioSequenceEvidence = "Sequência de tom, graves e aviso curto reproduzida nos lados esquerdo e direito";

async function playTestTone(volume = 50, pan = 0) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) throw new Error("Áudio não suportado neste navegador.");
  const context = new AudioContextClass();
  state.toneContext = context;
  const panner = context.createStereoPanner();
  panner.pan.value = pan;
  panner.connect(context.destination);
  const peak = Math.max(0, Math.min(100, volume)) / 100 * 0.18;
  const playPart = (start, end, fromHz, toHz, level, attack = 0.02) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const begins = context.currentTime + start;
    const finishes = context.currentTime + end;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(fromHz, begins);
    oscillator.frequency.linearRampToValueAtTime(toHz, finishes);
    gain.gain.setValueAtTime(0, begins);
    gain.gain.linearRampToValueAtTime(peak * level, begins + attack);
    gain.gain.setValueAtTime(peak * level, finishes - 0.06);
    gain.gain.linearRampToValueAtTime(0, finishes);
    oscillator.connect(gain).connect(panner);
    oscillator.start(begins);
    oscillator.stop(finishes + 0.01);
    return oscillator;
  };
  try {
    await context.resume();
    playPart(0.05, 0.85, 440, 660, 1);
    playPart(1.05, 1.78, 110, 180, 0.8);
    playPart(1.85, 2.48, 180, 250, 0.8);
    // Os avisos curtos combinam ataque agudo e grave; a soma fica abaixo do pico.
    playPart(2.68, 2.91, 140, 165, 0.25, 0.008);
    playPart(2.68, 2.91, 740, 740, 0.65, 0.008);
    playPart(2.94, 3.19, 150, 185, 0.25, 0.008);
    const last = playPart(2.94, 3.19, 988, 988, 0.65, 0.008);
    const completed = await new Promise((resolve) => {
      last.addEventListener("ended", () => resolve(true), { once: true });
      setTimeout(() => resolve(false), 3600);
    });
    if (!completed) throw new Error("A reprodução foi interrompida. Refaça o teste de som.");
  } finally {
    if (state.toneContext === context) state.toneContext = null;
    await context.close().catch(() => {});
  }
}

async function startMicrophoneMeter() {
  try {
    if (state.mediaStream) state.mediaStream.getTracks().forEach((track) => track.stop());
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    state.mediaStream = await requestUserMediaWithStartupRetry({ audio: true, video: false });
    state.audioContext = new AudioContextClass();
    const source = state.audioContext.createMediaStreamSource(state.mediaStream);
    const analyser = state.audioContext.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const meter = qs("micMeterFill");
    const tick = () => {
      analyser.getByteFrequencyData(data);
      const level = data.reduce((sum, value) => sum + value, 0) / data.length;
      meter.style.width = `${Math.min(100, level * 1.8)}%`;
      state.audioFrame = requestAnimationFrame(tick);
    };
    tick();
    qs("micStatus").textContent = "Microfone ativo. Fale e observe o nível no medidor.";
  } catch (err) {
    testError(err.message || "Não foi possível ativar o microfone. Confira a permissão e tente novamente.");
  }
}

function openAudioTest() {
  const speaker = state.testChecklist.find((item) => item.id === "audio.speakers");
  const played = new Set(speaker?.evidence?.source === "auto" && speaker.evidence.detail === audioSequenceEvidence ? ["esquerdo", "direito"] : []);
  qs("activeTestBody").innerHTML = `<div class="audio-stage">
    <section class="audio-card" aria-label="Teste dos alto-falantes">
      <div class="audio-card-head"><div><span>01 · SAÍDA DE SOM</span><h4>Ouça cada lado</h4><p>Cada reprodução inclui tom comum, graves de 110 a 250 Hz e dois avisos curtos. Ouça se há estalos, chiado ou som rachado; o grave pode ser discreto em notebooks.</p></div><div class="audio-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div></div>
      <div class="audio-volume-control"><button type="button" id="volumeDown" aria-label="Diminuir volume do teste">−</button><input id="testVolume" type="range" min="0" max="100" step="10" value="50" aria-label="Volume do tom de teste"><button type="button" id="volumeUp" aria-label="Aumentar volume do teste">+</button><output id="testVolumeValue" for="testVolume">50%</output></div>
      <div class="audio-side-buttons"><button type="button" class="audio-play" id="playToneLeft">Testar lado esquerdo</button><button type="button" class="audio-play" id="playToneRight">Testar lado direito</button></div><p id="toneStatus" aria-live="polite">Reproduza a sequência nos dois lados e confirme o que ouviu no checklist.</p>
    </section>
    <section class="audio-card audio-mic-card" aria-label="Teste do microfone"><div class="audio-card-head"><div><span>02 · ENTRADA DE VOZ</span><h4>Confira o microfone</h4><p>Fale normalmente e observe o nível abaixo.</p></div><button type="button" id="startMic">Ativar microfone</button></div><div class="mic-meter" role="meter" aria-label="Nível do microfone"><span id="micMeterFill"></span></div><p id="micStatus" aria-live="polite">O medidor será ativado com sua permissão.</p></section>
  </div>`;
  const volume = qs("testVolume");
  const updateVolume = () => {
    qs("testVolumeValue").value = `${volume.value}%`;
    volume.style.setProperty("--audio-level", `${volume.value}%`);
  };
  qs("volumeDown").addEventListener("click", () => { volume.value = Math.max(0, Number(volume.value) - 10); updateVolume(); });
  qs("volumeUp").addEventListener("click", () => { volume.value = Math.min(100, Number(volume.value) + 10); updateVolume(); });
  volume.addEventListener("input", updateVolume);
  updateVolume();
  const playSide = async (side, pan) => {
    const button = qs(pan < 0 ? "playToneLeft" : "playToneRight");
    const buttons = [qs("playToneLeft"), qs("playToneRight")];
    buttons.forEach((entry) => { entry.disabled = true; });
    button.closest(".audio-card").classList.add("playing");
    try {
      if (Number(volume.value) <= 0) throw new Error("Aumente o volume do teste antes de reproduzir a sequência.");
      qs("toneStatus").textContent = `Reproduzindo tom, graves e avisos curtos no lado ${side}...`;
      await playTestTone(Number(volume.value), pan);
      if (state.activeTest !== "audio") return;
      played.add(side);
      qs("toneStatus").textContent = played.size === 2 ? "Sequência reproduzida nos dois lados. Confirme se ouviu sem estalos ou distorção no checklist." : `Sequência reproduzida no lado ${side}. Teste o outro lado.`;
      if (played.size === 2 && speaker) {
        speaker.evidence = { source: "auto", detail: audioSequenceEvidence, at: new Date().toISOString() };
        invalidateTestConfirmation();
        renderHardwareChecklist();
      }
    }
    catch (err) { if (state.activeTest === "audio") testError(err.message || "Não foi possível reproduzir o som."); }
    finally { buttons.forEach((entry) => { entry.disabled = false; }); button.closest(".audio-card")?.classList.remove("playing"); }
  };
  qs("playToneLeft").addEventListener("click", () => playSide("esquerdo", -1));
  qs("playToneRight").addEventListener("click", () => playSide("direito", 1));
  qs("startMic").addEventListener("click", startMicrophoneMeter);
}

function setScreenTestColor(color) {
  qs("screenTestDialog").style.background = color;
  qs("screenTestDialog").classList.toggle("light-screen", color === "#ffffff");
}

function openScreenTest() {
  const dialog = qs("screenTestDialog");
  setScreenTestColor("#ffffff");
  try { dialog.showModal(); } catch (_) { dialog.setAttribute("open", ""); }
  const requestFull = dialog.requestFullscreen || dialog.webkitRequestFullscreen;
  if (requestFull) Promise.resolve(requestFull.call(dialog)).catch(() => {});
}

function openTrackpadTest() {
  qs("activeTestBody").innerHTML = '<div class="trackpad-stats" aria-label="Leituras do mouse"><span><small>Movimento</small><strong id="trackMoves">0</strong></span><span><small>Clique esquerdo</small><strong id="trackLeft">0</strong></span><span><small>Clique do meio (opcional)</small><strong id="trackMiddle">0</strong></span><span><small>Clique direito</small><strong id="trackRight">0</strong></span><span><small>Rolagem</small><strong id="trackScrolls">0</strong></span></div><div class="trackpad-zone" id="trackpadZone"><i id="trackPointer"></i><div class="trackpad-guide" aria-hidden="true"><span>ÁREA DE TESTE</span><strong>Explore toda a superfície</strong><small>Mova o ponteiro e teste os cliques esquerdo e direito.</small><div class="trackpad-gesture-guide"><span>1 · Clique esquerdo</span><span>2 · Clique direito</span><span>3 · Rolagem</span></div></div></div><p id="trackLastPointer" aria-live="polite">Último clique: aguardando. Clique em qualquer ponto da área deste teste.</p><button type="button" class="secondary" id="confirmMiddleManually">Botão central funcionou, mas não foi detectado</button>';
  const zone = qs("trackpadZone");
  const pointer = qs("trackPointer");
  let moves = 0;
  let scrolls = 0;
  const clicks = [0, 0, 0];
  const clickIds = ["trackLeft", "trackMiddle", "trackRight"];
  const recordEvidence = (id, detail) => {
    const item = state.testChecklist.find((entry) => entry.id === id);
    if (!item || item.evidence?.source === "auto") return;
    invalidateTestConfirmation();
    item.evidence = { source: "auto", detail, at: new Date().toISOString() };
    renderHardwareChecklist();
    renderTests();
  };
  const updateMetric = (id, value) => {
    const metric = qs(id);
    metric.textContent = value;
    metric.parentElement.classList.add("observed");
  };
  zone.addEventListener("pointermove", (event) => {
    const bounds = zone.getBoundingClientRect();
    pointer.style.left = `${event.clientX - bounds.left}px`;
    pointer.style.top = `${event.clientY - bounds.top}px`;
    updateMetric("trackMoves", ++moves);
    if (moves >= 20) recordEvidence("trackpad.movement", `${moves} movimentos detectados na área de teste`);
  });
  state.mouseButtonCleanup = listenForMouseButtons(qs("activeTestBody"), (button) => {
    if (button === 1) { const item = state.testChecklist?.find((entry) => entry.id === "trackpad.buttons"); if (item?.middleManual) { delete item.middleManual; invalidateTestConfirmation(); } }
    updateMetric(clickIds[button], ++clicks[button]);
    qs("trackLastPointer").textContent = `Último clique: ${["esquerdo", "do meio", "direito"][button]} detectado`;
    if (clicks[0] && clicks[2]) recordEvidence("trackpad.buttons", `Cliques detectados: esquerdo ${clicks[0]}, direito ${clicks[2]}`);
  });
  qs("confirmMiddleManually").addEventListener("click", () => {
    qs("trackMiddle").textContent = "Manual";
    qs("trackLastPointer").textContent = "Botão central confirmado pelo técnico; o sistema não recebeu um evento de clique.";
    const item = state.testChecklist?.find((entry) => entry.id === "trackpad.buttons");
    if (item) { item.middleManual = true; invalidateTestConfirmation(); }
  });
  zone.addEventListener("wheel", (event) => { event.preventDefault(); updateMetric("trackScrolls", ++scrolls); }, { passive: false });
}

function openUsbTest() {
  state.usbPollCleanup?.();
  qs("activeTestBody").innerHTML = '<div class="connector-test-guide usb-detection-guide"><h4>Verificação automática das portas USB</h4><p>Conecte o pendrive em cada porta, uma por vez, e aguarde o reconhecimento. As portas testadas entram na lista automaticamente. Ao terminar, confirme no checklist que conferiu todas as portas físicas.</p><div class="guide-actions"><label for="usbPortKind">Tipo da próxima porta</label><select id="usbPortKind"><option value="USB">USB-A</option><option value="USB-C">USB-C</option></select><button type="button" id="usbRescan">Verificar agora</button></div><p id="usbDetectionStatus" class="guide-status" role="status">Iniciando a leitura automática. Se o pendrive já está conectado, retire-o e conecte novamente.</p></div>';
  const checklist = state.testChecklist;
  const serial = String(state.info.serial || "").trim();
  const panel = qs("activeTestBody");
  const status = qs("usbDetectionStatus");
  const kindSelect = qs("usbPortKind");
  const current = () => state.activeTest === "usb" && state.testChecklist === checklist && state.testSessionSerial === serial && String(state.info.serial || "").trim() === serial && panel.contains(status);
  let previous = null;
  let inFlight = false;
  const poll = async () => {
    if (!current() || inFlight) return;
    inFlight = true;
    try {
      const reading = await api("/api/usb-devices");
      if (!current()) return;
      const devices = Array.isArray(reading.devices) ? reading.devices : [];
      if (previous === null) {
        previous = devices;
        status.textContent = "Monitoramento ativo. Conecte o pendrive em uma porta e aguarde; se ele já está conectado, retire-o e conecte novamente.";
        return;
      }
      const before = new Set(previous.map((device) => `${device.instanceId}|${device.portKey}`));
      const added = devices.filter((device) => device.isMassStorage === true && device.instanceId && device.portKey && !before.has(`${device.instanceId}|${device.portKey}`));
      previous = devices;
      const locations = [...new Set(added.map((device) => device.portKey))];
      if (!locations.length) return;
      if (locations.length !== 1) { status.textContent = "Mais de uma localização mudou ao mesmo tempo. Conecte apenas o pendrive, uma porta por vez."; return; }
      const portKey = locations[0];
      const known = checklist.find((item) => item.id.startsWith("usb.port-") && item.evidence?.source === "auto" && item.evidence.portKey === portKey);
      if (known) { status.textContent = `${known.label} já foi reconhecida. Passe para outra porta.`; return; }
      const ports = checklist.filter((item) => item.id.startsWith("usb.port-"));
      const kind = kindSelect.value === "USB-C" ? "USB-C" : "USB";
      let item = ports.find((entry) => entry.result === "pending" && !entry.evidence && entry.label.startsWith(`${kind} `));
      if (!item) {
        if (ports.length >= 32) { status.textContent = "Limite de 32 portas USB. Confira o checklist manualmente."; return; }
        const number = Math.max(0, ...ports.map((entry) => Number(new RegExp(`^${kind} (\\d+)$`).exec(entry.label)?.[1] || 0))) + 1;
        const nextId = Math.max(0, ...ports.map((entry) => Number(entry.id.slice("usb.port-".length)) || 0)) + 1;
        item = { id: `usb.port-${nextId}`, testId: "usb", label: `${kind} ${number}`, result: "pending", notes: "" };
        checklist.push(item);
      }
      invalidateTestConfirmation();
      item.evidence = { source: "auto", detail: "Dispositivo USB conectado e reconhecido nesta porta.", portKey, at: new Date().toISOString() };
      item.result = "passed";
      checklist.find((entry) => entry.id === "usb.inventory").result = "pending";
      renderHardwareChecklist(); renderTests(); renderActiveTestNavigation();
      const testedCount = checklist.filter((entry) => entry.id.startsWith("usb.port-") && entry.result === "passed").length;
      status.textContent = `${item.label} reconhecida e aprovada. ${testedCount} ${testedCount === 1 ? "porta testada" : "portas testadas"}. Conecte o pendrive na próxima porta.`;
    } catch (error) { if (current()) status.textContent = `Leitura indisponível: ${error.message}. Use verificação manual justificada.`; }
    finally { inFlight = false; }
  };
  qs("usbRescan").addEventListener("click", () => { void poll(); });
  void poll();
  const timer = setInterval(() => { void poll(); }, 1200);
  state.usbPollCleanup = () => clearInterval(timer);
}

async function openTest(test) {
  stopActiveTest();
  state.activeTest = test;
  qs("testReviewPanel").classList.add("hidden");
  qs("testPanel").classList.remove("hidden");
  qs("testWorkspace").scrollTop = 0;
  qs("hardwareChecklistItems").classList.remove("show-blockers");
  qs("activeTestTitle").textContent = testLabels[test];
  const helps = {
    camera: "Autorize a câmera e confira a nitidez, o enquadramento e a estabilidade da imagem.",
    keyboard: isWindowsPreview
      ? "Pressione todas as teclas. Em alguns notebooks, use Fn + F1, Fn + F2 etc. para testar as teclas de função."
      : "Pressione as teclas. No Mac, use Fn + F1, Fn + F2 etc. para testar as teclas de função.",
    audio: "Ouça tom, graves e avisos curtos nos dois lados. Reprove se houver estalos, chiado ou som rachado.",
    screen: "Alterne entre branco e preto. Confira se há pontos luminosos, linhas ou manchas na tela.",
    trackpad: isWindowsPreview
      ? "Mova o mouse ou use toda a superfície do touchpad, clique e faça rolagem."
      : "Use toda a superfície do trackpad, clique e faça rolagem.",
  };
  qs("activeTestHelp").textContent = helps[test] || "Conecte o acessório, faça a verificação física e registre cada resultado no checklist.";
  renderHardwareChecklist();
  renderActiveTestNavigation();
  if (test === "camera") await openCameraTest();
  if (test === "keyboard") openKeyboardLayoutChooser();
  if (test === "audio") openAudioTest();
  if (test === "screen") {
    qs("activeTestBody").innerHTML = '<button type="button" class="secondary" id="reopenScreenTest">Reabrir teste de tela (branco/preto)</button>';
    qs("reopenScreenTest").addEventListener("click", openScreenTest);
    openScreenTest();
  }
  if (test === "trackpad") openTrackpadTest();
  if (test === "usb") openUsbTest();
  if (["usb", "charger", "network", "hdmi"].includes(test)) qs("activeTestHelp").textContent = { usb: "Conecte um pendrive em cada porta, uma por vez. O sistema registra as portas reconhecidas; confirme que todas as portas físicas foram verificadas.", charger: "Desconecte e reconecte o carregador. O sistema registra a mudança automaticamente; confira o funcionamento e a firmeza do conector.", network: "Teste Ethernet e Wi-Fi separadamente. Anote conexão, acesso à rede local e à internet. A falta de internet deve ser diferenciada de defeito no adaptador.", hdmi: "Conecte um cabo HDMI e confira se a saída funciona e mantém a imagem estável. Anote eventual falha ou adaptador utilizado." }[test];
  if (test === "charger") {
    state.powerPollCleanup?.();
    qs("activeTestBody").insertAdjacentHTML("beforeend", '<div class="connector-test-guide power-detection-guide"><h4>Detecção automática do carregador</h4><p>Desconecte e reconecte o carregador. O Windows registrará a mudança automaticamente; depois confira no checklist se o encaixe está firme.</p><p id="powerStatus" class="guide-status" role="status">Iniciando o monitoramento da alimentação.</p></div>');
    const checklist = state.testChecklist;
    const serial = String(state.info.serial || "").trim();
    const panel = qs("activeTestBody");
    const status = qs("powerStatus");
    const isCurrent = () => state.activeTest === "charger" && state.testChecklist === checklist && state.testSessionSerial === serial && String(state.info.serial || "").trim() === serial && panel.contains(status);
    let previousLine = null;
    let inFlight = false;
    const poll = async () => {
      if (!isCurrent() || inFlight) return;
      inFlight = true;
      try {
        const reading = await api("/api/power-status");
        if (!isCurrent()) return;
        const line = reading.lineStatus;
        if (line === "Offline") {
          status.textContent = "Alimentação por bateria detectada. Reconecte o carregador.";
        } else if (line === "Online" && previousLine === "Offline") {
          const item = checklist.find((entry) => entry.id === "charger.connectors");
          if (item && item.result === "pending") {
            invalidateTestConfirmation();
            item.evidence = { source: "auto", detail: "Alimentação mudou de bateria para tomada após reconectar o carregador", at: new Date().toISOString() };
            item.result = "passed";
            renderHardwareChecklist(); renderTests(); renderActiveTestNavigation();
          }
          status.textContent = "Reconexão detectada e aprovada. Confira a firmeza do conector no checklist.";
        } else if (line === "Online") {
          status.textContent = "Carregador conectado. Desconecte e reconecte uma vez para comprovar a mudança.";
        } else {
          status.textContent = "Estado da alimentação indisponível. Se testou fisicamente, registre a verificação manual com justificativa.";
        }
        previousLine = line;
      } catch (error) { if (isCurrent()) status.textContent = `${error.message} Você pode registrar a verificação manual com justificativa.`; }
      finally { inFlight = false; }
    };
    void poll();
    const timer = setInterval(() => { void poll(); }, 1200);
    state.powerPollCleanup = () => clearInterval(timer);
  }
  if (test === "network") {
    const checklist = state.testChecklist;
    const serial = String(state.info.serial || "").trim();
    const panel = qs("activeTestBody");
    let stage = checklist.find((entry) => entry.id === "network.ethernet")?.evidence?.source === "auto" ? 1 : 0;
    let pollTimer = null;
    const kinds = ["ethernet", "wifi"];
    const names = ["Ethernet", "Wi-Fi"];
    const currentItem = () => checklist.find((entry) => entry.id === `network.${kinds[stage]}`);
    const isCurrent = (element) => state.activeTest === "network" && state.testChecklist === checklist && state.testSessionSerial === serial && String(state.info.serial || "").trim() === serial && panel.contains(element);
    const drawStage = (message = "") => {
      if (pollTimer) clearInterval(pollTimer);
      const kind = kinds[stage], name = names[stage], item = currentItem();
      const detected = item?.evidence?.source === "auto" && item.evidence.detail.startsWith(`Interface ${kind} conectada:`);
      const ethernetPending = stage === 1 && checklist.find((entry) => entry.id === "network.ethernet")?.result === "pending" && checklist.find((entry) => entry.id === "network.ethernet")?.evidence?.source === "auto";
      panel.innerHTML = `<section class="network-step" aria-labelledby="networkStepTitle"><div class="network-step-head"><span>ETAPA ${stage + 1} DE 2</span><h4 id="networkStepTitle">${stage === 0 ? "Conecte o cabo de rede" : "Conecte-se ao Wi-Fi"}</h4><p>${stage === 0 ? "Conecte um cabo Ethernet e aguarde o Windows obter um endereço de rede." : "Selecione a rede sem fio no Windows e aguarde a conexão."}</p>${ethernetPending ? '<p class="network-confirm-reminder">Ethernet detectada. Confirme no checklist se o acesso à rede funcionou.</p>' : ""}</div><div class="network-step-reading"><button type="button" id="detectNetwork">Verificar ${name}</button><p id="networkStatus" role="status">${escapeHtml(message || (detected ? `Conexão verificada: ${item.evidence.detail}. Confirme se conseguiu acessar a rede.` : "Aguardando leitura automática."))}</p></div><div class="network-step-decisions"><p>A conexão foi testada e funcionou?</p><button type="button" data-network-result="passed" ${detected || item?.evidence?.source === "manual" ? "" : "disabled"}>Aprovado</button><button type="button" data-network-result="failed">Reprovado</button><button type="button" data-network-result="not_applicable">Esta máquina não possui ${name}</button></div><div class="network-step-nav">${stage ? '<button type="button" data-network-stage="previous" class="secondary">← Ethernet</button>' : ""}<button type="button" data-network-stage="next" class="secondary" ${stage === 0 ? "" : "disabled"}>${stage === 0 ? "Próxima etapa: Wi-Fi →" : "Etapas de rede concluídas"}</button></div></section>`;
      const status = qs("networkStatus");
      qs("detectNetwork").addEventListener("click", async () => {
        const button = qs("detectNetwork"); button.disabled = true;
        try {
          const reading = await api("/api/network-status");
          if (!isCurrent(status) || kinds[stage] !== kind) return;
          const connected = (reading.interfaces || []).find((entry) => entry.kind === kind && entry.connected);
          if (!connected) {
            const present = (reading.interfaces || []).find((entry) => entry.kind === kind);
            const message = present ? `${name} identificado: ${present.name}. Ainda sem conexão; confira o cabo ou conecte-se à rede.` : `Nenhum adaptador ${name} identificado pelo Windows. Confira o dispositivo antes de marcar "não se aplica".`;
            if (item?.evidence?.source === "auto") {
              invalidateTestConfirmation(); delete item.evidence; if (item.result === "passed") item.result = "pending";
              renderHardwareChecklist(); renderTests(); drawStage(message);
            } else { status.textContent = message; button.disabled = false; }
            return;
          }
          invalidateTestConfirmation();
          item.evidence = { source: "auto", detail: `Interface ${kind} conectada: ${connected.name}; IP ${connected.ip}`, at: new Date().toISOString() };
          renderHardwareChecklist(); renderTests();
          if (stage === 0) {
            stage = 1;
            drawStage();
            qs("detectNetwork").click();
          } else drawStage(`${name} verificado: ${connected.name} · IP ${connected.ip}. Confirme o acesso observado antes de aprovar.`);
        } catch (error) { if (isCurrent(status)) { status.textContent = `${error.message} Se funciona, registre a verificação manual com justificativa no checklist.`; button.disabled = false; } }
      });
      panel.querySelectorAll("[data-network-result]").forEach((button) => button.addEventListener("click", () => {
        const result = button.dataset.networkResult;
        if (result === "passed" && !item.evidence) return;
        if (result === "failed") {
          const reason = window.prompt(`Descreva o defeito observado em ${name}:`, item.notes || "");
          if (!reason?.trim()) { status.textContent = "Descreva o defeito para registrar a reprovação."; return; }
          item.notes = reason.trim();
        }
        if (result === "not_applicable") { item.notes = `Equipamento sem interface ${name}, conforme verificação do técnico.`; delete item.evidence; }
        invalidateTestConfirmation(); item.result = result;
        renderHardwareChecklist(); renderTests();
        drawStage(`${name}: ${window.CAIJ_TEST_CHECKLIST.resultLabels[result]}. ${stage === 0 ? "Avance para o Wi-Fi." : "Revise o checklist antes de confirmar o relatório."}`);
      }));
      panel.querySelectorAll("[data-network-stage]").forEach((button) => button.addEventListener("click", () => { stage = button.dataset.networkStage === "next" ? 1 : 0; drawStage(); qs("detectNetwork").click(); }));
      if (typeof setInterval === "function" && item?.result === "pending" && !item.evidence) {
        pollTimer = setInterval(() => {
          if (!isCurrent(status)) { clearInterval(pollTimer); return; }
          const button = qs("detectNetwork");
          if (!button.disabled) button.click();
        }, 1200);
      }
    };
    state.networkPollCleanup = () => { if (pollTimer) clearInterval(pollTimer); };
    drawStage();
    qs("detectNetwork").click();
  }
  qs("testWorkspace").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeScreenTest() {
  const dialog = qs("screenTestDialog");
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  if (dialog.open) dialog.close();
}

async function copyTestsReport() {
  const report = testsReport();
  await copyText(report);
  qs("testsActionStatus").textContent = "Relatório completo copiado.";
  setStatus("Relatório dos testes copiado.", "ok");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const field = document.createElement("textarea");
    field.value = text;
    document.body.appendChild(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

function productLabel(product) {
  const code = product.codigo || product.produtoCodigo || "SEM CODIGO";
  const description = product.descricao || product.nome || product.texto || "Produto";
  return `${code} | ${description}`;
}

function productDescription(product) {
  return String(product?.descricao || product?.nome || product?.texto || "").trim();
}

function inferEquipmentType(product, device3u = state.device3u) {
  const description = productDescription(product);
  if (/\b(MONITOR|DISPLAY|TELA)\b/i.test(description)) return "Monitor";
  if (/^\s*(?:CPU|DESKTOP|MINI\s*DESKTOP)\b|\b(MINI\s*PC|OPTIPLEX|PRODESK|ELITEDESK)\b/i.test(description)) return "Desktop";
  if (/\b(IPHONE|IPAD|SMARTPHONE|CELULAR|TABLET|GALAXY(?!\s*BOOK)|MOTOROLA|REDMI|POCO|PIXEL|XIAOMI)\b/i.test(description)) return "Celular";
  if (device3u) return "Celular";
  return "Notebook";
}

function monitorSizeFromDescription(description) {
  const match = String(description || "").match(/\b(\d{2}(?:[.,]\d)?)\s*(?:POL(?:EGADAS?)?|\")/i);
  return match ? `${match[1].replace(",", ".")}"` : "";
}

function batteryWithoutCycles(value) {
  return String(value || "")
    .replace(/\s*\|?\s*\d+\s*ciclos?.*$/i, "")
    .trim();
}

async function import3uToolsDevice(button) {
  const idleText = button.textContent;
  state.device3u = null;
  state.awaitingDeviceImport = true;
  renderCurrentConfig();
  button.disabled = true;
  button.textContent = "Lendo aparelho...";
  try {
    const data = await api("/api/read-3utools", {});
    state.device3u = data.device;
    state.awaitingDeviceImport = false;
    const mobileInfo = {
      modelo: data.device.modelo || "iPhone",
      serial: data.device.serial || "N/A",
      cpu: "N/A",
      gpu: "N/A",
      ram: data.device.ram || "N/A",
      disco: data.device.armazenamento || "N/A",
      bateria: data.device.bateria || "N/A",
      imei: data.device.imei || "N/A",
      ciclos: Number(data.device.ciclos) > 0 ? String(data.device.ciclos) : "N/A",
    };
    applyState(await api("/api/info", { info: mobileInfo, equipmentType: "Celular" }));
    return data.device;
  } finally {
    button.disabled = false;
    button.textContent = idleText;
  }
}

function labelContextFromCreate(body) {
  const equipmentType = body.equipmentType || inferEquipmentType(body.produto, body.device3u);
  const description = productDescription(body.produto);
  const info = { ...(body.info || state.info), serial: body.serial };
  if (equipmentType === "Monitor") {
    Object.assign(info, {
      modelo: info.modelo || description || "Monitor",
      cpu: "",
      gpu: "",
      ram: "",
      disco: "",
      bateria: "",
      monitorTamanho: info.monitorTamanho || monitorSizeFromDescription(description),
      monitorEntradas: info.monitorEntradas || "",
    });
  } else if (equipmentType === "Desktop") {
    info.modelo = info.modelo || description || "Desktop";
    info.bateria = "";
  } else if (equipmentType === "Celular" && body.device3u) {
    info.modelo = info.modelo || body.device3u.modelo || description;
  } else if (equipmentType === "Celular") {
    info.modelo = info.modelo || description;
  }
  if (equipmentType === "Celular" && !body.info && state.equipmentType !== "Celular") {
    Object.assign(info, { ram: "", disco: "", bateria: "", imei: "", ciclos: "" });
  }
  if (equipmentType === "Celular") { info.cpu = ""; info.gpu = ""; }
  return { info, equipmentType };
}

function createInfoFromForm() {
  const type = qs("createEquipmentType").value;
  const base = ["Notebook", "Desktop"].includes(type) && type === state.hostEquipmentType ? (state.hostInfo || {}) : {};
  const info = {
    ...base, modelo: qs("createModel").value.trim(), serial: qs("createSerial").value.trim(),
    imei: "", ciclos: "", monitorTamanho: "", monitorEntradas: "",
  };
  if (type === "Celular") Object.assign(info, {
    cpu: "", gpu: "", imei: qs("createImei").value.trim(),
    disco: qs("createStorage").value.trim(), ram: qs("createRam").value.trim(),
    bateria: qs("createBattery").value.trim(), ciclos: qs("createCycles").value.trim(),
  });
  if (type === "Monitor") Object.assign(info, {
    cpu: "", gpu: "", ram: "", disco: "", bateria: "", imei: "", ciclos: "",
    monitorTamanho: qs("createMonitorSize").value.trim(),
    monitorEntradas: qs("createMonitorInputs").value.trim(),
  });
  return info;
}

function updateCreateEquipmentType() {
  const type = qs("createEquipmentType").value;
  const computer = type === "Notebook" || type === "Desktop";
  const choosing = state.createOs.choosingType || !type;
  qs("createTypeGate").classList.toggle("hidden", !choosing);
  qs("createSelectedType").classList.toggle("hidden", choosing);
  qs("createFlowRail").classList.toggle("hidden", choosing);
  qs("createOsContent").classList.toggle("hidden", choosing);
  qs("createConfirmSummary").classList.toggle("hidden", choosing);
  qs("createOsActions").classList.toggle("hidden", choosing);
  qs("createSelectedTypeName").textContent = type === "Celular" ? "Celular / tablet" : type;
  document.querySelectorAll("[data-create-type]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.createType === type)));
  qs("createMobileFields").classList.toggle("hidden", type !== "Celular");
  qs("createMonitorFields").classList.toggle("hidden", type !== "Monitor");
  qs("deviceImport").classList.toggle("hidden", !isWindowsPreview || type !== "Celular");
  qs("currentConfigCard").classList.toggle("hidden", !isWindowsPreview || !computer);
  qs("createServiceChecklist").classList.toggle("hidden", !computer);
  if (!computer) qs("createServiceChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
  qs("automaticObservationHint").textContent = computer
    ? "Data, horário, técnico, configuração e avaliação estética confirmada desta serial serão incluídos automaticamente."
    : "Data, horário, técnico e dados informados deste equipamento serão incluídos automaticamente.";
  renderCurrentConfig();
  renderObservationPreviews();
  updateCreateOsState();
}

function applyGradeFromReference(reference) {
  const normalized = String(reference || "").toUpperCase();
  state.grade = window.CAIJ_OBSERVATION.gradeCode(normalized) || "A";
  document.querySelectorAll(".grade").forEach((button) => {
    button.classList.toggle("active", button.dataset.grade === state.grade);
  });
  updateGradeObservationRequirements();
}

function updateGradeObservationRequirements() {
  const createD = window.CAIJ_OBSERVATION.gradeCode(qs("createReference").value) === "D";
  qs("createObservation").required = createD;
  qs("createObservationRequirement").textContent = createD
    ? "Obrigatório para Grade D: descreva o detalhe da máquina."
    : "Opcional";
  qs("obs").required = window.CAIJ_OBSERVATION.requiresDetail(state.grade);
  qs("labelObservationRequirement").textContent = state.grade === "D"
    ? "Obrigatório para Grade D: descreva o detalhe da máquina."
    : "Detalhes e avarias obrigatórios para grades B, C e D";
  if (qs("printBtn").getAttribute("aria-busy") !== "true") {
    qs("printBtn").disabled = state.deviceReading !== "ready" || Boolean(window.CAIJ_OBSERVATION.validateGradeDetail(state.grade, qs("obs").value));
  }
}

function productCode(product) {
  return String(product.codigo || product.produtoCodigo || "").trim().toUpperCase();
}

function sortProductsWithTFirst(products) {
  return [...products].sort((left, right) => {
    const leftCode = productCode(left);
    const rightCode = productCode(right);
    const leftIsT = /^T\d/.test(leftCode);
    const rightIsT = /^T\d/.test(rightCode);
    if (leftIsT !== rightIsT) return leftIsT ? -1 : 1;
    return leftCode.localeCompare(rightCode, "pt-BR", { numeric: true, sensitivity: "base" });
  });
}

function updateCreateOsState() {
  const selectedGrade = qs("createReference").value;
  qs("createGradeOptions").querySelectorAll("button[data-create-grade]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.createGrade === selectedGrade));
  });
  const other = qs("otherTechnician").value.trim();
  const technician = state.createOs.technician === "Outro" ? other : state.createOs.technician;
  qs("createConfirmSummary").textContent = state.createOs.product ? `${productLabel(state.createOs.product)} · Serial: ${qs("createSerial").value.trim() || "não informada"} · ${qs("createReference").value}` : "Selecione o produto e confira a serial antes de cadastrar.";
  const gradeError = window.CAIJ_OBSERVATION.validateGradeDetail(qs("createReference").value, qs("createObservation").value);
  const ready = state.deviceReading === 'ready' && Boolean(qs("createEquipmentType").value && !state.createOs.choosingType && technician && state.createOs.product && hasUsefulValue(qs("createModel").value) && hasUsefulValue(qs("createSerial").value)) && !gradeError;
  qs("submitCreateOs").disabled = !ready;
  qs("createOsStatus").textContent = gradeError || (!state.createOs.product ? "Selecione o técnico e o produto."
    : !hasUsefulValue(qs("createModel").value) ? "Informe o modelo deste equipamento."
    : !hasUsefulValue(qs("createSerial").value) ? "Informe a serial deste equipamento."
    : `Selecionado: ${productLabel(state.createOs.product)}`);
  updateGradeObservationRequirements();
}

function openCreateOs() {
  const hadImportedDevice = Boolean(state.device3u);
  state.createOs.technician = "";
  state.createOs.product = null;
  state.createOs.typeManuallySelected = false;
  state.createOs.choosingType = true;
  state.createOs.autoModel = "";
  state.device3u = null;
  state.awaitingDeviceImport = hadImportedDevice;
  qs("technicianGrid").querySelectorAll("button").forEach((button) => button.classList.remove("active"));
  qs("otherTechnician").value = "";
  qs("otherTechnician").classList.add("hidden");
  qs("createEquipmentType").value = "";
  qs("createModel").value = "";
  qs("productSearch").value = "";
  qs("createSerial").value = "";
  ["createImei", "createStorage", "createRam", "createBattery", "createCycles", "createMonitorSize", "createMonitorInputs"].forEach((id) => { qs(id).value = ""; });
  qs("createObservation").value = "";
  qs("createServiceChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
  qs("productResults").innerHTML = "<p>Pesquise e selecione um produto.</p>";
  const currentOs = osNumberFromInput();
  qs("createCurrentOs").value = currentOs ? `C${String(currentOs).padStart(6, "0")}` : "";
  updateCreateEquipmentType();
  showAppView("createOs");
  scheduleSerialOsLookup();
}

function selectCreateEquipmentType(type) {
  if (!["Notebook", "Desktop", "Celular", "Monitor"].includes(type)) return;
  const changed = qs("createEquipmentType").value !== type;
  qs("createEquipmentType").value = type;
  state.createOs.choosingType = false;
  state.createOs.typeManuallySelected = true;
  if (changed) {
    state.createOs.product = null;
    state.createOs.autoModel = "";
    state.device3u = null;
    ["createImei", "createStorage", "createRam", "createBattery", "createCycles", "createMonitorSize", "createMonitorInputs"].forEach((id) => { qs(id).value = ""; });
    qs("productSearch").value = "";
    qs("productResults").innerHTML = "<p>Pesquise e selecione um produto.</p>";
    qs("createModel").value = "";
    qs("createSerial").value = "";
    if (type === state.hostEquipmentType && !state.awaitingDeviceImport && state.hostInfo) {
      qs("createModel").value = state.hostInfo.modelo || "";
      qs("createSerial").value = state.hostInfo.serial || "";
      qs("productSearch").value = state.hostInfo.modelo || "";
    }
    qs("createServiceChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
    if (!["Notebook", "Desktop"].includes(type)) qs("createReference").value = "GRADE A";
  }
  updateCreateEquipmentType();
  scheduleSerialOsLookup();
  qs("productSearch").focus();
}

function closeCreateOs() {
  showAppView("home");
}

function renderProductResults(products) {
  const container = qs("productResults");
  if (!products.length) {
    container.innerHTML = "<p>Nenhum produto encontrado.</p>";
    return;
  }
  const orderedProducts = sortProductsWithTFirst(products);
  container.innerHTML = orderedProducts.map((product, index) => `
    <button type="button" data-product-index="${index}">
      <strong>${escapeHtml(product.codigo || product.produtoCodigo || "--")}</strong>
      <span>${escapeHtml(product.descricao || product.nome || product.texto || "Produto")}</span>
    </button>
  `).join("");
  container.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      state.createOs.product = orderedProducts[Number(button.dataset.productIndex)];
      if (!state.createOs.typeManuallySelected) {
        const type = inferEquipmentType(state.createOs.product, null);
        if (type !== qs("createEquipmentType").value) {
          qs("createEquipmentType").value = type;
          if (type === "Celular" || type === "Monitor") {
            qs("createSerial").value = "";
            qs("createModel").value = "";
            qs("createReference").value = "GRADE A";
          }
        }
      }
      if (!qs("createModel").value.trim() || qs("createModel").value === state.createOs.autoModel) {
        qs("createModel").value = productDescription(state.createOs.product);
        state.createOs.autoModel = qs("createModel").value;
      }
      updateCreateEquipmentType();
      container.querySelectorAll("button").forEach((item) => item.classList.toggle("active", item === button));
      updateCreateOsState();
    });
  });
}

async function watchOs() {
  if (state.watchingOs || qs("printBtn")?.getAttribute("aria-busy") === "true" || qs("submitCreateOs")?.getAttribute("aria-busy") === "true") return;
  state.watchingOs = true;
  try {
    const data = await api("/api/os-watch");
    if (data.state && data.event && qs("printBtn")?.getAttribute("aria-busy") !== "true" && qs("submitCreateOs")?.getAttribute("aria-busy") !== "true") {
      applyState(data.state);
      showOsAlert(data);
      setStatus(`Rastreador ${data.osCriada} criado. Próximo disponível: ${data.proximaOs}.`, "ok");
    }
  } catch (_) {
    // A perda momentanea do servidor nao deve interromper o trabalho na etiqueta.
  } finally {
    state.watchingOs = false;
  }
}

async function loadState() {
  try {
    const data = await api("/api/state");
    applyState(data);
    if (data.deviceReading === 'pending') {
      setStatus("Lendo as informações do equipamento. Você já pode abrir os testes.", "busy");
      window.setTimeout(loadState, 750);
    } else if (data.deviceReading === 'error') {
      setStatus(data.deviceReadingError || "Não foi possível ler o equipamento. Feche e abra o aplicativo para tentar novamente.", "warn");
    } else {
      setStatus("Pronto.");
      void lookupExistingOs();
    }
  } catch (err) {
    setStatus(err.message, "warn");
  }
}

function deviceInfoText() {
  const keys = state.equipmentType === "Celular" ? ["modelo", "serial", "imei", "disco", "ram", "bateria", "ciclos"]
    : state.equipmentType === "Monitor" ? ["modelo", "serial", "monitorTamanho", "monitorEntradas"]
    : state.equipmentType === "Desktop" ? ["modelo", "serial", "cpu", "gpu", "ram", "disco"] : fields;
  return keys
    .map((key) => `${labels[key]}: ${state.info[key] || "N/A"}`)
    .join("\n");
}

function updateSessionClock() {
  const now = new Date();
  qs("sessionClock").dateTime = now.toISOString();
  qs("sessionClock").querySelector("b").textContent = now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  qs("sessionClock").title = now.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  });
}

async function refreshDeviceReading() {
  const button = qs("refreshReading");
  button.disabled = true;
  setStatus("Atualizando a leitura da máquina...", "busy");
  await loadState();
  if (isWindowsPreview) await refreshOsVerification();
  button.disabled = false;
}

async function copyDeviceInfo() {
  await copyText(deviceInfoText());
  setStatus("Ficha técnica copiada.", "ok");
}

// Avaliação estética em página própria (Menu → Testes → Avaliação estética → Cadastrar rastreador → Etiquetas).
function mountAestheticPage() {
  if (!state.aestheticRecord) state.aestheticRecord = window.CAIJ_AESTHETIC_TRIAGE.createRecord();
  qs("aestheticGradeDialog")?.close();
  window.CAIJ_AESTHETIC_TRIAGE.mount(qs("aestheticTriage"), state.aestheticRecord, (record) => {
    state.aestheticRecord = record;
    try { localStorage.setItem(`caij:aesthetic:${state.testSessionSerial}`, JSON.stringify(record)); } catch (_) {}
    renderOperationalDashboard();
  }, { model: state.info?.modelo, onConfirmed: (record) => {
    qs("aestheticGradeDialog")?.close();
    const status = window.CAIJ_AESTHETIC_TRIAGE.gradeStatus(record);
    applyAestheticGrade(status.grade);
    openCreateOs();
    setStatus(`Grade ${status.grade} confirmada e aplicada em Cadastrar rastreador e Etiquetas.`, "ok");
  } });
}

// A grade confirmada na avaliação estética vira a referência do cadastro e a grade da etiqueta.
function applyAestheticGrade(grade) {
  if (!/^[ABCD]$/.test(String(grade || ""))) return;
  qs("createReference").value = `GRADE ${grade}`;
  applyGradeFromReference(`GRADE ${grade}`);
  updateCreateOsState();
  renderObservationPreviews();
  renderPreview();
  renderOperationalDashboard();
}

function openAestheticPage() {
  closeScreenTest();
  stopActiveTest();
  showAppView("aesthetic");
}

function wireControls() {
  qs("openAesthetic").addEventListener("click", openAestheticPage);
  qs("aestheticTriage").addEventListener("click", (event) => {
    if (event.target.closest("#closeAestheticTriage")) qs("openTests").click();
  });
  qs("printHistorySearch").addEventListener("input", renderPrintHistory);
  qs("printHistoryList").addEventListener("click", (event) => { const button = event.target.closest("[data-review-print]"); if (button) openHistoryReview(Number(button.dataset.reviewPrint)); });
  qs("closeHistoryReview").addEventListener("click", () => qs("historyReviewDialog").close());
  qs("historyGoLabels").addEventListener("click", () => { qs("historyReviewDialog").close(); showAppView("labels"); setStatus("Confira a etiqueta atual com os dados do histórico antes de imprimir.", "warn"); });
  qs("deviceReview").addEventListener("click", (event) => { const button = event.target.closest("[data-edit-device]"); if (button) editDeviceField(button.dataset.editDevice); });
  qs("deviceRead").addEventListener("click", (event) => { const button = event.target.closest("[data-edit-device]"); if (button) editDeviceField(button.dataset.editDevice === "ram" ? "ramDetalhes" : button.dataset.editDevice); });
  qs("openAppInfo").addEventListener("click", () => { renderAppInfo(); qs("appInfoDialog").showModal(); });
  qs("closeAppInfo").addEventListener("click", () => qs("appInfoDialog").close());
  qs("checkAppUpdates").addEventListener("click", checkAppUpdates);
  qs("labelPreviewZoom").addEventListener("change", (event) => { document.querySelector(".thermal-label-stage").style.setProperty("--label-preview-width", `${Number(event.target.value) * 100}%`); });

  document.addEventListener("click", async (event) => {
    const retry = event.target.closest("[data-serial-os-retry]");
    if (retry) return void lookupExistingOs(true);
    const choice = event.target.closest("[data-serial-os]");
    if (!choice) return;
    const order = state.serialOsLookup.orders.find((item) => Number(item.numero) === Number(choice.dataset.serialOs));
    try {
      await selectSerialOs(order);
      setStatus(`Rastreador ${order.osCodigo} selecionado para esta serial.`, "ok");
    } catch (error) {
      setStatus(error.message, "warn");
    }
  });
  document.querySelectorAll(".grade").forEach((button) => {
    button.addEventListener("click", () => {
      state.grade = button.dataset.grade;
      document.querySelectorAll(".grade").forEach((b) => b.classList.toggle("active", b === button));
      renderPreview();
      updateGradeObservationRequirements();
      renderOperationalDashboard();
    });
  });

  qs("editToggle").addEventListener("click", () => {
    if (!["Notebook", "Desktop"].includes(state.equipmentType)) {
      showAppView("labels");
      setLabelEditorOpen(true);
      return;
    }
    qs("deviceRead").classList.toggle("hidden");
    qs("deviceRead").parentElement.classList.toggle("hidden");
    qs("editForm").classList.toggle("hidden");
  });
  qs("refreshReading").addEventListener("click", refreshDeviceReading);
  qs("homeOpenTests").addEventListener("click", () => qs("openTests").click());
  qs("copyDeviceInfo").addEventListener("click", copyDeviceInfo);

  qs("openTests").addEventListener("click", openTestsPage);
  qs("closeTests").addEventListener("click", closeTestsPanel);
  qs("skipActiveTest").addEventListener("click", () => completeActiveTest("pending"));
  qs("failAndNextTest").addEventListener("click", () => completeActiveTest("failed"));
  qs("passAndNextTest").addEventListener("click", () => completeActiveTest("passed"));
  qs("testRail").addEventListener("click", (event) => {
    const test = event.target.closest("button[data-rail-test]")?.dataset.railTest;
    if (!test || test === state.activeTest) return;
    if (test === "review") return openReview();
    if (!testSequence.includes(test)) return;
    closeScreenTest();
    openTest(test);
  });
  qs("testsReportDetails").addEventListener("click", (event) => {
    const test = event.target.closest("button[data-review-test]")?.dataset.reviewTest;
    if (testSequence.includes(test)) openTest(test);
  });
  qs("resetTests").addEventListener("click", () => {
    if (!window.confirm("Limpar todos os resultados deste equipamento?")) return;
    state.keyboardPressed = null;
    state.keyboardRecentEvents = [];
    invalidateTestConfirmation();
    state.testChecklist.forEach((item) => { item.result = "pending"; item.notes = ""; delete item.evidence; delete item.middleManual; });
    qs("testGeneralNotes").value = "";
    Object.keys(state.tests).forEach((key) => state.tests[key] = "pending");
    stopActiveTest();
    renderTests();
    void openFirstOpenStep();
  });
  qs("copyTestsReport").addEventListener("click", copyTestsReport);
  qs("finishTests").addEventListener("click", async () => {
    if (!validTestSignature()) return;
    if (testsOnlyMode) {
      const report = testsReport();
      await copyText(report);
      try { localStorage.setItem("caij:mac-tests-observation", report); } catch (_) {}
    }
    if (testsOnlyMode) await closeTestsPanel();
    else { openAestheticPage(); setStatus("Relatório confirmado. Agora avalie o estado estético do equipamento.", "ok"); }
  });
  qs("hardwareChecklistItems").addEventListener("click", (event) => {
    const removeId = event.target.closest("[data-usb-remove]")?.dataset.usbRemove;
    if (removeId) {
      invalidateTestConfirmation();
      state.testChecklist = state.testChecklist.filter((entry) => entry.id !== removeId);
      state.testChecklist.find((entry) => entry.id === "usb.inventory").result = "pending";
      renderHardwareChecklist(); renderTests(); renderActiveTestNavigation();
      if (state.activeTest === "usb") openUsbTest();
      return;
    }
    const noteId = event.target.closest("[data-note-open]")?.dataset.noteOpen;
    if (noteId) { state.checklistNotesOpen.add(noteId); renderHardwareChecklist(); qs(`note-${noteId}`)?.focus(); return; }
    const manualId = event.target.closest("[data-evidence-manual]")?.dataset.evidenceManual;
    if (manualId) {
      const item = state.testChecklist.find((entry) => entry.id === manualId);
      if (!item) return;
      const reason = window.prompt(`Por que a detecção automática de ${item.label} falhou? Descreva como verificou o funcionamento.`)?.trim();
      if (!reason) { qs("hardwareChecklistStatus").textContent = "A confirmação manual exige justificativa."; return; }
      invalidateTestConfirmation(); item.evidence = { source: "manual", detail: reason, at: new Date().toISOString() }; renderHardwareChecklist(); renderTests();
      return;
    }
    const target = event.target.closest("button[data-check-result]");
    if (!target) return;
    const id = target.dataset.checkResult;
    const item = state.testChecklist.find((entry) => entry.id === id);
    let result = target.dataset.checkValue;
    if (!item || !window.CAIJ_TEST_CHECKLIST.results.includes(result)) return;
    if (item.result === result) result = "pending";
    if (requiresItemEvidence(id) && result === "passed" && !item.evidence) { qs("hardwareChecklistStatus").textContent = "Registre a detecção ou confirme manualmente com justificativa antes de aprovar."; return; }
    invalidateTestConfirmation();
    item.result = result;
    renderTests();
    renderHardwareChecklist();
    [...qs("hardwareChecklistItems").querySelectorAll("button[data-check-result]")].find((button) => button.dataset.checkResult === id && button.dataset.checkValue === target.dataset.checkValue)?.focus({ preventScroll: true });
    renderActiveTestNavigation();
  });
  qs("hardwareChecklistItems").addEventListener("input", (event) => {
    const item = state.testChecklist.find((entry) => entry.id === (event.target.dataset.checkNote || event.target.dataset.checkLabel));
    if (!item) return;
    if (event.target.dataset.checkLabel) item.label = event.target.value;
    else item.notes = event.target.value;
    invalidateTestConfirmation();
    renderTests();
  });
  qs("usbPortTools").addEventListener("click", (event) => {
    const kind = event.target.closest("button[data-usb-add]")?.dataset.usbAdd;
    if (!kind) return;
    const ports = state.testChecklist.filter((item) => item.id.startsWith("usb.port-"));
    if (ports.length >= 32) { qs("hardwareChecklistStatus").textContent = "Limite de 32 portas USB."; return; }
    invalidateTestConfirmation();
    const pattern = new RegExp(`^${kind.replace("-", "\\-")} (\\d+)$`);
    const nextNumber = Math.max(0, ...ports.map((item) => Number(pattern.exec(item.label)?.[1] || 0))) + 1;
    const nextId = Math.max(0, ...ports.map((item) => Number(item.id.slice("usb.port-".length)) || 0)) + 1;
    state.testChecklist.push({ id: `usb.port-${nextId}`, testId: "usb", label: `${kind} ${nextNumber}`, result: "pending", notes: "" });
    state.testChecklist.find((item) => item.id === "usb.inventory").result = "pending";
    renderHardwareChecklist(); renderTests(); renderActiveTestNavigation();
    if (state.activeTest === "usb") openUsbTest();
  });
  for (const id of ["testTechnician", "testGeneralNotes", "testEquipmentSerial"]) qs(id).addEventListener("input", () => { invalidateTestConfirmation(); renderTests(); });
  for (const id of ["testAttestation", "testConfirmationWord"]) qs(id).addEventListener("input", renderTestConfirmation);
  qs("confirmHardwareTests").addEventListener("click", confirmHardwareTests);
  qs("testConfirmationHistory").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy-test-record]");
    if (!button) return;
    const record = readTestHistory()[Number(button.dataset.copyTestRecord)];
    if (record) { await copyText(window.CAIJ_TEST_CHECKLIST.buildRecordReport(record)); qs("testConfirmationStatus").textContent = "Relatório histórico copiado. A conferência atual não foi alterada."; }
  });
  qs("screenColorButtons").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-color]");
    if (button) setScreenTestColor(button.dataset.color);
  });
  qs("closeScreenTest").addEventListener("click", closeScreenTest);

  qs("editForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const info = {};
    fields.forEach((key) => info[key] = formData.get(key) || "");
    if (isWindowsPreview) info.ramDetalhes = formData.get("ramDetalhes") || "";
    setStatus("Salvando dados...", "busy");
    try {
      const data = await api("/api/info", { info });
      applyState(data);
      qs("deviceRead").classList.remove("hidden");
      qs("deviceRead").parentElement.classList.remove("hidden");
      qs("editForm").classList.add("hidden");
      setStatus("Dados atualizados.", "ok");
      scheduleSerialOsLookup();
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });

  qs("syncOs").addEventListener("click", async () => {
    setStatus("Sincronizando rastreador com o servidor...", "busy");
    try {
      const data = await api("/api/sync-os", {});
      applyState(data);
      await refreshOsVerification();
      setStatus("Rastreador sincronizado.", "ok");
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });

  qs("osInput").addEventListener("focus", (event) => event.currentTarget.select());
  qs("osInput").addEventListener("input", scheduleOsIdentification);
  qs("osInput").addEventListener("blur", (event) => {
    const digits = String(event.currentTarget.value || "").replace(/\D/g, "");
    if (digits) event.currentTarget.value = `C${String(Number(digits)).padStart(6, "0")}`;
  });
  qs("createCurrentOs").addEventListener("focus", (event) => event.currentTarget.select());
  qs("createCurrentOs").addEventListener("input", scheduleOsIdentification);
  qs("createCurrentOs").addEventListener("blur", (event) => {
    const digits = String(event.currentTarget.value || "").replace(/\D/g, "");
    event.currentTarget.value = digits
      ? `C${String(Number(digits)).padStart(6, "0")}`
      : qs("osInput").value;
  });
  qs("printOsInput").addEventListener("focus", (event) => event.currentTarget.select());
  qs("printOsInput").addEventListener("change", async (event) => {
    ++serialOsLookupRequest;
    state.manualOsSet = true;
    state.serialOsLookup.status = "idle";
    renderSerialOsLookup();
    const digits = String(event.currentTarget.value || "").replace(/\D/g, "");
    if (!digits) {
      syncPrintOsInput();
      return setStatus("Informe um número de rastreador válido.", "warn");
    }
    const formatted = `C${String(Number(digits)).padStart(6, "0")}`;
    event.currentTarget.value = formatted;
    qs("osInput").value = formatted;
    try {
      await persistEditedOs();
      await refreshOsVerification();
      renderPreview();
      setStatus("Rastreador da etiqueta alterado.", "ok");
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });

  qs("openMenu").addEventListener("click", () => {
    stopActiveTest();
    showAppView("home");
  });
  qs("openLabels").addEventListener("click", async () => {
    showAppView("labels");
    await refreshOsVerification();
  });
  qs("reviewSerialDivergence").addEventListener("click", async () => {
    showAppView("labels");
    setStatus("Confira a serial do equipamento e a serial vinculada ao rastreador.");
    await refreshOsVerification();
  });
  qs("workflowRead").parentElement.addEventListener("click", (event) => {
    const target = event.target.closest("[data-workflow-action]");
    if (target) runWorkflowAction(target.dataset.workflowAction);
  });
  qs("nextActionButton").addEventListener("click", (event) => runWorkflowAction(event.currentTarget.dataset.workflowAction));
  qs("reprintLast").addEventListener("click", () => openHistoryReview(0));
  qs("includeOs").addEventListener("change", updatePrintOsAvailability);
  qs("labelEquipmentType").addEventListener("change", async (event) => {
    const equipmentType = event.currentTarget.value;
    const isComputer = ["Notebook", "Desktop"].includes(equipmentType);
    const info = isComputer ? { ...(state.hostInfo || state.info), imei: "", ciclos: "", monitorTamanho: "", monitorEntradas: "" }
      : { modelo: "", serial: "", cpu: "", gpu: "", ram: "", disco: "", bateria: "", imei: "", ciclos: "", monitorTamanho: "", monitorEntradas: "" };
    state.equipmentType = equipmentType;
    state.info = info;
    if (!["Notebook", "Desktop"].includes(equipmentType)) qs("labelServiceChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => { input.checked = false; });
    renderPreview();
    renderObservationPreviews();
    try {
      const data = await api("/api/info", { info, equipmentType });
      applyState(data);
      setStatus(`Etiqueta adaptada para ${event.currentTarget.selectedOptions[0].textContent}.`, "ok");
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });
  qs("read3uToolsLabel").addEventListener("click", async (event) => {
    try {
      const device = await import3uToolsDevice(event.currentTarget);
      populateLabelEditor();
      renderPreview();
      setStatus(`${device.modelo || "Aparelho"} importado do 3uTools.`, "ok");
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });
  qs("toggleLabelEditor").addEventListener("click", () => {
    setLabelEditorOpen(qs("labelEditForm").classList.contains("hidden"));
  });
  qs("cancelLabelEditor").addEventListener("click", () => setLabelEditorOpen(false));
  qs("labelEditForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const info = {};
    labelFields.forEach((key) => info[key] = String(formData.get(key) || "").trim());
    setStatus("Aplicando dados manuais na etiqueta...", "busy");
    try {
      const data = await api("/api/info", { info, equipmentType: qs("labelEquipmentType").value });
      applyState(data);
      renderPreview();
      setLabelEditorOpen(false);
      setStatus("Dados manuais aplicados na prévia.", "ok");
    } catch (err) {
      setStatus(err.message, "warn");
    }
  });
  qs("obs").addEventListener("input", () => { renderObservationPreviews(); renderOperationalDashboard(); });
  qs("createObservation").addEventListener("input", () => { renderObservationPreviews(); updateCreateOsState(); });
  qs("createReference").addEventListener("change", () => { updateCreateOsState(); renderObservationPreviews(); });
  qs("createGradeOptions").querySelectorAll("button[data-create-grade]").forEach((button) => {
    button.addEventListener("click", () => {
      qs("createReference").value = button.dataset.createGrade;
      qs("createReference").dispatchEvent(new Event("change", { bubbles: true }));
    });
  });
  ["labelServiceChecklist", "createServiceChecklist"].forEach((id) => {
    qs(id).addEventListener("change", () => { renderObservationPreviews(); renderOperationalDashboard(); });
  });
  qs("openCreateOs").addEventListener("click", openCreateOs);
  qs("closeCreateOs").addEventListener("click", closeCreateOs);
  qs("cancelCreateOs").addEventListener("click", closeCreateOs);

  qs("technicianGrid").querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      state.createOs.technician = button.dataset.technician;
      qs("technicianGrid").querySelectorAll("button").forEach((item) => item.classList.toggle("active", item === button));
      qs("otherTechnician").classList.toggle("hidden", state.createOs.technician !== "Outro");
      if (state.createOs.technician === "Outro") qs("otherTechnician").focus();
      updateCreateOsState();
      renderObservationPreviews();
    });
  });
  qs("otherTechnician").addEventListener("input", () => { updateCreateOsState(); renderObservationPreviews(); });
  document.querySelectorAll("[data-create-type]").forEach((button) => {
    button.addEventListener("click", () => selectCreateEquipmentType(button.dataset.createType));
  });
  qs("changeCreateType").addEventListener("click", () => {
    state.createOs.choosingType = true;
    updateCreateEquipmentType();
    qs("createTypeGate").querySelector(`[data-create-type="${qs("createEquipmentType").value}"]`)?.focus();
  });
  qs("createModel").addEventListener("input", () => { state.createOs.autoModel = ""; updateCreateOsState(); });
  qs("createSerial").addEventListener("input", () => {
    updateCreateOsState();
    renderObservationPreviews();
    scheduleSerialOsLookup();
  });

  qs("searchProducts").addEventListener("click", async () => {
    const button = qs("searchProducts");
    if (button.disabled) return;
    const term = qs("productSearch").value.trim();
    qs("productResults").innerHTML = "<p>Buscando produtos...</p>";
    setLoadingContent(qs("productResults").firstElementChild, "Buscando produtos...", true);
    setButtonBusy(button, true, "Buscando...");
    try {
      const data = await api("/api/products", { term });
      renderProductResults(data.produtos || []);
    } catch (err) {
      qs("productResults").innerHTML = `<p>${escapeHtml(err.message)}</p>`;
    } finally {
      setButtonBusy(button, false);
    }
  });
  qs("productSearch").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      qs("searchProducts").click();
    }
  });

  if (isWindowsPreview) {
    qs("refreshOsVerification").addEventListener("click", refreshOsVerification);
    qs("toggleConfigEditor").addEventListener("click", () => {
      qs("configInlineEditor").classList.toggle("hidden");
    });
    qs("applyConfigEditor").addEventListener("click", async () => {
      const info = {
        ...(state.hostInfo || state.info),
        cpu: qs("configCpu").value.trim(),
        disco: normalizeStorage(qs("configDisk").value),
        ram: qs("configRam").value.trim(),
        gpu: qs("configGpu").value.trim(),
      };
      const data = await api("/api/info", { info, equipmentType: qs("createEquipmentType").value });
      applyState(data);
      qs("configInlineEditor").classList.add("hidden");
      setStatus("Configuração atualizada para o cadastro do rastreador.", "ok");
    });
    qs("read3uTools").addEventListener("click", async () => {
      const button = qs("read3uTools");
      qs("createOsStatus").textContent = "Consultando o 3uTools deste computador...";
      try {
        const device = await import3uToolsDevice(button);
        state.createOs.typeManuallySelected = true;
        qs("createEquipmentType").value = "Celular";
        qs("createModel").value = device.modelo || "";
        qs("createSerial").value = device.serial || "";
        qs("createImei").value = device.imei || "";
        qs("createStorage").value = device.armazenamento || "";
        qs("createRam").value = device.ram || "";
        qs("createBattery").value = device.bateria || "";
        qs("createCycles").value = Number(device.ciclos) > 0 ? String(device.ciclos) : "";
        scheduleSerialOsLookup();
        qs("productSearch").value = device.modelo || "iPhone";
        updateCreateEquipmentType();
        qs("createOsStatus").textContent = `${device.modelo} lido. Buscando o produto correspondente...`;
        qs("searchProducts").click();
      } catch (error) {
        qs("createOsStatus").textContent = error.message;
      }
    });
  }

  qs("createOsForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const gradeError = window.CAIJ_OBSERVATION.validateGradeDetail(qs("createReference").value, qs("createObservation").value);
    if (gradeError) { qs("createOsStatus").textContent = gradeError; qs("createObservation").focus(); return; }
    if (["searching", "choose"].includes(state.serialOsLookup.status) && state.serialOsLookup.serial === currentLookupSerial()) {
      return setStatus("Confira primeiro o rastreador encontrado para esta serial.", "warn");
    }
    const createButton = qs("submitCreateOs");
    if (createButton.disabled) return;
    const technician = state.createOs.technician === "Outro"
      ? qs("otherTechnician").value.trim()
      : state.createOs.technician;
    const body = {
      tecnico: technician,
      serial: qs("createSerial").value.trim(),
      referencia: qs("createReference").value,
      observacao: observationText("createServiceChecklist", "createObservation"),
      detalheGrade: qs("createObservation").value.trim(),
      produto: state.createOs.product,
      servicos: [],
      info: createInfoFromForm(),
      equipmentType: qs("createEquipmentType").value,
      device3u: qs("createEquipmentType").value === "Celular" ? state.device3u : null,
    };
    const labelContext = labelContextFromCreate(body);
    body.info = labelContext.info;
    body.equipmentType = labelContext.equipmentType;
    if (body.equipmentType !== "Celular") body.device3u = null;
    setButtonBusy(createButton, true, "Criando rastreador...");
    setLoadingContent(qs("createOsStatus"), "Criando rastreador no AlterTag...", true);
    try {
      const data = await api("/api/create-os", body);
      state.osCreatedInSession = true;
      const preparedState = await api("/api/info", labelContext);
      applyState(preparedState || data.state || {});
      applyGradeFromReference(body.referencia);
      qs("obs").value = qs("createObservation").value.trim();
      const createdServices = new Set(checkedServices("createServiceChecklist"));
      qs("labelServiceChecklist").querySelectorAll('input[type="checkbox"]').forEach((input) => {
        input.checked = createdServices.has(input.value);
      });
      renderObservationPreviews();
      renderOperationalDashboard();
      closeCreateOs();
      showOsAlert(data, true);
      setStatus(`Rastreador ${data.osCriada} criado com sucesso.`, "ok");
      void refreshOsVerification();
    } catch (err) {
      updateCreateOsState();
      qs("createOsStatus").textContent = err.message;
    } finally {
      setButtonBusy(createButton, false);
      qs("createOsStatus").classList.remove("has-bars-spinner");
      qs("createOsStatus").removeAttribute("aria-busy");
    }
  });

  qs("printBtn").addEventListener("click", async () => {
    if (["searching", "choose"].includes(state.serialOsLookup.status) && state.serialOsLookup.serial === currentLookupSerial()) {
      return setStatus("Escolha o rastreador correto antes de imprimir.", "warn");
    }
    const printButton = qs("printBtn");
    if (printButton.disabled || state.deviceReading !== 'ready') return;
    // Alerta antes de imprimir sem os testes confirmados para esta serial.
    if (["Notebook", "Desktop"].includes(state.equipmentType) && !state.printWithoutTestsAllowed && !testsDoneForCurrentDevice()) {
      qs("printWithoutTestsSerial").textContent = String(state.info.serial || "").trim() || "sem serial";
      qs("printWithoutTestsDialog").showModal();
      qs("printWithoutTestsGoTests").focus();
      return;
    }
    state.printWithoutTestsAllowed = false;
    const printedOs = Number(String(qs("printOsInput").value || "").replace(/\D/g, "") || osNumberFromInput());
    const body = {
      grade: gradeValue(),
      obs: observationText("labelServiceChecklist", "obs", true),
      syncObservation: observationText("labelServiceChecklist", "obs"),
      detalheGrade: qs("obs").value.trim(),
      includeOs: qs("includeOs").checked,
      osNumero: printedOs,
      info: state.info,
      equipmentType: state.equipmentType,
    };
    setButtonBusy(printButton, true, "Imprimindo etiqueta...");
    setPrintProgress("Conferindo dados da etiqueta...", "busy");
    setStatus("Conferindo dados da etiqueta...", "busy");
    try {
      if (!window.CAIJ_OBSERVATION.fitsLabel(body.obs)) {
        throw new Error("A observação ultrapassa o espaço da etiqueta: até 180 caracteres e 3 linhas. Resuma o texto antes de imprimir.");
      }
      if (window.CAIJ_OBSERVATION.requiresDetail(state.grade) && !qs("obs").value.trim()) {
        throw new Error(`Descreva os detalhes ou avarias da Grade ${state.grade} em Observações.`);
      }
      if (body.includeOs) {
        if (!printedOs) throw new Error("Informe um número de rastreador válido.");
        const formatted = `C${String(printedOs).padStart(6, "0")}`;
        qs("printOsInput").value = formatted;
        qs("osInput").value = formatted;
        setPrintProgress("Confirmando número do rastreador...", "busy");
        await persistEditedOs(printedOs);
      }
      setPrintProgress("Aguardando o servidor concluir o QR e confirmar o envio à fila de impressão...", "busy");
      setStatus("Aguardando confirmação do servidor. Não envie outra vez enquanto esta operação estiver em andamento.", "busy");
      const data = await api("/api/print", body);
      saveLastPrint({
        os: body.includeOs ? `C${String(printedOs).padStart(6, "0")}` : "Sem rastreador",
        modelo: body.info.modelo || defaultModelName,
        serial: body.info.serial || "",
        grade: body.grade,
        snapshot: { info: { ...body.info }, obs: body.obs, detalheGrade: body.detalheGrade, includeOs: body.includeOs, osNumero: printedOs },
        tipo: body.equipmentType,
        horario: new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
      });
      if (data.state) applyState(data.state);
      setPrintProgress("Servidor confirmou o envio à fila. Confira se a etiqueta saiu fisicamente.", "ok");
      showAppView("home");
      setStatus(data.syncWarning ? "Etiqueta enviada à fila de impressão. Confira a sincronização dos dados do rastreador." : "Etiqueta enviada à fila de impressão. Confira a saída física.", data.syncWarning ? "warn" : "ok");
    } catch (err) {
      setPrintProgress(`Impressão não confirmada: ${err.message}`, "warn");
      setStatus(err.message, "warn");
    } finally {
      setButtonBusy(printButton, false);
    }
  });
  qs("checkPrintConnections").addEventListener("click", checkPrintConnections);
  qs("printWithoutTestsGoTests").addEventListener("click", () => {
    qs("printWithoutTestsDialog").close();
    qs("openTests").click();
  });
  qs("printWithoutTestsCancel").addEventListener("click", () => qs("printWithoutTestsDialog").close());
  qs("printWithoutTestsConfirm").addEventListener("click", () => {
    qs("printWithoutTestsDialog").close();
    state.printWithoutTestsAllowed = true;
    qs("printBtn").click();
  });
  qs("fullscreenBtn").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        qs("fullscreenBtn").textContent = "Tela cheia";
      } else {
        await document.documentElement.requestFullscreen();
        qs("fullscreenBtn").textContent = "Sair da tela cheia";
      }
    } catch (_) {
      setStatus(isWindowsPreview ? "Use F11 para alternar a tela cheia." : "Use Control + Command + F para alternar a tela cheia.", "warn");
    }
  });

  qs("dismissOsAlert").addEventListener("click", closeOsAlert);
  qs("printCreatedOs").addEventListener("click", async () => {
    closeOsAlert();
    showAppView("labels");
    await refreshOsVerification();
    setStatus("Rastreador criado. Confira a prévia e imprima a etiqueta.", "ok");
  });
  qs("osAlert").addEventListener("click", (event) => {
    if (event.target === qs("osAlert")) closeOsAlert();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeOsAlert();
  });
}

function initializeAnimatedGradient() {
  const headers = [...document.querySelectorAll(".hero-strip, .page-intro")];
  headers.forEach((header) => {
    if (header.querySelector(":scope > .animated-gradient")) return;
    header.classList.add("has-animated-gradient");
    const gradient = document.createElement("div");
    gradient.className = "animated-gradient";
    gradient.setAttribute("aria-hidden", "true");
    header.appendChild(gradient);
  });
  window.CaijAnimatedGradient?.mount(headers);
}

function initializeTestChecklistUi() {
  qs("testEquipmentSerial").readOnly = !testsOnlyMode;
  try { localStorage.removeItem("caij:mac-tests-observation"); } catch (_) {}
}

initializeTestChecklistUi();
window.addEventListener("resize", syncTestsViewport);
applyPlatformUi();
initializeAnimatedGradient();
wireControls();
renderTests();
void loadTestRecords();
updatePrintOsAvailability();
updateSessionClock();
setInterval(updateSessionClock, 30000);
if (window.location.protocol === "file:") qs("brandLogo").src = "../caij-logo.png";
if (testsOnlyMode) {
  document.body.classList.add("tests-only");
  qs("closeTests").textContent = "Voltar ao InfoNotebook";
  showAppView("tests");
} else {
  loadState().then(async () => {
    if (isWindowsPreview) await refreshOsVerification();
    await watchOs();
  });
  setInterval(watchOs, 4000);
}
