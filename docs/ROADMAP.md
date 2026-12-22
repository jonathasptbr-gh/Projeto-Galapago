# Roadmap

Lista única do que fazer, só com o vivo; é a tela do operador. O método está no [protocolo](PROTOCOLO-AGENTES.md) e as regras do produto no [contrato](../AGENTS.md#regras-do-produto). O que já existe está nos guias; o que saiu, no git.

## Agora

- **Em andamento:** LR1 com LR3; LR2; B54, B68 e B74; caça a bugs. **Aprovados, conforme vagar:** CB1, CB2, CB3, CB4; a MA1 entra assim que o LR3 publicar; o CB5, por último (água, nunca junto da MA1).
- **Varredura de prova**, uma vez, por volta de 2027-01-22, até US$ 50: as áreas que mais mudaram, revisadas por inteiro, com quem tente derrubar cada achado. Limpo: bem menos que 3 achados por mil linhas e nenhum tipo que o gate barra. Erro repetido: trocar a regra que falhou, não somar outra.
- A gerência abre até **4 sessões de trabalho** ao mesmo tempo (operador, 2026-12-22), sem duas nos mesmos arquivos.

## Decisões pendentes

1. **Visibilidade (AC20):** quais das 8 propostas do [estudo](estudos/visibilidade/README.md) viram lote; o cruzamento com o MAPA DE TESTES da 0.1.213 já está lá.
2. **Bocas do relevo no Worker:** mandar as bocas junto com os pesos, como as bacias. Pico de 57 ms a frio ao entrar na água em célula nova, 1 quadro em 161 s. Em espera.
3. **Chaves de desempenho ainda abertas:** ficam como estão; a lista está no [guia de medição](guias/medicao.md#chaves-de-desempenho).
4. **Poças refletindo só o céu:** poupa 2–5 ms na chuva (estimado) e tira o reflexo de árvores e do lobo nas poças. O operador escolheu medir antes de decidir: falta o TESTE DE GPU no aparelho, com poças na tela (etapa `agua-pocas-so-ceu`). Até lá, fica como está.
5. **Núcleo e narrativa:** onde a premissa nova bate com decisões antigas, sem pressa (só trava o músculo): em que fase entra o elemento, velhice como clímax e corpo robô no final ([núcleo](conceito/nucleo.md#perguntas-abertas), [narrativa](conceito/narrativa.md#perguntas-abertas)).
6. **Montanha crua (M0):** julgada baixa e lisa. A opção MONTANHA segue desligada até o operador aprovar a versão alta (MA1); fixar pede subir `VERSAO_GERADOR`.

## Bugs

Os relatados pelo operador e os defeitos que as sessões acham; cada um sai da tabela quando a correção publica.

| # | bug | onde | estado |
|---|-----|------|--------|
| B53 | árvores **caídas** recentes sem folhas (operador, 2026-12-20). As em pé tinham causa e foram corrigidas; a copa deitada não passa por ela e nunca sumiu nas conferências. Pode ser caída antiga ou galho, que não têm folha | flora, copas | não reproduzido; pendente do aparelho |
| B54 | TELEPORTE quase nunca leva ao lugar certo, MONTANHA inclusive (operador, 0.1.360). Falta: MONTANHA põe no sopé quase plano, com o pico fora da tela; e o botão que não acha o lugar na janela só avisa e não sai do lugar (56 de 276 apertos em 12 sementes) | teleporte | em curso, na frente |
| B55 | CONTORNO NA LINHA D'ÁGUA ligado espuma a superfície inteira da água, não só a linha de contato (0.1.213) | água | aberto; a chave nasce desligada |
| B58 | o socorro da borda, aquecido no boot, deixa a memória da 1ª janela residente no Worker (~9–16 MB contra ~1,1 MB ocioso); se o registro mostrar peso, encerrar e recriar após minutos sem uso | coordenador de janelas | a observar |
| B59 | enchente: (1) a faixa escura dos juncos cortada no limite do rio, com a água passando dele; (2) no início, por ~8 s, um barranco de lama entre a água da enchente e a do rio (operador, 2026-12-20) | enchente, juncos, lama | corrigido nas opções SOMBRA DO JUNCO NA CHEIA e BEIRA DA CHEIA (⚙ › TESTES DA VERSÃO); o operador aprovou, e o LR3 as fixa |
| B60 | riacho flutuante: as pernas do lobo aparecem abaixo da linha d'água vista de lado; no mesmo lugar, morros cortados (operador, 2026-12-20). A lagoa de baixada guardava o nível de cima depois de o rio descer, e dois aterros se encontravam em degrau | água, relevo | corrigido na opção LAGOA SEM ÁGUA NO AR, desligada; o operador aprovou, e o LR3 a fixa. Sobram: água no ar onde a lagoa de baixo encosta na de cima (semente 6, -226/-13) e paredes: rampa que não cabe (2,1 u), curva em degraus (2,6 u), volta do meandro, margem a raio + 11 u |
| B66 | a 1ª busca do esconderijo do peixe num trecho novo do mapa custa 13–15 ms num quadro em Node; o normal é 0,2 ms (achado na limpeza) | peixes | a observar |
| B77 | a neve no chão sob a árvore queimada segue rala, como se a copa ainda cobrisse: a exposição é calculada uma vez por janela e o fogo não a avisa (achado no B64) | fogo, superfície | suspeita: só lido no código |
| CB1 | **rota, contato e toque** ([lista da caça](https://github.com/jonathasptbr-gh/Projeto-Galapago/blob/claude/caca-bugs/caca/ACHADOS.md), 104 defeitos com prova): dedo parado no fim do traço reinicia a rota; ida e volta rente a um sólido galopa em círculo; trava no tronco-ponte; barra de cima com dois dedos | controle | reproduzidos |
| CB2 | **abertura, rede e vida salva** (mesma lista): sinal fraco não abre o app; queda de rede prende na abertura; aba esquecida regrava a vida velha; tela preta ao perder o contexto gráfico | boot, saves | reproduzidos |
| CB3 | **bichos** (mesma lista): vento comum leva os pássaros; somem na virada do dia e com poça de chuva perto de cratera (veio do B63); caçador treme | fauna | reproduzidos |
| CB4 | **fogo, clima e neve** (mesma lista): luz da chuva salta; folhas viram hélice; copa queimada encolhe; fruto no ar; neve some ao recarregar | clima, fogo | reproduzidos |
| CB5 | **água e câmera** (mesma lista): filhote some debaixo d'água; cratera seca o riacho; rastro some acima de 60 Hz; ela sai da tela no zoom próximo | água, câmera | reproduzidos |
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
| LR1 | **Decisões da revisão no jogo** (aprovado) | no relatório noturno, poças, rastro na água e folha molhada também param; sai a conta da cor por vértice do chão (GRAM-09); cáustica NOVA fixa, sem botão |
| LR3 | **Opções da água aprovadas** (com o LR1) | ficam fixas, sem botão, as três opções do B59 e do B60; sobe `VERSAO_GERADOR`, e as crateras salvas se perdem (o operador sabe). Junto, o R41: sombra dos juncos menor |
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
| MA1 | **Montanha alta, com paredões e pedras** (depois do LR3) | ~120 u, ~20 % em penhasco com um gigante de ~30 u, rocha com relevo na parede, pedras por zona; na opção MONTANHA ([conceito](conceito/montanha.md#próxima-fatia-montanha-alta-e-com-volume)); nunca junto de outro lote de água, relevo ou flora |
| MA2, MA3 | **Formações; vida e leitura no alto** | gigantes, pináculos, lajes, arco e duas rochas; depois musgo, plantas frias, tom da altitude e silhueta do lobo |
| M1–M11 | **Bioma de montanha** | maciço, forma alpina, rocha, água de altitude, rotas, cachoeiras, lapas, flora alpina, neve e gelo, clima ([plano](conceito/montanha.md#proposta-de-roadmap)); espera a MA3 e o E6 |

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
