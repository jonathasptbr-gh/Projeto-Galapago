# Oficina da flora — F0, F1, F2, T3 e GL3a

Geometria autoral determinística em JavaScript, sem Godot, Three.js ou rede.
Os assets do jogo são [`flora.json`](../../web/public/data/flora.json) e
[`flora_f1.json`](../../web/public/data/flora_f1.json); veja o
[guia da flora](../../docs/guias/flora.md).

## F0 — cinco árvores antigas refeitas pela oficina

```sh
node tools/flora/cli.mjs --species tilia --variant 1
node tools/flora/cli.mjs --species all --out tools/flora/candidates/todas
node tools/flora/cli.mjs --pack    # regrava as 5 árvores no asset do jogo
node --test tools/flora/flora.test.mjs
```

`geometry.mjs` e `cli.mjs` geram mata (2 variantes), tília (2),
bétula, arvoreta e salgueiro (a figueira e a emergente saíram no T2b); também samambaia, sub-bosque, rochas e
tronco caído. A semente padrão é `20261126`, `--seed N` a substitui. `--out`
escreve só candidatas (JSON de malha, SVG de comparação em mesma escala e
`comparacao.json` com caixa, triângulos, hashes e paletas), não o asset.
Sem `--out`, a saída vai para `tools/flora/candidates/<espécie>/`, pasta
local fora do git (`.gitignore`): regere quando precisar comparar.
`--pack` substitui no `flora.json` **somente as árvores**, mantendo
samambaias, sub-bosque, rochas e troncos caídos históricos, e grava no
`meta.ancoras` as âncoras de flor da tília (`ancorasF0`; T2b). A tília tem
copa contínua em domo, sem cintura entre pernadas e topo; a bétula, tronco
branco e fino com raminhos pendentes.
O teste verifica que o asset empacotado é reproduzível pela oficina; preview
SVG não equivale à luz/materiais do jogo.

## F1 — árvores estruturais

```sh
node tools/flora/cli-f1.mjs --pack    # gera web/public/data/flora_f1.json
node --test tools/flora/f1.test.mjs
```

Carvalho, macieira, cerejeira, castanheiro, pereira e conífera têm duas
variantes cada (a palmeira F0 e o butiá saíram no T2), parâmetros em [`flora_especies.json`](../../dados/flora_especies.json)
e âncoras de fruto separadas. `f1.mjs` usa as primitivas de `geometry.mjs`:
latifólia (copa com tufos no miolo e no topo desde o T2) e conífera, com orçamento de triângulos por espécie.
As âncoras ainda não instanciam frutos; isso é item do
[roadmap](../../docs/ROADMAP.md). Sem `--pack`, `cli-f1.mjs` só escreve as
pranchas SVG, as âncoras e o relatório em `candidates/f1` (local). Confira o comportamento visual antes
de mudar a vegetação publicada.

## E3 — copas do estilo novo

```sh
node tools/flora/cli-estilo.mjs    # gera flora_estilo.json e flora_estilo_copas.json (as copas)
node --test tools/flora/estilo.test.mjs
```

`emCartoes(fn)` (em `geometry.mjs`) roda qualquer gerador com cada folha
como um cartão triangular e normais esféricas por tufo (`agrupar`) e por
copa; parâmetros em `CARTAO`. Fora dele a saída é a de sempre: `flora.json`
e `flora_f1.json` continuam reproduzíveis. As copas `Folhas_*` desses dois
vão só como resumo (`copa_resumo.mjs`: `tri`, `y0`, `y1` e as âncoras na
casca): o jogo usa a copa T3 (alta e média) ou a em cartões (baixa).

## T3 — folhagem de ramos e billboards

```sh
node tools/flora/cli-estilo.mjs    # também gera web/public/data/flora_t3.json e flora_t3_atlas.png
node --test tools/flora/t3.test.mjs
node tools/flora/medir-t3.mjs      # triângulos, silhueta, pintura e fragmentos sombreados da copa (÷ E3)
node tools/flora/medir-t3.mjs --antes <pasta>   # idem, e a versão de outra pasta (flora_t3.json + atlas) ao lado
```

`emRamos(fn)` roda o gerador como `emCartoes` e guarda o registro de cada
folha e o esqueleto; `copaT3` (em `t3.mjs`) troca os 55% de cartões de
fora por 3 cartões de ramo menores em leque (T3b; 2 no salgueiro), agrupa
os de dentro em billboards (~1 por 8), põe 3 camadas de cortina em cada
cortina do salgueiro e cobre com billboards todo galho que sairia do volume
de folhas. Parâmetros em `T3`, formas das folhas em `FOLHA_T3`, atlas
(variantes de ramo, tufo e cortina) em `ATLAS` e `CELULA`. O teste confere que o
pacote e o PNG saem da oficina e que menos de 2% do comprimento de galho
fica fora das folhas, em 3 sementes e nas 11 espécies.

