# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias; o que saiu, no git.

## Agora

- **Em andamento:** lote 3 da confiabilidade (cópias e testes); caça a bugs; B53, B57, B59 e B60; B61 a B64, B67 e B69. Os bugs publicam depois do lote 3; em seguida, LR1 e LR2.
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- A gerência abre até **4 sessões de trabalho** ao mesmo tempo (operador, 2026-12-22), sem duas nos mesmos arquivos.

## Decisões pendentes

1. **Visibilidade (AC20):** quais das 8 propostas do [estudo](estudos/visibilidade/README.md) viram lote; o cruzamento com o MAPA DE TESTES da 0.1.213 já está lá.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Chaves de desempenho ainda abertas:** ficam como estão; a lista está no [guia de medição](guias/medicao.md#chaves-de-desempenho). O botão COPA T3 COMPACTA se decide ao fechar o B53.
4. **Poças refletindo só o céu:** poupa 2–5 ms na chuva (estimado) e tira o reflexo de árvores e do lobo nas poças. O operador escolheu medir antes de decidir: falta o TESTE DE GPU no aparelho, com poças na tela (etapa `agua-pocas-so-ceu`). Até lá, fica como está.
5. **Núcleo e narrativa:** onde a premissa nova bate com decisões antigas, sem pressa (só trava o músculo): em que fase entra o elemento, velhice como clímax e corpo robô no final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).

## Bugs

