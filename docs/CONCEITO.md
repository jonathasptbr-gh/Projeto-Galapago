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

## Núcleo decidido

O operador decidiu o núcleo em 2026-12-14 (sessão de design): quem joga é a
IA do drone, que observa e guia uma criatura por vez — do sinal ao controle
direto conforme o vínculo cresce; a criatura nasce bola de pelo, vira filhote
com arquétipo e depois adulto; necessidades numa barra unificada; morte
permanente, com o jogo seguindo pelo descendente. O detalhe e o que ainda
está aberto moram em [núcleo](conceito/nucleo.md); o calendário em
[biomas](conceito/biomas.md); a história no
[estudo, seção 10](ESTUDO-CONCEITO-NARRATIVO.md).
