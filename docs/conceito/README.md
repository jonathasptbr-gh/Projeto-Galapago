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
| [núcleo](nucleo.md) | premissa, desequilíbrios, controle, combate, formas, elementos, tempo, morte, saúde, cenário destrutível | E6, FC1, ES1 e 20 |
| [habilidades](habilidades.md) | o que cada elemento faz em cada animal, com os combos | E6 |
| [combate](combate.md) | luta de leitura, motivo do conflito, builds, troca no recanto, raros | LU1 e RE1 |
| [online](online.md) | coop, cosméticos, live service e o que já se prepara | — |
| [controles](controles.md) | caminho, joystick na tela, teclado e mouse; câmera baixa | CT1 e CB1 |
| [desafios](desafios.md) | regras dos desafios, sete propriedades da matéria, pontos de interesse e eventos | E6 e 19 |
| [narrativa](narrativa.md) | pesquisador, simulação, final | 18 e 19 |
| [ecossistema](ecossistema.md) e [mundo reativo](mundo-reativo.md) | teia de fauna, microfauna, mundo que se lembra; sentidos e pequenas reações | 6 a 10 |
| [biomas](biomas.md) e [montanha](montanha.md) | faixas de clima e gelo; o bioma de montanha e as 11 decisões | GL2 a GL5, R49 |
| [estilo](estilo.md) e [ideias](ideias.md) | direção visual e cortes do modo Artístico; assuntos fora de qualquer fila | AC11b, 5b e 21 |

## Estacionamento

Ideias e retoques que apareceram no meio do caminho: os do operador e, no fim (DS), propostas técnicas que sobraram dos estudos.

Cada linha já tem o seu item no [roadmap](../ROADMAP.md) (coluna *item*), que diz quando se faz; aqui fica o detalhe do pedido. Ideia nova entra sem item, e a gerência a encaixa com o operador. A linha sai no commit que a implementa.

