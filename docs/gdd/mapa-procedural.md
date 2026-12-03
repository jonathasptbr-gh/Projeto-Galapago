# Mapa procedural — estudo de desenvolvimento (mundo em chunks)

> **Revisão 2 — 2026-11-30.** A revisão 1 propunha uma ilha de 80×80 com mar
> em volta. O operador decidiu que o mundo é **inteiro, procedural, em chunks,
> com livre circulação e geração conforme se desloca**. Esta revisão substitui
> as decisões de tamanho, máscara de ilha e save da revisão 1; continuam
> valendo o modelo de altura, os quatro biomas, as quatro camadas de transição
> e o método de validação.
>
> **F0 a F6 implementadas (2026-11-30):** kernel em `web/src/sim/mapa/`
> (`ruido`, `campo`, `chunk`, `janela`, `gerenciador`, `vegetacao`, `andarilho`,
> `save`, `semente`), `Mundo` com `origem`/`alturas`, cotas globais de bioma,
> início por selo, cena 3D de debug, vegetação/POIs, água com espuma, save
> versionado e semente na URL. A **F5** já põe um lobo jogável no mundo em
> chunks (`jogo-chunks.html`), com colisão e rebase. A **integração no `main`**
> foi feita na F6 (2026-11-30): o jogo abre na janela procedural por padrão e a
> cena exportada ficou atrás de `?mundo=antigo` até ser **removida em
> 2026-12-02** por decisão do operador; o mundo em chunks é o caminho único.
>
> **Estado:** estudo. **Não é contrato, não autoriza implementação e não entra
> na fila por existir.** A fila é a lista única de planos confirmados
> ([PEDIDOS-EM-ESPERA](../PEDIDOS-EM-ESPERA.md)); este texto existe para o
> operador decidir e para a fatia futura não redescobrir o problema.
>
> **Como ler (2026-12-02, base `4c17907`):** o que já está no código (F0–F6,
> pré-construção e flora) é **estado técnico**, descrito em [WEB](<../WEB.md>);
> o que falta continua proposta. A §1 é o retrato **anterior** à F0, não o
> código atual. Metas de R1–R4 e medições em headless não equivalem a aceite
> visual nem a medição no aparelho. O mundo antigo (`?mundo=antigo`,
> `cena.json` e o construtor da cena exportada em `world.ts`, além de
> `data.ts`) foi **removido em 2026-12-02** por decisão do operador: as menções
> a ele nos registros abaixo valiam na data deles, não hoje. A flora detalhada
> (`flora.json`) é agora o asset-fonte; a cena completa sai do histórico do git
> (`git show 4c17907:web/public/data/cena.json`).

## Para decidir em um minuto

- O mundo deixa de ser um mapa fixo de 46×62 e passa a ser **contínuo por
  chunks**: cada chunk de **16×16 células** é gerado sob demanda a partir da
  semente e das coordenadas, e a **janela ativa de 5×5 chunks (80×80)** segue o
  jogador.
- **A emenda não existe por construção**: altura, umidade, bioma e água são
  funções puras de `(x, z, semente)`. O chunk é unidade de geração e orçamento,
  não um pedaço de mapa com regra própria.
- **Mundo padrão finito de 2048×2048 células** (128×128 chunks), com oceano na
  borda; “infinito” é uma configuração, não outra arquitetura. A travessia a
  pé leva ~17 minutos no eixo; o que existe além da janela não ocupa memória.
  **Não é uma ilha única**: o ruído continental produz várias massas de terra,
  arquipélagos e costas; o oceano da borda é o limite do mundo, não a forma
  dele.
- **O custo é a vegetação, não o terreno**: 80×80 = 6.400 células ≈ 34 mil
  tufos de grama, o mesmo teto de hoje. A janela de 5×5 foi escolhida para
  caber nesse teto; 7×7 estoura.
- **É mudança de plataforma, não ajuste de mapa**: a `Mundo` atual guarda o
  mapa inteiro em arrays e o código usa `X0/Z0/MAP` fixos. A fatia mais arriscada
  é dar **origem e janela** à `Mundo` e rebasear as posições quando a janela
  anda — sem tocar na regra de andar/pular.
- **F0 a F6 entregues** (kernel, biomas/altitude, streaming/malha, vegetação/
  POIs, água/save e a integração no `main`). O que falta é desempenho do shift,
  tela de save e rio por spline — os limites da F6 no §10.

## 1. O que existe hoje (medido no código)

> Retrato medido **antes da F0** (mapa fixo 46×62). O título foi mantido para
> não quebrar âncoras; o estado atual está em [WEB](<../WEB.md>).

| o que | como está | onde |
|---|---|---|
| mapa | um único mapa NATUREZA, **46×62 células**, semente fixa | [`natureza.ts:7`](../../web/src/sim/natureza.ts) |
| `Mundo` | guarda o **mapa inteiro** em arrays; não tem origem nem janela | [`mundo.ts:32`](../../web/src/sim/mundo.ts) |
| coordenadas | posições locais (0..46) e conversão com `X0/Z0` fixos | [`main.ts:131`](../../web/src/main.ts) |
| constantes | `X0/Z0/LARGURA/ALTURA` em `natureza.ts` e `MAP` em `types.ts` | [`types.ts:38`](../../web/src/types.ts) |
| altura | vem do **símbolo** do terreno (0, 1, 1,5, 2, 3), não da célula | [`terrenos.json`](../../web/src/data/terrenos.json) |
| andar | diferença de até **0,5 nível**; pulo sobe até **+1** (retrato anterior à F0; desde a T3 do [relevo](relevo-organico.md), por inclinação no mundo procedural) | [`mundo.ts:112`](../../web/src/sim/mundo.ts), [`mundo.ts:154`](../../web/src/sim/mundo.ts) |
| chão 3D | **uma malha** com topo plano por célula + paredes | [`world_gen.ts:167`](../../web/src/world_gen.ts) |
| cor do chão | cor por vértice (duas cores do terreno + ruído) | [`world_gen.ts:115`](../../web/src/world_gen.ts) |
| splat | RGBA a **2 texels/célula** para neve, umidade, serapilheira e pegada | [`chao_view.ts:210`](../../web/src/chao_view.ts) |
| vegetação | 5 espécies por nicho; grama de 9 a 16 tufos/célula, teto de 40 mil | [`vegetacao.ts:123`](../../web/src/sim/vegetacao.ts) |
| sol/sombra | o sol **segue o foco**; o quadro da sombra é fixo em ±34/±46 | [`world_gen.ts:918`](../../web/src/world_gen.ts) |
| cena gerada | `buildWorldGenerated` existe, mas o `main` ainda usa `buildWorld` | [`world_gen.ts:844`](../../web/src/world_gen.ts), [`main.ts:820`](../../web/src/main.ts) |

Três números que mudam o desenho:

1. **Relevo atual = 2,6% da largura.** O teto de 3 níveis dá 1,2 unidade num
   mapa de 46 unidades. Um mundo com serra precisa de outra escala vertical
   (§8), não de outro barulho.
2. **Cor por vértice = fronteira de 1 célula.** Cada célula tem um canto
   próprio; a mistura de cores acontece no triângulo. Para uma faixa de 4 a 10
   células é preciso uma **textura de bioma** no fragmento, como o splat que já
   existe.
3. **Grama tem teto de 40 mil tufos** e 100 mil cartões
   ([`vegetacao.ts:123`](../../web/src/sim/vegetacao.ts)). A 12 tufos por
   célula, isso são ~3,3 mil células de grama — **a janela ativa manda no
   tamanho do mundo visível**, não o contrário. *Estado 2026-12-03:* por
   decisão do operador, o jogo semeia na densidade de projeto, sem esse teto
   (`instanciarGramaDoJogo` em [`preparo.ts`](../../web/src/sim/mapa/preparo.ts)).
   O sorteio passou a ser por célula de mundo, e o desenho passou a ser por
   balde de 16×16 com descarte pela câmera.

## 2. Objetivo, requisitos e não-objetivos

### Requisitos

