# RV-C — reciclagem e coesão (levantamento)

Frente RV-C da [revisão depois da Fase 1](../ROADMAP.md#revisão-depois-da-fase-1-agendada-pelo-operador).
Esta etapa só levanta: nenhum arquivo do jogo foi alterado. Base: `main` em
`bdd0aaa` (2026-12-14). Cada achado traz a prova, o ganho, o risco e o lote
proposto. Pela regra de [preservação](../../AGENTS.md#regras-do-código),
**nada aqui tira função, mecânica, asset ou qualidade visual**. Onde um corte
mexeria nisso, o achado vira **decisão do operador** e não um lote.

**Como foi medido**
- **Exports sem uso:** um script com o *LanguageService* do TypeScript
  (`findReferences` em cada export de `web/src`, testes separados). Uma
  ferramenta externa (`ts-unused-exports`) foi recusada pela política da
  sessão.
- **Órfãos e ciclos:** um grafo de imports a partir de `main.ts` e
  `prefetch_worker.ts`.
- **Bundle:** `vite build` (o mesmo do gate) e um segundo build com
  *sourcemap* fora do repositório, para atribuir bytes a cada módulo.
- **Assets:** tamanho cru e gzip -9 de cada arquivo de `public/data`.
- **Duplicação:** grep, com uma varredura de leitura delegada a agentes e
  conferida à mão nos pontos citados.

Para comparar com o que está no ar (o build tem 18 MB):

| arquivo do build | bytes | gzip |
|---|---|---|
| `assets/index-*.js` | 1 313 198 | 400 710 |
| `assets/prefetch_worker-*.js` | 151 902 | — |
| `data/flora_t3.json` | 6 376 244 | 851 245 |
| `data/flora_f1.json` | 3 537 627 | 484 957 |
| `data/flora.json` | 2 989 973 | 382 231 |
| `data/flora_estilo.json` | 2 334 963 | 625 556 |
| `models/Lobo.glb` | 986 712 | — |
| `data/flora_t3_atlas.png` | 414 750 | — |

## 1. Código morto

### C1. Terreno em blocos do mapa fixo: só os testes chamam
`world_gen.construirTerreno` (linhas 159–312, cerca de 155 linhas, com
`TerrenoGerado` e `OpcoesTerreno`) não tem nenhuma chamada em `src/`. O
terreno do jogo é o `terreno_relevo_view`. Quem ainda o chama são 5 arquivos
de teste: `world_gen`, `mundo_chunks`, `vegetacao`, `grama`, e
`prefetch_janela`, que prova que os pedaços de `construirTerreno` encaixam,
ou seja, testa um caminho que não roda.

Na mesma família:
- `world_gen.inicioLocal` e `Y_AGUA` (só testes);
- `grama_view.criarGrama`, o "compatível com a chamada antiga" (só testes);
  o jogo usa `criarSistemaGrama` + `sistema.criar`;
- `grama_view.criarGramaDoLote`, que não tem uso nenhum.

| ganho | risco | lote |
|---|---|---|
| ~200 linhas de `src` e os testes que só exercitam o caminho morto; `world_gen.ts` fica só com mata, lobo e cores | baixo: nada em `src` chama; os testes do terreno vivo (`terreno_relevo`) continuam | **C-L1** |

### C2. O mapa fixo (`sim/natureza.ts`) sobrevive como âncora e semente
O mapa de 46×62 (`?mundo=antigo`) saiu em 2026-12-02 (`world.ts:7`), mas
`sim/natureza.ts` (300 linhas) continua no jogo de três jeitos:
1. **Como referencial.** `X0, Z0, LARGURA, ALTURA, ALTURA_NIVEL` são a origem
   e o padrão de `uChaoTam` em `chao_view:464`, `relevo_view:438`,
   `neve_objetos:198` e `grama_view:1128`, e a origem inicial em
   `main.ts:211`.
2. **Como semente.** `particulas_view.ts:330` gera as árvores do mapa antigo
   (`arvores()`) para preencher a cobertura de copas no construtor. A lista é
   trocada depois pela janela real (`:351`), então a geração serve só ao boot.
3. **Só em testes.** 16 exports (`rio*`, `vau`, `trilha`, `clareira`,
   `terrenoCelula`, `VAUS`, `CLAREIRA` etc.) são chamados só no próprio
   arquivo ou nos testes antigos (`NATUREZA` em `mundo_chunks.ts:350`).

| ganho | risco | lote |
|---|---|---|
| clareza: as constantes que são origem do mundo vão para um módulo próprio (ex.: `sim/origem.ts`); o gerador do mapa antigo deixa de rodar no boot e sai do bundle | médio: os mapas de teste antigos (`NATUREZA`) ainda alimentam vários testes de margem e água; é preciso migrar esses testes para recortes do mundo procedural antes de apagar | **C-L1** (constantes e partículas); os testes antigos ficam para **C-L7** |

### C3. Exports sem uso nenhum (nem no próprio arquivo nem nos testes)
Encontrados 11 pelo script:

| export | onde | nota |
|---|---|---|
| `orthogonal` | `sim/vec.ts` | |
| `PROF_CHEIA` | `agua_relevo_view.ts:50` | |
| `gramaAlta` | `sim/trilha_baixa.ts:77` | o GLSL tem a própria cópia |
| `balancoDaCopa` | `sim/vento_copa.ts:77` | espelho de CPU que nada usa |
| `criarGramaDoLote` | `grama_view.ts:1472` | |
| `criarCamadaFruto` | `frutos_view.ts:220` | |
| `medirFrutos` | `frutos_view.ts:258` | |
| `Y_NIVEL_1_JOGO` | `sim/mapa/preparo.ts:65` | duplica `PISO_NIVEL_1` de `world_gen.ts:55` |
| `folhagemT3Desejada` | `flora_detalhada.ts:276` | |
| `NomePorte` (2×) | `sim/vento_porte.ts:97` e `sim/mapa/porte.ts:22` | **dois tipos com o mesmo nome** e definições diferentes |

Outros números:
- **62 exports** só são usados por testes; na maioria são espelhos de CPU de
  GLSL que o teste confere, então **ficam**.
- **734 exports** são usados só no próprio arquivo ou nos testes. São
  `export` a mais, sem custo no bundle, e não valem um lote.

A lista inteira sai do script; ele está descrito no fim deste documento.

| ganho | risco | lote |
|---|---|---|
| ~60 linhas; acaba a ambiguidade de `NomePorte` | baixo | **C-L1** |

### C4. Perfil de flora "antes da F1": caminho que o jogo nunca usa
`main.ts:2196` sempre chama `definirPerfilFlora('f1')`. Sem essa chamada
(`perfilFloraJogo === undefined`, `mundo_chunks.ts:137`) a vegetação usa a
flora de antes da F1, e esse caminho só roda em testes e páginas de debug.
A F1 também depende de `flora.json`: `carregarFloraF1` (`flora_detalhada.ts:178`)
lê a base primeiro.

| ganho | risco | lote |
|---|---|---|
| um ramo a menos em `mapa/vegetacao.ts:484` e em `preparo`; o tipo `'f1' \| undefined` vira constante | baixo, mas 6 arquivos de teste dependem do perfil indefinido | **C-L7**, junto dos testes antigos |

### C5. Arquivos órfãos e ciclos
- **Órfão:** só `sim/mapa/temperatura.ts`, do GL1 de hoje, que ainda espera
  ser ligado pelo GL2. **Não é código morto.**
- **Ciclos de import** (2): `pendulo_view ↔ world` (só `import type`, sem
  efeito em runtime) e `sim/mapa/flora_f1 ↔ sim/mapa/vegetacao`. O segundo é
  um ciclo de verdade e pede que o tipo ou a constante compartilhada vá para
  um terceiro módulo.
- **Flags de URL vivas:** `debug`, `gpu`, `qualidade`, `calib` e a semente
  (`abertura`/`semente`). Nenhuma está morta.

| ganho | risco | lote |
|---|---|---|
| clareza | baixo | **C-L1** |

### C6. Dados sem leitor
- **Chaves de JSON que nenhum código lê:**
  - `gestos.json`, bloco `planejamento` (`escala_tempo`, `retomada_ms`,
    `escurecer`);
  - `calendario.json`, `ceu.halo_sol` e `ceu.intensidade_hemi_noite`;
  - `relevo.json`, `perfis.morros`, que segundo `sim/relevo.ts:11` "não está
    no jogo".

  As chaves de topo de `acoes`, `estilo`, `superficie`, `clima`, `fogo`,
  `agua` e `folhagem` são todas lidas.
- **`dados/flora_especies.json` quebra a convenção das cópias:** o jogo
  importa direto de `dados/` (`sim/mapa/flora_f1.ts:1` e
  `sim/flora_f2.ts:23`). O comentário de `tests/dados_copias.test.ts:11`
  ("usado só pela oficina") está desatualizado.
- **`tools/flora/flora_frias.json`** (4,0 MB) e o atlas dele: espécies frias
  do GL3a que o jogo ainda não carrega. **Não é morto**, está à espera do GL3.

| ganho | risco | lote |
|---|---|---|
| dados honestos; `dados_copias` passa a cobrir as 16 cópias | baixo. Apagar uma chave de design é **decisão do operador**: `planejamento` e `morros` podem ser ideias guardadas | **C-L6** |

## 2. Duplicação e sistemas paralelos

### D1. Vento: um campo só, várias costuras paralelas
O campo de vento já é um só: `sim/vento.ts` (592 linhas, só CPU) preenche
`uRajadas`, `uBrisas` e `uVentoBase`. Do lado do shader, `GLSL_VENTO_PORTE`
(`vento_porte.ts:223`) inclui `GLSL_RESPOSTA_ALTURA` e `GLSL_VENTO_FORTE`, e
os módulos `vento_copa` e `pendulo` vêm por cima. A duplicação está na
**costura com os materiais**.

1. **O balanço rígido da copa está colado em GLSL três vezes, além de um
   espelho de CPU que nada usa.**
   - `forcaTronco = clamp((uWindForce - 0.35)/1.2, 0, 1)*0.85`, o *fallback*
     `0.75+0.25*sin(...)` e o tremor `sin(t*1.6+…)*0.1` aparecem na casca
     (`world.ts:196-207`), na folha (`world.ts:250-260`) e no fruto
     (`frutos_view.ts:111-115`).
   - O espelho de CPU é `vento_copa.balancoDaCopa` (`:77`), sem uso (C3).
   - Proposta: uma função `copaBalanco` dentro de `GLSL_VENTO_COPA`, ligada
     ao espelho por teste.
   - Ganho: ~15–20 linhas.
2. **O mesmo uniform tem dois nomes.** É `uWindTime/uWindDir/uWindForce`
   em `world.ts:233`, `frutos_view.ts:95` e `world_gen.ts:331`, e
   `uVentoTime/uVentoDir/uVentoForca` no resto. A folha e o fruto ligam os
   dois conjuntos aos mesmos objetos.
3. **O cabeçalho de uniforms do vento está escrito à mão em 8 lugares**:
   `world.ts` 2×, `sim/pendulo.ts:50`, `flora_vento.ts:178` e `grama_view`
   4×. A ligação também se repete (`pendulo_view:27`, `flora_vento:168`,
   `world:37` e `:179`), e há guardas `includes('float copaBrisa(')` só para
   não declarar duas vezes. Já existe um `ligarVentoCopa`; a proposta é um
   `GLSL_VENTO_UNIFORMES` com um ligador único. Ganho: ~25 linhas.
4. **Uniforms mortos:**
   - `uVentoForca` é declarado nos 4 shaders da grama, no `flora_vento` e
     no `GLSL_PENDULO_TOPO`, e nenhum corpo o lê (`ventoPorte` usa
     `uVentoBase`, como diz `vento_porte.ts:218`);
   - `uFlorVento` (`grama_view.ts:948`, ligado em `:1144`) também não é
     lido.
5. **Mesma interface, dois nomes:** `UniformesVentoPorte`
   (`pendulo_view:16`) é igual a `UniformesPassagem` (`flora_vento:37`), e a
   alocação de `uRajadas/uBrisas/uVentoBase` se repete em `flora_vento:48` e
   `grama_view:1167`.
6. **Duplicatas pequenas de CPU:**
   - `vento_porte.brisaEm` (só testes) tem o mesmo laço de
     `resposta_altura.respostaBrisaEm`;
   - a rampa "forte" é calculada em `vento_porte.partesDoVento` e em
     `vento_copa.ondaDaCopa:66`;
   - a banda gaussiana aparece 3× dentro de `vento.ts` (`:256/498`, `:324`,
     `:344`).
7. **Leaf sway antigo:** `world_gen.materialCopa` (`:324`) tem constantes
   próprias (1,7/0,48/0,36, pow 1,4) e continua vivo pela mata simples
   (`construirMata`). Fundir com `makeLeafMaterial` **muda o visual**, então
   é decisão do operador.
8. **"maré" só aparece em comentários** (~6). Não há identificador para
   renomear.
9. **O espelho CPU↔GLSL não é amarrado por número.** Os testes
   (`v3b_copa_subbosque:191/336/406` etc.) conferem o texto do GLSL com
   `toContain`. Uma refatoração quebra a asserção de texto, mas não pega um
   desvio numérico.

### D2. Passagem (o animal empurra a planta)
- **`GLSL_PASSAGEM` tem duas sobrecargas quase iguais**: `passagemEm(q)` e
  `passagemEm(q, out baixa)` repetem o mesmo laço de 17 linhas
  (`passagem.ts:208-252`). A de um argumento pode chamar a de dois. Custo: um
  `out` a mais por vértice em `flora_vento`, `fronde` e grama.
- **A projeção mundo → instância está escrita 3×:** `paraLocalXZ` em
  `grama_view:220`, em linha em `flora_vento:121` e em 3D em
  `fronde.ts:170`. A rotação do vento para o espaço local se repete em
  `world.ts:190` e `:271`.
- **`trilha_baixa` e `fronde` não se sobrepõem:** um é só da grama, o outro
  só do `flora_vento`. "L13" no código é só o *fallback* por vértice de
  `flora_vento.glslPlanta`. **Não há dois sistemas de passagem**, há uma
  regra com costuras repetidas.

### D3. GLSL repetido entre materiais
- **Ruído de valor colado 4×:**
  - `render.ts:52-67` (`hash12`+`ruido`) é idêntico a `estilo_chao.ts:40-55`;
  - `agua_relevo_view.ts:640` repete `beira_viva_view.ts:67`, e o shader da
    água já inclui `BEIRA_VIVA_GLSL`;
  - `aguaRuidoF` (`:662`) copia `aguaRuido`.

  As famílias `fract` e hash inteiro são diferentes de propósito
  (`agua_relevo_view.ts:661`), então só se funde dentro de cada família.
- **O hash por seno (`43758.5453`) aparece 4×**, em `grama_view:151`,
  `folhagem_view:69`, `oclusao_view:149` e `copa_t3_view:106`.
- **Neblina, atmosfera e rampa de luz não se repetem:** estão centralizadas
  em `render.ts` (`GLSL_ATMOSFERA`).
- **Texto GLSL no bundle:** ~285 KB (ver A4). A injeção por
  `replace('#include <…>')` está em 18 arquivos (12× em `criatura_estilo`);
  o mecanismo em si não é o problema.

| ganho | risco | lote |
|---|---|---|
| ~190–230 linhas de GLSL e TS; um lugar por fórmula de vento e passagem | baixo para os itens D1.3, D1.4, D1.5, D1.2 e o hash por seno; médio para D1.1, D2 e D3 (ruído), porque o *program cache* e a saída têm de ficar iguais; **o operador decide** D1.7 (visual) | **C-L2** |

### D4. Utilidades repetidas (TypeScript)
Os módulos canônicos são `sim/rng.ts` (`Rng`, `clamp`, `clamp01`,
`smoothstep`), `sim/mapa/ruido.ts` (`hash2`, `ruidoValor`, `fbm`) e
`sim/vec.ts`.

- **`sorteio` (LCG 1664525/1013904223): 8 cópias**, em `grama_textura:87`,
  `chao_view:82`, `particulas_view:203`, `sim/vegetacao:950`,
  `sim/beira_malha:39`, `sim/raiz_malha:44`, `sim/caidos_malha:52` e mais
  uma. Há duas variantes: as `*_malha` usam `semente>>>0 || 1`. Não existe
  LCG canônico, e o `Rng` é mulberry32, outra sequência.
- **`suave`/smoothstep: 14 definições locais.** Oito são a forma de três
  argumentos, igual a `rng.smoothstep`. As outras são `t*t*(3-2t)`, em
  `chao_view`, `nuvens`, `grama_chunk`, `vegetacao`, `tronco_grosso` e
  `frutos`.
- **`clamp`:**
  - cópias locais em `resposta_altura:51`, `vento_copa:48` e
    `vento_porte:99`;
  - `vec.ts:40` repete `rng.clamp`;
  - cerca de 73 `Math.min(1, Math.max(0, …))` em linha.
- **`misturar(hexA, hexB, t)`: 3 cópias**, nos três `*_malha`. A de
  `raiz_malha` não limita `t`, então se comporta diferente.
- **Hash inteiro de família murmur**, quase igual em `fogo_view:35`,
  `sim/fogo:178`, `sim/vegetacao:621` e `:986`, `sim/brisas:72` e
  `sim/clima:215`. Os finalizadores diferem.
- **Outros ruídos:**
  - `chao_view:91 hash2` é `ruido.hash2` sem sal;
  - `ruidoPeriodico` aparece duas vezes (`chao_view:102`, `nuvens:33`);
  - `sim/vegetacao:633` sombreia o nome `ruidoValor`;
  - `world_gen:116 ruido` usa `Math.sin`, que o próprio `ruido.ts` rejeita.

| ganho | risco | lote |
|---|---|---|
| ~150 linhas e um lugar só para cada utilidade | **baixo** para `sorteio`, `suave`, `clamp` e `misturar` se a fórmula exata for mantida (mesma sequência, teste de igualdade bit a bit). **Alto** para fundir os hashes, porque muda o mundo semeado (posições de árvores, fogo e brisas) e os testes de referência: **não fundir** sem decisão do operador; só mover para `ruido.ts` com o nome de cada variante | **C-L3** |

### D5. Calendário e tempo
- `86400` está escrito à mão fora de `tempo.ts:37` (`SEGUNDOS_DIA` não é
  exportado), em `main.ts:952` e `sim/calibracao.ts:67-76`.
- Há `/3600` em `sim/pegadas:514` e `sim/superficie:300` e `:453`.
- `fracaoDoAno` mora em `sim/frutos.ts:116`, e o `main` a importa dos frutos;
  `folhagem_view:234` tem um *fallback* próprio.
- A volta da estação `((e%4)+4)%4` aparece 5 vezes (`clima`, `fogo` 2×,
  `particulas_view` 2×).
- `particulas_view:131` tem uma tabela por estação fixa no código, enquanto a
  superfície lê `por_estacao` do JSON.

| ganho | risco | lote |
|---|---|---|
| ~20 linhas; uma porta de calendário só (`sim/tempo.ts` exporta `SEGUNDOS_DIA`, `fracaoDoAno` e `estacaoNormal`) | baixo | **C-L3** |

### D6. Geradores da oficina (`tools/flora`)
- `flora.json` sai de `cli.mjs --pack`, `flora_f1.json` de `cli-f1.mjs --pack`,
  e o estilo, o T3 e o atlas de `cli-estilo.mjs`.
- O RNG (PCG) já é compartilhado (`geometry.mjs:21`).
- **Repetidos:** os ajudantes de vetor (`V, add, sub, mul, lerp, mix…`) em
  `geometry.mjs:5`, `t3.mjs:19` (e `cruz` em `:408`), `f1.mjs:6` e
  `frias.mjs:17`, cerca de 25 linhas.
- `t3.mjs:29` tem um hash próprio baseado em seno; trocá-lo muda os pixels
  do atlas.

| ganho | risco | lote |
|---|---|---|
| ~25 linhas fora do jogo | nenhum (a matemática é idêntica); os testes da oficina provam a reprodução | **C-L3** |

## 3. Assets e bundle

### A1. O service worker baixa ~18 MB de novo a cada deploy
`public/sw.js` põe em `PRECACHE` **todos os arquivos do build**
(`build/service_worker.ts:16`), num cache cujo nome é o hash do build todo.
O `install` faz `cache.addAll(...)` com `cache: 'reload'`. Daí:

1. Qualquer commit no jogo troca o nome do cache e **baixa de novo os 18 MB**,
   mesmo os JSONs de flora que não mudaram. No celular do operador isso
   acontece a cada publicação.
2. Na qualidade **baixa**, o `flora_t3.json` (6,4 MB) e o atlas são baixados
   e guardados, mas nunca usados (`qualidade.ts`, `folhagemT3: false`).

| ganho | risco | lote |
|---|---|---|
| **o maior ganho desta frente**: um deploy só de código passa a custar ~550 KB (JS, gzip) em vez de ~2,7 MB gzip e 18 MB de cache regravado | médio: o offline tem teste (`e2e/pwa.spec.mjs`, `service_worker_build.test`). Proposta: reaproveitar no `install` a entrada da versão anterior quando o hash do arquivo não mudou (o hash por arquivo vai na lista do precache), ou dar hash no nome dos dados, como o Vite faz com o JS; deixar o T3 fora do precache obrigatório e guardá-lo no primeiro uso (rede primeiro, como já é) | **C-L4** |

### A2. Copas empilhadas: base → estilo → T3
`flora_detalhada.ts` monta a geometria de `flora.json` e `flora_f1.json`,
guarda essa versão como "antiga" (`antigos`, `:657`/`:679`) e depois troca os
atributos pela do estilo e, nas qualidades alta e média, pela do T3
(`vestir`, `:757`).

Medido:
- **71%** dos bytes de `flora.json` e **73%** dos de `flora_f1.json` são
  `Folhas_*`;
- o estilo cobre **todas** as `Folhas_*` das duas;
- na alta e na média o T3 cobre as 19 copas.

Então, na alta e na média, ~4,7 MB crus de copas F0/F1 e ~2,0 MB de copas do
estilo são baixados, lidos (`JSON.parse`) e mantidos em memória só como
**reserva** para quando o arquivo seguinte falhar (`flora_fallback.test`).

| ganho | risco | lote |
|---|---|---|
| ~6,7 MB a menos para baixar e ler na alta e na média, e menos memória | **decisão do operador**: as reservas são uma função (o jogo não fica sem copa se um arquivo falhar). Opções: (a) manter tudo; (b) separar `Folhas_*` em arquivo próprio, baixado só quando a camada de cima falhar ou na baixa; (c) a reserva vira a geometria simples de `construirMata` | **C-L5** (b, sem perda) ou decisão |

### A3. Formato dos JSONs de flora
São malhas **não indexadas**, com a cor **por vértice como string hex**
(`"#59a455"` repetida em cada vértice) e de 5,6 a 7,2 bytes por número. Um
binário com posição em `Int16` quantizada, normal em `Int8`, cor numa paleta
indexada por `Uint8` e índices onde houver vértice repetido cabe, numa
estimativa, em **20 a 30% do tamanho cru**. O `JSON.parse` de 15 MB no
celular também some (é medida da RV-M e da RV-D).

O gzip já reduz o tráfego a ~2,3 MB, então o ganho principal é de **parse e
memória**, e de rede só no precache. A estimativa não foi medida.

| ganho | risco | lote |
|---|---|---|
| ~10 MB crus a menos no cache; parse quase grátis | médio: a oficina e os testes de reprodução (`flora.test.mjs`, `t3.test.mjs`) passam a gerar e comparar o binário; a quantização pode mexer no visual se for agressiva (usar a grade de 1 mm da escala atual e conferir a imagem) | **C-L5** |

### A4. O bundle JS: um chunk só de 1,31 MB
Composição medida pelo *sourcemap*:

| parte | tamanho |
|---|---|
| three (núcleo) | ~432 KB |
| `GLTFLoader` | ~44 KB |
| texto GLSL em *template strings* (com comentários e indentação) | **~285 KB** |
| `hidrografia` | ~44 KB |
| `corpo` | ~31 KB |
| `main` | ~29 KB |
| resto do jogo | ~500 KB |

O worker (152 KB) repete a parte `sim/mapa`, o que é esperado.

- **Separar o three num chunk de vendor** (`build.rolldownOptions.output`)
  deixa ~475 KB em cache entre deploys. Hoje cada deploy invalida o arquivo
  inteiro.
- **Tirar comentários e indentação do GLSL** no build (plugin de
  transformação nas strings que começam com o marcador de shader) leva o
  texto de 285 KB para 237 KB crus, de 66 KB para 49 KB gzip.
- Separar o `GLTFLoader` não vale: o lobo carrega no boot.

| ganho | risco | lote |
|---|---|---|
| vendor: ~140 KB gzip a menos por deploy; GLSL: ~17 KB gzip | baixo (vendor); médio (minificar GLSL: um `#define` ou uma linha de diretiva quebrada só aparece no aparelho, então o smoke de navegador compila os shaders) | **C-L4** |

### A5. Arquivos pesados fora do site
- `docs/` tem 12 MB, a maior parte imagens de estudo de 200 a 600 KB
  (`estudos/t3`, `r7`, `m0`, `gl3a`, `mb`). **Não vão para o site**: o Pages
  publica só `web/dist`. Pesam só no clone (`.git` tem 20 MB).
- `arte/modelos/Lobo.glb` é idêntico byte a byte a
  `web/public/models/Lobo.glb`; é a fonte com o crédito, então é cópia
  intencional.
- `tools/flora/flora_frias.json` tem 4 MB (ver C6).

| ganho | risco | lote |
|---|---|---|
| clone menor | nenhum para o jogo. Converter GIF em WebP/MP4 ou tirar os estudos fechados é **decisão do operador** (a RV-Doc trata dos estudos) | — |

## 4. Coesão

### K1. `sim/` está quase pura
Nenhum `import` de `three`, nenhum DOM e nenhum `Math.random` em `sim/`. A
única exceção é `sim/mapa/preparo.ts:176-225`, que usa `performance.now()`
para medir as etapas da preparação. Não muda o resultado, mas é relógio
dentro da camada pura.

Proposta: a medição recebe uma função `agora` injetada, `() => 0` nos testes.

| ganho | risco | lote |
|---|---|---|
| a regra das duas camadas sem exceção | baixo | **C-L1** |

### K2. Arquivos gigantes
| arquivo | linhas | corte natural |
|---|---|---|
| `sim/mapa/hidrografia.ts` | 3 816 | rios, lagos e lagoas (N1–N6), banhado e poças, beira do lago |
| `main.ts` | 2 256 | 76 funções no topo: boot, HUD e gestos, laço do quadro, depuração e calibração |
| `sim/corpo.ts` | 2 208 | locomoção, nado, salto e escalada |
| `mundo_chunks.ts` | 1 876 | janela de chunks, água por chunk, flora |
| `agua_relevo_view.ts` | 1 595 | material, reflexo e refração, respingos |
| `grama_view.ts` | 1 511 | material/GLSL, cartões, caminho antigo (C1) |

Dividir arquivo **não ganha FPS nem KB**: ganha leitura, sessões com menos
contexto e lotes que não colidem no mesmo arquivo, que é a regra da execução
da RV.

| ganho | risco | lote |
|---|---|---|
| clareza | médio: diff grande sem mudança de comportamento, provado só pelo gate inteiro; fazer um arquivo por lote, **depois** dos lotes de desempenho que mexem nesses arquivos | **C-L8** |

### K3. Fronteiras confusas
- **`world_gen.ts`** junta o terreno morto (C1), a mata simples
  (`construirMata`), a carga do lobo e as cores dos terrenos, que o
  `terreno_relevo_view` importa (`corDoTopo`, `coresDe`). As cores vão para
  `estilo_chao` ou `terrenos`, e o lobo para `criatura`.
- **`world.ts`** é o contrato `World` mais os materiais de casca e folha mais
  `MATERIAIS_OCLUSAO`, uma tabela da cena antiga que hoje só um teste lê
  (`world.ts:291`).
- **`dados/flora_especies.json`** é lido direto pelo jogo (C6).

| ganho | risco | lote |
|---|---|---|
| clareza | baixo | **C-L1**, depois **C-L8** |

## 5. Lotes propostos

Ordem por impacto × esforço × risco. Cada lote é de um sistema só e não
divide arquivo com outro lote da mesma rodada.

| lote | o quê | arquivos | prova de comportamento igual | impacto | esforço | risco |
|---|---|---|---|---|---|---|
| **C-L4** | precache incremental (reusa os arquivos iguais da versão anterior), T3 fora do precache obrigatório, three em chunk de vendor; minificar o GLSL é opcional | `build/service_worker.ts`, `public/sw.js`, `vite.config.ts` | `service_worker_build.test` estendido (dois builds, só o JS muda: os dados não são buscados de novo); `e2e/pwa.spec` offline; smoke compila os shaders | **alto** (rede do operador a cada deploy) | baixo | médio |
| **C-L1** | código morto comprovado: C1, C3, C5 (ciclo `flora_f1`↔`vegetacao`), o relógio injetado de K1, constantes de origem fora de `natureza`, as partículas sem `arvores()` no boot | `world_gen`, `grama_view` (só o trecho morto), `natureza`, `particulas_view`, `preparo`, `vec`, `frutos_view`, `trilha_baixa`, `vento_copa`, `porte` | `tsc` + gate inteiro; testes que exercitam só o caminho morto saem junto (listados no commit); o build não pode crescer | médio (clareza, ~300 linhas) | baixo | baixo |
| **C-L3** | utilidades únicas: `sorteio`, `suave`, `clamp`, `misturar` e os ajudantes de calendário em `rng.ts` e `tempo.ts`; os hashes só **mudam de lugar**, não se fundem | ~20 arquivos, uma linha cada: **depois** dos lotes de desempenho, ou dividido por pasta | teste novo de igualdade bit a bit entre a cópia antiga e a canônica (sequências de 10⁴ valores); os testes de referência de mundo semeado não podem mudar | médio | baixo | baixo |
| **C-L2** | vento e passagem num sistema só, com o GLSL comum em um lugar (seção 2) | `sim/vento*`, `brisas`, `resposta_altura`, `passagem`, `trilha_baixa`, `fronde`, views que injetam | testes de espelho CPU↔GLSL que já existem (`vento_v*`, `vento_passagem_v1`, `flora_vento_l13`, `fronde_l15`) mais um teste que compara o texto GLSL final de cada material antes e depois (deve ser igual ou só reordenado) | médio | médio | médio |
| **C-L5** | flora em binário quantizado e `Folhas_*` de reserva em arquivo à parte, baixado só quando falta a camada de cima | `tools/flora/*`, `flora_detalhada.ts` | reprodução da oficina; teste de que a geometria decodificada fica dentro de 1 mm e 1 unidade de cor da atual; `flora_fallback.test`; captura de imagem antes e depois | alto (memória, parse, cache) | alto | médio; **decisão do operador** para mexer na reserva |
| **C-L6** | dados: cópia de `flora_especies` em `web/src/data` (ou fim da convenção para ele), comentário do teste, chaves sem leitor | `dados/`, `web/src/data/`, `dados_copias.test` | `dados_copias.test` | baixo | baixo | baixo; **o operador decide** sobre `planejamento` e `morros` |
| **C-L7** | testes antigos: migrar os mapas `NATUREZA` e o perfil de flora pré-F1 para recortes do mundo procedural; depois apagar `natureza.ts` | `tests/margem_*`, `agua_*`, `flora_f1.test`, `mundo_chunks.test` | as mesmas asserções sobre um recorte procedural | médio (testes mais curtos, ajuda o L16) | alto | médio |
| **C-L8** | dividir os gigantes (K2) e acertar as fronteiras (K3), um arquivo por lote | os da tabela K2 | gate inteiro, sem mudança de teste | clareza | médio | médio |

## Não verificado
- **Visual, FPS e memória no aparelho:** nada foi rodado no celular. Os
  ganhos de parse e memória de A2 e A3 são estimativas, não medidas (a RV-D e
  a RV-M medem).
- **O tamanho do binário quantizado (A3)** é estimado; não foi gerado.
- **O re-download do service worker (A1)** foi deduzido do código
  (`addAll` + `cache: 'reload'` + nome de cache novo a cada build), não
  observado num aparelho.
- **Os 734 exports usados só no próprio arquivo** não foram revisados um a
  um.
- **O script de exports** fica fora do repositório. Ele usa o
  `LanguageService` de `web/node_modules/typescript` e roda `findReferences`
  em cada export de `web/src`, contando à parte as referências em `src`, no
  próprio arquivo e em `tests`/`bench`. Pode ser trazido para `tools/` no
  lote C-L1, se a gerência quiser.
