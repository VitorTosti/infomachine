# Fotos de referência: Lenovo ThinkPad E14

Usadas pela avaliação estética (`aesthetic-triage.js`) só para indicar **onde** fica cada peça.
São fotos de **uma unidade de catálogo** (E14 com AMD Ryzen 7 série 5000 e Radeon Graphics, conforme a pasta e os selos). Não são a máquina
inspecionada e não servem como padrão de grade: o técnico avalia a peça real.

## Origem

Originais IMG_7721–IMG_7732 (Canon EOS 80D, 6000 × 4000) da pasta de catálogo
"E14 Ryzen 7 5700 Radeon Graphics 16gb 480gb gen3". A gravação "E14" na moldura (IMG_7721) confirma o modelo.
Os originais **não** estão no repositório.

Preparo das fotos reais: corte, redução, autocontraste leve (0,4 %), contraste +4 %, nitidez leve e JPEG progressivo com qualidade 78,
**sem metadados EXIF**. As fotos reais não simulam defeitos.
O único arquivo montado é `ports.jpg`, que junta duas fotos reais lado a lado.

O conjunto de catálogo não tem foto da base inferior. `bottom.jpg` é uma **ilustração simulada** criada para indicar a região da peça;
não retrata esta unidade nem substitui a inspeção real. A imagem traz a inscrição “ILUSTRAÇÃO SIMULADA · NÃO É FOTO”, e a interface também a identifica como simulação.

## Cobertura por peça

| Peça | Arquivo | Original | Tamanho |
|:--|:--|:--|:--|
| Tampa superior | `lid.jpg` 833×900 | IMG_7730 | 28 KB |
| Moldura da tela | `display.jpg` 960×856 + detalhe `bezel-detail.jpg` 640×488 | IMG_7723, IMG_7721 | 58 KB + 11 KB |
| Tela (superfície) | `display.jpg` | IMG_7723 | (o mesmo) |
| Teclado e apoio de mãos | `deck.jpg` 1000×772 + detalhe `deck-detail.jpg` 640×291 | IMG_7725, IMG_7722 | 74 KB + 24 KB |
| Base inferior | `bottom.jpg` 1000×720, ilustração simulada | Gerada a partir de `fonte/bottom-simulada.html` | 42 KB |
| Dobradiças | `hinges.jpg` 960×491 | IMG_7725 | 60 KB |
| Portas e conectores | `ports.jpg` 1000×410 (em cima o lado esquerdo, embaixo o direito) | IMG_7727 + IMG_7729 | 33 KB |

Não usados: IMG_7724 e IMG_7726 (repetem ângulos), IMG_7728 (lado direito, menos nítido que o 7729),
IMG_7731 (repete o 7730) e IMG_7732 (selos, já cobertos pelo 7722).

## Em uso

- As marcações continuam como coordenadas `x`/`y` de 0 a 1 sobre a área exibida. A foto ocupa exatamente
  essa área (`aspect-ratio` igual ao arquivo), então o formato do registro não mudou.
- As fotos do E14 aparecem para as peças fotografadas; a base inferior usa uma ilustração identificada como simulação.
- `overview.jpg` não é usado: a etapa "Peças ausentes" saiu da avaliação.
- Se uma referência não carregar, a interface informa a falha e aceita a descrição do detalhe na observação.
