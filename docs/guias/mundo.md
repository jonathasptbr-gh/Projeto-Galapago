# Mundo — mapa, relevo e janela

## Regra e desenho

[`sim/mapa/`](../../web/src/sim/mapa/) gera o mesmo mundo pela semente,
independentemente da ordem dos chunks; [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts)
monta a cena. O mundo não tem borda nem mar: o limite ±2²⁰ células valida
entrada por URL/save. Há 32 px por célula na simulação, chunks de 16×16 e
janela de 5×5 chunks (80×80). A
[`semente.ts`](../../web/src/sim/mapa/semente.ts) lê `?semente=`/`?seed=` e
`?x=&z=` (origem alinhada a 16); sem semente no link, a
[tela de abertura](#semente-e-abertura-s1) pergunta. A partida começa na margem seca do lago da
bacia que contém a origem ([`inicio.ts`](../../web/src/sim/mapa/inicio.ts));
a [`janela.ts`](../../web/src/sim/mapa/janela.ts) monta o conteúdo de cada
janela e procura nela uma célula andável de reserva.

[`campo.ts`](../../web/src/sim/mapa/campo.ts),
[`chunk.ts`](../../web/src/sim/mapa/chunk.ts),
[`hidrografia.ts`](../../web/src/sim/mapa/hidrografia.ts) e
[`relevo.ts`](../../web/src/sim/mapa/relevo.ts) calculam bacias, rios, lagos,
pântano, biomas e alturas contínuas (não degraus desenhados), com a geometria
das bacias em [`bacia.ts`](../../web/src/sim/mapa/bacia.ts), o ruído por hash
em [`ruido.ts`](../../web/src/sim/mapa/ruido.ts) e os pesos de bioma de cada
célula em [`habitat.ts`](../../web/src/sim/mapa/habitat.ts);
[`regiao.ts`](../../web/src/sim/mapa/regiao.ts) dá o mesmo conteúdo para
qualquer retângulo de células. O chão usa
[`altura_jogo.ts`](../../web/src/sim/mapa/altura_jogo.ts) e
[`relevo_chunk.ts`](../../web/src/sim/mapa/relevo_chunk.ts); a
[malha](../../web/src/terreno_relevo_view.ts) tem 2 segmentos por célula,
sem paredes verticais e com pesos de material de borda orgânica; a água
fixa corresponde a lagos e rios, não ao antigo mar. [`mundo.ts`](../../web/src/sim/mundo.ts) aplica colisão,
travessia e altura: encostas transitáveis até 45°, lentas de 35° a 45°;
paredões acima disso barram subida, com salto automático para ressalto curto.
A vegetação por bioma e POIs são gerados em
[`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) (espécie F1 em
[`flora_f1.ts`](../../web/src/sim/mapa/flora_f1.ts), grama por chunk em
[`grama_chunk.ts`](../../web/src/sim/mapa/grama_chunk.ts)); árvores não nascem em
água ou declive excessivo. Pântano mais comum, lentidão e neblina baixa são
**futuro**, não código presente ([roadmap](../ROADMAP.md)).

## Janela móvel e precisão

[`gerenciador.ts`](../../web/src/sim/mapa/gerenciador.ts) desloca a janela
quando o corpo chega a 24 células da borda. O
[`coordenador_fila.ts`](../../web/src/coordenador_fila.ts) (L4; limiares,
tipos e funções puras em [`streaming_comum.ts`](../../web/src/streaming_comum.ts))
pede preparo antecipado por chunk ao
[`prefetch_worker.ts`](../../web/src/prefetch_worker.ts) para a próxima
janela e a seguinte, monta chunks em fatias pela ordem em que entram na tela
e troca os ponteiros/rebaseia as posições uma única vez. O
Worker entrega, além do mapa, da vegetação e da grama, os chunks do mapa já
gerados, a margem e a lâmina d'água dos chunks novos
([`margem_chunk.ts`](../../web/src/sim/mapa/margem_chunk.ts)); a cena só
monta as malhas. A margem, a lâmina e a flora dele valem enquanto nenhum selo
novo alcançar o chunk (`selosAlcancamChunk`: o disco do selo e o trecho solto
da água); o chunk que o selo alcança e ainda não começou volta a pedir os dados
ao Worker. O Worker guarda os 3 últimos pares (mapa, vegetação) por janela e
número de selos; a fila guarda dados de chunk e protege do despejo a janela
atual mais 2 chunks em volta, e a janela que deixa de ser alvo fica até 60
quadros (um quadro sem passo de física não conta como parado: são 10 seguidos).
O **boot** usa o mesmo Worker ([`preparo_boot.ts`](../../web/src/preparo_boot.ts),
M-L3): com o resumo do asset da flora, ele prepara os 25 chunks enquanto a
thread principal gera o mapa, a `Mundo`, a superfície, a água e o fogo; a cena
só monta as malhas, em fatias de ~24 ms. O Worker segue vivo como o do
streaming. Sem Worker, com erro ou sem resposta em 120 s, o boot monta tudo
na thread principal, como antes.
Sem janela pronta, espera. **AC18** (registro da
0.1.169: 2,1 s parado numa troca com a pré-carga ainda em "pedido"): com a
troca pendente e os dados da janela sem resposta, um **Worker de socorro**
(nasce junto com o da fila: ~1,1 MB de heap parado; nascer na hora
atrasaria a 1ª resposta ~60–80 ms; e já no boot prepara a janela atual uma
vez, um pedido `aquecer` cuja resposta é só o tempo e é descartada: a 1ª
resposta real cai de ~0,45–0,5 s para ~45–70 ms no Chromium, sem custo
visível no boot) prepara só os dados dela (mapa, vegetação,
estático), em paralelo com o da fila, que é serial e estava ocupado com
chunks; se a pendente vira outra janela com o pedido em voo (o animal mudou
de borda), o socorro larga o pedido e pede a nova (RV1); dados que chegam com
a janela fora dos alvos ficam guardados (até 3) e voltam sem pedido novo. Na
borda da `Mundo` (2 células) sem a janela pronta, o corpo **espera ali** até
`ESPERA_BORDA_MS` (2 s; era 4 s — teto + ~1,8 s do síncrono é o pior caso;
o socorro frio leva ~0,6–0,7 s no Node) enquanto os dados
chegam e a fase `dados` e os trabalhos da janela andam no orçamento do
quadro; então troca forçada (os chunks que faltam pelo último recurso). Só
depois disso, ou sem Worker nenhum, o preparo síncrono de antes, que trava o
quadro. O log diz `GALAPAGO_SOCORRO`, `GALAPAGO_ESPERA_BORDA` e `espera` (ms)
na troca, também na que caiu no síncrono depois da espera (`sincAposEspera`);
a sessão do registro detalhado soma `esperas_borda`, `espera_max_ms` e
`sinc_apos_espera`. Os sopros do pulo e do bote estão em coordenada de mundo
e não se rebaseiam na troca (RV1, [teste](../../web/tests/rv1_sopro_troca.test.ts)). A cena reaproveita chunks montados e
prepara só os novos. Estado de superfície, água e escavação da área comum é
herdado em [`continuidade.ts`](../../web/src/sim/continuidade.ts); fora dela
pode se perder. Não mover a origem gráfica sem rebase da simulação, da rota,
do traço e da água. Coordenadas globais e geração não devem depender de
`Float32` de GPU longe da origem: amostre no mundo global com números JS e
use coordenadas locais para desenhar.

## Temperatura por lugar e escala (GL1)

[`temperatura.ts`](../../web/src/sim/mapa/temperatura.ts) é a porta única da
**temperatura média por lugar** ([biomas](../conceito/biomas.md), modelo D):
um desvio em °C, função pura de `(x, z, semente)`. A sobrevivência o lê (o
frio do lobo e do sono); clima (GL2), flora (GL3) e gelo (GL4) ainda não, e o
mundo desenhado é o mesmo em toda latitude.

- **Latitude:** eixo `z`, equador ameno em `z = 0`, frio para os dois lados.
  A latitude efetiva é `|z + desvio| / DIST_POLO`, com `DIST_POLO` = 100 000
  células (~390 bacias, ~8,2 h de trote). O desvio soma dois `fbm` (±8 000 e
  ±600 células), então a fronteira é uma língua.
- **Faixas** (fração do polo → ΔT): amena até 0,1875 (ΔT = 0 exato, ~18 750
  células), temperada fria até −9, boreal até −17, tundra até −25 e, do polo
  em diante, **calota infinita** a −30. Interpolação linear, contínua e
  monótona. `faixaDaLatitude` dá o rótulo.
- **Altitude (GL1b):** esfria por nível de jogo contínuo (`nivelContinuo`)
  acima do fundo de bacia (nível 2), e a **taxa cresce com o frio da
  latitude**: `1,5 × fatorAltitude(ΔT_lat)` °C por nível, com
  `fatorAltitude = 1 + min(1, ΔT_lat / −25)` — 1 na amena, linear no ΔT de
  latitude, 2× (−3 °C/nível) do fim da tundra em diante. Como o ΔT de
  latitude já é contínuo, não há degrau entre faixas; a soma é monótona na
  altitude e na latitude. Motivo (operador, 2026-12-14): a linha de neve e a
  de árvore descem nas faixas frias e a serra fria fica bem mais nevada (no
  real o ar frio e seco esfria mais ao subir que o ameno e úmido). Na amena
  nada muda, bit a bit ([teste](../../web/tests/temperatura.test.ts)). A
  elevação entra por função (`elevacaoDe`, padrão `elevacao`) ou pronta
  (`h`), para o relevo poder mudar sem constante espalhada.

  Topo de uma serra de 8 níveis (6 acima do fundo), nas bordas frias de cada
  faixa:

  | Lugar | ΔT latitude | fator | ΔT altitude | topo da serra |
  |---|---:|---:|---:|---:|
  | amena | 0 | 1,00 | −9,0 | **−9,0** |
  | fim da temperada fria | −9 | 1,36 | −12,2 | **−21,2** |
  | fim da boreal | −17 | 1,68 | −15,1 | **−32,1** |
  | fim da tundra | −25 | 2,00 | −18,0 | **−43,0** |
  | calota | −30 | 2,00 | −18,0 | **−48,0** |

- **Garantia do início:** a borda da amena menos o maior desvio fica a
  >10 000 células da origem; em toda semente o início e ±8 192 células em
  volta têm ΔT de latitude 0 ([teste](../../web/tests/temperatura.test.ts)).

**Escala e origem flutuante.** A simulação já anda em px locais da janela e o
campo roda em float64; a janela e a altura a 100 000 células batem como na
origem. O tremor era da GPU: a cena é montada em coordenada de mundo e, a
10⁵ células, o float32 arredonda a translação da câmera em passos de 1/128
de célula. [`origem_render.ts`](../../web/src/origem_render.ts) parte a vista
a cada quadro: a translação vai à GPU já exata em float32 e o resto (<1/256
de célula) entra na projeção (`P·V = P′·V′`, nenhuma malha muda). O erro de
cada vértice fica estático. Provado por emulação float32
([teste](../../web/tests/origem_flutuante.test.ts)) e no Chromium com
SwiftShader (borda que andava em degraus de ~10 px num zoom de teste passou a
andar suave). Supõe que a GPU some a translação por último em `mat4 * vec4`
(a ordem do GLSL); a sombra do sol e efeitos por posição de mundo no
fragmento (sorteio de cor de folhas, grama e flores, grão do chão) e a
queda das folhas continuam com a precisão
de antes, que piora com a distância da origem. Para conferir longe:
`?x=0&z=100000` (múltiplos de 16; a janela abre ali).

## Semente e abertura (S1)

Antes do boot, [`abertura.ts`](../../web/src/abertura.ts) decide a semente:

- **Link com semente válida** (`?semente=`/`?seed=`): entra direto, sem tela, e
  usa o canto `?x=&z=` se houver — o link é "este mundo" e tem prioridade.
- **Sem semente no link** (o PWA abre assim): a tela de abertura mostra o campo
  (teclado numérico), preenchido com a última semente usada
  (`localStorage` `galapago-semente-ultima`; na primeira vez, a padrão
  20261130), e o botão ALEATÓRIA. ENTRAR abre o mundo no canto do selo de início.
- **Link com semente inválida**: a tela abre com o aviso, em vez de cair calada
  na padrão.

Tela e URL passam pela mesma regra, `normalizarSemente`: inteiro de 0 a
2147483647, sem espaços nas pontas. Vazio, fração, negativo e acima da faixa
são recusados (na tela, com aviso; o boot não começa). Depois do boot a URL
recebe `?semente=&x=&z=`, então recarregar a aba volta ao mesmo mundo. Nas
opções (engrenagem), a categoria **MUNDO E SAVE** mostra a semente e **TROCAR SEMENTE**
guarda as edições e volta à tela (a URL perde semente e canto, o resto fica).
O save continua um por semente: trocar não apaga o de outra.

[`mundo_sementes.test.ts`](../../web/tests/mundo_sementes.test.ts) confere,
em 6 sementes fixas (com 0 e o máximo) e 4 sorteadas de forma fixa, as
regras na bacia do início e nas 8 vizinhas: a janela do boot nasce completa
e com início seco, há lago, rios e lagoas, o rio não sobe de nível, junco e
taboa ficam só na água ou na borda, e a mesma semente repete janela, rios e
plantas.

## Edição e persistência

[`edicao_relevo.ts`](../../web/src/sim/mapa/edicao_relevo.ts) define crateras
e aterros (máximo 256 edições por save, delta limitado a 1,6). O tiro gera
cratera **só com habilidades de teste ligadas**; fundo de cratera vira terra,
remove plantas e recebe escombros. Perto de água, selo pode formar água de
grade. O selo entra no campo (colisão e altura) no quadro do tiro, mas os
chunks que ele alcança são montados de novo **nos quadros seguintes**, até
~4 ms por quadro (`processarRefeitos` em
[`mundo_chunks.ts`](../../web/src/mundo_chunks.ts)). A grama, o relevo, a
margem, a lâmina e a flora desses chunks vêm do Worker do streaming (M-L6,
pedido `soChunks`, com todos os selos); enquanto a resposta não chega o chunk
espera na fila sem montar, e sem Worker (ou após 8 s) monta tudo na thread
principal, como antes. A grama de cada chunk é plantada numa região só dele:
chunks plantados juntos numa região não dão os mesmos cartões. A cena mostra o chunk
velho até o novo ficar pronto, e a troca só acontece se o velho ainda está
guardado. Uma nuvem cobre a espera
([`nuvem_cratera.ts`](../../web/src/sim/nuvem_cratera.ts), desenhada por
[`nuvem_cratera_view.ts`](../../web/src/nuvem_cratera_view.ts)): poeira e
torrões em terra, névoa e gotas se o centro do selo está na água; dura
enquanto algum chunk do selo monta (no mínimo 0,55 s, no máximo 4 s) e some
em 0,7 s. Armadilha: montar tudo no quadro do tiro trava o jogo; o atraso
coberto pela nuvem é de propósito. Se o Worker passar de 4 s, o chão velho
aparece sem nuvem até a troca. As edições ficam em `localStorage`, por semente, via
[`save.ts`](../../web/src/sim/mapa/save.ts) e
[`main.ts`](../../web/src/main.ts); há botão **APAGAR EDIÇÕES** nas opções.
Só grava quando há edição, e um save de build mais novo (versão ou gerador
acima) é recusado e fica intacto: este build não grava por cima dele.
Isso não equivale a salvar posição, população, fogo ou toda a história do
mundo. O desenho de memória G4/G5 ainda é [conceito](../conceito/ecossistema.md).
