# Roadmap

Lista única. Método no [protocolo](PROTOCOLO-AGENTES.md); regras do produto no [contrato](../AGENTS.md#regras-do-produto); o feito, nos guias.

## Agora

- **Ordem (operador):** o **esqueleto do jogo novo, de ponta a ponta** e cru; e, só depois do teste dele, mecânicas novas, mapas e retoques. **Em paralelo** (operador) o que não mexe nos mesmos arquivos, também entre uma etapa e a seguinte.
- **A organização rendeu?** (operador) Contas em 14 e 28/01, com `tools/reavaliar.sh --registro`: de 77 consertos, 27 de esquecimento ou dois donos (meta: metade) e 16 de pergunta repetida (meta: 1 em 20).
- **Meta atual:** a [de folga](../AGENTS.md#regras-do-produto). **Objetivo final:** 60 reais o tempo todo, sem travada, e uns 100 de potencial em todos os lugares. S20 FE: só teste eventual (operador).
- **S24 em economia de energia, quente e sem limite:** com a ordem nova das copas, na pior volta, sombra 66, lago 79, montanha 83, mata 84, tudo junto 94. Na corrida, 12 engasgos de 33 ms. **Falta** repetir com dois mapas de sombra e olhar o PÔR DO SOL.
- **Água nova, só o S24 responde:** `agua-traco` em `e-agua` e `e-montanha` (a memória da quarta cor) e a sombra dos troncos e pedras do fundo.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- **Até 5 sessões de trabalho** ao mesmo tempo (operador), com as decisões fechadas antes; cada lote é pedido por ele.

## Decisões pendentes

1. **Cortes sem mudar a imagem: liberados** (operador), com antes e depois que o prove.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s.
3. **Núcleo e narrativa:** o que falta fechar, sem pressa (trava só E6j e E6k): desequilíbrios, pressão e o final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).

## Bugs

Saem quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B103 | a perna da filhote estica ao andar, mais na encosta: o ritmo do clipe e `trava_max` não seguem o porte. No adulto, só em parede de ~70° | criatura | aberto |
| B105 | na passagem, a dobra salta num quadro quando nasce uma amostra nova da passada (a cada 0,3 u): na grama alta e, por herança, na flor; flor quase na linha do corpo e a haste do sub-bosque trocam de lado. A taboa (`macio`) só salta na decolagem e no pouso | passagem | a olhar no aparelho |
| B84 | sobram pontos raros de rio em crista na coroa da montanha: rente a uma lagoa, até 0,5 u (64, (-1075, 612)); e de 455 a 480 u do cume, onde a correção ainda está entrando, até 1,2 u (30, (920, 983)) | água, relevo | aberto, sem pressa |
| B108 | água até 0,8 u no ar onde dois rios de alturas diferentes se encostam (42, (-654, -105); 14, (-833, 443)): o teto do nível não sabe da beira. O conserto óbvio faz degrau de até 0,5 u dentro da água e pede `margemFirme` lendo mais perto da beira | água | aberto, sem pressa |
| B132, B138 | em cerca de 1 em 30 cachoeiras a pedra da soleira fura a lâmina na quina, onde a água dobra para cair (54 em 1557; semente 2024, (-755, 64)): a curva da água ali desce mais que a pedra. B138: riacho em zigue-zague (42, (-122, -300)) | água | aberto, sem pressa |
| B128 | no lago do alto, a água acaba em parede de até 0,8 u onde o ponto do eixo mais perto pula de uma volta à outra (2024, (-610, -23)); o conserto muda a forma do lago: imagem antes. No poço das cachoeiras sobra até 0,5 u, causa não provada | água | aberto, sem pressa |
| B110, B123, B126, B142 | tufos sob a crista da margem: 5 cm (6, 11, 14), 10 (262301052); B142, na água (777, (40, 42)); junco na divisa (lido). B126 (42): 44 de 121 chunks mudam na borda da janela; bebedouro corta em x=224 | flora | aberto, sem pressa |
| B127 | em cerca de 1 em 10 cachoeiras em coluna a lâmina acaba antes da borda, e o fundo escuro aparece entre ela e a soleira (2024, (-853, 74)); causa não provada | água | aberto, sem pressa |
| B114 | a sombra da samambaia e dos arbustos não segue o ângulo do sol (operador): causa não provada; suspeita, a sombra alargada em volta do pé. Também não segue a planta que dobra no esbarrão (até ~0,5 u): medir o custo antes | sombra, flora | **a seguir** |
| B130 | onde uma lagoa de baixada sem saída encosta na de uma planície, a ponta de um braço de até 5 cm de fundo (~9 u²) fica seca (1 em 94 sementes; 25, (785, -1190)) | água | aberto, sem pressa |
| B131 | dente seco de até ~1,2 × 0,4 u na beira do lago ou poço largo que deságua por uma saída estreita: o estreitamento da lâmina na borda da queda corta também a beira do lago (4 em ~800; 2024, (-795, 172)) | água | aberto, sem pressa |
| B118 | sombra com o sol a 8° ou menos: num ensaio a troca de mapa aparecia um pouco (1,26×), sem causa; de 8° a 5,7°, a lua e o lobo correndo e pulando não foram vistos em movimento. Se aparecer, encurtar a mistura. Raro: na troca de janela falta uma sombra (e2e `sombra_teto`), causa não provada | sombra | a olhar no aparelho |
| B122, B125 | bote em pedra alta volta num quadro; rodear em campo denso pode não acabar; dedo lento corta a corrida e entra no rio antes da ponte | criatura | aberto |
| B121 | casos raros dos bichos, lidos: ao sair do seco, o peixe não confere o desnível (`aguaVizinha`, `sairDoSeco`) nem a queda que corta a célula do junco na margem; pássaro do chão sem terra seca perto pousa na água; esquilo em buraco de árvore baixa queima (`passoDoFogo`) | fauna | aberto, sem pressa |
| B140 | a árvore caída, do mapa ou cortada, não queima, e devia (operador): o fogo só tem capim, arbusto e árvore em pé (lido) | fogo, flora | aberto |
| B141 | garça: dedo lento, paradinhas; dedo que treme parado: passa ~2 m do fim (o fim anda junto); na árvore, traçando, pousa; raro: pousa onde não cabe; vira bisão no alto: patas juntas | criatura | aberto |
| B143 | menu (lido): o animal pode dormir dentro do tronco cortado e salvo; pinça logo após JOGAR salta ~13%; toque no fim da carga aciona botão invisível; erro logo após a carga não avisa; virar o aparelho arrastando salta a vista; Enter no arrasto o deixa girando | menu | aberto |
| B136, B139, B144 | urze dentro da pedra, no pé das formações; faixa verde lisa, sem grama, em barranco de lago (42, (157, -72)); nenúfar sobre a pedra | flora | aberto |
| B145 | lobo que se desvia: se para de correr no meio da volta, pisa até ~2 px na falésia (a conferência do chão aceita passo miúdo); parado no beco, não vira para o dedo; nas teclas, raspando no barranco, raro, pisca entre parar e galopar | criatura | aberto, raro |
| B146 | joystick: o dedo em arco, parado mais de ~0,7 s no meio (menos com o giro rápido), pode parar e inverter o animal: a câmera já virou, e o resto do arco cruza o centro. Teclado, de longe: a vista ainda fica para trás de quem corre ou voa | câmera | aberto, sem pressa |
| B137 | o fruto da árvore cortada some se o relógio volta no menu; sem visita por mais de um ano, pode voltar ao chão (lido) | flora | aberto, raro |
| B134 | a folha do pulo fura o barranco a prumo; o vento tira folha do capim queimado; na corrida, a lâmina do lago atravessa o tronco que sai da água; brasa apagada pode voltar longe; a giesta da serra queima como mato baixo; a árvore já queimada segue na conta da chama: cratera até ~370 ms | vento, água | aberto |

## Esqueleto — o jogo novo, em versão crua (Agora)

Entra por cima do de hoje ([criatura](guias/criatura.md), [fauna](guias/fauna.md)), sem opção em ⚙ e no mapa de hoje (operador), em corpos de formas simples.

Aceite: joga-se do começo ao fim no celular, e dá vontade de tentar de outro jeito. Uma sessão por etapa, nesta ordem; E6c, E6h e E6i, em paralelo.

| # | item | o que entrega |
|---|------|---------------|
| E6b | **[Formas](conceito/nucleo.md#formas)** | a pedra solta e os novos limites do lobo; os golpes da cobra e da garça; o bisão pasta; abaixar-se |
| E6c | **Os quatro no mundo** | fauna abundante, cada espécie com o seu jeito de viver e de ser observada; silhueta; a espécie lembra quem a caçou |
| E6d | **[Elementos](conceito/nucleo.md#elementos)** | as quatro plantas, barra em camadas, adereços |
| VF1 | **[Vento e fogo, o resto](conceito/desafios.md#vento-e-fogo-vf1)** (operador) | fumaça em nuvem (R66), sem a mancha quadriculada que a de noite tem perto do fogo; copa cortada conta verde |
| E6e, E6f | **[Habilidades](conceito/habilidades.md)** | terra e vento; depois fogo e água, nos quatro animais |
| E6g | **Perigo e morte** | vida escondida, comida de cada um, animal debilitado, queda que machuca, volta como Anuaf |
| LU1 | **[Combate e builds](conceito/combate.md)** | luta de leitura com o tempo lento; a build de um elemento montada no recanto; antes, as [perguntas](conceito/combate.md#perguntas-abertas) com o operador |
| E6h | **[Recanto e mapa](conceito/desafios.md#marcos-mapa-e-rumo)** | recanto (imagem antes) para dormir, renascer e escolher o animal; mapa com ponto marcado; estação de 7 dias, lua de 9, noite acelerada |
| E6i | **[Nascente entupida](conceito/desafios.md#a-nascente-entupida-primeira-prova-do-jogo)** | riacho que seca e volta, tronco que queima, os vários jeitos de resolver |
| E6j, E6k | **Desequilíbrios; começo e fim** | os primeiros que pioram se ignorados; o menu onde a pessoa saiu, falas do pesquisador e final, em texto cru; quais e o final, a fechar com o operador |

## Mecânicas novas — depois do teste do esqueleto

A ordem sai do teste. O detalhe dos R está no [Estacionamento](conceito/README.md#estacionamento).

| # | item | o que entrega |
|---|------|---------------|
| CT1 | **[Controles, o resto](conceito/controles.md)** | só depois de todo o esqueleto (operador): joystick na tela, em pé e deitado, com botões; teclado e mouse; mira sem caminho; sai a barra do topo que gira a câmera (R55) |
| FC1 | **Modo foco** | parar o dedo no desenho acinzenta a tela e marca alimento, elemento, animal, perigo e rastro ([núcleo](conceito/nucleo.md#modo-foco-decidido-pelo-operador)) |
| ES1 | **Escalada** | três alturas fixas, traço que mostra o arco do pulo e onde não passa, apoio igual ao topo desenhado ([núcleo](conceito/nucleo.md#escalada-decidido-pelo-operador)); o pulo da beira pelo caminho (R50) |
| CB1 | **[Câmera baixa](conceito/controles.md#câmera-baixa-decidido-pelo-operador) e visão a distância** | ensaio de imagens, mundo ao longe (R46), câmera livre; câmera automática na diagonal (R54) |
| 20 | **Cenário destrutível** | árvore que cai pelo impacto, tronco que vira obstáculo, rebrota |
| 6 a 10 | **Fauna viva** ([ecossistema](conceito/ecossistema.md)) | microfauna a mais; coelho, cervo, águia e javali; buscar água e comida, caçar, migrar, disputar território; o mundo que guarda marcas |
| RE1 | **Raros e eventos** | [animais raros](conceito/combate.md#raros-e-variantes-decidido-pelo-operador) e variantes de habilidade; pequenas interações |
| 18, 19 | **[Narrativa](conceito/narrativa.md)** | falas do pesquisador, cada vez mais raras; anomalias e falhas por regra; a simulação revelada só no fim |

## Mapas e ambientação

| # | item | o que entrega |
|---|------|---------------|
| R47 | **Água do mundo** | nascente do tamanho do rio, por imagens, em etapas; fio de água na ravina (R44) |
| R49 | **Montanha, o que falta** | quedas à vista da trilha, platôs com plantas e bichos por altura; do [plano](conceito/montanha.md#proposta-de-roadmap), já no jogo a forma, a água e as trilhas de uma por semente, faltam os maciços a mais, a flora alpina, o clima e o abrigo (M8 a M11); vida no cume (LC12). Raro: barranco de 69° (semente 300) |
| LC6 | **Pântano como brejo de amieiros** | chão encharcado, poça escura, árvore de pé na água |
| GL2 a GL5 | **Mundo frio** ([biomas](conceito/biomas.md)) | nesta ordem: clima pelo lugar, bolsões frios (LC9), mata fria, taiga e turfeira (LC13 a LC15) com a flora por faixa, tundra, gelo, calota infinita, com a precisão longe da origem (DS8) antes |
| LC16 | **Vale cárstico e cavernas** | com tocas e túneis (R38); conceito antes |

## Retoques do que já está bom

| # | item | o que entrega |
|---|------|---------------|
| RT8b | **Barrancos com volume** | imagem antes |
| LC17 | **Água** | cor própria de rio, lago e pântano; respingos (R51) e som (R52) ao andar |
| FM2 | **Flora macia, o resto** (operador) | o desenho das plantas baixas em toda a flora, uma publicação por assunto e cada planta com a cor dela: copas; plantas da serra; cenoura, morango, flores, cogumelos e folhas no chão |
| R45, R61 | **Bichos** | corpo deitado na encosta; peixe que faz a curva com o corpo |
| 5b | **Neve e inverno** | revisão com capturas, a chuva como referência; inverno sem neve (DS16) |
| 21 | **Calibragem final** | passada única sobre luz, paleta, neblina, partículas, UI e som (interface e música, que faltam) |

## Técnico — só quando precisar

| # | item | o que entrega |
|---|------|---------------|
| OT | **Desempenho** | uma fila só, as linhas OT do [Estacionamento](conceito/README.md#estacionamento): DS54 e água (DS7) primeiro; a instância em 2 `vec4` (AC9b). A passada final vem com a fauna e a criatura na conta |
| CA1 | **Caça a bugs** | desenho, água e som |
| FB1 | **Sobras do bisão** | pico de 15 a 40 ms por pequena derrubada; a cabeçada alcança tronco atrás de árvore |

## Estacionamento

Sem utilidade agora (operador): **Artístico**, arte plana e cortes (AE2, AC11b, [etapas](conceito/estilo.md#cortes-do-modo-artístico)); **sub-bosque novo** (DS13).

O detalhe fica no [Estacionamento do conceito](conceito/README.md#estacionamento). Observação sobre a etapa recém-entregue é ajuste dela; desejo novo vira item com o operador.

## Regras da lista

- A sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.

## Fora do roadmap

- Cortados na revisão da lista: faixas quentes (deserto, savana, estepe), sol pela latitude, filhote e metamorfose (com o filhote órfão da história), grama com menos lâminas, um desenho por espécie na janela, `depth: false` no canvas.
- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29).
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado; menos grama por qualidade (D-L1); drone.
- Endereço de teste separado do jogo (DS15): não. O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem. Próximo jogo (civilizado, Pokémon utópico): gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