| # | requisito | como se mede |
|---|---|---|
| R1 | livre circulação e continuidade | atravessar 20 chunks em linha reta sem emenda visível e sem tela de carregamento |
| R2 | quatro biomas e altitude | numa amostra de 20 janelas, cada bioma ≥ 8% da terra; desnível ≥ 4 níveis; ≥ 1 cume com 6+ níveis |
| R3 | transições suaves | ≥ 15% de ecótono na amostra; faixa de 5–12% da largura; nenhuma emenda de 1 célula |
| R4 | streaming | ≤ 4 ms/frame de geração; janela de 80×80 pronta em ≤ 50 ms de CPU, fatiada; nenhum frame > 8 ms ao deslocar |
| R5 | determinismo | o mesmo chunk, gerado sozinho ou dentro do mundo, dá o mesmo hash; independente da ordem de carga |
| R6 | save | semente + versão + posição + edições; o mapa não é salvo |
| R7 | orçamento mobile | chão ≤ 40 mil triângulos, grama ≤ 40 mil tufos por janela, árvores ≤ 250, ≤ 8 draw calls |
| R8 | compatibilidade | a regra de andar/pular e o preset NATUREZA continuam passando nos testes |

### Não-objetivos (nesta fase)

- Planeta esférico, curvatura ou mundo com gravidade própria.
- Mundo infinito com costa garantida em qualquer direção (finito por padrão).
- Rio/lago na primeira fatia (o mar e a chuva já justificam a água; rio é F4).
- Simulação de ecossistema (migração, sucessão, clima alterando bioma).
- LOD de terreno ou malhas por chunk com draw call própria nesta fase.
- Repetir o Godot ou trocar a grade por física contínua.

## 3. Modelo: chunks + janela ativa

Definições:

- **célula**: 1 unidade = 32 px; altura em níveis de 0,4 unidade.
- **chunk**: 16×16 células; unidade de geração, orçamento e prefetch.
- **janela ativa**: 5×5 chunks = 80×80 células; é o que a `Mundo` contém e o
  que a cena desenha.
- **mundo**: 2048×2048 células por padrão (128×128 chunks), com oceano na
  borda; “infinito” é o mesmo gerador sem borda.

```
mundo 2048×2048 (semente)
  └─ chunk 16×16        ← gerado por (cx, cz, semente), sem estado
       └─ janela 5×5 chunks = 80×80   ← a `Mundo`, a malha, o splat, a grama
```

### Por que janela, e não o mundo inteiro

- **Memória**: 2048×2048 = 4,2 milhões de células; a janela tem 6.400. O que
  não está perto não existe em RAM.
- **Simulação**: a criatura, o caminho e o adversário só precisam da janela;
  a regra de andar/pular continua em células locais.
- **Grama**: 40 mil tufos é o teto; 80×80 é a maior janela que cabe com a
  densidade atual. 112×112 (7×7 chunks) daria ~66 mil e estouraria.
- **Sombras**: o sol segue o foco ([`world_gen.ts:918`](../../web/src/world_gen.ts));
  o quadro fixo de ±34/±46 cobre a câmera de 25 unidades, não o mundo.

### A `Mundo` ganha origem

```ts
interface MapaDados {
  origem?: [number, number];   // célula de mundo do canto [0,0] da janela
  celulas: string[];           // arrays LOCAIS da janela
  alturas?: number[][];        // altura por célula, passo de 0,25
  // ...
}
```

A simulação continua **local** (0..79). A conversão para mundo é
`mundo.origem + local`; o desenho, a câmera e o save usam essa soma. O preset
antigo vira `origem = [X0, Z0]` e continua funcionando.

### Quando a janela anda

Quando a criatura chega a **16 células de uma borda**, a janela desliza 16
células na direção do movimento:

```
delta = novaOrigem - origem
corpo.pos -= delta * 32            // rebase das posições locais
adversario.pos -= delta * 32
caminho.deslocar(-delta * 32)
mundo = gerarJanela(novaOrigem)    // 80×80, pura
```

Rebasear meia dúzia de posições é mais barato e menos arriscado do que trocar
a `sim/` inteira para coordenadas absolutas. Mas **não é só o corpo**: câmera,
partículas, água, nuvens, oclusão e sombra também usam coordenada. Todos
precisam ler a origem da janela; um consumidor esquecido desalinha efeito,
colisão ou sombra. O caminho/gesto é curto: se atravessar a borda, cancela — o
jogador não percebe.

### Opções de configuração

| opção | valor recomendado | alternativa | por quê |
|---|---|---|---|
| chunk | **16×16** | 8×8 ou 32×32 | 8×8 gera 100 chunks por janela; 32×32 gera 9, mas o shift é grande e o hitch, maior |
| janela | **5×5 chunks (80×80)** | 7×7 (112×112) | 5×5 cabe nos 40 mil tufos; 7×7 estoura |
| mundo | **2048×2048, oceano na borda** | 1024×1024 ou infinito | 2048 dá ~17 min de travessia e memória zero fora da janela |
| infinito | **não** no padrão | ligar por configuração | finito garante costa, início e borda; infinito tira essas garantias |

## 4. Continuidade por construção

A regra que resolve 80% do problema: **nada que cruze uma borda pode depender
do chunk**. Tudo é função de coordenadas de mundo.

1. **Campos puros**: altura, umidade, pesos de bioma, água e declive são
   `f(x, z, semente)`. Não há “centro do mapa”, “máscara de ilha” nem
   normalização pelo tamanho da janela.
2. **Sem RNG por chunk** para o que cruza borda. Se houver detalhe local
   (pedrinhas, flores), ele usa hash da célula e fica dentro do chunk.
3. **Malha**: cada vértice de borda usa a coordenada de mundo; as normais
   amostram a função um pouco fora da janela. Chunks vizinhos dariam o mesmo
   vértice, por isso não há crack.
4. **Splat**: o atlas da janela é amostrado em centros de texel de mundo, com
   **1 texel de borda**; a interpolação não vê o “fim do chunk”.
5. **Vegetação**: a posição da árvore é hash da célula; o tronco pertence a uma
   célula só. Cada chunk desenha uma **margem de 2 células** para copas que
   invadem o vizinho; nada nasce “no meio” da borda.
6. **Água**: o mar é um plano global no nível 0; rio, quando entrar, é uma
   **spline de mundo** (não um fluxo acumulado por chunk, que não fecha na
   borda).

| o que cruza a borda | como é resolvido | garantia |
|---|---|---|
| altura | função pura de `(x,z)` | vértice idêntico dos dois lados |
| bioma/peso | função pura; splat em texel de mundo | cor contínua; sem linha |
| declive | amostra vizinha fora da janela | falésia contínua |
| árvore/copa | hash da célula + margem de 2 células | tronco em um chunk só; copa desenhada nos dois |
| rio | spline de mundo + distância | leito contínuo; sem “degrau” |
| POI | hash de célula grande (ex. 128) | um selo por célula; sem duplicata |
| sombra | sol segue o foco | sem emenda de iluminação |

### Testes de emenda (obrigatórios)

- **Borda**: 10 mil pares em que a **mesma célula de mundo** é vista pelos dois
  chunks (halo de um lado, interior do outro); altura e bioma dominante
  idênticos. Zero divergência. Comparar células **vizinhas** não é teste de
  emenda — é teste de relevo, e foi o erro da primeira versão do protótipo.
- **Isolado × janela**: o chunk gerado sozinho tem o mesmo hash do chunk gerado
  dentro do mundo.
- **Ordem**: gerar os chunks em ordens diferentes dá o mesmo mundo.
- **Visual**: costurar 3×3 chunks numa imagem e não ver linha; o mesmo recorte
  a 1:1 no aparelho.
- **Estabilidade**: andar 20 chunks e voltar; o mesmo chunk tem o mesmo hash.

### O que o protótipo de chunks mediu

Protótipo isolado (fora do repositório), mundo 512×512, chunk 16×16, semente 7,
em Python:

| item | medido |
|---|---|
| geração pura por chunk | 4,2 ms (p95 5,6 ms) |
| janela 5×5 (25 chunks) | 108 ms |
| memória de dados da janela | 188 KB |
| chunk isolado × dentro do mundo | 1024/1024 hashes iguais |
| emenda (mesma coordenada) | 0 divergência em 10 mil pares (20 mil comparações) e no exaustivo de 31.744 pares (63.488 comparações) |
| controle negativo | 600/600 divergências quando o chunk usa semente própria — o teste detecta emenda |
| \|Δ\| na borda × interior | mesma distribuição; sem degrau |
| biomas | 50,0% de mar; na terra: praia 26,7%, floresta 67,2%, planície 6,1%, montanha 0% |

