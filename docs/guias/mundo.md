# Mundo — geração, janela, precisão, semente e edições

O mundo inteiro sai de uma semente, sem borda e sem mar: a mesma semente dá o mesmo lugar em qualquer ordem de visita. A cena mostra uma janela dele, que anda com a criatura.

Rios e lagos estão nos [rios](rios.md), e a margem, na [beira](beira.md); árvores, plantas e grama, na [flora](flora.md).

## Medidas

- 1 célula = 1 unidade de cena = `PX` px da simulação. Chunk de `TAMANHO_CHUNK` células, janela de `CHUNKS_JANELA` × `CHUNKS_JANELA` chunks (80×80 células).
- ±`LIMITE_COORDENADA` células é só a faixa em que a conta é segura: valida URL e save, não é borda do mundo. `sim/mapa/` é puro: tudo sai de (coordenada, semente), sem estado de quem perguntou antes.
- **Conferir:** testes `mapa` (contínuo, igual em qualquer ordem) e `semente`.

## Campo, bacias e biomas

Arquivos: `sim/mapa/campo.ts`, `sim/mapa/bacia.ts`, `sim/mapa/ruido.ts`, `sim/mapa/habitat.ts`, `sim/mapa/chunk.ts`, `sim/mapa/regiao.ts`

- **Bacias** ([`bacia.ts`](../../web/src/sim/mapa/bacia.ts)): o plano se parte em regiões de cerca de `PASSO_BACIA` células, cada uma com um fundo e um divisor. O fundo guarda o lago; o divisor sobe para a serra.
- **Elevação** (0 a 1) vem da posição na bacia mais ruído, nunca abaixo de `PISO`: não existe fundo de mar. O nível de jogo vai de 1 a 8 (`nivelDeJogo`).
- **Bioma**, nesta precedência: serra pela altitude, pântano onde há banhado, margem pela distância à água, e floresta ou campo pela umidade. O banhado fica junto da água: o anel inteiro do lago nas bacias de pântano, trechos baixos da beira nos outros lagos, deltas e brejos de baixada.
- **Floresta longa** (`florestaLonga`): manchas de várias bacias com clima de mata mesmo sem água, e mata no alto do morro (`altitudeDeBorda`). Fora delas é mais seco: mata no pé do lago e nas baixadas. Metade do verde é mata; a semente pobre tem um piso (`PISO_FLORESTA`). Não entra na montanha.
- **Rótulos antigos no código:** `montanha` é a serra, `planicie` é o campo e `oceano` é a água fixa (lago e rio), não um mar.
- **`habitat.ts` é a única porta** dos pesos de bioma: flora, fauna e chão leem dali, e por isso concordam na fronteira. A exceção é a mata só pelo clima, sem a água (`mataEm`, na beira, e a escolha do início).
- [`chunk.ts`](../../web/src/sim/mapa/chunk.ts) gera um chunk; [`regiao.ts`](../../web/src/sim/mapa/regiao.ts) dá o mesmo conteúdo para qualquer retângulo.

**Armadilhas:**

