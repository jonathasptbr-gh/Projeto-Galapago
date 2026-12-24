# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias; o que saiu, no git.

## Agora

- **Prioridade (operador, 24/12):** depois da MA4, **só desempenho**, com exclusividade, até a meta de folga: a fila OT, até 6 sessões ao mesmo tempo se preciso. Os biomas e a ambientação já satisfazem: ali, só ajuste pontual.
- **Em andamento:** montanha de pedra fixa (MA4), que a sessão de publicação (PB2) põe no ar; volume dos sons e passo macio (SM2).
- **Logo que a montanha publicar (operador):** teleporte por bioma e uma versão só no jogo (TL1 e TV1), numa sessão.
- **Frentes da OT, sem arquivos em comum:** medir (DS17), água (DS7), sombra e grama (DS19 e visibilidade), chão (DS18), troca de janela (B102 e DS20), abertura (DS21).
- **Depois do desempenho:** água da montanha (R47 e R48, por imagens, em etapas), escalada (ES1), B99 com LC5b, R46 e FC1.
- **E então, nesta ordem (operador):** barrancos com volume (RT8b), LC6, LC7, LC9 e LC12, LC17, LC13 a LC16, AC11b e AC9b.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- A gerência mantém **2 ou 3 sessões de trabalho** ao mesmo tempo, **até 6 na fase de desempenho**, em áreas separadas, no modelo mais leve que dê conta, e fecha as decisões antes de abrir (operador). Publicação em conjunto, uma ou duas por dia; conserto urgente sai na hora.

## Decisões pendentes

