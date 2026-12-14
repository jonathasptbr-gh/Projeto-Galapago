# RV-B — revisão de código e caça a bugs (levantamento)

Frente RV-B da [revisão depois da Fase 1](../ROADMAP.md#revisão-depois-da-fase-1-agendada-pelo-operador).
Esta etapa só levanta: nenhum arquivo do jogo foi alterado. Base: `main` em
`ce565f8` (2026-12-14). Gate verde nessa base (`tools/testes.sh`: 133
arquivos, 1367 testes, build ok).

**Como foi feito.** Leitura do código em quatro fatias (estado inicial e
eventos; chunks, determinismo e vazamentos; água, beira e shaders; regras de
jogo, calendário e `tools/`), com foco no que entrou de T2 a GL3a. Cada
achado traz arquivo:linha, o defeito, o cenário que falha, a severidade, a
prova e a correção sugerida.

- **CONFIRMADO:** um teste de rascunho reproduziu o defeito, ou o caminho foi
  lido inteiro.
- **PROVÁVEL:** o mecanismo está no código, mas depende de GPU, distância ou
  corrida e não foi reproduzido.

Os testes de rascunho ficaram fora do repositório. Cada achado diz qual teste
entra no lote de correção.

**Severidade**
- **quebra:** o jogo, uma regra ou uma ferramenta falha.
- **visual:** a imagem sai errada, mas a regra está certa.
- **risco latente:** hoje não aparece, mas aparece com uma mudança previsível
  ou numa condição rara.

## Resumo

| severidade | qtd | achados |
|---|---|---|
| quebra | 5 | B1 pulo sobe falésia · B2 árvore fantasma na cratera · B3 jogo não abre sem `localStorage` · B4 `patch.mjs` grava pela metade · B5 `pow` negativo na espuma da beira |
| visual | 11 | B6–B16 |
| risco latente | 10 | B17–B26 |

## Quebra

### B1 · Pulo manual sobe falésia de qualquer altura — CONFIRMADO
- **Onde:**
  - `web/src/sim/corpo.ts:1810-1812`: em `_passoComDesvio` no ar, só confere `mundo.dentro`;
  - `corpo.ts:2002-2003`: o mesmo em `_avancarInercia`;
  - `_cmdPular` e `_atualizarPulo` (2120-2138).
- **Defeito:** o pouso do pulo manual (toque duplo, `gestos.json`) nunca é
  validado. `Mundo.pousoValido` e `Mundo.pouso` (`sim/mundo.ts:283-310`) só
  servem ao pulo automático, e `pouso` nem tem quem chame.
- **Cenário:** o lobo é barrado na base de um paredão de 0,4 → 6,4 u. Com um
  toque duplo, ele termina em cima: sobe 6,0 u, e o limite `puloSobe` é 0,8.
- **Prova:** teste em `sim/corpo.test.ts`. Rota contra o paredão, `pular`,
  avançar até o pouso, e esperar `altura − alturaDecolagem ≤ puloSobe`. Hoje
  falha com 6,0 > 0,8.
- **Correção:**
  - guardar a decolagem em `_iniciarPulo`;
  - no fim do pulo, se `!mundo.pousoValido(decolagem, pos)`, usar
    `mundo.pouso(...)` ou voltar à decolagem;
  - aplicar a mesma regra à inércia no ar.

### B2 · Árvore fantasma no fundo da cratera pela pré-construção — CONFIRMADO
- **Onde:** `web/src/sim/mapa/preparo.ts:183-187`. O `prepararJanela`
  (Worker) chama `gerarVegetacao` sem `removerArvoresDasCrateras`. O caminho
  síncrono aplica a remoção (`mundo_chunks.ts:157-166`).
- **Efeito:** a lista vai para `construir.mundo` (`coordenador_janela.ts:561`)
  e daí para a colisão, os alvos, as copas da chuva e da neve e o fogo. A flora
  não desenha essa árvore (`flora_plano.ts:427`). Sobra um tronco invisível
  que bloqueia a passagem e uma copa fantasma que pode queimar.
- **Cenário:** cavar uma cratera sobre uma árvore e andar até a troca de
  janela. A árvore volta na `Mundo`.
- **Corrida extra:** se o selo acontece com o pedido ainda na fase `pedido`,
  `pre.mapa` é null e `main.ts:1087-1101` pula o `limparCrateraDaJanela`.
  Isso falha mesmo depois de corrigir o Worker.
- **Prova:** teste comparando `prepararJanela` com `gerarVegetacaoDaJanela`
  na mesma janela e com o mesmo selo. Hoje sobram 2 árvores no fundo pelo
  Worker e 0 pelo caminho síncrono.
- **Correção:**
  - levar `removerArvoresDasCrateras` para `sim/` e aplicá-la em
    `prepararJanela`;
  - em `construir.mundo` (`main.ts:1180`), remover as árvores de
    `crateras(edicoesRelevo)` depois de `sincronizarCampo`. Isso fecha a
    corrida.

### B3 · `localStorage` lido sem proteção no carregamento do módulo — CONFIRMADO (lido)
- **Onde:** `web/src/main.ts:176` (qualidade), `:249`, `:437` e `:455`, todos
  no topo do módulo. Também `:1017` (`carregarEdicoesRelevo`, fora do `try`) e
  as gravações em `:1247`, `:1271`, `:1340` e `:1418`.
- **Defeito:** o próprio arquivo tem `lerPreferencia`/`gravarPreferencia` com
  `try`, que existem exatamente para isso. Esses acessos não os usam.
- **Cenário:** cookies bloqueados para o site no Chrome (o getter lança
  `SecurityError`) ou Firefox com o armazenamento desligado. A avaliação do
  módulo para na linha 176 e aparece "ERRO NO PORT". O jogo não abre.
- **Cenário secundário:** em `cicloQualidade`, um `setItem` que lança (cota
  cheia) deixa a variável avançada sem o perfil aplicado.
- **Severidade:** quebra, só nessas configurações de navegador.
- **Prova:** teste com `vi.stubGlobal('localStorage', …)` cujo getter lança,
  antes do import. Ou extrair a leitura inicial para uma função testável.
- **Correção:** todos os acessos passam por `lerPreferencia` e
  `gravarPreferencia`. Em `cicloQualidade`, aplicar o perfil antes de gravar.

### B4 · `tools/patch.mjs` em lote não é atômico, e o `--check` não encadeia — CONFIRMADO
- **Onde:** `tools/patch.mjs:58-88`. Cada edição lê, confere e grava antes da
  próxima.
- **Cenário A:** `[{b "um"→"UM"}, {b "tres"→"3"}]` termina com exit 2, mas o
  arquivo já ficou com "UM". O cabeçalho diz "nada é gravado se a conferência
  falhar".
- **Cenário B:** `--check` com `[{c "aa"→"ab"}, {c "ab"→"X"}]` diz "não
  encontrado", mas a execução real passaria. O inverso também acontece.
- **Prova:** caso novo em `tools/patch.test.mjs` com as duas sequências.
- **Correção:** aplicar tudo num mapa `arquivo → texto` em memória e gravar só
  no fim, se todas as edições passarem. O `--check` usa o mesmo mapa.

### B5 · `pow` com base negativa na espuma da beira — PROVÁVEL (depende da GPU)
- **Onde:** `web/src/agua_relevo_view.ts:891`:
  `exp(-pow((dMargem - vaivem) / 0.035, 2.0))`.
- **Defeito:** no GLSL ES, `pow(x, y)` é indefinido para `x < 0`, e a base é
  negativa em toda a faixa da linha d'água. Funciona onde o compilador troca
  por `x*x`. Onde o compilador usa `exp2(y·log2 x)`, sai NaN (risco no
  ANGLE/Metal do iOS e em drivers móveis).
- **Cenário:** a beira de todo lago, rio, poça e cheia vira uma faixa de
  espuma branca chapada, ou sai em pixels pretos, em vez da linha fina.
- **Prova:** não dá para provar no vitest. O teste é no aparelho ou com uma
  captura no Safari do iOS. É o único `pow` de base possivelmente negativa nos
  shaders (grep conferido).
- **Correção:** `float q = (dMargem - vaivem) / 0.035; … exp(-q * q) …`.
  Custo zero.

## Visual

### B6 · Teto do recuo calculado sem halo: degrau na linha d'água na divisa — CONFIRMADO
- **Onde:** `web/src/sim/mapa/margem_chunk.ts:220-246` (`tetoDoRecuo`). Vira o
  atributo `beiraRecuo` em `terreno_relevo_view.ts:584` e é lido em
  `agua_relevo_view.ts:874`.
- **Defeito:** o gradiente da margem é percorrido só dentro do array do chunk,
  com a coordenada presa à borda. O mesmo vértice da divisa recebe tetos
  diferentes nos dois chunks. A `margem` e a `viva` usam halo; o teto não.
- **Cenário:** semente 42, chunks (2,12)|(3,12), z = 22..24. A dá teto 0,2 e
  B dá 0. Aparece um degrau reto de até 0,2 u na linha d'água, alinhado à
  grade de chunks, que é o defeito que o R7 queria eliminar.
- **Prova:** teste de costura nas sementes 42, 7 e 1234 (594 vértices de
  divisa): 0 diferenças nos 16 canais da `viva` e 21 diferenças no teto. O
  teste é `expect(difsTeto).toBe(0)`.
- **Correção:** calcular o teto em `margemDoCampo` sobre o array com halo
  antes do recorte (o halo de 3 u cobre o alcance de 1 u) e guardá-lo junto da
  margem, no cache `MARGENS` e no Worker.

### B7 · Temperatura em degrau na virada de estação — CONFIRMADO
- **Onde:** `web/src/sim/tempo.ts:364-366`. A base vem de uma tabela por
  estação, sem interpolação. Quem consome é `sim/clima.ts:394`: chuva ou neve,
  `superficie.passo` e neve da copa.
- **Cenário:** em 2 s de jogo à meia-noite da virada:
  - outono → inverno: 11,2 → −1,8 °C;
  - inverno → primavera: −0,8 → 16,2 °C.

  Uma chuva vira neve no quadro seguinte, e a neve do chão derrete de golpe.
- **Prova:** teste em `sim/tempo.test.ts`: `|ΔT| < 1 °C` entre t e t + 2 s em
  cada virada. Hoje dá +9, −13, −13 e +17.
- **Correção:** interpolar a base pela fração do ano, com cosseno anual ou
  linear entre os centros das estações. **Decisão do operador:** a forma da
  curva anual muda o clima de cada estação (ver lotes).

### B8 · Paleta da folhagem e `uQueda` em degrau na virada — CONFIRMADO (lido)
- **Onde:** `web/src/folhagem_view.ts:229-233` e `sim/folhagem.ts:139`
  (`paletaDaEstacao` com a estação inteira).
- **Cenário:** no dia 56, às 00:00, a copa passa de verde para laranja num
  quadro, e a `queda` da copa sem T3 vai de 0 a 0,45. Só a `uQuedaT3` é
  contínua (`desfolhaGradual`).
- **Prova:** `atualizarFolhagem` em 55,99 e em 56,0 dias, comparando
  `uCopaA` e `uQueda`.
- **Correção:** misturar as paletas da estação atual e da seguinte numa rampa
  pela fração do ano.

### B9 · Na copa sem T3, a sombra ignora a queda das folhas — CONFIRMADO
- **Onde:** `web/src/flora_detalhada.ts:596-601` (`criarSombraCurva`), usado
  em `:709-711` e `:863`.
- **Defeito:** a cor da copa some por árvore quando
  `hashFolha(...) < uQueda` (`folhagem_view.ts:108-114`). O material de
  profundidade só aplica a curva.
- **Cenário:** qualidade BAIXA, ou ALTA/MÉDIA depois da queda segura do B31.
  No inverno, cerca de 70% das caducas ficam nuas no desenho, mas a sombra
  continua de copa cheia.
- **Prova:** teste que confirma que o shader de profundidade da copa caduca
  contém `uQueda`. Hoje não contém.
- **Correção:** injetar `uQueda` e `hashFolha` no material de sombra das copas
  rígidas e zerar `transformed` como no de cor. A conífera usa uma variante
  com `uQueda` = 0.

### B10 · Sombra longe da origem: a origem flutuante não cobre a câmera de sombra — PROVÁVEL
- **Onde:** `web/src/origem_render.ts` parte só a vista da câmera principal. A
  câmera do sol segue o foco em coordenada absoluta (`mundo_chunks.ts:1764-1770`,
  `ceu_view.ts:604-608`), e a matriz de sombra é float32.
- **Medida:** emulação em float32, em texels do mapa de 4096:
  - 1 000 células: 0,008;
  - 20 000 células: 0,1–0,15;
  - 100 000 células: 1,2–1,4.

  O erro muda a cada quadro, então a borda da sombra treme.
- **Prova:** teste numérico da matriz em float32 (`Math.fround`) a 100 000
  células.
- **Correção:** ver o lote B-L7 (rebase grosso da cena).

### B11 · Hash `fract(sin(dot(p, …)))` com coordenada de mundo — PROVÁVEL (depende da GPU)
- **Onde:** `grama_view.ts:151-153` (usado em 791, 794, 930, 932 e 991),
  `folhagem_view.ts:69-71` (queda de folha, 112 e 125) e `copa_t3_view.ts:106`.
- **Emulação:** valores distintos numa grade de 200×200 instâncias:
  - na origem: 2 071;
  - a 20 000 células: 17;
  - a 100 000 células: 5.

  Com `uQueda` = 0,3, cai metade das folhas, e a queda vem em degraus. A cor
  A/B e o AO da grama ficam em faixas.
- **Evidência:** a água já sofreu isso e trocou para hash inteiro (comentário
  em `agua_relevo_view.ts:634-646`).
- **Correção:** reusar o `aguaHash` inteiro, ou uma semente por instância
  calculada na CPU.

### B12 · UV de detalhe a partir de coordenada de mundo — PROVÁVEL (conta confirmada)
- **Onde:** `chao_view.ts:364` e `378`, `terreno_relevo_view.ts:285-452`
  (escalas até 2,3) e `relevo_view.ts:186-187`, `350`, `372` e `408`.
- **Conta:** um varying em float32 a 100 000 células anda em passos de
  0,0078, o que dá 2,3 texels por passo na escala 2,3. A 20 000 células já é
  0,5 texel. O grão fica em blocos e o mip fica ruidoso.
- **Correção:** subtrair no shader de vértice uma origem uniforme, travada num
  múltiplo do período e calculada em float64, ou usar o rebase do B-L7.

### B13 · `refazerChunks` pula o chunk de fora da janela em uso pela pré-construção — PROVÁVEL
- **Onde:** `web/src/mundo_chunks.ts:1715-1720` (`continue` quando o campo
  atual não cobre o chunk e `usos > 0`).
- **Cenário:** um selo com `x + raio` entre 79,5 e 80 células da origem da
  janela. `chunksDoSelo` (raio + 1) inclui o vizinho de fora, que fica com a
  normal da divisa velha. Aparece uma linha de luz na emenda depois da troca,
  até o chunk ser despejado.
- **Correção:** refazer esse chunk com o `pre.mapa` da janela em preparo, que
  já está sincronizado.

### B14 · Inclinação da beira na divisa quando há selo perto — PROVÁVEL (baixa)
- **Onde:** `web/src/sim/mapa/margem_chunk.ts:113` e `:147`. O `inclinacaoEm`
  usa `alturaChao(c.campo, …)` com passo 0,5. Na borda, o ponto cai fora do
  campo e volta para `alturaJogoEm`, que é o procedural sem os selos T6.
- **Cenário:** uma cratera ou um aterro junto da divisa dá ao canal 9 da
  `viva` valores diferentes nos dois chunks, e a linha d'água ganha um
  degrau. Sem selo, o teste dá 0 diferença.
- **Correção:** a inclinação usa a altura do campo da janela, que inclui os
  selos.

### B15 · O vento forte do clima também liga em chuva e nublado — CONFIRMADO (baixo)
- **Onde:** `sim/vento.ts:426` (`forteDoClima`) e `sim/clima.ts:392`
  (`vento × (1 ± 0,15)`).
- **Cenário:** a chuva chega a 1,15 e ganha +0,15 de força de fundo, cerca de
  60% acima da brisa de ~0,25. Foram 841 de 6 403 amostras de
  limpo/nublado/chuva com vento acima de 1. O commit 448ca58 dizia "limpo e
  chuva intactos".
- **Prova:** teste varrendo os climas: `forteDoClima = 0` fora da tempestade e
  da ventania.
- **Correção:** aplicar `forteDoClima` ao alvo sem ruído, ou subir o limiar
  para 1,15.

### B16 · Pegada marcada com o lobo nadando — PROVÁVEL (baixo)
- **Onde:** `web/src/main.ts:1491`: `noChao = camada === 'superficie' &&
  !noAr()` não olha a água. O `sim/pegadas.ts:341` espera `noChao` falso no
  nado.
- **Cenário:** o lobo nada no banhado com o splat úmido. As marcas vão para o
  leito e ocupam vagas do teto de 384.
- **Correção:** `noChao &&= profundidadeAguaEm(...) < PROF_NADO`.

## Risco latente

### B17 · O primeiro quadro entra em `quadros_lentos` com o tempo de boot e da abertura — CONFIRMADO (lido)
- **Onde:** `main.ts:258` (`let last = performance.now()` no carregamento) e
  `:1604`. O `ignorarQuadroLento` começa falso.
- **Cenário:** esperar 30 s na tela da semente e depois usar GRAVAR DADOS. O
  `quadros_lentos[0]` sai com ~30 000 ms, um engasgo que não existiu. Afeta só
  o diagnóstico de calibração.
- **Correção:** `last = performance.now()` logo antes do primeiro
  `requestAnimationFrame(loop)`, ou começar ignorando.

### B18 · Um save mais novo é recusado e depois sobrescrito — CONFIRMADO (lido)
- **Onde:** `main.ts:1016-1041`. O `trocarSemente` (`:1119`) sempre grava.
- **Cenário:** a aba A está no build antigo e a aba B grava um save de versão
  mais nova. Na aba A, TROCAR SEMENTE grava `[]` por cima e as edições se
  perdem. Hoje só existem `VERSAO_SAVE=2` e `GERADOR=2`.
- **Correção:** marcar o save recusado por ser mais novo e não gravar
  enquanto ele existir. Gravar só quando houver edição.

### B19 · O descarte dos frutos apaga os buffers da geometria compartilhada — CONFIRMADO (lido)
- **Onde:** `web/src/frutos_view.ts:188-194`. O `geometry.dispose()` apaga
  `position`, `normal` e `uv` de `geometriaFruto` e `geometriaCogumelo`, que
  são compartilhados. O comentário diz o contrário.
- **Por que hoje funciona:** o VAO segura o buffer apagado, e o three reenvia
  para as geometrias novas. Um outro caminho de desenho, ou um WebGL que não
  segure o buffer, faz os frutos sumirem.
- **Correção:** `deleteAttribute` nos atributos compartilhados antes do
  `dispose`, como faz o `soltarEnvolta` (`flora_detalhada.ts:819-823`).

### B20 · `descartarObjetos` não chama `InstancedMesh.dispose()` — PROVÁVEL (vazamento)
- **Onde:** `web/src/mundo_chunks.ts:840-858`, na mata simples (sem o asset
  da flora). As `InstancedMesh` são criadas em `world_gen.ts:507`, `589` e
  `636`.
- **Efeito:** os buffers de `instanceMatrix` e `instanceColor` só saem com o
  GC. Sobra um conjunto por troca de janela.
- **Correção:** chamar `.dispose()` quando `isInstancedMesh`.

### B21 · O vigia de 15 s do prefetch descarta a resposta atrasada e enfileira de novo — PROVÁVEL
- **Onde:** `web/src/coordenador_janela.ts:460-467`.
- **Cenário:** num aparelho em que `prepararJanela` passa de 15 s, toda
  resposta chega com um id velho e é ignorada. A fila do Worker cresce, e a
  pré-construção nunca entrega.
- **Correção:** aceitar a resposta tardia da mesma origem, ou não reenviar
  enquanto o Worker estiver ocupado.

### B22 · `patch.mjs` aceita troca ambígua com ocorrências sobrepostas — CONFIRMADO
- **Onde:** `tools/patch.mjs:54`. A contagem por `split` ignora sobreposição.
- **Cenário:** no texto `x\n}\n}\n}`, o antigo `"}\n}"` casa em dois lugares.
  O patch conta 1, aplica e sai com 0.
- **Correção:** contar com `indexOf(old, i + 1)`.

### B23 · O guardião documental deixa passar alguns links quebrados — CONFIRMADO
- **Onde:** `tools/docs.mjs:128` (regex de link).
- **Não detecta:**
  - texto do link que quebra linha (`[a\nb](nao.md)`), inclusive com âncora;
  - link de referência (`[x][r]`);
  - colchete aninhado;
  - `<a href>`.
- **Hoje:** 0 casos no repositório. Mas a prosa é quebrada em ~78 colunas.
- **Correção:** aceitar `\n` no texto do link e um nível de colchete, e
  checar as definições `[r]: alvo`. Casos novos em `docs.test.mjs`.

### B24 · `tools/estado.sh --resumo` esconde a falha do site e as métricas — CONFIRMADO (lido)
- **Onde:** `tools/estado.sh:126` (o nome `'site'` no `tenta`) e `:172-174`
  (o filtro do resumo).
- **Cenário:** com o fetch do site falhando, a linha `site: desconhecido`
  some do `--ci --resumo`, que é justamente o aviso de publicação não
  verificada. O `--metricas --resumo` não imprime nada, e o script sempre sai
  com 0.
- **Correção:** dar ao `tenta` o nome `'site serve'`, ampliar o filtro e levar
  o erro ao código de saída.

### B25 · `tools/flora/t3.mjs`: `CELULA.solido` congelado no atlas do jogo — CONFIRMADO
- **Onde:** `tools/flora/t3.mjs:101`. O valor é calculado no carregamento com
  NE = 11. No atlas frio (8×2), a célula 55 cai fora: escreve fora do
  `Float32Array` sem erro, e a UV vai a v ≈ 3. Hoje nenhuma copa fria usa
  fita, então não aparece.
- **Do mesmo tipo:**
  - `frias.mjs:108` e `:192` dividem por `ramos − 1`, e `ramos: 1` dá NaN;
  - `copasT3` (`t3_pack.mjs:26`) descarta sem aviso uma espécie fora do atlas.
- **Correção:** getter em `solido`, guarda `ramos ≥ 2` e aviso no descarte.

### B26 · `tools/reavaliar.mjs` conta asset do produto como meia documentação — CONFIRMADO (lido)
- **Onde:** `tools/reavaliar.mjs:38` e `:82-84`. Commits só em `tools/`,
  `web/public/` ou `arte/` contam como "misto" (0,5 doc).
- **Efeito:** a regeneração de `flora_t3.json` puxa o sinal do método para
  amarelo ou vermelho.
- **Correção:** criar uma categoria "outros", fora de `docsShare`, ou ampliar
  o regex `PRODUTO`.

### Já registrado (não é achado novo)
Na troca de janela, a faixa nova nasce sem neve e sem serapilheira
(`sim/continuidade.ts:36-50`, só a umidade é preenchida). Está documentado em
[biomas](../conceito/biomas.md) e é parte do GL2 ("neve de equilíbrio").

## Conferido e sem defeito

- **Estado inicial:**
  - os uniforms da folhagem nascem coerentes e são reescritos a cada quadro;
  - a desfolha T3 vale 0 no dia 9;
  - a T3 liga e desliga ao vivo, com a queda segura cobrindo JSON, atlas e
    shader;
  - grama, chão, frutos, partículas e água recebem o estado atual ao nascer.
- **Qualidade ao vivo:** sem listener duplicado, sem recompilação, e o mapa de
  sombra é refeito no tamanho novo.
- **Retomar aba:**
  - o `dt` é limitado a 0,1 e a sim usa passo fixo;
  - a água faz no máximo 3 passos por quadro;
  - os toques são cancelados e não há `setInterval`;
  - o lobo não atravessa parede depois de uma pausa longa.
- **Service worker:**
  - a navegação vai à rede primeiro, e os assets com hash vêm do cache;
  - não há `skipWaiting` (de propósito), e o `clients.claim` roda no
    activate;
  - corpo vazio não substitui a cópia guardada.
- **Determinismo:**
  - nenhum `Math.random` em `sim/`;
  - hash e ruído com `Math.imul` e `Math.floor` funcionam com negativos;
  - chaves `"cx,cz"` com −0 viram "0";
  - Worker e principal fazem a mesma conta em float64;
  - as respostas do Worker são casadas por id.
- **Emendas:**
  - relevo idêntico entre o campo da janela e o chunk avulso;
  - os 16 canais da `viva` são idênticos na divisa;
  - a fase da ondulação vem de ruído de mundo.
- **Shaders:**
  - o three r187 é só WebGL2 e não há `mediump`/`lowp` no projeto;
  - todos os alvos de `.replace` de `#include` existem;
  - `customProgramCacheKey` e `defines` separam as variantes;
  - atributos, varyings e uniforms estão abaixo dos limites mínimos do
    WebGL2;
  - o relógio sem wrap perde ~0,06 rad de fase em um dia, o que é aceitável.
- **Índices Uint16:** o terreno tem 33² vértices por chunk, e a lâmina troca
  para Uint32 acima de 65 535.
- **Vazamento:**
  - caches com teto (hidrografia 256, `MEMO_BEIRA` 96, `memoBlocos` 4096,
    `despejar` em 7×7 chunks);
  - o descarte de chunk solta terreno, água, flora, grama e POIs.
- **Calendário:**
  - virada do ano, semana, lua e comprimento do dia contínuos;
  - as taxas ÷4 do item 5a estão todas escaladas;
  - os saltos da calibração só somam segundos.
- **Regras:**
  - o `rebasear` do corpo move todo o estado;
  - pegadas (teto 384) e passagem (24 amostras) têm limite;
  - não há empurrão para dentro de obstáculo nem NaN de vetor nulo.
- **Ferramentas:** `testes.sh`, `docs.sh`, `bench.sh` e `captura.sh` usam
  `set -euo pipefail`, e os dados de `dados/` e de `web/src/data/` são
  idênticos.

## Lotes de correção propostos (por sistema)

Cada lote mexe num sistema só. Os testes que hoje falhariam entram junto.

| lote | sistema | achados | arquivos | esforço | risco |
|---|---|---|---|---|---|
| **B-L1** | criatura | B1, B16 | `sim/corpo.ts`, `sim/mundo.ts`, `main.ts` (1 linha) | médio | médio: o pulo é sentido no aparelho |
| **B-L2** | janela e chunks | B2, B13, B20, B21, B19 | `sim/mapa/preparo.ts`, `mundo_chunks.ts`, `coordenador_janela.ts`, `frutos_view.ts`, `main.ts` (`construir.mundo`) | médio | baixo |
| **B-L3** | água e beira | B5, B6, B14 | `agua_relevo_view.ts`, `sim/mapa/margem_chunk.ts`, `preparo.ts` (teto no Worker) | médio | baixo; o B5 é uma linha e vale à parte, já |
| **B-L4** | boot e save | B3, B17, B18 | `main.ts` | pequeno | baixo |
| **B-L5** | estações | B7, B8, B15 | `sim/tempo.ts`, `sim/folhagem.ts`, `folhagem_view.ts`, `sim/vento.ts` | pequeno | **decisão do operador** na curva anual da temperatura (B7) e na rampa da paleta (B8) |
| **B-L6** | sombra da flora | B9 | `flora_detalhada.ts` | pequeno | baixo |
| **B-L7** | longe da origem | B10, B11, B12 | `origem_render.ts`, shaders da grama, da folhagem, da T3 e do chão | grande | médio. Só aparece além de ~20 000 células; entra antes de o GL5 (calota) levar o jogador tão longe |
| **B-L8** | ferramentas | B4, B22, B23, B24, B25, B26 | `tools/` | pequeno | baixo |

**Ordem sugerida:**
1. B-L3 só com o B5 (uma linha, risco de quebra no iOS);
2. B-L1 (regra quebrada que o jogador alcança);
3. B-L2;
4. B-L4;
5. B-L8;
6. B-L6;
7. B-L5, depois da decisão do operador;
8. B-L7 com o GL.

**Conflito de arquivo:** B-L1, B-L2 e B-L4 tocam `main.ts` em pontos
distintos (`:1491`, `:1180` e `:176`/`:1016`). Rodar em série ou juntar numa
sessão. O B-L2 e o lote de geração da [RV-M](RV-M-metodo.md) tocam
`preparo.ts` e `coordenador_janela.ts`, então combinar com a gerência.

## Não verificado

- Nada foi visto em GPU real. B5, B10, B11 e B12 são conta ou emulação em
  float32, sem captura no aparelho.
- B13, B14, B20 e B21 foram lidos, mas não reproduzidos (dependem de corrida,
  de GC ou de selo na divisa).
- O PWA não foi exercitado num navegador: o service worker foi revisado só
  pela leitura.
