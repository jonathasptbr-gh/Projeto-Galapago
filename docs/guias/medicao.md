# Medição — medir e comparar dentro do jogo

Tudo fica em ⚙ › **MEDIÇÃO E TESTES** e ⚙ › **TELEPORTE**. O que o quadro faz está em [render](render.md); tempo de simulação em Node, no [bench](web.md#tempo-é-no-bench).

**Regra do operador:** o que ele precisa testar ganha um botão no mesmo commit, nunca só um parâmetro na URL. Lugar ou momento vai no TELEPORTE. A mudança entra fixa, sem liga/desliga para comparar; o que ele não gostar se reverte.

## Painel de debug
Arquivos: `medidor_trabalho.ts`, `metrica_quadros.ts`, `metrica_streaming.ts`, `medidor_perf.ts`, `cronometro_gpu.ts`

- **PAINEL DEBUG** (ou `?debug=1`) mostra FPS, tempos de quadro, chamadas, triângulos, streaming, sombra e as fases mais caras. A métrica usa o intervalo real entre quadros, não o `dt` limitado da simulação.
- **Potencial:** o navegador entrega um quadro por atualização da tela. Isso limita o que se mostra, não quanto se trabalha: a vazão se mede no [FPS real](#fps-real-sem-limite). O `potencial N fps`, também na HUD, é quantos quadros caberiam sem esse teto, pelo tempo que o quadro trabalha.
- **ESPERAR GPU** (`?debug=1&gpu=1`) lê 1 pixel por quadro para esperar a GPU: o número passa a incluir o desenho. A espera custa; só age com o painel aberto e serve para comparar versões.
- **`?perf=1`** abre um medidor à parte (fica guardado; `?perf=0` desliga): FPS médio e 1 % pior, p95 e p99, resolução, e botões que tiram um sistema por vez (sombra, copa, flora, grama, água, pós, DPR 1).
  - **MEDIR** roda a sequência sozinho e COPIAR leva a tabela. Mostra o tempo de GPU por passe onde existe `EXT_disjoint_timer_query_webgl2`, que no Chrome do Android costuma faltar.
- `metrica_streaming.ts` prende a cada troca de janela os quadros do preparo e os `QUADROS_POS_TROCA` seguintes, com quantos se perderam (`perdidoMs` do ritmo).

## Registro detalhado
Arquivos: `registro_desempenho.ts`, `contador_gl.ts`

Sempre ligado, em memória reservada de antemão: não aloca por quadro. **GRAVAR DADOS** baixa o JSON e **COPIAR REGISTRO** o põe na área de transferência.

- **Fases e etapas:** o laço é medido em `FASES`, que somam o trabalho do quadro; `ETAPAS` são partes delas (troca, preparo, água, vida) e não entram na soma. Fase nova se declara ali.
- **Quadros lentos** (acima de `lentoMs` do ritmo) guardam as fases do quadro **anterior**, que é o trabalho que precede o intervalo longo, e `fora_ms`, o que passou fora do laço (GPU, compositor, coleta).
- **Piores da sessão** por intervalo, trabalho e preparo, com o job de montagem que mais pesou (`pico_job`; nomes em `NOMES_JOBS`), e os piores long animation frames. **`abertura`** são os quadros atrás da tela de carregamento: ficam fora do histograma, dos lentos e dos máximos.
- **Envios à GPU:** o contador embrulha as funções do contexto e soma chamadas, bytes, buffers, texturas e programas ligados. A **série** tem uma linha a cada 10 s: lugar (`x`, `z` e o índice em `lugares`), zoom, e as médias de `cpu_ms`, `render_ms`, `fora_ms` e dos potenciais.
- **GPU na série:** só com o PAINEL DEBUG aberto, 1 quadro a cada 5 s, porque esperar por ela custa um tranco; sem amostra, `gpu_ms` e `potencial_fps` são -1 e fica só o `potencial_cpu_fps`.
- Também traz as opções de TESTES DA VERSÃO em uso (`configuracao`), histograma, trocas de janela, estado da sombra, `capacidades` do aparelho (nada pede permissão), a versão e os últimos `teste_gpu` e `mapa_testes`.

### Armadilhas do registro
- **O heap não mostra coleta no celular:** sem isolamento cross-origin, que o GitHub Pages não dá, o Chrome devolve faixas em cache por minutos. Quando `dispositivo.heap` diz `quantizado`, o número da série é só ordem de grandeza.
- **A coleta grande** vem de `gc_grande`, contada pelos canários (`ligarCanario`); o aviso chega um quadro depois. Ler o heap cria um objeto: por isso só se lê de tempos em tempos e no quadro lento.

## Teste de GPU
Arquivos: `teste_gpu.ts`, `teste_gpu_jogo.ts`, `agua_enxuta.ts`, `etapas_teste_agua.ts`, `flora_sombra_medicao.ts`

Mede quanto cada etapa do desenho custa no aparelho, que não tem cronômetro de GPU. `zoom-perto` e `camera-proxima` só comparam a vista. A lista é `etapasDoJogo`; só entram as etapas que o perfil e a cena usam (as das poças, só com poças na tela).

- **Jogo parado:** espera não haver preparo de janela nem rota do lobo (com teto; `estavel` diz como começou). Dali em diante o quadro é do teste: sem corpo, streaming, relógio, clima nem câmera.
- **Medida:** do início do `pipeline.render` até a leitura de 1 pixel voltar, com a GPU vazia antes, por desenho (`RAJADA_PADRAO` seguidos). Vale a diferença: o absoluto traz a espera fixa. Sombra e espelho de plantas se refazem a cada desenho: a parte deles é de um redesenho.
- **Blocos ABBA** (`INTERCALADO_PADRAO`): referência, etapa, etapa, referência… A etapa só se compara com as referências vizinhas, então a deriva do clock e o aquecimento caem igual dos dois lados.
- **Programas e blocos prontos:** os blocos de sombra que a etapa tira da vista ficam guardados até o fim (`GUARDAR_BLOCOS`), e quadro só conta com todo programa da cena compilado (`programasProntos`); o que não fica pronto em `prontoMaxMs` é medido com aviso em `erros`.
- **Restauração:** cada etapa devolve o seu desfazer e a base é conferida no fim. Fim, cancelar, fechar o painel, tocar outra opção, girar a tela, app no fundo, contexto perdido e erro passam pelo mesmo caminho.
- **Ler o resultado:** a **faixa** dá as diferenças bloco a bloco, sem as piores de cada ponta (`aparaDaFaixa`: mais blocos, mais saem); cruzando o zero é **não conclusivo**, como diferença de até 0,05 ms. Etapa que desliga uma otimização e deixa o quadro mais lento diz quanto ela poupa.
- **Sinal:** no registro, `dif_ms` é referência − etapa: positivo é o custo do que a etapa tira, negativo é o que a otimização desligada poupa. A tabela do painel mostra a diferença e a faixa com o sinal trocado (quanto o quadro muda).
- **Etapa nova:** `id`, rótulo e `aplicar`, que devolve o desfazer de tudo o que mexeu. Chave que ela troca entra em `CHAVES_OTIM`; categoria inteira se esconde por `categoriaDe`.
- `quadro-vazio` tira a cena e a sombra: o `ms` dela é a espera da medida mais os passes de tela inteira. A `dif_ms` menos a soma das partes, com as de rodadas anteriores, é mais ou menos o que está sem dono. `sombra` menos `sombra-objetos` é o custo fixo do mapa: limpar, gravar e receber o lobo.
- Etapa que esconde flora ou a tira da sombra vai dentro de `semBlocos`: os blocos de sombra continuariam a projetá-la. Exceção: `sombra-copas`, que os deixa para o resto da flora seguir junto. O contraste da criatura é cor pintada no material dela: a etapa `lobo` o mede junto.
- **Outro programa** (`comOutroPrograma`): a chave de cache leva a etapa e o que muda com o lugar; o que o aparelho recusa sai em `etapas_quebradas`. `agua-enxuta` e `agua-lastro` pintam o mesmo que `agua-contato`: `node bench/agua_enxuta.mjs`, em `web/`, tem de dar 0 pixel.
- As `chao-sem-*` cortam o texto do shader pronto (`PARTES_DO_CHAO`; `ds17_etapas.test.ts` reprova o corte que sumiu dele). O programa que a etapa muda compila no aquecimento. O e2e lê a lista do jogo. Fora: a copa T3 contra a do estilo (troca de material) e a sombra de cada objeto.

## Mapa de testes
Arquivos: `mapa_testes_view.ts`, `resultado_mapa_testes.ts`, `leitura_teste_agua.ts`, `carga_gpu.ts`, `medida_cpu.ts`, `gl_medido.ts`, `sim/mapa_testes.ts`, `sim/potencial.ts`, `sim/estresse.ts`
Dados: `mapa_testes.json`

**MAPA DE TESTES (~10 min)** mede o jogo sempre nos piores lugares do mundo e diz onde ele pesa e por quê. O **RÁPIDO (~2,5 min)** vai só aos 3 piores. O TESTE DE GPU sozinho depende de onde o animal está.

- **Mundo de ensaio** (vida protegida, relógio a 1×, câmera automática desligada): o botão grava o save, guarda na aba o endereço de volta e recarrega com `?ensaio=1`: semente do JSON, sem tela de abertura, sem ler vida nem edições, e o [armazenamento](web.md#preferências-e-save) não grava nada.
- **Configuração fixa:** o SUB-BOSQUE e as `opcoes` do JSON (as que estão para virar padrão); o resto fica no padrão do código, e escolha visual do jogador não entra. A qualidade é a do jogador. Tudo vai em `configuracao`.
- **TESTE DA ÁGUA, DO CHÃO E DAS COPAS (~5 min), temporário:** responde ao [estudo](../estudos/s20fe-30/README.md#4-o-teste-no-aparelho-a-receita), só com o TESTE DE GPU e sem o LIMITE DE QUADROS, e compara a água cheia com 1/3 e 1/4. Com a resposta dos dois aparelhos sai inteiro, com seus testes: botão, roteiro `agua`, `*_teste_agua*`, `agua_enxuta*`.
- **Estação** é um lugar com um momento: clima, mês, hora, zoom, cheia, poça, fogo ou vagalumes. Uma é leve de propósito, a referência. As de `estresse` no JSON são outro momento, o pior, num lugar que já é estação (`todasAsEstacoes`).
- **Cena conferida:** a medida espera a janela em volta dela e os programas (com teto). O resultado avisa `cena errada` quando ela não está no ponto, a cena não carregou, falta o que ela pede (fogo, poça, vagalumes, cheia) ou o pior quadro fica abaixo do `esperado`, em chamadas ou triângulos.
- **FPS potencial** é o número principal: 1000 / o maior entre a CPU (trabalho do quadro) e a GPU. A **folga** é o que sobra dos 16,7 ms (33,3 no limite de 30; as cores não mudam). A amostra da GPU é da câmera parada, com um quarto do espelho de plantas: o custo inteiro está na etapa `agua-espelho`.
- **GPU em rajada:** (5 desenhos seguidos − 1 desenho) / 4, metade refazendo a sombra (`redesenho_ms`). Vale a fração `sombra_refeita`, contada no jogo. Um desenho só é latência (`latencia_gpu_ms`): soma envio, sincronização e relógio baixo; é assim a `gpu_ms` do jogo comum.
- **Relógio da GPU:** o do celular varia quase 2 vezes sozinho. Junto de cada medida, e nas duas pontas de cada TESTE DE GPU do roteiro, vai a **carga fixa** (`carga_gpu.ts`): o mesmo desenho em toda versão, fora da cena. O `relogio` é a carga no pleno (das menores da rodada) sobre a do momento.
- **Relógio cheio:** segurando 60, a GPU cai a menos de metade. O jogo normal da estação roda assim; só depois a carga fixa leva a GPU ao cheio (`AquecedorGpu`, teto `aquecer_gpu_s`), e a rajada com ele baixo se refaz. No TESTE DE GPU também, antes dele. `relogio_cheio: false`: não chegou lá.
- **Quadros perdidos** (`perdidos`): os do jogo normal acima de 25 ms (45 no limite de 30; 20,8 em 60 a 120 Hz), com instante, fases e o que faltava montar. `relogio_jogo` e `carga_cpu_jogo_ms`: GPU e CPU ao chegar e depois. Os ms de CPU de duas rodadas se comparam divididos por essa carga.
- **FPS corrigido** (`corrigido`) é o potencial no relógio pleno, ao lado do cru; a cor segue o cru. A CPU não se corrige. Entre duas rodadas, compare `gpu_em_cargas`, só com `relogio_cheio` e `carga_plena_ms` parecida nas duas: relógio baixo dá menos cargas, e o cheio é o melhor da rodada.
- **Trava** (`deAcordoComATela`): o potencial nunca fica abaixo do FPS da tela nem, onde ela caiu, acima de 60. Segurou 60 com medida mais de 10% pior, ou sem GPU: MEDIDA INCERTA, em cinza. `medido_fps` guarda o cru.
- **Cores:** verde na meta do [contrato](../../AGENTS.md) (75 nos piores lugares, 90 no leve), vermelho abaixo de 66, amarelo no meio.
- **CPU do desenho** (`cpu_desenho`, só no JSON e só no mapa): `jogo` reparte a fase `render` em `ETAPAS_DO_DESENHO`, o reflexo das plantas em `espelho`. No fim o jogo para, e o mesmo quadro, com a sombra refeita, sai no ritmo da tela e sem pausa, com o GL normal e com ele vazio (a tela congela).
- **Ler `cpu_desenho`:** `relogio_js_x` alto é relógio baixo ou cache; `gl_seguidos_ms`, driver e fila (o do ritmo da tela sai menor: com o GL vazio o relógio pode baixar); `longas` em `chamadas_gl` (acima de 0,5 ms), fila cheia. `voltou_igual` compara os pixels.
- **Roteiro:** as estações, a corrida pela montanha, o TESTE DE GPU em 7 estações (etapas do JSON, até o teto; as que sobram vão em `nao_medidas`) e a primeira de novo: o que o `medido_fps` perdeu é o **calor**, salvo relógio mais baixo no começo (a tela avisa). A primeira descansa `descanso_s`.
- **Engasgo** na corrida: quadro acima de 25 ms e de 1,6 vez a mediana (45 e 1,35 no limite de 30; em tela rápida, os de `ritmo60`), somado na troca mais perto. O culpado é a parte que mais pesou, ou a GPU e o navegador, se a maior parte passou fora do laço.
- **`corrida.quadros`** traz os 60 primeiros: fases, etapas do `render` (`desenho`), envios, programas novos, coletas de memória e o GL inteiro (`VigiaGl`). **Ler um engasgo**, pela parte que cobre o excesso (o de `t_ms` 0 é o começo do teste: descartar):
  - `antes.atraso_ms`: a parada veio antes do quadro, já marcado, e o trabalho dele não a mostra. Foi o Worker (`antes.msg_worker`, ms), a coleta (abaixo), o quadro anterior longo (`trabalho_antes_ms`) ou, sem nada disso, o navegador ou o sistema.
  - `trabalho_ms`: o próprio quadro passou do prazo; as três linhas seguintes dizem onde. Se nada aparece nelas, foi depois do desenho: ver `fases`. `depois_gl_ms` traz isso somado à espera da tela.
  - `gl_ms`: o driver ou a fila cheia; `longas` diz a chamada. Trabalho alto que nem GL nem vão cobrem está espalhado: ver `desenho`.
  - `vao`: entre duas chamadas, uma parada da memória, do sistema ou de código nosso, que pode atravessar fases. Com `de: null`, soma quase tudo antes do desenho: ver `fases`.
  - `depois_gl_ms` com `trabalho_ms` e atraso baixos: fora do laço, na GPU, no navegador, no Worker, na coleta ou no sistema.
- **Coleta de memória:** uma `grandes` em `antes.coletas`, `coletas` ou `coletas_depois` é indício: o aviso atrasa, e o da parada antes do quadro costuma cair em `coletas`. Só os três zerados a afastam.
- **Erros da conta das grandes:** uma logo depois de outra pode faltar; depois de 10 s com no máximo uma coleta, uma pequena conta como grande. **Coleta pequena:** curta e frequente; só pesa se `corrida.coletas.quadros_com` for raro.
- **Resultado:** tela na volta, da menor folga à maior: quem limita, CPU, GPU, FPS na tela, as 5 etapas mais caras (no relógio pleno), as não conclusivas, o calor e os engasgos. **COPIAR** (ou **BAIXAR**, em arquivo) leva tudo; VER O ÚLTIMO RESULTADO reabre enquanto a aba viver.
- A tela fica acesa onde o navegador deixa. Nenhum diz se a economia de energia está ligada: `energia` traz o ritmo da tela (`tela_hz`). Cancelar ou o app no fundo volta ao save do jogador com o que já se mediu. Se o ensaio não abrir, a tela de erro tem VOLTAR AO SEU JOGO.

### FPS real sem limite
Arquivos: `vazao_motor.ts`, `sim/vazao.ts`, `sim/carga_cpu.ts`

**FPS REAL SEM LIMITE (~4 min)** confere o possível: o jogo inteiro, no tempo real, roda quadro atrás de quadro por `MessageChannel`, com até `NA_FILA` na GPU. Só mede: fora dele, `loop` segue no ritmo da tela.

- **Roteiro** (`real` no JSON): no outono, o possível, 60 s seguidos e o possível de novo; no alto, o possível e 60 s; no campo, o possível e 20 s. Conta só o quadro cuja `fenceSync` a GPU passou.
- **Prova:** a cada quadro a GPU soma um num contador que depende da imagem pronta; `provados` tem de dar `enviados_na_prova`, senão a tela avisa. O e2e `fps_real` olha por fora as chamadas e a imagem.
- **Trechos:** entre um e outro a fila esvazia e as cargas fixas, a da GPU e a da CPU, dizem o relógio; essa pausa não conta. Os 5% piores são o p95 do intervalo entre quadros. O primeiro trecho só acalma; o interrompido só vale se for o único.
- **Ler:** com `depois`, o começo se compara com o possível de antes, e o fim com o de depois. O navegador ainda mostra na tela o que couber, e a espera pela GPU ocupa a CPU: os dois custos estão dentro. `aparelho` traz as cargas para comparar celulares.
- **Qual número vale:** o real diz quanto o aparelho aguenta; o MAPA DE TESTES acha o que pesa. O possível é prudente no lugar pesado e fica bem abaixo do real no leve. O `relogio` dos trechos não corrige o FPS: sai baixo, e a suspeita, sem prova, é que a carga se mede com a fila já vazia.
- **MAPA DE ESTRESSE (~15 min)**, o teste de otimizar (roteiro `estresse`): 7 piores casos, medidos **com o aparelho quente** (`quente`): uma rodada fria, parada e sem limite; o aquecimento, sem limite na mata até a carga fixa da GPU parar; e 4 rodadas só sem limite (`ordemDaRodada`).
- **As 7:** sombra (outono, sol baixo), grama e copas (mata), pedra e água (alto), lago na cheia, incêndio com ventania, noite de vagalumes e tudo junto. Tempestade fica de fora: no S24 é das leves, e a chuva apaga o fogo. A hora da cena fica presa (`saiuDaHora`), e depois de fogo vem outro lugar.
- **Até firmar** (`caudaFirme`): a visita quente só acaba com os dois últimos trechos iguais no FPS e na carga fixa da GPU, ou no teto, e valem só eles. **Resultado** (`resumirEstresse`): a média das rodadas, com a faixa de 95%; a tela dá também o frio, a CPU e a espera pela GPU.

### Teto da tela
Arquivos: `teto_tela_view.ts`, `teto_tela_worker.ts`, `sim/teto_tela.ts`

**TETO DA TELA (~30 s)** conta os quadros que o navegador entrega na página e num Worker com `OffscreenCanvas`, sem tocar e com o dedo, com o jogo parado e só um quadradinho se mexendo (`FASES_DO_TETO`). Só vale o tempo com o dedo como a fase pede.
- A taxa da tela é a comum mais perto do maior ritmo visto. O navegador não diz se a economia de bateria está ligada: se nada passa de 60, o texto a dá como suspeita e pede para desligá-la. Que o quadro do Worker aparece na tela não se mede.

### Trocar uma estação
`estacoes_pesadas.test.ts` reprova a estação que deixou de ser pesada ou perdeu o motivo dela. Quem acha a substituta é [`piores_lugares.mjs`](../../web/bench/piores_lugares.mjs), em `web/`:

- `varrer` prepara as janelas em Node e soma o custo por célula; `ordenar` dá os piores pontos de cada motivo. O `peso` só ordena: não é tempo. `medir`, de onde sai o `esperado`, conta no navegador as chamadas, os triângulos e, com `--partes tela`, os fragmentos por pixel.
- `caminho` liga dois pontos sem barreira. A rota da corrida é um trecho de `caminhosDaMontanha`; se `mapa_testes.test.ts` não chega ao fim dela, escolha outro.
- `comparar` põe o lote contra o `origin/main` nas estações: chamadas, triângulos, preparo e, com `--tela`, a sobreposição. Rode antes de publicar o que muda a imagem ou o mundo.
- Etapa nova do TESTE DE GPU passa por `mapa_testes_etapas.spec.mjs`: o quadro muda com ela (ou faz menos chamadas) e volta idêntico; a que não muda a imagem entra em `MESMA_IMAGEM`. Que ela tira só o que o rótulo diz, o teste não prova. Onde o ruído ganha, `blocos` pede mais blocos.
- Preferência nova que mude o quadro precisa cair no padrão dentro do ensaio: o teste `testes_versao` acusa leitura fora da lista. Exceção: o [LIMITE DE QUADROS](web.md#limite-de-quadros) e a [ÁGUA](agua.md#em-menos-pixels) valem e vão em `configuracao`: compare só rodadas iguais nos dois.

## Testes da versão
Arquivos: `testes_versao.ts`

Os botões de **TESTES DA VERSÃO** são os de `TESTES_LIGA_DESLIGA` ([`testes_versao.ts`](../../web/src/testes_versao.ts)): cada um traz rótulo, parâmetro de URL, chave guardada e se recarrega.

- Ficam ali só as escolhas abertas e o que o operador ainda não viu; sem botão nenhum, o subgrupo não aparece. A URL vence a escolha guardada, que vence o padrão do código.
- Botão que sai entra em `CHAVES_APOSENTADAS`: a abertura apaga a escolha guardada, sem tocar no save nem na vida. Mudou o padrão de um botão: chave guardada nova, senão a escolha velha do aparelho vence.

## Teleporte
Arquivos: `procura_lugar.ts`, `sim/saida_a_pe.ts`, `sim/mapa/lugares_bioma.ts`

Seção própria do ⚙, que não guarda nada. Os botões são os de `lugaresBox` e `momentosBox` em [`index.html`](../../web/index.html).

- **LUGARES** tem um botão por bioma ou região (`BIOMAS_DO_TELEPORTE`). Cada toque leva a **outro** lugar dele, com o candidato a `OUTRO_LUGAR` u ou mais dos já visitados; vistos todos, começa outra volta. A **MONTANHA** alterna pé, encosta, trilha e cume, e repete o mais antigo da parte que acabou.
- **O candidato** (`candidatoDoBioma`) sai só da regra do mapa, num Worker, sem ler a rocha: o ponto do bioma mais perto dela. O rótulo diz PROCURANDO.
- **O ponto exato** (`pontoLivre`) sai do chão pronto: ela vai para lá atrás da tela de espera e, com a janela montada, um `Corpo` à parte ensaia sair dali a pé (`andaLivre`): rumos abertos em volta e `TRECHO_LIVRE` u de caminho, no seco e fora de pedra, tronco e planta.
- Lugar sem ponto bom é descartado, até `TENTATIVAS`; sem nenhum, ela volta para onde estava e o botão avisa. Durante a ida, o save guarda o ponto de partida. A morte encerra a busca. Teste `tl1_teleporte.test.ts`, em várias sementes.
- Bioma novo ganha um botão e uma regra em `ehDoBioma`, nunca uma coordenada nem o ponto de um teste. **MOMENTOS** dispara um instante: noite com vagalumes, as três luas, primavera florida, meio da virada da estação, rajada forte, sopro do pulo, todos os sons em sequência.

## Censo de visibilidade
Arquivos: `visibilidade.ts`, `visibilidade_etapas.ts`, `sombra_conferencia.ts`

Conta o que o quadro desenha e não aparece: fragmentos pintados e escondidos por categoria (por estêncil, num alvo próprio), instâncias fora da vista e da tesoura da sombra, e o que cada categoria muda no mapa de sombra.

- `__GALAPAGO__.visibilidade` tem `tela`, `instancias`, `sombra` e `variante`. Para as estações do mapa de testes: `node bench/visibilidade_censo.mjs` em `web/`, depois do build. O peso de cada material no fragmento: `custo_fragmento.mjs`, ali do lado (compara; não é tempo).
- `categoriaDe` é a tabela única de categorias, pelo nome do objeto: serve ao censo, ao TESTE DE GPU e ao `?perf=1`. Objeto novo precisa cair nela.
- **Recusados, sem ganho acima do ruído:** na sombra, recortar planta baixa e rocha ou tirar o tronco de dentro da copa; grama da frente para trás; opacos antes do pré-passe da grama. Não desenhar bicho fora da vista quase não poupa processador.

## Régua de memória
[`regua_memoria.mjs`](../../web/bench/regua_memoria.mjs), em `web/` (~45 s, com build próprio, fora do gate): ela corre sem desenhar, e saem o lixo de cada quadro, os `ArrayBuffer`, a função que cria cada um, as coletas e o que ficou vivo.

- **Antes e depois**, na mesma máquina: `--saida antes.json`, mudar, `--contra antes.json`. Duas corridas iguais diferem em até ~3% no lixo por quadro; a contagem de coletas e os ms são do contêiner e só comparam.
- **SOBRA** é o que resta depois de coletar tudo: ~6 KB por quadro na corrida e ~1 com ela parada (`--caso parada`). Bem acima disso é vazamento, e a última lista diz de quem. `--vazar` prende ~14 KB por quadro de propósito, e a régua tem de acusar.
- **`--caso mapa`** mede a corrida do MAPA DE TESTES, em que ela anda pela rota. A sobra dá de 55 a 70, com as memórias enchendo. **Costuma ser lixo:** número com vírgula que passa por função não embutida, `Math.hypot`, objeto ou lista feitos por amostra.

## Chaves de desempenho

As chaves de [`otim.ts`](../../web/src/otim.ts) (`__GALAPAGO__.otim`) escolhem entre dois caminhos no mesmo build. A ligada é o padrão aprovado, sem botão: fica para o TESTE DE GPU medir o custo dela.
A que nasce desligada, ou é escolha visual, diz no comentário o que espera: `[decisão: <título>]`, com o número da linha do roadmap ou o título em §Decisões pendentes, ou `[reserva]`. Quando a linha sai do roadmap, o guardião dos docs reprova até a chave sair também.

| chaves | padrão | para que ficam |
|---|---|---|
| `encaixeTexel` e `cacheSombra` (etapa `sombra-p0`), `sombraPresaAoMundo`, `tesouraSombra`, `corteNaTesoura`, `sombraIndexada`, `caixaSombraPelaTela`, `sombraD16`, `sombraFragmentoVazio` | ligadas | etapas da sombra |
| `blocosSombra`, `contornoSombra` | ligadas | sem etapa própria: o censo as desliga; as etapas que mexem na flora, só os blocos; o e2e `sombra_teto`, o contorno e a `sombraIndexada` |
| `laminaMinima`, `cartaoAjustado`, `ordemOpacos`, `mediumpFragmento`, `prepasseCartoes`, `prepasseCopasT3`, `recorteFloraTela`, `nitidezFinal` | ligadas | só etapa |
| `floraIndexadaTela` | ligada | medir com `tools/captura/id_triangulos.mjs` |
| `copaVentoNoVertice`, `campoVentoArvores`, `sombraJunco` | ligadas | só medição: a etapa as desliga |
