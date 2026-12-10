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

No **estilo novo** (E6), a água rasa é turquesa e a funda azul, com margem
clara e reflexo do céu mais discreto; os números vêm de
[`estilo.json`](../../dados/estilo.json). A chave troca uniforms, sem refazer
malha nem mudar nível, cobertura ou travessia; o antigo mantém a paleta de
cada tipo de água. Veja o [guia de arte](arte.md#o-visual-do-jogo).

**Por fazer:** visual e fluidez da água ([estudo](../conceito/agua.md));
pântano mais comum, andar lento e neblina baixa; vegetação
palustre F3 ([roadmap](../ROADMAP.md)). Não confundir o campo local vivo com
uma simulação global e persistente de todas as bacias.
