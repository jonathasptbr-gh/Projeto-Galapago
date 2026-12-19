# Web — executar, testar e publicar

## Produto e estrutura

O jogo oficial é a PWA em [`web/`](../../web/), TypeScript + three.js. A
[entrada](../../web/src/main.ts) liga gestos, simulação, cena, áudio/visuais,
HUD e troca de janela. [`web/src/sim/`](../../web/src/sim/) é a camada pura e
determinística: recebe tempo e sementes como entrada; sem DOM, three.js ou
`Math.random()`. [`web/src/`](../../web/src/) desenha e lê o navegador. Parâmetros
de jogo em [`dados/`](../../dados/) têm cópias em
[`web/src/data/`](../../web/src/data/); verifique os dois ao mudar um dado.

| Onde | Papel |
|---|---|
| [`main.ts`](../../web/src/main.ts) | boot, ciclo fixo, entrada, save, HUD e depuração |
| [`armazenamento.ts`](../../web/src/armazenamento.ts) | todo acesso a `localStorage` (preferências e save); sem armazenamento, o jogo abre e a escolha vale só na visita |
| [`abertura.ts`](../../web/src/abertura.ts) | tela de abertura: escolhe a semente antes do boot ([mundo](mundo.md#semente-e-abertura-s1)) |
| [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts) | cena 3D, vegetação, terreno e objetos por janela |
| [`coordenador_janela.ts`](../../web/src/coordenador_janela.ts) | prefetch, rebase e troca de origem; andando, o prefetch mira a borda que o movimento alcança primeiro (tempo, não distância); parado, a mais próxima. É o caminho com `OTIM.filaPorChunk` desligada |
| [`coordenador_fila.ts`](../../web/src/coordenador_fila.ts) | L4: o streaming do jogo — fila por chunk (W1 e W2 pela trajetória, prioridade pela pegada da câmera, troca com chunks fora da tela montando, último recurso de um chunk por quadro, troca fatiada) |
| [`controls.ts`](../../web/src/controls.ts), [`render.ts`](../../web/src/render.ts) | câmera e pipeline gráfico |
| [`hud.ts`](../../web/src/hud.ts), [`painel_opcoes.ts`](../../web/src/painel_opcoes.ts), [`overlays.ts`](../../web/src/overlays.ts) | opções (painel ⚙ em categorias recolhíveis, ver [criatura](criatura.md#painel-de-opções-)), energia e sinais no chão |
| [`testes_versao.ts`](../../web/src/testes_versao.ts) | botões TESTES DA VERSÃO do ⚙ ([abaixo](#testes-da-versão)) |
| [`path_view.ts`](../../web/src/path_view.ts) | traço pontilhado da rota no chão |
| [`world.ts`](../../web/src/world.ts), [`world_gen.ts`](../../web/src/world_gen.ts), [`types.ts`](../../web/src/types.ts) | contrato `World` da cena, materiais e geometria da flora, terreno e mata da janela, carga do lobo |
| [`estilo.ts`](../../web/src/estilo.ts), [`estilo_chao.ts`](../../web/src/estilo_chao.ts), [`criatura_estilo.ts`](../../web/src/criatura_estilo.ts), [`qualidade.ts`](../../web/src/qualidade.ts) | paleta e passe do visual, chão pintado, pelo do lobo, perfis ALTA/MÉDIA/BAIXA ([arte](arte.md)) |
| `*_view.ts`, [`nuvens.ts`](../../web/src/nuvens.ts), [`grama_textura.ts`](../../web/src/grama_textura.ts) | desenho de cada sistema; o guia do sistema aponta o seu |
| [`estilo_imagem.ts`](../../web/src/estilo_imagem.ts), [`sim/imagem.ts`](../../web/src/sim/imagem.ts) | opção **IMAGEM**, fora do menu desde o MODO ([abaixo](#opção-de-imagem)); a lógica pura (escolha, degraus da câmera do pixel, Automática) fica em `sim/` |
| [`metrica_quadros.ts`](../../web/src/metrica_quadros.ts), [`metrica_streaming.ts`](../../web/src/metrica_streaming.ts), [`registro_desempenho.ts`](../../web/src/registro_desempenho.ts), [`contador_gl.ts`](../../web/src/contador_gl.ts) | medições do `?debug=1` e do registro |
| [`calibracao_view.ts`](../../web/src/calibracao_view.ts) | painel `?calib=1` de clima e calendário ([clima](clima.md#painel-de-calibração-calib1-item-5)) |
| [`sombra_tela.ts`](../../web/src/sombra_tela.ts) | mapa de sombra só com o que pode sombrear a tela |

Na simulação, além dos sistemas de cada guia: [`rng.ts`](../../web/src/sim/rng.ts)
(sorteio determinístico), [`vec.ts`](../../web/src/sim/vec.ts) e
[`vec3.ts`](../../web/src/sim/vec3.ts) (vetores),
[`niveis.ts`](../../web/src/sim/niveis.ts) (campo de alturas que atravessa o
worker), [`grama_lote.ts`](../../web/src/sim/grama_lote.ts) (lote de
instâncias da grama), [`camera3d.ts`](../../web/src/sim/camera3d.ts) (giro
automático e pitch que não deixa o morro tapar a criatura; a conta do pitch
fica guardada enquanto foco, giro e janela não mudam) e
[`natureza.ts`](../../web/src/sim/natureza.ts), o mapa fixo NATUREZA que é
base dos testes e origem padrão de `world_gen.ts`.

## Rodar e verificar

```bash
cd web
pnpm install             # se as dependências ainda não estão presentes
pnpm dev                 # desenvolvimento: Vite
pnpm test                # Vitest sem WebGL
pnpm build               # tipos e bundle em web/dist
pnpm run test:e2e        # Playwright: requer build e Chromium
# na raiz do clone:
tools/docs.sh             # links e mapa documental
tools/testes.sh           # docs + testes das ferramentas e do jogo + build
tools/bench.sh            # tempo medido sozinho (fora do gate paralelo)
```

O Playwright ([smoke](../../web/e2e/smoke.spec.mjs) e
[PWA](../../web/e2e/pwa.spec.mjs)) abre seu próprio preview. No proot do
celular o WebGL/SwiftShader pode falhar antes do boot; CI verifica o smoke,
mas testes e build não certificam a imagem nem o FPS no aparelho. Onde o
Chromium da máquina tem outra revisão (sessão na nuvem), `GALAPAGO_CHROMIUM`
aponta o executável para o smoke e para a captura.

**No CI** ([web.yml](../../.github/workflows/web.yml)) os jobs são `gate`
(`tools/testes.sh` + bench) e `build` lado a lado; o `build` carimba o SHA e
sobe o artefato `web-dist`, que os jobs `e2e (smoke)`, `e2e (teste_gpu)`,
`e2e (sombra_teto)`, `e2e (mapa_testes)`, `e2e (testes_guiados_1)` e
`e2e (testes_guiados_2)` (B53: o spec em 2 shards, `--fully-parallel
--shard n/2`, que divide por teste) e `e2e (resto)` testam em paralelo e o `publicar` manda
ao Pages só com todos verdes. O `resto` roda todo spec sem job próprio
(`GALAPAGO_E2E_IGNORAR` lista os que têm): spec novo entra sozinho; spec
pesado novo ganha linha na matriz. Um spec sozinho:
`pnpm exec playwright test e2e/smoke.spec.mjs`.
`?debug=1` mostra FPS, tempos de quadro, draw calls e streaming; o relatório
pode ser copiado pelas opções. [`metrica_quadros.ts`](../../web/src/metrica_quadros.ts)
mede intervalo real, sem esconder travadas pelo `dt` fixo.

**Registro detalhado** ([`registro_desempenho.ts`](../../web/src/registro_desempenho.ts),
chave `OTIM.registroDetalhado`, ligada): o laço é medido em fases (`entrada`,
`corpo`, `janela`, `preparo`, `lobo`, `camera`, `ceu`, `render`, `resto`…) e
as etapas da troca e do preparo (`troca_*`, `prep_*`, `msg_worker`) à parte;
[`contador_gl.ts`](../../web/src/contador_gl.ts) conta envios e bytes à GPU,
buffers/texturas criados e programas ligados. O JSON do GRAVAR DADOS ganha
`dispositivo`, `sessao`, `histograma` (sessão e 60 s), `fases` (média, p95,
máx. de 10 s e da sessão), `gpu_passes` (só com a extensão de timer),
`serie` (a cada 10 s, 30 min) e, em cada troca, `fases_preparo`/`fases_pos`.
A fase `luz_agua` sai também em etapas (B39): `agua_luz`, `agua_fluidez`
(com `agua_bocas` dentro) e `agua_neblina`. AC19: a antiga fase `agua`
(B52) virou três — **`vida`** em `vida_eventos` (eventos do corpo, frutos,
batida na árvore), `vida_micro` (microfauna), `vida_cenario` (cenário vivo)
e `vida_plantas` (dentro dele, a rasteira: o chão das plantas novas e o
refazer); **`acoes`** (bote, ferida, cratera, impactos); e **`agua`** em
`agua_passo` (rastro, chuva e `Agua.passo`) e `agua_pocas` (poças e cheia;
saiu a `agua_mancha`, vazia desde o RT1), no
`etapas_streaming` do registro, nas fases de cada quadro lento e no `lento`
de cada troca.
`quadros_lentos` passa a > 34 ms (40 últimos) com as fases do quadro anterior,
`fora_ms` (intervalo fora do laço: GPU, compositor, coleta), heap, long task e
`gc_grande` (canário de `FinalizationRegistry`: coletas grandes no intervalo).
O heap é lido a cada 1 s, no quadro lento e na série (nunca por quadro). No
celular ele **não serve para ver coleta**: sem isolamento cross-origin (o
GitHub Pages não manda COOP/COEP) nem `--enable-precise-memory-info`, o
Chrome dá faixas em cache por ~20 min. `dispositivo.heap` diz `quantizado`
(`preciso` só isolado ou com o valor mudando ≥ 5 vezes), o `heap_mb` dos lentos
sai `null` e o da `serie` é só ordem de grandeza; a coleta vem do `gc_grande`.
`longtask_ms` soma só a parte da long task dentro do intervalo, guardada na
vaga do quadro lento ao chegar (não some com o anel). Com a chave desligada
no boot, o contador de GL não é instalado; desligada depois, o cronômetro de
GPU próprio do registro sai do `Pipeline` (o do `?perf=1` fica).
Tudo em anéis pré-alocados; o painel ganha a linha `fases` (4 mais caras).
Lote 12: `capacidades` (colhidas uma vez, nada pede permissão): `webgl`
(renderer e fabricante com e sem máscara, extensões, limites como
`MAX_TEXTURE_SIZE` e `MAX_SAMPLES`, precisão do float no fragmento,
atributos do contexto), `webgpu` (só o adaptador: info, recursos e limites,
sem `requestDevice`; `null` sem `navigator.gpu`, `pendente` até a promessa
voltar), `ambiente` (dpr da tela e do jogo, tela, janela, buffer,
orientação) e `ritmo_raf` (média e p5/p50/p95/p99/máx dos intervalos do rAF
nos últimos 3 s); e `sombra` (caixa em u, mapa, bits da profundidade,
fragmento vazio, `folga_caixa_min_u` e a faixa de altura lida).

### Testes lentos

O Vitest ([config](../../web/vitest.config.ts)) usa um worker por núcleo e
limite de 20 s por caso. Com o suite em paralelo (CI de 4 núcleos), um caso
leva cerca do dobro do que leva sozinho; por isso **caso que passa de ~10 s
sozinho é dividido**, não ganha limite maior. Os modos usados:

- um caso por janela ou por grupo de sementes (`it.each`), quando cada
  iteração prova sozinha o que o laço provava (água da N6, hidrografia,
  gerenciador); o que soma entre iterações fica num caso final;
- a janela, a cena ou o preparo gerado uma vez por arquivo, em memória
  preguiçosa, quando os casos só leem (prefetch, `edicao_relevo`,
  `cache_chunks`); quem transfere ou muta clona antes;
- gerar só o necessário (`prepararJanela` só com os chunks que o caso olha)
  e não amostrar duas vezes o mesmo ponto;
- quando o caso precisa da janela inteira, um caso por **metade da janela**
  (`prepararJanela` com metade de `chunksDaJanela`: a flora e a grama de um
  chunk não dependem dos outros pedidos) e a regra da janela num caso que lê
  as metades da memória (`t1_porte`, custo da `margem_r6`); o mesmo por
  fileira de 5 chunks quando a comparação é chunk a chunk (`prefetch_janela`).

Medir: `pnpm vitest run --reporter=json --outputFile=<arquivo>` e ordenar
os `assertionResults` por `duration`. Nenhum teste tem limite próprio: o
de 20 s vale para todos, e caso que não cabe nele se divide.

**Tempo de parede não se afirma no gate** (L16): sob o suite paralelo o
cronômetro mede a carga, não o código. O gate prova a correção; o limite de
desempenho mora no **bench** — [`web/bench/`](../../web/bench/tempo.test.ts),
com [config própria](../../web/vitest.bench.config.ts) (um worker, fora do
`include` do gate), rodado por [`tools/bench.sh`](../../tools/bench.sh)
(`pnpm bench` em `web/`) e num passo próprio do CI, depois do gate, que
avisa mas não bloqueia o Pages (`continue-on-error`). Hoje ele exige
`margemDoChunk` do chunk do lago do início abaixo de 400 ms no **melhor de
5** chamadas (no container da nuvem oscila de ~320 a ~460 ms com o host
carregado; o melhor de 5 tira o vizinho da conta), e registra os tempos de `gerarChunk`, `gerarJanela` e da
vegetação do selo. Limite de tempo novo vai para lá, não para `tests/`.

Casos que seguem perto de 10 s sozinhos por serem **uma chamada só**:
montar a cena da janela (`construirCenaJanela`, ~9,5 s: `cache_chunks`,
`edicao_relevo`) e preparar a janela inteira (`prepararJanela`, ~9,5 s:
`prefetch_janela`). O preparo já fica num caso próprio; baixar mais pede
deixar a montagem mais barata.

Entre casos o Vitest só espera microtarefas; um arquivo de casos síncronos
que somam mais de 60 s segura a resposta do RPC do worker e o gate cai com
`Timeout calling "onTaskUpdate"` (erro fora dos casos, todos verdes).
Por isso [`ceder_laco.ts`](../../web/tests/ceder_laco.ts) (`setupFiles`)
cede uma macrotarefa depois de cada caso. O arquivo mais longo
(`t1_porte`) leva ~60 s no gate e ~67 s no CI.

### e2e e CI

Os testes de navegador moram em `web/e2e/` e rodam sobre o build publicado
(`pnpm run test:e2e` em `web/`). No CI ([`web.yml`](../../.github/workflows/web.yml))
o job `mudancas` decide se o push é só de documentação (aí roda só o
guardião, os e2e não rodam e o mesmo jogo é republicado); senão o gate e o
`build` correm lado a lado e cada spec pesado tem seu job, todos sobre o
mesmo artefato:

| job | spec |
|---|---|
| `smoke` | `smoke.spec.mjs` |
| `teste_gpu` | `teste_gpu.spec.mjs` |
| `sombra_teto` | `sombra_teto.spec.mjs` |
| `mapa_testes` | `mapa_testes.spec.mjs` |
| `testes_guiados_1`, `testes_guiados_2` | `testes_guiados.spec.mjs` em 2 shards (sai com o sistema) |
| `resto` | `abertura.spec.mjs`, `carregamento_sem_engasgo.spec.mjs`, `dois_dedos.spec.mjs`, `pwa.spec.mjs` e todo spec novo |

O guardião exige que todo spec e todo job da matriz apareçam nesta tabela.

### Print do jogo, quando precisar

Ferramenta **opcional** (nada no gate depende dela), para ver o que o jogo
desenha sem pedir captura ao operador:

```bash
tools/captura.sh                          # jogo publicado, semente 42
tools/captura.sh --local --semente 7      # web/dist via vite preview
tools/captura.sh --saida /tmp/x.png --espera 4000
tools/captura.sh --local --qualidade baixa  # perfil de qualidade (vale ?qualidade=)
tools/captura.sh --local --na-agua --zoom 0.4   # lobo no lago mais próximo, câmera perto
tools/captura.sh --local --lobo 141,203 --zoom 0.3  # lobo num ponto do mundo (x,z)
tools/captura.sh --local --estacao 2       # dia 14 do outono, 11 h (0 primavera … 3 inverno)
tools/captura.sh --local --dia 56          # dia 56 do ano (1º do outono), 11 h: virada de estação
tools/captura.sh --local --lobo 349,363 --pegadas  # P1: trilha de pegadas na lama mais perto
```

Imprime uma linha JSON (`ok`, `quadros`, `draws`, `triangulos`, `perdas`,
`crashesGpu`) e grava o PNG; sai com código 1 se a imagem não for confiável —
quadros não desenhados, contexto WebGL perdido ou processo de GPU morto. É
render **por software** (~2–5 s por quadro): serve para imagem, não para FPS.

Para contar o que de fato ganha pixel, `node tools/captura/id_triangulos.mjs`
(lote 9) desenha cada triângulo da flora com o próprio número, na tela e no
mapa de sombra, e imprime por tipo de malha os triângulos enviados, os que
ganham pixel e as instâncias na vista
([medido](../ESTUDO-GEOMETRIA.md#medido-no-lote-9)).

No proot do Android o JIT do SwiftShader executa páginas `memfd` privadas, onde
`mprotect(PROT_EXEC)` falha com `EACCES` neste kernel, e o processo de GPU morre
no segundo quadro. O [`jitfix.c`](../../tools/captura/jitfix.c) contorna isso
por `LD_PRELOAD` (um `memfd` novo por mapeamento, `MAP_SHARED`), compilado sob
demanda em `~/.cache/galapago-captura`. Sem `gcc` ou fora do Linux o shim não é
aplicado (`GALAPAGO_SEM_SHIM=1` também desliga) e a captura tende a falhar no
proot; em máquina com GPU real não é necessário.


## Resolução travada em 720p

O lado **menor** do desenho tem no máximo 720 px, na proporção da tela
(`dprTravado` e `LADO_MENOR_MAX` em `qualidade.ts`): no S24 em pé, a ALTA
desenha 720 × 1470 (antes, 822 × 1678 com `dpr` 2: −23 % de pixels); deitado
ou num monitor, o lado menor é a altura. O perfil que já desenha menos (MÉDIA
1,5×, BAIXA 1×) segue com o dele. O `resize` recalcula o `dpr` a cada giro
do aparelho ou mudança de janela; a opção IMAGEM parte desse `dpr`. A meia
unidade no cálculo faz o `Math.floor` do three dar 720, não 719
([teste](../../web/tests/resolucao_720p.test.ts)).

Decisão do operador, 2026-12-16: não descer abaixo de 720p. Ela substitui o
slider RESOLUÇÃO da 0.1.41 (50–100 % do `dpr`), que saiu; a preferência
`galapago-resolucao` que tenha ficado no aparelho não é mais lida. O TESTE DE
GPU segue com as etapas de 1,5× e 1×, abaixo do `dpr` travado (1,75 no S24).

### Nitidez (AC4)

A tela amplia os 720p (no S24, 720 × 1470 → 1441 × 2936) e a imagem
amolecia — e mais do que a conta de pixels diz: com o `dpr` em 1,75, abaixo
do corte de 2 do D-L9, o **FXAA ligou**, e a 822p de antes não o tinha. O
AC4 ([`nitidez.ts`](../../web/src/nitidez.ts), chave `OTIM.nitidezFinal`,
ligada) faz duas coisas no passe final que já existe, **sem passe novo**:

- **RCAS** do FSR 1 (AMD, MIT) logo depois da leitura da cena: cada pixel se
  afasta da média da cruz em volta, com o peso limitado ao mínimo e máximo
  dos vizinhos (sem halo) e reduzido onde parece ruído; conta na cor
  comprimida `c/(1+c)`, porque a cena é HDR. 4 leituras por pixel.
- o corte do FXAA desce de 2 para **1,7** (`CORTE_FXAA_NITIDEZ`): a ALTA em
  720p fica sem FXAA (9 leituras), como a 822p. MÉDIA e BAIXA seguem com o
  delas e ganham o RCAS.

Força no botão **NITIDEZ** (⚙ > MEDIÇÃO E TESTES > TESTES DA VERSÃO) ou em
**`?nitidez=`**, de 0 a 1 (padrão **1**, o RCAS cheio; era 0,6). **FXAA NA
ALTA** devolve o corte de 2 e nasce **ligado**: o operador escolheu a nitidez
cheia com o FXAA como "configurações ideais de visual" (2026-12-17, na
0.1.73); `?fxaaAlta=0` volta ao corte de 1,7 ([abaixo](#testes-da-versão)).
`?nitidez=0` (ou a chave desligada) é o quadro de antes, com o FXAA, byte a
byte. Só no modo Normal e na Automática: o Pixel 1/3 e o `?estilo2=` recebem
o passe final sem a linha (`Pipeline.fragmentoFinal`) e a força vai a 0
quando o material do passe não é o do `Pipeline`. O EASU (ampliar com borda
dirigida) ficou de fora: exigiria o passe final na resolução da tela (4× os
pixels dele) e, medido, não ganhou do RCAS na resolução do desenho.

Medido no SwiftShader no tamanho do S24 (412 × 840 CSS, `dpr` 3,5; cada
quadro ampliado bilinear até a tela, como faz o navegador, e comparado com o
desenho na resolução nativa 1442 × 2940): gradiente médio (nitidez) 5,5 no
720p de hoje, 8,7 na 822p, 9,4 no 720p com o AC4; SSIM 0,673 / 0,767 / 0,734
(o resto da distância à 822p é detalhe que 720 linhas não têm). Recortes de
copa, grama e lobo: [`docs/estudos/ac4/`](../estudos/ac4/comparativo.jpg).

### `mediump` no fragmento (AC5)

[`fragmento_mediump.ts`](../../web/src/fragmento_mediump.ts) (chave
`OTIM.mediumpFragmento`, ligada) põe em `mediump` (fp16, até 2× de ALU no
fragmento da Adreno), **nome a nome**, o fragmento da grama (cerda, cartão,
flor, beira), da copa T3 e do chão; não há `precision mediump float` geral.
Entra por último na cadeia de patches de cada material e só troca o
qualificador (o teste prova que, tirando os `mediump`, o texto é o de antes);
o vértice não muda.

- **`mediump`:** a cor e os pesos de mistura em [0, 1] (`corPintada`,
  `corGrama`, `corCartao`, `corFlor`, `beiraCor`, `folhaAlvo`, `folhaNeve`,
  `cor`, `corBioma`, `corPraia`, `neveChao`, `sombraNuvem`…), os uniforms de
  cor e força que só o fragmento declara (os que o vértice também declara,
  como `uNuvemForca`, ficam `highp` sozinhos), os varyings de cor da grama
  (`vUvY`, `vNeve`, `vUmido`, `vQuente`, `vNormalCima`…) e, do Lambert do
  three, `IncidentLight`, `ReflectedLight`, `LambertMaterial`, `dotNL`,
  `irradiance`, `geometryNormal`, `geometryViewDir`, `outgoingLight` e o
  `fogFactor`. As listas estão no arquivo.
- **`highp`:** posição de mundo e de visão, UV do splat e dos atlas,
  coordenada e profundidade da sombra (o `getShadow` inteiro), a profundidade
  da névoa, as entradas de hash e ruído, distâncias e alturas da beira
  d'água, os pesos de borda dos biomas (divididos por uma faixa estreita),
  a `normal` (o brilho da copa a eleva à 28ª) e tudo o que decide `discard`
  (dither da oclusão, recorte do atlas, `alphaTest`, junco de lado): o
  pré-passe recorta com o mesmo texto.

O SwiftShader calcula `mediump` em 32 bits (nem
`--emulate-shader-precision` muda isso no ANGLE/Vulkan): ali a imagem com e
sem é a mesma, 0 px. Para ver a precisão, `__GALAPAGO__.mediump.emulacao.bits`
(só captura; entra na chave do programa) arredonda a mantissa de cada escrita
de variável `mediump` e de cada leitura de uniform e varying `mediump`: 10
bits = fp16, 8 bits = pessimista (cobre as operações intermediárias, que a
emulação não arredonda). Em 720 × 1280, vista padrão e de perto: com 10 bits,
99,3 % dos pixels têm a mesma luminância, a média é igual e o resto são
pontos soltos de 1–4 níveis (um degrau do alvo da cena, RGBA8 **linear**, que
o passe final leva ao sRGB); com 8 bits, 97,1 % iguais e o mesmo máximo.
Nenhuma faixa em névoa sobre copa, borda de sombra, margem nem grama de perto
([recortes](../estudos/ac5/recortes.jpg)). O aparelho é o juiz (etapa
`sem-mediump` do TESTE DE GPU; `frag_mediump` do S24: 10 bits).

## Modo: Natural e Artístico

O menu (⚙ > IMAGEM E DESEMPENHO) tem um botão só (operador, 2026-12-16):
**`MODO: NATURAL`** ↔ **`MODO: ARTÍSTICO (EM CONSTRUÇÃO)`**, salvo em
`galapago-modo` (`?modo=natural|artistico` vence; [`qualidade.ts`](../../web/src/qualidade.ts)).

- **NATURAL** (padrão): o perfil ALTA e o quadro de sempre.
- **ARTÍSTICO**: por enquanto só um marcador — o perfil ALTA com o passe de
  pintura do `?estilo2=pintura` (AC11a, encerrado; `Estilo2.usar('pintura')`).
  O `?estilo2=` na URL vence o modo.

QUALIDADE (ALTA/MÉDIA/BAIXA) e IMAGEM (Normal/Pixel 1/3/Automática) **saíram do
menu** e seguem no código para os testes e o TESTE DE GPU: `?qualidade=media|baixa`,
`?estilo2=xbr|pintura` e `__GALAPAGO__.imagem.aplicar('pixel3'|'auto')`. As
escolhas antigas guardadas (`galapago-qualidade`, `galapago-imagem`) são
apagadas ao abrir: quem tinha MÉDIA ou BAIXA volta para ALTA (NATURAL) e quem
tinha Pixel 1/3 ou Automática volta para Normal. **Queda automática:** a única
que existe é a da IMAGEM Automática (escala do desenho 100 → 85 → 70 → 50 %
pelo fps, abaixo); fora do menu, ela não liga sozinha. As partículas têm um
modo `auto` parecido, que nenhum perfil usa.

## Opção de imagem

Fora do menu desde o MODO (acima); só pelo código e pelos testes. Decisão do
operador sobre o [estudo PX](../ESTUDO-PX-ESTILO.md), 2026-12-14.

- **NORMAL** (padrão): o `Pipeline` sem gancho e com o passe final de
  sempre — o quadro é o mesmo de antes da opção.
- **PIXEL 1/3**: a cena num alvo de 1/3 da resolução do perfil (mais 6% de
  folga em volta), ampliada sem suavização; sem FXAA e sem tilt-shift; os
  feixes ficam. Contra a cintilação da grama recortada, a câmera que desenha
  o alvo anda **em degraus**: posição travada na grade de texels, giro de
  1,5°, inclinação de 1° e altura da vista de 10%, com histerese. O passe
  final leva o alvo à câmera de verdade por uma afim (exata no plano do
  foco), então o movimento na tela continua liso e os texels só trocam de
  conteúdo no degrau; névoa, bruma e feixes reconstroem o mundo com a câmera
  que desenhou o alvo. O HUD é HTML e continua nítido.
- **AUTOMÁTICA** (D-L2 do [RV-D](../revisao/RV-D-desempenho.md)): o DPR do
  perfil com teto no `devicePixelRatio` da tela, e a escala de render
  (`pipeline.setScale`) em degraus 100 → 85 → 70 → 50%: desce um degrau com
  3 s seguidos de FPS médio abaixo de 45 e sobe com 8 s seguidos a 56 ou
  mais; entre os dois fica onde está. Se subir e cair de volta em menos de
  12 s, a próxima subida espera o dobro (até 64 s). O botão mostra a escala
  do momento (`AUTOMÁTICA · 85%`). Não troca ALTA/MÉDIA/BAIXA nem a grama.

Protótipo do [estudo ESTILO2](../ESTUDO-ESTILO2.md) atrás de `?estilo2=`
(`xbr`, `pintura` ou `normal`; [`estilo2.ts`](../../web/src/estilo2.ts)): sem o
parâmetro o módulo nem é criado e o quadro é o de sempre. A aquarela e o
chão pintado do estudo foram descartados pelo operador e o código saiu; o
xBR é a base do modo Artístico.

**Pintura** (AC11a, [`estilo_pintura.ts`](../../web/src/estilo_pintura.ts);
[estudo](../ESTUDO-ARTISTICO.md)): o xBR com um passe a mais no alvo de 1/3,
entre a cena e a ampliação. Contorno primeiro: no salto de profundidade (lado
da frente) e de valor (fora da grama baixa) o texel fica o original e ganha
uma linha no tom mais fundo do material; dentro, Kuwahara de 4 quadrantes só
com texels da mesma superfície; a criatura (perto do foco, cor pouco
saturada) fica sem mancha nem paleta, com silhueta. Cada texel cai num
material (chão, copa pela altura sobre o foco, tronco, água, cinza, destaque
para fruto, flor e fogo) e o valor em degraus escolhe o tom da rampa própria
dele (`PALETA`; sem rosa: o teste confere); o longe vai em 3 faixas
verde-azuladas com o brilho da bruma do jogo (a bruma lisa do passe final
sai). Os números vêm de
`&pinta=raio,tons,frio,quente,longe,borda,paleta` (padrão
`2,6,0.2,0.25,0.5,0.75,1`; vazio = padrão) e trocam na hora por
`__GALAPAGO__.estilo2.pintura.ajustar({...})` (o raio só ao recarregar). Um
desenho a mais, 2 triângulos.

Comparar no aparelho: `?perf=1` mostra o FPS médio, o 1% pior, o p95 e o p99
do quadro, o DPR e a resolução do alvo (`w×h`) e, se o navegador tiver
`EXT_disjoint_timer_query_webgl2`, os ms de GPU por passe (sombra, cena,
meio, final; [`cronometro_gpu.ts`](../../web/src/cronometro_gpu.ts)); trocar a
IMAGEM (`__GALAPAGO__.imagem.aplicar`) com o medidor aberto e esperar uns 5 s por opção.

## Trabalho que o quadro não faz

Regra das otimizações: a imagem e as mecânicas ficam iguais; sai só trabalho
que não aparece. Conferido desenhando o mesmo quadro com e sem a mudança
(comparação byte a byte) onde dá. Cada uma tem a sua chave em
[`otim.ts`](../../web/src/otim.ts) (`__GALAPAGO__.otim`): desligada, volta o
caminho antigo no mesmo build.

- **Sombra:** objeto cuja sombra não alcança o volume da câmera (varrido no
  sentido da luz, com 3 u de folga para o filtro e os feixes) fica fora do mapa
  de sombra daquele quadro — cerca de metade dos desenhos da sombra. O rastro
  para no chão mais baixo que a vista enxerga (L3.1, chave `rastroAteOChao`);
  com a vista fora do chão montado ou o sol rasante, vai até o fundo da câmera
  da sombra. Com o sol (ou a sombra) em intensidade 0 e os feixes sem ler o
  mapa, o passe inteiro é pulado (o mapa velho é multiplicado por zero). A profundidade
  não escreve cor (o three ainda cria o alvo RGBA; a cor é descartada ao sair
  dele) e cada variante de malha tem o seu material de profundidade: o
  three não refaz a escolha do programa (`getProgram`) a cada troca de malha.
- **Sombra da flora por bloco (L3.3, [`sombra_blocos.ts`](../../web/src/sombra_blocos.ts)):**
  cada bloco de 2×2 chunks tem, por malha de flora, uma malha só de
  sombra com as mesmas instâncias, que entra no passe no lugar das originais
  quando elas conferem e as chamadas poupadas pagam os triângulos a mais;
  senão vão as originais. O bloco que muda é remontado depois do passe aos
  pedaços (um chunk de uma malha por passo, orçamento de 1 ms por quadro) e
  só entra completo. O nível de 4×4 é opção (`niveis: 2`), fora do padrão:
  sem duplicar instâncias, poupa poucas chamadas além do 2×2 por muitos
  triângulos a mais. Chave `blocosSombra`.
- **Câmera da sombra na grade de texels (L3.4, [`sombra_encaixe.ts`](../../web/src/sombra_encaixe.ts)) — ligada por decisão do operador (2026-12-15), depois de comparar no aparelho:**
  a câmera da sombra anda até meio texel para uma âncora perto do foco (pula a
  cada ~16 u) cair num canto de texel; andando, a borda das sombras não
  cintila com o passo do foco (a 1x o giro do sol já cintila quase o mesmo).
  Parado muda a fase da grade (acima do aprovado no P2 por pixel); o operador
  julgou a qualidade igual e a sombra um pouco melhor. O cache do L3.5 não depende dela. Chave
  `encaixeTexel`; o operador compara no jogo pelo botão **SOMBRA NA GRADE**.
- **Mapa de sombra guardado e remendo (L3.5, [`sombra_cache.ts`](../../web/src/sombra_cache.ts)) — ligado por decisão do operador (2026-12-15: sem perda de qualidade no aparelho); o botão SOMBRA GUARDADA nasce com 1 px (operador, 2026-12-17; era 0,5 px, a constante `ATRASO_MAX_PX` do módulo segue 0,5):**
  o mapa sem o lobo fica guardado e só o retângulo do lobo é redesenhado,
  enquanto a cena da região, o sol (até 0,5 px de atraso), a vista e o foco
  (parado ao bit: a mola da câmera leva ~10 s para assentar) não mudam; o
  resto vai pelo caminho de antes. De dia a 1x quase não entra (no SwiftShader
  custou mais); o registro detalhado do aparelho diz se compensa. Chave `cacheSombra`; o botão **SOMBRA
  GUARDADA** liga com 0,5 ou 1 px de atraso (`AJUSTE_CACHE`) e o painel debug
  mostra a parte dos quadros que remendou.
- **Sem o teto de 8 quadros (AC6b, [`sombra_teto.ts`](../../web/src/sombra_teto.ts)):**
  o lote 3 redesenhava o mapa guardado a cada ≤ 8 quadros mesmo sem mudança
  (`REMENDOS_MAX = 7`, sem motivo escrito: rede de segurança). A prova
  ([`e2e/sombra_teto.spec.mjs`](../../web/e2e/sombra_teto.spec.mjs), no CI em job próprio por ser lenta no runner, SwiftShader,
  MÉDIA, sem teto) copia o mapa guardado depois de até 18 remendos e o
  compara texel a texel ([`sombra_conferencia.ts`](../../web/src/sombra_conferencia.ts))
  com o redesenho completo do mesmo instante na mesma pose, depois de: sol
  andando, fogo aceso, alastrando e apagado, cratera, aterro, porte do lobo,
  outono com a queda T3 andando e parada, chuva, neve, caminhada pela flora,
  salto com streaming. 0 texels diferentes em ~50–250 mil texels com sombra
  por conferência; o controle (o lobo escondido só no redesenho) acusa a
  diferença. Frutos e o perigo do E4 não projetam sombra; o vento de passagem
  e o pêndulo só entram no material de cor. Padrão: **sem teto**. Opção de
  teste: ⚙ > SOMBRA (TESTE) > **TETO DA SOMBRA** (SEM → 8 → 32 quadros) ou
  `?tetoSombra=8|32|0`; o registro traz `sombra.cache` (teto, redesenhos,
  remendos, inteiros e `motivos`).
- **Sombra presa ao mundo (AC2, [`sombra_tela.ts`](../../web/src/sombra_tela.ts) e [`sombra_cache.ts`](../../web/src/sombra_cache.ts)):**
  com o mapa guardado (L3.5), o foco andando não o derruba mais: o mapa fica
  na pose do redesenho, presa ao mundo, e os receptores e os feixes leem com a
  matriz dela. O redesenho desenha a região que a vista lê com 2 u de folga
  em volta (`FOLGA_MUNDO_U`), sem o corte da vista (a vista vai andar): só o
  corte pelo retângulo, e a assinatura confere quem cai nessa região. A cada
  quadro, a região que o passe de antes desenharia (a lida, cortada pela caixa
  centrada no foco de agora) é levada à pose do mapa; quando chega a menos de
  1 u da borda da região desenhada, **só a faixa que entra** é desenhada (até
  4 retângulos, cada um limpo e desenhado só ali, sem o lobo) e a região
  cresce. Redesenha quando a vista sai do mapa guardado (`borda`) ou da
  profundidade dele, quando as faixas passariam de 60 % da região nova
  (`faixa`: giro ou zoom grandes) e pelos motivos de antes (sol, cena,
  uniforme; o teto de 8 quadros só como opção de teste desde o AC6b). Na vista em que a região lida já passa da
  caixa (a íntima deitada), andando ela sai do mapa guardado e redesenha
  (`borda`), como antes. Prova de imagem (SwiftShader, semente 42, início com árvores e lago,
  540 × 960; o mesmo quadro ligada × desligada, a câmera e a sombra andando
  0,4 u por quadro, faixas desenhadas entre os redesenhos): parado e no
  redesenho, 0 a 1 nível; andando na diagonal, até 46 níveis em ≤ 0,24 % dos
  bytes, pontos soltos na auto-sombra das copas — o caminho de antes muda a
  origem da profundidade (D16) a cada passo e reamostra a borda dela; com a
  origem fixa, ≤ 28 níveis em ≤ 0,09 %, e andando só no plano da luz, ≤ 7
  níveis em ≤ 0,007 %. Mesmo mapa, mesmo texel, mesmo PCF. Chave
  `sombraPresaAoMundo` (pede `cacheSombra`, `tesouraSombra` e
  `corteNaTesoura`); `__GALAPAGO__.cacheSombra.mundo`, `regiao`, `faixas` e
  `texelsFaixas`; etapa `sombra-andando` no TESTE DE GPU.
- **Sombra da faixa nova esmaece (AC13, [`sombra_esmaecer.ts`](../../web/src/sombra_esmaecer.ts); a antiga DECISÃO 16):**
  no sol baixo, a troca de janela fazia a sombra longa das árvores da faixa
  nova surgir de uma vez no meio da tela (e a da faixa que sai sumir). Na
  troca que anda (o boot e o teleporte chegam inteiros), a flora e a casca
  das moitas da beira (R14b) da faixa que entra vão ao passe de sombra com
  uma variante do material de profundidade que descarta parte dos texels
  pela grade de Bayer 4×4 do mapa (`uEsmaecer` de 0 a 1 em ~1 s,
  `ESMAECER.duracaoS`); o filtro da sombra no chão junta os texels. A flora
  e a casca da faixa que sai vão a um grupo de fantasmas só na camada de
  sombra (`CAMADA_SO_SOMBRA`: a cor some na troca, como antes) e se apagam
  no mesmo tempo, depois voltam ao chunk guardado. O chunk que termina depois
  da troca também esmaece; uma troca nova conclui a anterior; a copa que
  troca de material no meio fica com o dela. Fora da transição, os materiais
  de sempre (sem `discard` a mais) e o mapa guardado (P1) como está; no
  ~1 s da transição o mapa é redesenhado a cada quadro (motivo `esmaecer`)
  e no fim mais uma vez. Os blocos de sombra (L3.3) conferem o material: o
  chunk que esmaece vai com os originais. Grama, água, cor e barra não
  mudam. Etapa `sombra-esmaecendo` no TESTE DE GPU e momento SOL BAIXO NA
  TROCA DE FAIXA no TELEPORTE. Aprovado no TG1 ("entra suave"): fixo desde o
  RT1, sem a chave `esmaecerSombra` nem o botão SOMBRA DA FAIXA NOVA.
- **Caixa da sombra pela tela (lote 12, [`caixa_sombra.ts`](../../web/src/caixa_sombra.ts)):**
  a caixa da câmera da sombra sai da pegada da vista no aspecto real da tela,
  em toda a faixa de zoom (cada altura com o pitch dela), com giro livre e
  qualquer sol; o mapa mantém o texel de antes (68/4096 u em x, 92/4096 u em
  y: o mesmo desfoque e o mesmo encaixe em u) e é refeito quando o aspecto
  muda (giro do aparelho, janela). Quem dimensiona é a **vista íntima** (6,
  −32°): a copa de ~20 u acima do foco na borda de baixo da tela fica a ~37 u
  dele, além dos ±34 u de antes. Caixa ALTA: retrato 76,5 × 87,7 u, mapa
  4608 × 3904; paisagem 1,78: 77,6 × 87,7 u, 4672 × 3904 (antes 68 × 92 u,
  4096²). Medido (SwiftShader, campo e mata, zoom 6 e 18,75, 4 giros, 12 h e
  17 h): a folga entre a região lida (topo de quem projeta + a margem de 3 u
  do corte) e a borda foi de −8,3 u (caixa de antes) para −4,4 u — o que
  falta é a margem de 3 u na vista deitada: o topo real cabe. Prova de imagem
  (SwiftShader, mata, 822 × 1678 e 1920 × 1080; parado, girado, sol baixo e
  zoom 6), o mesmo quadro com as chaves do lote 12 desligadas e ligadas: no
  máximo 0,14 % dos pixels mudam, de 6 a 15 níveis (reamostragem do mapa).
  Chave
  `caixaSombraPelaTela` (etapa `sombra-caixa` no TESTE DE GPU);
  `__GALAPAGO__.caixaSombra` e `cacheSombra.folgaCaixa`/`folgaCaixaMin`.
  **Duas faixas de zoom (2026-12-16):** com a vista íntima mais deitada
  (−23° na 6, [criatura](criatura.md)) a caixa única iria a 6720 × 5312
  (35,7 M texels, ~2× o de antes) em todo zoom. Agora a caixa é a da faixa em
  uso (`FAIXAS_SOMBRA`): `longe` (alturas 14 a 18,75, a de partida) 4224 × 3648
  em retrato (15,4 M, −15 % do mapa de antes; paisagem 17,4 M), `perto` (6 a
  15) 6720 × 5312, com folga de 14 a 15 contra o vaivém da pinça. Os **dois
  mapas ficam vivos**: o da outra faixa nasce e é limpo no boot, atrás da tela
  de carregamento (`alocarMapaDaSombra`), e a troca só aponta `shadow.map`
  para o guardado (`mapasGuardados`) e redesenha (`invalidarSombra('caixa')`).
  Antes ela soltava o mapa e o passe alocava ~107 MB no meio da pinça: travadas
  de 150–230 ms de GPU no S24 (0.1.46–0.1.50). Custo: ALTA retrato 107 + 46 MB
  sempre (antes 46 ou 107); girar o aparelho ou trocar de perfil solta o que
  não serve mais. Uma caixa única grande não troca, mas faria todo zoom
  redesenhar 35,7 M texels. A sombra centra no centro da tela
  (`CameraRig.centroTela`), como a conta da caixa supõe.
- **Mapa em 16 bits, cor R8 e fragmento vazio (lote 12):** o mapa do sol
  nasce na `sombra_tela` antes do three (que o reaproveita), igual ao dele
  mas com profundidade `UnsignedShortType` (D16: a câmera da sombra é
  ortográfica, 179 u em 65 536 degraus = 0,003 u, bem abaixo do `bias` de
  0,07 u) e a cor, que ninguém lê, em R8. ALTA retrato: 36 + 18 MB no lugar
  de 67 + 67 MB (−80 MB; paisagem −79 MB). Os materiais de profundidade de quem não recorta por alfa
  (as variantes do L1.3a e os das árvores) compilam `void main() {}` no
  fragmento; a copa T3 e quem tem `alphaTest`/planos de corte seguem com o
  dele. Chaves `sombraD16` (etapa `sombra-d24`) e `sombraFragmentoVazio`
  (etapa `sombra-frag`).
- **Tesoura da sombra (L5, lote 6):** o mapa 4096² cobre 68 × 92 u, mas só
  um retângulo dele pode ser lido: a caixa da vista entre o chão visto e o
  topo de quem projeta + 3 u, com a folga do filtro (a mesma caixa que o cache
  usa). O passe limpa o mapa inteiro e desenha só nesse retângulo (~20 % do
  mapa; fora dele fica "aceso", e acima do topo nada faz sombra); a malha cuja
  esfera fica inteira fora dele sai do passe. Medido (SwiftShader, 822 × 1678,
  mata fechada): o mesmo quadro byte a byte, metade da área das copas no mapa
  deixa de ser rasterizada e o passe cai ~25–30 % em triângulos (andando: 255
  → 194 mil; redesenho do cache: 318 → 228 mil). O cache confere que a vista
  cabe no retângulo do redesenho. Chaves `tesouraSombra` (o retângulo) e
  `corteNaTesoura` (o corte das malhas); `__GALAPAGO__.cacheSombra.tesoura`
  e `corteSombra.pelaTesoura` dizem o retângulo e quantas saíram.
- **Copa simplificada no mapa de sombra (AC15, [`copa_sombra_simples.ts`](../../web/src/copa_sombra_simples.ts)):**
  no passe de sombra a copa T3 desenha uma forma mais simples, e a cor da
  copa na tela fica a mesma: um ramo em cada 3 (na ordem do asset), maior
  (lado × 3^0,4) e puxado para o centro da copa o tanto que a ponta cresceu,
  com o mesmo pedaço do atlas (o recorte do alfa continua dando a renda); o
  miolo e as cortinas do salgueiro ficam inteiros. A forma sai uma vez por
  copa, ligada à posição da copa da tela (os chunks e os blocos dividem), e
  a troca existe só no passe, antes da gêmea indexada (abaixo). Medido fora
  do jogo (sol a 50°, texel do mapa): a mesma área de sombra (±3 %), o
  contorno com IoU ~0,91 e 44–52 % dos vértices (77 % no salgueiro).
  Aprovada no TG2 e fixa desde o RT2 (sem chave nem botão);
  `__GALAPAGO__.sombraSimples.trocadas` conta as copas trocadas.
- **Sombra indexada (lote 6, [`sombra_indexada.ts`](../../web/src/sombra_indexada.ts)):**
  a flora vem em triângulos soltos; no passe de sombra cada malha sem índice
  desenha uma gêmea indexada só com os atributos que o programa de
  profundidade lê (posição, billboard da T3; os de instância são os mesmos
  objetos), sem repetidos e com os triângulos na mesma ordem. Troncos ficam
  com ~¼ dos vértices e samambaias com ~½; a copa T3 (~94 % únicos) fica
  como está. Medido na mata: o mesmo quadro byte a byte, vértices únicos do
  passe 533 → 359 mil andando e 611 → 404 mil no redesenho do cache. A
  compactação é feita uma vez por geometria de espécie (~0,6 ms cada no
  contêiner). Chave `sombraIndexada`; `__GALAPAGO__.sombraIndexada` conta.
  **Na tela** (decisão 5 do operador, chave `floraIndexadaTela`): a flora
  (`flora:*`) desenha a gêmea com todos os atributos que o programa da tela
  lê (normal e cor incluídas), trocada no `onBeforeRender` da cena e
  devolvida no passe de sombra e no fim do desenho. Indexa só o que repete
  pelo menos 3 % (o billboard da T3 de 6 vira 4). Medido na mata, o mesmo quadro
  byte a byte, vértices únicos da tela 527 → 509 mil: copas −5 a −7 %,
  samambaias −17 %, salgueiro −22 %, galhos caídos −72 %; os troncos (faces
  chapadas, normal por face) não repetem vértice e ficam iguais. Meia
  precisão ou normal empacotada mudaria os valores (não sai byte a byte): fora
  aqui; veio no AC9 (abaixo), e a gêmea guarda o formato compacto.
  A gêmea e a lista de atributos lidos ficam guardadas por geometria e por
  material enquanto os atributos (objetos e versões) e os programas não
  mudam (lote 9): a troca da tela caiu de ~0,25–0,33 para ~0,11–0,17 ms de
  CPU por quadro no contêiner, e o passe de sombra usa o mesmo caminho.
- **Atributos de vértice compactos (AC9, [`atributos_compactos.ts`](../../web/src/atributos_compactos.ts)):**
  a flora (troncos, copas T3 e do estilo, samambaias, F2, caídas) e a grama
  (cartão, cerdas, flor, beira) mandam a posição em f16 (arredondada ao mais
  próximo), a normal em int8, a cor em uint8 linear, o uv e o `aUvT3` em
  uint16 e `aT3`, `aPendulo`, `aFronde` e `aLado` em f16, todos
  normalizados quando inteiros: nenhum shader muda. Bytes por vértice: tronco
  36 → 12, samambaia 52 → 20, copa T3 60 → 24 (salgueiro 72 → 30), caída
  36 → 12, grama 32–44 → 13–19 (−57 a −67 %). Erro: posição ≤ 0,004 u (~0,4
  px na altura padrão, ~1 px físico só no topo das árvores no zoom mais
  perto), cor ≤ 1 nível sRGB em 99,6 % dos canais. Captura headless: imagem
  igual ao olho, nos dois zooms; 49 % dos pixels mudam, 88 % deles em ≤ 4
  níveis (a textura da grama acompanhando o vértice). A instância continua
  no `instanceMatrix` (sobra). Botão ATRIBUTOS COMPACTOS (⚙ › TESTES DA
  VERSÃO, recarrega; `?atributosCompactos=0` volta ao Float32). Sem etapa no
  TESTE DE GPU: a troca refaz as geometrias. Teste:
  [`ac9_atributos_compactos.test.ts`](../../web/tests/ac9_atributos_compactos.test.ts).
  **B53:** a copa T3 (em pé, deitada e a forma simples da sombra) saiu do
  caminho compacto e lê tudo em Float32 (`ATRIBUTOS_COMPACTOS.copaT3`,
  padrão desligado; +3 MB). No S24 havia árvores só com os galhos, que
  sumiram com a chave desligada ([guia da flora](flora.md#folhagem-de-ramos-e-billboards-t3)).
  Botão COPA T3 COMPACTA (ON = o de antes; recarrega).
- **Recorte por chunk (L3.2, [`recorte_chunks.ts`](../../web/src/recorte_chunks.ts)):**
  o chunk cuja caixa (a união do que o three testaria por objeto) fica fora da
  vista sai do percurso da câmera sem o teste de cada filho; o passe de sombra
  vê os chunks todos. Chave `recorteHierarquico`
  (`__GALAPAGO__.recorteChunks.conferir` conta divergências: tem de dar 0).
- **Recorte dos frutos (lote 6, [`frutos_view.ts`](../../web/src/frutos_view.ts)):**
  a malha de frutos de cada chunk era recortada pela esfera do chunk inteiro
  (medido na mata: 1905 frutos desenhados, 46 na vista). No `onBeforeRender`
  da cena, cada camada passa a desenhar só os frutos cuja esfera + 3 u (o
  vento da copa) toca a vista, na ordem do calendário; fruto fora da vista não
  pinta pixel, então o quadro é o mesmo byte a byte. Só sobe os buffers quando
  a seleção muda, e o chunk já escondido pelo recorte de chunks é pulado. Na
  mata o passe principal cai ~10 % em triângulos (259 → 232 mil) e 8
  chamadas. Chave `recorteFrutos`; `__GALAPAGO__.recorteFrutos` conta.
- **Recorte da flora por instância na tela (lote 9b, [`recorte_flora.ts`](../../web/src/recorte_flora.ts)):**
  cada malha `flora:*` (uma por espécie e chunk) desenhava todas as
  instâncias do chunk. No `onBeforeRender` da cena, depois da gêmea indexada,
  a malha cortada pela borda da vista recebe uma geometria própria que divide
  os atributos por vértice e leva cópias compactas da matriz, da cor e do
  `aCurva` só das instâncias cuja esfera com folga toca a vista (na mesma
  ordem), e `count` = escolhidas; o three liga o `instanceMatrix` da
  geometria antes do do objeto, e o objeto fica com os originais e a esfera
  de antes. A folga cobre o que o vértice anda: árvore r + 1,05 s + 0,6 u
  (balanço e brisa; salgueiro + 0,8 s do pêndulo), samambaia e sub-bosque
  2,2 r + 0,6 u (fronde a 0,6 rad, vento, passagem), o resto r + 0,8 u. O
  passe de sombra devolve geometria e `count` na entrada (a sombra vê todas)
  e reaplica o `count` na saída; o `onAfterRender` devolve tudo. Instâncias
  em baldes de 4 u: por quadro só os baldes são testados, e as instâncias só
  nos cortados pela borda; câmera parada não testa; cópia e subida só quando
  a seleção ou a fonte (fogo, estilo) muda. Medido na mata (ALTA, 822 × 1678),
  o mesmo quadro byte a byte (parado, girado, vento forte): triângulos de
  flora enviados na tela 96 → 69 mil (−28 %; zoom × 2: 123 → 101 mil, −18 %);
  o recorte custa ~0,04–0,06 ms de CPU por quadro no contêiner. Chave
  `recorteFloraTela` (etapa `flora-recorte` no TESTE DE GPU);
  `__GALAPAGO__.recorteFlora` conta.
- **Feixes:** leem a matriz e o mapa da sombra depois do passe dela (antes,
  a matriz do quadro anterior desalinhava o feixe da copa com a câmera
  andando).
- **Clears:** o alvo da cena e a tela não têm `clear()` próprio; o fundo da
  cena e o `autoClear` já limpam.
- **Céu:** o domo é o último dos opacos, preso ao fundo da profundidade; só
  pinta onde nada foi desenhado.
- **Escondidos quando não pintam nada:** estrelas de dia, flores fora da
  primavera, casca de relevo sem neve nem lama na janela (depois de compiladas
  uma vez, para não travar quando voltam); fogo, rota e poças sem nada a
  desenhar — a poça vazia também não copia mais o fundo da água. Elas
  compilam no desenho de aquecimento do boot
  ([`malhas_vazias.ts`](../../web/src/malhas_vazias.ts)).
- **Chão vivo:** a superfície anda num passo agregado a cada 1/30 s real (antes,
  4 varreduras da grade por quadro), e a textura só sobe quando um byte muda.
- **Cena e shaders:** matrizes dos chunks montadas uma vez; névoa, clareira de
  terra e espuma de obstáculo só calculam ruído onde o resultado não é zero;
  cores do terreno lidas uma vez por símbolo; rota pontilhada percorrida uma vez.
  A cena e os contêineres dos chunks não recalculam a matriz (`congelarFixo`,
  [`matrizes_fixas.ts`](../../web/src/matrizes_fixas.ts)): antes, ~980 matrizes de
  mundo eram refeitas por quadro; `__GALAPAGO__.conferirMatrizes()` confere (0).
- **Vértice da grama e da flora (L1.12):** o tufo só lê o gradiente da pegada
  onde há pegada; rajadas e sopros vivos vêm juntos no começo do uniforme
  ([`vagas.ts`](../../web/src/sim/vagas.ts)) e o laço para no primeiro vazio;
  a passagem testa um círculo por grupo de 4 amostras (`uPassagemGrupos`, folga
  de 1e-3 u) e pula o grupo que não alcança o vértice. Mesma soma, mesma ordem:
  teste `grama_l112` (laço antigo × novo em float32, `Object.is`).
- **Grama em trechos (L2.1):** cada chunk desenha a grama em até 8 trechos,
  cada um com a caixa real da camada (C7, ver [flora](flora.md)). O trecho é
  um pedaço CONTÍGUO da ordem de antes (balde de 16 u da região, depois o
  semeio linha a linha, cortado na linha 8 do chunk), e todos usam a esfera
  do chunk: as instâncias chegam à GPU na mesma ordem e os empates de
  profundidade (cerda e beira em `DoubleSide`) dão o mesmo pixel. A 1ª
  versão (2×2 sub-baldes de 8 u reordenados) dava 13-17 px de até 7 níveis.
  Medido (SwiftShader, semente 42, mata e dia): 24.096 → 18.167 instâncias
  de grama no quadro (−25%, com o L2.3), 11 → 39 desenhos; 0 px contra o
  3a4d39c em dia, giro, andar, noite e mata. Chaves `subBaldesGrama`
  (desligada: a caixa do chunk; 0 px também) e `caixaRealGrama`. A subida
  dos buffers na montagem (C8, `subirGramaNaMontagem`) fica **[reserva,
  desligada]**: subia todos os trechos da janela (~200 mil instâncias,
  ~14 MB de GPU, contra só os desenhados) e alongava o job de montagem
  (o `andar` saiu com 4.580 px por montagem atrasada); falta medir
  `gramaMs` e memória no aparelho. Teste: `grama_subbaldes`.
- **Estilo da grama por instância (L2.3):** a mancha quente/fria e a
  clareira de terra na base do cartão e da cerda (17 hashes por vértice)
  saem uma vez por instância no preparo do lote
  ([`grama_estilo.ts`](../../web/src/sim/grama_estilo.ts), as contas do
  GLSL em float32; o Worker lê o mesmo `estilo.json`) para o atributo
  `aEstilo`, e as instâncias que a clareira apagava (~6%, tamanho 0) saem do
  lote depois de y, caixas e cortes (C7). Uma GPU que contraia em FMA pode
  discordar em ~0,3% das instâncias de dentro das clareiras (tufo fixo a mais
  ou a menos) e em ≤0,03 do quente (P3). Chave `estiloPorInstancia`
  (desligada: o shader recalcula). Teste: `grama_estilo`.
- **Pré-passe de profundidade do carpete (L2.2):** cada malha de cartão tem
  uma gêmea (`renderOrder` −2, mesma geometria e buffer, mesmo recorte) com o
  clone do material: o MESMO vértice, `invariant gl_Position`, só o teste de
  alfa e sem cor. O cartão pinta depois em `EqualDepth`, sem gravar
  profundidade: o chão e as camadas de cartão escondidas não são mais
  sombreados (SwiftShader: quadro −30 a −35%, 0 px). Risco no aparelho: um
  driver que não respeite o `invariant` abre furos pontilhados no carpete; aí
  vale a reserva `gramaAntesDoChao` (grama a −1 e chão em `LessDepth`, 0 px,
  desligada). Chave `prepasseCartoes` **ligada por padrão desde
  2026-12-16**: no aparelho (0.1.38, TESTE DE GPU parado na mata) o
  pré-passe poupou 14,9 ms do quadro medido (−22 %, os 8 blocos de 3 a
  21 ms) — a grama é limitada por fragmento também no celular, ao contrário
  do que se supunha; o operador não viu furos. Etapa `grama-sem-prepasse`
  no TESTE DE GPU. Teste: `grama_prepasse`.
- **Pré-passe de profundidade das copas T3 (AC1):** a mesma exceção na
  folhagem recortada ([`copa_t3_view.ts`](../../web/src/copa_t3_view.ts),
  `comPrepasseT3` e `gemeaDePrepasseT3`). Cada malha de copa ganha uma gêmea
  filha (`renderOrder` −2, nome `prepasse:flora:…`, fora de quem varre a
  flora) que lê da copa NA HORA a geometria (a da qualidade, a indexada da
  tela e a compacta do recorte por instância), o `count` cortado, os buffers
  de instância e a esfera. O material é o clone da copa: o MESMO vértice
  (vento, brisa, pêndulo do salgueiro, curva, queda, billboard) com
  `invariant gl_Position`, e o fragmento da copa cortado logo depois do
  `alphatest_fragment` — antes dele ficam os dois `discard` (dither da
  oclusão e recorte do atlas com o mesmo `t3Lod`). A copa pinta depois em
  `EqualDepth` sem gravar profundidade; a sombra (material próprio) não muda.
  Na BAIXA (copa do estilo) a gêmea fica invisível. SwiftShader, mesmo quadro
  parado na ALTA (720 × 1280) e na MÉDIA: 0 bytes de diferença com e sem,
  +10 chamadas na vista. Chave `prepasseCopasT3` (ligada; desligada: o de
  antes). Etapa `copas-sem-prepasse` no TESTE DE GPU. Teste: `copa_t3_prepasse`.
- **Espessura mínima da lâmina (AC3):** a cerda que ficaria com menos de
  1 px de largura na tela (a ponta sempre; a lâmina inteira de perfil ou no
  zoom afastado) serrilha e pisca andando. Depois do `project_vertex`
  ([`grama_view.ts`](../../web/src/grama_view.ts), `comLaminaMinima`), cada
  vértice de lado mede a meia-largura em pixels (atributo `aLado`, na
  perpendicular ao eixo da lâmina na tela) e empurra o `gl_Position` o que
  falta até 1 px: contínuo no zoom, sem degrau. A ponta virou dois vértices
  no mesmo ponto, que se abrem até 1 px; para não engordar, a cor puxa para
  a média do gramado na fração que a lâmina de verdade não cobre (largura
  original ÷ desenhada, dividida no fragmento). O cartão e o pré-passe dele
  não mudam. Chave `laminaMinima` (ligada); desligada, o índice volta a
  usar uma ponta só (a 2ª nem é lida) e a imagem é a de antes. Etapa
  `grama-sem-lamina-minima` no TESTE DE GPU. Teste: `grama_lamina_minima`;
  prints em [`docs/estudos/ac3`](../estudos/ac3/).
- **Cartão ajustado ao contorno (AC7):** o cartão do carpete era o quadrado
  inteiro da textura, e 56 % dele é alfa 0 (o fino de reserva: 65 %); a
  grama tem de 14 a 24 camadas por pixel, então o pixel vazio rasterizado e
  descartado pelo alfa (no pré-passe e no passe de cor) é a maior parte do
  custo. O `CARTAO_CONTORNO`
  ([`grama_textura.ts`](../../web/src/grama_textura.ts)) é um quadrilátero
  gerado offline por `contornoDoCartao`: o casco do alfa acima do corte
  (0,3, o `alphaTest`) no filtro bilinear dos mips 0..4 (cadeia em caixa),
  1,5 texel de margem e simplificado por fora sem sair do quadrado. Ele
  ocupa 74 % do quadrado (o casco exato: 69 %; um octógono: 72 %, não paga
  os vértices a mais), com os mesmos 4 vértices e 2 triângulos por plano. A
  geometria (`geometriaCartao`) tem as duas formas no mesmo buffer e
  `comCartaoAjustado` escolhe a faixa do índice a cada desenho, no cartão e
  na gêmea do pré-passe (nada sobe à GPU na troca). O vento do cartão passou
  a crescer em linha com `uv.y` (antes `uv.y²`) e o fator de altura da
  passagem vale no topo: no quadrado (`uv.y` só 0 ou 1) é a conta de antes,
  bit a bit; no contorno é a forma que o quadrado já desenhava. A passagem do
  lobo é lida em cada vértice, então só o cartão empurrado pelo lobo pode
  mudar um pixel. Do mip 5 em diante (o cartão em ≤ 4 px, ou visto de
  lado) o alfa médio pode passar do corte fora do contorno. SwiftShader, ALTA
  720 × 1280, quadro parado, ligada × desligada (controle desligada ×
  desligada: 0 px): com o shader do jogo, 51 % dos pixels da grama mudam
  1–3 níveis (arredondamento da interpolação e o hash por fragmento; média
  74,13 × 74,15), sem desenho diferente; na máscara de cobertura (cartão
  branco, resto escondido) mudam 0,4 % de longe e 0,03 % de perto, e o que
  some são lascas de 1 px na borda do gramado (cartão de lado no mip alto),
  não lâmina ([prints](../estudos/ac7/)). Chave `cartaoAjustado` (ligada;
  desligada: o quadrado de antes). Etapa `grama-sem-cartao-ajustado` no TESTE
  DE GPU; botão CARTÃO AJUSTADO. Teste: `ac7_cartao_ajustado`.
- **Cartão ajustado nas copas T3 (AC7b):** o cartão de ramo era o triângulo
  inteiro da célula (79 % vazio) e o billboard do miolo e da capa o quadrado
  inteiro (64 % vazio). A oficina (`contornosT3` em
  [`tools/flora/t3.mjs`](../../tools/flora/t3.mjs)) grava no `flora_t3.json`
  (`contornos`) um polígono convexo por célula de ramo e de tufo: o casco do
  alfa que o `RECORTE` da copa deixa passar (mips 0..4 do atlas inteiro, em
  caixa, bilinear, no corte do lod mais alto em que o nível pesa), 1,5 texel de
  margem, recortado pela forma de antes e simplificado por fora. O jogo
  (`ajustarCartoesT3` em [`copa_t3_view.ts`](../../web/src/copa_t3_view.ts),
  chamado em `flora_detalhada` ao montar a copa) troca cada cartão pelo
  polígono em leque: o ramo por baricêntrica do triângulo de antes (posição,
  normal, cor, pêndulo), o billboard no mesmo centro com o canto e o uv novos.
  Teto pela área poupada por vértice a mais (a flora vai indexada à tela e à
  sombra, então n vértices e n − 2 triângulos): ramo 4 vértices e 2
  triângulos (era 3 e 1), 79 % da área; tufo 6 e 4 (era 4 e 2), 84 % (uma
  célula fica no quadrado). Os passos seguintes (ramo 5: 67 %; tufo 7: 79 %)
  poupam menos de 0,04 u² por vértice e não entraram. Triângulos das copas
  no pacote: 28 040 → 53 548 (1,9×). A gêmea do pré-passe (AC1) e a sombra
  leem a mesma geometria. Chave `cartaoAjustadoCopas` (**desligada** desde o
  AC7c, 0.1.153: no S24 o contorno não poupou nada medível e quase dobrava o
  passe de sombra das copas), trocada só
  por `definirCartaoAjustadoCopas` (troca ao vivo; as duas formas ficam
  guardadas). Etapa `copa-com-cartao-ajustado` no TESTE DE GPU (até a
  0.1.152, `copa-sem-cartao-ajustado`); botão
  CARTÃO AJUSTADO NAS COPAS. Testes: `tools/flora/t3_contorno` (o polígono
  cobre todo alfa acima do corte numa grade 2× mais fina, área, teto),
  `ac7b_copa_contorno` e `sombra_t3_rendada` (na janela da mata, a copa na
  sombra vai de 262 005 a 487 662 triângulos, e a troca ao vivo volta aos
  262 005). SwiftShader, semente 42, desligada × ligada
  ([prints](../estudos/ac7b/)): a copa é a mesma ao olho (a cor e a normal do
  ramo saem por baricêntrica: 0,4 % de longe e 0,7 % de perto dos pixels
  mudam mais de 16 níveis); somem pontinhos na borda da sombra das copas,
  onde o mapa de sombra lê o atlas no mip 5 ou acima (entrar com o mip 5
  levaria o tufo de 84 % para 94 % da área). Triângulos do quadro: 405 k →
  498 k de longe, 306 k → 384 k de perto.
- **Ordem dos opacos (AC8):** [`ordem_opacos.ts`](../../web/src/ordem_opacos.ts),
  gancho de uma linha no `Pipeline.render`. O three ordena os opacos por
  grupo, `renderOrder`, **id do material** (não por programa), variante e
  distância (perto → longe); a troca de programa só se poupa quando materiais
  do mesmo programa nascem seguidos. O AC8 mantém essa ordem e, depois dela,
  parte cada trecho de forma estável: quem grava profundidade **sem
  `discard`** (classe 0: chão, sub-bosque, samambaias, taboa, arbustos,
  frutos, lobo, tufos e flores) vai à frente de quem grava **com `discard`**
  (classe 1: troncos, rochas e galhos com o dither da oclusão, beira,
  casca do relevo). O `discard` é lido no fragmento compilado, com os `#if`
  resolvidos (os trechos do three trazem `discard` atrás de `#ifdef`). Quem
  não grava profundidade (classe 2: a cor dos pré-passes em `EqualDepth`, a
  gêmea sem cor) não sai do lugar e fecha o trecho: num empate exato de
  profundidade a ordem decide o pixel, e o SwiftShader mostrou a cor dos
  cartões empatando com os tufos e a da copa com os troncos (10–64 bytes por
  quadro quando a cor do pré-passe mudava de lugar). `renderOrder` (pré-passes
  −2, reserva −1, água, céu), transparentes, sombra e sentido da
  profundidade não mudam. Na prática o chão **já vinha primeiro** (o material
  dele é o de id mais baixo no `renderOrder` 0); o que muda é a vegetação sem
  `discard` passar à frente de troncos, rochas, galhos, beira e relevo no
  trecho entre a cor dos cartões e a das copas. CPU: um passe linear depois
  do `sort` do three (Node, 300 itens: sort 34 µs, partição +0–14 µs), as
  mesmas trocas de programa e chamadas no SwiftShader. Chave `ordemOpacos`
  (ligada: 0 bytes no SwiftShader; desligada: a ordem do three). Etapa
  `opacos-sem-ordem` no TESTE DE GPU. Teste: `ordem_opacos`.
- **Água analítica:** a câmera anti-oclusão, o chão do corpo, da rota e dos
  marcadores e os respingos só chamam `aguaFixaEm` onde o teto do nível
  (`tetoNivelAguaEm`, só as caixas dos blocos do rio) passa do chão — menos de 5%
  das amostras da câmera no teste. A rota guarda a altura de cada pontinho (janela e
  edições iguais); correnteza e cada pata lembram o último ponto.
- **Por quadro, sem refazer:** fogo apagado não monta o ambiente nem sobe
  buffers de chama; o estado do relógio sai uma vez; só o céu põe o sol no
  foco; obstáculos da água achatados por janela e os 12 mais perto só com o
  ponto mudando; poças de janela seca não refazem a malha vazia; respingos
  sem gota não preenchem; a cobertura de copa das partículas usa grade de
  4 u; a casca sai da varredura do splat assim que sabe que aparece; os
  marcadores do corpo só leem o chão quando algum aparece. Testes:
  `agua_teto`, `matrizes_fixas`, `quadro_cpu` (mesmo número da conta antiga).
- **Montagem dos chunks novos:** o Worker da pré-construção gera os chunks do
  mapa, a margem d'água e a lâmina de lago/rio de cada chunk novo
  ([`margem_chunk.ts`](../../web/src/sim/mapa/margem_chunk.ts)) e o plano da
  flora ([`flora_plano.ts`](../../web/src/sim/flora_plano.ts): matrizes e cores
  por malha, mais os anéis na água) e devolve os buffers por transferência; o
  coordenador repassa tudo isso (inclusive a flora) ao `cena.preparar` e o
  quadro só monta malhas. O Worker recebe uma vez só o resumo do asset da flora
  (nomes das malhas e triângulos), não o asset. Selo novo depois do pedido,
  ou resumo ainda não enviado: o chunk planeja no quadro, como antes. Cada chunk sobe em oito
  etapas (relevo, margem, malha, lâmina d'água, flora, plantio e malhas da
  grama, POIs), uma por
  passo de ~5 ms, e a fase `dados` (Mundo, Superfície, água, preparo) também
  respeita o orçamento do quadro. O que ela tinha de caro — o banhado, o
  chão médio de cada célula, o rio/lago fixo e os bolsões — vem pronto do
  Worker ([`estatico_janela.ts`](../../web/src/sim/mapa/estatico_janela.ts),
  M-L6); com selo novo depois do pedido, a água é refeita no quadro. Medido
  no Chromium com a CPU 4× mais lenta: fase `dados` de 81–393 ms para
  29–48 ms, maior quadro do preparo de ~330 ms para ≤ 40 ms. Os chunks
  refeitos pela cratera também vêm do Worker ([mundo](mundo.md)): maior
  quadro depois do tiro de 200–520 ms para 17–33 ms. A paridade é testada: as malhas feitas com os
  dados do Worker são iguais às feitas na thread principal (a lâmina, também
  à função antiga; as instâncias da flora, também ao `Matrix4.compose`). Medir com `?debug=1` e os registros `GALAPAGO_TAREFA`.
- **Diagonal** (M-L10): andando na diagonal, a troca em x e z juntos
  (`[16, 16]`) também vem pronta do Worker — o shift fica pendente, o
  preparo passa a mirar a janela diagonal e a troca é de ponteiros. Medido
  no Chromium com a CPU 4× mais lenta, da diagonal exata e fora dela, a 6 e
  a 12 células/s: nenhuma troca pelo caminho síncrono (antes do M-L7, 7,2 s
  num quadro). Teste no `coordenador_janela`.
- **Quadro da troca** (M-L8): as copas das partículas da janela nova vêm
  do Worker (`copasDaJanela`, com o chão visível já nos selos do pedido) e
  o fogo da janela é montado na fase `dados` (`construir.extras`); na troca
  ficam só a cópia da sobreposição do fogo e a entrega das copas. Selo novo
  depois do pedido: a troca calcula como antes. Medido no Chromium com a
  CPU 4× mais lenta (caminhada de 30 s): etapa `copas` da troca de 12–33 ms
  (um caso de 240–280 ms: o `aguaFixaEm` das copas com a hidrografia fria
  na thread principal) para 3,5–9 ms; quadro da troca de 19–63 ms para
  10–36 ms.
- **Fila por chunk** (L4, `OTIM.filaPorChunk`): o que o Worker devolve e o
  que a cena monta fica guardado por chunk; mudar o alvo não joga fora nem
  dado de chunk nem chunk montado. Um pedido de janela em voo por vez (até 3
  chunks contíguos; o Worker guarda os 3 últimos pares mapa/vegetação e não
  os gera de novo); a resposta chegando, o próximo pedido sai na hora, para a
  próxima janela (W1) e a seguinte pela trajetória (W2, `preverSequencia`).
  Ordem por prazo (`OTIM.dadosW2Antes`): dados de W1, os chunks que a troca
  para W1 exige até o instante dela, os dados de W2 sozinhos, os chunks que a
  troca para W2 exige, e o resto pela urgência (W1 e a atual antes de W2).
  Um quadro sem passo de física não conta como parado (só 10 seguidos), e a
  janela que deixa de ser alvo fica até 60 quadros. A urgência é o tempo até a tela: a pegada da câmera no chão
  (`pegadaDaCamera` no `main`: os cantos da vista em `focus.y` e 3 u abaixo,
  +4 células, estendida para o sol pelo alcance da sombra das copas, até 32)
  andando com o corpo. A troca exige os dados da janela e os chunks que
  cruzam a pegada +8 células; os outros terminam depois e entram na tela
  inteiros. Chunk da janela atual na pegada e não montado é montado no quadro,
  um por quadro (`GALAPAGO_CHUNK_SINC`); o síncrono da janela inteira só sem
  os dados da janela pendente. Troca fatiada (`OTIM.trocaFatiada`): as copas
  das partículas, a URL e o `GALAPAGO_JANELA` nos quadros seguintes, um por
  quadro (o fogo troca no próprio `trocarJanela`, abaixo). A
  grama de um chunk sai da região do pedido dele (1 a 3 chunks): posição,
  altura, giro e estilo são por célula do mundo e saem iguais; só o
  espelhamento de cada cartão (`grama_lote.ts`, paridade do índice na região)
  pode mudar quando o chunk é refeito, sempre fora da tela.
  Testes: `fila_por_chunk`, `cena_por_chunk` (o de antes segue em
  `coordenador_janela`). **Voltar ao caminho de antes** pede desligar
  `filaPorChunk`, `herancaRapida` e `superficieNoWorker`, e ainda ficam sem
  chave a validade dos dados de água/flora por chunk (`selosAlcancamChunk`) e
  o Worker com 3 pares, copiando o mapa (revisão da gerência, 2026-12-15).
- **Herança e Superfície leves** (lote 4): a herança da troca
  (`herdarSobreposicao`) vai pelo caminho barato com o mesmo resultado, bit
  a bit (`OTIM.herancaRapida`): a textura da superfície copiada por linha
  (ela é sempre os bytes dos floats), a umidade de fora só na faixa nova, a
  água e o fogo por linha com a máscara do rio/mar, a película típica por
  seleção. O fogo troca no próprio `trocarJanela` (o quadro lê a grade dele
  pelo índice local junto com a água e a `Mundo` novas); só as copas das
  partículas, de mundo, podem chegar um quadro depois. A exposição, a lama e
  o piso da `Superficie` vêm do Worker (`OTIM.superficieNoWorker`,
  `superficieEstaticaDaJanela`); selo novo depois do pedido, a conta de
  sempre. No Node: herança 3,5–4,6 → 1,1–1,2 ms, construtor da `Superficie`
  2,2–2,6 → 0,2 ms. Teste: `heranca_rapida.test`.
- **Memória do Worker** (M-L4): entre pedidos, o Worker guarda os chunks do
  mapa (até 100, ~0,9 MB; sai o mais antigo) e o campo de relevo sem
  edições da última janela (~0,1 MB), em
  [`janela.ts`](../../web/src/sim/mapa/janela.ts) (`MemoriaJanela`); os
  vértices do campo que a janela nova repete são copiados, e as regiões da
  grama e da margem leem os mesmos chunks. O que sai para a thread principal
  é cópia. O cache de bacias da hidrografia, ao passar de 256, solta a mais
  antiga (antes esvaziava inteiro). Teto de memória do Worker além do de
  antes: ~1 MB. Medido: mapa por troca de 74–103 ms para 15–24 ms (Node);
  Worker por troca, mediana de ~275 ms para ~196 ms (Chromium, CPU 4×,
  caminhada de 30 s a 6 células/s). Teste: `memoria_worker` (cada preparo de
  uma caminhada com a memória = o preparo do zero).
- **Boot** (M-L3): o mesmo preparo, dos 25 chunks, num Worker
  ([`preparo_boot.ts`](../../web/src/preparo_boot.ts)) que depois fica como
  o do streaming; a thread principal gera mapa, `Mundo`, superfície, água e
  fogo ao mesmo tempo e monta as malhas em fatias. O primeiro desenho
  (programas e upload da janela) roda ainda atrás da tela de carregamento.
  Medido no Chromium com a CPU 4× mais lenta: boot de 9,1–9,5 s para
  6,0–6,4 s, maior tarefa de 5,6–5,9 s para 1,5–1,8 s (o mapa da janela na
  thread principal). Dividir a janela entre 2 ou 3 Workers ficou mais lento
  (cada um refaz o mapa e as bacias frias). `GALAPAGO_BOOT` mostra as etapas.
  A paridade é testada (`boot_worker`: a cena do boot com os dados do Worker
  é a do boot síncrono, malha a malha).

- **CPU do quadro na ALTA** (lote 7, chaves em [`otim.ts`](../../web/src/otim.ts)):
  o fogo da janela (`prep_extras`) pelo caminho barato, valor a valor o mesmo
  (`fogoRapido`, Node 3,5 → 0,6 ms; teste `fogo_rapido`); a montagem do chunk
  em 10 jobs (região | relevo, malha | casca: `jobsMenores`); o orçamento de
  5 ms com previsão — a etapa ou o job seguinte só começa se a média móvel
  dele cabe no que resta (`orcamentoPrevisto`; antes o quadro levava 5 ms +
  um job inteiro); a pegada da câmera também com o plano a 15 u acima do foco
  (`pegadaAlta`: a árvore de um chunk além da borda de baixo aparecia antes do
  chunk montar). O chunk do último recurso conta em `prep_ultimo` no registro
  (antes somava em `prep_passo`). Na abertura: o desenho do boot sobe a
  janela inteira à GPU, sem os recortes pela vista e com as malhas vazias
  aparecendo só nele ([`aquecer_boot`](../../web/src/aquecer_boot.ts),
  `aquecerJanelaInteira`; medido no SwiftShader: o 1º quadro do jogo subia
  200 buffers, 2,2 MB e um programa, o 2º mais 60 → 0 buffers e 0 programas;
  sobra a criação de alvos de render do pipeline nos dois primeiros
  quadros), e a herança da troca roda uma vez sobre cópias descartáveis
  ([`aquecer_troca`](../../web/src/aquecer_troca.ts), `aquecerTroca`; a
  primeira troca não paga o código frio; teste `aquecer_troca`: o estado só é
  lido).
  **Programas antes do jogo (AC18;** registro de caminhada da 0.1.169:
  quadros de ~0,55 s e 0,17 s com programa novo, 68 → 71 e 74 → 75**):** o
  desenho de aquecimento compila tudo o que o jogo vai usar, medido no
  Chromium (e2e [`carregamento_sem_engasgo`](../../web/e2e/carregamento_sem_engasgo.spec.mjs):
  nenhuma chave de programa nova depois dele numa troca com esmaecer, na
  tempestade e à noite). (1) O three desenha a sombra antes de montar as
  luzes do quadro: no 1º desenho de uma cena os programas de profundidade
  compilavam com 0 luzes e todos de novo no quadro seguinte — agora
  `Pipeline.prepararLuzes` monta as luzes antes. (2) Dois desenhos: no
  segundo, a sombra vai com as gêmeas indexadas (`sombra_indexada`), outra
  chave. (3) [`aquecer_programas`](../../web/src/aquecer_programas.ts): os
  módulos registram o que nasce depois — a flora monta uma instância
  degenerada de cada combinação de material e sombra de todos os tipos
  (`SistemaFlora.montarAquecimento`, `TIPOS_FLORA`; material novo da flora
  entra sozinho) e a casca das moitas, numa cópia normal e noutra vestida
  com o esmaecer da sombra (AC13; antes compilava na 1ª troca); objeto fora
  disso usa `registrarAquecimento`. (4) A microfauna, o cenário vivo e a
  pintura das pegadas nascem no boot; o aquecimento mostra também pontos,
  linhas e o que está sob um grupo escondido (vagalumes, marcador do
  destino) e cobre a cena de cima. (5) O chunk montado escondido compila o
  material que ainda não tem programa ao terminar (`Pipeline.compilarFaltantes`,
  `__GALAPAGO__.aquecerProgramas`), não no desenho da troca.
  **Simulação de corrida sem desenho**
  ([`bench/corrida_cpu`](../../web/bench/corrida_cpu.test.ts), fora do CI:
  `GALAPAGO_CORRIDA=1 tools/bench.sh bench/corrida_cpu.test.ts`): cena e fila
  de verdade, flora do disco (T3 com atlas falso), o Worker com latência fixa
  em quadros e a pegada de um `CameraRig` em retrato; corridas (leste, sul,
  diagonal, gesto adiantando a câmera, giro, zoom 8/25, Worker lento e
  atrasado). Imprime quadro máximo, CPU por fase e por job, adiamentos,
  último recurso e os chunk-quadros que a tela mostra sem montar.
  `GALAPAGO_OTIM_OFF=chave,…` compara com a chave desligada.
- **Abertura e montagem sem caminho frio** (lote 8, chaves em [`otim.ts`](../../web/src/otim.ts)):
  a "trava de 1,15 s" da abertura era, em boa parte, medida: o carimbo do rAF
  do 1º quadro é o do quadro agendado durante a última tarefa do boot (no
  SwiftShader, 6–7 s antes do callback), e o intervalo seguinte somava o fim
  do boot (desenho de aquecimento e leitura de pixel), atrás da tela. Agora a
  tela sai no começo do 2º quadro (`telaAteSegundoQuadro`); os quadros de
  antes vão para `abertura` no registro (trabalho, intervalo depois, long
  tasks, `atraso_raf_q1_ms`, `espera_gpu_q1_ms` — a GPU esperada por 1 pixel
  atrás da tela — e quando o desvanecer começou) e ficam fora do histograma,
  dos lentos e dos máximos. As geometrias compartilhadas da flora (tronco,
  estilo e copa T3 de cada malha) são feitas no boot, enquanto o Worker
  prepara a janela (`aquecerFlora`, ~25 ms no Node): antes nasciam no job
  `flora` do primeiro chunk de cada espécie (até 4,7 ms no Node por job; teste
  `aquecer_flora`: a mesma cena byte a byte, sem geometria feita no job;
  bench `geometria_fria`). O registro guarda os 10 piores da sessão por
  intervalo, trabalho e fase `preparo`, cada um com o job da montagem que mais
  pesou (`pico_job`: nome, chunk, ms, dados do Worker) e a coleta vista logo
  depois, mais os piores long animation frames (scripts × navegador).
- **Pesos do relevo do Worker** (lote 11, `OTIM.pesosDoWorker`): o pico do
  job `relevo` (60–80 ms no aparelho, `pico_job` com dados do Worker) eram as
  bacias frias da hidrografia na thread principal: os pesos da célula de água
  fixa pedem `pesosHabitat` → `hidroDoRelevo`, e a memória das bacias é por
  thread (o Worker já as tinha). Não era chunk fora do campo da janela (a
  corrida não monta nenhum). O Worker manda os pesos do relevo com a margem
  (`MargemChunk.pesos`, ~4 KB por chunk, transferidos), válidos pela regra
  da margem; o relevo sai igual byte a byte (teste `pesos_worker`, com lago e
  cratera, e sem bacia lida). A corrida sem desenho agora dá ao "Worker" a
  memória da hidrografia dele (`trocarMemoriaHidro`); sem isso o pico não
  aparecia. Node: diagonal da semente 7 em zoom 25, `relevo` 61 → 2,6 ms e
  quadro 62 → 5 ms; o job `relevo` p50 0,7 → 0,2 ms.

**Medir sem o teto de 60 fps.** A página não pode passar da taxa da tela: o
navegador entrega um quadro por atualização (vsync), e isso não se destrava
por código, nem no PWA. Por isso o painel `?debug=1` mostra a linha
`trabalho X ms … potencial N fps` ([`medidor_trabalho.ts`](../../web/src/medidor_trabalho.ts)):
o tempo que cada quadro de fato trabalha e quantos caberiam por segundo sem o
teto. O medidor registra sempre (um `performance.now()` por quadro) e a HUD
mostra `potencial N fps` logo abaixo do fps real. Mede a CPU (lógica + envio
do desenho); com `?debug=1&gpu=1` ou o botão **ESPERAR GPU** espera a GPU
acabar a cada quadro (leitura de 1 pixel), e o número passa a incluir o
desenho — essa espera custa, então só age com o painel aberto e serve para
comparar versões, não para jogar. O painel abre e fecha pelo botão **PAINEL
DEBUG** das opções (guardado em `localStorage`, `galapago-debug` e
`galapago-debug-gpu`); `?debug=1` no link continua abrindo.

### Testes da versão

**Regra (operador, 2026-12-16): todo teste que o operador precisa fazer numa
versão ganha um botão nas configurações** (⚙ > MEDIÇÃO E TESTES), no mesmo
commit que cria o teste — força, liga/desliga ou comparação, com o estado no
rótulo; nunca só um parâmetro na URL. Levar a um lugar ou disparar um
momento vai na seção **TELEPORTE** (R19, [abaixo](#teleporte)). Quando o
operador aprova a entrega, o liga/desliga sai e o valor fica fixo: em TESTES
DA VERSÃO ficam só os de desempenho, as escolhas visuais ainda abertas e as
entregas que ele ainda não viu (2026-12-17). As categorias do ⚙ abrem **sempre
recolhidas**, também ao reabrir na mesma partida, e nada lembra quais
estavam abertas (a chave antiga `galapago-opcoes-abertas` é apagada).

[`testes_versao.ts`](../../web/src/testes_versao.ts) monta o subgrupo
**TESTES DA VERSÃO**. Cada botão troca em tempo real o que a etapa do TESTE
DE GPU troca (chave `OTIM` ou campo do `Pipeline`; o mapa de sombra é
refeito), grava a escolha em `localStorage` e a URL vence a escolha guardada:

| botão | ciclo | testa | URL | `localStorage` |
|---|---|---|---|---|
| NITIDEZ | 0 → 0,4 → 0,6 → 0,8 → **1×** | força do RCAS (AC4) | `?nitidez=` | `galapago-teste-nitidez` |
| FXAA NA ALTA | **LIGADO** / DESLIGADO | FXAA na ALTA em 720p com a nitidez (corte 2 em vez de 1,7; AC4) | `?fxaaAlta=0` | `galapago-teste-fxaa-alta` |
| LÂMINA MÍNIMA | **ON** / OFF | espessura mínima da cerda (`laminaMinima`, AC3) | `?laminaMinima=0` | `galapago-teste-lamina-minima` |
| CARTÃO AJUSTADO | **ON** / OFF | cartão da grama no contorno da lâmina ou no quadrado inteiro (`cartaoAjustado`, AC7) | `?cartaoAjustado=0` | `galapago-teste-cartao-ajustado` |
| CARTÃO AJUSTADO NAS COPAS | ON / **OFF** | ramo e miolo das copas T3 no contorno do desenho ou no triângulo e no quadrado inteiros (`cartaoAjustadoCopas`, AC7b; padrão OFF desde o AC7c); troca ao vivo | `?cartaoAjustadoCopas=1` | `galapago-teste-cartao-ajustado-copas-ac7c` |
| ORDEM DOS OPACOS | **ON** / OFF | `ordemOpacos` (AC8) | `?ordemOpacos=0` | `galapago-teste-ordem-opacos` |
| MEDIUMP | **ON** / OFF | `mediumpFragmento` (AC5); recompila a grama, a copa e o chão no próximo quadro, sem recarregar | `?mediump=0` | `galapago-teste-mediump` |
| ATRIBUTOS COMPACTOS | **ON** / OFF | atributos de vértice da flora e da grama compactos (f16, int8, uint8, uint16) × Float32 (AC9); **recarrega o jogo** | `?atributosCompactos=0` | `galapago-teste-atributos-compactos` |
| COPA T3 COMPACTA | ON / **OFF** | B53: a copa T3 nos atributos compactos (ON, o caminho de antes) × em Float32 (OFF, a correção); só vale com ATRIBUTOS COMPACTOS ligado; **recarrega o jogo** | `?copaT3Compacta=1` | `galapago-teste-copa-t3-compacta-b53` |
| COPA CAÍDA | **50 %** / 70 % | a copa deitada da caída recente com ~50 % das folhas da árvore em pé ou os ~70 % do B49c (`copaCaidaRala`, RT2, [`sim/copa_deitada.ts`](../../web/src/sim/copa_deitada.ts)); troca ao vivo (`definirCopaCaidaRala`) | `?copaCaida=0` | `galapago-teste-copa-caida` |

Os padrões (em negrito) são as "configurações ideais de visual" do operador
(2026-12-17), junto com SOMBRA NA GRADE ON, SOMBRA GUARDADA 1 px e TETO DA
SOMBRA SEM. Com a NITIDEZ em 0 o FXAA da ALTA volta sozinho (o corte é 2 sem nitidez),
qualquer que seja o FXAA NA ALTA. O teto da sombra (AC6b) fica em SOMBRA
(TESTE) > **TETO DA SOMBRA**, com os outros testes da sombra. Ficam só na URL,
por não serem testes de versão: `?debug`, `?gpu`, `semente`/`x`/`z`, `?perf`,
`?calib` e a pintura `?estilo2=` (AC11a encerrado).

**Aplicados no T1b** (resultado dos testes guiados, 2026-12-17; saíram o
botão, a chave e o parâmetro): SOM: AU1b / AU1 (fica a mistura do AU1b; os
volumes da 0.1.119 saíram do `audio.json`), COR DO CAMINHO (fica o creme A,
`#f0e4c2`; os outros tons saíram), CONTORNO DO CAMINHO (sem contorno; o
disco e as cascas escuras saíram do `PathView`), FAIXA DO JUNCO (fica a A,
0,6 · 0,9 u, em `FAIXA_JUNCO`) e SOPRO DO BOTE (fica 1×).

**Aplicados no RT1** (retoques do TG1, 2026-12-18; saíram o botão, a chave
e o parâmetro): SOMBRA DA FAIXA NOVA (fica ESMAECE; a chave `esmaecerSombra`
saiu do `OTIM`), SOMBRA DO ARBUSTO (fica a NOVA, 1,3×), RASTRO NA ÁGUA (fica
o ANTIGO; o R8 e o B45 seguem no shader até o estudo AC16) e MANCHA DE
CONTATO (R14c: a mancha saiu das plantas, da moita da beira, das flores, da
rasteira e dos bichos; fica só nos cogumelos, no A). Teste guiado
`b45d_rt1_retoques` (saiu no RT2).

**Aplicados no RT2** (retoques do TG2, 2026-12-18; saíram o botão, a chave
e o parâmetro): COPA NA SOMBRA (fica a SIMPLES do AC15; a chave
`copaSombraSimplificada` saiu do `OTIM` e a etapa `copas-sombra-de-antes`
do TESTE DE GPU). Saíram os testes guiados `b45d_rt1_retoques` e
`ac15_copa_sombra`; entra `rt2_retoques_tg2` (barra maior e mais alta,
moita da beira com a borda vazada, copa caída a 50 % × 70 % e o tronco da
caída erguido acima do capim).

**AC17** (2026-12-18): entram **REFLEXO** (DE HOJE / SÓ DO CÉU / 16 PASSOS,
`?reflexo=hoje|ceu|16`, padrão DE HOJE), **ÁGUA SEM R8/B45** e **ANÉIS DE
CHUVA** (2 GRADES / 1 GRADE), as duas desligadas — mudança na água só como
opção, o padrão é a água de hoje (operador, 2026-12-18) —
([água](agua.md#ac17-água-mais-leve-como-opções)), o lugar LEVAR À BEIRA DO
LAGO COM ÁRVORES em TELEPORTE e o teste guiado `ac17_reflexo`.

**AG1b** (2026-12-18): entra **CONTORNO NA LINHA D'ÁGUA** (OFF/ON,
`?contornoLinha=1`), desligada — o AG1 como opção isolada
([água](agua.md#ag1b-contorno-na-linha-dágua-como-opção)) —, os lugares LEVAR
À PEDRA MEIO AFUNDADA e LEVAR À PEDRA SUBMERSA e o teste guiado
`ag1b_contorno_linha`.

**Solidificados no R19** (sem botão, sem chave guardada, sem parâmetro na
URL; valor de hoje fixo): CAMINHO POR CIMA, JUNCO DE LONGE (o mip do
`generateMipmap` saiu), SOMBRA DO JUNCO (a chave `OTIM.sombraJunco` fica só
para a etapa `grama-sem-sombra-junco` do TESTE DE GPU), VENTO VISÍVEL,
CENÁRIO VIVO, VAGALUME, BORBOLETA, LIBÉLULA e FLORES (os desenhos de antes
saíram), FLORES NO VENTO (o uniform `uFloresNoVento` fica em 1), FRUTOS NO
CHÃO (o tamanho de antes saiu), PULO AUTOMÁTICO (fica o PULO AUTO de
CONTROLE E CÂMERA), CONTATO (`corpo.contatoNovo` nasce do dado e fica como
régua dos testes da T4), CAÇADORES (o predador genérico do E4 não nasce:
`Perigo.semPredador` fixo), VENTO DO PULO (`VENTO_PULO.r13b` fixo; o R13
fica como régua dos testes) e CAÍDAS (o `'antes'` de `malhasDeCaidos` fica
como régua dos testes).

### Teleporte

Seção própria do ⚙ (**TELEPORTE**, recolhida como as outras, fora de
MEDIÇÃO E TESTES; R19): botões de ação que levam a um ponto para
experimentar ou disparam um momento. Não guardam nada.

| grupo | botão | faz |
|---|---|---|
| LUGARES | LOBO NO RIO COM PEDRA | leva o lobo para o lado da pedra (ou tronco) no rio mais rápido da janela carregada; o rótulo diz qual e a velocidade, ou NADA AQUI (R8) |
| LUGARES | LOBO NO TRONCO NA ÁGUA | o lobo ao lado do tronco caído na água, de preferência no rio mais rápido da janela (B45) |
| LUGARES | LEVAR À PEDRA MEIO AFUNDADA | o lobo ao lado da pedra com a seção na linha d'água bem menor que ela (força 0,2–0,8); o botão diz quanto da altura fica fora d'água (AG1b) |
| LUGARES | LEVAR À PEDRA SUBMERSA | o lobo ao lado da pedra inteira debaixo d'água mais rasa da janela (AG1b) |
| LUGARES | LOBO NADANDO NO RIO · NA ÁGUA PARADA | o lobo vai a um trecho reto de nado (≥ 3 u, fundo ≥ 0,22 u) e nada por ele: no rio (≥ 0,45 u/s) de preferência rio acima; na água parada (≤ 0,08 u/s) (B45, `rotaDeNado`) |
| LUGARES | LEVAR À CAÍDA RECENTE / ANTIGA | põe o animal ao lado da caída do tipo mais perto, na janela carregada; o rótulo diz a distância (ou NENHUMA NA JANELA) (R6) |
| LUGARES | LEVAR À PONTE | põe o animal na cabeceira (no seco) do tronco-ponte mais perto, com o traço ao longo dele; o rótulo diz a distância (B44b) |
| LUGARES | LEVAR A UMA MOITA | leva ela à moita ou ao arbusto mais perto (até 30 m); parada dentro, fica escondida do caçador e da microfauna (R14); o rótulo diz a planta e a distância |
| LUGARES | LEVAR A UMA MOITA DA BEIRA | põe o animal ao lado da moita da beira de rio ou lago mais perto da janela (a 2,2 raios, do lado da câmera), para ver a sombra do sol e a mancha dela; o rótulo diz a distância (ou NENHUMA NA JANELA) (R14b, [arte](arte.md)) |
| LUGARES | LEVAR À ÁGUA COM PEIXES | o raso com peixe mais perto (até 80 m, pela regra do anel da microfauna); ela fica parada no seco a 2,5–4,5 m, fora do susto; o rótulo diz quantos e a distância (B51, [criatura](criatura.md#comida-mínima-e-microfauna-e3d)) |
| LUGARES | LEVAR AO PEIXE NO RIO | o peixe na corrente forte do rio, com junco ou mato alto da beira perto (onde ele se esconde; sem esse, só a corrente forte), mais perto até 120 m; ela fica parada no seco a 2,5 m (B51d, [criatura](criatura.md#comida-mínima-e-microfauna-e3d)) |
| LUGARES | LEVAR AO SAPO NA LAMA | o sapo na margem aberta (lama ou cascalho, sem capim) mais perto (até 80 m); ela fica parada no seco a 3,2 m, do lado oposto à água; o rótulo diz a distância (B51b, [criatura](criatura.md#comida-mínima-e-microfauna-e3d)) |
| LUGARES | LEVAR AOS BICHOS | a célula com pássaro e pelo menos 3 bichos de terra mais perto (até 80 m); ela fica parada no seco a 4 m; o rótulo diz quantos, os pássaros e a distância (R18, [criatura](criatura.md#comida-mínima-e-microfauna-e3d)) |
| LUGARES | CORRER CONTRA ÁRVORE | o lobo a 7 m da árvore mais perto com um corredor livre, correndo num traço que passa por ela (B48) |
| LUGARES | LEVAR A UM SALGUEIRO | põe o animal 3 u ao sul do salgueiro mais perto da janela, para ver as cortinas em pêndulo; o rótulo diz a distância (ou NENHUM NA JANELA) (B50, [água](agua.md#árvore-que-dobra-em-parábola-b50)) |
| LUGARES | LEVAR A UMA ÁRVORE COM FRUTOS | põe o animal 2,5 m atrás da árvore de fruto mais perto (até 80 m), do lado oposto ao da câmera: a copa fica no cone da transparência, com os frutos do galho (CAM1); o rótulo diz a distância (ou NENHUMA PERTO) |
| MOMENTOS | NOITE COM VAGALUMES (22 H) | pula o relógio às 22 h do mesmo dia e põe um enxame de 6 vagalumes em volta dela (somem de dia); o rótulo diz quantos (E3e) |
| MOMENTOS | PRIMAVERA FLORIDA (10 H) | pula ao dia 12 da primavera às 10 h — mais manchas e mais flores — e põe duas borboletas, um esquilo e uma libélula em volta (E3e) |
| MOMENTOS | VIRADA DA ESTAÇÃO | pula o relógio ao meio da próxima virada (dia 3, 12 h; grama, chão e copas a 50 %; AC10, [clima](clima.md)) |
| MOMENTOS | RAJADA FORTE AGORA | solta uma rajada forte 9 m atrás do animal, no rumo do vento; passa por ele em ~2 s (AC12) |
| MOMENTOS | SOPRO DO PULO AGORA | solta o sopro do bote como num pulo de 2,5 m para a frente do olhar, sem pular (R13, [clima](clima.md#vento-visível-ac12)) |
| MOMENTOS | TESTAR SONS | toca cada som do AU1 em sequência, ~1,8 s cada, ao lado do animal ([abaixo](#som-au1)); destrava o som se ainda estiver calado |
| MOMENTOS | SOL BAIXO NA TROCA DE FAIXA | pula o relógio para a primeira hora antes do pôr do sol com o sol abaixo de 10° e leva o animal a 38 células da borda da janela do lado do sol, andando até 20: a janela troca no caminho e a faixa nova entra entre ele e o sol (AC13, [acima](#trabalho-que-o-quadro-não-faz)) |

### Testes guiados

**Regra (operador, 2026-12-17, T1):** toda sessão, ao terminar, prepara no
mesmo commit o teste guiado do que o operador precisa avaliar; o teste sai
dos dados quando o resultado dele chega e é aplicado. Os liga/desliga
continuam em ⚙, e o passo pode repeti-los no cartão.

**Regra (operador, 2026-12-17, T1b):** quem aplica um resultado tira, **no
mesmo commit**, o teste (o arquivo inteiro, ou só os passos aprovados) e o
liga/desliga do que foi aprovado (botão, chave guardada, parâmetro da URL e,
quando contido, o caminho antigo no código): o aprovado fica fixo no valor
escolhido.

**Sessão única (T1b**, operador: "faça todos os testes em sequência, não
separe eles; quando for testar, eles são testados todos juntos para gerar um
único relatório"**).** Seção própria do ⚙ (**TESTES GUIADOS**, recolhida
como as outras) com o resumo dos pendentes da versão ("7 LOTES · 18 PASSOS:
B45b, B49…") e um botão só: **COMEÇAR** percorre todos os passos de todos os
lotes, agrupados por lugar para andar menos (`montarSessao`: primeiro os
que ficam onde ela está, depois um bloco por lugar; passo sem lugar vale o
lugar do passo anterior do mesmo teste). Não há teste avulso por lote.
COMEÇAR fecha o ⚙, leva ao lugar do passo e mostra um **cartão** no canto
de baixo à esquerda: **PASSO n DE N · lote** (✓ se respondido), o título do
lote, o que o botão do lugar disse, o texto do que observar, os botões de
⚙ citados (de qualquer seção; trocam ali mesmo) e RESPONDER (REFAZER, se já
respondido) · REPETIR O LUGAR · AVANÇAR · SAIR; ◂ volta um passo (para
refazer) e ▾ recolhe o cartão (some o texto; ficam as ações). RESPONDER abre
a folha das opções (a recomendada marcada, escolha única ou várias) com o
campo para escrever; SALVAR E AVANÇAR vai ao próximo passo. **SAIR** guarda
onde parou e as respostas (`galapago-guiados-sessao`, pela chave do passo
`lote@versão/id`); o botão vira **CONTINUAR · PASSO n DE N** e retoma ali
(se o passo saiu numa versão nova, no primeiro sem resposta). No fim, **um
resultado só**: **COPIAR RESULTADO** (texto curto para o chat) e **BAIXAR
ARQUIVO** (o mesmo em `.md`, com aparelho, renderizador e data), com o
cabeçalho na **versão em jogo** (`VERSAO`) e um bloco por lote, na ordem dos
dados, com a versão em que o lote foi publicado ao lado — as duas nunca se
confundem (o T1 mostrava a do dado). Passo pulado diz qual era a
recomendada. Copiado ou baixado, todos os lotes da sessão entram em
`galapago-guiados-entregues` (`lote@versão`) e saem dos pendentes —
reescrito numa versão nova, o teste volta.

**Rede de segurança:** durante o teste a criatura não morre (`amparar` em
[`sim/necessidades.ts`](../../web/src/sim/necessidades.ts): vida e trechos
num piso de 15 %, a morte do quadro desfeita); REPETIR O LUGAR põe o animal
no ponto em que o passo o deixou (metros do mundo), dispara o momento de
novo e volta à hora e à estação; nada se move sozinho — o lugar que manda
andar (nado, ponte, corrida) para no começo, e a moita põe o animal no fim
da rota. SAIR guarda o andamento e desliga a rede.

| onde | papel |
|---|---|
| [`testes_guiados.ts`](../../web/src/testes_guiados.ts) | o formato, `validarTeste`, os registros `LUGARES_GUIADOS` e `MOMENTOS_GUIADOS` (os botões do [TELEPORTE](#teleporte); lugar novo = uma linha com o botão que leva até ele), a sessão (`montarSessao`, `passoParaRetomar`), o texto e o `.md` do resultado único |
| [`testes_guiados_view.ts`](../../web/src/testes_guiados_view.ts) | a entrada (COMEÇAR/CONTINUAR), o cartão, a folha e o resumo; os ganchos do `main` (`JogoGuiado`) |
| [`copiar_baixar.ts`](../../web/src/copiar_baixar.ts) | copiar e baixar, também do COPIAR REGISTRO e do GRAVAR DADOS |
| [`dados/testes_guiados/`](../../dados/testes_guiados/) | um arquivo por lote (cópia em `web/src/data/testes_guiados/`, conferida pelo teste das cópias) |

Formato de um teste: `lote`, `titulo`, `versao` (`0.S.P` em que o lote foi
publicado e o teste escrito; não é a versão em jogo) e `passos`; cada passo
tem `id`, opcionalmente `lugar`, `momento`, `hora`, `estacao` (com `dia`,
padrão 12) e `botoes` (ids de botões de qualquer seção de ⚙, ex.:
`sobrevivencia`), mais `texto` (até 420 caracteres), `pergunta` (termina em "?"),
`multipla`, `ultimo` (AC21: o passo recarrega o jogo, como o MAPA DE TESTES, e
vai para o fim da sessão) e `opcoes` (2 a 4, `rotulo`, `descricao`, exatamente uma
`recomendada`). [Testes](../../web/tests/t1_testes_guiados.test.ts): todo
arquivo válido, os botões existem no `#configPanel`, a ordem da sessão, o
retomar, o texto do resultado único, o armazenamento estragado e a rede; e2e
[`testes_guiados.spec.mjs`](../../web/e2e/testes_guiados.spec.mjs): começar,
passo n de N com botão de outra seção, REPETIR, sair, continuar, ◂, um
resultado com dois lotes respondidos, copiar e baixar, nada pendente. Desde
o B53 a sessão é dividida (o corte do Playwright é por teste). Um teste de
ponta a ponta retoma no último passo pelo andamento guardado. Os outros,
um por trecho de 8 passos sobrepostos em 1 (toda fronteira passa pelo
AVANÇAR), retomam no começo do trecho e conferem a chave
(`data-passo`) e o lugar de cada passo, do 4 ao último. A ordem esperada sai
dos JSON pela regra da `montarSessao`.
Capturas a 360×780: [cartão](../estudos/t1b/t1b_cartao.png) e
[resumo](../estudos/t1b/t1b_resumo.png).

### Som (AU1)

O áudio mínimo do [conceito](../conceito/audio.md): sons naturais e
próximos, posicionais, sem música e (por enquanto) sem os sons do caçador e
da interface.

| onde | papel |
|---|---|
| [`sim/som.ts`](../../web/src/sim/som.ts) | a parte pura: passo pelo chão, volume pela distância, mistura do ambiente pela hora e pelo clima, fôlego, dor, água e fogo mais perto, preferências |
| [`audio/motor_som.ts`](../../web/src/audio/motor_som.ts) | Web Audio: camadas em laço, golpes curtos, coaxo sintetizado, `PannerNode` com o ouvinte na câmera |
| [`audio/som_jogo.ts`](../../web/src/audio/som_jogo.ts) | lê o retrato do quadro que o `main` entrega (`quadroDoSom`) e decide o que toca; TESTAR SONS |
| [`audio/som_ui.ts`](../../web/src/audio/som_ui.ts) | ⚙ › SOM, o destrave no primeiro gesto e a pausa com a aba escondida |
| [`dados/audio.json`](../../dados/audio.json) | volumes, distâncias, cortes dentro dos arquivos, limiares do chão |
| [`public/audio/`](../../web/public/audio/) | 15 arquivos Opus/OGG mono (~324 KB); origem e licença CC0 em [`CREDITOS.md`](../../web/public/audio/CREDITOS.md), refeitos por [`tools/audio/preparar.py`](../../tools/audio/preparar.py) |

- **Ouvinte e distância:** a câmera é o ouvinte (dá o lado, com fone); o
  volume cai pela distância da fonte até a **criatura**: cheio até 3 m, depois
  o inverso da distância, calado aos 40 m.
- **Passos (AU1b):** quase calados (volume 0,10; 0,14 correndo) e **no
  compasso da passada**: o `main` entrega a fase (0..1) do clipe de marcha
  que toca (`WolfActor.faseMarcha`, o tempo do clipe no mixer, que já segue
  a velocidade real do corpo) e o passo sai quando ela cruza as `batidas` do
  clipe (`BatidaPassada`): o trote (clipe Gallop) uma vez por ciclo, no
  pouso da dianteira; o andar (Walk) também uma. Parado, no pulo ou no
  ataque, nada. O som é o do chão sob ela (água rasa > neve > lama > pedra >
  folhas > terra/grama, pelos pesos da janela e pela superfície). Animal sem
  clipe cai no passo a cada ~0,55 m andados.
- **Roçar (AU1b):** em **mato alto** o passo vira um roçar leve de folhas (o
  `passo_folhas` lento e abafado, 1,4 kHz, volume 0,20): no sub-bosque (peso
  de mata ≥ 0,45) e no capim alto da beira (água a até 2,5 m). Um **contato**
  do corpo (esbarrão na árvore, empurrão, pulo automático do R7) dá um roçar
  (0,28), no máximo um a cada 0,4 s.
- **Criatura:** comer toca a cada mordida;
  beber, golinhos enquanto bebe; respiração cansada depois de ~4 s de
  corrida (e com o sono quase no fim); ganido quando a vida cai de uma vez
  ou ela leva golpe; dormindo, a respiração lenta e abafada. Comer, beber,
  sono e dor só com a SOBREVIVÊNCIA ligada (`Sobrevivencia.sinaisSom`).
- **Ambiente:** vento pela força do clima (mais forte, mais alto e agudo);
  chuva pela chuva líquida; a água mais perto (busca em anéis a cada 0,5 s,
  até 24 m) toca o rio no ponto dela, e o lago (sem correnteza) é o mesmo
  som abafado e mais baixo; pássaros com luz, calando na chuva e na
  ventania; insetos à noite; sapos sintetizados à noite perto da água; o
  fogo queimando mais perto, mais alto com mais células.
- **Volumes (AU1b → antes, AU1):** passo 0,10 ← 0,5 e correndo 0,14 ← 0,8;
  comer 0,30 ← 0,6; beber 0,22 ← 0,45; respiração 0,20 ← 0,4; dormir
  0,12 ← 0,22; ganido 0,35 ← 0,65; pássaros 0,20 ← 0,4; insetos 0,18 ← 0,35;
  sapos 0,15 ← 0,3. Vento, chuva, água e fogo não mudaram. Aprovado no teste
  guiado (2026-12-17); no T1b saíram o botão SOM: AU1b / AU1 e o bloco `au1`
  com os volumes de antes.
- **Controles:** ⚙ › SOM: **SOM: ON/OFF** e **VOLUME** (padrão ON, 70 %),
  guardados em `galapago-som-ligado` e `galapago-som-volume`. Nada sai antes
  do primeiro toque, clique ou tecla (regra de autoplay); com a aba
  escondida o contexto suspende.
- **Carga:** os arquivos baixam um por vez 1,5 s depois que a tela de
  abertura sai; o service worker os trata como sob demanda (fora do
  precache obrigatório). Camada calada por 3 s para de tocar.
- `__GALAPAGO__.som()` (debug) dá o estado: contexto, decodificados, bytes,
  camadas tocando, golpes, último passo e o custo médio do quadro.

### Teste de GPU

**TESTE DE GPU** (MEDIÇÃO E TESTES; [`teste_gpu.ts`](../../web/src/teste_gpu.ts)
lógica pura, [`teste_gpu_jogo.ts`](../../web/src/teste_gpu_jogo.ts) etapas e
botão) mede quanto cada etapa do desenho custa no aparelho, onde não há
`EXT_disjoint_timer_query_webgl2`. Leva ~1 min (até 8 s esperando a cena
parar + 25 itens de 0,8 s de aquecimento e 2,2 s de medida, no mínimo 8 e 24
quadros).

- **Jogo parado:** espera não haver troca de janela nem preparo pendente e o
  lobo sem rota (começa assim mesmo depois de 8 s; `estavel` diz qual foi).
  Daí em diante o quadro é do teste: sem passo do corpo, streaming, relógio,
  clima nem câmera; só o estilo do quadro é refeito com o mesmo relógio.
- **Medida:** o caminho do ESPERAR GPU — do início do `pipeline.render` até a
  leitura de 1 pixel voltar (envio na CPU + desenho na GPU, com a GPU vazia
  antes), mediana por item. Sem a vsync no meio: dá ms, não 60/30 fps. A
  sombra é redesenhada inteira a cada quadro (como explorando), menos na
  etapa "sombra guardada".
- **Sequência (lote 6, chave `testeGpuIntercalado`, ligada):** uma
  referência longa e, para cada etapa, 8 blocos curtos em ABBA (referência,
  etapa, etapa, referência…; 2 quadros descartados + 6 medidos por bloco). A
  etapa é comparada só com as referências dos blocos dela, vizinhas no tempo:
  a deriva do clock da GPU (o regulador baixa o clock quando a carga cai) e o
  aquecimento caem igual dos dois lados. A coluna **faixa** dá a menor e a
  maior diferença bloco a bloco: larga ou cruzando o zero = ruído. Numa
  simulação com regulador (custos 15/5/0/2/10/3 ms), a sequência antiga mediu
  12,1/3,2/−0,35/1,7/8,2/2,0 e a intercalada 15,3/5,0/0,0/2,0/10,3/3,0.
  Desligada: a de antes (referência, metade das etapas, referência, a outra
  metade, referência; a diferença contra a referência interpolada).
- **Programas prontos antes de medir (AC17):** depois de cada quadro do teste
  o jogo pergunta se todo programa da cena terminou de compilar
  (`programasProntos`: `isReady` do three, pelo KHR_parallel_shader_compile;
  sem a extensão a compilação para o próprio quadro). O aquecimento de cada
  item (etapa ou referência, em todo bloco) só conta quadros com tudo pronto;
  um quadro medido com programa ainda compilando sai e o item volta a
  aquecer. Programa que não fica pronto em 6 s (`prontoMaxMs`) é medido assim
  mesmo, com aviso em `erros`; programa que não ligou sai em
  `programas_quebrados` no registro. No 1º TESTE DE GPU da 0.1.169 quatro
  etapas da água mediram a água inteira. Teste:
  [`ac17_teste_gpu_aquecer`](../../web/tests/ac17_teste_gpu_aquecer.test.ts).
- **Etapas (ALTA):** passe da sombra do sol (`shadowMap.autoUpdate`), mapa de
  sombra na densidade do 2048, mapa na densidade do 3072 (AC14), caixa de antes (68 × 92 u, 4096²), sombra em
  24 bits, sombra sem o fragmento vazio (as três do lote 12: negativa = quanto
  a novidade poupa; a do fragmento compila o programa de antes no 1º bloco,
  descartado), sombra de uma faixa esmaecendo (AC13, `sombra-esmaecendo`: a
  flora e a casca das moitas da fileira de chunks do meio com a variante do
  esmaecer a 0,5; positiva = quanto o quadro custa a mais no ~1 s de cada
  troca; a variante compila no 1º bloco, descartado), sombra guardada (P1, parado), sombra andando sem a presa ao
  mundo (AC2: nos blocos dela e nas referências deles, a câmera e a sombra
  andam 0,1 u por quadro num vaivém de 6 u na diagonal, sem o redesenho
  forçado; negativa = quanto a presa ao mundo poupa andando), sombra sem P1/P2, sombra sem
  o lote 6 (tesoura, corte e índice; negativa = quanto eles poupam), grama,
  grama sem o pré-passe dos cartões (`prepasseCartoes` desligado no bloco:
  negativa = o pré-passe poupa; até 0.1.38 a etapa era `grama-prepasse`, que
  LIGAVA o pré-passe, e positiva = poupava), grama sem a espessura mínima
  da lâmina (AC3, `laminaMinima` desligada no bloco: negativa = quanto ela
  custa), grama com o cartão quadrado (AC7, `cartaoAjustado` desligado no
  bloco; nenhum programa novo: negativa = quanto o contorno poupa), copas
  (folhas), copas sem o pré-passe (`prepasseCopasT3` desligado no bloco:
  negativa = o pré-passe das copas poupa), copas com o cartão ajustado
  (AC7c, `copa-com-cartao-ajustado`: `cartaoAjustadoCopas` ligado no bloco;
  nenhum programa novo, as duas formas guardadas: positiva = quanto o
  contorno custa), copas fora do mapa
  de sombra (AC14: a cor fica; `copas` − esta = a copa na cor; a copa
  simplificada do AC15 é fixa desde o RT2), copas sem o
  vento por árvore no vértice (AC14, `copaVentoNoVertice` desligada no bloco,
  cor e pré-passe: desde o B50c, o que sobrou do vento no vértice: a leitura
  do campo e os pesos), o vento das árvores parado (B50c,
  `arvores-campo-parado`: `campoVentoArvores` desligada no bloco, o campo
  de [`sim/vento_arvores`](../../web/src/sim/vento_arvores.ts) congela;
  negativa = o custo dele na CPU e a subida da textura), copas com 1
  amostra de sombra (AC14, `copaSombraCincoAmostras` desligada no bloco; as
  duas chaves de medição em
  [`flora_sombra_medicao.ts`](../../web/src/flora_sombra_medicao.ts) nascem
  ligadas, o jogo de hoje), opacos sem a ordem do AC8
  (`ordemOpacos` desligado no bloco: negativa = a ordem poupa), grama, copa e
  chão sem o `mediump` no fragmento (AC5, `mediumpFragmento` desligado no
  bloco; o programa todo `highp` compila no 1º bloco, descartado: negativa =
  quanto o `mediump` poupa), flora inteira, flora sem o recorte por instância,
  troncos e galhos das árvores (AC14: o teto de um LOD do tronco), água (lagos, rios, poças), luz da água (refração,
  reflexo, cáusticas), chão e relevo, céu, feixes e tilt-shift (o passe em
  meia resolução), névoa e bruma do passe final, nitidez do passe final (AC4:
  sem o RCAS e com o FXAA de volta; negativa = a troca poupa), partículas e respingos,
  microfauna (B51c: esconde as 4 chamadas `microfauna-*`, com o peixe e o sapo 3D;
  positiva = quanto ela custa), cenário vivo (E3e: esconde os 5 objetos `cenario-*`; positiva = quanto ele custa),
  lobo, as seis do AC20 ([estudo da visibilidade](../estudos/visibilidade/README.md),
  [`visibilidade_etapas.ts`](../../web/src/visibilidade_etapas.ts); só no bloco
  delas, nada fica ligado; negativa = quanto a proposta pouparia): grama só
  com as instâncias na vista (`vis-grama-recorte`), grama da frente para trás
  em cada malha (`vis-grama-frente`), plantas, tufos, moitas e o pré-passe das
  copas antes do pré-passe da grama (`vis-opacos-antes-da-grama`, só
  `renderOrder`), e troncos, plantas baixas e chão fora do mapa de sombra
  (`vis-sombra-sem-troncos` e `vis-sombra-sem-plantas`, tetos; `vis-sombra-sem-chao`),
  a pintura do modo Artístico (só com `?estilo2=pintura`: tira o passe
  dela; o final lê o último alvo pintado), resolução 1,5× e 1× (custo por
  pixel × por geometria). Só `visible`,
  uniforms, mapa de sombra, chaves OTIM e `setDpr`: nenhum programa novo além
  do fragmento de antes e do pré-passe (compilados no 1º bloco, descartado).
  Fora: o passe final em si (não dá para tirar sem quebrar a imagem), o FXAA
  sozinho (a 2× já fica desligado; a 720p ele volta na etapa da nitidez), a copa T3 × a do estilo (troca de material) e o
  passe de sombra por objeto.
- **Restauração:** cada etapa devolve o seu desfazer; a base (OTIM, dpr, mapa
  e caixa da sombra, `autoUpdate`, bruma) é guardada no início e conferida no fim. Fim normal,
  cancelar (o botão vira CANCELAR TESTE), fechar o painel, tocar outra opção,
  app em segundo plano, contexto perdido ou erro passam pelo mesmo caminho.
- **Censo de visibilidade (AC20):** [`visibilidade.ts`](../../web/src/visibilidade.ts)
  conta, no quadro parado, os fragmentos pintados e escondidos por categoria
  (estêncil, num alvo próprio), as instâncias fora da vista e da tesoura da
  sombra e o que cada categoria muda no mapa de sombra
  (`__GALAPAGO__.visibilidade`: `tela`, `instancias`, `sombra`, `variante`).
  Fora do CI: `node bench/visibilidade_censo.mjs` (em `web/`, depois do
  build) roda nas estações do mapa de testes, no dia limpo das 10 h.
- **Resultado:** tabela no painel (etapa desligada, ms, diferença, % do
  quadro), frases ("copas: custa X ms de Y (Z%)") e `teste_gpu` no COPIAR
  REGISTRO / GRAVAR DADOS, com versão, build, qualidade, buffer e
  `dispositivo`. Uma etapa sem custo medível (diferença ≤ 0,05 ms ou negativa)
  é ruído.
- **Prova:** `tests/teste_gpu.test.ts` (sequência, restauração, interrupção,
  erro, cálculo) e `e2e/teste_gpu.spec.mjs` (SwiftShader, relógio virtual:
  cancelar pelo botão e o teste inteiro, estado igual e o quadro parado de
  depois igual ao de antes, 0 bytes de diferença). No SwiftShader os números
  não valem para o aparelho.

### Mapa de testes

**MAPA DE TESTES (≈5 MIN)** (MEDIÇÃO E TESTES, AC21;
[`sim/mapa_testes.ts`](../../web/src/sim/mapa_testes.ts) roteiro e contas,
[`mapa_testes_view.ts`](../../web/src/mapa_testes_view.ts) quem roda,
estações em [`dados/mapa_testes.json`](../../dados/mapa_testes.json)) mede o
jogo sempre no mesmo lugar, hora e clima, para comparar versões; o TESTE DE
GPU sozinho depende de onde o animal está.

- **Mundo de ensaio:** o botão grava o save como sempre (vida e edições),
  guarda na aba o endereço de volta e recarrega com `?ensaio=1`. Ali o boot usa
  a semente do JSON (20261130, a do mundo padrão), sem a tela de abertura, sem
  ler a vida nem as edições guardadas, e o armazenamento não grava nem apaga
  nada (`armazenamento.ts`, ligado já na carga do módulo). A configuração de
  teste é fixa (`lerConfigTeste` → `leitorDoEnsaio`, que não devolve nenhuma
  escolha guardada; [teste](../../web/tests/testes_versao.test.ts): toda chave
  de TESTES DA VERSÃO, as novas também, passa por ele, e nenhum módulo de
  `web/src` lê preferência nova fora da lista pensada para o ensaio): SUB-BOSQUE 3× (`sub_bosque` do JSON, a mata
  do conceito) e as outras chaves de TESTES DA VERSÃO e SOMBRA (TESTE) no padrão
  do código, sem ler as do jogador (na volta vale a dele); a qualidade é a do
  jogador. Também ficam no padrão o modo, o ESPERAR GPU, o painel de debug
  (só a URL o liga), a calib e as escolhas visuais (`lerEscolhaDoJogador`:
  caminho só destino, destaque do maduro, tom e estilo da barra,
  sobrevivência, relógio e dieta, habilidades e o medidor `?perf`; as do
  jogador vão em `configuracao.escolhas_ignoradas`). Tudo vai em `configuracao` no resultado. Se o
  boot do ensaio falhar, a tela de erro tem VOLTAR AO SEU JOGO. Vida protegida,
  relógio a 1×, câmera automática desligada, animal sem autonomia. No fim,
  no CANCELAR E VOLTAR ou com o app no fundo, o resultado vai para a aba
  (`sessionStorage`) e o jogo recarrega o endereço de volta, que abre o save
  do jogador.
- **Estações** (escolhidas uma vez com os localizadores do TELEPORTE a partir
  do começo da semente, câmera em yaw 0, e fixadas em metros do mundo): meio
  da mata (sub-bosque e moitas), campo florido (o pedaço de 16 m com mais
  flores e sem árvore), beira do lago com árvores (reflexo), salgueiro e rio
  com pedra (na janela seguinte). Cada uma em 4 climas forçados, na primavera
  (dia 14): dia limpo 10 h, sol baixo com neblina 7 h e noite 23 h; a
  tempestade 15 h (`molha`) vem de todas as estações no fim, depois do percurso
  e das etapas, para as poças e o chão molhado não pesarem em medida seca.
- **Para e anda:** em cada estação e clima, aquecimento de 2 s e 30 quadros
  no mínimo, até a janela pronta e os programas compilados (AC17/AC18; teto de
  20 s, `sem_pronto` no resultado), quadros descartados; o relógio volta à
  hora e mede 6 s e 60 quadros. Depois o **percurso**: da mata, andando 6 s,
  trotando pelo campo até o salgueiro e correndo com pulos (um a cada 1,5 s,
  o sopro na vegetação) até o rio, cruzando a troca de janela de x 16. Por
  fim as **etapas do TESTE DE GPU** uma vez, na mata de dia limpo (as mesmas
  de `etapasDoJogo`: etapa nova entra sozinha). Previsto: ~3,5 min de
  estações e percurso mais ~1–2 min de etapas.
- **Medida:** o intervalo entre quadros do jogo (o quadro inteiro, como o
  registro) — média, p50, p95, p99, pior e fração acima de 17 e 34 ms — por
  estação × clima, por trecho e no percurso inteiro; `agua_no_chao` no começo
  de cada medição (cheia, umidade do chão no animal, chuva na água: a água
  acumula com o tempo real, e a tempestade que chega mais molhada aparece); a soma dos passes da GPU
  onde há `EXT_disjoint_timer_query`, sem as 4 primeiras amostras de cada
  medição (a consulta chega atrasada: ainda são do aquecimento); `mais_pesada` é a de maior p50.
- **Resultado:** `mapa_testes` no COPIAR REGISTRO e o botão COPIAR RESULTADO
  DO MAPA em MEDIÇÃO E TESTES, com versão, build, SHA (`version.json` do CI),
  qualidade, DPR, buffer, `configuracao` (qualidade, sub-bosque, nitidez,
  reflexo, cada liga/desliga e a sombra de teste), `dispositivo`, as medidas, o percurso (trechos,
  trocas de janela, pulos, distância) e `etapas` (o `teste_gpu` da estação).
- **Prova:** `tests/mapa_testes.test.ts` (dados, roteiro, repetição, contas,
  fases) e `e2e/mapa_testes.spec.mjs` (roteiro curto duas vezes: o JSON, o
  armazenamento igual na chegada ao ensaio e na volta, o jogador no mesmo
  lugar e as mesmas posições, climas e horas nas duas rodadas).

## Versão do jogo

Versão alfa **`0.S.P`** (operador, 2026-12-15), sempre no canto superior
esquerdo da HUD (`v0.1.7`, logo abaixo de GALÁPAGO), no topo do painel de
opções (ao lado de OPÇÕES, sem abrir categoria), na tela de abertura, no registro (`versao` em COPIAR REGISTRO /
GRAVAR DADOS, junto de `build`) e na primeira linha do painel de debug.
Calculada no build por [`build/versao.ts`](../../web/build/versao.ts):

- **S** (série, mudança grande) vem de [`web/versao.json`](../../web/versao.json).
- **P** (correções e incrementos) = `patchInicial` de `web/versao.json` +
  commits que tocam o que entra no build (`web/` menos `FORA_DO_BUILD`:
  testes, e2e, bench e configs de teste) desde o último commit que mudou
  `web/versao.json`. Commit só de docs, roadmap, ferramentas ou teste não
  muda o número: o jogo publicado é o mesmo; merge de integração também não
  conta. `patchInicial` é o marco que impede o número de voltar quando a
  contagem muda; zera ao subir a série. Sem zeros à
  esquerda (`0.1.7`, `0.1.42`); P acima de 999 **falha o build**, pedindo
  subir a série.
- **Subir a série** é decisão do operador: trocar `"serie"` em
  `web/versao.json` (com `"patchInicial": 0`) e publicar; esse commit vira `0.S.0`.
- Servidor de dev, fora do git ou clone raso sem o commit da série:
  `0.S.dev`. O CI faz checkout com o histórico inteiro (`fetch-depth: 0`) e
  falha se o build sair `.dev`.
- O build grava `dist/version.json` com `{"versao"}`; o carimbo do CI soma
  `sha`, `run` e `ref`. `tools/estado.sh --ci` mostra a versão que o site serve.
- **Atualização disponível:** o build publicado lê `version.json` (sem cache)
  5 s depois de abrir, a cada 10 min e ao voltar ao app; se o site serve uma
  versão mais nova, o canto mostra `v0.1.7 · nova 0.1.8` (laranja) e as
  opções ganham **ATUALIZAR PARA 0.1.8** logo abaixo do título, que recarrega (a navegação vem da
  rede, então abre a versão nova).

Toda ENTREGA ao operador cita a versão publicada
([protocolo](../PROTOCOLO-AGENTES.md#relatar)).

## PWA e publicação

O [service worker](../../web/public/sw.js) guarda os arquivos **por conteúdo**
(C-L4). O [build](../../web/build/service_worker.ts) grava no `sw.js` o hash
(SHA-256) de cada arquivo do site; o cache `galapago-web-arquivos` é um só e
persiste entre versões, com chave `arquivo?v=<hash>` (os bundles já têm hash
no nome). Uma versão nova baixa **só os arquivos cujo hash mudou**, confere
cada corpo pelo hash e, ao assumir, apaga o que não é dela. Medido no
Chromium (build real, deploy que muda só o código): **0,69 MB** crus
(0,25 MB gzip) contra 18,1 MB do SW anterior; o primeiro deploy depois do
anterior também reaproveita o cache antigo quando o hash confere (1,3 MB).
- A página pede dados e modelo com `?v=<hash>` (`src/arquivos.ts`; o mapa
  vem do build em `__GALAPAGO_ARQUIVOS__`): cada versão recebe os bytes
  dela, e a aba antiga nunca lê o dado da nova.
- **Sob demanda** (`SOB_DEMANDA` no build): o que só uma qualidade usa
  (a copa T3 e o atlas na alta e na média; as copas em cartões,
  `flora_estilo_copas.json`, na baixa) não entra no precache obrigatório. A página pede
  quando precisa e o SW guarda a cópia conferida; numa versão nova, ela é
  atualizada junto só se o aparelho já a usava. Cada qualidade baixa só
  a sua copa.
- O three vai num chunk próprio (`assets/three-*.js`, ~160 KB gzip), que não
  muda entre deploys do jogo.
- Navegação: rede primeiro (ao reabrir com rede, abre a versão publicada);
  sem rede, o `index.html` da versão do SW, que conversa com os arquivos
  dela. Corpo que não confere com o hash (o `Lobo.glb` vazio que o Pages
  serviu em 2026-12-13) não entra no cache.
- O SW não toca no `localStorage`: o save atravessa a troca de versão.
- O GLSL não é minificado no build: o ganho (~17 KB gzip) não paga o risco
  de um shader quebrar só no aparelho.

O `e2e/pwa.spec.mjs` prova instalação, atualização só do que mudou (conta
os pedidos ao servidor), a aba antiga sem mistura, a migração do cache
antigo, o offline e o save.
A versão nova do SW só assume depois que as abas antigas fecham; a partida
em curso não recarrega à força. **Atualizar no celular:** fechar o app (tirar
dos recentes) e abrir de novo com rede — a navegação vem da rede, então a
versão publicada abre já nessa vez. O push em `main` dispara
[o workflow](../../.github/workflows/web.yml): `tools/testes.sh`, Playwright,
carimbo de SHA em `version.json` e GitHub Pages. Conferir
`tools/estado.sh --ci`: **publicado** significa que o site serve aquele SHA,
não apenas CI verde. Consulta que falha sai como "desconhecido", também no
`--resumo`, e o script termina com código 1. Falha: `node tools/ci-log.mjs <run_id>`.

[`tools/flora/`](../../tools/flora/) gera os assets de vegetação; consulte o
[guia da flora](flora.md). As decisões de design pendentes não estão nestes
guias; consulte o [roadmap](../ROADMAP.md).