O teste de "divergências" da primeira versão comparava células **vizinhas**
(x=15 de um chunk com x=16 do outro), não a mesma coordenada; as 374
divergências que ele acusou não são emenda. A lição fica no método: **emenda é
a mesma célula de mundo vista por dois chunks**, não a diferença entre células
adjacentes. Corrigido, o teste passa com zero divergência e o controle negativo
(seed por chunk) acusa 600/600 — ou seja, o teste enxerga emenda quando ela
existe.

Limites: o protótipo foi calibrado para provar continuidade e custo, não
equilíbrio de biomas — ele tem 50% de mar, pouca planície e nenhuma montanha.
A calibração dos quatro biomas veio do protótipo anterior e ainda será portada
para o campo de mundo. A calibração do nível do mar custou **16 s** no
protótipo; no jogo isso vira **constante de design**, não cálculo de boot. O
custo de 108 ms/janela em Python é o motivo de a janela ser fatiada ou gerada
em worker, não de uma vez num frame.

## 5. Pipeline de geração (mundo, não ilha)

```
semente ──► S1 continente/mar ──► S2 serras ──► S3 umidade
                                              │
                                              ▼
                    S4 pesos de bioma (contínuos) ──► S5 quantização
                                              │
                                              ▼
                    S6 janela + validação local ──► S7 selos/POIs
                                              │
                                              ▼
                    S8 dados de desenho (atlas, vegetação, água)
```

| etapa | entrada | saída | algoritmo |
|---|---|---|---|
| S0 | semente, chunk, janela | parâmetros | hash inteiro; nada de `Math.random` |
| S1 | coordenadas de mundo | elevação 0..1 e mar | fBm continental + detalhe |
| S2 | elevação | serras | `ridged` mascarado por faixa de baixa frequência |
| S3 | elevação | umidade 0..1 | fBm de baixa frequência + altitude |
| S4 | elevação, umidade | 4 pesos por célula | `smoothstep` sobrepostos, soma 1 |
| S5 | elevação contínua | altura em níveis | reta por faixa, passo 0,25 |
| S6 | janela 80×80 | janela válida | rampa local (campo) + BFS de validação |
| S7 | janela | início/POIs | selos determinísticos por hash |
| S8 | pesos | atlas, vegetação | leitura por peso, sem limiar duro |

### S1 — continente e mar

```text
base = fbm(p * 0.004, 5)                    // ~250 células de onda
det  = 0.10 * fbm(p * 0.016, 3)             // ~64 células
h    = base + det - 0.08                    // mar em h < 0
h    = max(-0.30, min(1.0, h))
```

Sem máscara radial: o continente nasce do próprio ruído. O nível do mar é 0; a
fração de terra se ajusta no offset (`-0.08`). O mundo finito força `h = -1`
fora da borda, então a borda é oceano.

### S2 — serras

```text
faixa = smoothstep(0.55, 0.78, fbm(p * 0.002 + 190, 3))   // ~500 células
serra = faixa * smoothstep(0.55, 0.25, h)                 // só em terra alta
h    += serra * 0.55 * ridged(p * 0.016, 4)               // ~64 células
```

A faixa é o que impede “mundo de montanha”: serra só em 1–2 cinturões por
região. A saturação suave evita platô gigante.

### S3 — umidade

```text
u = 0.35 + 0.30 * fbm(p * 0.0033 + 71, 4) + 0.25 * (1 - clamp(h, 0, 1))
```

### S4 — pesos de bioma

```text
costeira = (h < 0.15 && desagua(x, z)) ? 1 : 0   // 8 passos de descida até o mar
praia    = costeira * smoothstep(0.14, 0.02, h) * (1 - smoothstep(0.025, 0.06, declive))
montanha = smoothstep(0.48, 0.64, h) * (1 - praia)
floresta = (1 - praia - montanha) * smoothstep(0.42, 0.58, u)
           * smoothstep(0.70, 0.52, h)
planicie = max(0, 1 - praia - montanha - floresta)
```

`declive` é `|∇h|` em h por célula. As bordas ganham ruído de 2–4 células para
não ficarem retas. A praia existe em qualquer costa baixa do mundo; costa de
falésia fica sem areia.

### S5 — quantização

```text
nivel = (h <= 0) ? 0 : 1 + round(h * 28) / 4   // mar 0; terra 1.00 .. 8.00
```

### S6 — passagem e janela

O reparo por BFS da revisão 1 **não serve** num mundo aberto: ele depende de
onde o jogador começou e não é função pura de `(x,z)`. O que fica no lugar é
uma **rampa local**, aplicada ao campo antes de quantizar:

```text
para i em 1..3:
  nivel(x,z) = min(nivel(x,z), min(nivel dos 4 vizinhos) + 0.5)
```

Cada iteração olha um raio de `i` células; o chunk amostra uma **margem de 3
células**, então o resultado é o mesmo em qualquer chunk e em qualquer ordem.
O que sobra de desnível > 0,5 é **falésia intencional**, não erro. A rampa
resolve os picos de agulha do ruído sem achatar a serra.

A janela é gerada de uma vez (25 chunks) e só **valida**: BFS do jogador em 4
vizinhos; a meta é ≥ 95% da terra alcançável. Se não fechar, o problema é o
**início** (selo), não o mundo — o próximo candidato é testado. Garantia
global de conectividade não existe num mundo puro por chunk; a garantia é
local (janela) e o início é escolhido numa região conectada.

### S7 — selos e POIs

- **Início**: varre uma área de 128×128 células perto de `(0,0)` em ordem
  determinística e escolhe a primeira célula de praia/planície com declive
  baixo e 3×3 planos. Se não achar, expande para 256, 512. O início é um selo;
  a clareira inicial entra em volta dele.
- **POIs**: hash de células de 128 em 128 (clareira, ninho, acampamento). Cada
  célula de POI tem no máximo um; o chunk que a contém desenha. Nada de “POI
  no centro do mapa”.
- **Rio** (F4): spline de mundo com pontos de controle de um hash grosseiro;
  cada chunk avalia a distância à spline. Fluxo acumulado por chunk não fecha
  na borda e fica fora.

## 6. Transições suaves (o pedido central)

### 6.1 Por que a célula pintada não basta

O chão atual é uma malha de topos planos com **um vértice por canto**
([`world_gen.ts:167`](../../web/src/world_gen.ts)). A cor é interpolada entre
cantos, então a transição máxima é de **uma célula**. Aumentar a resolução da
malha só para suavizar cor seria caro e não resolveria vegetação nem geometria.

A resposta é separar o problema em quatro camadas independentes.

### 6.2 Campo: pesos, nunca limiares

Nenhum bioma é `if (h > x)`. Todos são **pesos contínuos** que se sobrepõem.
Quando dois pesos passam de 0,2, a célula é ecótono e os dois lados contribuem.
A perturbação por ruído impede a fronteira de virar curva de nível.

### 6.3 Visual: splat de bioma no chão

Criar um **segundo** splat, no mesmo formato do que já existe (RGBA a 2
texels/célula, [`chao_view.ts:210`](../../web/src/chao_view.ts)) — o splat
atual continua sendo neve/umidade/serapilheira/pegada:

- **R** areia, **G** grama, **B** floresta, **A** rocha (ordem em
  `biomas.json`).
- No fragmento: `cor = areia*R + grama*G + floresta*B + rocha*A`, com dither
  ordenado 4×4 para não criar banda.
- A cor por vértice continua por cima, com variação macro (tom, luz, estação);
  o splat cuida da microtransição.
- **Areia molhada** e **espuma** são faixa de 1 a 3 células na costa, não
  bioma.
- **Filtro bilinear + mipmap**; sem isso a fronteira cintila quando a câmera
  gira ([`chao_view.ts:215`](../../web/src/chao_view.ts)).

**Na janela**: o atlas é 5×5 tiles de **34×34** texels (32×32 do chunk + 1
texel de borda em cada lado) = **170×170** (~115 KB). O texel é amostrado no
centro de mundo; a borda existe para o bilinear não ver o “fim do chunk”. No
shift, o atlas é copiado/atualizado em faixa, não recriado do zero.

### 6.4 Geometria: malha contínua, colisão quantizada

O topo plano por célula é ótimo para planalto e péssimo para morro: com passos
de 0,25 nível (0,1 unidade), uma serra de 3 unidades vira **até 30 degraus**
visíveis. A proposta:

- **Malha visual contínua** na janela: um vértice por canto de célula, altura =
  média ponderada das células vizinhas; normais por diferença central,
  amostrando a função fora da janela na borda.
