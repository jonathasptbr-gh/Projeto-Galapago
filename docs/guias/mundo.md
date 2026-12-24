# Mundo — geração, janela, precisão, semente e edições

O mundo inteiro sai de uma semente, sem borda e sem mar: a mesma semente dá o mesmo lugar em qualquer ordem de visita. A cena mostra uma janela dele, que anda com a criatura.

Rios, lagos e a beira estão na [água](agua.md); árvores, plantas e grama, na [flora](flora.md); a temperatura por lugar, no [clima](clima.md#temperatura).

## Medidas

- 1 célula = 1 unidade de cena = `PX` px da simulação. Chunk de `TAMANHO_CHUNK` células, janela de `CHUNKS_JANELA` × `CHUNKS_JANELA` chunks (80×80 células).
- ±`LIMITE_COORDENADA` células é só a faixa em que a conta é segura: valida URL e save, não é borda do mundo. `sim/mapa/` é puro: tudo sai de (coordenada, semente), sem estado de quem perguntou antes.

## Campo, bacias e biomas

Arquivos: `sim/mapa/campo.ts`, `sim/mapa/bacia.ts`, `sim/mapa/ruido.ts`, `sim/mapa/habitat.ts`, `sim/mapa/chunk.ts`, `sim/mapa/regiao.ts`

- **Bacias** ([`bacia.ts`](../../web/src/sim/mapa/bacia.ts)): o plano se parte em regiões de cerca de `PASSO_BACIA` células, cada uma com um fundo e um divisor. O fundo guarda o lago; o divisor sobe para a serra.
- **Elevação** (0 a 1) vem da posição na bacia mais ruído, nunca abaixo de `PISO`: não existe fundo de mar. O nível de jogo vai de 1 a 8 (`nivelContinuo`).
- **Bioma**, nesta precedência: serra pela altitude, pântano onde há banhado, margem pela distância à água, e floresta ou campo pela umidade. O banhado fica junto da água: o anel inteiro do lago nas bacias de pântano, trechos baixos da beira nos outros lagos, deltas e brejos de baixada.
- **Rótulos antigos no código:** `montanha` é a serra, `planicie` é o campo e `oceano` é a água fixa (lago e rio), não um mar.
- **`habitat.ts` é a única porta** dos pesos de bioma: flora, fauna e chão leem dali, e por isso concordam na fronteira. A exceção é a mata só pelo clima, sem a água (`mataEm`, na beira, e a escolha do início).
- [`chunk.ts`](../../web/src/sim/mapa/chunk.ts) gera um chunk; [`regiao.ts`](../../web/src/sim/mapa/regiao.ts) dá o mesmo conteúdo para qualquer retângulo.

**Armadilhas:**

- O ruído é hash inteiro (`ruido.ts`), sem `Math.sin`: seno muda entre aparelhos e a semente deixaria de ser a mesma.
- Há três hashes: `hash2` (mapa), `sementeDaCelula` (grama e fogo) e o das brisas. Parecem repetidos; trocar um pelo outro muda o que cada semente mostra.
- Mudar o gerador muda o chão sob as edições guardadas: sobe `VERSAO_GERADOR` ([save](#edições-do-relevo-e-save)).

## Início da partida

Arquivos: `sim/mapa/inicio.ts`

Sem vida salva nem canto no link, a criatura começa na margem seca do lago da bacia da origem, do lado oposto à chegada dos rios e, entre os candidatos, onde há mais mata por perto.

- O lugar é seco num quadrado de 5×5 células, longe do leito dos rios e, se houver, em chão manso (`chaoManso`), fora de colina e barranco. Se nenhum ponto da margem serve, a busca abre em anéis em volta da origem.
- `mundo_sementes.test.ts` confere, em sementes fixas e sorteadas, que o começo é seco e que há lago, rios e lagoas em volta.

## Relevo

Arquivos: `sim/mapa/relevo.ts`, `sim/mapa/relevo_chunk.ts`, `sim/mapa/altura_jogo.ts`, `sim/niveis.ts`, `terreno_relevo_view.ts`
Dados: `relevo.json`, `terrenos.json`

- **Altura contínua:** o perfil `jogo` de [`relevo.json`](../../dados/relevo.json) leva a elevação à altura em unidades. A base já sai escavada por rios e lagos (`alturaProcedural`).
- **Malha por chunk:** 2 segmentos por célula, sem parede vertical. Os vértices de fora do chunk (halo) entram só na normal, e a emenda não aparece.
- **Material:** cada vértice mistura quatro materiais (terra, rocha, chão de mata, campo) por pesos que somam 255. O fragmento recorta a borda com ruído; as cores vêm de [`terrenos.json`](../../dados/terrenos.json).
- **Uma altura só:** quem precisa do chão chama [`altura_jogo.ts`](../../web/src/sim/mapa/altura_jogo.ts). A conta interpola os mesmos triângulos da malha; interpolar bilinear faria o pé flutuar ou afundar. `baseNaPegada` dá o chão mais baixo sob um objeto largo: tronco e pedra não ficam com o pé no ar na encosta.

## Relevo novo

Arquivos: `sim/mapa/relevo_formas.ts`, `sim/mapa/relevo_opcao.ts`, `sim/mapa/raizes_barranco.ts`, `sim/mapa/lugares_relevo.ts`

Colinas, barrancos, ravinas e desníveis fora da montanha, em todo mundo.

- **Depois da água** (`formasDoRelevo`): rios e lagos ficam onde estão e o chão ao lado sobe, então o rio corre no fundo do vale. Só a ravina corta, e nada muda rente à lâmina. O TELEPORTE de ⚙ leva a uma colina, a um barranco e a uma ravina (`lugarDoRelevo`).
- **Formas:** colina de 3 a 8 u (`colinaDaCelula`), às vezes com um lado cortado em barranco; barranco na beira do rio; ravina de 2 a 4 u que desce até a água (`ravinaDaCelula`); ondas de até ~2 u em toda parte; degraus na serra baixa. Perto do início tudo é mais suave.
- **Passagem:** sempre há caminho a pé e nada prende (`rt8_passagem.test.ts`). A parede é de terra em faixas (na serra, de rocha), com raízes na quina da de terra e sem planta de chão nem moita (`encostaSemPlanta`); a grama só falta na parede.

## Serra viva

Arquivos: `sim/mapa/serra_viva.ts`, `sim/mapa/lugares_serra.ts`, `sim/zimbro.ts`, `sim/mapa/serra_nova.ts`, `sim/mapa/bancadas_serra.ts`

A serra coberta como charneca, só com **SERRA VIVA** ligada em ⚙ (nasce desligada; trocar recarrega). O chão não muda de altura; desligada, tudo é o de sempre. TELEPORTE › SERRA leva ao topo, à encosta, à borda com a mata e à passagem para a montanha.
- **Cobertura** (`coberturaDaSerra`): capim, terra ou rocha, pela exposição (altura e vento), umidade (dobra e água) e inclinação. O capim é ralo, curto e seco no exposto e alto na dobra; sob a urze não há fio. O chão nu leva a pedra miúda da montanha (`chao_pedras.ts`).
- **Ilha pequena** (`LARGA`): com pouca serra em volta, ela não é exposta: a grama e a mata do vizinho sobem por cima dela. **Pedra e castelo:** na [arte](arte.md#pedras-da-serra-viva). **Plantas:** na [flora](flora.md#arbustos-plantas-de-chão-e-cogumelos).
- **SERRA NOVA** (opção desligada, liga a da serra viva): degraus de rocha atravessados ao vento (`bancadas_serra`), com pinheiro só, que seguem raros pelo pé da montanha; entre eles, as `zonasDaSerra`, sem terra nua. Bichos do campo, urze que queima mais, poça na laje ([estudo](../estudos/serra/README.md)).

## Montanha

Arquivos: `sim/mapa/montanha.ts`, `sim/mapa/blocos_pedra.ts`, `sim/mapa/blocos_queda.ts`, `sim/mapa/cobertura_montanha.ts`, `sim/mapa/paredoes.ts`, `sim/mapa/passagens_montanha.ts`, `sim/mapa/pedras_montanha.ts`, `sim/mapa/formacoes_montanha.ts`, `sim/mapa/lugares_montanha.ts`
Arquivos: `sim/mapa/rochas_montanha.ts`, `sim/mapa/cachoeiras.ts`, `sim/pedra_malha.ts`, `sim/rocha_gasta.ts`, `rocha_montanha_view.ts`

Uma montanha por semente, de ~120 u, longe do começo do jogo. O plano do bioma inteiro está no [conceito](../conceito/montanha.md).
- **Lugar** (`primeiraMontanha`): o encontro de três divisores mais perto da origem cujo disco de `RAIO_MACICO` não toca as 3×3 bacias do início. Os rios nascem nela e descem aos lagos do pé.
- **Maciço liso** (`comMontanha`): sopé largo, um cume principal e dois ou três menores, com sulcos e cristas. Entra em `baseJogo`, antes da hidrografia: os rios são traçados sobre ele.
- **Paredões** (`paredaoEm`): degraus de 8 a 16 u, dois ou três gigantes de 26 a 34 u em rumos diferentes e o relevo fino, somados **depois** da água e sumindo perto dela (`distanciaDaAguaEm`). De 15 a 25% do núcleo passa de 45°.
- **Rampas** (`rampasDoRelevo`): duas faixas serpenteiam da base ao cume com a inclinação do chão inteiro (relevo, maciço e vales) limitada (`RAMPA_MAX`), nos rumos de menor corte, menos água e beira mansa onde cruzam um rio. Por elas se sobe a pé, sem pular.
- **Rios na encosta** (`pesoDaMontanha`): a água só desce e corre no fundo de um vale, sem baixada cheia, garganta nem barranco; nas bacias dos rios dela, a baixada é [encaixada](agua.md).
  - **Caminho:** andar por cima de espigão e atravessar pedra dura custa caro (`espinhaDoVale`): o rio procura a dobra da encosta e dá voltas.
  - **Nascente:** se o caminho passa por chão mais baixo que o destino ou volta a subir mais de `LOMBADA`, o rio nasce depois dali. Dois rios não correm lado a lado (`encontroDosRios`): o que encosta no principal deságua nele, e o que encosta em outro não nasce.
  - **Vale** (`medirVale`): o nível fica abaixo dos dois lados (`cavarVale`, `CAVA_LADO`), e o corte diminui com a distância até `FIM_DO_VALE`; onde o chão ainda é baixo, a margem se ergue e desce mansa por fora.
  - **Cachoeiras** (`cachoeirasDoRio`): o rio desce em poços ligados por quedas. Por montanha, dezenas de 1 a 4,5 u, de 1 a 7 de 6 a 15 u e, rara, uma maior; entre duas há sempre um trecho plano. A cortina é branca e mais larga que o rio, com um poço ao pé.
  - **Rocha da queda** (`pedrasDaCachoeira`): soleira de lajes de lado a lado na borda, sem barrar, e blocos no poço; na larga, pedras que dividem a cortina; de `COM_OMBROS` para cima, ombros. Em volta, laje rachada (`rochaDaCachoeira`). Com MONTANHA DE PEDRA são blocos (`blocosDaQueda`).
  - **Lagos do alto** (`lagosDoAlto`): onde o rio é manso, na parte alta, ele alarga num lago plano de 4 a 9,5 u de raio e 1 a 2 u de fundo, de 3 a 12 por montanha. A água para nele e sai pela outra ponta.
- **Pedras** (`pedrasDaMontanha`), feitas em código (`pedra_malha.ts`), por zona: parede, pé, borda, patamar e sopé. Pequenas: matacão, bloco e punhados raros de cascalho. A partir de `GRANDE`, só com apoio: o rochedo, de peças de aresta gasta (`rocha_gasta.ts`). As da água têm [desenho próprio](agua.md#margem-na-montanha).
- **Afloramento:** na parede, a rocha grande é a própria parede que sobressai, com 80 a 90% do volume enterrado. No granito, costelas a prumo; na rocha em camadas, prateleiras deitadas. Onde a parede vira ou acaba, encolhe ou não nasce. Com MONTANHA DE PEDRA, dá lugar aos blocos.
- **Volta** (`abrirPassagens`): onde a parede fecharia um patamar maior que o recanto do pulo, o degrau some numa faixa. O plano da montanha (1,5 a 3 s) sai de um Worker próprio logo após o boot e vai às outras threads (`receberFormas`).
- **Duas rochas** (`granitoDoRelevo`): uma linha que ondula entre os gigantes separa o granito (contrafortes, matacões, fendas a prumo) da rocha em camadas (ressaltos deitados, blocos). Forma, pedra e cor leem a mesma conta.
- **Formações** (`formacoesDaMontanha`): um a três pináculos de 5 a 10 u por cume e um ou dois arcos por onde se passa. Com MONTANHA DE PEDRA o arco é um portão da trilha e o pináculo se finca entre os blocos. São uma lista só; a laje e a saliência, muitas, saem por célula.
- **O que barra:** matacão, bloco, pináculo e os dois pés do arco; cascalho, laje, saliência e pedra da parede, não. Nada que barre cai na rampa nem onde fecharia uma passagem (`fechaPassagem`) ou deixaria um canto de chão preso entre a pedra e a queda (`fechaCanto`).
- **Cobertura do chão** (`coberturaDaMontanha`): cada ponto é parte grama, parte terra, parte pedra solta e parte rocha, sem fronteira, pela altura, inclinação, água perto, abrigo da dobra e ruído. Bioma, cor do chão, grama e flora leem daqui.
- **Plantas:** o capim do alto é curto (`porteDaGrama`), menos no bolsão abrigado, e amarelo (`tomDoAlto`); as outras rareiam por andares ([flora](flora.md#onde-cada-planta-nasce)). Nenhuma árvore nasce acima de `LINHA_ARVORE_MONTANHA`, e nenhuma planta de chão acima de 30° (`encostaSemPlanta`).
- **Rocha da parede** (`rochaDaMontanha`, em `rocha_montanha_view.ts`), a mesma no chão e na rocha grande, sem costura: projetada de lado, em estratos ou, no granito, em placas claras. Com a altura, clareiam e esfriam. A soma dos pesos do vértice diz quanto é montanha (`SOMA_NA_MONTANHA`).
  - A pedra solta por cima do chão é o [chão de pedras](render.md#chão-de-pedras). Com MONTANHA DE PEDRA (desligada), três caminhos gramados vão do cume ao pé entre patamares, degraus e paredes (`montanha_pedra`), com blocos (`blocos_pedra`) enterrados uns nos outros. O chão é o mais alto dos dois.
- **TELEPORTE › MONTANHA** alterna os `NOMES_DA_MONTANHA`: pé e borda do gigante, cume, rampa, água e margens. **FORMAÇÕES DA MONTANHA** (`lugaresDasFormacoes`): cada gigante, um pináculo, um arco, uma laje e uma saliência; na outra volta, outros. Sem o plano do Worker, esperam.

**Armadilhas:**

- Memória por semente usa `chaveDoMundo`, não a semente: os testes desligam a montanha, o relevo ou as margens (`relevo_opcao.ts`) para comparar, e com a mesma chave os dois mundos se misturam.
- O nível de jogo não conhece a montanha, e `baseJogo` não tem os paredões: regra que precise da altura lê `altura_jogo.ts`.
- A `borda` de `aguaComBordaEm` acaba na caixa do rio, em linha reta; o que some perto da água usa `distanciaDaAguaEm` ou `foraDaAguaEm`, que são contínuas.

## Andar no relevo

Arquivos: `sim/mundo.ts`

A regra está em `regra`, dentro de [`relevo.json`](../../dados/relevo.json); [`mundo.ts`](../../web/src/sim/mundo.ts) a aplica.

- **Encosta:** até `lento_de_graus` a marcha é cheia; daí a `andar_max_graus`, quase a pique, ela sobe e desce, e a velocidade ao longo do chão cai aos poucos até `fator_lento` (`fatorInclinacao`). Os bichos freiam igual.
- **Falésia** (acima de `andar_max_graus`): não se entra nela andando, nem subindo nem descendo: a regra é da inclinação do chão. Quem já está nela (pouso, empurrão) só sai descendo ou de lado.
- **Pulo na MONTANHA:** `desceDemais` recusa a descida maior que `puloDesce` e a que acaba num chão de menos de `recantoDaMontanha` u² cercado de falésia ou apertado (`folga`): o salto para antes, na borda, e o bote já nasce mirando ali (`alvoDoBote`).
- **Pulo:** pousa até `pulo_sobe` acima do ponto de saída, ou aonde a reta se suba a pé (`sobeDemais`), e desce qualquer altura; nunca pousa na falésia.
- **Água** é andável, com vau e nado, e a funda sustenta: ali o leito não barra ([água](agua.md#água-simulada)). Fora da janela não se anda.

## Streaming dos chunks

Arquivos: `coordenador_fila.ts`, `streaming_comum.ts`, `prefetch_worker.ts`, `mundo_chunks.ts`, `sim/continuidade.ts`, `sim/mapa/gerenciador.ts`, `sim/mapa/janela.ts`, `sim/mapa/preparo.ts`, `sim/mapa/margem_chunk.ts`, `sim/mapa/estatico_janela.ts`, `sim/espera_bacias.ts`

A janela de 5×5 chunks anda quando o corpo chega a `MARGEM_JANELA` células da borda (mais, na [tela larga](criatura.md#câmera)). A janela seguinte já vem pronta do Worker: a troca só muda ponteiros e rebaseia posições, uma vez.

- **Quem faz o quê:** o Worker gera mapa, vegetação, grama, margem, lâmina d'água, plano da flora, pesos do relevo, copas das partículas e os campos estáticos da janela, e devolve os buffers por transferência. A cena só monta malhas.
- **Fila por chunk** ([`coordenador_fila.ts`](../../web/src/coordenador_fila.ts)): dado e chunk montado ficam guardados por chunk; mudar o alvo não os joga fora. Vai ao Worker um pedido de janela por vez, com até `LOTE_CHUNKS` chunks.
- **Alvos:** a próxima janela (W1) e a seguinte pela trajetória (W2). A ordem é por prazo: dados de W1, chunks que a troca exige, dados de W2, chunks dela, e o resto pela urgência. A troca em x e z juntos mira a janela diagonal.
- **Urgência** é o tempo até a tela: a pegada da câmera no chão (`pegadaDaCamera`), com folga, estendida para o sol pelo alcance da sombra das copas, andando com o corpo.
- **O que a troca exige:** os dados da janela e os chunks que cruzam a pegada mais `MARGEM_NECESSARIA` células. Os outros terminam depois e entram inteiros na tela.
- **Montagem:** cada chunk sobe em 9 trabalhos (`NOMES_JOBS`), dentro de `PREFETCH_ORCAMENTO_MS` por quadro. O trabalho seguinte só começa se a média dele cabe no que resta; o primeiro do quadro sempre roda. O da flora faz antes, uma por chamada, as malhas que faltam (`prepararMalha`).
- **Parado:** só depois de `QUADROS_PARADO` quadros sem passo de física; um quadro solto sem passo não muda o alvo. A janela que deixa de ser alvo ainda fica por um tempo.
- **Troca fatiada:** URL, copas das partículas e log vão nos quadros seguintes. O fogo troca junto com a água e a `Mundo`, porque o quadro lê a grade dele pelo índice local.
- **Herança** ([`sim/continuidade.ts`](../../web/src/sim/continuidade.ts); o fogo em `sim/fogo.ts`): superfície, água e fogo da área comum passam por cópia de linha; o que sai da janela se perde (decisão do operador, por enquanto). Sopro em coordenada de mundo não se rebaseia.
- **Faixa nova** não nasce seca: recebe a película de chuva e a umidade típicas da janela anterior; a cheia e o encharque valem para a janela inteira.
- **Selo novo** (cratera, aterro) depois do pedido: o chunk que ele alcança (`selosAlcancamChunk`) pede os dados de novo, e o que é da janela se refaz no quadro.
- **Memória do Worker:** `MemoriaJanela` guarda os chunks do mapa e o campo de relevo da última janela, e o Worker guarda os últimos pares de mapa e vegetação. O que sai para a thread principal é cópia.

**Quando o Worker atrasa**, nesta ordem:

1. Chunk da janela atual na pegada e não montado: na folga da pegada, com os dados passa à frente, no orçamento, e sem eles espera até `ESPERA_CHUNK_MS`. Já na tela, ou sem Worker, é montado no quadro, um por quadro (`GALAPAGO_CHUNK_SINC`): travar é melhor que um buraco no chão.
2. Troca pendente sem os dados: o Worker de **socorro** prepara só os dados da janela, em paralelo com o da fila, que é serial. Ele nasce e se aquece no boot; se a pendente muda, larga o pedido e pede a nova.
3. Na borda da `Mundo`, o corpo **espera ali** até `ESPERA_BORDA_MS`, com o preparo andando no orçamento. No **salto** (o TELEPORTE o põe fora dela), o jogo para atrás da tela de espera até a janela e os chunks da câmera ficarem prontos, por até `ESPERA_SALTO_MS`.
4. Depois disso, troca forçada, com os chunks que faltam pelo último recurso; sem os dados, ou sem Worker, o preparo síncrono, que trava o quadro.

**Conferir:** `?debug=1` e os logs `GALAPAGO_JANELA`, `GALAPAGO_TAREFA`, `GALAPAGO_SOCORRO` e `GALAPAGO_ESPERA_BORDA`. O registro traz esperas da borda e trocas síncronas.
**Corrida sem desenho:** `GALAPAGO_CORRIDA=1 tools/bench.sh bench/corrida_cpu.test.ts` anda com a cena e a fila de verdade, em Node, com um Worker de latência fixa. Dá CPU por fase e por trabalho, adiamentos e os chunks que a tela mostraria sem montar.
`GALAPAGO_OTIM_OFF=chave,…` compara com chaves de `OTIM` desligadas.

**Armadilhas:**

- O que o Worker entrega é igual ao que a thread principal calcularia: o caminho síncrono e o último recurso dependem disso. Conta nova no Worker ganha teste de paridade (`boot_worker`, `pesos_worker`, `memoria_worker`).
- Não mover a origem gráfica sem rebasear simulação, rota, traço e água.
- As bacias da hidrografia têm memória por thread: conta que as pede na thread principal paga o cálculo a frio, dezenas de ms. Mandar o resultado pronto do Worker, como os pesos do relevo; quem lê o chão em volta dela espera as bacias dele (`EsperaBacias`).
- Chunk refeito pode espelhar um cartão de grama diferente: a paridade é do índice na região do pedido. Trocar chunk à vista pede algo que cubra, como a nuvem da cratera.
- Geração e coordenada global se fazem em números JS, no mundo inteiro; a GPU só recebe coordenada local.

## Precisão longe da origem

Arquivos: `origem_render.ts`

A simulação anda em px locais da janela e o campo em float64: longe da origem, regra e altura são exatas. O problema é a GPU, que faz conta em float32: a 100 000 células a translação da câmera anda em degraus e a imagem treme.
[`origem_render.ts`](../../web/src/origem_render.ts) divide a vista a cada quadro. A translação vai já arredondada em float32 e o resto (menos de 1/256 de célula) entra na projeção: `P·V = P′·V′`, sem mexer em malha. O erro que sobra em cada vértice fica parado, e não treme.

**Conferir:** `?semente=20261130&x=0&z=100000` (a semente é obrigatória; canto múltiplo de 16) abre a janela lá, sem vida salva nessa semente; `origem_flutuante.test.ts` emula a conta em float32.

**Armadilhas:**
- Supõe que a GPU soma a translação por último em `mat4 * vec4`, a ordem do GLSL.
- Não cobre a sombra do sol, a queda das folhas nem sorteio por posição de mundo no fragmento (cor de folha e grama, grão do chão): esses perdem precisão com a distância. Efeito novo no fragmento usa coordenada local.

## Semente e abertura

Arquivos: `abertura.ts`, `sim/mapa/semente.ts`

Antes do boot, a [abertura](../../web/src/abertura.ts) decide a semente:
- **Link com semente válida** (`?semente=` ou `?seed=`) entra direto, no canto `?x=&z=` se houver (alinhado a 16). Vida salva nessa semente, com a SOBREVIVÊNCIA ligada, tem prioridade: a janela abre onde a criatura estava e o canto é ignorado.
- **Sem semente** (o PWA abre assim), a tela traz a última usada (`galapago-semente-ultima`; na primeira vez, `SEMENTE_MUNDO`) e o botão ALEATÓRIA. O canto da URL é ignorado.
- **Link com semente inválida** abre a tela com o aviso, em vez de cair calado na padrão.
Tela e URL usam a mesma regra, `normalizarSemente`: inteiro de 0 a `SEMENTE_MAX`. Depois do boot a URL recebe semente e canto, então recarregar volta ao mesmo mundo. **TROCAR SEMENTE** (⚙ › MUNDO E SAVE) grava as edições e volta à tela. Há um save por semente: trocar não apaga o de outra.

## Edições do relevo e save

Arquivos: `sim/mapa/edicao_relevo.ts`, `sim/mapa/save.ts`

A **cratera** nasce de segurar parado, com a habilidade CRATERA ligada em ⚙ › CONTROLE E CÂMERA ([habilidades](criatura.md#toque-marca-e-habilidades-e2b)). O aterro é o mesmo selo ao contrário; só o código de teste o usa.

- **O selo** (`SELO_RELEVO`) abre a `DISTANCIA_SELO` células à frente. É recusado inteiro, com aviso em ⚙, se sai da janela, se já há `MAX_EDICOES_RELEVO` ou se a soma no centro passaria de `MAX_DELTA_RELEVO`.
- **No quadro do pedido** mudam altura, colisão (a árvore do fundo já não bloqueia), fogo (terra exposta é aceiro) e água, e a fauna perto se espanta.
- **Perto de rio ou lago**, o trecho de água fixa em volta vira água de grade e enche a cratera. A cratera não traz água própria.
- **O desenho vem nos quadros seguintes** (`processarRefeitos`): os chunks alcançados se montam de novo com dados do Worker, e os do mesmo selo trocam juntos. O chão velho fica à vista até lá. Se o Worker não responde em `ESPERA_REFEITO_MS`, a thread principal monta.
- **APAGAR EDIÇÕES** (⚙ › MUNDO E SAVE) pede confirmação e recarrega.

**O save do mundo** ([`save.ts`](../../web/src/sim/mapa/save.ts)) é a lista de selos, em `localStorage`, uma por semente (`galapago-save-<semente>`). O formato ainda exige `posicao` e `edits`, que o jogo não lê. Fogo, plantas comidas e fauna não entram; a vida da criatura tem o [save dela](criatura.md#salvar-a-vida-e5c).
Sem edição, nada se grava. Falha do armazenamento só avisa no console.
**Save de versão mais nova** é recusado e fica protegido: esta versão não grava por cima. **Save de gerador antigo** perde as edições, porque o chão sob elas mudou.

**Armadilhas:**
- Montar os chunks no quadro do selo trava o jogo; o atraso é de propósito e a nuvem o cobre. Os chunks de um tiro trocam juntos; o 2º tiro num deles segura os outros (`tirarDaFila`), senão a cratera aparece cortada na divisa.
- O chunk refeito pela cratera tem a grama plantada numa região só dele (`gramaPorChunk`); no streaming, o lote é plantado junto. Misturar os dois modos espelha outros cartões.

## Nuvem da cratera

Arquivos: `sim/nuvem_cratera.ts`, `nuvem_cratera_view.ts`, `pontos_dinamicos.ts`

Cobre a espera do chão novo: poeira e torrões em terra, névoa e gotas se o centro do selo está na água. Dura enquanto algum chunk do selo monta, entre o mínimo e o máximo de `TEMPO_NUVEM`, e depois some. Se o Worker passar do máximo, o chão velho aparece sem nuvem até a troca.
[`pontos_dinamicos.ts`](../../web/src/pontos_dinamicos.ts) é a base dos `Points` que mudam a cada quadro, aqui e nos respingos da água: tamanho do ponto em metros, névoa da cena e desenho depois da lâmina.