1. **Cortes sem mudar a imagem: liberados todos** (operador, 24/12), sem perguntar um a um, com antes e depois que o prove; da [visibilidade](estudos/visibilidade/README.md), P1, P2, P3, P6, P7 e P8. Segue com ele o que muda a imagem.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Poças refletindo só o céu:** poupa 2–5 ms na chuva (estimado) e tira o reflexo de árvores e do lobo nas poças. O operador escolheu medir antes de decidir: falta o TESTE DE GPU no aparelho, com poças na tela (etapa `agua-pocas-so-ceu`). Até lá, fica como está.
4. **Núcleo e narrativa:** onde a premissa nova bate com decisões antigas, sem pressa (só trava o músculo): em que fase entra o elemento, velhice como clímax e corpo robô no final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).
5. **POÇAS POR MUDANÇA** (DO1): na chuva, a malha das poças se refaz ~5× menos; a lâmina fica no máximo 3 mm ou 1 s atrás ([guia](guias/agua.md#linha-dágua-e-poças)). Decidido (operador): entra fixa, sem botão, na TV1.
6. **REFLEXO ENXUTO** (DO1): ~28% menos leituras no reflexo da margem com tempestade (~10% na encosta e no lago); muda até ~1% da água na tela, nas silhuetas refletidas. Decidido (operador): entra fixo, sem botão, na TV1; ao aproximar, a imagem é igual.

## Bugs

Os relatados pelo operador e os defeitos que as sessões acham; cada um sai da tabela quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B84 | rio em cima de crista: resta só na coroa em volta da montanha (505 a 541 u do cume, onde nem o acerto dela nem o do relevo novo valem), 0 a 6 trechos por semente, o pior com 1,6 u: semente 7, de (55, 828) a (75, 863); com MONTANHA DE PEDRA ligada, corrigido: a linha sai quando ela for fixada | água, relevo | aberto |
| B99 | na chuva, a casca de lama sobe 5 cm sobre o chão inteiro: cobre o verde entre os fios da grama e alisa a terra da trilha; ler a máscara de grama ali e nas pegadas. Muda a chuva no jogo todo: fotos antes | clima, desenho | aberto |
| B102 | travadas: o cenário vivo (`vida_cenario`) prepara plantas e bichos num quadro só ao trocar de janela e ao voltar ao jogo; e o salto para a montanha congela na câmera e nele. Repartir em quadros ou levar ao Worker | desempenho | aberto; o salto, na MA4 |
| B103 | a perna da filhote estica como elástico ao andar, também no plano, e mais na encosta (visto em ensaio, com meio porte): o ritmo do clipe e o limite da trava da pata (`trava_max`) não seguem o porte. No adulto sobra pouco, só em parede de ~70°: passo descendo na diagonal e galope de lado | criatura | aberto |
| B104 | a lâmina de capim que a rajada solta no ar (`soltarGrama`) ainda usa a paleta crua da estação, sem mancha, mata nem luz do chão: a mesma falta que o B100 corrigiu no vento do pulo (`lugarDaPeca`) | vento visível | aberto |
| B105 | na passagem, a dobra salta num quadro quando nasce uma amostra nova da passada (a cada 0,3 u): na grama alta e, por herança, na flor; flor quase na linha do corpo pode trocar de lado | passagem | a olhar no aparelho |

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
| SM2 | **Volume entre os sons e passo macio** | os sons novos estão aceitáveis (operador); o passo dela fica bem mais baixo em todo chão, só um pouco mais alto na água e ao atravessar arbusto; na grama, sempre macio: às vezes sai "muito batido", como em terra ou pedra. Os outros animais já estão bons |
| TV1 | **Uma versão só no jogo** | com a montanha no ar: POÇAS POR MUDANÇA e REFLEXO ENXUTO ficam fixos e os botões saem; sai a REVISÃO, com o ANTES e o DEPOIS (operador); o TESTE DE GPU fica, porque mede e não recarrega o mapa |
| TL1 | **Teleporte por bioma** | um botão por bioma ou região (campo, mata, serra, montanha, pântano, rio, lago, colinas e ravinas), sem pontos fixos; tocar de novo leva a **outro** lugar do mesmo bioma. Destino conferido antes: dali ela anda livre, sem ficar presa, como hoje na montanha (operador) |
| SM1b | **Sons: o que falta** | os antigos e os botões de comparar saem com a SM2 (aprovado); falta o canto de pássaros de uma gravação contínua: o de hoje é uma montagem, com emendas secas e uma pausa |
| ES1 | **Escalada** | três alturas fixas (anda, pula, agarra e puxa), traço que mostra o arco do pulo e o ponto em que não passa, fiel ao caminho, apoio igual ao topo desenhado ([núcleo](conceito/nucleo.md#escalada-decidido-pelo-operador)); antes do foco |
| FC1 | **Modo foco** | parar o dedo no desenho acinzenta a tela e marca comida, água, abrigo, perigo e rastro nas cores das barras ([núcleo](conceito/nucleo.md#modo-foco-decidido-pelo-operador)) |
| OT | **Fila de otimização** | um lote por linha do [Estacionamento](conceito/README.md#estacionamento), nesta ordem, com a montanha fixa no ar: medir (DS17), água (DS7), chão (DS18), sombra (DS19), troca de janela (B102 e DS20), abertura (DS21) |
| AC11b | **Modo Artístico: cortes** | o modo econômico: pintura com formas, cores e materiais da cena mudados antes do passe; os cortes C1–C12 do [estilo](conceito/estilo.md#cortes-do-modo-artístico); toda mecânica de jogo visível (frutos em destaque). Depois da fila do Natural |
| AC9b | **Instância em 2 `vec4`** | no lugar da matriz de instância; mexe em todo patch que lê a matriz |
| LC6 | **Pântano como brejo de amieiros** | chão encharcado, poça escura, árvore de pé na água |
| LC7 | **Noite pela lua** | lua cheia clara, lua nova escura |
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
| 22 | **Otimização final** | o que sobrar do acabamento, com a fauna e a criatura na conta: 60 fps no celular alvo; propostas DS1 a DS4, DS6, DS7 e DS14 do Estacionamento |

## Estacionamento

O detalhe de cada pedido fica no [Estacionamento](conceito/README.md#estacionamento), com o item daqui que o faz. Observação sobre a etapa recém-entregue vira uma rodada de ajuste dentro dela; desejo novo vai para o Estacionamento, nunca para o meio da fila, até a gerência o encaixar num item com o operador.

## Regras da lista

- O operador aprova; a gerência transforma em lote; a sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.

## Fora do roadmap (confirmados)

- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25). O esqueleto não é a fatia vertical: a fatia é um pedaço polido; o esqueleto é o jogo inteiro em versão crua.
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado do ESTILO2; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- Endereço de teste separado do jogo (DS15): não. O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem.
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