- **Falésia**: onde a diferença entre vizinhos passa de 0,75 nível, o topo
  continua plano e entra parede. “Suave até o limite, parede depois.”
- **Costa**: a malha desce abaixo da linha d'água numa faixa de 2 a 4 células,
  e o plano do mar (superfície em `y = 0,28`) cobre o degrau. A praia lê como
  rampa, não como muro.
- A **colisão continua na altura da célula**; a diferença visual é de no máximo
  meio passo (0,125 nível).

Como não há LOD nesta fase, os chunks da janela compartilham a mesma malha:
**não existe T-junction nem crack** entre chunks. Se o LOD entrar depois, cada
chunk precisa de saia (`skirt`) — fica registrado.

### 6.5 Ecologia e regra: ecótono, não muro

- **Vegetação por probabilidade**: `p = peso * densidade * ruído`. A floresta
  não começa numa linha; a densidade sobe de 0 a 1 ao longo de 6 a 12 células.
- **Espécies de borda**: arvoreta e palmeira nos ecótonos, arbustos e capim
  alto na transição planície→floresta, musgo e pedra na floresta→montanha.
- **Regra de jogo suave**: velocidade, visibilidade e cobertura são médias
  ponderadas dos biomas. Uma célula de ecótono não é “ou floresta ou planície”.
- **Nada de parede de bioma.** A única barreira é água e falésia (desnível >
  0,5). Bioma nunca bloqueia passagem por si.

### Larguras-alvo

Números numa janela de **80×80**; a régua que vale para qualquer tamanho é a
fração da largura.

| transição | largura | sinais de borda |
|---|---|---|
| mar → praia | 2–4 células (3–5%) | areia molhada, espuma, conchas |
| praia → planície | 4–8 (5–10%) | dunas, capim, arbustos, palmeiras |
| planície → floresta | 6–12 (8–15%) | densidade de árvores, sub-bosque, sombra |
| floresta → montanha | 4–8 (5–10%) | árvores rareando, rocha, musgo |
| planície → montanha | 5–10 (6–12%) | campo rupestre, pedras soltas |

## 7. Os quatro biomas

| bioma | faixa | umidade | material | vegetação | regra |
|---|---|---|---|---|---|
| **praia** | 1,0–1,5 nível | baixa | areia | palmeira rara, tronco, concha | anda mais devagar; sem grama |
| **planície** | 1,5–3,5 | média/baixa | grama, terra | grama, flores, arbusto, árvore isolada | rápido, visibilidade alta |
| **floresta** | 1,5–5,5, úmida | alta | serapilheira | mata, figueira, emergente, arvoreta | densa, pouca visibilidade, cobertura |
| **morros/montanha** | 3,5–8,0 | baixa | rocha, grama rala | árvore até a linha de árvore, musgo, pedra | lento, falésias, mirante |

No mundo inteiro, os biomas formam **regiões de 200 a 600 células**: a janela
de 80 vê uma região e um pedaço da vizinha, o que é o desejado. A floresta pode
subir morro (até ~5,5 níveis) se úmida; acima entra a linha de árvore. A praia
acompanha qualquer costa baixa; a montanha é o único bioma com rocha exposta.

As **5 espécies existentes** cobrem os papéis: `mata`, `figueira` e `emergente`
na floresta; `arvoreta` no ecótono; `palmeira` na praia. Nenhuma espécie nova é
obrigatória na primeira fatia.

### 7.1 Água e costa

- **Mar global** no nível 0, superfície em `y = 0,28` (a mesma do rio,
  [`natureza.ts:15`](../../web/src/sim/natureza.ts)); bloqueia como o `~`.
- **Profundidade por distância da costa**: a cor escurece para o fundo.
- **Espuma** de 1 a 2 células no encontro com a areia; acabamento, não bioma.
- **A praia desce** na malha visual abaixo da superfície; o plano de água cobre
  o degrau e a colisão fica no nível 1.
- **Horizonte**: a névoa a ~55–65 unidades esconde a borda da janela e o fim
  do mundo; não é preciso oceano infinito.

## 8. Altitude, relevo e escala vertical

- **Morro** = 3,5–5,5 níveis (1,4–2,2 unidades), encosta longa e arredondada.
- **Montanha** = 5,5–8,0 níveis (2,2–3,2 unidades), crista, falésia e pouca
  vegetação. O `ridged` é o que separa uma coisa da outra.
- **Quantos picos por região:** 1 a 3 acima de 6 níveis; mais que isso vira
  serrilhado. Como o mundo é grande, “por região” vale mais que “por mundo”.
- **Escala vertical:** 8 níveis = 3,2 unidades. A câmera de longe vê 25
  unidades, então o pico ocupa ~13% da tela. Hoje o teto é 1,2 unidade (5%).
- **Sombras:** o sol **segue o foco** e o quadro ±34/±46 cobre a câmera; não
  há cascata nem sombra do mundo inteiro. O que muda é só o alvo.
- **O morro tapa a criatura?** A câmera é orbital e o terreno contínuo pode
  ficar entre a câmera e o animal. O sistema de oclusão atual cobre folha e
  casca, **não chão**: ou o terreno entra no dither de oclusão, ou a câmera se
  aproxima quando o raio bate na encosta. É decisão da F2.
- **Escala do mundo:** 2048 células a 2 unidades/s = ~17 min no eixo. A
  travessia é longa o bastante para o mundo parecer inteiro, e a janela de 80
  é 3 telas de câmera — não se vê a borda.

## 9. Streaming e desempenho

### Orçamento por chunk (16×16)

| item | valor estimado |
|---|---|
| células | 256 |
| amostras de ruído (5 oitavas + warp + ridge) | ~3 mil |
| geração pura | 0,42 ms medido em TS (protótipo Python: 4,2 ms) |
| triângulos do chão | 512 |
| tufos de grama (12/célula) | ~3 mil |
| memória (altura + células + grama) | ~0,3–0,5 MB |

### Orçamento da janela (5×5 = 80×80)

| item | valor estimado |
|---|---|
| células | 6.400 |
| geração pura | 31,2 ms medido em TS (25 chunks); protótipo Python: 108 ms |
| triângulos do chão | 12,8 mil (até ~20 mil com falésias) |
| tufos de grama | ~34 mil (teto 40 mil) |
| árvores | ~140 |
| atlas de bioma | 170×170 RGBA (~115 KB) |
| memória total | ~3–5 MB |

### Como o shift não engasga

- **Prefetch** da próxima faixa na direção do movimento; a janela anda 16
  células, não 1.
- **Geração em worker** (recomendado na F2): a janela é pura e vira arrays
  transferíveis; o main só monta malha/atlas/grama.
- **Time-slice**: no máximo 4 ms de geração por frame; a janela fica pronta em
  ~27 frames (~0,45 s) e o jogador está a 16 células da borda.
- **Incremental**: ao andar 1 chunk, **5 dos 25** chunks são novos (uma faixa);
  no diagonal, 9. Copiar os antigos e gerar só a faixa é 20–36% do custo. O
  atlas e a grama seguem a mesma ideia.
- **Grama**: o rebuild de 34 mil tufos é o item mais pesado (~10 ms). Pool de
  instâncias por chunk ou cópia da região que fica; se engasgar, baixar a
  densidade no modo econômico.
- **Névoa** a 55–65 unidades: esconde a borda da janela e dá tempo de gerar.

### Draw calls

Chão 1, troncos 1, copas 1, pedras 1, grama 3 (tufos, cartões, flores), água 1
= **8**. A janela é uma malha só; não há draw call por chunk nesta fase.

### Tamanhos de chunk

| chunk | chunks na janela 80×80 | geração/chunk | shift | observação |
|---|---|---|---|---|
| 8×8 | 100 | ~0,5 ms | 8 células | prefetch fino, livro-caixa maior |
| **16×16** | **25** | **~2–5 ms** | **16** | **equilíbrio recomendado** |
| 32×32 | 9 | ~4–8 ms | 32 | hitch maior; menos chunks |

## 10. Integração no código

