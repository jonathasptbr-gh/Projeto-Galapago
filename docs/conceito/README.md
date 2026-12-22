# Conceito — índice

O que o jogo quer ser e ainda não é. O que já existe está nos [guias](../guias/web.md); a ordem, no [roadmap](../ROADMAP.md). Conceito não autoriza código: a direção o fecha com o operador antes de um item entrar na fila.

## Premissa (regra do operador)

Um jogo sobre **uma criatura e o desenvolvimento dela num ecossistema, para sobreviver e explorar**. O ambiente define a criatura. O jogador é uma IA dentro de um corpo biológico artificial, e uma vida é uma partida (ver o [mapa](#mapa)).

## Princípios do mundo

- **Realidade ilustrada:** o mundo parte da ecologia real, simplificada e um pouco caricata. A referência é a chuva, as poças e o alagamento que já existem.
- **O lugar tem consequência, não rótulo:** o pântano não é um lugar de medo, é um ambiente úmido o tempo todo, bonito no sol e inconveniente de cruzar; tudo nele segue dessa umidade.
- **Mundo contínuo:** sem mar nem borda. Mudar o gerador preserva divisores, rios, margens, bacias e o encaixe dos chunks.

## Mapa

| documento | o que guarda | itens |
|---|---|---|
| [núcleo](nucleo.md) | premissa, sintonia, saúde, desenvolvimento, filhote, metamorfose, elementos, cenário destrutível | 11 a 15 e 20 |
| [narrativa](narrativa.md) | pesquisador, simulação, filhote órfão, final | 18 e 19 |
| [ecossistema](ecossistema.md) | teia de fauna, microfauna, mundo que se lembra | 6 a 10 |
| [biomas](biomas.md) | mapa global, faixas de clima, gelo | GL2 a GL7 |
| [montanha](montanha.md) | plano do bioma de montanha e as 10 decisões | M1 a M11 |
| [estilo](estilo.md) | direção visual e cortes do modo Artístico | AC11b, 5b e 21 |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho: os do operador e, no fim (DS), propostas técnicas que sobraram dos estudos.

Cada linha já tem o seu item no [roadmap](../ROADMAP.md) (coluna *item*), que diz quando se faz; aqui fica o detalhe do pedido. Ideia nova entra sem item, e a gerência a encaixa com o operador. A linha sai no commit que a implementa.

| # | item | ideia ou retoque | onde |
|---|------|------------------|------|
| R2 | RT4 | o fruto das moitas balança com a brisa da copa sem a redução de balanço da moita; conferir no aparelho | flora, frutos |
| R3 | 21 | afinar os degraus do Pixel 1/3 (1,5° / 1° / 10 %) se o operador pedir | estilo de imagem |
| R16 | 11 | resumo da vida em números na tela da morte (dias, comidas, caças, fugas, dano por causa); rever depois do E6 | morte, HUD |
| CAM1b | RT2 | o segundo toque pausa a câmera automática do caminho até o fim daquele caminho; um caminho novo a religa | câmera |
| R24 | RT2 | zoom próximo: além do meio termo com o destino do caminho, deslocar a câmera para o lado (e para baixo) da corrida; correndo para a esquerda, antes da tela girar, o lobo fica à direita da tela, mostrando o que vem pela frente | câmera |
| R20 | RT7 | espuma da pedra alongada pela correnteza e quase sumindo do lado em que a corrente bate; pedra quase submersa sem ondulação (limiar) | água |
| R21 | RT4 | plantas e arbustos do sub-bosque "emborrachados" no vento: inclinar fisicamente como as árvores, com pouca desproporção se precisar. Bétulas: tronco mais mesclado e natural, não 2–3 faixas de troncos emendados; conferir se as folhas amarelam no outono | flora, vento, copas |
| R22 | RT3 | vento visível como fumaça ou vapor, fino e difuso, poucas linhas marcadas (hoje espinha de peixe). Grama e folhas no vento numa mecânica só: grama menor, fina, com a cor do ambiente; mínimo de folhas no ar proporcional às árvores da área, nunca acima das copas | vento visível, flora |
| R23 | RT4 | sombra das moitas densas (de esconder) enorme e escura, em todas as direções mesmo com sol inclinado; ver se é resquício do arbusto antigo; talvez margens mais vazadas no desenho da sombra, como mudou no arbusto | sombra, beira |
| R25 | RT1 | peixes fogem para bem longe até um feixe de juncos e somem dentro dele (hoje antes), de preferência indo ao fundo. Borboletas em grupos, perto de flores, não em toda parte. Esquilo entra de cabeça no tronco em vez de sumir de qualquer jeito | peixes, microfauna, esquilo |
| R26 | RT2 | tempo: velocidade com valores negativos, para parar o dia ou voltá-lo com coerência. Modo foco: ao traçar a caminhada, o mundo inteiro desacelera junto com o animal (vento, rios, outros animais), não só ele | tempo, modo foco |
| R27 | RT4 | menos samambaias e sub-bosque no mapa: repartir com arbustos pequenos e grama alta. A grama alta também em tufos e montes ocasionais no meio do campo e da floresta, não só na beira dos rios, para dar mais volume aos campos e florestas | flora, mundo |
| R28 | RT1 | asas dos pássaros: pontas quadradas ou sem ponta; rever o desenho e a dobra ao meio, com biomecânica mais correta | pássaros |
| R29 | RT2 | cone de transparência (ver o lobo atrás das copas): raio maior perto do lobo, menor perto da câmera; hoje árvore baixa deixa pouca abertura e árvore alta perde todas as copas no furo. | câmera, copas |
| R30 | RT3 | som ambiente inconstante: sons de animais coerentes com os animais da área; barulho da água alto e desproporcional, perto do atual só em córregos muito rápidos e íngremes, como no começo da montanha | áudio |
| R31 | RT2 | contato com árvores na corrida: reduzir um pouco a área, hoje esbarra em árvores sem querer; e chacoalhar a câmera no esbarrão | contato, câmera |
| R32 | RT6 | outono: versão da grama ou camada extra (se o peso permitir) de folhas secas cobrindo o chão, podendo até substituir a grama normal; manter o deslocamento da grama pelo animal | flora, grama |
| R33 | RT7 | vitórias-régias (ou similar) nos lagos e rios reagem à passagem do animal, movendo e ondulando | água, flora |
| R34 | RT1 | animação do esquilo: hoje o corpo fica rígido; deve parecer de esquilo, com a cauda se esticando na corrida | esquilo |
| R35 | RT6 | inverno: pesquisar quais árvores perdem as folhas; muitas espécies não perdem, e hoje todas perdem | flora, copas, estações |
| R36 | RT5 | árvore caída: touceira de raízes com tufo de grama de verdade, verdejante, não só cor verde em superfície lisa; e uma pequena cratera no lugar de onde foi arrancada | árvore caída, relevo |
| R37 | RT5 | árvore caída em 3 seções (touceira, tronco, copa com galhos), reaproveitando o tronco das árvores normais; hoje o tronco é simplificado demais. Refazer a copa: mais achatada, com abertura de galhos na proporção da árvore normal (as vistas são pequenas) | árvore caída |
| R38 | RT8 | relevo (observação maior): o mapa é plano e liso demais em todas as regiões, não só nas montanhas; usar mais encostas, morros, barrancos e ravinas. Abre espaço para cavernas, tocas e túneis simples, importantes para a narrativa e para vários elementos de interação | relevo, mundo, conceito |
| R39 | RT4 | flores rasteiras e simplificadas ganham um caule, pois há momentos em que aparecem com pouca grama em volta | flora, flores |
| R40 | RT4 | planta baixa de folhas largas únicas (um dos tipos de sub-bosque): o 3D está ok, mas as folhas grandes de polígonos simples mostram a falta de textura; dar um desenho básico à superfície das folhas (nervuras etc.) | flora, sub-bosque |
| DS1 | 22 | sombra da copa com 1 amostra em vez de 5 (etapa `copas-sombra-1-amostra`): 0,5–1,5 ms estimados, borda da sombra um pouco mais dura | desempenho, item 22 |
| DS2 | 22 | com o sol baixo a sombra é redesenhada em todo quadro (`SOL_BAIXO`); reaproveitá-la pouparia até ~14 ms ao amanhecer e ao entardecer, estimados | desempenho, item 22 |
| DS3 | 22 | tronco simplificado no zoom afastado: tronco e galho são 40–55 % dos triângulos da árvore; a etapa `troncos` mede o teto | desempenho, item 22 |
| DS4 | 22 | um desenho por espécie na janela, juntando os trechos; antes, medir a CPU do `render` | desempenho, item 22 |
| DS5 | RT9 | `flora_t3.json` (6,4 MB) em binário lido no Worker, e o atlas só com os 2 canais que o jogo lê: ganha abertura e memória, não fps | abertura |
| DS6 | 22 | grama mais larga e com menos lâminas no zoom afastado, no mesmo volume; esbarra na regra da densidade, então só com o sim do operador | grama |
| DS7 | 22 | reflexo da água em meia resolução ou reaproveitado: só experimento, com a imagem parada igual e sem fantasma andando | água |
| DS8 | GL5 | precisão longe da origem (além de ~20 mil células): sombra do sol, grão do chão, cor sorteada de folhas, grama e flores e a queda das folhas (`glslHash`, por seno); caminho: hash inteiro, como o `aguaHash`. Antes do GL5 ou junto | mundo |
| DS9 | RT7 | V do rastro (pedra, tronco, animal) refeito a partir da espuma e da ondulação de hoje, nunca em camada separada; casa com o R20 | água |
| DS10 | RT7 | grama sob a poça: a grama não lê a água, e a poça no gramado some sob as lâminas; deitar ou encurtar a grama ali custa uma leitura por tufo | água, grama |
| DS11 | RT7 | margem do rio que segue o chão: a água recua onde a borda sobe e entra onde baixa; hoje a largura ondula só por ruído | água |
| DS12 | RT8 | umidade mais esticada, para andar no eixo x trocar de bioma mais depressa | mundo |
| DS13 | RT4 | espécies novas de sub-bosque, além das que existem (adiado no FL1) | flora |
| DS14 | 22 | ritmo do quadro: o Chrome do Android para em 60 Hz e talvez suba a 120 com o dedo na tela; medir com e sem toque e decidir se trava em 60. `depth: false` no canvas pouparia só memória | desempenho, item 22 |
| DS15 | RT9 | canal de teste separado do jogo publicado, para o operador ver uma mudança antes de ela ir ao ar | publicação |
| DS18 | RT4 | depois de uma cratera que muda a água, a mancha de flor só se acerta quando ela anda ou a estação muda (visto no B63) | flora, cratera |
| DS19 | RT9 | push só de docs publica o que está em `main` sem esperar os e2e do commit de código anterior, se ele ainda está no CI; o workflow deveria esperar | publicação |
