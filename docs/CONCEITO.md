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

## Ordem de agora

O mundo base está construído: relevo, rios, margens e pântano, clima e
estações, flora com frutos e arbustos (ver os guias). Em 2026-12-16 o
operador mudou o foco para o **esqueleto jogável**: o núcleo inteiro em
versão crua sobre esse mundo, antes de mais mundo ou acabamento. O trabalho
segue em camadas — **esqueleto → músculo → pele** — e a ordem do músculo
(fauna, genoma, elementos, mundo novo) sai do teste do esqueleto. Ver
[roadmap](ROADMAP.md), [núcleo](conceito/nucleo.md#esqueleto-jogável),
[ecossistema](conceito/ecossistema.md) e [mundo](conceito/mundo.md).

## Núcleo decidido

O operador decidiu o núcleo em 2026-12-14 (sessão de design): quem joga é a
IA do drone, que observa e guia uma criatura por vez — do sinal ao controle
direto conforme o vínculo cresce; a criatura nasce bola de pelo, vira filhote
com arquétipo e depois adulto; necessidades numa barra unificada; morte
permanente, com o jogo seguindo pelo descendente. O detalhe e o que ainda
está aberto moram em [núcleo](conceito/nucleo.md); o calendário em
[biomas](conceito/biomas.md); a história no
[estudo, seção 10](ESTUDO-CONCEITO-NARRATIVO.md).

## Estacionamento

Ideias e retoques do operador que apareceram no meio do caminho. Não é fila: revê-se quando uma camada fecha; retoque de gosto vai para o item 21 do [roadmap](ROADMAP.md), ideia de mecânica para a revisão do músculo. A linha sai no commit que a implementa.

| # | ideia ou retoque | onde |
|---|------------------|------|
| R2 | o fruto das moitas balança com a brisa da copa sem a redução de balanço da moita; conferir no aparelho | flora, frutos |
| R3 | afinar os degraus do Pixel 1/3 (1,5° / 1° / 10 %) se o operador pedir | estilo de imagem |
| R16 | resumo da vida em números na tela da morte (dias, comidas, caças, fugas, dano por causa); rever depois do E6 | morte, HUD |
| CAM1b | o segundo toque pausa a câmera automática do caminho até o fim daquele caminho; um caminho novo a religa | câmera |
| R24 | zoom próximo: além do meio termo com o destino do caminho, deslocar a câmera para o lado (e para baixo) da corrida; correndo para a esquerda, antes da tela girar, o lobo fica à direita da tela, mostrando o que vem pela frente | câmera |
| R20 | espuma da pedra alongada pela correnteza e quase sumindo do lado em que a corrente bate; pedra quase submersa sem ondulação (limiar) | água |
| R21 | plantas e arbustos do sub-bosque "emborrachados" no vento: inclinar fisicamente como as árvores, com pouca desproporção se precisar. Bétulas: tronco mais mesclado e natural, não 2–3 faixas de troncos emendados; conferir se as folhas amarelam no outono | flora, vento, copas |
| R22 | vento visível como fumaça ou vapor, fino e difuso, poucas linhas marcadas (hoje espinha de peixe). Grama e folhas no vento numa mecânica só: grama menor, fina, com a cor do ambiente; mínimo de folhas no ar proporcional às árvores da área, nunca acima das copas | vento visível, flora |
| R23 | sombra das moitas densas (de esconder) enorme e escura, em todas as direções mesmo com sol inclinado; ver se é resquício do arbusto antigo; talvez margens mais vazadas no desenho da sombra, como mudou no arbusto | sombra, beira |
| R25 | peixes fogem para bem longe até um feixe de juncos e somem dentro dele (hoje antes), de preferência indo ao fundo. Borboletas em grupos, perto de flores, não em toda parte. Esquilo entra de cabeça no tronco em vez de sumir de qualquer jeito | peixes, microfauna, esquilo |
| R26 | tempo: velocidade com valores negativos, para parar o dia ou voltá-lo com coerência. Modo foco: ao traçar a caminhada, o mundo inteiro desacelera junto com o animal (vento, rios, outros animais), não só ele | tempo, modo foco |
| R27 | menos samambaias e sub-bosque no mapa: repartir com arbustos pequenos e grama alta. A grama alta também em tufos e montes ocasionais no meio do campo e da floresta, não só na beira dos rios, para dar mais volume aos campos e florestas | flora, mundo |
| R28 | asas dos pássaros: pontas quadradas ou sem ponta; rever o desenho e a dobra ao meio, com biomecânica mais correta | pássaros |
| R29 | cone de transparência (ver o lobo atrás das copas): raio maior perto do lobo, menor perto da câmera; hoje árvore baixa deixa pouca abertura e árvore alta perde todas as copas no furo. Não ligado ao B53 | câmera, copas |
| R30 | som ambiente inconstante: sons de animais coerentes com os animais da área; barulho da água alto e desproporcional, perto do atual só em córregos muito rápidos e íngremes, como no começo da montanha | áudio |
| R31 | contato com árvores na corrida: reduzir um pouco a área, hoje esbarra em árvores sem querer; e chacoalhar a câmera no esbarrão | contato, câmera |
| R32 | outono: versão da grama ou camada extra (se o peso permitir) de folhas secas cobrindo o chão, podendo até substituir a grama normal; manter o deslocamento da grama pelo animal | flora, grama |
| R33 | vitórias-régias (ou similar) nos lagos e rios reagem à passagem do animal, movendo e ondulando | água, flora |
| R34 | animação do esquilo: hoje o corpo fica rígido; deve parecer de esquilo, com a cauda se esticando na corrida | esquilo |
| R35 | inverno: pesquisar quais árvores perdem as folhas; muitas espécies não perdem, e hoje todas perdem | flora, copas, estações |
| R36 | árvore caída: touceira de raízes com tufo de grama de verdade, verdejante, não só cor verde em superfície lisa; e uma pequena cratera no lugar de onde foi arrancada | árvore caída, relevo |
| R37 | árvore caída em 3 seções (touceira, tronco, copa com galhos), reaproveitando o tronco das árvores normais; hoje o tronco é simplificado demais. Refazer a copa: mais achatada, com abertura de galhos na proporção da árvore normal (as vistas são pequenas) | árvore caída |
| R38 | relevo (observação maior): o mapa é plano e liso demais, com inclinações pequenas, nos campos, florestas e demais regiões, não só nas montanhas; usar mais encostas, morros, barrancos e ravinas. Abre espaço para cavernas, tocas e túneis simples, importantes para a narrativa e para vários elementos de interação | relevo, mundo, conceito |
| R39 | flores rasteiras e simplificadas ganham um caule, pois há momentos em que aparecem com pouca grama em volta | flora, flores |
| R40 | planta baixa de folhas largas únicas (um dos tipos de sub-bosque): o 3D está ok, mas as folhas grandes de polígonos simples mostram a falta de textura; dar um desenho básico à superfície das folhas (nervuras etc.) | flora, sub-bosque |