Os relatados pelo operador e os defeitos que as sessões acham; cada um sai da tabela quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B53 | galhos sem folha em árvores no verão, com COPA T3 COMPACTA desligada e ligada (0.1.213); a pista dos atributos compactos não se sustentou. Operador (12-20): nunca diante da câmera, só fora dela; suspeita de bug no carregamento do mapa; árvores caídas recentes também ficam sem folhas na mesma área | flora, copas | causa não achada |
| B54 | TELEPORTE e estações do MAPA DE TESTES erradas: na mata e no lago com árvores não há árvore à vista; os lugares do TELEPORTE não levam aonde dizem (0.1.213); CORRER CONTRA ÁRVORE aceita corredor cortado por tronco (só lido no código) | teleporte, mapa de testes | aberto |
| B55 | CONTORNO NA LINHA D'ÁGUA ligado espuma a superfície inteira da água, não só a linha de contato (0.1.213) | água | aberto; a chave nasce desligada |
| B57 | tranco de 0,65 s no `render` a meio do jogo (0.1.212) e de 0,11 s (0.1.213); suspeita: programa novo compilando | render | aberto |
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B59 | enchente: (1) sombra dos juncos cortada nos limites do rio, mesmo com a água plana passando dele; (2) no início do alagamento, barranco de lama destacado entre a margem da enchente (bem azul) e a margem original do rio (operador, 2026-12-20) | enchente, sombra, lama | aberto |
| B60 | riacho flutuante: as pernas do lobo aparecem abaixo da linha d'água vista de lado; no mesmo lugar, morros cortados (operador, 2026-12-20). A lagoa de baixada guardava o nível de cima depois de o rio descer, e dois aterros se encontravam em degrau | água, relevo | corrigido na opção LAGOA SEM ÁGUA NO AR, desligada; espera o operador aprovar; ao fixar, subir `VERSAO_GERADOR`. Sobram: água no ar onde a lagoa de baixo encosta na de cima (semente 6, -226/-13) e paredes: rampa que não cabe (2,1 u), curva em degraus (2,6 u), volta do meandro, margem a raio + 11 u |
| B61 | vagalumes aparecem em dia de chuva ou temporal; não devem voar com chuva (operador, 2026-12-20) | microfauna, clima | aberto |
| B62 | esquilo erra o tronco com frequência e escala no ar (operador, 2026-12-20) | esquilo | aberto |
| B63 | depois de uma cratera que muda a água, o sapo segue no lugar que secou e a água nova não ganha sapo nem peixe (achado na limpeza) | cenário vivo | reproduzido em Node |
| B64 | árvore queimada segue soltando folhas, e abafando chuva e neve, mesmo depois da troca de janela: o fogo não avisa as partículas (achado na limpeza) | fogo, partículas | reproduzido em Node |
| B66 | a 1ª busca do esconderijo do peixe num trecho novo do mapa custa 13–15 ms num quadro em Node; o normal é 0,2 ms (achado na limpeza) | peixes | a observar |
| B67 | três dedos: solto o que gira a câmera e o que desenha, o próximo toque dá erro e a tela só volta a responder quando todos saem (achado na limpeza; é antigo) | toque | reproduzido em Node |
| B68 | em terreno alto, pedra, tronco caído e galho somem junto com a copa quando a câmera abre a vista em volta dela; deviam ficar (achado na limpeza) | flora, câmera | suspeita: só lido no código |
| B69 | dormindo pelo toque, ela pode acordar sozinha em poucos segundos: o passeio automático não é barrado (achado na limpeza) | sono | suspeita: só lido no código |
| B72 | relevo editado: o pássaro volta a pousar no ar onde a cratera tirou a árvore, a flor fica ~0,2 s no ar e, depois de um aterro, as folhas caem até o chão antigo (achado no estudo) | cratera, vida, partículas | reproduzido em Node |
| B73 | folhas e fogo: conífera solta folha laranja no outono (um teste exige isso); árvore queimada que sai de cena pode voltar queimada depois de o fogo a dar como viva (achado no estudo) | flora, fogo | reproduzido em Node, a saída de cena simulada |
| B74 | vagalumes e outros pontos crescem com a imagem reduzida, no modo Artístico (achado no estudo) | partículas, estilo | suspeita: só lido no código |
| B75 | correndo reto contra uma pedra alta, ela às vezes fica presa nela em vez de dar a volta, sem árvore por perto (1 de 257 pedras sorteadas; achado no B70) | contato | reproduzido em Node |
| B76 | andando sobre um tronco-ponte na hora em que a janela do mapa troca, ela dá o pulinho de subir outra vez: o corpo guarda o tronco da janela velha (achado na confiabilidade) | contato, troca de janela | reproduzido em Node |
| B46 | com o traço ao longo de um tronco caído em terra firme, ela pula para cima do tronco duas vezes | contato | ver no E6 se incomoda |
| B32 | cratera em terra cortada por uma borda reta por alguns quadros, até a próxima troca de janela (suspeita: máscara da grama da janela) | cratera, grama | a confirmar no aparelho |

## Esqueleto — o jogo em versão crua (Agora)

O esqueleto existe: necessidades, barra, comer, beber, dormir, frio, perigo e caça, fases, relatório e o save da vida (guias da [criatura](guias/criatura.md) e da [fauna](guias/fauna.md)). Aceite: dá para morrer disso e dá para evitar, jogando no celular.

| # | item | o que entrega |
|---|------|---------------|
| E6 | **Jogar o esqueleto** — em jogo livre, sem segurar publicações | o operador joga vidas inteiras, ouvindo o som e conferindo o B46; a direção leva um roteiro curto de perguntas (do que sentiu falta, o que foi chato, onde o mundo ajudou ou atrapalhou); as respostas decidem a ordem do músculo; os números provisórios de perigo e fases se ajustam num lote depois |

## Acabamento — fila única, ao lado do esqueleto

Na ordem, com o "sim" do operador; em paralelo, só lotes sem arquivos em comum. Cada lote que precisa de medida traz a sua etapa ABBA no TESTE DE GPU.

