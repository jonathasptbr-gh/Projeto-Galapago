# Árvores — porte, copa e frutos

Como cada árvore é por dentro: o tamanho e a curva do tronco, a copa, o que some diante do animal e os frutos. Os pacotes de malha e onde cada espécie nasce estão na [flora](flora.md); estação, neve e vento, no [clima](clima.md#folhagem-na-estação-e-no-tempo).

## Porte, tronco e curva

Arquivos: `sim/mapa/porte.ts`, `sim/tronco_grosso.ts`, `sim/curva_arvore.ts`

**Porte.** Cada árvore sorteia uma faixa, de muda a anciã (`FAIXAS_PORTE`, 0,6 a 1,9 vezes a altura), com pesos do bioma.

- A **idade do bosque** (`idadeDoBosque`, um ruído largo) desloca o sorteio: há bosque velho e capoeira nova.
- A largura cresce um pouco mais que a altura (`LARGURA_EXPOENTE`). Arvoreta, salgueiro, macieira, cerejeira e pereira param na faixa grande (`FAIXA_MAX`).
- Árvore maior não custa triângulo: é a mesma malha instanciada. O tronco caído segue a mesma idade e nunca é mais grosso que o tronco ancião da janela.

**Tronco.** Ao carregar, `ENGROSSA_TRONCO` engrossa o pé de algumas espécies até perto da copa. Copa, galhos altos e âncoras de fruto não mudam. Os trechos dividem o anel, sem degrau, e a luz corre redonda até a dobra `DOBRA_DA_CASCA`, também na raiz do barranco.

- **Pé** (`pe`, da [oficina](../../tools/flora/README.md)): uma pele só que nasce por dentro da casca e abre numa crista por raiz. Raiz em tubo lê como peça espetada, e a que corre baixa some no capim.
- **Pé enterrado:** a árvore desce metade da altura do pé aberto (`ENTERRA_PE`, `peDaMalha`), a partir do menor chão sob a raiz. Na encosta a raiz de cima entra no chão e a de baixo encosta nele.

**Curva da beira.** A árvore junto da água se curva para ela ([quem se curva](beira.md#plantas-da-beira)), em duas metades:

- O **tronco** sai inclinado, chega ao máximo no meio (`CURVA_SOBE`) e volta à vertical no **encaixe**, sem quebra.
- A **copa** só anda de lado com o encaixe e fica de pé. O encaixe (`encaixeDaMalha`) é o fim do fuste; quando a base da copa fica acima dele, vale ela.
- O vértice faz a conta com o atributo `aCurva` da instância (`GLSL_CURVA`), em casca, copa e sombra. `curvarPonto` é a mesma conta em TypeScript, para os frutos.

**Conferir:** testes `arvores_porte`, `arvore_duas_metades` (a curva e o encaixe) e `arvores_pendor_pe`.

**Armadilhas:**

- `GLSL_CURVA` e `curvarPonto` mudam juntos, senão o fruto solta do galho.
- `CURVA_FATOR` foi acertado com o operador, em ~4 a 12°: com 1,6 a árvore lia caindo; com 0,35 quase não se via. Tombar a árvore inteira, rígida, faz as folhas caírem de lado: recusado.
- `aCurva` obriga cada chunk a ter a sua geometria de tronco e copa; os vértices são os compartilhados. Soltar a do chunk não pode soltar os buffers comuns.

## Copa de ramos e billboards

Arquivos: `copa_t3_view.ts`, `malha_t3.ts`

As folhas de fora são **cartões de ramo** recortados do atlas; as de dentro, **billboards** com um tufo solto. O salgueiro ganha cortinas em camadas.

- **Uma malha só:** o billboard é marcado em `aT3` (lado e sorteio da queda), então não há chamada de desenho a mais.
- **Ordem no vértice:** o billboard abre **depois** do `project_vertex`, quando curva, vento e pêndulo já andaram o centro. O patch da copa entra depois de vento, folhagem, oclusão, curva e pêndulo; só medição, `mediump` e pré-passe vêm depois dele.
- **Ordem dos cartões** (`doTopoParaABase`, ao montar o modelo): do mais alto para o mais baixo, na tela, na sombra e na deitada. A placa que rejeita cedo o pixel escondido poupa o de baixo. Vai o cartão inteiro, não o triângulo.
- **Cor:** a do vértice e da estação. O atlas é cinza (brilho e alfa) e multiplica depois da paleta e da neve, puxado para a média (`BRILHO_MEDIO`: a copa lê como massa); por isso o desenho da folha não some no outono. `uTomT3` acerta o tom na cena.
- **Recorte:** o alfa cresce com o mip, para a folha não afinar de longe.
- **Em massa, no modo Artístico** (`COPA_EM_MASSA`, `definirCopaEmMassa`): a luz e a cor são da copa inteira, não de cada folha. Topo claro, base escura, folha quase lisa, e o recorte pega mais folha para a silhueta fechar.
  - A normal é a de uma bola do tamanho da copa, pendendo para cima (`massaDaCopa`), ou o topo escurecia com o sol às costas. A rampa de cor é contínua: em degraus, a emenda aparecia nos cartões altos.
  - Normal e altura vão num atributo de 4 bytes (`aMassaT3`), criado quando o modo o pede; o Natural não o tem, e o programa dele é o de sempre. A sombra e o reflexo são os mesmos nos dois.
- **Queda:** cada cartão some pelo próprio sorteio misturado ao da árvore. O miolo cai primeiro e os galhos aparecem. Quando cai é do [clima](clima.md#folhagem-na-estação-e-no-tempo).
- **Sombra:** rendada, com menos ramos e maiores que na tela, no mesmo recorte ([copa simples](sombra.md#o-que-entra-no-passe)). O operador recusou a forma opaca. **Salgueiro:** a copa dele tem material próprio, e só as cortinas balançam como [pêndulo](clima.md#cortinas-do-salgueiro); o miolo acompanha a árvore.

**Custo hoje**, em triângulos por árvore:

| espécie | tronco | copa T3 |
|---|---|---|
| arvoreta | 206 | 388 |
| bétula | 690 | 976 |
| macieira, cerejeira, pereira | 773–834 | 1 065–1 246 |
| carvalho, castanheiro | 895 | 1 414–1 434 |
| tília | 937 | 1 571–1 579 |
| conífera | 1 253 | 1 223–1 243 |
| mata | 1 752 | 1 685 |
| salgueiro | 756 | 4 958 |

**Conferir:** `t3_folhagem.test.ts` (o jogo), `copa_com_folhas.test.ts` (copa cheia no jogo novo e as falhas de carga).

### Armadilhas da copa

- **No aparelho a mata custa pelo vértice, não pela camada:** o `discard` desliga o descarte antecipado da GPU móvel, mas recortar o cartão ao contorno da folha não poupou nada medível e soma triângulos. Transparência de verdade seria pior: ordenar e pintar todas as camadas.
- **O miolo de billboards fica:** só com os ramos a copa fica rala e mostra os galhos. Miolo opaco enche barato, mas os octógonos aparecem de perto; só billboards cruzados apagam a forma da espécie.
- **Painel grande de copa inteira, não:** corta os galhos, achata a copa, faz da cortina do salgueiro um lençol e assa luz e estação numa textura por copa.
- **Cartão grande e cheio lia como uma folha só.** Os de hoje são menores, com folhas soltas e vãos.

## Copa transparente diante do animal

Arquivos: `oclusao_view.ts`
Dados: `camera3d.json`

Um **cone** nasce no animal, também no alto em que ele voa, e abre até a câmera; a copa e o tronco dentro dele somem num pontilhado, com beira suave. É o mesmo cone em todo zoom. Na [câmera próxima](camera.md#câmera-próxima), a copa diante dela some inteira.

- **Forma:** abre depressa junto dela (`furo_angulo_graus`) até `furo_raio_perto` e estreita para `furo_raio_longe` perto da câmera. A copa baixa abre o bastante e a alta não some inteira.
- Recebem o cone a copa, a casca do tronco em pé acima de `tronco_min_y` e o fruto preso ao galho. Pedra, tronco caído, galho, raiz, arbusto, sub-bosque e capim, nunca.
- O fruto usa o centro da instância e `aOclusaoFruto` (1 no galho, 0 no chão, caindo, na moita e no cogumelo). Sem isso ele flutuava na copa transparente.

**Conferir:** testes `oclusao` e `frutos_oclusao`.

**Armadilhas:**

- `tronco_min_y` é a altitude do **mundo**, não a altura sobre o chão: em terreno alto o tronco em pé some inteiro. Por isso pedra, tronco caído e galho usam materiais sem o cone.
- Disco no chão com máscara de polígonos e cilindro de corte limpo foram tentados: o primeiro saía deslocado e serrilhado, o segundo cortava reto.

## Frutos e flores das árvores

Arquivos: `sim/frutos.ts`, `frutos_view.ts`
Dados: `frutos.json`

As seis árvores de fruto, a tília (flor e semente) e os arbustos frutificam nas âncoras da malha. Derrubar, destacar e apodrecer é da [criatura](criatura.md#frutos-em-destaque-e-derrubar-e3c).

- **Fase** (`estadoDoFruto`, `estadoAgora`): pela fração do ano e pelo sorteio de cada fruto, ele é flor, verde, maduro, está no chão, podre ou não existe. Cada um tem atraso próprio, então a árvore amadurece aos poucos.
- **Lugar** (`pontosDoFruto`): cada âncora vira um cacho, levado pela curva, porte e giro da árvore. A âncora já vem da oficina na casca da copa, senão o fruto some dentro das folhas: `copa_resumo.mjs` repete `ancoraNaCasca`, e mudar a conta pede regerar o pacote.
- **No chão** cai sob o galho dele, a até `ROLA_NO_CHAO`; o que cai na água some. Fica maior e erguido (`chao_x`, `chao_sobe`), senão a grama o esconde.
- **Escala:** o fruto é exagerado de propósito; no tamanho real sumiria na tela.
- **Desenho:** uma malha instanciada por chunk, sem sombra, mais uma de boleto e mata-moscas onde há, com a mancha de contato deles; a ostra vai com os frutos. Só os visíveis são escritos, a cada 1/8 de dia de jogo; sem nenhum, não há chamada.
- O fruto no galho balança com a copa, e o da moita, com a moita (`frutoDaPlanta`): na de vara, com a vara dele, também quando o animal passa (`aHaste`); no chão fica parado.

O pico é do fim da primavera ao começo do verão: alguns milhares de frutos na janela, a 20 triângulos cada. No inverno sobram no galho azevinho, zimbro e rosa-mosqueta, e a pinha até perto do meio da estação.

**Conferir:** em ⚙ › TEMPO E CLIMA, CLIMA pula de estação e o ACELERADOR passa o ano. `frutos_f1.test.ts` prova as quatro estações.

**Armadilhas:**
- As datas de `frutos.json` ficam dentro das estações de `flora_especies.json`; as exatas são plausíveis, não medidas.
- O fruto entra no recorte da vista com folga própria (`FOLGA_RECORTE_FRUTO`): movimento novo pede rever a folga.
- Os atributos da geometria do fruto são compartilhados: ao soltar um chunk, desligar os comuns antes.

## Corte e queda
Arquivos: `sistemas/corte.ts`, `sim/corte.ts`, `sim/entalhe.ts`, `sim/baque.ts`, `sim/balanco_baque.ts`, `sim/arvore_cortada.ts`, `corte_view.ts`
Dados: `corte.json`

- **Golpe:** uma linha com largura e força, que atravessa tudo. O mato fino sai na primeira passada, por célula; a árvore, num número de golpes que vem da grossura do tronco. A pedra não entra. Todo [bote](criatura.md#toque-tiro-e-bote) com o [elemento](elemento.md) ligado dá um, do voo até o tronco que o para; o pulo automático, não.
- **Entalhe** (`sim/entalhe.ts`): um só por árvore, na altura do toco. Cada golpe o aprofunda; o que vem de outro lado abre o dele ali, na mesma altura, até se encontrarem. O último atravessa; no chão, a face abre para cima. De pé, ela tem malha própria (`malhaEntalhada`).
- **Queda** (`cair`): para onde o golpe ia, virando até `desvio_max_graus` por tronco de pé, rampa forte ou o que lhe erga o pé. O tronco pousa (`pousar`) nos dois pontos que o seguram: encosta, pedra, topo de outra caída ou margens do rio. A água não o segura.
- **O que fica:** o toco (`tocoCortado`), de corte redondo em cada fuste, e uma [caída](flora.md#árvores-caídas) sem touceira (`troncoCortado`), com copa, amassada só onde encosta (se o fogo levou mais da metade, sem), que [se leva](golpes.md#a-árvore-cortada-na-boca) e [se empurra](forca.md). Vai ao save, no lugar em que estiver (`Levada`).
- **Baque:** quem está embaixo sai de lado no fim da queda, sem se ferir (`sairDeLado`): pedra, outro tronco, paredão e água funda barram; sem saída, fica. No toque, `baques()` vive um quadro, em que o [ar](clima.md#vento-visível), o [som](arte.md#som) e o [susto](fauna.md#reação-a-pulo-vento-e-habilidade) o leem.
- **Balanço** (`balancoDe`; bloco `balanco`): do toque em diante a ponta repica, o tronco se curva entre os apoios e as folhas balançam uns segundos; a fina mais que a grossa. É só desenho, na malha própria: contato e ponte já são os finais. Parada, ela dá lugar à deitada.
- **Quem lê as árvores:** o plano da flora lê a lista inteira, senão nasceria outra coisa no lugar, e o [`fogo_view`](../../web/src/fogo_view.ts) esconde a derrubada, o tronco da entalhada e o mato cortado; o capim fica rente pela textura da queima. Bloqueio, copas, alvos e fogo usam `jogo.corte.dePe`.
- **Conferir:** ⚙ › TELEPORTE › MOMENTOS › **GOLPE QUE CORTA, À FRENTE**; testes `corte_e_queda`, `entalhe`, `baque`, `balanco_baque`, `arvore_cortada`, `sistema_corte` e o e2e `vida_e_volta`. [O que falta](../conceito/desafios.md#vento-e-fogo-vf1).
