# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias; o que saiu, no git.

## Agora

- **Prioridade (operador, 24/12):** **só desempenho**, com exclusividade: a fila OT. Os biomas e a ambientação já satisfazem: ali, só ajuste pontual. **Sombra:** 32% de um desenho que a refaz no outono, 22% no alto; as copas, 8% no outono.
- **Meta atual:** a de folga, 90 e 75 de FPS potencial (os 60 em todo lugar, cumpridos). **Objetivo final:** 60 reais o tempo todo, sem travada, e uns 100 de potencial em todos os lugares.
- **S24 com a água em 1/3 (DS47), fora do carregador** (MAPA): 60 reais nos 13 lugares, 2 quadros perdidos. **Corrida:** 6 engasgos de 33 ms, um na largada (2 na rodada anterior), nenhum com coleta. Falta medir em 2/3, o padrão.
- **Possível:** outono 76 (60 na chegada, com a GPU a meio relógio), alto 79, mata 79, vagalumes 83, pedras 85, ravina 85, lago 85, incêndio 86, encosta 86, neve 87, margem 92, urze 93, campo 103. A água poupou 1,4 a 2 ms no lago e nos vagalumes; a mata, sem água, também variou 1,1.
- **Segundo aparelho (operador, 26/12): S20 FE, 30 estáveis** no Natural, sem picos. Média na tela: vagalumes 15, lago 17, alto 19, pedras 20, margem 24, outono 25, ravina 29, resto 31 a 60. A água é metade do quadro (32 de 61 ms no lago). No ar, a medir (DS47): ela em 2/3 (S24) ou 1/3 (S20 FE), ⚙.
- **Depois do desempenho:** nascentes da montanha (R47, por imagens, em etapas), escalada (ES1), B99 com LC5b, R46 e FC1. **E então, nesta ordem (operador):** barrancos com volume (RT8b), LC6, LC9 e LC12, LC17, LC13 a LC16, AC11b e AC9b.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- A gerência mantém **2 ou 3 sessões de trabalho** ao mesmo tempo, **até 6 na fase de desempenho**, em áreas separadas, com modelo e esforço pela tarefa ([protocolo](PROTOCOLO-AGENTES.md#executar-ou-delegar)), e fecha as decisões antes de abrir (operador). Publicação em conjunto, uma ou duas por dia; conserto urgente sai na hora.

## Decisões pendentes

1. **Cortes sem mudar a imagem: liberados todos** (operador, 24/12), sem perguntar um a um, com antes e depois que o prove. Segue com ele o que muda a imagem.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Núcleo e narrativa:** onde a premissa nova bate com decisões antigas, sem pressa (só trava o músculo): em que fase entra o elemento, velhice como clímax e corpo robô no final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).

## Bugs

Os relatados pelo operador e os defeitos que as sessões acham; cada um sai da tabela quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B84 | rio em cima de crista na coroa em volta da montanha: quase todo corrigido pela montanha de pedra; em 2 de 10 sementes resta um ponto, a 541–548 u do cume, com até 1 u: semente 2, em (-1070, -484), e semente 1, em (-271, -1064) | água, relevo | aberto |
| B99 | na chuva, a casca de lama sobe 5 cm sobre o chão inteiro: cobre o verde entre os fios da grama e alisa a terra da trilha; ler a máscara de grama ali e nas pegadas. Muda a chuva no jogo todo: fotos antes | clima, desenho | aberto |
| B103 | a perna da filhote estica como elástico ao andar, também no plano, e mais na encosta (visto em ensaio, com meio porte): o ritmo do clipe e o limite da trava da pata (`trava_max`) não seguem o porte. No adulto sobra pouco, só em parede de ~70°: passo descendo na diagonal e galope de lado | criatura | aberto |
| B105 | na passagem, a dobra salta num quadro quando nasce uma amostra nova da passada (a cada 0,3 u): na grama alta e, por herança, na flor; flor quase na linha do corpo e a haste do sub-bosque trocam de lado. A taboa (`macio`) só salta na decolagem e no pouso | passagem | a olhar no aparelho |
| B106 | planta baixa da mata, de folhas pequenas, escuras e pontudas, sem galho nem haste que as segure: as folhas parecem soltas no ar, há tempo (operador, com foto). Espécie a confirmar; suspeita: azevinho | flora | aberto, sem pressa |
| B108 | lâmina acima do chão em trechos raros: na laje e na corredeira (até 0,4 u; suspeita: o nível cai depressa); em confluências e no lago da montanha, até 0,8 u (sementes 42, em (-654, -105); 14, em (-833, 443); 2024, em (-610, -23)); dois furos de 1 u rente a uma lagoa (semente 6, em (-226, -13)) | água | aberto, sem pressa |
| B109 | o registro de desempenho soma a origem da janela duas vezes no `x` e no `z` da série (`main.ts`, `amostraSerie`): o lugar sai errado, e o bioma e a MONTANHA também podem sair | medição | aberto |
| B110 | alguns tufos de grama nascem sob a crista da ondulação da margem: até 5 cm nas sementes 6, 11 e 14 e 10 cm na 262301052 (26 tufos num trecho; já era assim antes do B107) | flora | aberto, sem pressa |
| B111 | o e2e `mapa_testes_cpu.spec.mjs` às vezes acha 11 bytes diferentes no passo do erro no meio do desenho: 0 em 47 páginas numa sessão, 4 em 7 e 2 em 6 noutras; causa não provada, suspeita: B112. Os ~3000 bytes: consertado | testes | aberto |
| B112 | erro no meio do desenho deixa o three na lista 1: `criarOrdemOpacos` só prepara a 0; o reflexo do animal e a névoa da queda a leem congelada (lido, sem teste). Conserto: envolver `renderLists.get` para achar a lista em uso | desenho, água | aberto |
| B113 | marca na boca da queda em coluna, na emenda da soleira com a folha: fresta escura (semente 99, em (87, -775)) e lasca branca (semente 2, em (-888, -178)) | água | aberto, sem data |
| B114 | a sombra da planta baixa fica parada enquanto ela dobra no esbarrão ou no sopro (até ~0,5 u): amora, framboesa, rosa-mosqueta, samambaia e folha larga; antes de mexer, medir o custo de redesenhar a sombra guardada | sombra, flora | aberto, sem pressa |
| B116 | degrau reto de tom na água, como um quadrado da grade: na encosta (acima da soleira), nos vagalumes e, fraco, no lago; causa desconhecida | água | aberto, sem pressa |
| B117 | o guia da água e o `main.ts` contam com o TELEPORTE › CORREDEIRA, mas o botão não existe no `index.html` | menu | aberto |

## Esqueleto — o jogo em versão crua (Agora)

O esqueleto existe: necessidades, barra, comer, beber, dormir, frio, perigo e caça, fases, relatório e o save da vida (guias da [criatura](guias/criatura.md) e da [fauna](guias/fauna.md)). Aceite: dá para morrer disso e dá para evitar, jogando no celular.

| # | item | o que entrega |
|---|------|---------------|
| E6 | **Jogar o esqueleto** — em jogo livre, sem segurar publicações | o operador joga vidas inteiras, ouvindo o som; a direção leva um roteiro curto de perguntas (do que sentiu falta, o que foi chato, onde o mundo ajudou ou atrapalhou); as respostas decidem a ordem do músculo; os números provisórios de perigo e fases se ajustam num lote depois |

## Acabamento — fila única, ao lado do esqueleto

Na ordem, com o "sim" do operador; em paralelo, só lotes sem arquivos em comum. Cada lote que precisa de medida traz a sua etapa ABBA no TESTE DE GPU. Os RT reúnem os [pedidos](conceito/README.md#estacionamento) do Estacionamento e entram depois das correções (CB).

| # | item | o que entrega |
|---|------|---------------|
| LC5b | **Trilha de terra real** | cor da terra do lugar, menos lama, e só escura na chuva; pedrinha em 3D e as folhas de verdade do chão, verdes ou marrons pela estação, no lugar das desenhadas; a raiz segue desenho (operador); imagem antes |
| ES1 | **Escalada** | três alturas fixas (anda, pula, agarra e puxa), traço que mostra o arco do pulo e o ponto em que não passa, fiel ao caminho, apoio igual ao topo desenhado ([núcleo](conceito/nucleo.md#escalada-decidido-pelo-operador)); antes do foco |
| FC1 | **Modo foco** | parar o dedo no desenho acinzenta a tela e marca comida, água, abrigo, perigo e rastro nas cores das barras ([núcleo](conceito/nucleo.md#modo-foco-decidido-pelo-operador)) |
| OT | **Fila de otimização** | um lote por linha do [Estacionamento](conceito/README.md#estacionamento), nesta ordem, com a montanha fixa no ar: água (DS7), abertura (DS21) |
| AC11b | **Modo Artístico: cortes** | o modo econômico: pintura com formas, cores e materiais da cena mudados antes do passe; os cortes C1–C12 do [estilo](conceito/estilo.md#cortes-do-modo-artístico); toda mecânica de jogo visível (frutos em destaque). Depois da fila do Natural |
| AC9b | **Instância em 2 `vec4`** | no lugar da matriz de instância; mexe em todo patch que lê a matriz |
| LC6 | **Pântano como brejo de amieiros** | chão encharcado, poça escura, árvore de pé na água |
| LC9, LC12 | **Bolsões frios; vida no cume** | peças frias na serra e na montanha; líquen, neve na fenda e ninho no alto |
| LC17 | **Cor da água por lugar** | rio, lago e pântano distintos |
| LC13–LC16 | **Biomas novos** | nesta ordem: mata fria, taiga, turfeira e vale cárstico, este só com conceito antes |

## Músculo — depois do teste do esqueleto

A ordem sai do E6; a lista é o estoque por sistema, não uma sequência. Cada grupo já tem [conceito](conceito/README.md), pela premissa do [núcleo](conceito/nucleo.md): IA num corpo, sintonia, uma vida é uma partida.

**Fauna** ([ecossistema](conceito/ecossistema.md)):

| # | item | o que entrega |
|---|------|---------------|
| 6 | **Microfauna** | espécies a mais (já reage a clima e fogo) |
| 7 | **Arquétipos da fauna** | presa (coelho, cervo), manada (bisão), predador (lobo, víbora, águia), oportunista (javali) |
| 8 | **Fauna grande** | os animais do item 7, com movimento sazonal vale/serra; substituem os caçadores do esqueleto |
| 9 | **IA dos animais** | buscar água e comida, fugir de fogo e predador, migrar, caçar, disputar território |
| 10 | **Memória do mapa e zonas por estação** | marcas locais que envelhecem (colheita, derrubada, queimada) e registro pequeno de população; escassez local empurra a exploração |

**Criatura** ([núcleo](conceito/nucleo.md)):

| # | item | o que entrega |
|---|------|---------------|
| 11 | **Saúde completa** | a barra no desenho final, linguagem corporal (medo, vontades, personalidade), cargas de salvamento ocultas e raras; o resumo da vida na morte (R16) |
| 12 | **Adaptação completa** | arquétipo pelo filtro do ambiente vivido, relatório que escolhe a forma do corpo, espécie variável, ritmo real das fases |
| 13 | **Elementos** | build refazível vinda de comida rara num lugar certo (e caça); antes, decidir a fase em que entra e rever a [tabela](conceito/nucleo.md#elementos) |
| 14 | **Sintonia** | a IA domina o corpo: os instintos dele cedem conforme a sintonia (necessidade atendida, sinal coerente, tempo de convivência), até o controle direto; treino pelo uso |
| 15 | **Filhote, genoma e metamorfose** | órfão ou filho por broto; poucos genes legíveis, herdam-se personalidade e tendências, não o corpo; a planta que devolve ao slime |
| 20 | **Cenário destrutível** | vegetação removida por elementos, árvore que cai pelo impacto, tronco vira obstáculo, rebrota |

**Narrativa** ([conceito](conceito/narrativa.md)): **18** mensagens com o pesquisador (relatório noturno como canal, ambíguo até o fim); **19** eventos narrativos procedurais (anomalia, falha; a simulação revelada só no fim).

**Mundo que a gameplay pedir** ([biomas](conceito/biomas.md), [montanha](conceito/montanha.md)):

| # | item | o que entrega |
|---|------|---------------|
| GL2 | **Clima pelo lugar** | temperatura, chuva e neve pela posição; neve permanente na calota |
| GL3 | **Flora por faixa** | espécies frias já modeladas postas por faixa; linha de árvore; tundra |
| GL4 | **Água fria e gelo** | gelo sazonal e permanente; gelo fino quebra; rio menor no frio |
| GL5 | **Calota infinita** | deserto de neve sem alimento; avançar parece infinito, voltar tira rápido; antes, a precisão longe da origem (DS8) |
| GL6, GL7 | **Sol pela latitude** (opcional) **e faixas quentes** (futuro) | dia longo no verão do frio, sol como bússola; estepe, deserto, savana, que pede rever o modelo de globo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, lapas, flora alpina, neve e gelo, clima ([plano](conceito/montanha.md#proposta-de-roadmap)); espera o E6 |

## Pele — depois do músculo

| # | item | o que entrega |
|---|------|---------------|
| 5b | **Revisão visual da neve** | levantar com capturas (chão, copas, flora, água, criatura, céu, partículas, transições, a faixa nova da janela que nasce sem neve) e corrigir; a chuva é a referência |
| 21 | **Calibragem visual** | passada única sobre luz, paleta, neblina, partículas, UI, feedback e som (caçador, interface e música, que faltam); com o R3 e o que sobrar dos RT |
| 22 | **Otimização final** | o que sobrar do acabamento, com a fauna e a criatura na conta: 60 fps no celular alvo; propostas DS2 a DS4, DS6, DS7 e DS14 do Estacionamento |

## Estacionamento

O detalhe de cada pedido fica no [Estacionamento](conceito/README.md#estacionamento), com o item daqui que o faz. Observação sobre a etapa recém-entregue vira uma rodada de ajuste dentro dela; desejo novo vai para o Estacionamento, nunca para o meio da fila, até a gerência o encaixar num item com o operador.

## Regras da lista

- O operador aprova; a gerência ou a avulsa faz o lote; a sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.

## Fora do roadmap (confirmados)

- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25). O esqueleto não é a fatia vertical: a fatia é um pedaço polido; o esqueleto é o jogo inteiro em versão crua.
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado do ESTILO2; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- Endereço de teste separado do jogo (DS15): não. O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem.
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
