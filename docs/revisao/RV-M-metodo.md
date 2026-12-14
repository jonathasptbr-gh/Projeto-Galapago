# RV-M — otimização de método (levantamento)

Frente RV-M da [revisão depois da Fase 1](../ROADMAP.md#revisão-depois-da-fase-1-agendada-pelo-operador):
algoritmos e trabalho de CPU **fora do quadro de desenho** (geração de chunk,
preparo no Worker, montagem da cena, streaming). Só levanta: nenhum arquivo do
jogo foi alterado. Base: `main` em `ce565f8` (2026-12-14). O desenho por
quadro (GPU, draw calls, shaders) é da RV-D.

**Como foi medido**
- **Node** (container de 4 núcleos, x86): um harness temporário no `web/bench/`,
  rodado sozinho pela config do bench (um worker) e apagado depois. Cronometra
  cada etapa por chunk e por janela, conta as chamadas entre módulos aos campos
  puros (`vi.spyOn` nos namespaces, com o ponto `(x, z)` para contar repetidos)
  e grava perfis de CPU (`node:inspector`, self time por função). Semente 42,
  janela do selo `(112, -128)`, perfil de flora F1 com o resumo do asset real.
- **Chromium** (o do container, SwiftShader): `vite preview` do build, o lobo
  andando em linha reta para leste por 96–160 células a 3,44 células/s (trote,
  `mover.velocidade` 110 px/s), 5,84 (sprint 1,7×) e 12 (estresse), com
  `pipeline.render` trocado por nada — mede só a CPU do jogo e do streaming,
  não o desenho. Coletados: intervalos de `requestAnimationFrame`, `longtask`
  e os registros `GALAPAGO_PREFETCH`, `GALAPAGO_JANELA` e `GALAPAGO_TAREFA`.
- **Protótipo descartável** do maior custo (`pontoNoRio`), numa cópia fora do
  repositório, só para medir o ganho do lote M-L1 e provar o hash igual.
- O CPU do container é várias vezes mais rápido que o de um celular médio;
  onde a conta importa, uso **×3 a ×5** como faixa do aparelho (estimativa,
  não medida).

## Resumo

| # | custo | onde roda | medido (desktop) | lote |
|---|---|---|---|---|
| 1 | `pontoNoRio` (distância ao rio, varredura linear) dentro de `aguaEm` | Worker **e** boot na thread principal | 52% do self time do boot; `margemDoChunk` 140–345 ms por chunk com água | **M-L1** |
| 2 | Boot monta os 25 chunks na thread principal, sem Worker | principal (tela de carregamento) | 7,7–8,8 s até o primeiro quadro (Chromium); `construirCenaJanela` ~7 s de montagem (Node) | **M-L3** |
| 3 | O Worker refaz a janela inteira a cada troca (20 dos 25 chunks já conhecidos) | Worker | `gerarJanela` 50–1000 ms + vegetação 110–130 ms por troca; num shift de 5 chunks é 81% do preparo | **M-L4** |
| 4 | Mesmos pontos consultados várias vezes nos campos puros | Worker e principal | `aguaEm` ×5,0, `elevacao` ×3,8, `aguaPodeTocar` ×3,4, `fbm` ×3,3 por ponto distinto | **M-L5** |
| 5 | Flora planejada pelo Worker é jogada fora: o coordenador não repassa `floras` à cena | principal | 2–18 ms por troca no Chromium; até 34 ms num chunk (Node) | **M-L2** |
| 6 | Fase `dados` (Superfície e Água da janela) em etapas indivisíveis | principal | a **única** tarefa longa em cada percurso: 72–100 ms; `campoAguaDaJanela` 37 ms, `superficieDaJanela` 22 ms (Node) | **M-L6** |
| 7 | Prefetch para o lado errado andando em linha reta | Worker + principal | 2 de 12 preparos no sprint e 5 de 15 a 12 células/s foram para a janela de baixo | **M-L7** |
| 8 | Quadro da troca: fogo, copas e herança da janela | principal | 4–21 ms (copas+fogo 2–15, rebase/herança 1–8) | **M-L8** |

**Andar e correr em linha reta não trava no desktop**: com o Worker aquecido o
quadro da troca fica em 4–8 ms e o preparo inteiro em 0,15–0,5 s, muito antes
da borda. O que pesa é (a) o **boot**, (b) a **primeira** troca (Worker frio:
1,2–1,4 s) e (c) as etapas indivisíveis de 20–100 ms na thread principal, que
no celular viram 60–500 ms. As travadas que o operador vê ao andar são
compatíveis com (c) multiplicado pelo CPU do aparelho — **não verificado no
aparelho** (ver o fim).

## 1. Perfil medido

### 1.1 O que roda onde

| etapa | onde | quando |
|---|---|---|
| mapa da janela (`gerarJanela`: 25 `gerarChunk` + campo de relevo 161×161) | Worker; boot e fallback na principal | a cada troca, a janela inteira |
| vegetação da janela (`gerarVegetacao`) | Worker; boot e fallback na principal | a cada troca, a janela inteira |
| grama, relevo do chunk, margem d'água, beira viva, lâmina, plano da flora | Worker (só os chunks novos); boot, fallback e cratera na principal | por chunk novo |
| `Mundo`, `Superficie`, `Agua` da janela | principal, fase `dados`, uma etapa por quadro | a cada troca, a janela inteira |
| malhas (terreno, casca, lâmina, flora, grama, POIs) | principal, 7 jobs por chunk, orçamento de 5 ms | por chunk novo |
| herança (neve, água, escavações), fogo, alvos, copas das partículas | principal, **no quadro da troca** | a cada troca |
| upload à GPU | principal, no primeiro desenho do chunk | não medido aqui (render desligado) |

### 1.2 Por janela (Node)

| peça | ms | nota |
|---|---|---|
| `gerarJanela` | 50–1 026 | depende da água na área: 25 `gerarChunk` 87–213 ms + `campoDoJogo` 31–338 ms (aquecido); frio, com as bacias ainda sem cache, passa de 1 s |
| `gerarVegetacao` (densidade do jogo) | 110–130 | 166 árvores na janela do selo |
| `prepararJanela` 25 chunks (boot ou teleporte) | 5 340 | mapa 815, vegetação 110, grama 1 520, relevo+margem+lâmina 2 786, flora 110 |
| `prepararJanela` 5 chunks (troca de 1 chunk) | 1 264 | mapa **1 027**, vegetação 128, grama 104, relevo 4, flora 1 |
| `prepararJanela` 9 chunks (troca diagonal) | 3 390 | grama 1 906, relevo 670 |
| `mundoDaJanela` / `superficieDaJanela` / `campoAguaDaJanela` | 0,4 / 22 / 37 | thread principal, fase `dados` |
| alvos / herança / `fogoDaJanela` (+cópia) / copas | 0,4 / 7,4 / 4,9 (6,8) / 1,7 | thread principal, quadro da troca |
| `structuredClone` da resposta do Worker | 2,4–2,5 | 2,9 MB transferidos (5 chunks), 15,5 MB (25); a parte copiada tem ~0,14 MB |
| `JSON.parse` dos assets da flora | 18 + 19 + 13 + 36 | `flora`, `flora_f1`, `flora_estilo`, `flora_t3` (melhor de 5) — ~1% do boot |

### 1.3 Por chunk (Node, os 25 chunks da janela do selo, 14 com água)

| peça | mediana | p90 | máx. | soma 25 |
|---|---|---|---|---|
| `gerarChunk` | 4,3 | 8,3 | 366 (bacias frias) | 473 |
| `relevoDoChunkNaJanela` | 17 | 64 | 136 | 615 |
| **`margemDoCampo`** | **141** | **195** | **280** | **3 410** |
| `vivaDoCampo` (beira viva) | 3,5 | 11 | 17 | 125 |
| `laminaDoCampo` | 38 | 48 | 73 | 858 |
| grama de 1 chunk sozinho | 133 | 196 | 383 | 3 275 (em região única: 1 520) |
| `planejarFlora` (flora + sub-bosque + beira + caídos) | 5,0 | 20 | 34 | 206 |
| `floraTipada` (buffers) | 0,1 | 0,1 | 0,4 | 2 |
| `obstaculosNaAgua` | 0,5 | 7 | 8 | 57 |

`margemDoCampo` chama `aguaComBordaEm` em **2 025** vértices (halo 45×45 para
uma malha de 33×33: 86% a mais, e o halo é refeito pelo vizinho) e `aguaEm`
**4 833** vezes por chunk.

### 1.4 Boot

- **Chromium:** 7,7–8,8 s da navegação até o primeiro quadro (3 medidas),
  tudo na thread principal: `construirCenaJanela` → `montar` → `passo(Infinity)`.
- **Node** (`construirCenaJanela` com a flora F1): montagem 7,0 s — terreno
  5,3 s (relevo + margem), lâmina 1,2 s, flora 0,53 s, grama 5 ms (o lote vem
  pronto de `gramaDosChunks`). Perfil (self time): **`pontoNoRio` 52%**, GC
  13%, `pocaDoLago` 2,6%, `aguaEm` 1,5%.
- No celular, ×3 a ×5: **25 a 45 s** de tela de carregamento (estimado).

### 1.5 Andando e correndo (Chromium, render desligado)

| velocidade | células | quadros | intervalo méd./p99/máx. (ms) | tarefas longas | trocas | maior quadro da troca |
|---|---|---|---|---|---|---|
| 3,44 c/s (trote) | 96 | 1 671 | 16,7 / 16,8 / 100 | 1 (100 ms) | 5, todas pré-construídas | 20 ms |
| 5,84 c/s (sprint) | 160 | 1 642 | 16,7 / 16,8 / 67 | 1 (74 ms) | 9, todas pré-construídas | 21 ms |
| 12 c/s (estresse) | 160 | 796 | 16,7 / 16,8 / 67 | 1 (75 ms) | 9, todas pré-construídas | 16 ms |

- **Worker por troca:** 1,2–1,4 s na primeira (JIT e bacias frios), depois
  0,1–0,56 s. Preparo total (Worker + `dados` + cena) 0,13–1,6 s. A
  pré-construção começa 40 células antes do disparo: 11,6 s de folga no trote,
  6,8 s no sprint. No celular (×3 a ×5) a primeira troca no sprint fica
  justa: 4–7 s de preparo para 6,8 s de folga (estimado).
- **A tarefa longa é sempre uma etapa da fase `dados`**
  (`GALAPAGO_TAREFA prefetch_frame` 72–98 ms, na segunda troca; as outras ficam
  em 20–35 ms). Cada etapa (Mundo, Superfície, Água) é uma chamada só: o
  orçamento de 5 ms não a corta.
- **Quadro da troca:** 3,4–21 ms; `copas` (partículas + `trocarFogo`) 2–15 ms
  e `rebase` (inclui `herdarSobreposicao`) 1–8 ms. A cena (`aplicar`) fica em
  0–0,4 ms.
- **Prefetch perpendicular:** andando só para leste, o coordenador preparou
  `(160,-112)`, `(176,-112)`, `(192,-112)`, `(208,-112)`… (a janela de baixo):
  o lobo estava a ~28 células da borda sul, dentro dos 40 da antecedência.
  Cada um custou 87–486 ms de Worker, 5–35 ms de `dados` e 2–24 ms de
  montagem, e atrasou o preparo da janela certa.
- **Flora no quadro:** a etapa `flora` da montagem gastou 2–18 ms por troca,
  porque a cena replaneja (ver 1.9).

### 1.6 Montagem no quadro (Node, jobs de 5 chunks novos com os dados do Worker)

37 jobs, 9–12 ms no total; nenhum passa de 16 ms. Sem os dados do Worker
(fallback, cratera, selo novo depois do pedido) cada chunk paga na thread
principal margem 141–280 ms, lâmina 38–73 ms e flora até 34 ms, **num job
só**: são esses os picos de centenas de ms.

### 1.7 Consultas repetidas a campos puros

Chamadas entre módulos num `prepararJanela` de 25 chunks (janela `(160,-80)`);
chamadas dentro do próprio módulo não entram na conta, então o real é maior.

| função | chamadas | pontos distintos | repetição |
|---|---|---|---|
| `hidrografia.aguaEm` | 76 331 | 15 268 | ×5,0 |
| `campo.elevacao` | 145 736 | 38 202 | ×3,8 |
| `ruido.ruidoValor` | 678 987 | 188 708 | ×3,6 |
| `hidrografia.aguaPodeTocar` | 127 163 | 36 937 | ×3,4 |
| `ruido.fbm` | 851 350 | 255 045 | ×3,3 |
| `relevo.alturaProcedural` | 57 690 | 28 397 | ×2,0 |
| `hidrografia.hidroEm` / `relevo.hidroDoRelevo` | 24 531 | 12 807 | ×1,9 |
| `campo.umidade`, `campo.pesosBioma`, `habitat.pesosHabitat` | 24 531 | 13 752 | ×1,8 |
| `relevo.aguaFixaEm` | 37 448 | 21 373 | ×1,8 |
| `altura_jogo.alturaChao` | 24 064 | 14 295 | ×1,7 |
| `relevo.aguaComBordaEm` | 30 704 | 19 420 | ×1,6 |

Origem da repetição: `aguaFixaEm`, `aguaComBordaEm` e `alturaProcedural`
chamam `aguaEm` separadamente no mesmo ponto (ela já calcula água, borda e
chão juntas); o halo de cada chunk refaz os pontos do vizinho; o mapa
(`gerarJanela`) e a região de pesos (`gerarRegiao` com memória nova) geram os
mesmos chunks duas vezes no mesmo preparo.

### 1.8 Alocação e GC

- GC: 6–13% do self time nos perfis.
- `pontoNoRio` cria um objeto `PontoRio` a cada segmento que melhora a
  distância (dezenas por chamada, milhões por janela).
- Por janela: `alturas` (`number[][]`), `biomas` (6 400 strings em
  `string[][]`) e `celulas` (strings) refeitos inteiros a cada troca;
  `superficieDaJanela` e `campoAguaDaJanela` também.
- 2,9 MB de buffers novos a cada troca de 5 chunks (15,5 MB no preparo de 25).

### 1.9 Cache e recálculo à toa

- **`floras` do Worker descartadas:** `prepararJanela` planeja a flora dos
  chunks pedidos e a transfere, mas `CoordenadorJanela.atualizarPrefetch`
  monta o `DadosConteudo` só com `chunksMapa` e `margens`
  ([`coordenador_janela.ts`](../../web/src/coordenador_janela.ts), fase
  `dados`). `criarChunk` não acha `floraDada` e chama `sistemaFlora.montar`
  na thread principal. A paridade do caminho preparado já é testada
  (`flora_worker.test`).
- **Janela refeita do zero a cada troca no Worker:** 20 dos 25 chunks, o campo
  de relevo e a vegetação já foram calculados no preparo anterior. O Worker é
  persistente, mas não guarda nada entre pedidos além do cache de bacias da
  hidrografia.
- **Chunks gerados duas vezes no mesmo preparo:** `prepararJanela` usa
  `gerarJanela` (que joga fora os chunks) e uma `MemoChunks` nova para as
  regiões.
- **Cache de bacias** (`descreverBacia`): ao passar de 256 entradas é
  **esvaziado inteiro** (`cache.clear()`), não por antiguidade. Uma viagem
  longa paga de novo, num preparo só, as bacias em volta (o `gerarChunk` frio
  chegou a 366 ms).
- **Superfície e Água** da janela inteira refeitas a cada troca, embora 80%
  das células venham da janela anterior (a herança copia o estado vivo; o
  estático — chão médio, rio fixo, banhado — é recalculado).

### 1.10 Complexidade

- `pontoNoRio`: percorre os blocos do rio **na ordem do rio** e só poda o bloco
  cuja caixa já está mais longe que o melhor achado; como o melhor começa em
  `Infinity` e o bloco mais perto costuma vir depois, a poda chega tarde. É
  linear no comprimento do rio, chamada por ponto e por rio que cobre o ponto
  (sem `limite` em `aguaEm`).
- Nenhum laço O(n²) achado no caminho da geração: os `filter`/`indexOf` são
  sobre listas pequenas (árvores de um chunk, 25 chunks).

## 2. Ranking

1. **`pontoNoRio`** — 52% do boot, o grosso da margem (3,4 s somados nos 25 chunks medidos
   peça a peça) e do Worker em área de água. O protótipo (busca dos
   blocos pela distância da caixa, parada quando a caixa passa do melhor,
   desempate pelo menor índice como antes, sem objeto por segmento) deu **hash
   idêntico** e: `margemDoChunk` em 5 chunks do lago **1 412 → 294 ms (−79%)**;
   varredura de `alturaProcedural` em 3 sementes **7 627 → 4 624 ms (−39%)**.
   Os dois tempos foram medidos com o suite rodando em paralelo: a razão vale,
   o absoluto não.
2. **Boot na thread principal** — 7,7–8,8 s no desktop.
3. **Janela refeita no Worker** — 81% do preparo de uma troca comum.
4. **Repetição nos campos puros** — ×1,6 a ×5 por ponto.
5. **Etapas indivisíveis na thread principal** — fase `dados` (até 100 ms),
   flora replanejada (até 34 ms), quadro da troca (até 21 ms); e, sem os dados
   do Worker, a margem inteira num job (até 280 ms).
6. **Prefetch perpendicular** — Worker e quadro gastos à toa, atraso da janela
   certa.

## 3. Lotes propostos

Regra de todos: imagem e mecânica iguais. A prova é **igualdade byte a byte**
(hash dos arrays) antes e depois, em várias sementes e janelas, mais o gate.
Ganhos estimados no desktop; no celular a proporção deve ser parecida.

| lote | o que muda | ganho estimado | risco | arquivos | prova |
|---|---|---|---|---|---|
| **M-L1** | `pontoNoRio`: blocos em ordem de distância da caixa com parada antecipada; desempate pelo menor índice; resultado em escalares e um objeto só no fim | margem −70 a −85%; boot −3 a −4 s; Worker em área de água −30 a −40%; testes de margem e boot mais rápidos | **baixo** (protótipo já deu hash igual) | `sim/mapa/hidrografia.ts` | teste novo: hash de `margemDoChunk`/`laminaDoCampo`/`alturaProcedural` em 3 sementes e 6+ chunks com rio, lago e pântano, contra o valor gravado antes da troca; bench com limite novo da margem |
| **M-L2** | repassar `floras` do preparo ao `cena.preparar` (uma linha) | 2–34 ms por chunk novo saem da thread principal | **baixo** | `coordenador_janela.ts` | `coordenador_janela.test`: o `DadosConteudo` recebe `floras`; `flora_worker.test` já prova a paridade das malhas |
| **M-L3** | boot pelo Worker: a tela de carregamento pede `prepararJanela` dos 25 chunks (em 2 a 4 Workers, por fileiras: a flora e a grama de um chunk não dependem dos outros) e monta com os dados prontos; sem Worker, o caminho síncrono de hoje | boot 8,7 s → ~2–3 s no desktop (com M-L1), estimado | **médio** (ordem do boot, asset da flora antes do resumo, fallback) | `main.ts`, `mundo_chunks.ts`, `prefetch_worker.ts` | `cache_chunks`: boot com dados preparados = boot síncrono, malha a malha; smoke e2e |
| **M-L4** | Worker com memória entre pedidos: chunks do mapa (LRU), ladrilhos do campo de relevo por chunk (a treliça é global: mesmos Float32) e a memória das regiões semeada pelos chunks de `gerarJanelaComChunks`; cache de bacias por antiguidade, não `clear()` | troca comum −50 a −80% de Worker (o mapa é 81% dela) | **médio** (memória; o campo montado de ladrilhos tem de ser idêntico ao de uma vez) | `prefetch_worker.ts`, `sim/mapa/preparo.ts`, `janela.ts`, `altura_jogo.ts`, `hidrografia.ts` | teste: `gerarJanela` com e sem memória, todos os arrays iguais, em caminhada de 10 trocas e 3 sementes. A vegetação fica fora até provar que não depende da janela (alisamentos da janela) |
| **M-L5** | uma consulta de água por ponto: `aguaEm` memorizada por ponto da treliça (0,5 u) num campo por chunk com halo, compartilhado por margem, lâmina, viva, campo de relevo e `aguaFixaEm`/`aguaComBordaEm`; `aguaPodeTocar` por bloco | Worker e boot −30 a −50% depois do M-L1 (estimado pela repetição ×5) | **médio** (chave exata do ponto; memória por chunk) | `sim/mapa/relevo.ts`, `margem_chunk.ts`, `hidrografia.ts` | os mesmos hashes do M-L1 |
| **M-L6** | fase `dados` fatiada ou no Worker: o estático da Água (chão médio, rio fixo, direção, velocidade) e da Superfície (banhado, copas) em buffers do Worker; a thread principal só monta. Alternativa menor: `campoAguaDaJanela` e `banhadoDaJanela` por fileiras, uma fatia por quadro | some a única tarefa longa medida (72–100 ms desktop) | **médio** | `mundo_chunks.ts`, `coordenador_janela.ts`, `sim/mapa/preparo.ts`, `sim/agua.ts`, `sim/superficie.ts` | Agua e Superfície montadas dos buffers = montadas hoje, campo a campo; `continuidade`/`agua_b1` |
| **M-L7** | prefetch pela direção do movimento: andando, mira a borda para onde o corpo vai (já há `corpoAnterior`); a mais próxima só parado | Worker e quadro sem os preparos perpendiculares; a janela certa chega antes | **baixo** | `coordenador_janela.ts`, `sim/mapa/gerenciador.ts` | `coordenador_janela.test` e `gerenciador.test` com relógio e worker falsos: andar reto não pede a janela perpendicular; parado, o comportamento de hoje |
| **M-L8** | quadro da troca mais leve: `fogoDaJanela` e as copas das partículas calculados na fase `dados` (puros do mapa, da vegetação e dos selos); fica no quadro só a cópia da sobreposição | −5 a −15 ms por troca (desktop) | **baixo** | `main.ts`, `coordenador_janela.ts` | fogo e copas iguais aos de hoje; `fogo_janela.test` |
| **M-L9** | cratera (`refazerChunks`) sem montar o chunk inteiro num quadro: margem e lâmina pelo Worker ou em jobs nos quadros seguintes | −150 a −300 ms no quadro do tiro em área de água (antes do M-L1) | médio (a cratera aparece um ou dois quadros depois; hoje aparece no mesmo) | `mundo_chunks.ts`, `main.ts` | `edicao_relevo` igual; **decisão** se o atraso de 1–2 quadros é aceitável |
| **M-L10** | o harness desta medição vira bench informativo (custo por peça de chunk e o perfil do boot) | vigiar regressão | nenhum | `web/bench/` | — |

Ordem sugerida: **M-L1 → M-L2 → M-L7** (baratos, baixo risco), depois
**M-L3**, **M-L6**, **M-L4/M-L5** (mexem no formato dos dados) e M-L8/M-L9.
M-L1 e M-L5 mexem no mesmo arquivo: lotes separados, um depois do outro.

## 4. Testes lentos

Suite inteiro, 2026-12-14: 1 367 casos verdes, 241 s de parede (parte do
tempo com o bench desta frente rodando junto, então os tempos estão
inflados). 47 casos passam de 5 s.

| caso | s | o que pesa | como baratear sem afrouxar |
|---|---|---|---|
| `margem_l11` (3 sementes) | 9,7–13,2 | margem e grama da praia | M-L1 |
| `flora_fallback` | 12,3 | dois boots de cena (sem asset) | M-L1 (o terreno é 75% do boot) |
| `pantano_r4` (2 casos) | 11,8 | hidrografia do banhado | M-L1, M-L5 |
| `cache_chunks` boot | 11,4 | `construirCenaJanela` | M-L1; M-L3 não muda o teste (o boot síncrono continua) |
| `edicao_relevo` (2 casos) | 10,9–11,3 | boot + chunks refeitos | M-L1 |
| `margem_r2`, `margem_cb2` | 10,2–10,6 | margem e grama | M-L1 |
| `t1_porte` (metades) | 7,6–9,8 | `prepararJanela` de meia janela | M-L1, M-L4 |
| `prefetch_janela` | 9,5 | `prepararJanela` inteiro | M-L1 |
| `agua_a7e`, `agua_a7d` | 7,0–9,0 | 150 s de simulação da água | não é geração; não perfilado aqui (sugestão: perfil de `Agua.passo`) |

Arquivos mais longos: `t1_porte` 62,6 s, `prefetch_janela` 51,0 s,
`edicao_relevo` 43,7 s, `margem_l11` 43,1 s, `hidrografia` 38,9 s.

O que barateia de verdade é o **código** (M-L1 sozinho deve tirar 30–50% dos
casos de margem e boot, estimado); a regra do guia ("caso de ~10 s sozinho se
divide, não ganha limite") continua. Depois do M-L1, os casos que hoje são
uma chamada só (`construirCenaJanela`, `prepararJanela` inteiro) devem cair
para perto de 3–5 s e deixam de precisar de divisão. Os hashes do M-L1
entram como teste novo e barato (só pontos), não como mais janelas inteiras.

## Para outras frentes

- **RV-B:** as `floras` preparadas pelo Worker não chegam à cena (1.9). Está
  aqui como M-L2 por ser custo; se a RV-B tratar como bug, é o mesmo lote.
  E o `cache.clear()` das bacias ao passar de 256 (1.9).
- **RV-D:** o upload à GPU não foi medido (render desligado). Cada troca cria
  ~2,9 MB de buffers novos em ~90 malhas instanciadas de flora mais grama,
  terreno, casca e lâmina dos 5 chunks; o upload acontece no primeiro quadro
  em que cada malha é desenhada (inclusive na passada da sombra). Medir no
  aparelho se esse quadro trava. No laço por quadro,
  `cenaJanela.obstaculosAgua()` faz `flatMap` dos 25 chunks a cada quadro com
  respingos ligados.
- **RV-C:** o `JSON.parse` dos quatro assets da flora custa ~86 ms no desktop
  (`flora_t3` 36 ms), ~1% do boot; o ganho do formato binário (A3) é mais de
  memória e rede que de CPU.

## Não verificado

- **Nada foi medido no celular.** Os fatores ×3 a ×5 são estimativa; os tempos
  absolutos são de um container x86 de 4 núcleos.
- **Desenho e upload à GPU:** o Chromium rodou com `pipeline.render` desligado.
- **Caminhada com curvas, ida e volta, teleporte** e o lobo parado perto de um
  canto não foram percorridos; só linha reta para leste na semente 42.
- **Ganhos de M-L3 a M-L9** são estimativas; só o M-L1 tem protótipo medido.
- **Memória** (heap do Worker com as memórias do M-L4/M-L5) não foi medida.

## Decisões para o operador

- **M-L9:** a cratera do tiro pode aparecer 1–2 quadros depois do impacto (em
  troca de não travar)? Hoje aparece no mesmo quadro.
- O resto não muda nada visível nem mecânico; a ordem dos lotes fica com a
  gerência.
