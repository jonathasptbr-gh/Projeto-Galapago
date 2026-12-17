# Estudo WEB — o que a web oferece para a parte gráfica, e o que usamos

> Pedido pelo operador em 2026-12-15: "pesquisa profunda das capacidades,
> técnicas e ferramentas que temos à disposição no ambiente web para
> desempenho, eficiência, técnicas de renderização… estou achando que estamos
> desperdiçando ou deixando de usar ferramentas eficientes". Estudo só de
> leitura: nenhum comportamento do jogo mudou. Código auditado em `main`
> 520ed2d (three 0.187.0). Fontes conferidas em 2026-12-15, com link no fim;
> o que é dedução minha está marcado **(dedução)**.

## Resposta curta

1. **Não estamos usando ferramenta ruim.** WebGL2 + `WebGLRenderer` é hoje o
   caminho certo no Chrome Android. O three diz que o `WebGPURenderer`
   continua experimental e que o `WebGLRenderer` segue como a escolha
   recomendada para quem só usa WebGL2. Num quadro limitado pela GPU, o WebGPU
   **não deixa vértice nem pixel mais barato**: no mesmo aparelho, os dois
   caminhos chegam ao mesmo driver da Adreno. O que ele traria (culling por
   compute, desenho indireto) depende de multi-draw-indirect, que está em 0 %
   das Adreno 7xx, e exige reescrever em TSL todos os 58 `onBeforeCompile`
   de 17 arquivos. Agora não compensa.
2. **O que fica na mesa é técnica de GPU de ladrilhos (Adreno), não API.**
   Os itens são: profundidade de 16 bits e fragmento vazio na sombra; ordem de
   desenho que deixe o LRZ e o early-Z trabalharem; atributos de vértice
   quantizados (hoje é tudo `Float32`, inclusive a cor); `mediump` no
   fragmento; e o vento por vértice mais leve. Nenhum deles exige WebGPU.
3. **Uma leitura dos nossos números precisa de ajuste.** No aparelho, a
   resolução 1× poupa 32 % do quadro com ¼ dos pixels. Então **~43 % do
   tempo da GPU escala com a resolução**: pixel e também o número de bins,
   porque na Adreno cada bin redesenha os triângulos que o tocam. A conta
   `0,32 ÷ 0,75 = 0,43` é minha. A mata não é "só geometria": a grama
   recortada, com 14–24 fragmentos por pixel ([RV-D](revisao/RV-D-desempenho.md)),
   continua um alvo tão bom quanto os triângulos.
