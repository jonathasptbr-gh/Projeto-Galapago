# Flora — distribuição, malhas e oficina

[`sim/mapa/vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) escolhe árvores,
capim e POIs por bioma, célula global e semente; não sorteia por quadro nem
por janela. Árvores evitam água, POIs e encosta acima de 30°; grama e
sub-bosque respeitam seus próprios nichos. O jogo pode reduzir densidades na
[`sim/mapa/preparo.ts`](../../web/src/sim/mapa/preparo.ts). Chunks construídos
são retidos pela cena em [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts),
com grama instanciada por baldes e descarte da câmera em
[`grama_view.ts`](../../web/src/grama_view.ts).

A flora detalhada em [`flora_detalhada.ts`](../../web/src/flora_detalhada.ts)
(o plano puro de onde cada planta fica mora em
[`flora_plano.ts`](../../web/src/sim/flora_plano.ts), que o Worker da
pré-construção também roda) carrega [`flora.json`](../../web/public/data/flora.json) (troncos e copas
pareados, samambaias, sub-bosque, rochas e troncos caídos) e
[`flora_f1.json`](../../web/public/data/flora_f1.json) (seis espécies F1 com
duas variantes). Falha de carregamento usa árvores simples, sem apagar a
vegetação da simulação. A copa recebe vento, estação, neve e oclusão diante
da criatura; parâmetros de cada F1 estão em
[`flora_especies.json`](../../dados/flora_especies.json). As âncoras de
frutos existem, **os frutos ainda não aparecem**.

## Reproduzir a arte

- A [oficina F0](../../tools/flora/README.md) (`geometry.mjs`, `cli.mjs`)
  reconstrói as cinco árvores antigas: mata, figueira (copa contínua),
  emergente, arvoreta, palmeira. `node tools/flora/cli.mjs --species figueira`
  gera candidatas/relatório; `node tools/flora/cli.mjs --pack` escreve as
  cinco no asset do jogo. Samambaias, sub-bosque, rochas e troncos caídos
  do `flora.json` são o material histórico: ficam como reserva enquanto o
  `flora_estilo.json` carrega (e se ele falhar); o sub-bosque fica sempre.
- [F1](../../tools/flora/f1.mjs) / `node tools/flora/cli-f1.mjs --pack`
  gera carvalho, macieira, cerejeira, castanheiro, butiá e conífera.
  Conferir os limites de triângulos e rodar `node --test tools/flora/flora.test.mjs`
  e `node --test tools/flora/f1.test.mjs` antes de trocar malhas.
- Copas (E3): `node tools/flora/cli-estilo.mjs` refaz as copas
  (`Folhas_*`, F0 e F1, mesmas sementes) em **cartões de folha** — um
  triângulo maior por folha, base no galho e ponta para fora — com **normais
  esféricas** (metade para fora do tufo, metade para fora da copa, leve viés
  para cima) e grava [`flora_estilo.json`](../../web/public/data/flora_estilo.json).
  A cena o busca ao iniciar e troca os atributos da geometria
  compartilhada de cada malha (`carregarFloraEstilo` em
  `flora_detalhada.ts`), sem recriar instâncias; no verso do cartão a
  normal não é invertida (uniforme `uCopaEsferica`, 0 enquanto o asset não
  chega).
- Samambaia, rocha e tronco caído (E4): o mesmo comando grava no `flora_estilo.json`
  **samambaias, rochas e o tronco caído** refeitos (`samambaiaEstilo`,
  `rochaEstilo`, `troncoCaidoEstilo` com `OficinaSuave` em `geometry.mjs`):
  cor **e** normal por vértice. Samambaia: frondes em arco com folíolos de um
  triângulo, escuros no raque e claros na ponta, normais de cúpula (352
  triângulos). Rocha: quatro anéis com chanfro antes do topo,
  base escura, topo claro, musgo em parte delas (56). Tronco caído: 8 lados
  com chanfro nas pontas, topo de madeira com anel, tocos quebrados e musgo
  (191). Normais de quina por `suavizar` (`SUAVE`: vinco e peso da faceta).
  A troca é a mesma das copas, por nome. Troncos de árvore e sub-bosque não
  mudam. Teste: `node --test tools/flora/estilo.test.mjs`.
- `flora.json` e `flora_f1.json` são usados pela cena, não exemplos. Malhas
  têm vértices, cores hex e triângulos sem índice; não editar os JSONs à mão.

Na beira dos rios, `planejarFlora` também põe as pedras, seixos e plantas
da margem viva (itens com `margem`, pela linha do rio e não pela célula; ver
o [guia da água](agua.md#rios-orgânicos-hierarquia-e-bordas-a8)).

Frutos F1, arbustos/chão F2 e margem/pântano F3 estão no
[roadmap](../ROADMAP.md), não no render atual.

Beira de mata (R6): a árvore a até 3 u da água pende 8–24° para ela
(`ItemFlora.inclina`, `comporInclinado`), com raízes do R2 na frente quando a
beira é parede, e o tronco caído do asset deita da curva de fora para dentro
do rio; o agrião, as folhas boiando e os arbustos do campo são cartões da
grama ([guia da água](agua.md#beira-de-mata-e-resto-da-f3-r6)). Mata ciliar
(R6b): uma faixa de arvoretas de 1,1 a 3,8 u da água, num sorteio próprio
(`chanceCiliar` em `vegetacao.ts`; [guia da água](agua.md#mata-ciliar-arbustos-vazados-e-o-lote-l3-r6b)).