| arquivo | mudança | risco |
|---|---|---|
| `web/src/sim/mapa/ruido.ts` | hash, valor, fBm, `ridged`, warp | baixo; puro e testável |
| `web/src/sim/mapa/campo.ts` | continente, serras, umidade, pesos | médio; calibrar números |
| `web/src/sim/mapa/chunk.ts` | `gerarChunk(cx,cz,semente)` puro | baixo; base de tudo |
| `web/src/sim/mapa/janela.ts` | `gerarJanela(origem,tamanho,semente)` | baixo |
| `web/src/sim/mapa/alturas.ts` | faixas, quantização, rampa local | médio; puro por coordenada |
| `web/src/sim/mundo.ts` | `origem` + `alturas?` + `altura()` + `validar()` | **alto**; mexe na regra |
| `web/src/sim/mapa/gerenciador.ts` | janela, shift, rebase, limites do mundo | **alto**; o coração do streaming |
| `web/src/mapa_view.ts` | malha contínua, textura de bioma, mar, névoa, vegetação | médio; cena de debug |
| `web/src/sim/mapa/vegetacao.ts` | árvores, tufos e POIs puros por janela | médio; custo ~14–24 ms |
| `web/src/sim/mapa/save.ts` | save versionado, validação e edições | baixo; formato |
| `web/src/sim/mapa/semente.ts` | semente/origem da URL | baixo |
| `web/src/sim/mapa/andarilho.ts` | passo/colisão do jogador | baixo; reusa `Mundo` |
| `web/src/jogo_chunks.ts` | lobo, câmera, streaming e HUD da fatia | médio; página separada |
| `web/terreno.html` + `web/src/terreno_debug.ts` | cena 3D de debug, controles e HUD | baixo; fora do build |
| `web/src/sim/natureza.ts` | vira preset (`origem = X0/Z0`) | baixo; testes antigos dependem |
| `web/src/data/biomas.json` + `dados/biomas.json` | paleta, faixas, densidades | baixo; é dado |
| `web/src/world_gen.ts` | altura do campo, malha da janela, splat, vegetação | **alto**; é a maior fatia |
| `web/src/chao_view.ts` | `tBioma` + atlas da janela | médio; shader mobile |
| `web/src/main.ts` | origem da janela, rebase, `buildWorldGenerated` | **alto**; ~8 usos de `X0/Z0` |
| `web/src/types.ts` | `MAP` sai; origem/tamanho vêm da janela | médio; 3 consumidores |
| `web/src/world.ts` | quadro de sombra (se ainda usado) | baixo |
| `web/tests/mapa.test.ts` | propriedade, emenda, janela | baixo |

**Duas fontes de constantes:** `X0/Z0/LARGURA/ALTURA` vêm de
[`natureza.ts`](../../web/src/sim/natureza.ts) e são usadas em
[`chao_view.ts`](../../web/src/chao_view.ts),
[`neve_objetos.ts`](../../web/src/neve_objetos.ts),
`data.ts` (removido em 2026-12-02) e [`main.ts`](../../web/src/main.ts), além do
`world_gen`. Há ainda `MAP { X0, Z0, W, H }` em
[`types.ts`](../../web/src/types.ts), consumido por
`data.ts` (removido em 2026-12-02), [`oclusao_view.ts`](../../web/src/oclusao_view.ts)
e [`world.ts`](../../web/src/world.ts). Com janela, **nenhuma das duas pode
continuar fixa**: a origem e o tamanho vêm do `ChunkManager`; o
`superficie.json` (origem do splat) acompanha. É encanamento, mas é o item que
mais dá defeito visual silencioso.

**Compatibilidade:** o caminho mais seguro é **não reescrever** `natureza.ts`
na primeira fatia. O gerador novo é um módulo separado; o mapa antigo continua
sendo o preset que a suíte atual conhece. A troca do `main` para
`buildWorldGenerated` acontece quando o kernel de chunk passar nos testes de
emenda e janela — antes disso, o jogo não muda. Quando a troca acontecer,
`cena.json` e `buildWorld` saem do caminho de execução e ficam como
asset/histórico.

**Dados, não código:** paleta, faixas de altura, densidade de cada bioma e
quais espécies entram em cada um vão para `dados/biomas.json` (com cópia em
`web/src/data/`, o padrão do projeto). O código lê; o design ajusta.

**Cor da vegetação por bioma:** a copa gerada hoje **não recolore por
instância** — o comentário em [`world_gen.ts:604`](../../web/src/world_gen.ts)
explica que o `setColorAt` não vira `USE_COLOR` no three 0.187. Para floresta e
planície não terem a mesma copa, ou se usam **2–3 materiais** ou se corrige o
caminho da cor por instância. É decisão da F3, não efeito colateral do chunk.

**Save:**

```json
{
  "versao": 1,
  "gerador": 2,
  "semente": 20261130,
  "posicao": [123.5, -45.0],
  "edits": { "12,-3": "escavado", "-8,4": "arvore_removida" }
}
```

O mapa não é salvo: os chunks são regenerados. As edições são aplicadas por
célula depois da geração. Se o gerador mudar de versão, o save antigo ou migra
ou avisa — não se regenera um mundo diferente por baixo dos pés.

### F0/F1/F2/F3/F4 — o que já está no código

- [`web/src/sim/mapa/ruido.ts`](../../web/src/sim/mapa/ruido.ts) — hash
  inteiro, ruído de valor, fBm e `ridged` 0..1.
- [`web/src/sim/mapa/campo.ts`](../../web/src/sim/mapa/campo.ts) — continente,
  serra, umidade, pesos, `desagua` (praia só se desce até o mar em 8 passos) e
  nível de jogo.
- [`web/src/sim/mapa/chunk.ts`](../../web/src/sim/mapa/chunk.ts) — chunk 16×16
  com halo 18×18, `gerarChunk` puro e `hashChunk`.
- [`web/src/sim/mapa/janela.ts`](../../web/src/sim/mapa/janela.ts) — janela
  5×5 chunks (80×80), `MapaGerado` e início por varredura.
- [`web/src/sim/mundo.ts`](../../web/src/sim/mundo.ts) — `origem` e `alturas`
  por célula, com o terreno como reserva.
- [`web/tests/mapa.test.ts`](../../web/tests/mapa.test.ts) — 16 testes: 10 mil
  pares de emenda, exaustivo 4×4, controle negativo, isolado × janela,
  determinismo, bordas do mundo, calibração, cotas globais, início do mundo e
  `Mundo` com origem.
- [`web/debug-mapa.html`](../../web/debug-mapa.html) — prévia 2D (fora do build
  de produção) com a grade de chunks e o botão **terra**.

Medições da F1: **0,42 ms/chunk** e **31,2 ms/janela** (80×80). Calibração
local (-192..191): praia 14,3%, montanha 7,9%, floresta 42,9%, planície 34,8%;
varredura global (2048², passo 24): **terra 56,9% · praia 9,1% · montanha 16,3%
· floresta 35,3% · planície 39,2%**, níveis 1..7,25. As quatro cotas e o cume de
6+ fecham. O início do mundo é um selo puro (`inicioDoMundo`) que varre anéis de
8 em 8 células a partir de `(0,0)` e devolve praia/planície baixa, plana e com
3×3 estável.

A F1 prova a arquitetura e o equilíbrio. A praia ainda pode aparecer como
laguna costeira (areia em volta de água doce), o que é aceitável; se o operador
quiser só areia de mar, uma fatia futura diferencia água salgada de doce.

A F2 fechou a **cena 3D de debug**:

- [`web/src/sim/mapa/gerenciador.ts`](../../web/src/sim/mapa/gerenciador.ts) —
  janela ativa, `deslocamento` em células e `rebasear` (posição local −
  deslocamento × 32).
- [`web/src/mapa_view.ts`](../../web/src/mapa_view.ts) — malha 81×81 (12.800
  triângulos), textura 160×160 (2 texels/célula), mar, luz, névoa e câmera
  orbital.
- [`web/terreno.html`](../../web/terreno.html) +
  [`web/src/terreno_debug.ts`](../../web/src/terreno_debug.ts) — cena
  full-screen, setas/WASD andam de chunk em chunk, HUD com origem e biomas.
- [`web/tests/gerenciador.test.ts`](../../web/tests/gerenciador.test.ts) — 15
  testes de janela, shift, rebase e limites; e
  [`web/tests/mapa_view.test.ts`](../../web/tests/mapa_view.test.ts) — 2 testes
  da malha/textura sem WebGL (vértices, 12.800 triângulos, alturas 0..3,2, UV,
  RGBA opaca e oceano/terra distintos).

**O WebGL headless deste ambiente perde contexto até com um cubo mínimo**, então
não há screenshot confiável da cena 3D; a página foi validada por testes de
dados e deve ser aberta no aparelho em `/terreno.html`. O jogo atual continua
com a cena exportada: a F2 é uma cena paralela, não a substituição do `main`.

