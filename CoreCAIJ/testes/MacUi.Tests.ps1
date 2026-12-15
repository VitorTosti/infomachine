param(
    [string]$ServerPath = (Join-Path (Split-Path -Parent $PSScriptRoot) 'mac-ui/server.py'),
    [string]$IndexPath = (Join-Path (Split-Path -Parent $PSScriptRoot) 'mac-ui/index.html'),
    [string]$ScriptPath = (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'InfoNotebookMac.command'),
    [string]$CentralServerPath = (Join-Path (Split-Path -Parent $PSScriptRoot) 'ServidorImpressao.ps1')
)

$ErrorActionPreference = 'Stop'

function Assert-Equal {
    param([object]$Actual, [object]$Expected, [string]$Name)
    if ($Actual -ne $Expected) { throw "FAIL: $Name | esperado=[$Expected] atual=[$Actual]" }
}

function Assert-True {
    param([bool]$Condition, [string]$Name)
    if (-not $Condition) { throw "FAIL: $Name" }
}

Assert-True (Test-Path $ServerPath) 'servidor local da UI existe'
Assert-True (Test-Path $IndexPath) 'html da UI existe'
$indexText = Get-Content -Path $IndexPath -Raw -Encoding UTF8
Assert-True ($indexText -match '<option>GRADE C</option>') 'cadastro Mac oferece Grade C unica'
Assert-True ($indexText -notmatch 'GRADE C - PINTURA|data-paint|paintRow') 'interface Mac nao possui variacoes de Grade C'
Assert-True ((Get-Content -Path $ScriptPath -Raw -Encoding UTF8) -match 'launch_web_ui') 'launcher tenta abrir UI web'
Assert-True ((Get-Content -Path $ScriptPath -Raw -Encoding UTF8) -match 'launch_dialog_ui') 'launcher tem fallback grafico sem python'
Assert-True ((Get-Content -Path $ScriptPath -Raw -Encoding UTF8) -match 'dialog_set_os_manual') 'launcher tem acao grafica para OS manual'
Assert-True (-not ((Get-Content -Path $ScriptPath -Raw -Encoding UTF8) -match 'command -v python3')) 'launcher nao chama stub python3 do macOS'

