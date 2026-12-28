# Conceito — índice

O que o jogo quer ser e ainda não é. O que já existe está nos [guias](../guias/web.md); a ordem, no [roadmap](../ROADMAP.md). Conceito não autoriza código: a direção o fecha com o operador antes de um item entrar na fila.

## Premissa (regra do operador)

Um jogo sobre **manter o equilíbrio de um mundo vivo, explorando-o e interagindo com ele**. O jogador é uma IA num corpo biológico artificial que toma a forma dos animais e absorve elementos das plantas (ver o [mapa](#mapa)).

## Princípios do mundo

- **Realidade ilustrada:** o mundo parte da ecologia real, simplificada e um pouco caricata. A referência é a chuva, as poças e o alagamento que já existem.
- **O lugar tem consequência, não rótulo:** o pântano não é um lugar de medo, é um ambiente úmido o tempo todo, bonito no sol e inconveniente de cruzar; tudo nele segue dessa umidade.
- **Mundo contínuo:** sem mar nem borda. Mudar o gerador preserva divisores, rios, margens, bacias e o encaixe dos chunks.

## Mapa

| documento | o que guarda | itens |
|---|---|---|
| [núcleo](nucleo.md) | premissa, desequilíbrios, controle, combate, formas, elementos, tempo, morte, saúde, cenário destrutível | 11 a 15 e 20 |
| [desafios](desafios.md) | regras dos desafios, sete propriedades da matéria, pontos de interesse e eventos | 13 |
| [narrativa](narrativa.md) | pesquisador, simulação, filhote órfão, final | 18 e 19 |
| [ecossistema](ecossistema.md) | teia de fauna, microfauna, mundo que se lembra | 6 a 10 |
| [biomas](biomas.md) | mapa global, faixas de clima, gelo | GL2 a GL7 |
| [montanha](montanha.md) | plano do bioma de montanha e as 11 decisões | M1 a M11 |
| [estilo](estilo.md) | direção visual e cortes do modo Artístico | AC11b, 5b e 21 |
| [ideias](ideias.md) | assuntos sortidos, fora de qualquer fila | — |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho: os do operador e, no fim (DS), propostas técnicas que sobraram dos estudos.

Cada linha já tem o seu item no [roadmap](../ROADMAP.md) (coluna *item*), que diz quando se faz; aqui fica o detalhe do pedido. Ideia nova entra sem item, e a gerência a encaixa com o operador. A linha sai no commit que a implementa.

| # | item | ideia ou retoque | onde |
|---|------|------------------|------|
| R16 | 11 | resumo da vida em números na tela da morte (dias, comidas, caças, fugas, dano por causa); rever depois do E6 | morte, HUD |
| R44 | — | fio de água no fundo da ravina na chuva (pedido do RT8 que não entrou; conferir antes quanto a chuva simulada já junta ali) | água, relevo |
| R45 | — | bichos e presa deitarem o corpo na encosta, como ela: hoje seguem nivelados, e no barranco em pé metade do corpo entra na terra | fauna |
| R46 | — | **visão a distância** (operador): na câmera baixa e no zoom largo do alto da montanha, ver o relevo real além da janela: perto o jogo; no meio malha simples com a cor do lugar e árvore em cartão; longe só relevo e massa de copas, na bruma. Sem grama, bicho nem sombra; imagem antes | desenho, mundo |
| R47 | — | **nascente do tamanho do rio** (operador): a água que sai é a que chega. Lago do alto com paredão que chora por muitas frestas; fonte que jorra da fresta; lago de mata represado, borbulhando; brejo de fios só para riacho fino. Diques de tronco e pedra nos rios de mata. Com a nascente entupida | água, relevo, flora, desafios |
| FV1 | FV1 | **floresta de verdade** (operador): longa, muito tempo sem ver campo, só clareiras pequenas; variada, com matas de bétula ou de salgueiro; rios, córregos e lagos pequenos cercados de árvore; também em morro e aclive, quase montanha. O lago segue fonte de mata, mas não a única | mundo, flora |
| R49 | R49 | **montanha como mapa, não espiral** (operador): hoje cada caminho sobe sozinho, sem ramo nem cruzamento, e nada há além dele. Trilhas emaranhadas, com opções, garantidas e pouco demarcadas até o topo, cortadas por rio, lago e cachoeira, com platôs de vegetação. Com R47 e M5 | mundo, água, flora |
| R50 | ES1 | **queda grande só no pulo manual** (operador): o pulo automático e o caminho não descem queda muito grande; o pulo dado à mão ignora o limite e desce de qualquer altura | criatura |
| R51 | — | **respingos ao andar na água** (operador): rever o formato dos que saltam para cima | água |
| R52 | — | **som de andar na água** (operador): hoje parece passo; deve soar como água empurrada, contínua; talvez juntar dois sons | som |
| R54 | — | **câmera automática na diagonal** (operador): diante de barranco ou descendo, virar um pouco de lado em relação ao caminho, para mostrar a inclinação e o que vem depois. O giro à mão não muda | câmera |
| R55 | — | **tirar a barra do topo que gira a câmera** (operador): ficam os dois dedos, juntos ou o segundo durante o traço | controles |
| R61 | — | **peixe nada sempre alinhado com o corpo** (operador): hoje desliza de lado nas manobras; deve fazer curva com raio, e pode dobrar um pouco mais o corpo para a curva fechada e rápida | fauna |
| R63 | — | **vento do pulo em anel que se expande** (operador): a névoa meio transparente hoje sai em raios, como estrela; deve ser uma forma circular, um anel que cresce em volta do pulo. Folhas e grama soltas ficam; imagem antes | clima, vento |
| R38 | — | cavernas, tocas e túneis simples no relevo novo, importantes para a narrativa e para vários elementos de interação; pedem conceito próprio | relevo, mundo, conceito |
| SB1 | 11 | **defeitos conhecidos da SOBREVIVÊNCIA, comida**: recusa o traço por fruta de que já desistiu (2C-01); o toque marca a fruta errada (02) ou alta demais para a boca (03); a marca fica acesa no fruto já comido (11) | sobrevivência, toque |
| SB2 | 11 | **idem, caçador**: o salto dele passa pela parede da montanha (2C-06); atrás do alvo marcado, neve, vau e encosta não a freiam (14); a bola de fogo pode acertá-lo sem queimar (15) | caça, criatura |
| SB3 | 11 | **idem, sede**: com ela zerada, não pula obstáculo, mas pula degrau (2C-13); bebe do alto do paredão (16). Causa, prova e conserto dos nove: `caca/ACHADOS.md`, no ramo `claude/caca-bugs-2` | sobrevivência |
| DS3 | 22 | tronco simplificado no zoom afastado: tronco e galho são 40–55 % dos triângulos da árvore; a etapa `troncos` mede o teto | desempenho, item 22 |
| DS4 | 22 | um desenho por espécie na janela, juntando os trechos; prioridade baixa: no aparelho, lugar com o dobro de chamadas gasta quase a mesma CPU | desempenho, item 22 |
| DS6 | 22 | grama mais larga e com menos lâminas no zoom afastado, no mesmo volume; esbarra na regra da densidade, então só com o sim do operador | grama |
| DS7 | OT | **água mais barata, resto**: no espelho de plantas, junco e moita são cerca de metade dos fragmentos ou mais, e 7 em 10 deles o recorte joga fora. Falta medir a refração sozinha (`agua-sem-refracao`); a cópia da cena é barata e fica. Imagem parada igual, sem fantasma andando | água |
| DS8 | GL5 | precisão longe da origem (além de ~20 mil células): sombra do sol, grão do chão, cor sorteada de folhas, grama e flores e a queda das folhas (`glslHash`, por seno); caminho: hash inteiro, como o `aguaHash`. Antes do GL5 ou junto | mundo |
| DS12 | — | umidade mais esticada, para andar no eixo x trocar de bioma mais depressa | mundo |
| DS13 | 21 | espécies novas de sub-bosque: giesta (arbusto de flor amarela, no campo) e sabugueiro (arbusto alto de margem, com fruto). A urze já foi para a MA3 | flora |
| DS16 | 5b | inverno sem neve: hoje é uma cor parda só; geada, capim deitado e fruto vermelho que contraste | flora, estações |
| LC18 | GL3 | tundra completa, depois dos bolsões frios ([ficha](../estudos/liberdade-biomas/README.md#tundra)) | biomas |
| LC19 | GL5 | calota de gelo ([ficha](../estudos/liberdade-biomas/README.md#calota)) | biomas |
| LC20 | GL7 | estepe seca no lugar de savana e deserto ([ficha](../estudos/liberdade-biomas/README.md#estepe-seca-faixa-quente-por-último)) | biomas |
| DS19 | OT | **sombra, reserva**, se faltar para os 75: um buffer por janela para tronco, sub-bosque e rocha (obra grande); miolo opaco na copa (pede imagem); limpar só a região (não medido); um cartão por árvore. Aprovada a mistura, sai o mapa único guardado; o do ACELERADOR fica | sombra |
| DS49 | OT | **sombra, memória:** um par de mapas só, do tamanho da faixa de perto, para todo zoom: ~143 MB em vez de ~204; depois do FPS no S24 (operador). Junto, medir a leitura com o peso em 0,5, que as etapas da GPU não veem | sombra |
| DS22 | OT | **rocha nova da montanha, resto**: a janela fria no cume ainda leva ~2,5 s em Node; a meta era ~2. Sobram o nível da água na grade de 0,4 (`tapaAgua`), os lugares do rio (`lugaresDoRio`) e os encostados das casas da margem, sem função dominante | desempenho |
| DS23 | OT | **quadros longos da corrida, resto** ([ler](../guias/medicao.md#teste-geral)): conferir no TESTE GERAL. A coleta grande vem da soma dos `ArrayBuffer`: reusar os do recorte da grama (~1,2 MB/s) e os da janela. ~30 KB por quadro são do cenário vivo. A `flora` de espécie nova ainda leva 8 a 15 ms numa malha, em Node | desempenho |
| DS41 | OT | **chunk novo e boot longe**: o declive de cada chunk novo (`sombra_chao`, ~0,2 ms em 5 a 9): levar ao Worker. No boot longe do começo do mundo, `inicioDoMundo` descreve bacias a frio atrás da tela: o Worker mandar a célula | desempenho |
| DS40 | OT | **quadro do pulo**: o `noRecanto`, ao escolher onde ela cai, pesa num quadro a cada pulo na montanha; já usa grade e custa metade (em Node, até ~1 ms no comum e ~6 no pior). Resta guardar por lugar | desempenho, criatura |
| DS21 | OT | **abertura, o que falta**: a tarefa de ~2 s depois da espera do Worker (sistemas e desenho de aquecimento); compilar os programas durante a espera e repartir o resto. Na 1ª visita a um lugar, a espera é a grama no Worker | boot |
| DS28 | — | **CI enxuto, resto**: uma semana depois de publicado, contar o que só o completo pegou; mais de um erro de verdade, a suíte com uma semente por caso entra no enxuto. E dividir os seis testes mais longos (`tempos.json`), o piso do completo | testes, CI |
| DS43 | OT | **desempenho no navegador**: boas práticas cruzadas com o jogo; o [estudo](../estudos/desempenho-navegador/README.md) guarda as propostas que esperam a escolha do operador, e as feitas estão nos guias | desempenho |
| DS50 | OT | **reaproveitamento, lote R2** (aprovado, depois de 30/12): uma memória de grade só na geração, no lugar de quatro, e a conta do chão sem refazer ([estudo](../estudos/reaproveitamento/README.md#ordem-sugerida)); o mundo sai idêntico, por hash | mundo, desempenho |
| DS51 | OT | **reaproveitamento, lote R3** (aprovado, depois de 30/12): o fogo para de revistar a cena quando tudo rebrotou, e o pacote miúdo, um commit por troca (mesmo estudo). O vento só depois do B120 | fogo, desempenho |
| DS55 | — | **sobras da saída da MÉDIA e da BAIXA**: o modo `auto` das partículas, que nada liga; as copas em cartões de `flora_frias.json`; os tempos do `sombra_teto`; sem teste, a esfera de corte da copa T3 e a margem na cheia | limpeza |
| DS54 | OT | **o que pesa no lugar da sombra** (aprovado, para 30/12): o TESTE DE LIMITES mede ali também chão, plantas, troncos e passe final, dentro do tempo; é o único caso abaixo de 75 ([resultado](../estudos/cena-e-copas/README.md#o-resultado-no-s24)) | medição, sombra |
| DS53 | OT | **bloco comum de valores, prova pequena** (P3 do [estudo](../estudos/cena-e-copas/README.md#1-o-processador)): só luz, névoa e sombra. Em espera, depois do DS54 | flora, sombra |
| DS14 | 22 | ritmo do quadro: medido no S24, o Chrome dá 60 Hz e sobe a 120 só com o dedo na tela; o limite de 60 já segura. Resta `depth: false` no canvas, que pouparia só memória | desempenho, item 22 |
| DS39 | — | **traçado da cachoeira, prova que falta**: a `quebra.mjs` faz 18 quebras em `traco_queda.ts`, e 5 passam sem teste vermelho: quando nasce uma coluna e quando se abre o rasgo (`ATRASO`, `entra`, `doCaminho`), e uma fronteira `>`/`>=` | testes, água |