| # | item | ideia ou retoque | onde |
|---|------|------------------|------|
| R44 | R47 | fio de água no fundo da ravina na chuva (pedido do RT8 que não entrou; conferir antes quanto a chuva simulada já junta ali) | água, relevo |
| R45 | R45 | bichos deitarem o corpo na encosta, como ela: hoje seguem nivelados, e no barranco em pé metade do corpo entra na terra | fauna |
| R46 | CB1 | **visão a distância** (operador): na câmera baixa (em controles) e no zoom largo do alto da montanha, ver o relevo real além da janela: perto o jogo; no meio malha simples com a cor do lugar e árvore em cartão; longe só relevo e massa de copas, na bruma. Sem grama, bicho nem sombra; imagem antes | desenho, mundo |
| R47 | R47 | **nascente do tamanho do rio** (operador): a água que sai é a que chega. Lago do alto com paredão que chora por muitas frestas; fonte que jorra da fresta; lago de mata represado, borbulhando; brejo de fios só para riacho fino. Diques de tronco e pedra nos rios de mata. Com a nascente entupida | água, relevo, flora, desafios |
| R49 | R49 | **montanha como mapa** (operador): a [trama de trilhas](../guias/mundo.md#montanha) está no jogo. Falta: quedas à vista da trilha, e nos platôs plantas e bichos diferentes conforme a altura; gerar o maciço mais rápido (`laminaDoQuadro`). Raro: degrau (4023, 4033, 3025, 315). Com R47 | mundo, água, flora |
| R50 | ES1 | **queda grande pelo caminho desenhado** (operador): se o caminho passa da beira, o animal pula, de qualquer altura; o pulo automático fora do caminho não | criatura |
| R51 | LC17 | **respingos ao andar na água** (operador): rever o formato dos que saltam para cima | água |
| R52 | LC17 | **som de andar na água** (operador): hoje parece passo; deve soar como água empurrada, contínua; talvez juntar dois sons | som |
| R54 | CB1 | **câmera automática na diagonal** (operador): diante de barranco ou descendo, virar um pouco de lado em relação ao caminho, para mostrar a inclinação e o que vem depois. O giro à mão não muda | câmera |
| R55 | CT1 | **tirar a barra do topo que gira a câmera** (operador): ficam os dois dedos, juntos ou o segundo durante o traço | controles |
| R61 | R61 | **peixe nada sempre alinhado com o corpo** (operador): hoje desliza de lado nas manobras; deve fazer curva com raio, e pode dobrar um pouco mais o corpo para a curva fechada e rápida | fauna |
| R74 | E6b | **pegadas, o resto** (operador; quando ele pedir): bisão no fundo de rio e lago, conforme o material (pela metade, `claude/cascos-fundo`); no gramado, a marca só no buraco do casco, grama inteira em volta, imagem antes; lobo na lama do fundo (`claude/pegadas-fundo-lobo`) | criatura, chão |
| R73 | E6b | **inércia no voo da garça** (operador; só quando ele pedir): solta a corrida, ela guarda o embalo e freia aos poucos; largado o controle, embalada ela pousa mais depressa, e devagar, como hoje. A corrida embala, não só sobe; o ritmo passa de uma ação à outra sem corte | criatura |
| R64 | E6b | **acertos dos corpos** (operador), em sessão própria: Anuaf, cobra e garça dormem de olhos abertos no menu | criatura |
| R72 | E6b | **Anuaf, a bola de pelo, com pelo longo** (operador): macio, de muitos fios, não espinhos. O corpo encolhe, e o volume de hoje vira pelo: fios longos por fora, enchimento por dentro; contorno felpudo, olhos grandes. Pode pesar, mas é central ao conceito: medir o custo; imagem antes | criatura |
| R66 | VF1 | **fumaça que sobe e vira nuvem** (operador), como nuvem escura, com as sombras dela revistas | clima, desenho, sombra |
| R68 | FM2 | **emenda do pé da árvore** (operador): na árvore grande aparece uma linha onde o tronco encontra a parte alargada; tirar só a linha, junto das copas, sem mexer nas raízes | flora |
| R70 | FM2 | **moita de esconder macia** (operador): cada uma, uma massa só, com a luz suave de tufo a tufo; as vizinhas se juntam em touceira contínua, sem bolas lado a lado; e o desenho dos outros arbustos e das copas. Imagem antes; depois da grama da beira | flora |
| R67 | OT | **`smoothstep` com as bordas invertidas** em `quedas_view.ts` (respingo) e `rocha_montanha_view.ts` (veio): o GLSL não define o resultado; sem defeito relatado. Conserto: `1.0 - smoothstep` na ordem certa, com a mesma imagem | desenho |
| R38 | LC16 | cavernas, tocas e túneis simples no relevo novo, importantes para a narrativa e para vários elementos de interação; pedem conceito próprio | relevo, mundo, conceito |
| SB2 | E6b | **perseguir um alvo** (já no corpo, sem uso hoje): neve, vau e encosta não a freiam (2C-14; causa e conserto em `caca/ACHADOS.md`, no ramo `claude/caca-bugs-2`) | criatura |
| DS3 | OT | tronco simplificado no zoom afastado: tronco e galho são 40–55 % dos triângulos da árvore; a etapa `troncos` mede o teto | desempenho |
| DS7 | OT | **água mais barata, resto**: falta medir a refração sozinha (`agua-sem-refracao`); a cópia da cena é barata e fica. Imagem parada igual, sem fantasma andando | água |
| DS8 | GL5 | precisão longe da origem (além de ~20 mil células): sombra do sol, grão do chão, cor sorteada de folhas, grama e flores e a queda das folhas (`glslHash`, por seno); caminho: hash inteiro, como o `aguaHash`. Antes do GL5 ou junto | mundo |
| DS12 | GL2 | umidade mais esticada, para andar no eixo x trocar de bioma mais depressa | mundo |
| DS13 | — | espécies novas de sub-bosque: giesta (arbusto de flor amarela, no campo) e sabugueiro (arbusto alto de margem, com fruto). A urze já foi para a MA3 | flora |
| DS16 | 5b | inverno sem neve: hoje é uma cor parda só; geada, capim deitado e fruto vermelho que contraste | flora, estações |
| LC18, LC19 | GL3, GL5 | tundra completa, depois dos bolsões frios ([ficha](../estudos/liberdade-biomas/README.md#tundra)); calota de gelo ([ficha](../estudos/liberdade-biomas/README.md#calota)) | biomas |
| DS19 | OT | **sombra, reserva**, se faltar para os 75: um buffer por janela para tronco, sub-bosque e rocha (obra grande); miolo opaco na copa (pede imagem); limpar só a região (não medido); um cartão por árvore. Aprovada a mistura, sai o mapa único guardado; o do ACELERADOR fica | sombra |
| DS49 | OT | **sombra, memória:** um par de mapas só, do tamanho da faixa de perto, para todo zoom: ~143 MB em vez de ~204; depois do FPS no S24 (operador). Junto, medir a leitura com o peso em 0,5, que as etapas da GPU não veem | sombra |
| DS22 | OT | **rocha nova da montanha, resto**: a janela fria no cume ainda leva ~2,5 s em Node; a meta era ~2. Sobram o nível da água na grade de 0,4 (`tapaAgua`), os lugares do rio (`lugaresDoRio`) e os encostados das casas da margem, sem função dominante | desempenho |
| DS23 | OT | **quadros longos da corrida, resto** ([ler](../guias/medicao.md#teste-geral)): conferir no TESTE GERAL. A coleta grande vem da soma dos `ArrayBuffer`: reusar os do recorte da grama (~1,2 MB/s) e os da janela. ~30 KB por quadro são do cenário vivo. A `flora` de espécie nova ainda leva 8 a 15 ms numa malha, em Node | desempenho |
| DS41 | OT | **chunk novo e boot longe**: o declive de cada chunk novo (`sombra_chao`, ~0,2 ms em 5 a 9): levar ao Worker. No boot longe do começo do mundo, `inicioDoMundo` descreve bacias a frio atrás da tela: o Worker mandar a célula | desempenho |
| DS40 | OT | **quadro do pulo**: o `noRecanto`, ao escolher onde ela cai, pesa num quadro a cada pulo na montanha; já usa grade e custa metade (em Node, até ~1 ms no comum e ~6 no pior). Resta guardar por lugar | desempenho, criatura |
| DS21 | OT | **abertura, o que falta**: a tarefa de ~2 s depois da espera do Worker (sistemas e desenho de aquecimento); compilar os programas durante a espera e repartir o resto. Na 1ª visita a um lugar, a espera é a grama no Worker | boot |
| DS28 | OT | **CI enxuto, resto**: uma semana depois de publicado, contar o que só o completo pegou; mais de um erro de verdade, a suíte com uma semente por caso entra no enxuto. E dividir os seis testes mais longos (`tempos.json`), o piso do completo | testes, CI |
| DS43 | OT | **desempenho no navegador**: boas práticas cruzadas com o jogo; o [estudo](../estudos/desempenho-navegador/README.md) guarda as propostas que esperam a escolha do operador, e as feitas estão nos guias | desempenho |
| DS55 | OT | **sobras da saída da MÉDIA e da BAIXA**: o modo `auto` das partículas, que nada liga; as copas em cartões de `flora_frias.json`; os tempos do `sombra_teto`; sem teste, a esfera de corte da copa T3 e a margem na cheia | limpeza |
| DS58 | OT | **Artístico acima da meta junto da água**: numa vista de lago, 270 mil triângulos e 162 chamadas; a grama da beira soma até 17 mil (excesso aceito pelo operador) | desempenho |
| DS54 | OT | **o que pesa no lugar da sombra** (aprovado, para 30/12): o TESTE DE LIMITES mede ali também chão, plantas, troncos e passe final, dentro do tempo; é o único caso abaixo de 75 ([resultado](../estudos/cena-e-copas/README.md#o-resultado-no-s24)) | medição, sombra |
| DS53 | OT | **bloco comum de valores, prova pequena** (P3 do [estudo](../estudos/cena-e-copas/README.md#1-o-processador)): só luz, névoa e sombra. Em espera, depois do DS54 | flora, sombra |
| DS57 | OT | **sobras vistas nos guias**: `emCurso` e `parar` de `procura_lugar.ts` sem uso no jogo; comentários que ainda falam da vida salva (`dono_do_save.ts`) e das pegadas no registro (`aquecer_programas.ts`) | limpeza |
| DS56 | CA1 | **grama e cenário vivo, defeitos só lidos** (quase invisíveis): urze recusada abre um pé sem capim e soa a grama; na borda de cratera ou laje, moita pela metade e faixa do junco ficam; flor parada não se refaz se só o zoom muda; laje montada depois da troca não corrige a planta | flora |