$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) { $python = Get-Command python3 -ErrorAction SilentlyContinue }
if ($python) {
    $testCode = @'
import importlib.util
import pathlib
import sys
import tempfile
import time

server_path = pathlib.Path(sys.argv[1])
spec = importlib.util.spec_from_file_location("mac_ui_server", server_path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

info = {
    "modelo": "Apple MacBook Pro M1",
    "serial": "ABC1234567",
    "cpu": "Apple M1 Pro",
    "gpu": "Apple M1 Pro (Integrada)",
    "ram": "16GB Unificada",
    "disco": "512GB SSD - Apple Storage",
    "bateria": "91% (Normal)",
}

payload = mod.build_print_payload(info, 235, "C", "Pintura tampa", True)
assert payload["os"] == 235
assert payload["modelo"] == "Apple MacBook Pro M1"
assert payload["serial"] == "ABC1234567"
assert payload["cpu"] == "Apple M1"
assert payload["gpu"] == "Apple M1"
assert payload["ram"] == "16GB Unificada"
assert payload["disco"] == "512GB SSD"
assert payload["tipoEquipamento"] == "Notebook"
assert payload["fichaCpu"] == "Apple M1 Pro"
assert payload["fichaGpu"] == "Apple M1 Pro (Integrada)"
assert payload["fichaRam"] == "16GB Unificada"
assert payload["fichaDisco"] == "512GB SSD - Apple Storage"
assert payload["grade"] == "C"
assert payload["obs"] == "Pintura tampa"
assert mod.cpu_short("Intel(R) Core(TM) i5-8259U CPU") == "i5 8th"
assert mod.cpu_short("Intel(R) Core(TM) i5-1035G1 CPU") == "i5 10th"
assert mod.cpu_short("Intel(R) Core(TM) i7-1165G7 CPU") == "i7 11th"

assert mod.validate_print_request("A", "") == ""
assert mod.validate_print_request("B", "") != ""
assert mod.validate_print_request("C - PINTURA 2", "") != ""
assert mod.validate_print_request("C", "") != ""
assert mod.validate_print_request("T - TRIAGEM", "") == ""
assert mod.validate_print_request("T - TRIAGEM", "Triagem inicial") == ""
assert mod.normalize_server_url("192.168.15.11") == "http://192.168.15.11:9100"
assert mod.normalize_server_url("INFOCAIJ") == "http://INFOCAIJ:9100"
assert mod.format_os(1384) == "C001384"

with tempfile.TemporaryDirectory() as temp:
    root = pathlib.Path(temp)
    core = root / "CoreCAIJ"
    core.mkdir()
    runtime = root / "runtime.json"
    runtime.write_text('{"osNumero":1384,"info":{}}', encoding="utf-8")
    (core / "caij_os_counter.txt").write_text("1384", encoding="utf-8")
    (core / "caij_servidor_url.txt").write_text("http://127.0.0.1:9100", encoding="utf-8")
    app = mod.AppState(core, runtime)
    candidates = app.server_candidates()
    assert candidates[0] == "http://127.0.0.1:9100"
    assert "http://INFOCAIJ.local:9100" in candidates
    assert "http://INFOCAIJ:9100" in candidates
    assert "http://192.168.15.11:9100" in candidates
    replies = iter([
        {"ultimoConfirmado": 1383, "proximoDisponivel": 1384},
        {"ultimoConfirmado": 1384, "proximoDisponivel": 1385},
    ])
    app.request_server = lambda *args, **kwargs: next(replies)
    assert app.watch_os()["event"] is False
    event = app.watch_os()
    assert event["event"] is True
    assert event["osCriada"] == "C001384"
    assert event["proximaOs"] == "C001385"

    def fake_server(path, method="GET", payload=None, timeout=12):
        if path == "/buscar-opcoes-altertag":
            return {
                "status": "ok",
                "mensagem": "Produtos encontrados.",
                "fonte": "catalogo",
                "produtos": [{"idProduto": 74, "codigo": "T074", "descricao": "Apple MacBook Pro", "valor": "0.00"}],
            }
        if path == "/criar-os-altertag":
            assert payload["tecnico"] == "Vitor"
            assert payload["serial"] == "MAC123"
            assert payload["produtoCodigo"] == "T074"
            return {"status": "ok", "osNumero": 1385, "proximoDisponivel": 1386, "mensagem": "OS criada."}
        if path == "/imprimir":
            assert payload["os"] == 1385
            return {"status": "ok"}
        if path == "/sincronizar-rastreador":
            assert payload["osNumero"] == 1385
            return {"status": "ok", "rastreador": {"status": "updated"}}
        if path == "/status-os":
            return {"proximoDisponivel": 1386}
        if path == "/proxima-os":
            raise AssertionError("OS criada nao deve reservar outro numero antes da impressao")
        raise AssertionError(path)

    app.request_server = fake_server
    products = app.search_products("MacBook")
    assert products["ok"] is True
    assert products["produtos"][0]["codigo"] == "T074"
    created = app.create_os({
        "tecnico": "Vitor",
        "serial": "MAC123",
        "referencia": "GRADE T - TRIAGEM",
        "produto": products["produtos"][0],
        "observacao": "",
    })
    assert created["ok"] is True
    assert created["osCriada"] == "C001385"
    assert app.public_state()["osNumero"] == 1385
    assert app.public_state()["pendingCreatedOs"] == 1385
    printed = app.print_label({"grade": "T - TRIAGEM", "obs": "", "includeOs": True, "info": info})
    assert printed["ok"] is True
    deadline = time.time() + 1
    while app.public_state()["osNumero"] != 1386 and time.time() < deadline:
        time.sleep(0.01)
    assert app.public_state()["osNumero"] == 1386
    assert app.public_state()["pendingCreatedOs"] == 0

    app.set_os_number(1221, manual=True)
    assert app.public_state()["manualOsSet"] is True
    def fake_existing_os_server(path, method="GET", payload=None, timeout=12):
        if path == "/imprimir":
            assert payload["os"] == 1221
            return {
                "status": "ok",
                "mensagem": "Impresso com sucesso e rastreador atualizado.",
                "rastreador": {"status": "updated", "os": "C001221"},
            }
        if path == "/sincronizar-rastreador":
            assert payload["osNumero"] == 1221
            assert payload["grade"] == "B"
            assert payload["observacao"] == "TESTES: OK"
            return {"status": "ok", "rastreador": {"status": "updated"}}
        if path == "/status-os":
            return {"proximoDisponivel": 1386}
        if path == "/proxima-os":
            raise AssertionError("OS existente digitada manualmente nao pode reservar outro numero")
        raise AssertionError(path)
    app.request_server = fake_existing_os_server
    reprinted = app.print_label({"grade": "B", "obs": "TESTES: OK", "includeOs": True, "info": info})
    assert reprinted["ok"] is True
    assert reprinted["tracker"]["status"] == "updated"
    assert reprinted["syncWarning"] is False
    assert app.public_state()["manualOsSet"] is False
print("OK: python mac-ui helpers")
'@

    $tmp = Join-Path (Split-Path -Parent $PSScriptRoot) '.caij_mac_ui_test.py'
    Set-Content -Path $tmp -Value $testCode -Encoding UTF8
    try {
        & $python.Source $tmp $ServerPath
        if ($LASTEXITCODE -ne 0) { throw "FAIL: python mac-ui helpers" }
    } finally {
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
}

$indexText = Get-Content -LiteralPath $IndexPath -Raw -Encoding UTF8
$serverText = Get-Content -LiteralPath $ServerPath -Raw -Encoding UTF8
$appText = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $ServerPath) 'app.js') -Raw -Encoding UTF8
$portableText = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $ServerPath) 'portable.js') -Raw -Encoding UTF8
$runtimeLoaderText = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $ServerPath) 'runtime-loader.js') -Raw -Encoding UTF8
$styleText = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $ServerPath) 'style.css') -Raw -Encoding UTF8
$commandText = Get-Content -LiteralPath $ScriptPath -Raw -Encoding UTF8
$centralServerText = Get-Content -LiteralPath $CentralServerPath -Raw -Encoding UTF8
$macPowerShellText = Get-Content -LiteralPath (Join-Path (Split-Path -Parent $PSScriptRoot) 'InfoNotebookMac.ps1') -Raw -Encoding UTF8
Assert-True ($indexText -match 'data-grade="D"') 'interface web oferece Grade D'
Assert-True ($indexText -notmatch 'data-grade="T"|<option>GRADE T') 'triagem nao aparece nas opcoes novas'
Assert-True ($indexText -match '<span>Grade D</span>') 'Grade D possui rotulo proprio'
Assert-True ($serverText -match '"/status-os-local"') 'servidor Mac acompanha OS em tempo real'
Assert-True ($serverText -match '"/api/os-watch"') 'servidor Mac expoe consulta de alerta'
Assert-True ($serverText -match '"/api/products"') 'servidor Mac expoe busca de produtos'
Assert-True ($serverText -match '"/api/create-os"') 'servidor Mac expoe criacao de OS'
Assert-True ($serverText -match 'subprocess\.Popen[\s\S]*osascript') 'alerta Mac usa dialogo nativo em primeiro plano'
Assert-True ($serverText -match 'target=monitor_os') 'monitor de OS roda independente da aba do navegador'
Assert-True ($appText -match 'setInterval\(watchOs,\s*4000\)') 'interface consulta novas OS periodicamente'
Assert-True ($appText -match 'testsOnlyMode[\s\S]*showAppView\("tests"\)') 'central abre diretamente como pagina no modo independente'
Assert-True ($appText -match 'window\.location\.protocol\s*===\s*"file:"\s*&&\s*!window\.CAIJ_NATIVE_RUNTIME') 'arquivo local sem dados abre somente a central de testes'
Assert-True ($indexText -match 'src="caij-runtime\.js"[\s\S]*src="portable\.js"[\s\S]*src="app\.js"') 'interface carrega runtime portatil antes do aplicativo'
Assert-True ($portableText -match 'window\.CAIJ_PORTABLE_API\s*=\s*portableApi') 'modo portatil fornece API local no navegador'
Assert-True ($runtimeLoaderText -match 'window\.location\.hash[\s\S]*TextDecoder\("utf-8"\)[\s\S]*CAIJ_NATIVE_RUNTIME') 'interface recebe os dados do Mac sem gravar no servidor'
Assert-True ($portableText -match 'window\.location\.origin') 'interface hospedada usa o proprio servidor como primeira opcao'
Assert-True ($portableText -match 'INFOCAIJ\.local:9100[\s\S]*INFOCAIJ:9100[\s\S]*192\.168\.15\.11:9100') 'modo portatil possui contingencias de servidor'
Assert-True ($portableText -match '"/buscar-opcoes-altertag"') 'modo portatil busca produtos no servidor CAIJ'
Assert-True ($portableText -match '"/criar-os-altertag"') 'modo portatil cadastra OS pelo servidor CAIJ'
Assert-True ($portableText -match 'async function\s+printOnce[\s\S]*\$\{base\}/imprimir') 'modo portatil envia uma unica requisicao de etiqueta ao servidor CAIJ'
Assert-True ($centralServerText -match 'Access-Control-Allow-Origin') 'servidor permite acesso da interface portatil do Safari'
Assert-True ($centralServerText -match '\$metodo -eq ''OPTIONS''') 'servidor responde preflight da interface portatil'
Assert-True ($centralServerText -match '\$rota -match ''\^/mac') 'servidor publica a interface Mac na rede local'
Assert-True ($appText -match 'function\s+closeTestsPanel[\s\S]*document\.title\s*=\s*"CAIJ_TESTES_CONCLUIDOS"') 'central avisa ao launcher quando o tecnico volta ao app'
Assert-True ($appText -match 'closeTests.*textContent\s*=\s*"Voltar ao InfoNotebook"') 'central independente possui retorno explicito ao aplicativo'
Assert-True ($appText -match 'showOsAlert') 'interface mostra alerta visual de nova OS'
Assert-True ($indexText -match 'id="openCreateOs"') 'interface Mac oferece cadastro de OS'
Assert-True ($indexText -match 'id="openTests"') 'interface Mac oferece central de testes'
Assert-True ($indexText -match 'id="printOsInput"[\s\S]*id="toggleLabelEditor"[\s\S]*id="labelEditForm"') 'pagina de etiqueta permite alterar OS e dados manualmente'
Assert-True ($appText -match 'labelEditForm[\s\S]*api\("/api/info"[\s\S]*renderPreview\(\)') 'dados manuais sao aplicados na previa antes da impressao'
Assert-True ($indexText -match 'id="refreshReading"[\s\S]*id="copyDeviceInfo"[\s\S]*id="sessionClock"') 'faixa superior oferece acoes uteis sem repetir a ficha tecnica'
Assert-True ($indexText -notmatch 'id="newMachine"|Nova máquina') 'faixa superior nao oferece acao redundante de nova maquina'
Assert-True (($indexText -match 'id="testRail"') -and ($appText -match 'function\s+renderTestRail')) 'central lista os testes em painel lateral sempre visivel'
Assert-True ($appText -match 'requestUserMediaWithStartupRetry\(\{ video: true') 'camera usa captura local segura do navegador'
Assert-True ($indexText -match 'id="cameraPermissionDialog"[\s\S]*id="cancelCameraPermission"[\s\S]*id="confirmCameraPermission"') 'camera possui confirmacao visual propria antes do acesso'
Assert-True ($appText -match 'confirmCameraTestPermission\(\)[\s\S]*requestUserMediaWithStartupRetry\(\{ video: true') 'camera pede confirmacao visual antes de acessar o dispositivo'
Assert-True ($appText -match 'function\s+requestUserMediaWithStartupRetry[\s\S]*attempts\s*=\s*isWindowsPreview\s*\?\s*3\s*:\s*1[\s\S]*setTimeout\(resolve, 450 \* \(attempt \+ 1\)\)') 'Windows repete automaticamente a captura durante a liberacao inicial'
Assert-True ($appText -match 'requestUserMediaWithStartupRetry\(\{ video: true, audio: false \}\)[\s\S]*requestUserMediaWithStartupRetry\(\{ audio: true, video: false \}\)') 'camera e microfone usam a tolerancia de inicializacao'
Assert-True ($indexText.Contains('Após autorizar, confira a imagem e registre o resultado no checklist.')) 'permissao da camera orienta o registro do resultado sem substituir a confirmacao final'
Assert-True ($styleText -match '\.media-permission-dialog\s*\{[\s\S]*position:\s*fixed;[\s\S]*inset:\s*0;[\s\S]*margin:\s*auto;') 'confirmacao da camera permanece centralizada na tela'
Assert-True ($appText -match 'requestUserMediaWithStartupRetry\(\{ audio: true') 'microfone usa captura local segura do navegador'
Assert-True ($appText -match 'navigator\.mediaDevices\s*&&\s*typeof navigator\.mediaDevices\.getUserMedia') 'camera trata Safari sem mediaDevices sem erro undefined'
Assert-True ($appText -match 'function\s+openKeyboardTest') 'teclado possui mapa interativo local'
Assert-True ($appText -match '"ESC","F1","F2","F3","F4","F5","F6"[\s\S]*"F12"') 'mapa do teclado inclui Esc e F1 ate F12'
$macRowsMatch = [regex]::Match($appText, 'const macKeyboardRows = \[(?<rows>[\s\S]*?)\n\s*\];')
$macRowCount = @($macRowsMatch.Groups['rows'].Value -split "`r?`n" | Where-Object { $_ -match '^\s+\[' }).Count
Assert-True ($macRowsMatch.Success -and $macRowCount -eq 5) 'teclado do Mac possui exatamente cinco linhas fixas'
Assert-True ($styleText -match '\.keyboard-row\s*\{[\s\S]*min-width:\s*760px') 'linhas do teclado preservam a disposicao em telas estreitas'
Assert-True ($appText -match 'Quote:\s*"''"[\s\S]*Slash:\s*"/"') 'pontuacao usa codigo fisico para apostrofo e barra'
Assert-True ($appText -match 'event\.preventDefault\(\)[\s\S]*event\.stopPropagation\(\)') 'Esc nao fecha o teste durante a validacao do teclado'
Assert-True ($appText -match 'addEventListener\("keydown", state\.keyboardHandler, true\)[\s\S]*addEventListener\("keyup", state\.keyboardHandler, true\)') 'teclado diferencia tecla pressionada de tecla confirmada'
Assert-True ($appText -match 'key === "F11"[\s\S]*data-manual-confirm="true"') 'F11 do Mac pode ser confirmado sem acionar o controle de tela do sistema'
Assert-True ($appText -match 'querySelectorAll\(''kbd\[data-manual-confirm="true"\]''\)[\s\S]*item\.addEventListener\("click", \(\) => confirmKey\(item\.dataset\.key, true\)\)') 'clique nas teclas de confirmacao manual registra a tecla correspondente'
Assert-True ($appText -match 'Se F11 controlar a tela do Mac, clique em F11 no mapa') 'teste explica a alternativa segura para o F11'
Assert-True ($styleText -match '\.keyboard-map kbd\.manual-confirm[\s\S]*cursor:\s*pointer') 'F11 manual possui aparencia interativa'
Assert-True ($appText -match 'use Fn \+ F1') 'teste orienta o uso de Fn nas teclas de funcao do Mac'
Assert-True ($styleText -match '#testsView #testPanel \{ container: test-panel / inline-size; \}[\s\S]*@container test-panel \(max-width: 760px\)[\s\S]*\.hardware-check-item \{ grid-template-columns: minmax\(0, 1fr\);') 'checklist empilha conforme a largura do painel, nao da janela (notebook com menu lateral)'
Assert-True ($styleText -match '@media \(max-height: 820px\) \{[\s\S]*#testsView #testPanel:not\(:has\(\.keyboard-map\)\) \{ display: block; position: relative; overflow-y: auto; \}[\s\S]*\.hardware-checklist \{ max-height: none; overflow: visible; \}') 'em tela baixa o painel rola inteiro em vez de espremer o teste entre duas rolagens'
$previewLauncherText = Get-Content -Raw -Encoding UTF8 (Join-Path (Split-Path -Parent $PSScriptRoot) 'InfoNotebookWindowsPreview.ps1')
Assert-True ($previewLauncherText -match "'/aesthetic-reference/thinkpad-e14/bottom\.jpg'") 'o app do pendrive serve a referencia simulada da base inferior'
Assert-True ($centralServerText -match "'/mac/aesthetic-triage\.js'") 'NAS serve o script da avaliacao estetica'
Assert-True ($centralServerText -match "'/mac/keyboard-layout\.css'") 'NAS serve o CSS do teclado'
Assert-True ($centralServerText -match 'aesthetic-reference/thinkpad-e14/\(lid\|display') 'NAS serve as fotos reais do E14'
Assert-True ($centralServerText -match 'deck-detail\|bottom\|hinges') 'NAS serve a referencia simulada da base inferior'
Assert-True ($indexText -match 'id="openMenu"[\s\S]*?id="openTests"[\s\S]*?id="openAesthetic"[\s\S]*?id="openCreateOs"[\s\S]*?id="openLabels"[\s\S]*?</nav>') 'menu segue a ordem Menu, Testes, Avaliacao estetica, Cadastrar rastreador, Etiquetas'
Assert-True ($indexText -match 'id="aestheticView"[\s\S]{0,120}id="aestheticTriage"') 'avaliacao estetica tem pagina propria'
Assert-True (-not ($indexText -match 'id="testsView"[\s\S]*id="aestheticTriage"')) 'avaliacao estetica nao divide a tela dos testes'
Assert-True ($appText -match 'aesthetic: "aestheticView"') 'showAppView conhece a pagina da avaliacao estetica'
Assert-True ($appText -match 'onConfirmed: \(record\) => \{[\s\S]{0,160}applyAestheticGrade\(status\.grade\);\s*openCreateOs\(\);') 'grade confirmada vai para cadastro e etiqueta e segue para o cadastro'
Assert-True ($appText -match 'function applyAestheticGrade\(grade\) \{[\s\S]{0,120}qs\("createReference"\)\.value = `GRADE \$\{grade\}`;\s*applyGradeFromReference') 'grade estetica preenche referencia do cadastro e grade da etiqueta'
Assert-True ($appText -match '!state\.printWithoutTestsAllowed && !testsDoneForCurrentDevice\(\)[\s\S]{0,200}printWithoutTestsDialog"\)\.showModal\(\)') 'imprimir etiqueta sem testes confirmados mostra alerta'
Assert-True ($indexText -match 'id="printWithoutTestsDialog"[\s\S]*id="printWithoutTestsGoTests"') 'alerta oferece ir aos testes'
Assert-True (([regex]::Matches($appText, 'const validation = testValidation\(data\);')).Count -eq 2) 'tela e botao de confirmacao usam a mesma validacao com a regra estetica'
Assert-True (-not ($appText -match 'function testValidation\(data\) \{[^}]*aestheticState')) 'relatorio dos testes nao depende mais da avaliacao estetica, que vem depois'
Assert-True ($appText -match 'IntlRo:\s*isWindowsPreview \? "INTLRO" : "/"') 'tecla ? / ° (IntlRo) usa o mapa INTLRO em qualquer notebook Windows, nao so no E14'
Assert-True ($appText -match 'isWindowsPreview && \(\["Fn", "FnLock"\]\.includes\(event\.key\) \|\| event\.code === "Fn" \|\| \(event\.key === "Unidentified" && !event\.code\)\)\) return "FN"') 'Fn enviado como Unidentified sem codigo fisico e reconhecido como Fn'
Assert-True ($appText -match 'function\s+openScreenTest') 'tela possui teste dedicado de cores'
Assert-True ($appText -match 'function\s+openTrackpadTest') 'trackpad mede movimento clique e rolagem'
Assert-True ($indexText -match 'id="activeTestBody"[\s\S]*id="testActionBar"[\s\S]*id="skipActiveTest"[\s\S]*id="failAndNextTest"[\s\S]*id="passAndNextTest"') 'teste aberto oferece navegacao sequencial em barra fixa abaixo da area interativa'
Assert-True ($appText -match 'const testSequence\s*=\s*\["camera",\s*"keyboard",\s*"audio",\s*"screen",\s*"trackpad",\s*"usb",\s*"charger",\s*"network",\s*"hdmi"\]') 'navegacao inclui testes de conectores na sequencia'
Assert-True ($appText -match 'function\s+completeActiveTest[\s\S]*testBlockers\(currentTest\)[\s\S]*await openTest\(nextTest\)') 'avanco exige checklist sem pendencias e abre o proximo teste'
Assert-True ($appText -match 'Aprovar tudo e revisar[\s\S]*openReview\(\)') 'ultimo teste leva a revisao antes da confirmacao final'
Assert-True ($styleText -match '#testsView \.tests-card\s*\{[^}]*grid-template-rows:\s*auto minmax\(0,\s*1fr\) auto') 'central ocupa a janela com cabecalho, corpo e barra de acao fixos'
Assert-True ($appText -match 'const testLabels\s*=\s*\{[\s\S]*camera:\s*"Câmera"[\s\S]*keyboard:\s*"Teclado"[\s\S]*audio:\s*"Som"[\s\S]*screen:\s*"Tela"[\s\S]*trackpad:\s*"Trackpad"') 'resumo possui rotulo para cada teste realizado'
Assert-True ($appText.Contains('window.CAIJ_TEST_CHECKLIST.buildReport(state.testSignature)')) 'relatorio confirmado inclui resultados detalhados e responsavel'
Assert-True ($appText -match 'return `TESTES: \$\{testsOverall\(\)\}`') 'etiqueta recebe somente o resultado compacto dos testes'
Assert-True ($appText -match 'function\s+syncCompletedTestsToRecord[\s\S]*renderObservationPreviews\(\)') 'resultado final entra automaticamente no registro sem alterar observacoes manuais'
Assert-True ($indexText -match 'id="createServiceChecklist"[\s\S]*id="createObservation"[\s\S]*id="createObservationPreview"') 'cadastro mostra checklist, observacoes livres e pre-visualizacao'
Assert-True ($indexText -match 'id="labelServiceChecklist"[\s\S]*id="obs"[\s\S]*id="labelObservationPreview"') 'etiqueta mostra checklist, observacoes livres e resumo imprimivel'
Assert-True ($appText -match 'if \(testsOnlyMode\)[\s\S]*copyText\(report\)[\s\S]*caij:mac-tests-observation') 'central independente prepara a observacao para o app nativo ao finalizar'
Assert-True ($indexText -match 'id="testsActionStatus"') 'central confirma visualmente a inclusao da observacao'
Assert-True ($indexText -match 'id="finishTests">Concluir e avaliar estética →</button>') 'central leva a avaliacao estetica quando todos os testes terminam'
Assert-True ($indexText -notmatch 'id="addTestsToObs"|Adicionar a observa') 'central nao exige inclusao manual nas observacoes'
Assert-True ($styleText -match '#testRail li\[data-state=passed\]') 'central diferencia visualmente teste aprovado'
Assert-True ($styleText -match '#testRail li\[data-state=failed\]') 'central diferencia visualmente teste reprovado'
Assert-True ($styleText -match '@media \(max-width: 1000px\) \{\s*#testsView \.tests-body[\s\S]*?#testRail \{ display: flex;[^}]*overflow-x:\s*auto') 'lista de testes vira faixa horizontal em janela estreita'
Assert-True ($styleText -match '@media \(max-width: 560px\)') 'central se adapta a janela estreita'
Assert-True ($indexText -match 'class="device-table-wrap"') 'leitura do Mac possui area para tabela tecnica'
Assert-True ($appText -match '<table class="device-table">') 'leitura do Mac renderiza tabela tecnica'
Assert-True ($appText -match '<th>Informação</th><th>Valor detectado</th>') 'tabela tecnica possui cabecalhos claros'
Assert-True ($styleText -match '\.device-table\s*\{') 'tabela tecnica possui estilo dedicado'
Assert-True ($indexText -match 'data-technician="Vitor"[\s\S]*data-technician="Outro"') 'cadastro exige identificacao do tecnico'
Assert-True ($appText -match 'api\("/api/create-os"') 'interface envia cadastro ao backend local'
Assert-True ($appText -match 'function\s+sortProductsWithTFirst') 'busca possui ordenacao dedicada de produtos'
Assert-True ($appText -match 'leftIsT\s*=\s*/\^T\\d/[\s\S]*return leftIsT \? -1 : 1') 'codigos T aparecem antes das demais familias'
Assert-True ($appText -match 'localeCompare\(rightCode,\s*"pt-BR",\s*\{ numeric: true') 'codigos T sao ordenados numericamente'
Assert-True ($serverText -match 'FALLBACK_SERVER_LOCAL\s*=\s*"http://INFOCAIJ\.local:9100"') 'Mac tenta nome mDNS do servidor'
Assert-True ($serverText -match 'FALLBACK_SERVER_IP\s*=\s*"http://192\.168\.15\.11:9100"') 'Mac preserva IP atual como contingencia'
Assert-True ($serverText -match 'def server_candidates') 'Mac monta lista de servidores alternativos'
Assert-True ($serverText -match 'socket\.getaddrinfo') 'Mac ignora nomes que nao resolvem antes do envio'
Assert-True ($commandText -match 'check_os_alert') 'fallback nativo acompanha novas OS'
Assert-True ($commandText -match 'start_native_os_monitor') 'fallback nativo monitora OS em segundo plano'
Assert-True ($commandText -match 'check_internet_connection\(\)') 'Mac possui verificacao dedicada de internet'
Assert-True ($commandText -match 'captive\.apple\.com/hotspot-detect\.html') 'verificacao usa endpoint de conectividade da Apple'
Assert-True ($commandText -match 'cloudflare\.com/cdn-cgi/trace') 'verificacao possui segundo endpoint independente'
Assert-True ($commandText -match 'curl -fsS --connect-timeout 1 --max-time 3') 'verificacao de internet possui limite curto'
Assert-True ($commandText -match 'dialog_message "Mac sem internet"') 'Mac alerta claramente quando esta offline'
Assert-True ($commandText -match 'warn_if_no_internet \|\| true[\s\S]*collect_info') 'alerta nao impede a abertura nem a coleta do aplicativo'
Assert-True ($commandText -match 'dialog_create_os') 'fallback nativo permite cadastrar OS'
Assert-True ($commandText -match 'clipboard_tests_observation[\s\S]*pbpaste') 'fallback nativo recupera o resultado copiado dos testes'
Assert-True ($commandText -match 'dialog_input "Observacao" "\$suggested_obs"') 'cadastro nativo sugere o resultado dos testes na observacao'
Assert-True ($commandText -notmatch 'Testes do Mac\|Cadastrar OS\|Imprimir etiqueta\|Editar dados\|Definir OS manual') 'menu principal nativo nao exibe definicao manual de OS'
Assert-True ($commandText -match 'action="\$\(dialog_choose "\$preview"') 'impressao nativa abre resumo interativo'
Assert-True ($commandText -match 'RESUMO DA ETIQUETA[\s\S]*Modelo:[\s\S]*Serial:[\s\S]*CPU:[\s\S]*RAM:[\s\S]*Armazenamento:[\s\S]*GPU:[\s\S]*Bateria:[\s\S]*Ciclos:') 'resumo nativo mostra dados curtos e ciclos separados'
Assert-True ($commandText -match 'Armazenamento: \$\(disk_short "\$DISK"\)') 'resumos nativos mostram somente capacidade e tipo do disco'
Assert-True ($commandText -match 'OS atual: \$\(format_os "\$OS_NUMBER"\)\|Grade: \$grade\|Observacao: \$obs_option\|Incluir OS: \$include_label\|IMPRIMIR ETIQUETA') 'resumo nativo oferece campos clicaveis'
Assert-True ($commandText -match 'dialog_set_os_manual "sim"[\s\S]*skip_reserve="sim"') 'OS escolhida no resumo nao e substituida pela reserva automatica'
Assert-True ($commandText -notmatch 'Selecione o tipo de pintura') 'impressao nativa usa Grade C unica'
Assert-True ($commandText -match '"Testes do Mac"\)\s*open_native_tests') 'fallback mantem o processo vivo ao abrir a central de testes'
Assert-True ($commandText -match 'tests_file="\$CORE/mac-ui/index\.html"') 'fallback usa a interface presente em todas as instalacoes'
Assert-True ($commandText -match 'Arquivos de teste ausentes[\s\S]*copia local do InfoNotebook esta incompleta') 'launcher diferencia arquivos locais ausentes'
Assert-True ($commandText -match 'Servidor local indisponivel[\s\S]*camera e microfone com seguranca') 'launcher diferencia runtime local indisponivel'
Assert-True ($commandText -match 'open -a Safari "\$tests_url"') 'fallback abre os testes locais no Safari'
Assert-True ($commandText -match 'tests_url="http://127\.0\.0\.1:\$port/\?tests=1&app=\$cache_key"') 'testes nativos usam origem local segura para camera e microfone'
Assert-True ($commandText -notmatch 'tests_url="file://\$tests_file\?tests=1"') 'testes nativos nao usam mais origem file insegura'
Assert-True ($commandText -match 'write_portable_runtime_data') 'launcher gera dados para a interface portatil'
Assert-True ($commandText -match 'launch_portable_web_ui[\s\S]*portable\.js') 'launcher abre interface completa sem depender de Python'
Assert-True ($commandText -match 'ui_url="file://\$ui_file\?app=\$cache_key"[\s\S]*ui_url="\$\{ui_url// /%20\}"[\s\S]*open -a Safari "\$ui_url"') 'launcher abre caminho de pendrive com espacos e evita cache no Safari'
Assert-True ($commandText -match 'launch_local_static_ui[\s\S]*http://127\.0\.0\.1:\$port/') 'launcher oferece origem local segura para camera e microfone'
Assert-True ($commandText -match 'if CAIJ_MAC_HOSTED_ONLY=1 launch_portable_web_ui; then[\s\S]*if launch_web_ui; then[\s\S]*if launch_local_static_ui; then[\s\S]*if launch_portable_web_ui; then') 'interface hospedada atual tem prioridade e origens locais permanecem como fallback'
Assert-True ($appText -match '!window\.isSecureContext[\s\S]*Abra o InfoNotebook pelo inicializador deste computador') 'testes orientam a reabrir pelo inicializador quando camera e microfone nao podem ser acessados'
Assert-True ($commandText -match '! -w "\$DIR" \|\| ! -w "\$CORE"') 'launcher detecta pendrive somente leitura no macOS'
Assert-True ($commandText -match 'Library/Application Support/CAIJ/InfoNotebook') 'launcher usa copia local gravavel para pendrive NTFS'
Assert-True ($commandText -match 'exec /bin/zsh "\$UPDATE_ROOT/InfoNotebookMac\.command" --caij-after-update') 'launcher executa imediatamente a copia local atualizada'
Assert-True ($indexText -match 'id="internetBadge"[\s\S]*id="serverBadge"[\s\S]*id="versionBadge"') 'cabecalho mostra internet servidor e versao'
Assert-True ($indexText -match 'id="osInput"') 'OS pode ser editada diretamente no resumo'
Assert-True ($indexText -match 'id="brandLogo"[\s\S]*id="fullscreenBtn"') 'cabecalho mostra logo e controle de tela cheia'
Assert-True ($appText -match 'persistEditedOs') 'alteracao visual da OS e aplicada antes da impressao'
Assert-True ($appText -match 'osNumero:\s*printedOs[\s\S]*persistEditedOs\(printedOs\)') 'impressao envia e persiste exatamente a OS digitada na pagina de etiquetas'
Assert-True ($portableText -match 'if \(body\.includeOs && Number\(body\.osNumero\) > 0\)[\s\S]*manualOsSet = true') 'modo portatil preserva a OS explicita sem reservar outro numero'
Assert-True ($portableText -match 'if \(path === "/api/set-os"\)[\s\S]*manualOsSet = true') 'alteracao manual de OS e reconhecida tambem no Mac'
Assert-True ($serverText -match 'explicit_os = int\(request_data\.get\("osNumero"\) or 0\)[\s\S]*set_os_number\(explicit_os, manual=True\)') 'backend local usa a OS explicita recebida na impressao'
Assert-True ($appText -match 'document\.documentElement\.requestFullscreen') 'interface permite tela cheia por acao direta'
Assert-True ($commandText -match '\$server_url/mac/\?app=\$cache_key#runtime=\$runtime_token') 'launcher prefere interface hospedada no servidor CAIJ'
Assert-True ($commandText -match 'set bounds of front window to screenBounds') 'launcher amplia a janela do Safari ao abrir'
Assert-True ($appText -match 'function\s+openTestsPage[\s\S]*window\.isSecureContext[\s\S]*command:\s*"open-tests"') 'origem hospedada encaminha testes para a interface local segura'
Assert-True ($indexText -match 'class="app-view tests-page hidden" id="testsView"') 'testes possuem pagina propria dentro da interface'
Assert-True ($indexText -match 'class="app-view create-os-page hidden" id="createOsView"') 'cadastro de OS possui pagina propria dentro da interface'
Assert-True ($appText -match 'openTestsPage[\s\S]*showAppView\("tests"\)') 'origem segura abre a pagina de testes dentro da mesma interface'
Assert-True ($appText -match 'function\s+openCreateOs[\s\S]*showAppView\("createOs"\)') 'botao abre a pagina de cadastro dentro da mesma interface'
Assert-True ($indexText -notmatch 'id="testsDialog"|id="createOsDialog"') 'testes e cadastro nao usam mais pop-up'
Assert-True ($portableText -match '"/mac/comando"') 'interface envia comando nativo ao launcher Mac'
Assert-True ($centralServerText -match "'/mac/comando'") 'servidor encaminha comando da central de testes'
Assert-True ($commandText -match 'native_command[\s\S]*open_native_tests "hosted"') 'launcher abre testes locais quando solicitado pela interface'
Assert-True ($commandText -match 'tell application "Safari" to activate') 'fallback entrega o foco ao Safari sem dialogo sobreposto'
Assert-True ($commandText -match 'set miniaturized of front window to true') 'fallback recolhe a janela do InfoNotebook durante os testes'
Assert-True ($commandText -match 'CAIJ_TESTES_CONCLUIDOS[\s\S]*set miniaturized of front window to false[\s\S]*activate') 'fallback restaura o mesmo InfoNotebook ao concluir os testes'
Assert-True ($commandText -match 'Memoria: \$\{RAM:-Nao detectada\}') 'janela nativa mostra memoria diretamente'
Assert-True ($commandText -match 'Armazenamento: \$\(disk_short "\$DISK"\)') 'janela nativa mostra armazenamento resumido'
Assert-True ($commandText -match 'Bateria: \$battery_summary') 'janela nativa mostra bateria diretamente'
Assert-True ($commandText -match 'Ciclos: \$cycles_summary') 'janela nativa mostra ciclos diretamente'
Assert-True ($commandText -notmatch '"Ver tabela de informacoes\|Cadastrar OS') 'janela nativa nao depende de abrir navegador'
Assert-True ($commandText -match 'http://INFOCAIJ\.local:9100') 'fallback nativo tenta o nome mDNS do servidor'
Assert-True ($commandText -notmatch 'Grade T - Triagem\."') 'fallback nao exige observacoes para Grade T'
Assert-True ($commandText -match '"fichaCpu":"\$\(json_escape "\$CHIP"\)"') 'fallback envia CPU completa para ficha QR'
Assert-True ($commandText -match '"fichaGpu":"\$\(json_escape "\$GPU"\)"') 'fallback envia GPU completa para ficha QR'
Assert-True ($commandText -match '"fichaDisco":"\$\(json_escape "\$DISK"\)"') 'fallback envia disco completo para ficha QR'
Assert-True ($commandText -match 'chip_label="I\$\{match\[1\]\}"') 'fallback identifica Mac Intel pelo processador'
Assert-True ($commandText -match 'MODEL="\$MODEL_NAME"[\s\S]*MODEL="\$MODEL \$chip_label"') 'fallback exibe modelo amigavel com processador'
Assert-True ($commandText -match 'mac_model_year\(\)') 'fallback identifica o ano do modelo Mac'
Assert-True ($commandText -match 'MacBookPro15,2\) echo "2018"') 'fallback reconhece o MacBookPro15,2 como 2018'
Assert-True ($commandText -match 'sysctl -n machdep\.cpu\.brand_string') 'fallback consulta modelo completo da CPU Intel'
Assert-True ($commandText -match 'if \[\[ "\$CHIP" == Apple\* \]\]; then[\s\S]*?RAM="\$\{match\[1\]\}GB Unificada"[\s\S]*?else[\s\S]*?RAM="\$\{match\[1\]\}GB"') 'fallback usa memoria unificada somente em Apple Silicon'
Assert-True ($commandText -match 'ioreg -r -c AppleSmartBattery') 'fallback consulta bateria pelo ioreg'
Assert-True ($commandText -match 'StateOfHealth') 'fallback aceita saude direta informada pela bateria'
Assert-True ($commandText -match 'Cycle Count') 'fallback consulta ciclos no system_profiler'
Assert-True ($commandText -match 'CycleCount') 'fallback consulta ciclos no ioreg'
Assert-True ($commandText -match 'NominalChargeCapacity') 'fallback aceita capacidade nominal em Macs Intel'
Assert-True ($commandText -match 'if\s*\(n\s*>\s*max\)\s*max=n') 'fallback escolhe maior capacidade positiva repetida no ioreg'
Assert-True ($commandText -match 'battery-diagnostic\.txt') 'fallback salva diagnostico quando a bateria permanece indisponivel'
Assert-True ($commandText -match '\$bat_max" == <-> && "\$bat_max" -gt 0') 'fallback ignora capacidade maxima zerada'
Assert-True ($macPowerShellText -match 'function\s+Get-MacBatteryHealthFallback') 'PowerShell possui fallback de bateria do Mac'
Assert-True ($macPowerShellText -match 'function\s+Get-MacBatteryCycleCountFallback') 'PowerShell possui fallback dos ciclos da bateria do Mac'
Assert-True ($macPowerShellText -match 'StateOfHealth') 'PowerShell aceita saude direta informada pela bateria'
Assert-True ($macPowerShellText -match 'NominalChargeCapacity') 'PowerShell aceita capacidade nominal em Macs Intel'
Assert-True ($macPowerShellText -match 'function\s+Get-IoregPositiveValue') 'PowerShell percorre valores repetidos da bateria'
Assert-True ($macPowerShellText -match '\$maxCapacity\s+-le\s+0') 'PowerShell rejeita capacidade maxima zerada'
Assert-True ($macPowerShellText -match "\`$chip\s+-match\s+'\(\?i\)Apple\\s\+M'") 'PowerShell usa memoria unificada somente em Apple Silicon'

'OK: MacUi tests'
