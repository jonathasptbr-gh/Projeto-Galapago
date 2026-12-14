# RV-D — levantamento de desempenho (Fase 1 fechada)

> Etapa de **levantamento** da [revisão depois da Fase 1](../ROADMAP.md#revisão-depois-da-fase-1-agendada-pelo-operador).
> Nada do jogo foi otimizado aqui; a única mudança de código é o medidor
> `?perf=1` ([`medidor_perf.ts`](../../web/src/medidor_perf.ts)). Medido em
> 2026-12-14 sobre o `main` de `ce565f8`. Os números de tempo são de
> **SwiftShader** (GPU por software): servem para **ordenar** custos, não
> para prever FPS. O FPS real sai do celular do operador (roteiro abaixo).

## Resumo

O jogo é **limitado pela GPU, por pixel** (fill-rate), e o perfil de
qualidade quase não mexe no que mais pesa. Em ordem:

1. **Cartões de grama** (`grama-cartao`, recorte por alfa, dupla face): **14–24
   fragmentos por pixel da tela** no campo e na mata — o maior custo do
   quadro. Desligar a grama tira 27–55% do tempo do quadro; o perfil de
   qualidade **não reduz a grama** (a mesma densidade em ALTA, MÉDIA e BAIXA).
2. **Resolução**: com DPR 1 no lugar de 2 o quadro cai 46–57%. O DPR é fixo
   por perfil (2 / 1,5 / 1), sem ajuste pelo FPS.
3. **Copa T3 e o mapa de sombra**: a T3 custa 22–37% do quadro (mata),
   **metade disso no passe de sombra** (recorte por alfa num mapa de
   4096² na ALTA). O mapa de sombra da ALTA ocupa ~128 MB de GPU (cor +
   profundidade) e é redesenhado todo quadro.
4. **CPU**: a câmera consulta a altura do chão 48 vezes por quadro
   (`pitchSemOclusao`), e cada consulta varre a linha do rio
   (`pontoNoRio`) **alocando um objeto por segmento melhor** — ~10 MB de
   lixo por quadro perto de rio (12 MB/quadro no campo, 3 MB na mata),
   3–5 ms por quadro numa CPU de desktop (estimado 10–20 ms num celular).
5. Pós-processo, água, uniforms, trocas de estado e texturas são
   **secundários** (cada um ≤ 8% do quadro).

## Como foi medido

- **Cenas** (semente 42, primavera, 9–10 h, lobo parado, viewport de
  celular 412×915 CSS): **campo** (início), **mata** (`--lobo 131,190`,
  mata ciliar), **beira de rio** (`--lobo 141,203`), **lago** (`--na-agua`),
  **chuva** (campo com tempestade forçada) e **noite** (campo às 22h30).
- **Tempo por passe** (SwiftShader, `--use-angle=swiftshader-webgl`): espera
  da GPU (`readPixels` de 1 pixel) antes e depois do passe de sombra, do
  desenho da cena, do passe em meia resolução (feixes + tilt-shift) e do
  passe final; ms por quadro, média de 2–3 quadros.
- **Custo por sistema**: os botões do medidor `?perf=1` desligam um sistema
  por vez (ver abaixo) e o quadro é medido de novo.
- **Fragmentos por sistema (overdraw)**: a cena redesenhada com um material
  de soma (1/255 por fragmento, sem teste de profundidade) por sistema, lido
  de volta; = fragmentos rasterizados por pixel da tela. Não abre os
  billboards da T3 (a T3 sai **subestimada**).
- **WebGL por quadro**: contagem de chamadas por embrulho do contexto
  (desenhos, instâncias, programas, texturas, uniforms, uploads, cópias).
- **CPU por função e alocação**: perfil de amostragem do DevTools (CDP,
  0,25 ms) e amostragem de heap com objetos coletados, 30+ quadros, no
  servidor de desenvolvimento (nomes de função legíveis).
- Scripts no scratchpad da sessão (não versionados); o medidor é o que
  fica para repetir no aparelho.

## Perfil medido

### Tempo do quadro por passe (SwiftShader, ms por quadro)

| cena | qualidade | quadro | sombra | cena sem sombra | pós (meio + final) | JS fora do desenho |
|---|---|---:|---:|---:|---:|---:|
| campo | ALTA | 2627 | 313 | 2113 | 189 | 12 |
| mata | ALTA | 2431 | 623 | 1623 | 176 | 8 |
| beira | ALTA | 2514 | 639 | 1698 | 169 | 8 |
| lago | ALTA | 2038 | 284 | ~1600 | 144 | — |
| chuva | ALTA | 2340 | 280 | 1931 | 118 | 11 |
| noite | ALTA | 1802 | 45 | 1659 | 90 | 9 |
| campo | MÉDIA | 1664 | 112 | — | 56 | — |
| mata | MÉDIA | 1195 | 200 | — | 46 | — |
| beira | MÉDIA | 1237 | 211 | — | 47 | — |
| campo | BAIXA | 789 | 35 | — | 14 | — |
| mata | BAIXA | 558 | 52 | — | 12 | — |
| beira | BAIXA | 605 | 56 | — | 12 | — |

Leitura: MÉDIA custa ~50–60% da ALTA e BAIXA ~25%, quase tudo pela
**resolução** (DPR 2 → 1,5 → 1) e pelo mapa de sombra (4096 → 2048). A
grama e a densidade da flora são as mesmas nos três perfis.

### Quanto cada sistema custa (quadro com o sistema desligado, ALTA)

| cena | sombra | copa T3 | flora toda | grama | água | pós | DPR 1 |
|---|---:|---:|---:|---:|---:|---:|---:|
| campo | −12% | −22% | −31% | **−43%** | −3% | −7% | **−50%** |
| mata | −24% | **−37%** | −40% | −27% | ±0 | −1% | **−46%** |
| beira | −24% | −33% | −41% | −33% | −8% | −5% | **−46%** |
| chuva | −8% | −13% | −15% | **−47%** | −1% | ±0 | **−50%** |
| noite | (sem sol) | ±0 | −12% | **−55%** | −9% | ±0 | **−57%** |
| mata, MÉDIA | −12% | −27% | −29% | −24% | ±0 | ±0 | −26% |

Ruído de ±10% entre medidas (o SwiftShader divide núcleos com o resto). A
"sombra" do medidor só congela o redesenho do mapa; a leitura da sombra nos
materiais (5 amostras por fragmento em todo material que recebe sombra,
inclusive a grama) continua e não entra nesse número. Na mata, desligar a
T3 derruba o passe de sombra de 623 para 52 ms: **~90% do passe de sombra é
a copa T3** (material de profundidade próprio, com `discard`).

### Draw calls, triângulos, estado e memória

| | campo | mata | beira |
|---|---:|---:|---:|
| draw calls (cena + sombra + pós) | 270–320 | 344 | 363 |
| … das quais no passe de sombra | ~170 | ~230 | ~230 |
| triângulos desenhados por quadro | 0,92 M | 0,83 M | 0,93 M |
| instâncias desenhadas | 102 mil | 66–74 mil | 71 mil |
| trocas de programa / texturas / uniforms por quadro | 82 / 38 / 401 | 94 / — / — | 94 / — / — |
| upload por quadro (buffers / texturas) | 4 KB / 38 KB | — | — |
| programas compilados / texturas / geometrias vivas | 42 / 21 / 134 | | |

Na janela inteira há ~1,9 M triângulos (antes do recorte da câmera): tufos
de grama 0,70 M, cartões 0,52 M, copa T3 0,24 M, casca 0,16 M. Estado e
uniforms são baixos: **não é um jogo limitado por draw calls**.

**Memória de GPU** (estimada para um celular de 393×873 CSS):

| | ALTA (DPR 2) | MÉDIA (1,5) | BAIXA (1) |
|---|---:|---:|---:|
| mapa de sombra (alvo com cor RGBA8 + profundidade 32 bits) | **128 MB** (4096²) | 32 MB | 32 MB |
| alvos da tela (cena + prof., cópia da água + prof., meia res., tela) | ~36 MB | ~20 MB | ~9 MB |
| geometria da janela (atributos + instâncias, medido) | 26 MB | 26 MB | 26 MB |
| texturas (atlas T3 1024² com mips, máscaras, ruído) | ~7 MB | ~7 MB | ~7 MB |

Geometria por sistema: cartões de grama 8 MB, tufos 4,7 MB, copa T3 4,6 MB,
terreno 3,1 MB, água 2,1 MB, casca 1,8 MB.

### Fragmentos por pixel (overdraw), ALTA

| sistema | campo | mata |
|---|---:|---:|
| **cartões de grama** | **24,1** | **14,2** |
| copa T3 (sem os billboards: subestimado) | 2,4 | 2,5 |
| terreno (chão + casca de relevo) | 2,0 | 2,0 |
| céu | 1,0 | 1,0 |
| tufos de grama | 0,5 | 0,2 |
| água, beira, plantas, casca, POIs | < 0,2 cada | < 0,2 |
| **total rasterizado** | **30,7** | **20,0** |
| total que passa no teste de profundidade | 5,9 | 5,1 |

Os cartões e a T3 usam `discard` (recorte por alfa): nas GPUs de celular
(Mali, Adreno, PowerVR) isso desliga a rejeição antecipada por
profundidade, então praticamente **todo fragmento rasterizado é sombreado**
(Lambert + 5 amostras de sombra + névoa + vento), não só os ~5 visíveis.
Isso explica por que a grama pesa tanto e por que a resolução manda.

### Sombra

ALTA: mapa 4096² cobrindo uma caixa fixa de 68×92 u (≈ 1,7 cm por texel),
redesenhado **todo quadro**; ~170–230 draw calls e 230–340 mil triângulos
no passe (copa T3 235 mil, casca 144 mil). O corte "só o que sombreia a
tela" ([`sombra_tela.ts`](../../web/src/sombra_tela.ts)) já está ligado. À
noite o passe some (45 ms). Na leitura, `PCFShadowMap` do three r187 faz 5
amostras filtradas (Vogel) por fragmento em tudo que recebe sombra.

### Pós-processo e resolução

Cena desenhada num alvo próprio na resolução do DPR, depois o passe em meia
resolução (feixes com 8 passos de marcha × sombra + tilt-shift com 12
amostras) e o passe final (FXAA de 9 amostras, bruma, névoa com ruído,
tom). Juntos, 7% do quadro na ALTA (campo), ~4% na MÉDIA. A água (ALTA e
MÉDIA) copia a cor e a profundidade da tela inteira no meio do desenho
(`copyFramebufferToTexture` + blit): pouco no SwiftShader (−3 a −8% sem a
água), mas num celular de tiles isso **quebra o passe de render** e grava a
tela na memória — custo que o SwiftShader não mostra.

### CPU por quadro (perfil, desktop do container; celular estimado 3–5× mais lento)

| cena | JS do laço | maior parte | alocação |
|---|---:|---|---:|
| campo | 14,2 ms | `aguaEm`/`pontoNoRio` 6,1 ms (câmera 3,0 + prefetch 2,3) · desenho (three) 3,9 · `syncViews` 3,5 | **12 MB/quadro** |
| mata | 8,2 ms | desenho 4,1 · `pitchSemOclusao` 1,5 · `pontoNoRio` 1,2 | 3,3 MB/quadro |
| chuva | 15,7 ms | como o campo + água da chuva 0,9 | 12 MB/quadro |

- **`pitchSemOclusao`** ([`camera3d.ts`](../../web/src/sim/camera3d.ts)): 48
  amostras (24 u a cada 0,5 u) por quadro de `alturaDoPonto`, que desce até
  `aguaFixaEm` → `aguaEm` → `pontoNoRio`.
- **`pontoNoRio`** ([`hidrografia.ts`](../../web/src/sim/mapa/hidrografia.ts)):
  varre os segmentos finos do rio e cria `melhor = { … }` a cada segmento
  mais perto — ~9,9 MB alocados por quadro no campo. Coleta de lixo
  frequente vira os "picos" do 1% pior.
- **Prefetch** montando chunk no quadro (`passoJob` 2,3–2,5 ms, com
  `planejarFlora` 1,5 ms e `plantasDaBeira` 1,2 ms na thread principal) —
  da frente RV-M.
- Vento, passagem, uniforms e instâncias: **desprezíveis** na CPU (o vento
  é todo no shader; `uPassagem` são 24 `vec4` por quadro). O custo deles é
  por **vértice na GPU** (até 4 rajadas + 6 brisas + 24 amostras de
  passagem por vértice de grama, dentro da caixa da passagem).
- Coleta de lixo medida: 0,2–0,7 ms por quadro no desktop.

### Estimativa para GPU de celular

Na ALTA, num celular de 393×873 CSS: 1,37 M pixels × ~31 fragmentos
rasterizados (campo) ≈ **42 M fragmentos sombreados por quadro**, mais o
mapa de sombra de 16,7 M texels com a T3 recortada, mais duas cópias da
tela para a água. Numa GPU intermediária (Adreno 6xx / Mali-G57/G68), isso
cabe em algo como **15–30 FPS** — coerente com o relato de FPS muito
baixo. **Estimativa, não medida**: o número vem do medidor no aparelho.

## Ranking dos maiores custos

| # | custo | evidência | perfil afetado |
|---|---|---|---|
| 1 | cartões de grama com recorte, 14–24 fragmentos/pixel | −27 a −55% sem grama; overdraw 24,1 no campo | todos (não varia) |
| 2 | resolução (DPR fixo, sem adaptação) | DPR 1: −46 a −57% | ALTA, MÉDIA |
| 3 | copa T3 no passe de sombra (recorte no mapa 4096²) | sombra 623 → 52 ms sem T3 na mata | ALTA, MÉDIA |
| 4 | copa T3 na cena (recorte, dupla face, billboards) | −22 a −37% sem T3 (metade é sombra) | ALTA, MÉDIA |
| 5 | mapa de sombra 4096² redesenhado todo quadro, 128 MB | passe de 280–640 ms; memória | ALTA |
| 6 | leitura da sombra (5 amostras) em todo fragmento, grama inclusive | shader do r187; multiplica o item 1 | todos |
| 7 | câmera + `pontoNoRio` (48 consultas/quadro, 10 MB de lixo) | perfil de CPU 3–6 ms/quadro; heap | todos |
| 8 | vértices da grama com vento/passagem (0,7 M + 0,5 M tri na janela) | 102 mil instâncias desenhadas | todos |
| 9 | cópia da tela para a água (quebra de passe em GPU de tiles) | 1 cópia de cor + 1 de profundidade por quadro | ALTA, MÉDIA |
| 10 | pós em meia resolução (feixes 8 × sombra, tilt-shift) | 4–7% do quadro | ALTA |

## O medidor no aparelho (`?perf=1`)

[`medidor_perf.ts`](../../web/src/medidor_perf.ts): painel no canto
esquerdo com FPS médio e **1% pior** dos últimos 5 s, ms por quadro (real e
de CPU do laço — se o real for bem maior que o de CPU, a GPU é o gargalo),
draw calls, triângulos, qualidade, DPR do jogo e da tela, resolução. Os
botões desligam um sistema por vez: **SOMBRA** (congela o mapa), **COPA
T3**, **FLORA**, **GRAMA**, **ÁGUA** (lâminas e beira), **PÓS** (feixes,
tilt-shift, FXAA), **DPR 1**. **MEDIR** roda sozinho a base e cada sistema
desligado (~6,5 s cada, ~1 min no total) e monta a tabela; **COPIAR** põe o
texto na área de transferência (ou abre uma caixa para copiar à mão).
Desligado, o medidor não existe (`perf` é `null`; três `perf?.` no laço).
`?perf=0` desliga e apaga a escolha guardada.

### Roteiro para o operador

1. Abrir https://jonathasptbr-gh.github.io/Projeto-Galapago/?perf=1&semente=42
   (no navegador; o PWA instalado também liga depois que o link foi aberto
   uma vez, pela escolha guardada).
2. Qualidade **ALTA** nas opções. Deixar o lobo **parado** no campo do
   início, esperar uns 10 s e tocar **MEDIR**. Não tocar na tela por ~1 min,
   até a tabela aparecer. Tocar **COPIAR** e colar na conversa.
3. Repetir na **MÉDIA** e na **BAIXA** (botão de qualidade nas opções).
4. Andar até uma **mata** fechada e repetir o MEDIR só na qualidade que
   usa no dia a dia.
5. Dizer o modelo do celular e se ele estava esquentando.

Com isso dá para saber, no aparelho dele, qual sistema mais pesa e se o
gargalo é GPU (FPS sobe com DPR 1 e GRAMA) ou CPU (ms de CPU perto do ms
do quadro).

## Lotes propostos

Ordem por impacto × esforço × risco. "Ganho" é estimado pelos números
acima; confirmar com o medidor antes e depois de cada lote.

| lote | o que muda | ganho estimado | risco visual | esforço | arquivos |
|---|---|---|---|---|---|
| **D-L1 grama por perfil** | densidade dos cartões por qualidade (ALTA 100%, MÉDIA ~60%, BAIXA ~35%) e afinamento com o zoom da câmera (ortográfica: o tamanho na tela é o zoom, não a distância); menos camadas de cartão onde os tufos já cobrem | 15–35% do quadro na MÉDIA/BAIXA | médio (carpete mais ralo) — decisão do operador por perfil | médio | `grama_view.ts`, `sim/grama_lote.ts`, `qualidade.ts` |
| **D-L2 DPR adaptativo e QUALIDADE AUTO** | teto do DPR por `devicePixelRatio` e um modo AUTO que baixa a escala de render (já existe `pipeline.setScale`) quando o FPS médio fica abaixo de ~45 por alguns segundos e volta quando sobra | 20–50% em aparelho fraco | baixo (imagem um pouco mais macia) | baixo | `render.ts`, `main.ts`, `qualidade.ts`, `hud.ts` |
| **D-L3 sombra mais barata** | mapa 2048 na ALTA (ou 3072) com a caixa ajustada ao zoom; a T3 sombreia com uma forma opaca simples (esfera/elipsoide ou a copa antiga) em vez do recorte do atlas; redesenho do mapa a cada 2 quadros quando a câmera e o sol mal andam | passe de sombra −60 a −90%; −96 MB de GPU | baixo a médio (borda da sombra da copa menos rendada) | médio | `mundo_chunks.ts`, `copa_t3_view.ts`, `flora_detalhada.ts`, `sombra_tela.ts`, `qualidade.ts` |
| **D-L4 câmera e rio sem lixo** | `pontoNoRio` guarda o melhor em escalares (um objeto no fim); `pitchSemOclusao` lê uma grade de alturas da janela (ou 12 amostras + cache por célula). O `pontoNoRio` em si é o M-L1 do [RV-M](RV-M-metodo.md); aqui fica a parte por quadro (câmera) | 3–6 ms de CPU e ~10 MB/quadro de lixo a menos (menos travadas no 1% pior) | nenhum (mesma regra; teste de paridade) | baixo | `sim/mapa/hidrografia.ts`, `sim/camera3d.ts`, `main.ts` |
| **D-L5 grama recebe sombra mais barata** | 1 amostra de sombra (ou sombra por vértice) na grama e nos cartões, 5 só no chão, troncos e copas | 5–15% (multiplica o overdraw do D-L1) | baixo | baixo | `grama_view.ts` (patch do shader) |
| **D-L6 T3 mais leve** | menos cartões por copa na MÉDIA, billboards de miolo só na ALTA; pré-passe de profundidade da copa (desenha a profundidade com recorte uma vez e a cor com `depthFunc EQUAL`, sem `discard`) | 10–25% na mata | baixo a médio | médio | `flora_detalhada.ts`, `copa_t3_view.ts`, `tools/flora/t3.mjs` |
| **D-L7 água sem quebrar o passe** | na MÉDIA, reflexo pelo céu pintado (sem cópia); na ALTA, copiar a tela a meia resolução | 5–10% em celular de tiles (o SwiftShader não mostra) | baixo na MÉDIA | baixo | `agua_relevo_view.ts`, `qualidade.ts`, `render.ts` |
| **D-L8 vento por vértice mais barato** | na grama baixa, só a rajada mais próxima e 2 brisas; passagem só nos baldes dentro da caixa (uniform por malha) | 3–8% (vértices) | baixo | médio | `sim/vento_porte.ts`, `sim/passagem.ts`, `grama_view.ts` |
| **D-L9 pós mais barato na ALTA** | feixes com 4 passos e tremor, tilt-shift com 6 amostras; FXAA fora quando o DPR ≥ 2 | 3–5% | baixo | baixo | `render.ts` |

Não recomendados agora: juntar malhas (merge) e mais instancing — o jogo
não é limitado por draw calls (~300 por quadro, estado e uniforms baixos);
culling mais fino por objeto — os baldes de 16×16 já recortam pela câmera.

Sugestão de ordem: **D-L4 e D-L2** primeiro (baratos, sem risco, D-L2 já salva o
aparelho fraco), **D-L3** (memória e passe de sombra), **D-L1** com o operador
escolhendo a densidade por perfil, depois D-L5–D-L9 conforme o medidor no
aparelho mostrar.

## Não verificado

- O FPS no celular do operador: tudo aqui é SwiftShader e estimativa.
- O custo real da cópia de tela da água e do `discard` em GPU de tiles.
- A cena do **lago** na ALTA derrubou o navegador uma vez no container
  (memória do SwiftShader, provavelmente); medida só a base na segunda vez.
- O overdraw da T3 não abre os billboards do miolo (subestimado).
- O medidor `?perf=1` não foi aberto num celular; o botão COPIAR depende
  da área de transferência (HTTPS), com caixa de texto como reserva.

## Para outras frentes

- **RV-M**: o prefetch ainda monta chunk no quadro (`passoJob` 2,3–2,5 ms/quadro
  no desktop, com `planejarFlora` 1,5 ms e `plantasDaBeira` 1,2 ms na thread
  principal, apesar do Worker); `flora_t3.json` tem 6,4 MB de JSON.
- **RV-B**: a cena do lago na ALTA (`--na-agua`) derrubou o Chromium por
  falta de memória no container uma vez (vale olhar pico de memória na
  troca de janela perto de água).
- **RV-C**: três medidores de quadro agora (`metrica_quadros`,
  `medidor_trabalho`, `medidor_perf`) — dá para juntar num só depois da
  execução; o `pontoNoRio` aloca objeto por segmento (o mesmo padrão pode
  existir em outras buscas de `hidrografia.ts`).

## Execução da onda 2 (sombra e GPU)

Estado denso fixo para todos os lotes: semente 42, ALTA, primavera (dia 14,
10 h), céu forçado `ensolarado`, lobo parado na mata em (131, 190), tela de
412×915 CSS. Triângulos e chamadas são exatos (contados no
`renderBufferDirect` do three, por passe); o tempo é do SwiftShader e só vale
**relativo**, antes contra depois na mesma máquina. Capturas (antes à
esquerda, depois à direita) em [`estudos/rv-gpu`](../estudos/rv-gpu/).

| lote | chamadas | triângulos | passe de sombra | quadro (relativo) | captura |
|---|---:|---:|---:|---:|---|
| D-L3 antes | 353 (238 na sombra) | 845 mil (349 mil na sombra) | 646 ms, todo quadro | 1,00 | |
| D-L3 depois (revertido) | 353 com sombra; 115 sem | 684 mil com sombra; 494 mil sem | 34 ms, a cada 2 quadros | 0,67 | |
| grama antes (sobre D-L3) | 115 sem sombra | 494 mil sem sombra (grama 374 mil, 28 chamadas) | 35 ms | 1,00 | [grama](../estudos/rv-gpu/grama_antes_depois.jpg) |
| grama depois (caixa + D-L5) | 107 sem sombra | 399 mil sem sombra (grama 280 mil, 20 chamadas) | 36 ms | 0,83 | diferença média 0,3/255 |
| D-L7–D-L9 antes, ALTA / MÉDIA | 107 / 106 | 399 mil / 399 mil | — | 1,00 / 1,00 | |
| D-L7–D-L9 depois, ALTA / MÉDIA | 107 / 106 | 399 mil / 399 mil | — | 0,98 / 0,97 | [ALTA](../estudos/rv-gpu/d-l9_alta_antes_depois.jpg) (a câmera girou entre as duas), [água MÉDIA](../estudos/rv-gpu/d-l7_agua_media_antes_depois.jpg) |

D-L7 a D-L9 não mudam triângulos nem chamadas, e o SwiftShader quase não os
vê (−2 a −3%): o ganho deles é de GPU de celular (cópia da tela que quebra o
passe de tiles, 9 amostras de FXAA por pixel, marcha dos feixes). D-L8 ficou
no corte exato (rajada parada não calcula); a versão aproximada (só a rajada
mais perto e 2 brisas na grama) não entrou. **D-L6 não entrou**: sem os
billboards do miolo, a copa T3 da MÉDIA fica rala e mostra os galhos
([captura](../estudos/rv-gpu/d-l6_media_sem_miolo_rejeitado.jpg)) — perda
visual, não otimização; fica para decisão do operador.

**D-L3 revertido** (operador, 2026-12-14, testado no aparelho): "Volte para a
sombra rendada, ficou muito ruim o novo modelo de sombra." O commit 83c0e0a
saiu inteiro (`git revert`): a copa T3 volta ao mapa de sombra recortada pelo
atlas das folhas, mapa 4096 na ALTA e redesenho a cada quadro; grama (caixa +
D-L5) e D-L7 a D-L9 ficam. Contagem exata em Node (semente 42, janela inteira,
[teste](../../web/tests/sombra_t3_rendada.test.ts)): copa T3 no passe de
sombra 19 920 triângulos de forma opaca antes → 262 005 dos cartões depois
(166 copas). Na captura (estado denso, céu forçado `ensolarado`), quadro com
sombra 588 mil → 746 mil triângulos, 340 chamadas nos dois. Antes (sombra
simples) e depois (rendada) em
[d-l3_revertido](../estudos/rv-gpu/d-l3_revertido.jpg).
