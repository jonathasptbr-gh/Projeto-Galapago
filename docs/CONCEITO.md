# Conceito — Projeto Galápago

> **Rascunho para revisão do operador (2026-12-04).** Este texto não decide
> mecânicas, narrativa ou monetização. Substitui a direção antiga guardada no
> git; o [roadmap](ROADMAP.md) contém os itens selecionados.

## Premissa aprovada

Galápago é um jogo sobre **uma criatura e seu desenvolvimento dentro de um
ecossistema**, para **sobreviver e explorar**. O ambiente é o que define a
criatura. Por isso, a prioridade agora é **construir o mundo**: relevo, água,
clima, estações, vegetação e, mais tarde, fauna interligada. O núcleo de jogo
será **redesenhado depois**, com base no mundo que existir, não adaptado sem
revisão do conceito antigo.

O produto atual é a PWA mobile-first em TypeScript + three.js, com um mundo
procedural contínuo por chunks. Há uma criatura controlável com gestos,
clima/vento/água/fogo e flora; **não** há sistema de desenvolvimento ou vida,
nem adversário provisório ou afinidade. O que funciona hoje, inclusive seus
limites, está nos [guias do código](guias/web.md). A visão não transforma
possibilidades em funcionalidades implementadas.

## Próxima construção do mundo

A sequência selecionada pelo operador (revista em 2026-12-13) é: primeiro
**rios, margens e pântano**, um bloco só, com tipos de margem, várzea, o
**pântano** úmido de travessia lenta e neblina baixa, e as plantas de água e
pântano (**F3**); depois **frutos F1** nas árvores e ao longo das estações e
**F2** (arbustos e cobertura do chão). Mais adiante, fauna pequena/grande, memória do
mundo e zonas sazonais podem dar consequência à exploração. O alcance e a
regra de cada item são decididos quando ele entrar em execução; ver
[roadmap](ROADMAP.md), [ecossistema](conceito/ecossistema.md) e
[mundo](conceito/mundo.md).

## Núcleo ainda aberto

Quando o mundo estiver maduro, o operador decidirá: o que a criatura faz para
se manter viva; como percebe e responde ao ambiente; como se desenvolve; qual
o papel de quem joga; quais são riscos, efeitos de ações e linguagem visual
desse desenvolvimento. Vida/dano/morte, destruição e terra/ar/combinações
continuam propostas, **não** regras prontas
([elementos](conceito/elementos.md), [perguntas do núcleo](conceito/nucleo.md)).
A hipótese anterior de drone, dois capítulos, clone/cidade e comunicação
sensorial não se torna cânone por ter existido em estudos passados. Evolução
por vivência, afinidade, loop diário e adversário provisório foram retirados.

**Pedido de revisão ao operador:** esta premissa está fiel? Antes de definir o
núcleo, escolher explicitamente perspectiva do jogador, ciclo de sobrevivência,
forma de desenvolvimento e papel da narrativa; nenhuma dessas escolhas é
pressuposta neste rascunho.
