# Mundo — mapa, relevo e janela

## Regra e desenho

[`sim/mapa/`](../../web/src/sim/mapa/) gera o mesmo mundo pela semente,
independentemente da ordem dos chunks; [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts)
monta a cena. O mundo não tem borda nem mar: o limite ±2²⁰ células valida
entrada por URL/save. Há 32 px por célula na simulação, chunks de 16×16 e
janela de 5×5 chunks (80×80). A
[`semente.ts`](../../web/src/sim/mapa/semente.ts) lê `?semente=`/`?seed=` e
`?x=&z=` (origem alinhada a 16). A partida começa na margem seca do lago da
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
[`coordenador_janela.ts`](../../web/src/coordenador_janela.ts) pede preparo
antecipado ao [`prefetch_worker.ts`](../../web/src/prefetch_worker.ts), monta
chunks em fatias e troca os ponteiros/rebaseia as posições uma única vez. O
Worker entrega, além do mapa, da vegetação e da grama, os chunks do mapa já
gerados, a margem e a lâmina d'água dos chunks novos
([`margem_chunk.ts`](../../web/src/sim/mapa/margem_chunk.ts)); a cena só
monta as malhas. A margem dele vale enquanto nenhum selo novo mexer no relevo;
com selo novo, o chunk calcula a dele.
Sem janela pronta, espera; perto da borda extrema recorre ao preparo
síncrono, que pode travar o quadro. A cena reaproveita chunks montados e
prepara só os novos. Estado de superfície, água e escavação da área comum é
herdado em [`continuidade.ts`](../../web/src/sim/continuidade.ts); fora dela
pode se perder. Não mover a origem gráfica sem rebase da simulação, da rota,
do traço e da água. Coordenadas globais e geração não devem depender de
`Float32` de GPU longe da origem: amostre no mundo global com números JS e
use coordenadas locais para desenhar.

## Edição e persistência

[`edicao_relevo.ts`](../../web/src/sim/mapa/edicao_relevo.ts) define crateras
e aterros (máximo 256 edições por save, delta limitado a 1,6). O tiro gera
cratera **só com habilidades de teste ligadas**; fundo de cratera vira terra,
remove plantas e recebe escombros. Perto de água, selo pode formar água de
grade. As edições ficam em `localStorage`, por semente, via
[`save.ts`](../../web/src/sim/mapa/save.ts) e
[`main.ts`](../../web/src/main.ts); há botão **APAGAR EDIÇÕES** nas opções.
Isso não equivale a salvar posição, população, fogo ou toda a história do
mundo. O desenho de memória G4/G5 ainda é [conceito](../conceito/ecossistema.md).
