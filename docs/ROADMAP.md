# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias; o que saiu, no git.

## Agora

- **Prioridade (operador):** a [organização](estudos/organizacao/README.md) do código e dos documentos, sozinha. Depois, o **esqueleto do jogo novo, de ponta a ponta** e cru.
- **Aprovados, à espera dela:** E6a, ensaio da câmera baixa (R46), DS54, AE2, R49 e caça a bugs (desenho, água e som).
- **Meta atual:** a [de folga](../AGENTS.md#regras-do-produto) (os 60 em todo lugar, cumpridos). **Objetivo final:** 60 reais o tempo todo, sem travada, e uns 100 de potencial em todos os lugares. S20 FE: só teste eventual (operador).
- **S24 em economia de energia, quente e sem limite:** com a ordem nova das copas, na pior volta, sombra 66, lago 79, montanha 83, mata 84, tudo junto 94. Na corrida, 12 engasgos de 33 ms. **Falta** repetir com dois mapas de sombra e olhar o PÔR DO SOL.
- **Depois do desempenho:** nascentes da montanha (R47, por imagens, em etapas), escalada (ES1), B99 com LC5b, R46 e FC1. **E então, nesta ordem (operador):** barrancos com volume (RT8b), LC6, LC9 e LC12, LC17, LC13 a LC16, AC11b e AC9b.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- A gerência mantém **2 ou 3 sessões de trabalho** ao mesmo tempo, **até 6 na fase de desempenho**, em áreas separadas, com modelo e esforço pela tarefa ([protocolo](PROTOCOLO-AGENTES.md#executar-ou-delegar)), e fecha as decisões antes de abrir (operador). Publicação em conjunto, uma ou duas por dia; conserto urgente sai na hora.

## Decisões pendentes

1. **Cortes sem mudar a imagem: liberados todos** (operador), sem perguntar um a um, com antes e depois que o prove. Segue com ele o que muda a imagem.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Núcleo e narrativa:** o que falta fechar, sem pressa (trava só E6j e E6k): desequilíbrios, pressão e o final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).

## Bugs

Os relatados pelo operador e os defeitos que as sessões acham; cada um sai da tabela quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B84 | rio em cima de crista na coroa em volta da montanha: quase todo corrigido pela montanha de pedra; em 2 de 10 sementes resta um ponto, a 541–548 u do cume, com até 1 u: semente 2, em (-1070, -484), e semente 1, em (-271, -1064) | água, relevo | aberto |
| B99 | na chuva, a casca de lama sobe 5 cm sobre o chão inteiro: cobre o verde entre os fios da grama e alisa a terra da trilha; ler a máscara de grama ali e nas pegadas. Muda a chuva no jogo todo: fotos antes | clima, desenho | aberto |
| B103 | a perna da filhote estica como elástico ao andar, também no plano, e mais na encosta (visto em ensaio, com meio porte): o ritmo do clipe e o limite da trava da pata (`trava_max`) não seguem o porte. No adulto sobra pouco, só em parede de ~70°: passo descendo na diagonal e galope de lado | criatura | aberto |
| B105 | na passagem, a dobra salta num quadro quando nasce uma amostra nova da passada (a cada 0,3 u): na grama alta e, por herança, na flor; flor quase na linha do corpo e a haste do sub-bosque trocam de lado. A taboa (`macio`) só salta na decolagem e no pouso | passagem | a olhar no aparelho |
| B106 | planta baixa da mata, de folhas pequenas, escuras e pontudas, sem galho nem haste que as segure: as folhas parecem soltas no ar (operador, com foto). Espécie a confirmar; suspeita: azevinho | flora | aberto, sem pressa |
| B108 | lâmina acima do chão em trechos raros: na laje e na corredeira (até 0,4 u; suspeita: o nível cai depressa); em confluências e no lago da montanha, até 0,8 u (sementes 42, em (-654, -105); 14, em (-833, 443); 2024, em (-610, -23)); dois furos de 1 u rente a uma lagoa (semente 6, em (-226, -13)) | água | aberto, sem pressa |
| B110, B123, B125 | tufos sob a crista da margem ondulada: 5 cm (sementes 6, 11, 14) e 10 (262301052); junco na divisa (lido). B125 (semente 42): 44 de 121 chunks mudam na beira da janela; bebedouro cortado em x=224 | flora | aberto, sem pressa |
| B112 | erro no meio do desenho deixa o three na lista 1: `criarOrdemOpacos` só prepara a 0; o reflexo do animal e a névoa da queda a leem congelada (lido, sem teste). Conserto: envolver `renderLists.get` para achar a lista em uso | desenho, água | aberto |
| B113 | marca na boca da queda em coluna, na emenda da soleira com a folha: fresta escura (semente 99, em (87, -775)) e lasca branca (semente 2, em (-888, -178)) | água | aberto, sem data |
| B114 | a sombra da planta baixa fica parada enquanto ela dobra no esbarrão ou no sopro (até ~0,5 u): amora, framboesa, rosa-mosqueta, samambaia e folha larga; antes de mexer, medir o custo de redesenhar a sombra guardada | sombra, flora | aberto, sem pressa |
| B116 | degrau reto de tom na água, como um quadrado da grade: na encosta (acima da soleira), nos vagalumes e, fraco, no lago; causa desconhecida | água | aberto, sem pressa |
| B118 | sombra com o sol a 8° ou menos: num ensaio a troca de mapa ainda aparecia um pouco (1,26×), sem causa achada; de 8° a 5,7°, a lua e o lobo correndo e pulando não foram vistos em movimento. Se aparecer, encurtar antes o intervalo da mistura | sombra | a olhar no aparelho |
| B122, B125 | bote que cai em pedra alta volta num quadro (0,9 %); rodear em campo denso pode não ter fim; com o dedo lento (2 u/s), entra no rio antes do tronco-ponte (`pt1_travessia.test.ts`); traço lento corta a corrida | criatura | aberto |
| B121 | casos raros dos bichos na água: ao sair do seco, o peixe não confere o desnível (`aguaVizinha`, `sairDoSeco`; lido, sem teste) nem a queda que corta a célula do junco rente à margem; o pássaro do chão sem terra seca ao alcance ainda pousa na água | fauna | aberto, sem pressa |
| B117 | o TELEPORTE › CORREDEIRA, citado no guia da água, não existe | menu | aberto |
| B124 | no completo #305, uma pedra miúda saiu com a forma 3, não a 12 (`worker_carrega`, semente 20261130, em (571,65, -554,72)); se voltar, sessão própria | mundo | a observar |

## Esqueleto — o jogo em versão crua (Agora)

Entra por cima do de hoje (guias da [criatura](guias/criatura.md) e da [fauna](guias/fauna.md)), sem opção em ⚙ (operador), em corpos de formas simples.

Aceite: joga-se do começo ao fim no celular, e dá vontade de tentar de outro jeito. Uma sessão por etapa, na ordem; E6c, E6h e E6i, em paralelo.

| # | item | o que entrega |
|---|------|---------------|
| E6a | **Comandos e corpo** | [movimento curto](conceito/nucleo.md#movimento-curto-e-interação-decidido-pelo-operador); segurar segue o ícone, tocar é habilidade |
| E6a2 | **[Controles](conceito/controles.md)** | joystick na tela, em pé e deitado; teclado e mouse; mira sem caminho |
| E6b | **Formas** | bola de pelo, lobo, cobra, bisão e garça, com os golpes do corpo; a cratera sai do gesto |
| E6c | **Os quatro no mundo** | fauna abundante, cada espécie com o seu jeito de viver e de ser observada; silhueta; a espécie lembra quem a caçou |
| E6d | **Elementos** | as quatro plantas, barra em camadas, adereços |
| E6e, E6f | **[Habilidades](conceito/habilidades.md)** | terra e vento; depois fogo e água, nos quatro animais |
| E6g | **Perigo e morte** | vida escondida, comida de cada um, animal debilitado, queda que machuca, volta como bola de pelo |
| E6h | **[Recanto e mapa](conceito/desafios.md#marcos-mapa-e-rumo)** | recanto (imagem antes) para dormir, renascer e escolher o animal; mapa com ponto marcado; estação de 7 dias, lua de 9, noite acelerada |
| E6i | **[Nascente entupida](conceito/desafios.md#a-nascente-entupida-primeira-prova-do-jogo)** | riacho que seca e volta, tronco que queima, os vários jeitos de resolver |
| E6j, E6k | **Desequilíbrios; começo e fim** | os primeiros que pioram se ignorados; menu com o animal dormindo, falas do pesquisador e final, em texto cru; quais e o final, a fechar com o operador |

## Acabamento — fila única, ao lado do esqueleto

Na ordem, com o "sim" do operador; em paralelo, só lotes sem arquivos em comum. Cada lote que precisa de medida traz a sua etapa da GPU. Os RT reúnem os [pedidos](conceito/README.md#estacionamento) do Estacionamento e entram depois das correções (CB).

| # | item | o que entrega |
|---|------|---------------|
| LC5b | **Trilha de terra real** | cor da terra do lugar, menos lama, e só escura na chuva; pedrinha em 3D e as folhas de verdade do chão, verdes ou marrons pela estação, no lugar das desenhadas; a raiz segue desenho (operador); imagem antes |
| ES1 | **Escalada** | três alturas fixas (anda, pula, agarra e puxa), traço que mostra o arco do pulo e o ponto em que não passa, fiel ao caminho, apoio igual ao topo desenhado ([núcleo](conceito/nucleo.md#escalada-decidido-pelo-operador)); antes do foco |
| FC1 | **Modo foco** | parar o dedo no desenho acinzenta a tela e marca alimento, elemento, animal, perigo e rastro ([núcleo](conceito/nucleo.md#modo-foco-decidido-pelo-operador)) |
| OT | **Fila de otimização** | um lote por linha do [Estacionamento](conceito/README.md#estacionamento), nesta ordem, com a montanha fixa no ar: água (DS7), abertura (DS21) |
| R49 | **Montanha como mapa** | [quedas e platôs](conceito/README.md#estacionamento). Raro: barranco de 69° (semente 300) |
| AE2, AC11b | **Artístico: arte plana e cortes** | aprovado sobre o ensaio (operador); a água está pronta. Faltam as outras [etapas](conceito/estilo.md#cortes-do-modo-artístico), uma publicação cada |
| AC9b | **Instância em 2 `vec4`** | no lugar da matriz de instância; mexe em todo patch que lê a matriz |
| LC6 | **Pântano como brejo de amieiros** | chão encharcado, poça escura, árvore de pé na água |
| LC9, LC12, LC17 | **Bolsões frios; vida no cume; cor da água** | peças frias na serra e na montanha; líquen, neve na fenda e ninho no alto; rio, lago e pântano distintos |
| LC13–LC16 | **Biomas novos** | nesta ordem: mata fria, taiga, turfeira e vale cárstico, este só com conceito antes |

## Músculo — depois do teste do esqueleto

A ordem sai do E6; a lista é o estoque por sistema, não uma sequência. Cada grupo já tem [conceito](conceito/README.md), pela premissa do [núcleo](conceito/nucleo.md): IA num corpo que mantém o equilíbrio do mundo, forma dos animais, elementos.

**Fauna** ([ecossistema](conceito/ecossistema.md)):

| # | item | o que entrega |
|---|------|---------------|
| 6, 7 | **Microfauna; arquétipos da fauna** | espécies a mais (já reage a clima e fogo); depois dos quatro do E6: coelho, cervo, águia e javali |
| 8 | **Fauna grande** | os animais do item 7, com movimento sazonal vale/serra |
| 9 | **IA dos animais** | buscar água e comida, fugir de fogo e predador, migrar, caçar, disputar território |
| 10 | **Memória do mapa e zonas por estação** | marcas locais que envelhecem (colheita, derrubada, queimada) e registro pequeno de população |

**Criatura** ([núcleo](conceito/nucleo.md)): **15** (em espera) [filhote e metamorfose](conceito/nucleo.md#em-espera); **20** cenário destrutível: árvore que cai pelo impacto, tronco que vira obstáculo, rebrota.

**Narrativa** ([conceito](conceito/narrativa.md)): **18** falas do pesquisador, em certos lugares e momentos, cada vez mais raras; **19** eventos narrativos procedurais (anomalia, falha; a simulação revelada só no fim).

**Mundo que a gameplay pedir** ([biomas](conceito/biomas.md), [montanha](conceito/montanha.md)):

| # | item | o que entrega |
|---|------|---------------|
| GL2 | **Clima pelo lugar** | temperatura, chuva e neve pela posição; neve permanente na calota |
| GL3 | **Flora por faixa** | espécies frias já modeladas postas por faixa; linha de árvore; tundra |
| GL4 | **Água fria e gelo** | gelo sazonal e permanente; gelo fino quebra; rio menor no frio |
| GL5 | **Calota infinita** | deserto de neve vazio, com nevasca; avançar parece infinito, voltar tira rápido; antes, a precisão longe da origem (DS8) |
| GL6, GL7 | **Sol pela latitude** (opcional) **e faixas quentes** (futuro) | dia longo no verão do frio, sol como bússola; estepe, deserto, savana, que pede rever o modelo de globo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, lapas, flora alpina, neve e gelo, clima ([plano](conceito/montanha.md#proposta-de-roadmap)); espera o E6 |

## Pele — depois do músculo

| # | item | o que entrega |
|---|------|---------------|
| 5b | **Revisão visual da neve** | levantar com capturas (chão, copas, flora, água, criatura, céu, partículas, transições, a faixa nova da janela que nasce sem neve) e corrigir; a chuva é a referência |
| 21 | **Calibragem visual** | passada única sobre luz, paleta, neblina, partículas, UI, feedback e som (caçador, interface e música, que faltam); com o que sobrar dos RT |
| 22 | **Otimização final** | o que sobrar do acabamento, com a fauna e a criatura na conta: 60 fps no celular alvo; propostas DS3, DS4, DS6, DS7 e DS14 do Estacionamento |

## Estacionamento

O detalhe de cada pedido fica no [Estacionamento](conceito/README.md#estacionamento), com o item daqui que o faz. Observação sobre a etapa recém-entregue vira uma rodada de ajuste dentro dela; desejo novo vai para o Estacionamento, nunca para o meio da fila, até a gerência o encaixar num item com o operador.

## Regras da lista

- O operador aprova; a gerência ou a avulsa faz o lote; a sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.

## Fora do roadmap (confirmados)

- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25).
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- Endereço de teste separado do jogo (DS15): não. O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem. Próximo jogo (civilizado, Pokémon utópico): gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
