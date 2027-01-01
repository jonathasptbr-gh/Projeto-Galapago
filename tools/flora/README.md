# Oficina da flora

Geradores em JavaScript, sem rede nem dependência, que fazem as malhas da flora de forma determinística (semente padrão em `DEFAULT_SEED`). O que o jogo faz com elas está no [guia da flora](../../docs/guias/flora.md).

| comando | gera | teste (`node --test tools/flora/…`) |
|---|---|---|
| `node tools/flora/cli.mjs --pack` | as cinco árvores da base em [`flora.json`](../../web/public/data/flora.json) | `flora.test.mjs` |
| `node tools/flora/cli-f1.mjs --pack` | as seis de fruto em [`flora_f1.json`](../../web/public/data/flora_f1.json) | `f1.test.mjs` |
| `node tools/flora/cli-estilo.mjs` | [`flora_estilo.json`](../../web/public/data/flora_estilo.json) | `estilo.test.mjs` |
| o mesmo `cli-estilo.mjs` | [`flora_t3.bin`](../../web/public/data/flora_t3.bin) | `t3.test.mjs`, `t3_contorno.test.mjs`, `atlas_frio.test.mjs` |
| o mesmo `cli-estilo.mjs` | [`flora_frias.json`](flora_frias.json) e [`flora_frias_atlas.png`](flora_frias_atlas.png), fora do jogo | `frias.test.mjs` |
| `node tools/flora/medir-t3.mjs [--antes <flora_t3.bin>]` | só mede: triângulos, silhueta e pintura da copa T3 contra a em cartões | — |

- **Só olhar, sem mexer no asset:** `cli.mjs --species tilia --variant 1` (ou `--species all`, `--seed N`, `--out <pasta>`) e `cli-f1.mjs` sem `--pack` escrevem candidatas, pranchas SVG e relatório em `tools/flora/candidates/`, fora do git.
- A prancha SVG não tem a luz nem o material do jogo: conferir na cena antes de publicar.
- Os testes conferem que cada pacote se reproduz da oficina e rodam no gate (`tools/testes.sh`). No `flora.json`, só as cinco árvores: o resto é reserva histórica, que só existe nesse arquivo, e `--pack` parte dele.
- `cli-estilo.mjs` não tem opções: regrava todos os pacotes dele de uma vez.

## Árvores da base e de fruto

Arquivos: `geometry.mjs`, `cli.mjs`, `f1.mjs`, `cli-f1.mjs`, `copa_resumo.mjs`

- **Base:** mata e tília (duas variantes), bétula, arvoreta e salgueiro. `--pack` troca só as árvores no `flora.json`; samambaia, sub-bosque, rocha e tronco caído históricos ficam. O sub-bosque ganha os grupos de haste (`hastesDoSubBosque`).
- **De fruto:** duas variantes de cada uma das seis, com parâmetros em [`flora_especies.json`](../../dados/flora_especies.json) e teto de triângulos por espécie.
- **Âncoras** de fruto e de flor saem em `meta.ancoras`, já levadas à casca da copa.
- A copa clássica vai só como resumo (`tri`, `y0`, `y1`): `copa_resumo.mjs` repete a conta de `ancoraNaCasca` do jogo, e `web/tests/copa_sem_reserva.test.ts` amarra as duas.

O que o operador aprovou na forma, e o teste guarda em parte:

- **Latifólia** tem tufos no miolo e no topo; só por fora ela lia como funil de galhos.
- **Tília** é um domo largo; **bétula**, casca branca, fuste fino e raminhos pendentes.
- **Salgueiro:** as cortinas nascem no arco do galho; toda folha toca um galho ou raminho. Cada vértice da cortina leva queda, comprimento e fase (`p`), que viram o [pêndulo](../../docs/guias/clima.md#cortinas-do-salgueiro).

## Cartões e estilo

Arquivos: `cli-estilo.mjs`, `geometry.mjs`

- **Copas em cartões** (`emCartoes`, `CARTAO`): roda qualquer gerador com um triângulo por folha e normais de esfera por tufo e por copa. Fora desse modo a saída é a de sempre.
- **Folha larga, samambaia, rocha e tronco caído** (`subBosqueEstilo`, `samambaiaEstilo`, `rochaEstilo`, `troncoCaidoEstilo`): cor e normal por vértice, com quina macia (`OficinaSuave`, `SUAVE`).
- A samambaia e a folha larga trazem o grupo de cada triângulo (`fr`), o centro de cada grupo (`frondes`) e o `pivo`.
- **Folha das plantas baixas** (`folhaMacia`, um cartão; `folhaCurva`, um arco): a malha leva em `fo` a forma e o lugar na folha, e [o jogo recorta o contorno no pixel](../../docs/guias/flora.md#arbustos-plantas-de-chão-e-cogumelos).
- **Arbustos e plantas de chão** (`GERADORES_F2`): varas em fita e folhas presas a elas, uma malha por espécie, com âncoras de fruto. A vara só é cruzada no pé, à vista; o resto some na folhagem. Não têm versão no `flora.json`.
- **Tronco e galho** (`ramo`): o trecho que começa onde o anterior acabou, com a mesma grossura e os mesmos lados, continua no anel dele.
- **Pé** (`pe`): as raízes do tronco numa pele só em volta do fuste, uma crista por raiz; no esqueleto, cada raiz é um galho.

## Copa T3 e atlas

Arquivos: `t3.mjs`, `t3_pack.mjs`, `medir-t3.mjs`

- `emRamos` roda o gerador e guarda cada folha e o esqueleto; `copaT3` monta a copa. Parâmetros em `T3`.
- **Fora:** cada cartão externo vira um leque de cartões de ramo menores (`T3.porFolha`). **Dentro:** as folhas se agrupam em billboards.
- **Galho coberto:** trecho de galho fora do volume de folhas ganha um billboard. O teste aceita até 2 % do comprimento à vista, em 3 sementes e todas as espécies.
- **Salgueiro:** três painéis de cortina por cortina (`T3.camadas`), que balançam com ela.
- **Atlas** (`ATLAS`, `CELULA`, `FOLHA_T3`): por espécie, variantes de ramo e de tufo com folhas separadas e nervura, sem contorno escuro (o tom de cada folha a separa da de trás); mais as cortinas e uma célula sólida para as fitas. Cinza, porque a cor vem do jogo.
- O pacote leva também o contorno de cada cartão. O jogo só usa a grade do atlas que vem junto (`colunas`, `linhas`, `recuo`), na copa da sombra.
- **Se faltar FPS:** primeiro `T3.porFolha` 2 (o salgueiro já usa 2; nele pesam as `camadas`).

## Espécies frias

Arquivos: `frias.mjs`

Só os modelos: o jogo ainda não as planta nem baixa. Pôr no mapa por faixa é o GL3 ([biomas](../../docs/conceito/biomas.md)). Nicho, porte, fenologia, vento e passagem de cada uma já estão em `flora_especies.json` (`frias`).

![Abeto, pinheiro e a conífera do jogo, no verão](../../docs/estudos/gl3a/arvores_frias.jpg)

| malha | forma | triângulos (lenho + copa T3) |
|---|---|---|
| abeto | flecha estreita, copa do chão ao topo | 1 998 + ~1 790 |
| pinheiro | fuste nu e alaranjado no alto, copa chata em pincéis | 931 + ~1 570 |
| bétula-anã, salgueiro-anão | moita baixa; tapete rasteiro | 504; 198 |
| musgo, líquen, rocha com líquen | almofadas; crosta na mesma rocha do jogo | 280; 405; 56 |

- A conífera do jogo é outra silhueta (cone largo). Se ela sai ou fica ao lado do abeto é decisão do GL3.
- O pacote fica fora de `web/public` porque o service worker pré-carrega o que há lá, menos o que está em `SOB_DEMANDA`.
- O atlas é próprio: as dez células das frias não cabem no do jogo (8 × 8). No GL3 vai o atlas próprio, ou o do jogo cresce uma linha.
- A folha no ano vem de `folhagens` em `dados/flora_especies.json`, pelo nome da malha: o GL3 tem de dar uma linha a cada espécie, senão abeto e pinheiro perdem a folha como o carvalho.

## Armadilhas: apagar o que a copa esconde

- **Não rende cortar o tronco e os galhos cobertos pela copa.** Numa vista só ~30 % do tronco aparece, mas a copa é rendada e a câmera gira: somando as direções, 96–100 % dele ganha pixel na tela e 93–100 % na sombra. O inverno e o fogo pediriam a versão inteira. A ferramenta de corte está no git até o commit `433502f`.
- **Os cartões da copa também não sobram:** 93–96 % ganham texel no mapa de sombra. O que sobrava eram instâncias fora da vista, e o jogo [já as corta](../../docs/guias/render.md#menos-vértices-e-menos-instâncias). Trocar por menos cartões e maiores rende, e é o que a sombra faz.
- **Onde ainda há triângulo:** 35–55 % da árvore (menos no salgueiro) é tronco e galho, com normal por face, que não repete vértice e por isso não encolhe com índice.
