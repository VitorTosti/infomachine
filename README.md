# InfoMachine

**App de bancada que guia a triagem de cada computador: lê o hardware, testa, avalia a aparência, cadastra e imprime a etiqueta.**

Feito para a CAIJ Informática, onde cerca de **100 máquinas por semana** passam por esse fluxo. Roda direto do pendrive, sem instalar nada, no Windows e no macOS.

> O projeto já se chamou InfoNotebook e CAIJ_Info. Alguns arquivos ainda usam esses nomes.

![Menu com os dados do equipamento e o andamento das cinco etapas](docs/imagens/painel.png)

<sub>Capturas da prévia com valores de exemplo.</sub>

---

## 1. Para que serve

Antes, preparar uma máquina exigia juntar informação de vários lugares: ler a configuração, conferir a serial, achar o rastreador e o produto no sistema, testar, descrever o estado e montar a etiqueta. Tudo à mão, o que deixava a bancada lenta e abria espaço para erros.

O InfoMachine junta tudo isso em uma tela só, na ordem certa.

## 2. Como funciona (as cinco etapas)

| Etapa | O que acontece |
|:--|:--|
| **1. Leitura** | O app lê modelo, serial, processador, memória, disco, placa de vídeo e bateria. Tudo pode ser corrigido à mão. Também lê iPhones pelo cabo USB. |
| **2. Testes** | Nove testes guiados: câmera, teclado, som, tela, touchpad, portas USB, carregador, rede/Wi-Fi e HDMI. Alguns são detectados sozinhos (USB, carregador, rede); o técnico confirma cada resultado. |
| **3. Avaliação estética** | O técnico avalia seis partes da máquina com fotos de referência e marca onde está cada detalhe. O app sugere a grade (A, B, C ou D) e o técnico confirma ou altera, com motivo. |
| **4. Cadastrar rastreador** | Cria o registro no sistema da empresa (ERP AlterTag) com produto, serial, grade e observações já preenchidas. |
| **5. Etiqueta** | Mostra a prévia da etiqueta térmica de 80 × 50 mm e imprime. Avisa se a máquina ainda não foi testada. |

<table>
  <tr>
    <td width="33%"><img src="docs/imagens/testes.png" alt="Teste de teclado com o mapa de teclas"></td>
    <td width="33%"><img src="docs/imagens/estetica.png" alt="Avaliação estética da tampa com foto de referência"></td>
    <td width="33%"><img src="docs/imagens/etiqueta.png" alt="Prévia da etiqueta 80 × 50 mm e opções de impressão"></td>
  </tr>
  <tr>
    <td align="center"><sub>Testes</sub></td>
    <td align="center"><sub>Avaliação estética</sub></td>
    <td align="center"><sub>Etiqueta</sub></td>
  </tr>
</table>

## 3. Tecnologias

| Parte | Tecnologia |
|:--|:--|
| Interface | HTML, CSS e JavaScript puro, sem framework (`CoreCAIJ/mac-ui/`) |
| Windows | PowerShell 5.1 abre a interface no Microsoft Edge (modo aplicativo) e lê o hardware pelo Windows (CIM/WMI) |
| macOS | Python 3 serve a mesma interface (`mac-ui/server.py`) |
| Servidor no NAS | PowerShell: impressão térmica, QR Code da ficha e distribuição de atualizações |
| Integrações | API do ERP AlterTag (VHSYS) e libimobiledevice para iPhone |
| Testes | Node.js, PowerShell e Python |

## 4. Como as partes se conectam

```mermaid
flowchart LR
    subgraph Bancada["Na bancada (pendrive)"]
        APP["InfoMachine<br/>interface web + leitura do hardware"]
    end
    subgraph Loja["Rede da empresa"]
        NAS["Servidor no NAS<br/>impressão, QR e atualizações"]
        IMP[("Impressora térmica")]
    end
    ERP["ERP AlterTag<br/>rastreadores e produtos"]

    APP -- "consulta e cadastro" --> ERP
    APP -- "pedido de impressão" --> NAS
    NAS --> IMP
    NAS -. "nova versão, conferida por SHA-256" .-> APP
```

