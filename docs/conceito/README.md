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
| [montanha](montanha.md) | plano do bioma de montanha e as 11 decisões | MA3, MA3b, MA4, M1 a M11 |
| [estilo](estilo.md) | direção visual e cortes do modo Artístico | AC11b, 5b e 21 |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho: os do operador e, no fim (DS), propostas técnicas que sobraram dos estudos.

Cada linha já tem o seu item no [roadmap](../ROADMAP.md) (coluna *item*), que diz quando se faz; aqui fica o detalhe do pedido. Ideia nova entra sem item, e a gerência a encaixa com o operador. A linha sai no commit que a implementa.

| # | item | ideia ou retoque | onde |
|---|------|------------------|------|
| R3 | 21 | afinar os degraus do Pixel 1/3 (1,5° / 1° / 10 %) se o operador pedir | estilo de imagem |
| R16 | 11 | resumo da vida em números na tela da morte (dias, comidas, caças, fugas, dano por causa); rever depois do E6 | morte, HUD |
| R44 | — | fio de água no fundo da ravina na chuva (pedido do RT8 que não entrou; conferir antes quanto a chuva simulada já junta ali) | água, relevo |
| R45 | — | bichos e presa deitarem o corpo na encosta, como ela: hoje seguem nivelados, e no barranco em pé metade do corpo entra na terra | fauna |
| R46 | — | **visão a distância** (operador): na câmera baixa e no zoom largo do alto da montanha, ver o relevo real além da janela: perto o jogo; no meio malha simples com a cor do lugar e árvore em cartão; longe só relevo e massa de copas, na bruma. Sem grama, bicho nem sombra; imagem antes | desenho, mundo |
| R47 | — | **nascente do tamanho do rio** (operador): a água que sai é a que chega. Lago do alto com paredão que chora por muitas frestas; fonte que jorra da fresta; lago de mata represado, borbulhando; brejo de fios só para riacho fino. Diques de tronco e pedra nos rios de mata | água, relevo, flora |
| R48 | — | **água brava** (operador): cachoeira que cai a prumo da borda do patamar, e não em rampa (hoje cada 2 u de rio descem até 3,5 u, ~60°), solta da parede, com espuma volumosa e névoa no pé; corredeira com ondas, calombo sobre a pedra e branco, em vez de lisa. Com a R47; imagem antes | água, relevo, som |
| R49 | — | **montanha como mapa, não espiral** (operador): hoje cada caminho sobe sozinho, sem ramo nem cruzamento, e nada há além dele. Trilhas emaranhadas, com opções, garantidas e pouco demarcadas até o topo, cortadas por rio, lago e cachoeira, com platôs de vegetação. Com R47, R48 e M5 | mundo, água, flora |
| R50 | ES1 | **queda grande só no pulo manual** (operador): o pulo automático e o caminho não descem queda muito grande; o pulo dado à mão ignora o limite e desce de qualquer altura | criatura |
| R51 | — | **respingos ao andar na água** (operador): rever o formato dos que saltam para cima | água |
| R52 | — | **som de andar na água** (operador): hoje parece passo; deve soar como água empurrada, contínua; talvez juntar dois sons | som |
| R53 | — | **planta de hastes altas e finas, com folhas escuras e pontudas na ponta** (operador, com foto; espécie a confirmar): dobrar ramo por ramo, como a samambaia, no empurrão do corpo e no vento do pulo, em vez de distorcer como a grama. Ver junto o B106 | flora |
| R54 | — | **câmera automática na diagonal** (operador): diante de barranco ou descendo, virar um pouco de lado em relação ao caminho, para mostrar a inclinação e o que vem depois. O giro à mão não muda | câmera |
| R55 | — | **tirar a barra do topo que gira a câmera** (operador): ficam os dois dedos, juntos ou o segundo durante o traço | controles |
| R56 | — | **vento visível só em névoa** (operador): tirar o modelo que parece uma linha, no vento da tempestade e no do pulo, e deixar a névoa um pouco mais transparente | vento visível |
| R57 | — | **folhas no vento sem ordem** (operador): na ventania e no temporal elas vão em ondas, como uma linha empurrada; devem ir dispersas, com velocidades e posições diferentes, só com a direção em comum | vento visível, folhas |
| R58 | — | **mais respingos de chuva na água** (operador): muitos pixels saltitando na superfície, só uma parte com ondulação; disfarçam a falta de reflexo na chuva. Imagem antes | água |
| R38 | — | cavernas, tocas e túneis simples no relevo novo, importantes para a narrativa e para vários elementos de interação; pedem conceito próprio | relevo, mundo, conceito |
| DS1 | 22 | sombra da copa com 1 amostra em vez de 5 (etapa `copas-sombra-1-amostra`): 0,5–1,5 ms estimados, borda da sombra um pouco mais dura | desempenho, item 22 |
| DS2 | 22 | com o sol baixo a sombra é redesenhada em todo quadro (`SOL_BAIXO`); reaproveitá-la pouparia até ~14 ms ao amanhecer e ao entardecer, estimados | desempenho, item 22 |
| DS3 | 22 | tronco simplificado no zoom afastado: tronco e galho são 40–55 % dos triângulos da árvore; a etapa `troncos` mede o teto | desempenho, item 22 |
| DS4 | 22 | um desenho por espécie na janela, juntando os trechos; prioridade baixa: no aparelho, lugar com o dobro de chamadas gasta quase a mesma CPU | desempenho, item 22 |
| DS6 | 22 | grama mais larga e com menos lâminas no zoom afastado, no mesmo volume; esbarra na regra da densidade, então só com o sim do operador | grama |
| DS7 | OT | **água mais barata**, o maior peso do jogo: perto de metade do quadro onde há água na tela, e dois terços disso é o reflexo da cena na margem. Reflexo em meia resolução ou reaproveitado; depois, a cópia da cena e a refração. Imagem parada igual, sem fantasma andando | água |
| DS8 | GL5 | precisão longe da origem (além de ~20 mil células): sombra do sol, grão do chão, cor sorteada de folhas, grama e flores e a queda das folhas (`glslHash`, por seno); caminho: hash inteiro, como o `aguaHash`. Antes do GL5 ou junto | mundo |
| DS12 | — | umidade mais esticada, para andar no eixo x trocar de bioma mais depressa | mundo |
| DS13 | 21 | espécies novas de sub-bosque: giesta (arbusto de flor amarela, no campo) e sabugueiro (arbusto alto de margem, com fruto). A urze já foi para a MA3 | flora |
| DS16 | 5b | inverno sem neve: hoje é uma cor parda só; geada, capim deitado e fruto vermelho que contraste | flora, estações |
| LC18 | GL3 | tundra completa, depois dos bolsões frios ([ficha](../estudos/liberdade-biomas/README.md#tundra)) | biomas |
| LC19 | GL5 | calota de gelo ([ficha](../estudos/liberdade-biomas/README.md#calota)) | biomas |
| LC20 | GL7 | estepe seca no lugar de savana e deserto ([ficha](../estudos/liberdade-biomas/README.md#estepe-seca-faixa-quente-por-último)) | biomas |
| DS19 | OT | **sombra**: cada redesenho custa de 1/7 a 1/4 do quadro, e o sol andando o pede a cada 1 a 4 quadros. Baratear o redesenho: DS1. Medir a altura mais fino não compensa: quem manda na cadência é quase sempre a árvore alta, não a parede. Mapa em 4096 e sem pular quadro (operador) | sombra |
| DS22 | OT | **rocha nova da montanha, resto**: a janela fria no cume ainda leva ~2,5 s em Node; a meta era ~2. Sobram o nível da água na grade de 0,4 (`tapaAgua`), os lugares do rio (`lugaresDoRio`) e os encostados das casas da margem, sem função dominante. Com o B102 | desempenho |
| DS23 | OT | **rocha e água frias na thread principal, resto**: no salto, `quadroDoSalto` lê a altura do destino no mapa da janela antiga: uma leitura para o quadro 0,5 a 1 s; ler só dentro do campo. Depois, o cenário vivo (`prepararPlantas`) e as bacias do boot ou longe da janela. Com o DS21 | desempenho |
| DS25 | — | **chão à vista no alto da montanha**: onde a grama não cobre (0,76 da tela), roda o material inteiro do chão, com o trecho da montanha (`ROCHA_MONTANHA`, `terreno_relevo_view.ts`). Hipótese pelos contadores; medir antes, com `chao` e `chao-sem-pedra` no alto | desempenho |
| DS26 | — | **faixa do junco sobre a água** (`sombra-junco`, `grama_view.ts`): com os bichos da água, pinta mais 0,37 da tela na noite de vagalumes e 0,25 no alto. Hipótese; medir antes, com `grama-sem-sombra-junco` | desempenho |
| DS21 | OT | **abertura, o que falta**: a tarefa de ~2 s depois da espera do Worker (sistemas e desenho de aquecimento); compilar os programas durante a espera e repartir o resto. Na 1ª visita a um lugar, a espera é a grama no Worker | boot |
| DS28 | — | **CI enxuto, resto**: uma semana depois de publicado, contar o que só o completo pegou; mais de um erro de verdade, a suíte com uma semente por caso entra no enxuto. E dividir os seis testes mais longos (`tempos.json`), o piso do completo | testes, CI |
| DS14 | 22 | ritmo do quadro: o Chrome do Android para em 60 Hz e talvez suba a 120 com o dedo na tela; medir com e sem toque e decidir se trava em 60. `depth: false` no canvas pouparia só memória | desempenho, item 22 |