## E4 — samambaia, rocha e tronco caído do estilo novo

O mesmo `cli-estilo.mjs` grava `Samambaias_0..2`, `Rochas_0..2` e
`Troncos_caidos` de `samambaiaEstilo`, `rochaEstilo` e `troncoCaidoEstilo`
(mesmas sementes da oficina). `OficinaSuave` guarda cor e normal por vértice;
`suavizar(vinco, facetas)` dá normais de quina macias (padrão em `SUAVE`).
Os geradores históricos (`samambaia`, `rocha`, `tronco`) ficam como estão.
L15: a samambaia sai também com `fr` (grupo de frondes de cada triângulo),
`frondes` (centro de cada grupo, relativo ao pivô) e `pivo`; a geometria
não muda. O jogo gira cada grupo inteiro na passagem (`web/src/sim/fronde.ts`).

## F2 — arbustos e plantas de chão (item 3)

O mesmo `cli-estilo.mjs` grava `F2_Amora_0`, `F2_Framboesa_0`,
`F2_Mirtilo_0`, `F2_Rosa_mosqueta_0`, `F2_Azevinho_0`, `F2_Morango_0` e
`F2_Cenoura_0` (`GERADORES_F2` em `geometry.mjs`: `moitaF2` — varas em
fita e tufos de folha em cartões —, `azevinhoEstilo`, o cone perene,
`morangoEstilo`, a roseta, e `cenouraEstilo`, as hastes da umbela), e as âncoras de fruto de cada uma em
`meta.ancoras` do `flora_estilo.json`. Não têm versão no `flora.json`: o jogo
as tira do estilo (`f2DoEstilo` em `web/src/flora_detalhada.ts`). Nicho,
escala e comida em [`flora_especies.json`](../../dados/flora_especies.json)
(chave `f2`); a regra no mapa em `web/src/sim/flora_f2.ts`.

## GL3a — espécies frias (só modelos)

```sh
node tools/flora/cli-estilo.mjs    # também gera tools/flora/flora_frias.json
node --test tools/flora/frias.test.mjs
```

`frias.mjs`: `abeto` e `pinheiro` (lenho + copa, como as F1; parâmetros em
[`flora_especies.json`](../../dados/flora_especies.json), chave `frias`),
`betulaAnaEstilo` (`moitaF2`), `salgueiroAnaoEstilo`, `musgoEstilo` e
`liquenEstilo` (almofadas da `OficinaSuave`) e `rochaLiquenEstilo`
(`rochaEstilo(seed, { liquen: true })`). `generateFrias` roda no modo da
`Oficina` em vigor; `empacotarFrias` (em `cli-estilo.mjs`) grava no
`flora_frias.json` o lenho e as copas clássicas, as plantas `Frio_*`, as
rochas, as copas em cartões (`estilo`) e em ramos (`t3`) e o custo de cada
uma em `meta.custo`; as agulhas de abeto e pinheiro vão num atlas próprio,
`flora_frias_atlas.png` (`noAtlasFrio` em `t3.mjs`: 1024 × 256, o mesmo
leiaute), e o atlas do jogo não muda. O arquivo fica na oficina, fora de `web/public` (o
service worker pré-carrega tudo dali): o GL3 o leva para `web/public/data`. O teste
confere o pacote, as silhuetas (abeto estreito, pinheiro de fuste nu e copa
chata, conífera atual larga), o custo, os galhos cobertos no T3, o chão
baixo, o líquen na mesma rocha e os dados do GL3, em 3 sementes.

## Lote 9 — o que a câmera e o sol nunca veem do tronco (medição)

```sh
node tools/flora/cli-corte.mjs [--so Mata_0,Carvalho_1] [--workers 4]   # ~4–10 min por tronco
node --test tools/flora/corte.test.mjs
```

`corte.mjs` rasteriza por software o tronco e a copa T3 (recorte do atlas no
mip 0, billboards virados para quem olha) de todas as direções possíveis — na
tela, pitch 35°–60° e giro livre; no mapa de sombra, a luz de 2° a 86°, só as
faces de trás — com a razão largura/altura da instância (0,67–1,57) e uma
folga para a copa andar em relação ao tronco (vento forte e brisa), e marca os
triângulos do tronco que ganham ao menos um pixel. Abaixo da base da copa nada
sai. A saída vai para `candidates/corte` (fora do git): máscaras e resumo por
malha. Medido (lote 9, 2026-12-15, 18 troncos): **fica 96–100 % do tronco**
na tela e 93–100 % na sombra (98 % no total) (sem folga e só 8 giros, o piso otimista da mata: 83 % e
87 %). A copa T3 é rendada: um galho escondido de um lado aparece por outro.
O corte não foi levado ao jogo (o ganho não paga a troca por estado da copa);
ver o [estudo GEO](../../docs/ESTUDO-GEOMETRIA.md#medido-no-lote-9).