## 5. Estrutura das pastas

```text
InfoNotebook.bat / .vbs      Abre o app no Windows (é o que o técnico clica)
InfoNotebookMac.command      Abre o app no macOS
TestarInterfaceWindows.bat   Abre só a prévia da interface, para desenvolvimento
CoreCAIJ/
  mac-ui/                    Interface (HTML, CSS, JS) usada no Windows e no macOS
  InfoNotebookWindowsPreview.ps1  Inicia a interface no Windows e lê o hardware
  AtualizarCAIJ.ps1          Atualiza o pendrive a partir do NAS
  PublicarAtualizacao.ps1    Gera o pacote de atualização conferido por SHA-256
  ServidorImpressao.ps1      Servidor do NAS (impressão, QR, atualizações)
  tools/                     Programas auxiliares (iPhone, teclado Lenovo)
  testes/                    Testes automáticos
docs/
  imagens/                   Capturas de tela
  planos/                    Planos e desenhos de funcionalidades
```

`CoreCAIJ/InfoNotebook.ps1` e `CoreCAIJ/TestarNotebook.ps1` são as versões antigas em Windows Forms, mantidas como reserva.

## 6. Como usar

**Na bancada:** conecte o pendrive e abra `InfoNotebook.bat`. O app confere se há versão nova no NAS, se atualiza e abre.

**Para ver a interface sem a rede da empresa:**

```bash
# Windows
TestarInterfaceWindows.bat

# Windows ou macOS, com Python 3
python CoreCAIJ/mac-ui/server.py --core CoreCAIJ --data ./dados-teste --port 8876
# depois abra http://127.0.0.1:8876
```

Cadastro e impressão precisam do ERP e do servidor do NAS, então só funcionam dentro da empresa.

## 7. Atualizações

1. `PublicarAtualizacao.bat` gera um pacote com todos os arquivos e o SHA-256 de cada um.
2. O pacote é instalado no NAS, que passa a anunciar a nova versão.
3. Ao abrir, cada pendrive baixa o pacote, confere os hashes, faz backup e só então troca os arquivos.

Assim todos os pendrives rodam exatamente a versão publicada.

## 8. Testes automáticos

```bash
# Interface e regras (Node.js 18+)
for f in CoreCAIJ/testes/*.Tests.cjs; do node "$f"; done

# Servidor do macOS (Python 3)
for f in CoreCAIJ/testes/*.Tests.py; do python "$f"; done
```

```powershell
# Windows, servidor e atualização (PowerShell 5.1+)
Get-ChildItem CoreCAIJ\testes\*.Tests.ps1 | ForEach-Object { & $_.FullName }
```

Os testes podem ser rodados de qualquer pasta. Hoje todos passam, exceto `TestsLayout.Tests.cjs`, que tem uma falha antiga conhecida.

## 9. Decisões importantes

- **A leitura automática é uma sugestão.** BIOS e Windows nem sempre descrevem bem o hardware, então todo campo pode ser corrigido antes de imprimir.
- **Quem decide é o técnico.** Detecção automática conta como evidência, não como aprovação. Se uma serial tem mais de um rastreador, o app mostra as opções em vez de escolher sozinho.
- **Respostas atrasadas são descartadas.** Se a serial muda durante uma consulta, o resultado antigo não substitui o novo.
- **A etiqueta impressa é a confirmação final.** O diagnóstico separa falhas do NAS, do QR Code e da impressora.
- **Senhas fora do código.** As chaves do ERP ficam em arquivos locais e variáveis de ambiente.

## 10. Limitações

- Algumas teclas, como `Fn` e `Prt Sc`, são capturadas pelo sistema e nem sempre aparecem no teste de teclado.
- RAM soldada e posição dos pentes ainda precisam de conferência visual.
- As fotos de referência da avaliação estética são de um ThinkPad E14. A base inferior é uma ilustração, não uma foto.

## Autoria

Projeto conduzido por **Vitor Tosti**: levantamento das necessidades, definição do comportamento, implementação e testes em equipamentos reais. Desenvolvido com apoio de assistentes de código (Codex e Claude), com cada mudança validada na bancada.