4. **Medir antes de decidir**: o aparelho tem dados que só ele dá: o backend
   do WebGL, as extensões, o WebGPU, e se a tela vai a 60 ou 120 Hz com o
   dedo na tela. A seção [Capacidades](#capacidades-proposta-para-o-registro)
   propõe como colher isso.

## 1. O que a web oferece hoje (dezembro de 2026)

### Como o Chrome Android desenha o nosso WebGL

- **ANGLE sobre o GLES da Qualcomm, não sobre Vulkan.** No código do
  Chromium (`gl_switches.cc`, `main`), o ANGLE-Vulkan padrão está desligado e
  só aceita a Adreno 630 entre as Qualcomm. A Adreno 750 cai no driver GLES
  nativo. Confirmar no aparelho pela string do `WEBGL_debug_renderer_info`.
- **Sem cronômetro de GPU no WebGL.** A lista de bugs do Chrome só liga
  `EXT_disjoint_timer_query_webgl2` com isolamento de site, com exceção
  explícita do Android, e desliga timestamps na Qualcomm Android. O
  isolamento cross-origin **não** muda isso. O web3dsurvey vê a extensão em
  0,48 % dos Androids. O nosso TESTE DE GPU, que espera por `readPixels`, é
  a ferramenta certa.
- **Teto de 60 Hz na thread principal.** `kThrottleMainFrameTo60Hz` está
  ligado por padrão no Android (`cc/base/features.cc`). Fontes de terceiros
  dizem que quadros guiados por toque escapam do teto (120 Hz arrastando o
  dedo) e que um `OffscreenCanvas` com rAF num Worker também escapa. Para nós
  (dedução): a meta já é 60, mas se o jogo sobe a 120 enquanto o dedo arrasta,
  o ritmo dos quadros oscila e o aparelho esquenta. Medir os intervalos do rAF
  com e sem toque.
- **Contexto do canvas.** Com `antialias: true`, o Chrome faz o MSAA do canvas
  no ladrilho e o resolve de graça (`EXT_multisampled_render_to_texture`).
  Mas nós desenhamos a cena num alvo próprio, onde o MSAA do WebGL2 é
  renderbuffer + `blitFramebuffer`, o caminho caro em GPU de ladrilhos (a Arm
  mede ~8× a banda). A `WEBGL_multisampled_render_to_texture` que o three
  procura **não existe no Chrome** (é do navegador da Oculus). Conclusão:
  manter `antialias: false` e `msaa = 0`, como hoje. `preserveDrawingBuffer:
  true` custaria uma cópia por quadro e `desynchronized` não ajuda um jogo
  limitado pela GPU.

### Extensões WebGL2 no Android (web3dsurvey, % dos Androids)

| extensão | Android | o que nos dá |
|---|---:|---|
| `WEBGL_multi_draw` | 96 % | várias chamadas numa só (o `BatchedMesh` usa). No ANGLE-GLES vira laço de chamadas nativas: poupa CPU (JS, IPC, validação), não GPU |
| `WEBGL_draw_instanced_base_vertex_base_instance` (e a multi) | 0,06 % | indisponível: não dá para várias chamadas instanciadas lerem fatias de um buffer de instâncias só |
| `KHR_parallel_shader_compile` | 0,27 % | quase nunca no Android: o `compileAsync` do three vira síncrono. O aquecimento no boot que já fazemos é o caminho certo |
| `WEBGL_compressed_texture_astc` / `_etc` | 99,8 % / 99,9 % | texturas comprimidas (KTX2/Basis → ASTC 4×4 ou ETC2) |
| `EXT_clip_control` | 64 % | profundidade invertida do three (precisão, não velocidade) |
| `OVR_multiview2` | 5,9 % | não serve (VR) |
| `EXT_color_buffer_float` / `_half_float` | 99,9 % / 87 % | alvos em ponto flutuante |
| `EXT_disjoint_timer_query_webgl2` | 0,48 % | bloqueada no Android por política |

### Melhores práticas da Adreno (Qualcomm, publicado em 2026-09-22) que nos tocam

- **Binning:** o compilador tira do vertex shader uma versão só de posição para
  o passe de binning. Depois, cada bin roda o vertex shader inteiro dos
  triângulos que o tocam. O vértice paga **pelo menos 2 vezes**, e o triângulo
  que cruza vários bins é rasterizado em cada um. A Qualcomm pede "pelo menos
  4 pixels por triângulo" e LOD. Resolução menor = menos bins.
- **LRZ e early-Z:** `discard` e alpha-to-coverage desligam a **escrita** do
  LRZ só naquela chamada (o teste continua) e desligam o early-Z. Mudar o
  sentido do teste de profundidade desliga o LRZ até o próximo clear. Na A7xx
  há "feedback" de LRZ no passe de render (Mesa/freedreno), então a perda é
  menor. Regra prática: opacos sem `discard` primeiro, recortados depois, um
  sentido de profundidade só.
- **Passe só de profundidade** (o nosso mapa de sombra): fragmento **vazio** e
  cor mascarada ligam o Fast-Z, com o dobro da taxa de Z. Formato de
  profundidade: D16 é o melhor se a precisão aguenta, depois D24S8, depois D32.
- **Passes:** poucos passes; `invalidateFramebuffer` no que não será lido;
  `clear` no lugar de carregar da memória.
- **`mediump` no fragmento:** "até 2× o desempenho e a eficiência" na Adreno.
- **Pré-passe de profundidade:** a Arm desaconselha em geral (dobra o
  vértice). A exceção clássica é folhagem recortada com fragmento caro, que é
  o caso da nossa grama (dedução).
- **Occlusion queries:** 3 quadros de atraso e custo que cresce com os bins.
  O `WebGLRenderer` do three não tem. Com câmera ortográfica de cima, quase
  nada oculta um chunk inteiro: não servem.

### WebGPU no Chrome Android

- **Disponível:** desde o Chrome 121 (jan/2024) para Qualcomm e ARM no
  Android 12+, sobre Vulkan. A lista de bloqueio atual libera a Qualcomm sem
  checar a versão do driver e bloqueia a Samsung Xclipse (Exynos). O
  web3dsurvey vê o WebGPU em 75 % dos Androids.
- **Recursos na Adreno 7xx:** `timestamp-query` 100 % (quantizado a 100 µs),
  `subgroups` 99 %, `shader-f16` 98 %, ASTC 100 %, `maxStorageBuffersPerShaderStage`
  ≥ 10. **Multi-draw-indirect: 0 %** (atrás de flag). O Chrome 146 trouxe
  `TRANSIENT_ATTACHMENT` (alvos que vivem só no ladrilho).
- **Desempenho medido por terceiros:** a orientação do próprio Chrome diz que,
  para malhas instanciadas iguais, o WebGPU "não é mais rápido". Um benchmark
  de instâncias de plantas no three r186, limitado pela GPU, deu 20,26 fps no
  WebGL e 20,15 no WebGPU. Os ganhos grandes publicados (PlayCanvas, 2× em
  splats) vêm de **mudar o algoritmo** (culling e ordenação em compute), não da
  API.
- **three `WebGPURenderer` + TSL (r187):** o manual o chama de experimental e
  avisa que algumas cenas rodam melhor no `WebGLRenderer`. `onBeforeCompile`,
  `ShaderMaterial` e `EffectComposer` não funcionam: tudo vira TSL. A
  issue #30560 está aberta e é de alta prioridade: num Pixel 8a, 19 fps no
  WebGPU contra 57 no WebGL. Num teste com o r183, o custo de CPU por objeto
  foi ~2× e o primeiro quadro 5–10× mais lento. O FSR1 e o TAAU do three
  existem só como nós TSL.
- **Sombras modernas:** o `CSMShadowNode` e as sombras virtuais da comunidade
  ("Sundial") são só para WebGPU, sem dado de celular. Com câmera ortográfica,
  a vista é uma faixa de distância só: **cascata não ajuda**. O r187 já traz
  `SunLight` com cascatas também no WebGL. O caminho certo para nós é o mapa
  preso ao mundo e redesenhado aos pedaços, o lote 10.

### Fora da GPU

- **OffscreenCanvas + Worker:** suportado. O three tem exemplo. Isola o
  desenho dos travamentos da thread principal e escapa do teto de 60 Hz. O
  custo é trazer a cena inteira (todas as views) para o Worker, repassar o
  toque e falar com o HUD por mensagem.
- **Isolamento cross-origin:** serve a `SharedArrayBuffer`, threads de WASM,
  `measureUserAgentSpecificMemory` e relógio de 5 µs (sem ele, 100 µs, que
  basta para quadros). No GitHub Pages só por service worker que injete
  COOP/COEP, como faz o coi-serviceworker. O `Document-Isolation-Policy` está
  no Chrome Android desde o 146, mas também precisa de cabeçalho, e ninguém
  confirmou que vale quando o cabeçalho vem do SW.
- **WASM SIMD:** no Chrome desde o 91, com 2–4× sobre o WASM escalar em laço
  que vetoriza. Sem threads, não precisa de isolamento.
- **Geometria:** `KHR_mesh_quantization` mostra um vértice de 48 → 20 bytes.
  O three aceita `Int16`/`Int8` normalizados e `Float16Array` nativo, que
  existe no Chrome desde o 135; sem ele, o `Float16BufferAttribute` volta a
  32 bits. O meshoptimizer (1.3, set/2026) tem `simplify` com erro medido e
  ordenação para cache de vértice, também em JS para o Worker.
- **Texturas:** KTX2/Basis no `KTX2Loader` (UASTC → ASTC 4×4, ETC1S → ETC2).
  O spark.js (Ludicon) comprime em tempo real para ASTC/ETC2/EAC no WebGL2 e
  no WebGPU, a partir de canvas. A licença é paga acima de US$ 100 mil e não
  há medida em Adreno.
- **Dados:** `DecompressionStream` no Chrome só faz gzip/deflate, não
  brotli. O GitHub Pages já serve o JSON com gzip (`flora_t3.json`: 6,4 MB
  crus, 0,9 MB na rede, conferido).

## 2. Auditoria do que usamos

| área | hoje | avaliação |
|---|---|---|
| renderer | three 0.187.0, `WebGLRenderer({ canvas })`: sem MSAA, `precision` highp, `depth: true` no canvas | certo. A profundidade do canvas não é usada, porque o passe final não a testa: `depth: false` tira um buffer de tela (dedução: só memória) |
| passes (ALTA) | sombra 4096² → cena (RGBA8 + profundidade 24 bits, 822×1678) → [água: cópia da cor + blit da profundidade no meio do passe] → meia resolução (tilt 10 amostras + feixes 4 × sombra) → final (bruma, névoa, tom; FXAA desligado a dpr 2) | enxuto. A cópia da água quebra o passe de ladrilhos, mas o TESTE DE GPU no aparelho não viu custo acima do ruído: deixar |
| mapa de sombra | `DepthTexture` UnsignedInt (24/32 bits) + cor RGBA8 que o three cria e nós descartamos (`invalidateFramebuffer`, L1.10); tesoura, cache P1, blocos, recorte por tela, índice | o descarte e os recortes já seguem a Qualcomm. Sobravam o formato (**D16**) e o fragmento: o `MeshDepthMaterial` empacota a profundidade em cor mesmo com a cor desligada, o que impede o Fast-Z dos lançadores opacos. A cor de 64 MB ainda ocupava memória. **Lote 12:** D16, cor R8, fragmento vazio nos opacos e a caixa pela tela (ALTA retrato 4608 × 3904, 54 MB no lugar de 134 MB; ver o [guia web](guias/web.md#trabalho-que-o-quadro-não-faz)) |
| leitura da sombra | PCF do r187: 5 amostras Vogel com hardware 2×2 (`sampler2DShadow`) em todo fragmento que recebe sombra | razoável; a grama já recebe sombra mais barata (D-L5) |
| materiais | `MeshLambertMaterial` + 58 `onBeforeCompile`; copa T3 com `discard` (atlas); cartões de grama `alphaTest` 0,3 com `DoubleSide`; beira 0,4 | o `discard` é inevitável sem MSAA. A ordem entre opacos segue o three (`groupOrder` → `renderOrder` → **id do material** → z), então frente-a-trás só vale dentro do mesmo material |
| vértice | vento: laço de até 4 rajadas (`exp`), brisas, ondas e 2 `sin` por vértice; passagem com 24 amostras (sai cedo fora da caixa). Tudo isso entra na posição, então roda no binning **e** em cada bin | ponto quente na GPU de ladrilhos |
| atributos | tudo `Float32`: posição, normal, **cor** (hex → 3 floats), uv, `aT3` vec4, `instanceMatrix` mat4 (64 B) + `instanceColor`. Na copa T3, ~130 B por vértice | o maior desperdício de formato. Quantizado, cairia para ~40 B (dedução) |
| índice | flora indexada na tela e na sombra (lote 6); troncos com normal por face | feito |
| recorte | por chunk, frutos por instância, sombra pela tela e pela tesoura; lote 9b: flora por instância | caminho certo (é o "culling na CPU" que a literatura recomenda para vista de cima) |
| chamadas | ~250 por quadro, `InstancedMesh` por chunk × espécie | o CPU de `render` (~11 ms) não foi decomposto (ver Medir) |
| texturas | atlas T3 1024² PNG RGBA8 com mips (~5,6 MB), mas só os canais R e A são lidos; texturas de grama e beira geradas em canvas; nenhuma comprimida | pouco volume: ganho pequeno |
| assets | `flora_t3.json` 6,4 MB (cor por vértice em texto `#rrggbb`, sem índice); no Node desktop, `JSON.parse` 44 ms + conversão 12 ms, na thread principal (no celular, 3–5×; dedução) | custo só no boot e na memória, não no fps |
| Worker | mapa, margem, plano da flora, pesos; buffers por transferência; sem `SharedArrayBuffer` | certo: transferência não precisa de isolamento |
| aquecimento | programas compilados no boot (`aquecer_boot`, `malhas_vazias`) | certo, já que `KHR_parallel_shader_compile` falta no Android |
| resolução | dpr 2 na ALTA; IMAGEM → AUTOMÁTICA (escala 100/85/70/50 %) opcional; ampliação no passe final | certo. FSR1 só existe em TSL; num port GLSL, o nitidez (RCAS) caberia no passe final (dedução) |

## 3. O que fazer, por ganho × custo

Critério do operador: mesma qualidade visual, não o mesmo pixel. "WebGPU?"
diz se o item depende dele. Os ganhos são estimativas até o aparelho medir.

| # | o quê | ganho esperado | custo | risco à imagem/mecânica | WebGPU? |
|---|---|---|---|---|---|
| 1 | **[feito, lote 12]** **Sombra em D16 e fragmento vazio** para os lançadores sem recorte (troncos, rochas, chão; a T3 mantém o recorte) | passe de sombra (27 % da GPU na mata): menos banda de Z e Fast-Z nos opacos; mapa 64 → 32 MB. Estimo −10 a −25 % do passe | baixo (tipo da `DepthTexture` do mapa; material de profundidade sem saída de cor) | baixo: a sombra ortográfica é linear, 16 bits dão ~65 mil degraus na faixa da câmera. Conferir acne e `bias` | não |
| 2 | **[medido no aparelho, 0.1.38: −14,9 ms (−22 %); ligado por padrão em 2026-12-16]** **Medir o pré-passe da grama** (`prepasseCartoes`, já no código, desligado) | o cartão de grama (14–24 fragmentos/px, early-Z desligado pelo recorte) passa a sombrear só o visível; troca por mais vértice. Pode dar de −10 % a +5 % | quase zero (chave existe; falta o TESTE DE GPU com ela) | furos se o driver ignorar o `invariant`; já previsto | não |
| 3 | **Ordem dos opacos**: sem `discard` primeiro (chão, troncos, rochas), recortados depois (copas, cartões) por `renderOrder`; nada muda o sentido da profundidade no passe | o LRZ e o early-Z poupam o fragmento escondido. Ganho incerto, possivelmente pequeno na A7xx (LRZ com feedback) | baixo | nenhum, se o céu e a água mantiverem os seus lugares | não |
| 4 | **[feito nos atributos por vértice, AC9, 0.1.114; a instância em 2 `vec4` ficou de sobra]** **Atributos quantizados**: posição em `Float16`/`Int16` normalizado, normal `Int8`, cor `Uint8` normalizada, uv `Uint16`, `aT3` em 8/16 bits; instância em 2 `vec4` (posição, giro, escala) no lugar do mat4 | menos banda de vértice no binning e em cada bin; ~−60 % de bytes por vértice da flora e da grama. Estimo −5 a −15 % do tempo de vértice | médio (geometrias, `InstancedBufferAttribute` próprio no lugar do `instanceMatrix`, patches que leem `instanceMatrix`) | baixo: erro de ~1/1000 na posição local, abaixo de um pixel | não |
| 5 | **Recorte por instância (9b) → uma instância por espécie na janela**: com as visíveis compactadas, cada espécie vira 1 chamada (tela) + 1 (sombra), no lugar de uma por chunk | GPU: o vértice fora da vista (−41 % da flora, lote 9). CPU: menos chamadas e trocas de estado | médio (9b em curso; juntar depois) | nenhum (o mesmo quadro) | não |
| 6 | **LOD pelo zoom com meshoptimizer** (lote 10), mirando ≥ 4 px por triângulo | o pior caso (zoom afastado, mais árvores) e menos bins por triângulo | médio | baixo com erro < 1 px | não |
| 7 | **Vento mais leve no vértice**: avaliar a soma das rajadas e brisas uma vez por quadro numa grade pequena (textura de 64² na janela) e ler 1 amostra por vértice; ou cortar termos imperceptíveis nas plantas pequenas | o laço sai das duas execuções (binning + bin). Ganho dependente do perfil: medir | médio | baixo a médio (o vento vira interpolado). A Qualcomm pede pouca textura no vertex shader (pode pôr o driver em modo direto): medir antes de adotar | não |
| 8 | **`mediump` no fragmento** da grama, da copa e do chão; coordenadas da sombra e da névoa em `highp` | até 2× de ALU no fragmento (Qualcomm), dentro dos ~43 % que escalam com a resolução | médio (precisão declarada no patch, variável a variável) | médio: faixas e sombra errada se uma coordenada cair em 16 bits | não |
| 9 | **`flora_t3.json` em binário quantizado**, lido e convertido no Worker | boot −0,1 a −0,3 s na thread principal (dedução), memória de JS menor; 0 fps | médio (oficina + leitor) | nenhum | não |
| 10 | **Atlas T3 em 2 canais** (RG8, ou EAC RG11 / ASTC via KTX2) | banda de textura da copa ÷ 2 a ÷ 4; −3 a −4 MB | baixo | nenhum (RG8) ou quase (comprimido) | não |
| 11 | `depth: false` no contexto do canvas | memória de um buffer de tela | trivial | nenhum | não |
| — | **Não fazer agora:** migrar para WebGPU/TSL; occlusion queries ou Hi-Z; cascatas ou sombras virtuais; MSAA em alvo (resolve por blit); render no Worker com OffscreenCanvas; isolamento cross-origin; WASM | — | alto | — | (sim, para o primeiro) |

Por que cada "não":

- **WebGPU:** o quadro é limitado pela GPU, e o WebGPU não barateia a GPU sem
  mudar o algoritmo. O caminho dele para isso, culling por compute com desenho
  indireto, não tem multi-draw-indirect na Adreno. O renderer do three ainda
  gasta mais CPU por objeto que o do WebGL. Migrar custa reescrever todos os
  shaders e o pós. **Rever quando:** as issues #30560 e #33821 do three
  fecharem, ou o multi-draw-indirect chegar sem flag no Android, ou se
  quisermos culling e LOD da grama por compute. Começar então por um spike
  isolado: uma espécie, `setIndirect`, timestamps.
- **Occlusion/Hi-Z:** 3 quadros de atraso, custo por bin, e vista de cima sem
  oclusão entre chunks.
- **Cascatas/virtuais:** a ortográfica não tem "longe". O lote 10 (mapa preso
  ao mundo, faixa nova por quadro) ataca o custo real.
- **MSAA no alvo:** no Chrome é resolve por blit, o caminho que a Arm mede
  como ~8× mais caro em banda.
- **OffscreenCanvas:** só vale se os travamentos da thread principal voltarem
  a ser o problema, ou se o teto de 60 Hz do toque (abaixo) incomodar. É uma
  mudança de arquitetura.
- **Isolamento e WASM:** nada nosso precisa de `SharedArrayBuffer`. O Worker
  em JS com transferência já tira a geração do quadro.

**Ordem que recomendo:** antes de tudo, colher as capacidades e medir o ritmo
do rAF (abaixo). Depois, **1 e 2** (baratos, só sombra e uma chave já pronta),
**5** (continua o 9b), **4**, **6** (lote 10), **3**, e **7 e 8** só com o
TESTE DE GPU apontando o vértice ou o fragmento. **9 a 11** quando alguém
estiver mexendo nesses arquivos.

## Medir no aparelho para decidir

- **Backend e extensões:** a string do `WEBGL_debug_renderer_info`
  ("ANGLE (Qualcomm, Adreno (TM) 750, OpenGL ES 3.2…)" ou Vulkan),
  `getSupportedExtensions()`, `MAX_TEXTURE_SIZE`. Isso confirma ou desmente
  `KHR_parallel_shader_compile`, `EXT_clip_control` e `WEBGL_multi_draw` neste
  aparelho.
- **WebGPU:** `navigator.gpu.requestAdapter()`: `info`, `features`
  (`timestamp-query`, `subgroups`, `shader-f16`, `texture-compression-astc`) e
  os limites que importam. Sem criar device, sem custo para o jogo.
- **Ritmo do rAF:** histograma dos intervalos com e sem toque. Se arrastar o
  dedo leva a 120 Hz, decidir entre limitar o desenho a 60 (estável e mais
  frio) e aceitar a oscilação.
- **TESTE DE GPU com etapas novas, atrás de chaves:** sombra D16 e fragmento
  vazio (1), `prepasseCartoes` (2), ordem dos opacos (3) e, depois de feitos,
  os atributos quantizados (4) e o `mediump` (8). A etapa "resolução 1,5×",
  lida junto com a 1×, separa o custo por pixel do custo por bin.
- **CPU de `render` (~11 ms) decomposto:** o `contador_gl` já conta chamadas
  GL. Falta repartir o tempo entre o percurso e a ordenação do three, o passe
  de sombra (outro percurso), os ganchos `onBeforeRender` (troca de geometria
  indexada, frutos) e as chamadas GL em si. Sem esse corte, juntar instâncias
  (5) é aposta.
- **Perfil de GPU fora do jogo:** o AGI exige app depurável (o Chrome estável
  não é). O Perfetto com sonda do Chrome e contadores `gpu.counters` pode
  funcionar sem root, mas pede PC e cabo e não foi testado. Para o operador só
  com o celular, o TESTE DE GPU continua sendo a ferramenta.

## Capacidades (proposta para o registro)

**Implementada no lote 12** (o que está no registro: [guia web](guias/web.md#rodar-e-verificar)),
com o ritmo do rAF como média e percentis dos últimos 3 s (a separação "com
toque" e "sem toque" ficou de fora). A proposta: uma seção `capacidades` no
GRAVAR DADOS, colhida uma vez por sessão, fora do laço:

- `webgl`: `renderer` e `vendor` (sem máscara, se a extensão existir), a
  lista de extensões, `MAX_TEXTURE_SIZE`, `MAX_SAMPLES`, os formatos
  comprimidos e os atributos do contexto (`getContextAttributes()`).
- `webgpu`: `null`, ou `info` (vendor, architecture), `features` e os limites
  `maxStorageBuffersPerShaderStage`, `maxComputeInvocationsPerWorkgroup`,
  `maxBufferSize`, `maxTextureDimension2D`. Promessa resolvida só no
  GRAVAR DADOS.
- `ritmo`: o histograma dos intervalos do rAF separado em "com toque" e "sem
  toque".
- `ambiente`: `crossOriginIsolated`, `devicePixelRatio`, tamanho da tela,
  `navigator.hardwareConcurrency`, `deviceMemory`.

## Fontes

Conferidas em 2026-12-15; a data é a da página quando ela mostra uma.

- Chromium: [`gl_switches.cc`](https://chromium.googlesource.com/chromium/src/+/main/ui/gl/gl_switches.cc) (ANGLE-Vulkan), [`gpu_driver_bug_list.json`](https://chromium.googlesource.com/chromium/src/+/main/gpu/config/gpu_driver_bug_list.json) (timer query), [`cc/base/features.cc`](https://chromium.googlesource.com/chromium/src/+/main/cc/base/features.cc) (60 Hz), [`webgpu_blocklist_impl.cc`](https://chromium.googlesource.com/chromium/src.git/+/main/gpu/config/webgpu_blocklist_impl.cc), [ANGLE `renderer_utils.cpp`](https://chromium.googlesource.com/angle/angle/+/main/src/libANGLE/renderer/renderer_utils.cpp) (multi-draw em laço).
- Teto de 60 Hz, relatos: [flutter_shim](https://github.com/aumb/flutter_shim), [Uno #25181](https://github.com/unoplatform/uno/pull/25181), [Unity Discussions](https://discussions.unity.com/t/max-performance-locked-at-60-fps-on-a-120hrz-android-phone-on-chrome-no-problem-on-edge-or-kiwi/1701415).
- Qualcomm, [Adreno GPU on Mobile: Best Practices](https://docs.qualcomm.com/doc/80-78185-2/topic/mobile_best_practices.html) (2026-09-22) e [visão geral](https://docs.qualcomm.com/bundle/publicresource/80-78185-2/topics/overview.md); Mesa, [LRZ na Adreno](https://docs.mesa3d.org/drivers/freedreno/hw/lrz.html); Igalia, [LRZ](https://blogs.igalia.com/dpiliaiev/adreno-lrz/); Arm, [Mali GPU Best Practices](https://documentation-service.arm.com/static/67a62b17091bfc3e0a947695) (2025-01-31); Meta, [TBDR](https://developers.meta.com/horizon/documentation/unity/gpu-impaired-algorithms/).
- web3dsurvey: [extensões WebGL2](https://web3dsurvey.com/webgl2/extensions/EXT_disjoint_timer_query_webgl2), [WebGPU](https://web3dsurvey.com/webgpu), [`core-features-and-limits` no Android](https://web3dsurvey.com/webgpu/features/core-features-and-limits/platform/Android), [multi-draw-indirect](https://web3dsurvey.com/webgpu/features/chromium-experimental-multi-draw-indirect/platform/Android).
- WebGPU: [New in WebGPU 121](https://developer.chrome.com/blog/new-in-webgpu-121), [134](https://developer.chrome.com/blog/new-in-webgpu-134), [146](https://developer.chrome.com/blog/new-in-webgpu-146), [157–160](https://developer.chrome.com/blog/new-in-webgpu-157-160.md.txt); Chrome, [cenas com milhares de objetos](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/large-scene-rendering.md.txt); [Babylon, WebGPU no celular](https://forum.babylonjs.com/t/webgpu-on-mobile-is-it-ready/63694); [PlayCanvas SuperSplat](https://blog.playcanvas.com/new-in-supersplat-webgpu-and-streaming-bring-huge-performance-wins); [PlayCanvas HZB](https://forum.playcanvas.com/t/optipixel-library/42206).
- three.js: [manual do WebGPURenderer](https://threejs.org/manual/pages/webgpurenderer.html), [issue #30560](https://github.com/mrdoob/three.js/issues/30560), [r183: 2× CPU](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904), [benchmark de plantas](https://discourse.threejs.org/t/three-js-plant-instancing-benchmark-240-desktop-samples-csv-json-and-a-standalone-harness/95719), [The dawn of inadequacy](https://discourse.threejs.org/t/the-dawn-of-inadequacy/95624), [Sundial](https://discourse.threejs.org/t/sundial-paged-virtual-sun-shadows-for-three-js-webgpurenderer-mit-on-npm/94912), [CSM no WebGPU](https://discourse.threejs.org/t/cascaded-shadow-maps-csm-on-webgpu/84235), [issue #28131](https://github.com/mrdoob/three.js/issues/28131) (multisampled RTT), [exemplo OffscreenCanvas](https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgl_worker_offscreencanvas.html); o código do r187 em `web/node_modules/three` (sombra PCF, `WebGLExtensions`, `SunLight`).
- Web: [Khronos, especificação WebGL 2.0](https://github.com/KhronosGroup/WebGL/blob/main/specs/latest/2.0/index.html), [MDN, boas práticas de WebGL](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices), [MDN, `performance.now`](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now), [web.dev, COOP/COEP](https://web.dev/articles/coop-coep), [coi-serviceworker](https://github.com/gzuidhof/coi-serviceworker), [Document-Isolation-Policy](https://developer.chrome.com/blog/document-isolation-policy), [V8, WASM SIMD](https://v8.dev/features/simd), [Chrome, `desynchronized`](https://developer.chrome.com/blog/desynchronized), [Perfetto e Chrome](https://perfetto.dev/docs/getting-started/chrome-tracing), [AGI](https://developer.android.com/agi/start).
- Geometria e texturas: [meshoptimizer](https://github.com/zeux/meshoptimizer), [`KHR_mesh_quantization`](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_mesh_quantization/README.md), [Float16Array](https://web-platform-dx.github.io/web-features-explorer/features/float16array), [Basis Universal](https://github.com/BinomialLLC/basis_universal), [`KTX2Loader`](https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/jsm/loaders/KTX2Loader.js), [spark.js](https://github.com/Ludicon/spark.js), [DecompressionStream](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream).