- O ruído é hash inteiro (`ruido.ts`), sem `Math.sin`: seno muda entre aparelhos. Os três hashes, `hash2` (mapa), `sementeDaCelula` (grama e fogo) e o das brisas, não se trocam: muda o que cada semente mostra.
- Mudar o gerador muda o chão sob as edições guardadas: sobe `VERSAO_GERADOR` ([save](#edições-do-relevo-e-save)).

**Conferir:** testes `mapa`, `habitat_biomas`, `bacias_worker`, `floresta_longa` e `floresta_longa_matas`.

## Início da partida

Arquivos: `sim/mapa/inicio.ts`

Sem canto no link, a criatura começa na margem seca do lago da bacia da origem, do lado oposto à chegada dos rios e, entre os candidatos, onde há mais mata por perto.

- O lugar é seco num quadrado de 5×5 células, longe do leito dos rios e, se houver, em chão manso (`chaoManso`), fora de colina e barranco. Se nenhum ponto da margem serve, a busca abre em anéis em volta da origem.
- **Conferir:** `mundo_sementes.test.ts` prova, em sementes fixas e sorteadas, que o começo é seco e que há lago, rios e lagoas em volta.

## Relevo

Arquivos: `sim/mapa/relevo.ts`, `sim/mapa/relevo_chunk.ts`, `sim/mapa/altura_jogo.ts`, `sim/niveis.ts`, `terreno_relevo_view.ts`, `sim/aos_poucos.ts`, `sim/mapa/grade_memo.ts`
Dados: `relevo.json`, `terrenos.json`

- **Altura contínua:** o perfil `jogo` de [`relevo.json`](../../dados/relevo.json) leva a elevação à altura em unidades. A base já sai escavada por rios e lagos (`alturaProcedural`).
- **Malha por chunk:** 2 segmentos por célula, sem parede vertical. Os vértices de fora do chunk (halo) entram só na normal, e a emenda não aparece.
- **Material:** cada vértice mistura quatro materiais (terra, rocha, chão de mata, campo) por pesos que somam 255 fora da [montanha](#montanha). O fragmento recorta a borda com ruído; as cores vêm de [`terrenos.json`](../../dados/terrenos.json), menos a da rocha (`COR_DA_SERRA`).
- **Uma altura só:** quem precisa do chão chama [`altura_jogo.ts`](../../web/src/sim/mapa/altura_jogo.ts). A conta interpola os mesmos triângulos da malha; interpolar bilinear faria o pé flutuar ou afundar. `baseNaPegada` dá o chão mais baixo sob um objeto largo: tronco e pedra não ficam com o pé no ar na encosta.
- **Regra cara que muda devagar** se guarda por nó numa `GradeMemo`. Na margem e na grama da montanha e no capim da mata, entre os nós vale a média dos quatro; `margemPodeChegar` e `temAguaPerto` leem o mais perto. As zonas da serra só guardam o nó exato; fora dele, fazem a conta.
- **Conferir:** testes `relevo_campo`, `terreno_relevo`, `grade_memo` e `grades_da_geracao`.

## Relevo novo

Arquivos: `sim/mapa/relevo_formas.ts`, `sim/mapa/relevo_opcao.ts`, `sim/mapa/raizes_barranco.ts`, `sim/mapa/lugares_relevo.ts`

- Colinas, barrancos, ravinas e desníveis fora da montanha, em todo mundo. **O chão ao lado** da água sobe acima do nível dela; a planície seca conta como água, menos na coroa da montanha, onde o rio desce depressa (`AguaPerto.lamina`).
- **Depois da água** (`chaoComFormas`): rios e lagos ficam onde estão e o chão ao lado sobe, então o rio corre no fundo do vale. Só a ravina corta, e nada muda rente à lâmina. O TELEPORTE de ⚙ leva a uma colina e a uma ravina (`lugarDoRelevo`).
- **Formas:** colina de 3 a 8 u (`colinaDaCelula`), às vezes com um lado cortado em barranco; barranco na beira do rio; ravina de 2 a 4 u que desce até a água (`ravinaDaCelula`); ondas de até ~2 u em toda parte; degraus na serra baixa. Perto do início tudo é mais suave.
- **Passagem:** sempre há caminho a pé e nada prende (`relevo_novo_passagem.test.ts`). A parede é de terra em faixas (na serra, de rocha), com raízes na quina da de terra e sem planta de chão nem moita (`encostaSemPlanta`); a grama só falta na parede.
- **Conferir:** ⚙ › TELEPORTE › LUGARES › **COLINAS** e **RAVINAS**; testes `relevo_novo`, `relevo_novo_lugares` e `relevo_novo_passagem`.

## Serra

Arquivos: `sim/mapa/serra.ts`, `sim/mapa/zonas_serra.ts`, `sim/zimbro.ts`

**Um jardim baixo penteado pelo vento, entre degraus de rocha**, de vista aberta. Uma planta cede a outra, nunca à terra nua. TELEPORTE › SERRA leva a ela.
- **Zonas** (`zonasDaSerra`): a rocha aflora em degraus atravessados ao vento, a cada `ENTRE_FIADAS`.
  De um ao outro: o abrigo ao pé da face, onde ela dá para o lado sem vento (zimbro, giesta, framboesa, mirtilo), o urzal e o capim dourado, em mantos que o ruído parte, e a relva curta antes do degrau seguinte.
- **Degraus** (`bancadasNaArea`): blocos rachados que se sobem andando e entram na relva de um lado; às vezes um pinheiro só na ponta. Seguem raros pelo pé da montanha, até `PE_ATE`. No topo, a coroa ([arte](arte.md#pedras-da-serra)).
- **Lugar** (`expostoEm`, `umidoEm`): o alto e a encosta de frente para o vento são secos; na dobra úmida a urze cede ao capim verde e ao bosquete. A **ilha pequena** (`LARGA`) segue o vizinho. Bichos do campo, urze que queima mais, poça na laje.
- **Conferir:** testes `serra` e `serra_mundo`.

## Montanha

Arquivos: `sim/mapa/montanha.ts`, `sim/mapa/blocos_pedra.ts`, `sim/mapa/blocos_queda.ts`, `sim/mapa/cobertura_montanha.ts`, `sim/mapa/paredoes.ts`, `sim/mapa/pedras_montanha.ts`, `sim/mapa/formacoes_montanha.ts`, `sim/mapa/lugares_montanha.ts`, `sim/mapa/trilhas_montanha.ts`
Arquivos: `sim/mapa/rochas_montanha.ts`, `sim/mapa/mato_da_pedra.ts`, `sim/mapa/cachoeiras.ts`, `sim/pedra_malha.ts`, `sim/rocha_gasta.ts`, `rocha_montanha_view.ts`, `planos_montanha.ts`

Uma montanha de ~120 u a cada ~1500 u, no mundo todo (um quarto dele). O plano do bioma inteiro está no [conceito](../conceito/montanha.md).
- **Lugar:** a primeira (`primeiraMontanha`) fica no encontro de três divisores mais perto da origem cujo disco de `RAIO_MACICO` não toca as 3×3 bacias do início. As outras (`montanhaDoNo`) saem de uma malha de `LADO_DA_MALHA` presa a ela e girada, com o começo no meio de quatro; o miolo é igual, o sopé, mais curto (`RAIO_DAS_OUTRAS`). Os rios nascem nela e descem aos lagos do pé. Cada ponto é de uma ou de nenhuma (`montanhaEm`, `montanhasNaArea`), e entre dois discos cabe uma janela.
- **Maciço liso** (`comMontanha`): sopé largo, um cume principal e dois ou três menores, com sulcos e cristas. Entra em `baseJogo`, antes da hidrografia: os rios são traçados sobre ele.
- **Blocos** (`montanha_pedra`, `blocos_pedra`): pedras convexas enterradas umas nas outras: as grandes tomam o paredão, as menores fazem o contorno. Debaixo há um miolo (`chaoDoMiolo`); o chão é o mais alto dos dois (`paredaoEm`), somado **depois** da água.
- **Trilhas** (`tracarTrilhas`): uma trama gramada liga os cumes, os lagos do alto, platôs e as saídas do pé, com ramos e cruzamentos na mesma altura. De cada saída se vai ao cume a pé, sem pular, com escolhas; pedra não as fecha, e a água se cruza a vau, longe das quedas (`DA_QUEDA`).
  - Ao cume chega uma trilha sempre, a segunda quase sempre e a terceira às vezes (`MAIS_AO_CUME`). Sem saída, no máximo uma por montanha (`SEM_SAIDA`). Cada ligação é a busca do caminho mais fácil; andar por trilha existente custa menos, e isso as junta. Testes `trilhas_trama` e `trilhas_beira`.
  - **O chão em volta** (`chaoVivo`) vai sem degrau da altura da trilha à do terreno, ou à da trilha ao lado; no desnível maior, o talude se alarga. O quanto ela ergue ou cava cresce com a distância à lâmina (`mexeAte`): a margem segue a do rio. A rocha ao lado dela também se apaga junto da água.
- **Rios na encosta** (`pesoDaMontanha`): a água só desce e corre no fundo de um vale, sem baixada cheia, garganta nem barranco; nas bacias dos rios dela, a baixada é [encaixada](rios.md#traçado-e-nível).
  - **Caminho:** andar por cima de espigão e atravessar pedra dura custa caro (`espinhaDoVale`): o rio procura a dobra da encosta e dá voltas.
  - **Nascente:** se o caminho passa por chão mais baixo que o destino ou volta a subir mais de `LOMBADA`, o rio nasce depois dali. Dois rios não correm lado a lado (`encontroDosRios`): o que encosta no principal deságua nele, e o que encosta em outro não nasce.
  - **Vale** (`medirVale`): o nível fica abaixo dos dois lados (`beiraMaisBaixa`, cavando até `CAVA_LADO`) e desce mais onde o declive paga (`cavarVale`); o corte diminui com a distância até `FIM_DO_VALE`; onde o chão ainda é baixo, a margem se ergue e desce mansa por fora.
  - **Cachoeiras** (`cachoeirasDoRio`): o rio desce em poços ligados por quedas. Por montanha, de 70 a 160 de 0,8 a 4,5 u (em geral ~120), algumas até 6, e de 1 a 7 de 6 a 13 u (`MEDIA_ALTA`); entre duas há um trecho plano. Caem [a prumo](rios.md#cachoeira-a-prumo) num poço.
  - **Rocha da queda** (`blocosDaQueda`): blocos da família da encosta fazem a soleira, as laterais e, na média, os degraus (`degrausDaQueda`), dentro da parede. A laje da soleira acaba rente à borda (`LAJE_ATE`). Em volta, laje rachada. A travessia e a pedra solta ficam longe dela.
  - **Lagos do alto** (`lagosDoAlto`): onde o rio é manso, na parte alta, ele alarga num lago plano de 4 a 9,5 u de raio e 1 a 2 u de fundo, de 3 a 12 por montanha. A água para nele e sai pela outra ponta.
- **Pedras** (`pedrasDaMontanha`, em `pedras_montanha.ts`), por zona, só no chão entre os blocos: pé, borda, patamar e sopé, nunca sobre um tronco; na parede, cascalho. As soltas têm [forma única](arte.md#pedras-soltas), e a partir de `GRANDE` só com apoio. As da água têm [desenho próprio](beira.md#margem-na-montanha).
- **Volta:** de todo lugar a que se chega se sai a pé, pulando ou caindo; o que fecharia um canto, o pulo recusa. Teste `apoio/volta_montanha.ts`: nada prende, cume a pé, todas as trilhas livres de ponta a ponta e 98% do chão andável ao alcance.
- **Plano** (`planoDaMontanha`, segundos): `planos_montanha.ts` o pede a `ALCANCE` u do disco, a mais perto primeiro, a um Worker só para isso, guarda no aparelho e manda às outras threads (`receberFormas`); depois, as travessias. Quem chega antes dele (TELEPORTE) espera na borda ou atrás da tela: a janela que o lê não se pede nem se faz no quadro (`DepsFila.falta`). Traz os caminhos e os rumos dos dois ou três **gigantes**, que só escolhem a divisa das rochas e as paradas do TELEPORTE.
- **Duas rochas** (`granitoDoRelevo`): uma linha que ondula entre os gigantes separa o granito (fendas a prumo, placas claras) da rocha em camadas (estratos deitados). Pináculo, arco, pedra solta e cor da parede leem a mesma conta; a forma do bloco, não.
- **Formações** (`formacoesDaMontanha`): um a três pináculos de 5 a 10 u por cume, fincados entre os blocos, e um ou dois arcos, portões da trilha. São uma lista só; a laje rente sai por célula. No pé delas (`FOLGA_NO_PE`) não nasce planta de chão nem moita, só a urze; teste `flora_cova_pe`.
- **O que barra:** a pedra solta, o pináculo e os dois pés do arco; cascalho e laje, não. O bloco da montanha é chão: barra pela inclinação.
  A pedra que barra não cai na trilha, fora a do vau, nem onde fecharia uma passagem (`fechaPassagem`) ou, longe da água, deixaria um canto de chão preso entre ela e a queda (`fechaCanto`). O pináculo se afasta da trilha, da água e da clareira, sem essas duas provas.
- **Cobertura do chão** (`coberturaDaMontanha`): cada ponto é parte grama, parte terra, parte pedra solta e parte rocha, sem fronteira, pela altura, inclinação, água perto, abrigo da dobra e ruído. Capim nas juntas da pedra: `matoDoBloco`. Bioma, cor do chão, grama e flora leem daqui.
- **Plantas:** o capim do alto é curto (`porteDaGrama`), menos no bolsão abrigado, e amarelo (`tomDoAlto`); as outras rareiam por andares ([flora](flora.md#onde-cada-planta-nasce)). Nenhuma árvore nasce acima de `LINHA_ARVORE_MONTANHA`, e nenhuma planta de chão acima de 30° (`encostaSemPlanta`).
- **Rocha da parede** (`rochaDaMontanha`, em `rocha_montanha_view.ts`), a mesma no chão e na rocha grande, sem costura: projetada de lado, em estratos ou, no granito, em placas claras. Com a altura, clareiam e esfriam. A soma dos pesos do vértice diz quanto é montanha (`SOMA_NA_MONTANHA`).
- A pedra solta por cima do chão é o [chão de pedras](render.md#chão-de-pedras). **TELEPORTE › MONTANHA** alterna as `PARTES_DA_MONTANHA`: pé, encosta, trilha e cume ([teleporte](medicao.md#teleporte)).

**Armadilhas:**
- A caixa em volta de uma montanha alcança, nos cantos, rios e quedas da vizinha: filtrar pelo disco (`riosDaMontanha`). Memória por semente usa `chaveDoMundo` e, por montanha, `chaveDaMontanha`, não a semente: os testes desligam a montanha, o relevo ou as margens (`relevo_opcao.ts`) para comparar, e com a mesma chave os dois mundos se misturam.
- O nível de jogo não conhece a montanha, e `baseJogo` não tem os paredões: quem precisa da altura lê `altura_jogo.ts`.
- A `borda` de `aguaComBordaEm` acaba na caixa do rio, em linha reta: para sumir perto da água, `distanciaDaAguaEm` ou `foraDaAguaEm`. A primeira erra uns 4 u e salta até 8: quem ergue ou cava o chão confere com `daLamina`, contada nó a nó.

**Conferir:** testes `montanha_forma`, `montanha_rios`, `montanha_pedra`, `montanha_cobertura`, `formacoes`, `montanha_volta`, `montanhas_varias` e `planos_montanha`; e2e `montanha`.

## Andar no relevo

Arquivos: `sim/mundo.ts`

A regra está em `regra`, dentro de [`relevo.json`](../../dados/relevo.json); [`mundo.ts`](../../web/src/sim/mundo.ts) a aplica.

- **Encosta:** até `lento_de_graus` a marcha é cheia; daí a `andar_max_graus`, quase a pique, ela sobe e desce, e a velocidade ao longo do chão cai aos poucos até `fator_lento` (`fatorInclinacao`).
- **Falésia** (acima de `andar_max_graus`): não se entra nela andando, nem subindo nem descendo: a regra é da inclinação do chão. Quem já está nela (pouso, empurrão) só sai descendo ou de lado.
- **Pulo na MONTANHA:** `desceDemais` recusa a descida maior que `puloDesce` que não se faça a pé, salvo em água funda (`aguaAmpara`), como o poço da [cachoeira](rios.md#cachoeira-a-prumo), e a que acaba num chão de menos de `recanto` u² cercado de falésia ou apertado (`folga`): o salto para na borda (`alvoDoBote`).
- **Pulo:** pousa até `pulo_sobe` acima do ponto de saída, ou aonde a reta se suba a pé (`sobeDemais`), e desce qualquer altura; nunca pousa na falésia.
- **Água** é andável, com vau e nado, e a funda sustenta: ali o leito não barra ([água](rios.md#água-simulada)). Fora da janela não se anda.
- **Conferir:** testes `relevo_regra`, `pulo_falesia`, `bote_no_paredao` e `cachoeira_mergulho`.

## Streaming dos chunks

Arquivos: `mundo_chunks.ts`, `montagem_chunk.ts`, `cache_chunks.ts`, `chunks_refeitos.ts`, `passo_chunks.ts`, `fila_descarte.ts`, `sim/mapa/dados_chunk.ts`
Arquivos: `coordenador_fila.ts`, `streaming_comum.ts`, `prefetch_worker.ts`, `subida_adiantada.ts`, `sim/continuidade.ts`, `sim/mapa/gerenciador.ts`, `sim/mapa/janela.ts`, `sim/mapa/preparo.ts`, `sim/mapa/margem_chunk.ts`, `sim/mapa/estatico_janela.ts`, `sim/espera_bacias.ts`

A janela de 5×5 chunks anda quando o corpo chega perto da borda (`margemDaVista`: `MARGEM_PROXIMA` células no Natural, `MARGEM_JANELA` no Artístico e mais na [tela larga](camera.md#câmera)). 
A janela seguinte já vem pronta do Worker: a troca só muda ponteiros e rebaseia posições, uma vez. O salto de uma janela ou mais cai com ela no meio.

- **Quem faz o quê:** o Worker gera mapa, vegetação, grama, água, flora, pesos do relevo, copas, os campos estáticos e as pedras da montanha (`pedrasNaArea`). A cena só monta malhas: a janela em `mundo_chunks`, cada chunk em `montagem_chunk` (jobs e descarte); quem guarda e troca é o `cache_chunks`.
- **Fila por chunk** ([`coordenador_fila.ts`](../../web/src/coordenador_fila.ts)): dado e chunk montado ficam guardados por chunk; mudar o alvo não os joga fora. Vai ao Worker um pedido de janela por vez, com até `LOTE_CHUNKS` chunks.
- **Alvos:** a próxima janela (W1) e a seguinte pela trajetória (W2). A ordem é por prazo: dados de W1, chunks que a troca exige, dados de W2, chunks dela, e o resto.
  Andando em x e z juntos, W1 é a do eixo que chega primeiro, e W2 soma o outro. Parado é `QUADROS_PARADO` quadros sem passo; a janela que deixa de ser alvo fica por um tempo.
- **Urgência** é o tempo até a tela: a pegada da câmera no chão (`pegada`, da [câmera](../../web/src/sistemas/camera.ts)), com folga, estendida para o sol pelo alcance da sombra das copas, andando com o corpo.
- **O que a troca exige:** os dados da janela e os chunks que cruzam a pegada mais `MARGEM_NECESSARIA` células. Os outros terminam depois e entram inteiros na tela.
- **Montagem:** cada chunk sobe pelos trabalhos de `NOMES_JOBS`, dentro de `PREFETCH_ORCAMENTO_MS` por quadro: o seguinte só começa se a média dele cabe no que resta; o primeiro roda sempre, se nada mais foi preparado no quadro.
  O da flora e o da [sombra](sombra.md) vão malha a malha; o terreno, o plantio e a grama, em pedaços de `PASSO_MALHAS_MS`.
- **Antes de entrar na cena** (os dois últimos trabalhos): esferas, listas e caixa dos cortes, e os buffers na GPU, até `SUBIDA_POR_QUADRO_BYTES` por quadro. Sem isso, tudo pesa no primeiro desenho, e na troca vários chunks caem juntos na vista.
- **Quadro da troca:** sem preparo (salvo urgente, no salto ou o plantio que a tela alcança logo), leitura do entorno dos bichos nem descarte. Eles relêem só o que ela (`leituraContinua`) e as lajes que entraram ou saíram (`lajesMudadas`) alcançam.
- **Troca fatiada:** URL, copas das partículas e log vão nos quadros seguintes, e a outra troca espera `QUADROS_ENTRE_TROCAS` se a tela cabe na janela. O fogo troca junto com a água e a `Mundo`, porque o quadro lê a grade dele pelo índice local.
- **Herança** ([`sim/continuidade.ts`](../../web/src/sim/continuidade.ts); o fogo em `sim/fogo.ts`): superfície, água e fogo da área comum passam por cópia de linha; o que sai da janela se perde (decisão do operador, por enquanto). Sopro em coordenada de mundo não se rebaseia.
- **Faixa nova** não nasce seca: recebe a película de chuva e a umidade típicas da janela anterior, e a neve perene, feita no preparo (`adiantarNeve`) e refeita se a linha dela andou; a cheia e o encharque valem para a janela inteira.
- **Selo novo** (cratera, aterro) depois do pedido: `selosAlcancamChunk` diz se os dados do Worker valem (`dados_chunk` na cena, `coordenador_fila` nos guardados); o alcançado pede de novo, e o da janela se refaz no quadro. O já montado se refaz escondido, e os do mesmo tiro trocam juntos.
- **Memória do Worker:** `MemoriaJanela` guarda os chunks do mapa e o campo de relevo da última janela, e o Worker guarda os últimos pares de mapa e vegetação. O que sai para a thread principal é cópia.

**Quando o Worker atrasa**, nesta ordem:
1. Chunk da pegada não montado passa à frente. Sem os dados, a página planta a grama dele em pedaços (`plantarAntes`), até `ORCAMENTO_SALTO_MS` por quadro; o que o Worker mandar no meio ainda vale. O refeito de uma cratera espera até `ESPERA_CHUNK_MS`.
   - Atrasado (`WORKER_ATRASADO_MS`), ausente ou com troca pendente, a sobra do quadro já planta a `MARGEM_PLANTIO` da pegada (`plantarCedo`). Fora da tela, o que lê a obra do Worker da montanha espera por ela (`plantioEspera`).
   - Já na tela, o que falta se termina no quadro, um chunk por quadro (`GALAPAGO_CHUNK_SINC`): travar é melhor que um buraco no chão.
2. Troca pendente sem os dados: o Worker de **socorro** prepara só os dados da janela, em paralelo com o da fila, que é serial. Ele nasce e se aquece no boot; se a pendente muda, larga o pedido e pede a nova.
3. Na borda da `Mundo`, o corpo **espera ali** até `ESPERA_BORDA_MS`, com o preparo andando em `ORCAMENTO_SALTO_MS`. No **salto** (o TELEPORTE o põe fora dela), o jogo para atrás da tela de espera até a janela e os chunks da câmera ficarem prontos, por até `ESPERA_SALTO_MS`.
4. Depois disso, troca forçada, com os chunks que faltam pelo último recurso; sem os dados, ou sem Worker, o preparo síncrono, que trava o quadro.

**Conferir:** `__GALAPAGO__.streaming()` e os logs `GALAPAGO_JANELA`, `GALAPAGO_TAREFA`, `GALAPAGO_SOCORRO` e `GALAPAGO_ESPERA_BORDA`. O registro traz esperas da borda e trocas síncronas. No jogo inteiro, em `web/`, após o build: `node bench/troca_janela.mjs 35 leste42`.
**Corrida sem desenho:** `GALAPAGO_CORRIDA=1 tools/bench.sh bench/corrida_cpu.test.ts` anda com a cena e a fila de verdade, em Node, com Worker de latência fixa (nos `B115`, preso): CPU por fase, adiamentos e chunks sem montar na tela. `GALAPAGO_OTIM_OFF=chave,…` desliga chaves de `OTIM`.

**Armadilhas:**
- O que o Worker entrega é igual ao que a thread principal calcularia: o caminho síncrono e o último recurso dependem disso. Conta nova no Worker ganha teste de paridade. Testes `boot_worker`, `pesos_worker` e `memoria_worker`.
- Bacias, ravinas, pedras da serra (dezenas de ms a frio) e caminhos da montanha (segundos) têm memória por thread. O Worker as manda com folga (`MARGEM_PEDRAS`); as travessias, inteiras, à parte. Em volta, esperar por elas (`EsperaBacias`); além, não ler: o caminho usa a altura da beira.
- Chunk refeito pode espelhar um cartão de grama diferente: a paridade é do índice na região do pedido. Trocar chunk à vista pede algo que cubra, como a nuvem da cratera.
- Geração e coordenada global se fazem em números JS, no mundo inteiro; a GPU só recebe coordenada local. Não mover a origem gráfica sem rebasear simulação, rota, traço e água.

## Precisão longe da origem

Arquivos: `origem_render.ts`

A simulação anda em px locais da janela e o campo em float64: longe da origem, regra e altura são exatas. O problema é a GPU, que faz conta em float32: a 100 000 células a translação da câmera anda em degraus e a imagem treme.
[`origem_render.ts`](../../web/src/origem_render.ts) divide a vista a cada quadro. A translação vai já arredondada em float32 e o resto (menos de 1/256 de célula) entra na projeção: `P·V = P′·V′`, sem mexer em malha. O erro que sobra em cada vértice fica parado, e não treme.

**Conferir:** `?semente=20261130&x=0&z=100000` (a semente é obrigatória; canto múltiplo de 16) abre a janela lá; `origem_flutuante.test.ts` emula a conta em float32.

**Armadilhas:**
- Supõe que a GPU soma a translação por último em `mat4 * vec4`, a ordem do GLSL.
- Não cobre a sombra do sol, a queda das folhas nem sorteio por posição de mundo no fragmento (cor de folha e grama, grão do chão): esses perdem precisão com a distância. Efeito novo no fragmento usa coordenada local.

## Semente e abertura

Arquivos: `abertura.ts`, `menu.ts`, `sim/lugar_de_dormir.ts`, `sim/mapa/semente.ts`

Antes do boot, a [abertura](../../web/src/abertura.ts) decide a semente:
- **Link com semente válida** (`?semente=` ou `?seed=`) entra direto, sem menu, no canto `?x=&z=` se houver (alinhado a 16).
- **Sem semente** (o PWA abre assim), o jogo abre num mundo sorteado, com o [menu](#menu-inicial) por cima. `?menu=<semente>` abre o menu naquele mundo. O canto da URL é ignorado.
- **Link com semente inválida** abre o menu com o aviso.
Caixa e URL usam a mesma regra, `normalizarSemente`: inteiro de 0 a `SEMENTE_MAX`. Jogando, a URL recebe semente e canto, então recarregar volta ao mesmo mundo; no menu ela fica sem eles.

**VOLTAR AO MENU** (⚙) grava as edições e abre o menu neste mundo; **TROCAR SEMENTE** (⚙ › MUNDO E SAVE), num sorteado. Há um save por semente: trocar não apaga o de outra.

### Menu inicial
- **O fundo é o jogo** já carregado, com o animal no centro ([a câmera](camera.md#câmera)): vento, água e luz seguem, e o animal dorme. A camada do menu pega os toques: arrastar só gira a vista. O teclado do jogo não ouve (`noMenu`).
- **Onde ele dorme** (`lugarDeDormir`): a até 20 u do meio da janela, chão quase plano e longe da água, sem nada sólido nem moita em volta nem por baixo do corpo deitado (`caudaLivre`), e a vista livre de morro e copa baixa até a câmera.
  - Entre os que servem (`PESA`), pesa mais a cara à vista (o tufo ralo da terra nua não a tapa); depois, a janela que não troca (`SEM_TROCA`), o corpo da cobra livre, água e mata ao fundo, sol e vista aberta. Ele olha de três quartos para a câmera, do lado mais limpo. Sem lugar, dorme onde nasceu.
- **Animal:** os que se jogam, na ordem de `corpos.json` (`ANIMAIS`); o escolhido aparece na hora, dormindo. O menu abre sempre no primeiro, o Anuaf, sem lembrar a última escolha (operador). Jogando, a URL leva `animal=`, e recarregar não o troca; link sem ele entra com o lobo.
- **JOGAR** acorda o animal ali mesmo e abre a vista, sem recarregar. Com outra semente na caixa, carrega aquele mundo e começa nele.

**Conferir:** testes `semente`, `lugar_de_dormir` e `sistema_criatura`; e2e `abertura`.

## Edições do relevo e save

Arquivos: `sim/mapa/edicao_relevo.ts`, `sim/mapa/save.ts`

A **cratera** nasce do segundo toque, onde o [tiro](criatura.md#toque-tiro-e-bote) está ou caiu. O aterro é o mesmo selo ao contrário; só o código de teste o usa.

- **O selo** (`SELO_RELEVO`) abre a `DISTANCIA_SELO` células à frente. É recusado inteiro, com aviso em ⚙, se sai da janela, se já há `MAX_EDICOES_RELEVO` ou se a soma no centro passaria de `MAX_DELTA_RELEVO`.
- **No quadro do pedido** mudam altura, colisão (a árvore do fundo já não bloqueia), fogo (terra exposta é aceiro) e água, e a fauna perto se espanta.
- **Perto de rio ou lago**, o trecho de água fixa em volta vira água de grade e enche a cratera. A cratera não traz água própria.
- **O desenho vem nos quadros seguintes** (`processarRefeitos`): os chunks alcançados se montam de novo com dados do Worker, e os do mesmo selo trocam juntos. O chão velho fica à vista até lá. Se o Worker não responde em `ESPERA_REFEITO_MS`, a thread principal monta.
- **APAGAR EDIÇÕES** (⚙ › MUNDO E SAVE) pede confirmação e recarrega.

**O save do mundo** ([`save.ts`](../../web/src/sim/mapa/save.ts)) é a lista de selos, a [queimada](clima.md#fogo) e o que foi [cortado](arvores.md#corte-e-queda), em `localStorage`, uma por semente (`galapago-save-<semente>`).
O formato ainda exige `posicao` e `edits`, que o jogo não lê. Fauna, hora e o lugar dela não entram: cada visita abre no início ou no canto do link, na hora do [jogo novo](clima.md#relógio-e-calendário).
Grava-se a cada selo e quando a aba sai da frente; sem nada disso, não se grava. A queimada tem teto (`longe`, em `fogo.json`), e a mais antiga sai primeiro. Falha do armazenamento só avisa no console.
**Save de versão mais nova** é recusado e fica protegido: esta versão não grava por cima. **Save de gerador antigo** perde as edições, porque o chão sob elas mudou.

**Armadilhas:**
- Montar os chunks no quadro do selo trava o jogo; o atraso é de propósito e a nuvem o cobre. Os chunks de um tiro trocam juntos; o 2º tiro num deles segura os outros (`tirarDaFila`), senão a cratera aparece cortada na divisa.
- O chunk refeito pela cratera tem a grama plantada numa região só dele (`gramaPorChunk`); no streaming, o lote é plantado junto. Misturar os dois modos espelha outros cartões.

**Conferir:** testes `edicao_relevo`, `relevo_editado`, `cratera_atraso`, `cratera_worker` e `save`.

## Nuvem da cratera

Arquivos: `sim/nuvem_cratera.ts`, `nuvem_cratera_view.ts`, `pontos_dinamicos.ts`

Cobre a espera do chão novo: poeira e torrões em terra, névoa e gotas se o centro do selo está na água. Dura enquanto algum chunk do selo monta, entre o mínimo e o máximo de `TEMPO_NUVEM`, e depois some. Se o Worker passar do máximo, o chão velho aparece sem nuvem até a troca.
[`pontos_dinamicos.ts`](../../web/src/pontos_dinamicos.ts) é a base dos `Points` que mudam a cada quadro, aqui e nos respingos da água: tamanho do ponto em metros, névoa da cena e desenho depois da lâmina.

**Conferir:** teste `cratera_atraso`.
