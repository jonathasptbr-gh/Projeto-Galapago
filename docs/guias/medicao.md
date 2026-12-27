# Medição — medir e comparar dentro do jogo

Tudo fica em ⚙ › **MEDIÇÃO E TESTES** e ⚙ › **TELEPORTE**. O que o quadro faz está em [render](render.md); tempo de simulação em Node, no [bench](web.md#tempo-é-no-bench).

**Regra do operador:** o que ele precisa testar ganha um botão no mesmo commit, nunca só um parâmetro na URL. Lugar ou momento vai no TELEPORTE. A mudança entra fixa, sem liga/desliga para comparar; o que ele não gostar se reverte.

## Painel de debug
Arquivos: `medidor_trabalho.ts`, `metrica_quadros.ts`, `metrica_streaming.ts`, `medidor_perf.ts`, `cronometro_gpu.ts`

- **PAINEL DEBUG** (ou `?debug=1`) mostra FPS, tempos de quadro, chamadas, triângulos, streaming, sombra e as fases mais caras. A métrica usa o intervalo real entre quadros, não o `dt` limitado da simulação.
- **Potencial:** o navegador entrega um quadro por atualização da tela. Isso limita o que se mostra, não quanto se trabalha: a vazão se mede no [TESTE DE LIMITES](#teste-de-limites). O `potencial N fps`, também na HUD, é quantos quadros caberiam sem esse teto, pelo tempo que o quadro trabalha.
- **ESPERAR GPU** (`?debug=1&gpu=1`) lê 1 pixel por quadro para esperar a GPU: o número passa a incluir o desenho. A espera custa; só age com o painel aberto e serve para comparar versões.
- **`?perf=1`** abre um medidor à parte (fica guardado; `?perf=0` desliga): FPS médio e 1 % pior, p95 e p99, resolução, e botões que tiram um sistema por vez (sombra, copa, flora, grama, água, pós, DPR 1).
  - **MEDIR** roda a sequência sozinho e COPIAR leva a tabela. Mostra o tempo de GPU por passe onde existe `EXT_disjoint_timer_query_webgl2`, que no Chrome do Android costuma faltar.
- `metrica_streaming.ts` prende a cada troca de janela os quadros do preparo e os `QUADROS_POS_TROCA` seguintes, com quantos se perderam (`perdidoMs` do ritmo).

## Registro detalhado
Arquivos: `registro_desempenho.ts`, `contador_gl.ts`

Sempre ligado, em memória reservada de antemão: não aloca por quadro. **BAIXAR REGISTRO** baixa o JSON.

- **Fases e etapas:** o laço é medido em `FASES`, que somam o trabalho do quadro; `ETAPAS` são partes delas (troca, preparo, água, vida) e não entram na soma. Fase nova se declara ali.
- **Quadros lentos** (acima de `lentoMs` do ritmo) guardam as fases do quadro **anterior**, que é o trabalho que precede o intervalo longo, e `fora_ms`, o que passou fora do laço (GPU, compositor, coleta).
- **Piores da sessão** por intervalo, trabalho e preparo, com o job de montagem que mais pesou (`pico_job`; nomes em `NOMES_JOBS`), e os piores long animation frames. **`abertura`** são os quadros atrás da tela de carregamento: ficam fora do histograma, dos lentos e dos máximos.
- **Envios à GPU:** o contador embrulha as funções do contexto e soma chamadas, bytes, buffers, texturas e programas ligados. A **série** tem uma linha a cada 10 s: lugar (`x`, `z` e o índice em `lugares`), zoom, e as médias de `cpu_ms`, `render_ms`, `fora_ms` e dos potenciais.
- **GPU na série:** só com o PAINEL DEBUG aberto, 1 quadro a cada 5 s, porque esperar por ela custa um tranco; sem amostra, `gpu_ms` e `potencial_fps` são -1 e fica só o `potencial_cpu_fps`.
- Também traz as opções de TESTES DA VERSÃO em uso (`configuracao`), histograma, trocas de janela, estado da sombra, `capacidades` do aparelho (nada pede permissão), a versão e o último `mapa_testes`.

### Armadilhas do registro
- **O heap não mostra coleta no celular:** sem isolamento cross-origin, que o GitHub Pages não dá, o Chrome devolve faixas em cache por minutos. Quando `dispositivo.heap` diz `quantizado`, o número da série é só ordem de grandeza.
- **A coleta grande** vem de `gc_grande`, contada pelos canários (`ligarCanario`); o aviso chega um quadro depois. Ler o heap cria um objeto: por isso só se lê de tempos em tempos e no quadro lento.

## Etapas da GPU
Arquivos: `teste_gpu.ts`, `teste_gpu_jogo.ts`, `flora_sombra_medicao.ts`

Medem quanto cada parte do desenho custa no aparelho, que não tem cronômetro de GPU. Rodam dentro do [TESTE DE LIMITES](#teste-de-limites), com a lista do JSON. A completa é `etapasDoJogo`; só entram as que o perfil e a cena usam (as das poças, só com poças na tela). `zoom-perto` e `camera-proxima` só comparam a vista.

- **Uma etapa fora do JSON** se mede na página com `?debug=1`: `__GALAPAGO__.testeGpu.iniciar({}, ['id'])` e, no fim, `testeGpu.paraRegistro()`. No aparelho, ela entra no JSON.
- **Jogo parado:** espera não haver preparo de janela nem rota do lobo (com teto; `estavel` diz como começou). Dali em diante o quadro é do teste: sem corpo, streaming, relógio, clima nem câmera.
- **Medida:** do início do `pipeline.render` até a leitura de 1 pixel voltar, com a GPU vazia antes, por desenho (`RAJADA_PADRAO` seguidos). Vale a diferença: o absoluto traz a espera fixa. Sombra e espelho de plantas se refazem a cada desenho: a parte deles é de um redesenho.
- **Blocos ABBA** (`INTERCALADO_PADRAO`): referência, etapa, etapa, referência… A etapa só se compara com as referências vizinhas, então a deriva do clock e o aquecimento caem igual dos dois lados.
- **Programas e blocos prontos:** os blocos de sombra que a etapa tira da vista ficam guardados até o fim (`GUARDAR_BLOCOS`), e quadro só conta com todo programa da cena compilado (`programasProntos`); o que não fica pronto em `prontoMaxMs` é medido com aviso em `erros`.
- **Restauração:** cada etapa devolve o seu desfazer e a base é conferida no fim. Fim, cancelar, tocar outra opção, girar a tela, app no fundo, contexto perdido e erro passam pelo mesmo caminho.
- **Ler:** `dif_ms` é referência − etapa: positivo é o custo do que a etapa tira, negativo é o que a otimização desligada poupa. A **faixa** dá as diferenças bloco a bloco, sem as piores de cada ponta (`aparaDaFaixa`); cruzando o zero é **não conclusivo**, como diferença de até 0,05 ms.
- **Etapa nova:** `id`, rótulo e `aplicar`, que devolve o desfazer de tudo o que mexeu. Chave que ela troca entra em `CHAVES_OTIM`; categoria inteira se esconde por `categoriaDe`.
- `quadro-vazio` tira a cena e a sombra: o `ms` dela é a espera da medida mais os passes de tela inteira. `sombra` menos `sombra-objetos` é o custo fixo do mapa: limpar, gravar e receber o lobo.
- Etapa que esconde flora ou a tira da sombra vai dentro de `semBlocos`: os blocos de sombra continuariam a projetá-la. Exceção: `sombra-copas`, que os deixa para o resto da flora seguir junto. O contraste da criatura é cor pintada no material dela: a etapa `lobo` o mede junto.
- As `chao-sem-*` cortam o texto do shader pronto (`PARTES_DO_CHAO`; `ds17_etapas.test.ts` reprova o corte que sumiu dele), por `comOutroPrograma`: a chave de cache leva a etapa, e o que o aparelho recusa sai em `etapas_quebradas`. Fora: a copa T3 contra a do estilo e a sombra de cada objeto.

## Os dois testes
Arquivos: `mapa_testes_view.ts`, `resultado_mapa_testes.ts`, `carga_gpu.ts`, `medida_cpu.ts`, `gl_medido.ts`, `vazao_motor.ts`, `sim/mapa_testes.ts`, `sim/potencial.ts`, `sim/vazao.ts`, `sim/carga_cpu.ts`, `sim/estresse.ts`
Dados: `mapa_testes.json`

São dois (operador): o **TESTE GERAL (~4 min)** mede a qualidade da jogatina, e o **TESTE DE LIMITES (~6 min)**, o peso do jogo no aparelho. Com o [registro](#registro-detalhado) do jogo comum, fecham os três arquivos da medição.

- **Mundo de ensaio** (vida protegida, relógio a 1×, câmera automática desligada): o botão grava o save, guarda na aba o endereço de volta e recarrega com `?ensaio=1`: semente do JSON, sem tela de abertura, sem ler vida nem edições, e o [armazenamento](web.md#preferências-e-save) não grava nada.
- **Configuração fixa:** o SUB-BOSQUE e as `opcoes` do JSON (as que estão para virar padrão); o resto fica no padrão do código, e escolha visual do jogador não entra. A qualidade é a do jogador. Tudo vai em `configuracao`.
- **Economia de energia:** a meta vale com ela ligada, e nenhum navegador diz se está. O botão pergunta antes de começar (`perguntarEconomia`), e a resposta vai na tela e em `energia.economia`. Só se comparam testes do mesmo modo.
- **Estação** é um lugar com um momento: clima, mês, hora, zoom, cheia, poça, fogo ou vagalumes. Uma é leve de propósito. As de `estresse` no JSON são outro momento, o pior, num lugar que já é estação (`todasAsEstacoes`).
- **Cena conferida:** a medida espera a janela em volta dela e os programas (com teto). O resultado avisa `cena errada` quando ela não está no ponto, a cena não carregou, falta o que ela pede (fogo, poça, vagalumes, cheia) ou o pior quadro fica abaixo do `esperado`, em chamadas ou triângulos.
- **Relógio:** o do celular varia quase 2 vezes sozinho. A **carga fixa** da GPU (`carga_gpu.ts`), o mesmo desenho em toda versão, e a da CPU vão junto de cada medida: dizem se duas medidas se comparam. Nenhum número do resultado se corrige por elas.
- **Resultado:** tela na volta; **COPIAR** ou **BAIXAR** (em arquivo) leva tudo, com `metodo`, que explica cada campo; VER O ÚLTIMO RESULTADO reabre enquanto a aba viver.
- A tela fica acesa onde o navegador deixa. Cancelar ou o app no fundo volta ao save do jogador com o que já se mediu. Se o ensaio não abrir, a tela de erro tem VOLTAR AO SEU JOGO.

### Teste geral
Joga no ritmo normal, com o LIMITE DE QUADROS do jogador, em cada estação (`medir_s`), e corre pela montanha. Diz onde o jogo não segura o ritmo, quantos quadros perde e o que causou cada travada. Não mede quanto sobra nem disseca a GPU: isso é do TESTE DE LIMITES.

- **Segurou** (`seguraORitmo`): **sim**, com 95% dos quadros no ritmo; **quase**, só com a média nele; **não**, nem ela. A tela abre com o pior dos lugares e lista do que mais perde quadros ao que menos perde.
- **Quadros perdidos** (`perdidos`): acima de 25 ms (45 no limite de 30; 20,8 em 60 a 120 Hz), com instante, fases e o que faltava montar. **Travada** (`travadas`): três quadros do ritmo ou mais.
- **Culpado:** a parte que mais pesou no quadro ou, se quase tudo passou fora do jogo, a mensagem do Worker, a coleta de memória ou a GPU e o navegador.
- **`cpu_desenho`** (só no arquivo) reparte a fase `render` em `ETAPAS_DO_DESENHO`, o reflexo das plantas em `espelho`. Os ms de CPU de duas rodadas se comparam divididos por `carga_cpu_jogo_ms`, que traz a carga ao chegar e depois.
- **Engasgo** na corrida: quadro acima de 25 ms e de 1,6 vez a mediana (45 e 1,35 no limite de 30; em tela rápida, os de `ritmo60`), somado na troca mais perto. A tela conta em `perdidos` todo quadro fora do ritmo.
- **`corrida.quadros`** traz os 60 primeiros: fases, etapas do `render` (`desenho`), envios, programas novos, coletas de memória e o GL inteiro (`VigiaGl`). **Ler um engasgo**, pela parte que cobre o excesso (o de `t_ms` 0 é o começo do teste: descartar):
  - `antes.atraso_ms`: a parada veio antes do quadro, já marcado, e o trabalho dele não a mostra. Foi o Worker (`antes.msg_worker`, ms), a coleta (abaixo), o quadro anterior longo (`trabalho_antes_ms`) ou, sem nada disso, o navegador ou o sistema.
  - `trabalho_ms`: o próprio quadro passou do prazo; as três linhas seguintes dizem onde. Se nada aparece nelas, foi depois do desenho: ver `fases`. `depois_gl_ms` traz isso somado à espera da tela.
  - `gl_ms`: o driver ou a fila cheia; `longas` diz a chamada. Trabalho alto que nem GL nem vão cobrem está espalhado: ver `desenho`.
  - `vao`: entre duas chamadas, uma parada da memória, do sistema ou de código nosso, que pode atravessar fases. Com `de: null`, soma quase tudo antes do desenho: ver `fases`.
  - `depois_gl_ms` com `trabalho_ms` e atraso baixos: fora do laço, na GPU, no navegador, no Worker, na coleta ou no sistema.
- **Coleta de memória:** uma `grandes` em `antes.coletas`, `coletas` ou `coletas_depois` é indício: o aviso atrasa, e o da parada antes do quadro costuma cair em `coletas`. Só os três zerados a afastam.
- **Erros da conta das grandes:** uma logo depois de outra pode faltar; depois de 10 s com no máximo uma coleta, uma pequena conta como grande. **Coleta pequena:** curta e frequente; só pesa se `corrida.coletas.quadros_com` for raro.

### Teste de limites
O jogo inteiro, no tempo real, roda quadro atrás de quadro por `MessageChannel`, sem esperar a tela, com até `NA_FILA` na GPU. Primeiro esquenta o celular; depois mede os 7 piores casos em 2 rodadas, em ida e volta (`ordemDaRodada`), e vê o que pesa na GPU nos 3 piores.

- **Os 7:** sombra (outono, sol baixo), grama e copas (mata), pedra e água (alto), lago na cheia, incêndio com ventania, noite de vagalumes e tudo junto. Tempestade fica de fora: no S24 é das leves, e a chuva apaga o fogo. A hora da cena fica presa (`saiuDaHora`), e depois de fogo vem outro lugar.
- **Prova:** só conta o quadro cuja `fenceSync` a GPU passou. A cada um ela soma um num contador que depende da imagem pronta; `provados` tem de dar `enviados_na_prova`, senão a tela avisa. O e2e `estresse` olha por fora as chamadas e a imagem.
- **Trechos:** entre um e outro a fila esvazia e as cargas fixas dizem o relógio; essa pausa não conta. Os 5% piores são o p95 do intervalo entre quadros. O primeiro trecho só acalma.
- **Aquecimento** (`aquecer`): na mata, ao menos `min_s`, até a carga fixa da GPU parar. A do fim dele é o **degrau**: o relógio da GPU anda em degraus, e o número só repete no mesmo.
- **Até firmar** (`caudaFirme`): a visita acaba com os dois últimos trechos iguais no FPS e na carga fixa, e no degrau do aquecimento, ou no teto; valem só eles. Fora do degrau (`no_degrau: false`), a tela diz para não comparar aquele caso.
- **Resultado** (`resumirEstresse`): a média das rodadas, com a faixa de 95%, o trabalho da CPU e a espera pela GPU. Entre dois testes, diferença menor que 5% não quer dizer nada.
- **O que pesa** (`oQuePesa`): as [etapas da GPU](#etapas-da-gpu) nos piores que a rodada achou (`trocarPiores`), até `teto_s` cada; as que sobram vão em `nao_medidas`. A sombra, refeita em todo desenho do teste, vale pela fração em que o jogo a refez nas visitas (`sombra_refeita`).
- **Cores,** só com a economia de energia ligada: verde na [meta](../../AGENTS.md) de 75 dos piores lugares, vermelho abaixo de 66, amarelo no meio. A meta de 90, do jogo comum, nenhum teste mede.
- `aparelho` traz as cargas fixas no melhor momento, para comparar celulares. O navegador ainda mostra na tela o que couber, e a espera pela GPU ocupa a CPU: os dois custos estão dentro.

### Teto da tela
Arquivos: `teto_tela_view.ts`, `teto_tela_worker.ts`, `sim/teto_tela.ts`

**TETO DA TELA (~30 s)** conta os quadros que o navegador entrega na página e num Worker com `OffscreenCanvas`, sem tocar e com o dedo, com o jogo parado e só um quadradinho se mexendo (`FASES_DO_TETO`). Só vale o tempo com o dedo como a fase pede.
- A taxa da tela é a comum mais perto do maior ritmo visto. O navegador não diz se a economia de bateria está ligada: se nada passa de 60, o texto a dá como suspeita e pede para desligá-la. Que o quadro do Worker aparece na tela não se mede.

### Trocar uma estação
`estacoes_pesadas.test.ts` reprova a estação que deixou de ser pesada ou perdeu o motivo dela. Quem acha a substituta é [`piores_lugares.mjs`](../../web/bench/piores_lugares.mjs), em `web/`:

- `varrer` prepara as janelas em Node e soma o custo por célula; `ordenar` dá os piores pontos de cada motivo. O `peso` só ordena: não é tempo. `medir`, de onde sai o `esperado`, conta no navegador as chamadas, os triângulos e, com `--partes tela`, os fragmentos por pixel.
- `caminho` liga dois pontos sem barreira. A rota da corrida é um trecho de `caminhosDaMontanha`; se `mapa_testes.test.ts` não chega ao fim dela, escolha outro.
- `comparar` põe o lote contra o `origin/main` nas estações: chamadas, triângulos, preparo e, com `--tela`, a sobreposição. Rode antes de publicar o que muda a imagem ou o mundo.
- Etapa nova no TESTE DE LIMITES (`gpu.etapas` no JSON) passa por `mapa_testes_etapas.spec.mjs`: o quadro muda com ela (ou faz menos chamadas) e volta idêntico. Que ela tira só o que o rótulo diz, o teste não prova.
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

- `__GALAPAGO__.visibilidade` tem `tela`, `instancias`, `sombra` e `variante`. Para as estações dos testes: `node bench/visibilidade_censo.mjs` em `web/`, depois do build. O peso de cada material no fragmento: `custo_fragmento.mjs`, ali do lado (compara; não é tempo).
- `categoriaDe` é a tabela única de categorias, pelo nome do objeto: serve ao censo, às etapas da GPU e ao `?perf=1`. Objeto novo precisa cair nela.
- **Recusados, sem ganho acima do ruído:** na sombra, recortar planta baixa e rocha ou tirar o tronco de dentro da copa; grama da frente para trás; opacos antes do pré-passe da grama. Não desenhar bicho fora da vista quase não poupa processador.

## Régua de memória
[`regua_memoria.mjs`](../../web/bench/regua_memoria.mjs), em `web/` (~45 s, com build próprio, fora do gate): ela corre sem desenhar, e saem o lixo de cada quadro, os `ArrayBuffer`, a função que cria cada um, as coletas e o que ficou vivo.

- **Antes e depois**, na mesma máquina: `--saida antes.json`, mudar, `--contra antes.json`. Duas corridas iguais diferem em até ~3% no lixo por quadro; a contagem de coletas e os ms são do contêiner e só comparam.
- **SOBRA** é o que resta depois de coletar tudo: ~6 KB por quadro na corrida e ~1 com ela parada (`--caso parada`). Bem acima disso é vazamento, e a última lista diz de quem. `--vazar` prende ~14 KB por quadro de propósito, e a régua tem de acusar.
- **`--caso mapa`** mede a corrida do TESTE GERAL, em que ela anda pela rota. A sobra dá de 55 a 70, com as memórias enchendo. **Costuma ser lixo:** número com vírgula que passa por função não embutida, `Math.hypot`, objeto ou lista feitos por amostra.

## Chaves de desempenho

As chaves de [`otim.ts`](../../web/src/otim.ts) (`__GALAPAGO__.otim`) escolhem entre dois caminhos no mesmo build. A ligada é o padrão aprovado, sem botão: fica para uma etapa da GPU medir o custo dela.
A que nasce desligada, ou é escolha visual, diz no comentário o que espera: `[decisão: <título>]`, com o número da linha do roadmap ou o título em §Decisões pendentes, ou `[reserva]`. Quando a linha sai do roadmap, o guardião dos docs reprova até a chave sair também.

| chaves | padrão | para que ficam |
|---|---|---|
| `encaixeTexel` e `cacheSombra` (etapa `sombra-p0`), `sombraPresaAoMundo`, `tesouraSombra`, `corteNaTesoura`, `sombraIndexada`, `caixaSombraPelaTela`, `sombraD16`, `sombraFragmentoVazio` | ligadas | etapas da sombra |
| `blocosSombra`, `contornoSombra` | ligadas | sem etapa própria: o censo as desliga; as etapas que mexem na flora, só os blocos; o e2e `sombra_teto`, o contorno e a `sombraIndexada` |
| `laminaMinima`, `cartaoAjustado`, `ordemOpacos`, `mediumpFragmento`, `prepasseCartoes`, `prepasseCopasT3`, `recorteFloraTela`, `nitidezFinal` | ligadas | só etapa |
| `floraIndexadaTela` | ligada | medir com `tools/captura/id_triangulos.mjs` |
| `copaVentoNoVertice`, `campoVentoArvores`, `sombraJunco` | ligadas | só medição: a etapa as desliga |
