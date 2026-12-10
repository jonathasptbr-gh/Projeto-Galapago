# Água — bacias, campo e desenho

A [hidrografia](../../web/src/sim/mapa/hidrografia.ts) calcula nascentes,
riachos, rios, lagos, leitos e pântanos pela semente. Chunks vizinhos
amostram a mesma função global, sem um rio que mude ao trocar a janela.
[`mundo_chunks.ts`](../../web/src/mundo_chunks.ts) converte o mapa para
[`Agua`](../../web/src/sim/agua.ts): campo de grade com volume, fluxo e
umidade, com rios e lagos fixos fora das áreas editadas. O ciclo de
[chuva](../../web/src/sim/chuva_agua.ts) alimenta o campo; o tiro da criatura
deposita água **somente** com habilidades de teste habilitadas.

[`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts) desenha poças,
filmes finos e luz por cima do relevo; os leitos e margens usam
[`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts). Uma
[edição de relevo](../../web/src/sim/mapa/edicao_relevo.ts) junto da água pode
abrir água de grade local. Água e fluxo na área sobreposta atravessam a troca
de janela; fora dela não há persistência geral. A regra de travessia — rio,
profundidade e vau — fica em [`mundo.ts`](../../web/src/sim/mundo.ts) e
[`agua.ts`](../../web/src/sim/agua.ts), não no shader.

Na paleta do estilo (E6), a água rasa é turquesa e a funda azul, com reflexo
do céu discreto; os números vêm de [`estilo.json`](../../dados/estilo.json),
como uniforms, sem refazer malha nem mudar nível ou travessia. Veja o
[guia de arte](arte.md#o-visual-do-jogo).

## Contorno da água (A1)

Direção escolhida: cristalino ([estudo](../conceito/agua.md)).
[`sim/agua_margem.ts`](../../web/src/sim/agua_margem.ts) calcula, por
vértice da treliça, a distância horizontal com sinal até a linha d'água
(positiva na água, negativa em terra, grampeada em ±2 u): a travessia de cada
aresta sai da profundidade interpolada e um chanfro propaga. É determinística
e calculada com halo, então chunks vizinhos concordam na divisa (teste em
`terreno_relevo.test.ts`). `margemDoChunk` em
[`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts) a memoriza
por chunk (~27 ms num chunk com água no celular de teste; chunks sem água
saem antes) e a entrega a duas malhas:

- **Lâmina** (`margemAgua`, material em modo `contorno`): água inteira até a
  beira — a margem é a interseção do plano com o chão, com um leve recuo por
  ruído para quebrar trechos retos —, linha de espuma fina e uma marola que
  vai e volta, transparência pela profundidade (o leito aparece no raso).
- **Chão** (`beiraAgua`): terra molhada escura até ~1,35 u da linha d'água e
  verde úmido até 2 u. Isso cobre o chão nu que a grama deixa (ela para pela
  célula `~`, a 0,6 célula), que era a franja verde-néon em degraus.

A cintilação usa dois ruídos em deriva (a de antes, produto de senos, desenhava
uma grade de bolinhas). Ordem de desenho fixa: lagos/rios `renderOrder` 2,
poças da simulação 3, só a face de cima. As poças da simulação continuam com a
borda pela cobertura.

O **canal reto** do rio entrando no lago não é desenho: o meandro da
[hidrografia](../../web/src/sim/mapa/hidrografia.ts) tem envelope que zera na
foz, então o rio chega reto. Mudar isso é mudar a hidrografia (decisão no
[roadmap](../ROADMAP.md#água--visual-e-fluidez)).

**Por fazer:** profundidade, reflexo, brilho e fluidez (A2–A6 no roadmap);
pântano mais comum, andar lento e neblina baixa; vegetação
palustre F3 ([roadmap](../ROADMAP.md)). Não confundir o campo local vivo com
uma simulação global e persistente de todas as bacias.
