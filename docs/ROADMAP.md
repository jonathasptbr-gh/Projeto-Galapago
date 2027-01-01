# Roadmap

Lista única, a tela do operador. Método no [protocolo](PROTOCOLO-AGENTES.md); regras do produto no [contrato](../AGENTS.md#regras-do-produto); o feito, nos guias.

## Agora

- **Ordem (operador):** CM2; o **esqueleto do jogo novo, de ponta a ponta** e cru; e, só depois do teste dele, mecânicas novas, mapas e retoques. **Em paralelo** (operador) o que não mexe nos mesmos arquivos, também entre uma etapa e a seguinte.
- **A organização rendeu?** (operador) Contas em 14 e 28/01, com `tools/reavaliar.sh --registro`: de 77 consertos, 27 de esquecimento ou dois donos (meta: metade) e 16 de pergunta repetida (meta: 1 em 20).
- **CM2, [água cristalina](estudos/agua-cristalina/README.md)** (operador): falta o rastro novo.
- **Meta atual:** a [de folga](../AGENTS.md#regras-do-produto) (os 60 em todo lugar, cumpridos). **Objetivo final:** 60 reais o tempo todo, sem travada, e uns 100 de potencial em todos os lugares. S20 FE: só teste eventual (operador).
- **S24 em economia de energia, quente e sem limite:** com a ordem nova das copas, na pior volta, sombra 66, lago 79, montanha 83, mata 84, tudo junto 94. Na corrida, 12 engasgos de 33 ms. **Falta** repetir com dois mapas de sombra e olhar o PÔR DO SOL.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- **Liberados** (operador): CM2, VF1 e E6b; os outros esperam.
- **Até 3 sessões de trabalho** ao mesmo tempo (operador), com as decisões fechadas antes.

## Decisões pendentes

1. **Cortes sem mudar a imagem: liberados todos** (operador), sem perguntar um a um, com antes e depois que o prove. Segue com ele o que muda a imagem.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Núcleo e narrativa:** o que falta fechar, sem pressa (trava só E6j e E6k): desequilíbrios, pressão e o final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).

## Bugs

Do operador e das sessões; saem quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B99 | na chuva, a casca de lama sobe 5 cm sobre o chão inteiro: cobre o verde entre os fios da grama e alisa a terra da trilha; ler a máscara de grama ali e nas pegadas. Muda a chuva no jogo todo: fotos antes | clima, desenho | aberto |
| B103 | a perna da filhote estica como elástico ao andar, também no plano, e mais na encosta (visto em ensaio, com meio porte): o ritmo do clipe e o limite da trava da pata (`trava_max`) não seguem o porte. No adulto sobra pouco, só em parede de ~70°: passo descendo na diagonal e galope de lado | criatura | aberto |
| B105 | na passagem, a dobra salta num quadro quando nasce uma amostra nova da passada (a cada 0,3 u): na grama alta e, por herança, na flor; flor quase na linha do corpo e a haste do sub-bosque trocam de lado. A taboa (`macio`) só salta na decolagem e no pouso | passagem | a olhar no aparelho |
| B106 | planta baixa da mata, de folhas pequenas, escuras e pontudas, sem galho nem haste que as segure: as folhas parecem soltas no ar (operador, com foto). Espécie a confirmar; suspeita: azevinho | flora | aberto, sem pressa |
| B84 | sobram pontos raros de rio em crista na coroa da montanha: rente a uma lagoa, que corta a subida do chão, até 0,5 u (semente 64, em (-1075, 612)); e de 455 a 480 u do cume, onde a correção ainda está entrando, até 1,2 u (semente 30, em (920, 983)); causas lidas | água, relevo | aberto, sem pressa |
| B108 | água até 0,8 u no ar onde dois rios de alturas diferentes se encostam (semente 42, em (-654, -105); 14, em (-833, 443)): o teto do nível não sabe da beira. O conserto óbvio faz degrau de até 0,5 u dentro da água e pede `margemFirme` lendo mais perto da beira | água | aberto, sem pressa |
| B132 | em cerca de 1 em 30 cachoeiras a pedra da soleira fura a lâmina na quina, onde a água dobra para cair (54 em 1557 quedas; semente 2024, em (-755, 64)): a curva da água ali desce mais que a pedra | água | aberto, sem pressa |
| B128 | no lago do alto, a água acaba em parede de até 0,8 u onde o ponto do eixo mais perto pula de uma volta à outra (semente 2024, em (-610, -23)); o conserto muda a forma do lago: imagem antes. No poço das cachoeiras sobra até 0,5 u, causa não provada | água | aberto, sem pressa |
| B110, B123, B126 | tufos sob a crista da margem ondulada: 5 cm (sementes 6, 11, 14), 10 (262301052); junco na divisa (lido). B126 (semente 42): 44 de 121 chunks mudam na beira da janela; bebedouro corta em x=224 | flora | aberto, sem pressa |
| B127 | em cerca de 1 em 10 cachoeiras em coluna a lâmina acaba antes da borda, e o fundo escuro aparece entre ela e a soleira (semente 2024, em (-853, 74)); causa não provada | água | aberto, sem pressa |
| B114 | a sombra da planta baixa fica parada enquanto ela dobra no esbarrão ou no sopro (até ~0,5 u): amora, framboesa, rosa-mosqueta, samambaia e folha larga; antes de mexer, medir o custo de redesenhar a sombra guardada | sombra, flora | aberto, sem pressa |
| B130 | onde uma lagoa de baixada sem saída encosta na de uma planície, a ponta de um braço de até 5 cm de fundo (~9 u²) fica seca (1 em 94 sementes; 25, em (785, -1190)) | água | aberto, sem pressa |
| B131 | dente seco de até ~1,2 × 0,4 u na beira do lago ou poço largo que deságua por uma saída estreita: o estreitamento da lâmina na borda da queda corta também a beira do lago (4 em ~800 quedas; semente 2024, em (-795, 172)) | água | aberto, sem pressa |
| B118 | sombra com o sol a 8° ou menos: num ensaio a troca de mapa ainda aparecia um pouco (1,26×), sem causa achada; de 8° a 5,7°, a lua e o lobo correndo e pulando não foram vistos em movimento. Se aparecer, encurtar antes o intervalo da mistura | sombra | a olhar no aparelho |
| B122, B125 | bote que cai em pedra alta volta num quadro (0,9 %); rodear em campo denso pode não ter fim; com o dedo lento (2 u/s), entra no rio antes do tronco-ponte (`travessia_pedras.test.ts`); traço lento corta a corrida | criatura | aberto |
| B121 | casos raros dos bichos, lidos: ao sair do seco, o peixe não confere o desnível (`aguaVizinha`, `sairDoSeco`) nem a queda que corta a célula do junco na margem; o pássaro do chão sem terra seca perto pousa na água; o esquilo no buraco de árvore baixa queima (`passoDoFogo`) | fauna | aberto, sem pressa |
| B117 | falta em ⚙ o botão TELEPORTE › CORREDEIRA (`ir_corredeira`) | menu | aberto |
| B133 | urze na cova da caída (falta `naCova`) e moita no pé da formação de pedra (falta `noPeDaFormacao`); lido | flora | aberto, sem pressa |
| B134 | a folha do pulo fura o barranco a prumo; o vento tira folha do capim queimado; na corrida, a lâmina do lago atravessa o tronco que sai da água; brasa apagada pode voltar fora da vista; a giesta da serra queima como mato baixo | vento, água | aberto |
| B136 | cortar a árvore não tira o verde que a sombra dela dava: o fogo trata o lugar como se a copa estivesse lá (`verdorDaJanela` lê também as cortadas) | fogo | aberto, achado na revisão da VF1 |

## Esqueleto — o jogo novo, em versão crua (Agora)

Entra por cima do de hoje ([criatura](guias/criatura.md), [fauna](guias/fauna.md)), sem opção em ⚙ e no mapa de hoje (operador), em corpos de formas simples.

Aceite: joga-se do começo ao fim no celular, e dá vontade de tentar de outro jeito. Uma sessão por etapa, nesta ordem; E6c, E6h e E6i, em paralelo.

| # | item | o que entrega |
|---|------|---------------|
| E6a2 | **[Joystick invisível](conceito/controles.md#mira)** | giro invertível e as ajudas do caminho; depois, a mira do tiro |
| E6b | **[Formas](conceito/nucleo.md#formas)** | bola de pelo, lobo, cobra, bisão e garça, com os golpes do corpo; abaixar-se |
| E6c | **Os quatro no mundo** | fauna abundante, cada espécie com o seu jeito de viver e de ser observada; silhueta; a espécie lembra quem a caçou |
| E6d | **[Elementos](conceito/nucleo.md#elementos)** | as quatro plantas, barra em camadas, adereços |
| VF1 | **[Vento e fogo, o resto](conceito/desafios.md#vento-e-fogo-vf1)** (operador) | o arbusto ralo do campo, que arde ~30 s sem chama à vista; fumaça em nuvem (R66), brasas (R65); o baque da árvore que cai e quem está no caminho (VF1e) |
| E6e, E6f | **[Habilidades](conceito/habilidades.md)** | terra e vento; depois fogo e água, nos quatro animais |
| E6g | **Perigo e morte** | vida escondida, comida de cada um, animal debilitado, queda que machuca, volta como bola de pelo |
| LU1 | **[Combate e builds](conceito/combate.md)** | luta de leitura com o tempo lento; a build de um elemento montada no recanto; antes, as [perguntas](conceito/combate.md#perguntas-abertas) com o operador |
| E6h | **[Recanto e mapa](conceito/desafios.md#marcos-mapa-e-rumo)** | recanto (imagem antes) para dormir, renascer e escolher o animal; mapa com ponto marcado; estação de 7 dias, lua de 9, noite acelerada |
| E6i | **[Nascente entupida](conceito/desafios.md#a-nascente-entupida-primeira-prova-do-jogo)** | riacho que seca e volta, tronco que queima, os vários jeitos de resolver |
| E6j, E6k | **Desequilíbrios; começo e fim** | os primeiros que pioram se ignorados; menu com o animal dormindo, falas do pesquisador e final, em texto cru; quais e o final, a fechar com o operador |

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
| LC5b | **Trilha de terra real** | cor da terra do lugar, menos lama, escura só na chuva (com o B99); pedrinha em 3D e folhas de verdade, pela estação; a raiz segue desenho (operador); imagem antes |
| RT8b | **Barrancos com volume** | imagem antes |
| LC17 | **Água** | cor própria de rio, lago e pântano; respingos (R51) e som (R52) ao andar |
| R45, R61 | **Bichos** | corpo deitado na encosta; peixe que faz a curva com o corpo |
| 5b | **Neve e inverno** | revisão com capturas, a chuva como referência; inverno sem neve (DS16) |
| 21 | **Calibragem final** | passada única sobre luz, paleta, neblina, partículas, UI e som (interface e música, que faltam) |

## Técnico — só quando precisar

| # | item | o que entrega |
|---|------|---------------|
| OT | **Desempenho** | uma fila só, as linhas OT do [Estacionamento](conceito/README.md#estacionamento): DS54 e água (DS7) primeiro; a instância em 2 `vec4` (AC9b). A passada final vem com a fauna e a criatura na conta |
| CA1 | **Caça a bugs** | desenho, água e som |

## Estacionamento

Sem utilidade agora (operador): **Artístico**, arte plana e cortes (AE2, AC11b, [etapas](conceito/estilo.md#cortes-do-modo-artístico)); **sub-bosque novo** (DS13).

O detalhe fica no [Estacionamento do conceito](conceito/README.md#estacionamento). Observação sobre a etapa recém-entregue vira ajuste dentro dela; desejo novo nunca entra no meio da fila, até a gerência o encaixar num item com o operador.

## Regras da lista

- O operador aprova; a gerência ou a avulsa faz o lote; a sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.

## Fora do roadmap (confirmados)

- Cortados na revisão da lista: faixas quentes (deserto, savana, estepe), sol pela latitude, filhote e metamorfose (com o filhote órfão da história), grama com menos lâminas, um desenho por espécie na janela, `depth: false` no canvas.
- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25).
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- Endereço de teste separado do jogo (DS15): não. O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem. Próximo jogo (civilizado, Pokémon utópico): gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