A F3 fechou a **vegetação e os POIs**:

- [`web/src/sim/mapa/vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) —
  árvores, tufos e POIs puros por célula de mundo, com margem de 2 células,
  cinco espécies por bioma, clareira fixa no selo `inicioDoMundo` e POIs de
  grade de 128 em 128.
- [`web/src/mapa_view.ts`](../../web/src/mapa_view.ts) — 8 draw calls novos:
  troncos, 5 copas (uma cor por espécie), grama e discos de POI; `yBase =
  nível × 0,4`.
- [`web/src/debug_mapa.ts`](../../web/src/debug_mapa.ts) — sobreposição 2D:
  árvores como pontos, POIs como discos, anel branco no início.
- [`web/tests/vegetacao_mapa.test.ts`](../../web/tests/vegetacao_mapa.test.ts)
  — 8 testes: determinismo, só terra, POIs, densidade floresta > planície,
  margem, sobreposição de janelas (93 árvores e 5.405 tufos idênticos) e POI de
  grade nas duas janelas.

Medições na janela do selo: **250 árvores · 9.176 tufos · 1 POI**; vegetação
em ~14–24 ms (o total da janela, com geração do terreno, ficou em ~86 ms no
navegador). A densidade é **0,236 árvore/célula na floresta** contra **0,035 na
planície**; 1.267 itens caem na margem de 2 células, o que prova que a copa não
corta na borda.

**Limite:** ainda não há pool/worker; os ~86 ms por deslocamento são um hitch
visível e a integração no jogo precisa fatiar a vegetação. A F3 é cena de
debug + prévia 2D, não o jogo. A imagem de evidência é a prévia 2D
(`/debug-mapa.html`), porque o WebGL headless não rasteriza.

A F4 fechou a **água, o save e a semente**:

- [`web/src/mapa_view.ts`](../../web/src/mapa_view.ts) — textura do mar 80×80
  por BFS de distância à terra: água rasa/funda, **espuma** na primeira célula
  de mar encostada na costa e **areia molhada** na praia vizinha.
- [`web/src/sim/mapa/save.ts`](../../web/src/sim/mapa/save.ts) — save
  versionado (`versao`, `gerador`, `semente`, `posicao`, `edits`), validação,
  parse/serialize e edição por célula. Versão/gerador futuro é recusado.
- [`web/src/sim/mapa/semente.ts`](../../web/src/sim/mapa/semente.ts) —
  `?semente=42` (ou `?seed=42`) e `?x=-48&z=80`; as duas páginas de debug leem
  e sincronizam a URL com a origem atual.
- Testes: `save.test.ts` (4), `semente.test.ts` (2) e o teste de textura do mar
  em `mapa_view.test.ts` (3, incluindo espuma/água rasa).

A semente 42, por exemplo, abre numa costa com **41% mar · 8% praia · 43%
floresta** e 658 árvores; recarregar a mesma URL reconstrói a mesma janela.
**O rio por spline ficou de fora** (era opcional na F4): a água do jogo/da
simulação continua bloqueando pelo `~`, e o mar da cena é o plano com a
textura de distância.

**Limite:** o save ainda não é gravado/lido por uma tela do jogo e as edições
não são aplicadas à vegetação; a F4 entrega o formato e os testes. A cena
continua paralela ao `main`.

A F5 deu o **primeiro passo da integração**: uma fatia jogável separada.

- [`web/jogo-chunks.html`](../../web/jogo-chunks.html) +
  [`web/src/jogo_chunks.ts`](../../web/src/jogo_chunks.ts) — a janela
  procedural com o lobo, câmera de terceira pessoa, andar por setas/WASD ou
  botões, `Mundo` para colisão e `GerenciadorJanela` rebaseando o ator quando o
  chunk muda.
- [`web/src/sim/mapa/andarilho.ts`](../../web/src/sim/mapa/andarilho.ts) — o
  passo do jogador reusa `Mundo.limitarSegmento`: água, falésia e borda do
  mapa barram; o deslize diagonal é o da sim. 4 testes.
- Teste no navegador (headless): **60 fps**, posição 40,5 → 46,2 andando para a
  direita; andando mais, a origem mudou de `-48,80` para `-32,80` e o ator foi
  rebaseado para 55,6 na janela nova, sem erro de console.
- Total: **411 testes**.

**Limite:** a F5 não tem gestos, clima, superfície, HUD nem a cena rica do
jogo; é o laço mundo → colisão → ator → câmera → streaming. O `main` não foi
tocado nessa fatia.

A F6 fechou a **integração no jogo** (2026-11-30):

- [`web/src/mundo_chunks.ts`](../../web/src/mundo_chunks.ts) — construtor da cena
  da janela: terreno em blocos com o material do `chao_view` (splat, detalhe,
  tinta e sombra de nuvem), casca de relevo, grama volumétrica, mata/POIs por
  `gerarVegetacao`, mar com `construirTexturaMar`, lobo por `carregarLobo`.
  Devolve um `World` compatível; `atualizar` reconstrói só o conteúdo da janela,
  sem recriar lobo, sol, vento ou nuvens.
- [`web/src/main.ts`](../../web/src/main.ts) — o caminho **padrão** abre
  `?semente=N` (`seed` e `x`/`z` também), gera a janela e a `Mundo` com os
  troncos da vegetação, põe o corpo no selo/início e o adversário num POI ou
  célula andável. O caminho antigo (`cena.json` + `buildWorld`) fica em
  `?mundo=antigo`.
- **Streaming**: `GerenciadorJanela` no laço; ao andar a 16 células da borda a
  janela desliza e o `main` rebaseia corpo, adversário, traço, rota, marcas,
  tiros e depósitos (`Corpo.rebasear`/`Adversario.rebasear`). O `Mundo`, a
  `Superficie`, o campo de água e os alvos são regenerados; a cena troca o
  conteúdo. A cena é desenhada em coordenada de MUNDO, então o foco da câmera
  não pula: o mesmo ponto continua no mesmo lugar.
- **Colisão**: os troncos da vegetação entram em `Mundo.objetos` e bloqueiam a
  célula; água (`~`) e falésia (> 0,5 nível) continuam barrando. Os alvos vêm
  das árvores e dos POIs (`alvosDaJanela`).
- **Alturas**: a grama usa `campoAltura(..., { niveis })` — nível POR CÉLULA da
  janela, não a altura fixa do símbolo —, então nasce no piso certo em rampa e
  montanha.
- **Semente/origem**: a URL é sincronizada a cada shift (`semente`, `x`, `z`), e
  recarregar o link reconstrói a mesma janela.
- **Testes**: `web/tests/mundo_chunks.test.ts` (14) cobre origem/selo, início
  andável, bloqueio por árvore e água, alvos, superfície no canto do splat,
  campo de água, altura por nível, terreno sem saia, mata e rebase. Total:
  **425 testes**.
- **Smoke no navegador** (headless, WebGL perde contexto): `?semente=42` não
  busca `cena.json`; o HUD marca 30–60 fps; um gesto andou ~290 px e a câmera
  ficou a ~0,5 do corpo; caminhando até a borda a origem foi de `-48,80` para
  `-32,80`, com salto de mundo ≤ 0,12 unidade e a célula continuou andável;
  árvore e água bloquearam. `?mundo=antigo` continua carregando `cena.json`.

**Limite da F6:** a reconstrução da janela era **síncrona**. Medido no
navegador headless ~0,4–0,5 s por shift (0,39 s e 0,46 s nas duas medições;
grama ~0,32 s, terreno ~0,05 s, mata ~0,02 s, superfície ~0,01 s depois da
otimização das copas). Não havia worker, prefetch, time-slice nem pool de
grama. O save ainda não tem tela e as edições não entram na vegetação; o rio
por spline continua fora.

**Pré-construção da janela seguinte (2026-12-01).** O shift deixou de gerar
tudo no quadro. Quando o corpo chega a 32 células da borda (~5,5 s no sprint),
um **Worker** prepara os dados puros da próxima janela — mapa, vegetação,
máscara + campos da grama (4×4 amostras) e as **matrizes** das três camadas
(114 mil instâncias) — e a cena monta o conteúdo escondido em etapas de ~5 ms
por quadro. No cruzamento da borda a troca é só de ponteiros: nada de geometria
nasce no quadro do shift. A flora, o mar e os POIs entram no mesmo preparo.

- **Antes (fallback síncrono, mesma medição):** shift de 459–1545 ms; grama
  329–446 ms (campos ~280–600 ms + semeio/malhas), terreno 46–180 ms, janela
  40–134 ms, vegetação 13–99 ms, flora 5–25 ms, superfície ~7 ms, água ~3 ms,
  mar 1–38 ms. Maior quadro: >1 s.
- **Depois (caminho normal):** o `atualizarJanela` mede **1,4–6,3 ms** por
  shift (rebase + alvos + troca da cena; 3,0 e 3,9 ms na rodada final). O
  Worker leva 0,6–2,6 s **fora do quadro**; a montagem da cena no principal
  custa 59–128 ms de CPU, fatiada em 25 recortes de terreno (fundidos numa
  malha só antes de entrar na cena: continuam 1 draw call de terreno e 1 de
  relevo) + flora + grama + POIs + mar, com no máximo ~41 ms num único quadro. Caminhando 22 s no
  headless (SwiftShader), com 2 shifts numa fileira andável: o maior intervalo
  entre quadros foi **33,4 ms** (16,7 e 16,8 ms nos quadros dos shifts; pior
  rodada observada: 83,4 ms), nenhum erro de página; o ponto de MUNDO variou
  ≤0,0625 unidade e a célula continuou andável. A câmera andou 0,04–0,06
  unidade no quadro do shift (contra até 0,22 num quadro normal) — sem pulo. O
  headless perde o contexto WebGL (`isContextLost() === true`), o que infla
  picos isolados — numa medição ociosa (sem shift, sem caminhada) também
  apareceram gaps de ~1 s; eles são do ambiente, não do streaming. O custo do
  shift medido no próprio `atualizarJanela` não depende disso.
- **Regra:** a previsão escolhe UM eixo — o da borda mais próxima do disparo
  entre os eixos em que o corpo está andando naquela direção. Previsão furada
  (direção mudou, teletransporte, Worker indisponível) cai no caminho
  síncrono, que continua sendo o da F6: o jogo nunca depende do preparo para
  andar. A troca por conteúdo **inteiro** (não por faixa) evita emenda de
  campo/saia entre chunks; a estratégia incremental por 16×16 fica para quando
  o upload de ~7 MB de instâncias por shift pesar no aparelho.
- **Testes:** 451 no total; `prefetch_janela.test.ts` cobre `deslizarJanela`,
  `prever`, `aplicarPrevisto`, rebase sem teleporte, previsão de um eixo,
  `prepararJanela`, a matriz composta do lote (contra o cartão semeado) e o
  terreno fatiado em 25 chunks (soma igual à janela inteira).

**Flora detalhada de volta (2026-11-30, logo depois da F6).** A F6 desenhava a
mata com cilindros e icosaedros; o jogo em chunks voltou a usar as malhas da
cena antiga por um asset separado:

- [`web/public/data/flora.json`](../../web/public/data/flora.json) — 24 malhas,
  2,2 MB, sem `mundo`/`batches` e sem normais (o `makeGeometry` recomputa).
  Gerado por [`tools/gerar-flora.mjs`](../../tools/gerar-flora.mjs) a partir do
  `cena.json`; o jogo busca por `fetch` com cache de uma promessa (não entra no
  bundle) e, se falhar, cai na mata simples da F6.
- [`web/src/flora_detalhada.ts`](../../web/src/flora_detalhada.ts) — pareia
  tronco+copa por espécie e variante (`_0/_1` sorteada por hash da célula),
  instancia samambaias, sub-bosque, rochas e troncos caídos só em
  floresta/planície (sem água, POI ou célula de árvore) e usa os materiais
  antigos (vento, folhagem, neve e oclusão), não um Lambert sem patch.
- **Escala:** a árvore detalhada casa a altura da árvore simples que ela
  substitui (`ESCALA_ARVORE` ≈ 0,47–0,60; a malha antiga tem 8,5–13,7
  unidades); samambaia, sub-bosque, rocha e caído ficam na escala antiga
  (≈ 0,4–1,0), que conversa com a grama e com o lobo de 1,4 unidade. A 0,12 a
  árvore teria a altura do lobo e a samambaia 8 cm.
- **Densidade:** `gerarVegetacao` ganhou `densidade` (padrão 1, multiplica só a
  probabilidade de árvore; a mata reduzida é subconjunto determinístico). O
  jogo usa 0,28 (658 → 174 árvores na janela do selo) e 0,7 de sub-bosque.
- **Orçamento medido na janela do selo:** 1,20 M triângulos e 31 draw calls
  (flora 772 mil em 24 draw calls; a grama, ~400 mil, é a maior parte do
  resto). Montar a flora custa ~20 ms por shift. Em janelas de floresta densa
  a flora chega a ~1,06 M (232 árvores) e o total a ~1,56 M: o teto ainda
  pede quota por chunk ou LOD.
- **Testes:** 451 (26 novos desde a F6; 9 da pré-construção) e o smoke
  `?semente=42` sem `cena.json`, sem erro de app e com a origem mudando no
  shift.

**Blindagem do shift e do traço (2026-11-30, teste do operador).** O operador
relatou dois defeitos no aparelho: (1) ao atravessar a borda a **linha
pontilhada virava um "vai e vem" enorme**; (2) cada troca podia **travar a
tela** ~1 s. Três correções, todas medidas por teste, nenhuma delas mudando a
regra de jogo:

- **Traço**: a projeção tela→chão devolvia a posição do CORPO quando o raio não
  cortava o plano (dedo acima do horizonte) — um evento sem projeção virava um
  delta de tela inteira. Agora `mundoDeTela` devolve `null`, o ponto é
  **pulado**, e cada passo do traço tem **teto de 3 células** (`passoTraco`, em
  `sim/trajetoria.ts`). O `livePath` também deixou de rodar **por evento** de
  ponteiro: refazia Douglas-Peucker + limpeza + marcas dezenas de vezes no mesmo
  quadro; agora é 1×/quadro no laço.
- **Pré-construção com o corpo parado**: a direção do último quadro é zero
  quando o corpo para, e a janela seguinte não começava a ser montada — a borda
  chegava no shift síncrono. `direcaoMaisProxima` (pura, em `gerenciador.ts`)
  aponta para o disparo de borda mais perto e a antecedência foi de 32 para 40
  células (24 é a maior distância corpo→disparo dentro de 80×80).
- **Descarte fatiado**: `processarDescarte` soltava no mínimo **uma janela
  inteira por quadro** (terreno, flora, mata, POIs, grama e mar juntos) — o
  engasgo logo DEPOIS do shift. Agora a janela velha entra numa fila de **6
  etapas** independentes e cada quadro executa etapas até ~2 ms (no mínimo uma,
  para haver progresso).
- **Painel `?debug=1`**: fps, triângulos, chamadas, `geo`/`tex`/`prog` do
  renderer, ms e contagem de shifts, fase da pré-construção, origem e pontos de
  traço perdidos. É o que separa **vazamento** (`geo`/`tex` subindo), **densidade
  de bioma** (triângulos subindo) e **térmica** (tudo estável e fps caindo) no
  aparelho, sem console.
- **Testes:** 463 (12 novos: `traco.test.ts`, direção da borda e orçamento do
  descarte). **Limite:** o ganho dos dois bugs ainda NÃO foi medido no aparelho;
  o teto de 3 células do traço é o número a calibrar com o contador de pontos
  perdidos do painel.

**Shift adiado, nunca reconstruído no quadro (2026-11-30, 2ª rodada).** No
aparelho a travada continuou: o caminho síncrono (0,5–1,5 s) ainda era o normal
quando a janela preparada não casava. Agora, se o conteúdo não está pronto, o
shift fica **PENDENTE** com a origem que ele vai ter: a `Mundo` atual ainda cobre
16 células à frente e o corpo continua andando; a pré-construção passa a mirar
**essa** janela (o descarte de uma preparação errada é imediato, sem os 60
quadros do vagar) e a troca acontece no quadro em que ela fica pronta. O caminho
síncrono só entra com o corpo a **2 células da borda da `Mundo`**, onde o passo
já seria barrado de qualquer jeito. Efeito visível aceitável: se a preparação
atrasar, o corpo encosta na borda da janela por um instante — melhor do que 1 s
de tela travada.

O relatório de teste (`galapago-teste-*.json`) agora carrega `build` (o bundle
`index-xxxx.js` que rodou), `debug` (triângulos, chamadas, `geometrias`,
`texturas`, `programas`, último shift, `adiamentos`, fase da pré-construção,
pontos de traço perdidos), os **últimos 12 shifts** (com `prefetch`/`adiado` e
ms) e os **últimos 12 quadros acima de 50 ms** com a fase em que estavam. É com
isso que a próxima rodada sabe se a travada restante é preparo, GPU ou fallback
sem precisar de console no celular.

## 11. Fatias (roadmap)

| fatia | o que entrega | pronto quando | estimativa |
|---|---|---|---|
| **F0 — kernel de chunk** ✅ | campos puros, `gerarChunk`, `gerarJanela`, `Mundo` com `origem`, testes de emenda, prévia 2D | 10 mil pares da **mesma coordenada** com 0 divergência; 376 testes; 0,62 ms/chunk e 30 ms/janela | **feita em 2026-11-30** |
| **F1 — biomas e altitude** ✅ | continente, serras, 4 pesos, quantização, início por selo | cotas globais 9,1/16,3/35,3/39,2; níveis 1..7,25; início costeiro plano; 16 testes | **feita em 2026-11-30** |
| **F2 — streaming e malha** ✅ | gerenciador, malha contínua, textura de bioma, névoa, cena 3D de debug | 12.800 triângulos, 15 testes de janela + 2 de malha; cena aberta no aparelho | **feita em 2026-11-30 (debug)** |
| **F3 — vegetação e POIs** ✅ | árvores/grama por janela, margem de 2 células, clareiras e POIs | 250 árvores/9.176 tufos na janela do selo; 8 testes; sobreposição idêntica | **feita em 2026-11-30 (sem pool)** |
| **F4 — água, save e semente** ✅ | textura de mar, espuma, areia molhada, save versionado e semente na URL | 407 testes; semente 42 reconstrói a janela; mar/espuma testados | **feita em 2026-11-30 (sem rio)** |
| **F5 — fatia jogável** ✅ | lobo, câmera, colisão da `Mundo` e rebase da janela | 60 fps; shift de origem com rebase do ator; 4 testes de passo | **feita em 2026-11-30 (sem clima/gestos)** |
| **F6 — integração no jogo** ✅ | `main` na janela; cena exportada em `?mundo=antigo`; streaming com rebase; superfície/grama/água/POIs/alvos | sem `cena.json` no caminho padrão; smoke de gesto e borda; 425 testes | **feita em 2026-11-30 (shift síncrono)** |

Cada fatia é um pacote de sessão; não é para começar sem o operador escolher.
A integração no jogo foi entregue na F6 e a pré-construção da janela seguinte
em 2026-12-01; o que falta é a **faixa incremental** (reusar os chunks que
sobrem no shift para cortar o upload de instâncias), a tela de save e o rio por
spline.

## 12. Riscos

| risco | prob. | impacto | mitigação |
|---|---|---|---|
| hitch ao deslocar a janela | média | alto | pré-construção + Worker (feita em 2026-12-01; shift 2–4 ms); faixa incremental corta o upload |
| emenda entre chunks | média | alto (é o pedido) | funções puras, texel de mundo, teste de 10 mil bordas |
| rebase de posições errado | média | alto | rebase só no shift; corpo, câmera, partículas, água, oclusão e sombra leem a MESMA origem; teste de andar 20 chunks |
| grama estourar a janela | alta | alto | 5×5, pool por chunk, modo econômico |
| `Mundo`/`X0/Z0/MAP` refactor | alta | alto | preset antigo intacto, testes novos separados |
| save quebrar com gerador novo | baixa | médio | versão + migração/aviso; seed no save |
| mundo “vazio” ou repetitivo | média | alto | clima macro, POIs, marcos, 200–600 células por região |
| morro ocultar a criatura | alta | alto | terreno no dither de oclusão ou câmera que se aproxima |
| precisão longe da origem | baixa | baixo | hash inteiro; posições relativas à câmera no desenho |

## 13. O que o operador precisa decidir

1. **Mundo finito de 2048×2048** (recomendado) ou infinito de verdade?
2. **Chunk 16×16** (recomendado), 8×8 ou 32×32?
3. **Janela 5×5 chunks (80×80)** (recomendado) ou 7×7 (112×112, exige baixar a
   grama)?
4. **Borda do mundo:** oceano (recomendado) ou parede invisível?
5. **Início:** costa perto de `(0,0)` (recomendado) ou ponto aleatório da
   semente?
6. **Rio:** só mar na primeira fatia (recomendado) ou rio por spline já na F4?
7. **Save:** semente + versão + edições (recomendado) ou mapa inteiro?
8. **Qualidade da grama:** densidade cheia (recomendado no celular topo) ou
   modo econômico desde o início?
9. **Narrativa:** o [`CONCEITO`](../CONCEITO.md) fala em “ilha”; o mundo em
   chunks pode ser um arquipélago/continente. A recomendação é a **ilha
   inicial ser uma região** de um mundo maior, não o mundo inteiro. Confirma?

## 14. Apêndice — fórmulas e parâmetros

### Ruído determinístico

```ts
function hash2(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
```

Interpolação quíntica (`6t⁵ − 15t⁴ + 10t³`) entre os quatro cantos; fBm com
`soma += amplitude * ruído; amplitude *= 0,5; frequência *= 2`. O hash inteiro
evita `Math.sin`, que não é bit-idêntico entre motores.

### Parâmetros de reserva

| parâmetro | valor | efeito |
|---|---|---|
| `chunk` | 16 | células por lado |
| `janela` | 5×5 chunks | 80×80 células |
| `mundo` | 2048×2048 | células; oceano na borda |
| `oitavas` | 5 | detalhe do continente |
| `base_escala` | 0,004 | ~250 células de onda |
| `serra_faixa` | 0,002 | ~500 células |
| `serra_escala` | 0,016 | ~64 células |
| `nivel_max` | 8 | 3,2 unidades |
| `passo` | 0,25 | 0,1 unidade |
| `tolerancia_andar` | 0,5 | regra existente |
| `nivel_mar` | 0,08 | offset do continente; 56,9% de terra |
| `praia_altura` | 0,14 → 0,02 | faixa de areia |
| `desagua_passos` | 8 | praia só se desce até o mar |
| `floresta_umidade` | 0,54 → 0,68 | fronteira úmida |
| `montanha_altura` | 0,48 → 0,64 | linha de rocha |
| `ecotono_min` | 0,15 | 15% da janela |
| `rampa_iteracoes` | 3 | suaviza picos; raio de 3 células |

### Glossário

- **Célula:** unidade da grade; 1 célula = 1 unidade = 32 px.
- **Chunk:** 16×16 células; unidade de geração e orçamento.
- **Janela:** 5×5 chunks (80×80) que a `Mundo` contém e a cena desenha.
- **Mundo:** 2048×2048 células; oceano na borda; pode ser infinito por
  configuração.
- **Nível:** 0,4 unidade de altura; passo de 0,25 nível = 0,1 unidade.
- **Peso:** fração 0..1 de um bioma numa célula; a soma dos quatro é 1.
- **Ecótono:** célula com dois ou mais pesos ≥ 0,2; a faixa de transição.
- **Splat:** textura RGBA que mistura materiais no fragmento.
- **Semente:** número que, com as coordenadas, reproduz o mundo inteiro.

## 15. Relações

- [`mapa.md`](mapa.md) — o contrato do mapa atual (camadas, câmera, riacho).
- [`relevo-organico.md`](relevo-organico.md) — estudo de 2026-12-03: altura
  contínua, fronteiras orgânicas e o campo de níveis (retoma §6.3, §6.4 e §8).
- [`../CONCEITO.md`](../CONCEITO.md) — o mundo simulado e o tom do Capítulo 1.
- [`../ARTE.md`](../ARTE.md) — low-poly, cores vivas, sem contorno.
- [`../ARQUITETURA.md`](../ARQUITETURA.md) — as duas camadas e o determinismo.
- [`../../web/src/sim/natureza.ts`](../../web/src/sim/natureza.ts) — o gerador
  atual, que vira preset.
- [`../../web/src/sim/mundo.ts`](../../web/src/sim/mundo.ts) — a grade que ganha
  origem e altura por célula.
- [`../../web/src/world_gen.ts`](../../web/src/world_gen.ts) — a cena gerada
  que recebe a janela.
