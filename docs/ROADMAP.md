# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias e no git; linhas antigas, no [histórico](ROADMAP-HISTORICO.md) até a limpeza apagá-lo.

## Agora

- **Limpeza da revisão completa**, 9 lotes em ordem, uma sessão cada: [lista de trabalho](revisao/2026-12-19.md). Nada muda na tela, salvo o lote de bugs.
- Só o operador abre sessões, uma por vez, até o último lote. Depois, a gerência abre até o número que ele puser aqui.
- Próximo: lote 5, custo escondido.
- Em paralelo, sem sessão: o operador joga o esqueleto (E6).

## Decisões pendentes

1. **Visibilidade (AC20):** quais das 8 propostas do [estudo](estudos/visibilidade/README.md) viram lote; o cruzamento com o MAPA DE TESTES da 0.1.213 já está lá. Espera o fim da limpeza.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Montanha:** as [10 decisões](conceito/montanha.md#decisões-para-o-operador) antes do bloco de montanha, junto da revisão da neve (5b).
4. **Chaves de desempenho ainda abertas:** ficam como estão (decisão 1 da revisão); a lista está no resumo do XC no [apêndice](revisao/2026-12-19-achados.md).

## Bugs

Os 40 bugs da revisão completa (14 médios) estão no apêndice e saem no lote 6 da limpeza. Aqui ficam os relatados pelo operador; cada lote sai da tabela quando publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B53 | galhos sem folha em árvores no verão, com COPA T3 COMPACTA desligada e ligada (0.1.213); a pista dos atributos compactos não se sustentou. Operador (12-20): nunca diante da câmera, só fora dela; suspeita de bug no carregamento do mapa | flora, copas | causa não achada; a limpeza procura causa comum |
| B54 | TELEPORTE e estações do MAPA DE TESTES erradas: na mata e no lago com árvores não há árvore à vista; os lugares do TELEPORTE não levam aonde dizem (0.1.213) | teleporte, mapa de testes | aberto |
| B55 | CONTORNO NA LINHA D'ÁGUA ligado espuma a superfície inteira da água, não só a linha de contato (0.1.213) | água | aberto; a chave nasce desligada |
| B56 | pico de CPU da microfauna: `vida_micro` até 72 ms nos 4 registros da 0.1.213; maior tranco de CPU hoje. Suspeitos: `beiraDoSapo` na 1ª célula de sapo e o `refazer` da microfauna | microfauna | aberto; parte no lote 5 da limpeza |
| B57 | tranco de 0,65 s no `render` a meio do jogo (0.1.212) e de 0,11 s (0.1.213); suspeita: programa novo compilando | render | aberto |
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B59 | enchente: (1) sombra dos juncos cortada nos limites do rio, mesmo com a água plana passando dele; (2) no início do alagamento, barranco de lama destacado entre a margem da enchente (bem azul) e a margem original do rio (operador, 2026-12-20) | enchente, sombra, lama | aberto |
| B46 | com o traço ao longo de um tronco caído em terra firme, ela pula para cima do tronco duas vezes | contato | ver no E6 se incomoda |
| B32 | cratera em terra cortada por uma borda reta por alguns quadros, até a próxima troca de janela (suspeita: máscara da grama da janela) | cratera, grama | a confirmar no aparelho |

## Esqueleto — o jogo em versão crua (Agora)

O esqueleto existe: necessidades, barra, comer, beber, dormir, frio, perigo e caça, fases, relatório e o save da vida ([guia da criatura](guias/criatura.md)). Aceite: dá para morrer disso e dá para evitar, jogando no celular.

| # | item | o que entrega |
|---|------|---------------|
| E6 | **Jogar o esqueleto** — em jogo livre, sem segurar publicações | o operador joga vidas inteiras, ouvindo o som e conferindo o B46; a direção leva um roteiro curto de perguntas (do que sentiu falta, o que foi chato, onde o mundo ajudou ou atrapalhou); as respostas decidem a ordem do músculo; os números provisórios de perigo e fases se ajustam num lote depois |

## Acabamento — fila única, ao lado do esqueleto

Uma sessão por vez, na ordem, com o "sim" do operador. Cada lote que precisa de medida traz a sua etapa ABBA no TESTE DE GPU.

| # | item | o que entrega |
|---|------|---------------|
| AC11b | **Modo Artístico: cortes** | o modo econômico: pintura com formas, cores e materiais da cena mudados antes do passe; os cortes C1–C12 do [estudo](ESTUDO-ARTISTICO.md); toda mecânica de jogo visível (frutos em destaque). Depois da fila do Natural |
| AC9b | **Instância em 2 `vec4`** | no lugar da matriz de instância; mexe em todo patch que lê a matriz |

## Músculo — depois do teste do esqueleto

A ordem sai do E6; a lista é o estoque por sistema, não uma sequência. Cada grupo já tem conceito; o drone saiu (premissa do [núcleo](conceito/nucleo.md): IA num corpo, sintonia, uma vida é uma partida).

**Fauna** ([ecossistema](conceito/ecossistema.md)):

| # | item | o que entrega |
|---|------|---------------|
| 6 | **Microfauna** | reação a clima e fogo, espécies a mais |
| 7 | **Arquétipos da fauna** | presa (coelho, cervo), manada (bisão), predador (lobo, víbora, águia), oportunista (javali) |
| 8 | **Fauna grande** | os animais do item 7, com movimento sazonal vale/serra; substituem os caçadores do esqueleto |
| 9 | **IA dos animais** | buscar água e comida, fugir de fogo e predador, migrar, caçar, disputar território |
| 10 | **Memória do mapa e zonas por estação** | marcas locais que envelhecem (colheita, derrubada, queimada) e registro pequeno de população; escassez local empurra a exploração |

**Criatura** ([núcleo](conceito/nucleo.md)):

| # | item | o que entrega |
|---|------|---------------|
| 11 | **Saúde completa** | a barra no desenho final, linguagem corporal (medo, vontades, personalidade), cargas de salvamento ocultas e raras |
| 12 | **Adaptação completa** | arquétipo pelo filtro do ambiente vivido, relatório com todas as categorias, espécie variável, ritmo real das fases |
| 13 | **Elementos** | só no adulto, como build refazível vinda de comida rara num lugar certo (e caça); antes, rever a [tabela](conceito/tabela-elementos-criatura.md) |
| 14 | **Sinal e sintonia** | o gesto vira pedido que a criatura atende conforme a sintonia (necessidade atendida, sinal coerente, tempo junto); gestos como sinais que ela aprende |
| 15 | **Genoma** | poucos genes legíveis; herdam-se personalidade e tendências, não o corpo |
| 20 | **Cenário destrutível** | vegetação removida por elementos, árvore que cai pelo impacto, tronco vira obstáculo, rebrota |

**Narrativa** ([estudo](ESTUDO-CONCEITO-NARRATIVO.md)): **18** mensagens com o pesquisador (relatório noturno como canal, ambíguo até o fim); **19** eventos narrativos procedurais (anomalia, falha; a simulação revelada só no fim).

**Mundo que a gameplay pedir** ([biomas](conceito/biomas.md), [montanha](conceito/montanha.md)):

| # | item | o que entrega |
|---|------|---------------|
| GL2 | **Clima pelo lugar** | temperatura, chuva e neve pela posição; neve permanente na calota |
| GL3 | **Flora por faixa** | espécies frias já modeladas postas por faixa; linha de árvore; tundra |
| GL4 | **Água fria e gelo** | gelo sazonal e permanente; gelo fino quebra; rio menor no frio |
| GL5 | **Calota infinita** | deserto de neve sem alimento; avançar parece infinito, voltar tira rápido |
| GL6 | **Sol pela latitude** (opcional) | dia longo no verão do frio, sol como bússola |
| GL7 | **Faixas quentes** (futuro) | estepe, deserto, savana; pede rever o modelo de globo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, lapas, flora alpina, neve e gelo, clima ([plano](conceito/montanha.md#proposta-de-roadmap)); antes, a decisão pendente 3 |

## Pele — depois do músculo

| # | item | o que entrega |
|---|------|---------------|
| 5b | **Revisão visual da neve** | levantar com capturas (chão, copas, flora, água, criatura, céu, partículas, transições) e corrigir; a chuva é a referência |
| 21 | **Calibragem visual** | passada única sobre luz, paleta, neblina, partículas, UI e feedback; ataca o Estacionamento de uma vez |
| 22 | **Otimização final** | o que sobrar do acabamento, com a fauna e a criatura na conta: 60 fps no celular alvo |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho. Não é fila: revê-se quando uma camada fecha. Retoque de gosto vai para o item 21; ideia de mecânica, para a revisão do músculo.

| # | ideia ou retoque | onde |
|---|------------------|------|
| R2 | o fruto das moitas balança com a brisa da copa sem a redução de balanço da moita; conferir no aparelho | flora, frutos |
| R3 | afinar os degraus do Pixel 1/3 (1,5° / 1° / 10 %) se o operador pedir | estilo de imagem |
| R16 | resumo da vida em números na tela da morte (dias, comidas, caças, fugas, dano por causa); rever depois do E6 | morte, HUD |
| CAM1b, R24 | segundo toque pausa a câmera automática até o fim daquele caminho; caminho novo a religa. Zoom próximo: deslocar a câmera também para o lado (e para baixo) da corrida, o lobo fica do lado oposto da tela, mostrando o que vem pela frente | câmera |
| R20 | espuma da pedra alongada pela correnteza e quase sumindo do lado em que a corrente bate; pedra quase submersa sem ondulação (limiar) | água |
| R21 | plantas e arbustos do sub-bosque "emborrachados" no vento: inclinar fisicamente como as árvores, com pouca desproporção se precisar. Bétulas: tronco mais mesclado e natural, não 2–3 faixas de troncos emendados; conferir se as folhas amarelam no outono | flora, vento, copas |
| R22 | vento visível como fumaça ou vapor, fino e difuso, poucas linhas marcadas (hoje espinha de peixe). Grama e folhas no vento numa mecânica só: grama menor, fina, com a cor do ambiente; mínimo de folhas no ar proporcional às árvores da área, nunca acima das copas | vento visível, flora |
| R23 | sombra das moitas densas (de esconder) enorme e escura, em todas as direções mesmo com sol inclinado; ver se é resquício do arbusto antigo; talvez margens mais vazadas no desenho da sombra, como mudou no arbusto | sombra, beira |
| R25 | peixes fogem para bem longe até um feixe de juncos e somem dentro dele (hoje antes), de preferência indo ao fundo. Borboletas em grupos, perto de flores, não em toda parte. Esquilo entra de cabeça no tronco em vez de sumir de qualquer jeito | peixes, microfauna, esquilo |
| R26 | tempo: velocidade com valores negativos, para parar o dia ou voltá-lo com coerência. Modo foco: ao traçar a caminhada, o mundo inteiro desacelera junto com o animal (vento, rios, outros animais), não só ele | tempo, modo foco |
| R27 | menos samambaias e sub-bosque no mapa: repartir com arbustos pequenos e grama alta. A grama alta também em tufos e montes ocasionais no meio do campo e da floresta, não só na beira dos rios, para dar mais volume aos campos e florestas | flora, mundo |
| R28 | asas dos pássaros: pontas quadradas ou sem ponta; rever o desenho e a dobra ao meio, com biomecânica mais correta | pássaros |
| R29 | cone de transparência (ver o lobo atrás das copas): raio maior perto do lobo, menor perto da câmera; hoje árvore baixa deixa pouca abertura e árvore alta perde todas as copas no furo. Não ligado ao B53 | câmera, copas |

## Regras da lista

- O operador aprova; a gerência transforma em lote; a sessão mexe só na linha do próprio item e a tira no commit que publica.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.
- Observação sobre a etapa recém-entregue vira uma rodada de ajuste dentro dela; desejo novo vai para o Estacionamento, nunca para o meio da fila.

## Blocos fechados

O que existe e cada decisão do operador estão nos guias; o detalhe de cada etapa, no git.

## Fora do roadmap (confirmados)

- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25). O esqueleto não é a fatia vertical: a fatia é um pedaço polido; o esqueleto é o jogo inteiro em versão crua.
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa simplificada (D-L3, rejeitada no aparelho); aquarela e chão pintado do ESTILO2; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho no item 19.