| # | item | o que entrega |
|---|------|---------------|
| LR1 | **Decisões da revisão no jogo** (aprovado) | relatório noturno aberto: a chuva nas poças, o rastro na água e a folha molhada também param; sai a conta da cor por vértice do chão (GRAM-09; muda 3–4 pixels isolados); cáustica NOVA fixa, sem o botão nem a chave |
| LR2 | **Testes que faltam** (aprovado) | cada conta do shader repetida em TypeScript comparada com o shader, começando pela beira viva, o rastro e a bicada; e o gesto da [corrida travada](guias/criatura.md#gestos-e-traço), do toque até parar |
| AC11b | **Modo Artístico: cortes** | o modo econômico: pintura com formas, cores e materiais da cena mudados antes do passe; os cortes C1–C12 do [estilo](conceito/estilo.md#cortes-do-modo-artístico); toda mecânica de jogo visível (frutos em destaque). Depois da fila do Natural |
| AC9b | **Instância em 2 `vec4`** | no lugar da matriz de instância; mexe em todo patch que lê a matriz |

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
| 11 | **Saúde completa** | a barra no desenho final, linguagem corporal (medo, vontades, personalidade), cargas de salvamento ocultas e raras |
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
| GL5 | **Calota infinita** | deserto de neve sem alimento; avançar parece infinito, voltar tira rápido |
| GL6 | **Sol pela latitude** (opcional) | dia longo no verão do frio, sol como bússola |
| GL7 | **Faixas quentes** (futuro) | estepe, deserto, savana; pede rever o modelo de globo |
| M0 | **Primeira montanha, crua** (aprovado; abre quando o B60 publicar) | uma montanha de ~50 u para subir no celular e julgar, opção MONTANHA em ⚙ desligada e lugar no TELEPORTE ([fatia](conceito/montanha.md#primeira-fatia)); nunca junto de outro lote de água ou relevo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, lapas, flora alpina, neve e gelo, clima ([plano](conceito/montanha.md#proposta-de-roadmap)); espera o M0 e o E6 |

## Pele — depois do músculo

| # | item | o que entrega |
|---|------|---------------|
| 5b | **Revisão visual da neve** | levantar com capturas (chão, copas, flora, água, criatura, céu, partículas, transições) e corrigir; a chuva é a referência |
| 21 | **Calibragem visual** | passada única sobre luz, paleta, neblina, partículas, UI, feedback e som (caçador, interface e música, que faltam); ataca o Estacionamento de uma vez |
| 22 | **Otimização final** | o que sobrar do acabamento, com a fauna e a criatura na conta: 60 fps no celular alvo; propostas DS1 a DS4 do Estacionamento |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho ficam no [Estacionamento](conceito/README.md#estacionamento), fora desta lista. Não é fila: revê-se quando uma camada fecha. Retoque de gosto vai para o item 21; ideia de mecânica, para a revisão do músculo.

## Regras da lista

- O operador aprova; a gerência transforma em lote; a sessão mexe só na linha do próprio item, que sai no commit que publica, e nas das sobras do lote.
- **Bug × retoque:** em Bugs entra só o que quebra a leitura ou a função (planta na rocha, animal preso, coisa flutuando); retoque de gosto vai para o Estacionamento. Bug que bloqueia o jogo passa na frente de tudo.
- Observação sobre a etapa recém-entregue vira uma rodada de ajuste dentro dela; desejo novo vai para o Estacionamento, nunca para o meio da fila.

## Fora do roadmap (confirmados)

- Descartados: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25). O esqueleto não é a fatia vertical: a fatia é um pedaço polido; o esqueleto é o jogo inteiro em versão crua.
- Não escolhidos: F4 (colmeia e mel); copas de reserva; sombra de copa opaca (D-L3, rejeitada no aparelho; a simplificada e rendada do AC15 está no jogo); aquarela e chão pintado do ESTILO2; menos grama por qualidade (D-L1); drone (a premissa do núcleo o tirou).
- O corte de serra do tronco caído com galhos (`Troncos_caidos_1`) fica; trocá-lo por raiz partida mudaria a imagem.
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho no item 19. Criatura coletiva (enxame que é um indivíduo só): ideia de DLC.
