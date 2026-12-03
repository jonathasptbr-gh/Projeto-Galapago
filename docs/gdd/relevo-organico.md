# Relevo orgânico e níveis contínuos — estudo e plano

> **Estudo · 2026-12-03, base `f8504a1`.** Pedido do operador: (1) acabar
> com as fronteiras quadradas entre areia, grama, mata, rocha e água; (2)
> trocar o nível unitário em degraus por altura variável e orgânica, com
> morros de verdade, num sistema de níveis reaproveitável pelos fluidos
> (rios, lagos, água de ataque e de chuva). **Não é contrato, não autoriza
> implementação e não entra na fila por existir.** Complementa o
> [estudo do mapa procedural](mapa-procedural.md) (§6.3, §6.4 e §8 de lá
> propunham parte disto e não foram feitos).
>
> **2026-12-03 — T1 autorizada e entregue** (decisões D1–D7 em §8, pelas
> recomendações); estado em [§10](#10-estado-da-t1--2026-12-03).
> **T2 autorizada e entregue no mesmo dia** (terreno contínuo e fronteiras
> orgânicas no jogo, regra intacta); estado em [§11](#11-estado-da-t2--2026-12-03).
> **T3 autorizada e entregue no mesmo dia**, com a sombra do terreno (D5);
> estado em [§12](#12-estado-da-t3-e-da-sombra--2026-12-03). **T4 autorizada e
> entregue no mesmo dia**, com o pulo em 0,8 u; estado em
> [§13](#13-estado-da-t4--2026-12-03). **T5 autorizada e publicada em
> 2026-12-03** (aceite visual no aparelho pendente); estado em
> [§14](#14-estado-parcial-da-t5--2026-12-03). **T6 autorizada pelo operador
> em 2026-12-03, com publicação direta**; estado em
> [§15](#15-estado-da-t6--2026-12-03).

## Em um minuto

- **O quadrado vem do desenho, não do ruído.** O campo procedural já é
  contínuo e os pesos de bioma já são suaves; tudo vira **um símbolo e um
  nível por célula** antes de chegar à tela, e a malha é feita de **blocos**
  (topo plano por célula + paredes). A cor sai do símbolo, por célula, sem
  vértice compartilhado: a fronteira cai exatamente na aresta da célula.
- **A proposta:** um **campo de níveis contínuo** (altura em unidades,
  amostrada em grade de vértices, 2 por célula) que a simulação, a malha, a
  grama, a flora, a criatura e a água leem igual; fronteiras de bioma por
  **pesos por vértice + mistura com ruído no shader**; costa pela **interseção
  do terreno com o plano do mar**; regra de andar por **inclinação**, não por
  diferença de nível entre células.
- **Ordem recomendada:** T1 campo puro → **T2 visual orgânico com a altura de
  hoje** (resolve o ponto 1 sem mexer na regra) → T3 regra por inclinação →
  T4 morros de verdade → T5 água sobre o relevo → T6 edição do relevo.

## 1. Diagnóstico (medido no código)

| sintoma | causa | onde |
|---|---|---|
| degraus/terraços | altura quantizada em passos de 0,25 nível (0,1 u) por célula | [`campo.ts`](../../web/src/sim/mapa/campo.ts) `nivelDeJogo` |
| quinas retas na encosta | malha em blocos: topo plano por célula + parede vertical em cada aresta mais alta | [`world_gen.ts`](../../web/src/world_gen.ts) `construirTerreno` |
| fronteira de cor quadrada | cor do topo vem do **símbolo** da célula (`corDoTopo`); cada célula tem os próprios 4 vértices, então não há mistura entre células | [`world_gen.ts`](../../web/src/world_gen.ts) `corDoTopo` |
| pesos suaves jogados fora | `pesosBioma` (4 planos contínuos) é calculado por chunk e **nenhuma view lê**; o rótulo dominante vira `.`, `,`, `^` ou `~` | [`chunk.ts`](../../web/src/sim/mapa/chunk.ts), [`janela.ts`](../../web/src/sim/mapa/janela.ts) |
| mata e planície sem fronteira | as duas viram o mesmo símbolo `,` | [`campo.ts`](../../web/src/sim/mapa/campo.ts) `materialDeBioma` |
| costa em muro | mar é nível 0 (y 0), terra começa no nível 1 (y 0,4): toda costa é uma parede de 0,4 u; a textura do mar é 1 texel por célula, distância por BFS 4-vizinhos | [`mapa_view.ts`](../../web/src/mapa_view.ts) `construirTexturaMar` |
| grama recortada | a máscara da grama sai do símbolo `,` por célula (o campo de borda suaviza 1–2 células, mas segue a grade) | [`vegetacao.ts`](../../web/src/sim/vegetacao.ts) `mascaraGrama` |
| criatura "pula" de altura | `y` do lobo e do chão sob o dedo = nível da célula inteira | [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts) `setWolfAt`, [`main.ts`](../../web/src/main.ts) `alturaChaoEm` |

**Números do campo atual** (medição deste estudo, 589.824 células em 144
blocos de 64×64 espalhados pelo mundo, semente padrão):

- terra 58,9%; altura de y: **30,0%** entre 0–1 u, **54,5%** entre 1–2 u,
  **15,5%** entre 2–3 u; **máximo 3,0 u**. O mundo é quase plano.
- inclinação do campo contínuo: **95,1% da terra abaixo de 5°**. Hoje não há
  morro; há terraço de 0,1 u.
- **1,1%** das células de terra têm vizinho a mais de 0,2 u (a "falésia" da
  regra) — praticamente só a costa (o muro de 0,4 u).
- custo: `elevacao` ≈ **2,5 µs/amostra** e `gerarChunk` ≈ **6,9 ms** neste
  proot (CPU do celular, Node; não é o navegador). Serve de régua relativa.

## 2. Objetivo e aceite

| # | requisito | como se mede |
|---|---|---|
| A1 | nenhuma fronteira de bioma, costa ou grama alinhada à grade | no aparelho, girar a câmera numa costa e numa borda de mata: nenhum segmento reto ≥ 2 células; teste lógico: os pesos por vértice variam dentro da célula |
| A2 | terreno sem degrau | malha sem parede vertical; teste: nenhum triângulo com normal.y < limiar fora de falésia de projeto |
| A3 | morros de verdade | calibração por amostra: altura e inclinação por faixa (números da decisão D1) |
| A4 | criatura no chão | `y` do lobo = altura da malha sob ele (mesma função), diferença < 1 cm |
| A5 | emenda | vértices da borda idênticos entre chunks vizinhos (10 mil pares, como o teste atual) |
| A6 | níveis reaproveitáveis | água, grama, flora, POI, trilha e câmera leem a MESMA API de altura; nenhuma `nivel * 0.4` solta no código |
| A7 | desempenho | geração no Worker; troca de janela continua sem quadro > 50 ms no relatório de teste; triângulos medidos no `?debug=1` |

Não-objetivos aqui: rios e lagos procedurais (só a base para eles, T5), erosão
física, LOD de terreno, subsolo novo (escavar continua por célula).

## 3. Modelo proposto

### 3.1 Campo de relevo contínuo (sim pura)

- `alturaEm(x, z, semente)` em **unidades de mundo**, para `x, z` reais (não
  só centros de célula). O ruído de valor com interpolação quíntica já é
  contínuo; falta trocar a quantização por uma **curva de perfil**.
- **Perfil** em dados (`dados/relevo.json`, cópia em `web/src/data/`):
  elevação 0..1 → altura em u por uma curva por pontos. É o que dá planície
  larga e quase plana, colina arredondada e serra íngreme sem mexer no ruído.
- **Mais forma, mesmo custo de ordem:** *domain warp* leve (deslocar a
  coordenada por um fBm de ~150 células, ±20–40 células) para costas e
  fronteiras serpentearem; fBm com amortecimento pela derivada nas colinas
  (topos redondos, vales marcados) e o `ridged` atual nas serras.
- **Fundo do mar contínuo:** abaixo de 0 a altura continua descendo (plataforma
  rasa de 2–4 células, depois fundo). A praia vira rampa que entra na água.
- **Selos/modificadores** (pós-ruído, ainda funções de `(x,z)`): achatar a
  clareira do início e dos POIs; depois (T5) escavar leito de rio e bacia de
  lago. Mantém o chunk puro e a emenda por construção.

### 3.2 Sistema de níveis (a peça reaproveitável)

Um módulo puro, `sim/niveis.ts`, que todo mundo consulta:

```text
CampoNiveis
  resolucao      vértices por célula (2 → 0,5 u)
  origem, largura, altura
  base   Float32  altura procedural nos vértices (do chunk, pura)
  delta  esparso  edições (terra, cratera, aterro); vai para o save
  chao = base + delta

  alturaEm(x,z)        triângulos NW–SE da grade (os MESMOS da malha; não bilinear)
  normalEm / inclinacaoEm
  chaoDaCelula(c, 'min'|'media'|'max')   o que a água e a regra de célula usam
  amostrarSegmento(a,b)                  perfil para andar/pular
  editar(selo) → versão++, chunks sujos  só o chunk tocado refaz a malha
```

- **"Nível" deixa de ser inteiro.** Continua existindo como unidade de
  desenho (`ALTURA_NIVEL` = 0,4 u) e como float derivado (`y / 0,4`) para os
  JSONs e testes antigos; o dado de verdade é a altura em unidades.
- **Camadas sobre o chão, mesmo datum:** mar = nível constante (`Y_MAR`);
  água de grade (`sim/agua.ts`) = profundidade por célula sobre
  `chaoDaCelula`; neve/lama do relevo seguem por cima. Superfície da água em
  qualquer ponto = `max(chão + água, nível do corpo d'água)`.
- **Compatibilidade:** mapas antigos (preset NATUREZA, `q`, `^`, `/` dos
  testes) viram um `CampoNiveis` em degraus a partir do símbolo — a suíte que
  conhece degrau continua passando.

### 3.3 Fronteiras orgânicas

1. **Pesos por vértice.** O chunk passa a entregar os 4 pesos (areia, grama de
   planície, chão de mata, rocha) na resolução da malha, como atributo do
   vértice (RGBA8). A borda deles ganha o mesmo *warp* do relevo — a
   perturbação atual (`ruidoBordaH`, amplitude 0,0105) é pequena demais.
2. **Mistura com ruído no fragmento** (técnica de *height blend*): cada
   material tem um "relevo" tirado da textura de detalhe que já existe; o peso
   final é o peso interpolado empurrado por esse grão e afiado. A borda fica
   recortada e irregular (areia entrando na grama em dedos), não um degradê
   borrado. As camadas atuais (umidade, serapilheira, neve, pegada, tinta)
   continuam por cima, na mesma ordem do [`chao_view`](../../web/src/chao_view.ts).
3. **Rocha por inclinação e altitude**, no shader pela normal: encosta íngreme
   mostra pedra em qualquer bioma; é o que faz serra parecer serra.
4. **Costa pela interseção:** o plano do mar fica em `Y_MAR` e o terreno desce
   por baixo dele, então a linha d'água é a curva de nível 0 — orgânica por
   construção. Espuma, água rasa e areia molhada saem da **profundidade**
   (`Y_MAR − alturaEm`), por vértice da malha do mar e por altura no chão; sai
   a BFS de 1 texel por célula.
5. **Grama e flora pelos pesos.** A máscara da grama (e o `tMascaraGrama` do
   chão) passam a vir do peso contínuo × fator de inclinação, nas 8 amostras
   por célula que o campo da grama já usa; a altura do plantio sai de
   `alturaEm` (não mais de `campoAltura` por nível). Árvore não nasce em
   encosta acima de um limite.
6. Os **símbolos de célula ficam só para regra** (andável, escavável, água).
   Nenhum desenho lê cor de símbolo.

### 3.4 Malha

- **Heightfield por chunk:** grade (16·2+1)² = 33×33 vértices, **2.048
  triângulos por chunk, ~51 mil na janela** (25 chunks), uma malha fundida
  como hoje. Normais pela diferença central do campo, com a borda vinda do
  halo: chunks vizinhos dão os mesmos vértices e as mesmas normais — sem
  rachadura e sem costura de luz.
- A casca de relevo ([`relevo_view`](../../web/src/relevo_view.ts)) duplica a
  geometria, então acompanha sem mudança; o descarte por `normalY` já trata
  encosta.
- Some a parede, a saia e o chão de fundo do modo em blocos (ficam só para o
  mapa antigo de teste, se ainda usado).

### 3.5 Regra de movimento por inclinação

- `podeAndar` amostra o perfil do passo (o `limitarSegmento` já anda de 4 em
  4 px): passa se a **inclinação ≤ `inclinacao_andar`** ou se o **ressalto ≤
  `degrau_max`** (0,2 u, a tolerância de 0,5 nível de hoje — por isso o mapa
  antigo se comporta igual). Acima do limite é falésia: ela aparece onde o
  relevo é íngreme, com forma natural, não por aresta de célula.
- **Pulo:** pousa se a subida for ≤ `pulo_sobe` (hoje 1 nível = 0,4 u). O pulo
  automático deixa de procurar "exatamente um nível acima"
  (`_umNivelAcima` em [`corpo.ts`](../../web/src/sim/corpo.ts)) e procura um
  ressalto não andável cujo topo esteja ao alcance.
- **Altura da criatura** = `alturaEm` sob ela, suavizada; opcionalmente o
  corpo inclina com a normal (só visual).
- Água (`~`) continua bloqueando; troncos também. Escavar segue por célula.
- Números em dados (`dados/acoes.json` ou `relevo.json`), com reserva no código
  como os outros módulos.

### 3.6 Água e fluidos (preparo)

- `Agua.definirChao` passa a ler `chaoDaCelula` do campo. Os canos virtuais
  já escoam pela diferença de superfície: com relevo de verdade, chuva e bola
  de água descem a encosta e **param nos vales** — poça e lagoa aparecem onde o
  terreno pede, sem regra extra.
- **Corpos d'água fixos** (o `rio(c, prof, dir, vel)` de hoje generalizado):
  lago = selo de bacia + nível fixo; rio = curva de mundo que escava o leito e
  fixa o nível ao longo dela. Os dois são funções de `(x,z)`, logo cabem no
  chunk puro. Lago por "preencher até transbordar" não é local e fica fora.
- Terra/ataque que abre cratera ou levanta barreira escreve no `delta` do
  campo; a água vê a mudança no próximo passo (é o "terra represa água" do
  P27 na [fila](../PEDIDOS-EM-ESPERA.md)).

### 3.7 Câmera e oclusão

A câmera é ortográfica orbital, de 25 u (pitch −60°) a 8 u (−35°)
([`camera3d.json`](../../web/src/data/camera3d.json)). Com morros de 5–10 u, a
encosta pode ficar entre a câmera e a criatura, e a oclusão atual só abre copa
e casca. Opções: (a) a câmera sobe o pitch/aproxima quando o raio até a
criatura corta o terreno (conta pura no `camera3d`, contra o campo); (b)
silhueta da criatura através do terreno; (c) dither do chão no cone (abre
"buraco" no chão — pior leitura). Recomendação: (a), com (b) se ainda faltar.
Hoje o terreno **não projeta sombra** (`castShadow = false`); morro sem sombra
lê achatado — ligar tem custo de passe de sombra (decisão D5).

## 4. Impacto no código

| área | arquivos | mudança | risco |
|---|---|---|---|
| campo | `sim/mapa/campo.ts`, novo `sim/mapa/relevo.ts` | perfil por curva, warp, fundo do mar, selos | médio (recalibrar cotas de bioma e início) |
| níveis | novo `sim/niveis.ts`, `sim/mundo.ts` | `CampoNiveis`; `Mundo` ganha o campo; `validar` deixa a faixa 0..8 | **alto** (regra) |
| chunk/janela | `chunk.ts`, `janela.ts`, `regiao.ts`, `preparo.ts` | grade de vértices + pesos por vértice no Worker | médio (tamanho transferido) |
| malha | `world_gen.ts`, `mundo_chunks.ts` | heightfield no lugar de blocos | médio |
| material | `chao_view.ts`, novo `dados/biomas.json` | pesos por vértice, *height blend*, rocha por inclinação, areia molhada | médio (shader mobile) |
| mar | `mapa_view.ts`, `mundo_chunks.ts` | malha/atributo de profundidade, sem BFS por célula | baixo |
| grama/flora/POI | `vegetacao.ts`, `grama_lote.ts`, `grama_chunk.ts`, `flora_detalhada.ts`, `mundo_chunks.ts` | máscara por peso, `y` por `alturaEm`, limite de encosta | médio |
| criatura | `corpo.ts`, `adversario.ts`, `main.ts` | regra por inclinação, pulo automático, `y` contínuo | **alto** |
| câmera | `sim/camera3d.ts` | anti-oclusão pelo terreno | médio |
| água | `sim/agua.ts`, `mundo_chunks.ts` | chão do campo; corpos d'água fixos | baixo/médio |
| testes | `mapa`, `mundo`, `mundo_chunks`, `world_gen`, `prefetch_janela`, `vegetacao_mapa`, `corpo` | calibração e regra reescritas; presets antigos continuam | médio |

## 5. Fatias

| fatia | entrega | pronto quando |
|---|---|---|
| **T1 — campo e níveis** | `relevo.ts` + `niveis.ts` puros, chunk com grade de vértices e pesos por vértice; prévia em `relevo.html`; **jogo inalterado** (✔ 2026-12-03, §10) | emenda de vértices (10 mil pares), determinismo, histogramas de altura/inclinação, custo por chunk medido |
| **T2 — visual orgânico** (✔ 2026-12-03, §11) | malha heightfield, material por pesos, costa por interseção, grama/flora/POI/trilha/lobo/câmera em `alturaEm`; **amplitude de hoje** e regra de hoje (níveis por célula, diferença visual ≤ meio passo) | aceite no aparelho: sem degrau, sem fronteira reta (A1, A2, A4); FPS e triângulos no relatório |
| **T3 — regra por inclinação** (✔ 2026-12-03, §12) | `Mundo`/`corpo`/adversário no campo; pulo automático por ressalto | suíte antiga verde nos presets; testes novos de encosta, ressalto e pouso; jogo plano se comporta igual |
| **T4 — morros de verdade** (✔ 2026-12-03, §13) | perfil com a escala de D1; rocha por encosta; árvore fora de encosta íngreme; início e alcance (≥ 95% da terra da janela alcançável); câmera anti-oclusão; sombra conforme D5 | calibração A3 + aceite visual e de jogo no aparelho |
| **T5 — água no relevo** (código pronto; aceite visual pendente, §14) | `Agua` no campo; mar como nível; corpos d'água fixos (lago/rio) como selos procedurais | chuva/bola escorrem e param no vale (teste de conservação + caso de encosta) |
| **T6 — edição do relevo** (código pronto; aceite no aparelho pendente, §15) | `delta` no campo, refazer só o chunk sujo, edições no save | cratera/aterro persistem na troca de janela e no save |

T1+T2 resolvem o ponto 1; T3+T4 o ponto 2; T5 é a ponte para rios, lagos e
água de ataque/chuva. Cada fatia é autorização própria.

## 6. Custos (estimativas a medir)

- **Geração:** a grade 35×35 por chunk (33×33 + halo) custa ~3,1 ms a mais
  por chunk neste proot (2,5 µs × 1.225 amostras); o *warp* soma ~30–50% ao
  custo por amostra. Tudo no Worker, fora do quadro. Janela inicial: +75 a
  120 ms de Worker (estimativa).
- **GPU:** ~51 mil triângulos de chão por janela, mais a casca de relevo que
  reusa a geometria (~102 mil desenhados). A cena medida hoje tem ~1,2 M, então
  é algo como +8% — precisa do `?debug=1` no aparelho para confirmar.
- **Memória/transferência:** por chunk, 1.089 alturas (4 KB) + 1.089 pesos
  RGBA8 (4 KB); ~200 KB por janela. A T1 guardou também as normais suaves
  (13 KB/chunk): ~545 KiB por janela (§10).
- **Shader:** o *height blend* com 4 materiais é 4 leituras de cor + aritmética;
  a textura de detalhe já é amostrada. Medir FPS antes/depois na mesma rota.

## 7. Riscos

| risco | mitigação |
|---|---|
| a regra de andar mudar o jogo em área plana | T2 antes de T3; `degrau_max` = tolerância de hoje; presets antigos na suíte |
| pulo automático do `corpo` (lógica longa, testada por degrau exato) | reescrever só a detecção de ressalto, com os casos atuais como teste de regressão |
| encosta tapar a criatura | anti-oclusão da câmera (3.7) antes de subir a amplitude (T4) |
| recalibração dos biomas e do início | cotas globais e início já têm teste; refazer os números com o perfil novo |
| água descer rápido demais em encosta íngreme | os canos virtuais já foram escolhidos por isso; caso de teste em encosta na T5 |
| shader pesado no celular | medir na T2; reserva: 3 materiais + rocha só pela normal |
| árvore/POI "flutuando" em encosta | base pelo mínimo de `alturaEm` na pegada; limite de encosta no plantio |

## 8. Decisões do operador

> **Decididas em 2026-12-03:** o operador mandou seguir as recomendações. D3
> não tinha recomendação de aumento e fica no que existe (0,4 u); D5 não tinha
> recomendação e fica **pendente**, para medir na T4.

1. **D1 — escala vertical.** ✔ Recomendação aceita: planície ondulada até ~1 u,
   colinas 2–5 u, serras 6–10 u, teto ~12 u (a vista de longe mostra 25 u de
   altura de mundo; o lobo tem ~1,4 u de comprimento).
2. **D2 — encosta.** ✔ Recomendação aceita: anda até 35°; 35–45° anda mais devagar;
   acima de 45° é falésia (bloqueia).
3. **D3 — pulo.** ✔ Primeiro mantida em 0,4 u; **aumentada para 0,8 u** pelo
   operador na T4 (com 0,4 nenhuma falésia da malha era escalável).
4. **D4 — morro na frente da câmera.** ✔ Recomendação aceita: a câmera sobe/aproxima
   (3.7 a); silhueta só se faltar.
5. **D5 — sombra do terreno.** ✔ **Ligada** (operador, 2026-12-03, junto com a
   T3): o terreno projeta sombra; custo a medir no aparelho.
6. **D6 — resolução da malha.** ✔ Recomendação aceita: 2 vértices por célula (0,5 u).
   1 é mais barato e menos orgânico; 4 quadruplica o chão.
7. **D7 — ordem.** ✔ Recomendação aceita: T1 → T2 primeiro (resolve o quadrado sem mexer
   na regra), depois T3 → T4.

## 9. Relações

- [`mapa-procedural.md`](mapa-procedural.md) — o kernel de chunks, a janela e
  as transições que este estudo completa.
- [`agua.md`](agua.md) e o P27 da [fila](../PEDIDOS-EM-ESPERA.md) — a água de
  grade que a T5 apoia no relevo.
- [`mapa.md`](mapa.md) — a regra de andar/pular por nível que a T3 mudaria
  (contrato: muda só com decisão do operador).
- [`../ARQUITETURA.md`](../ARQUITETURA.md) — as duas camadas: campo e regra na
  `sim/`, malha e shader fora.

## 10. Estado da T1 — 2026-12-03

Base `f8504a1`, não commitado. **Nada do jogo lê estes módulos**: `ChunkMapa`,
janela, Worker, `Mundo`, malha e regra são os de antes; o hash do chunk legado
é conferido em teste.

| peça | arquivo | o que faz |
|---|---|---|
| campo de níveis | [`niveis.ts`](../../web/src/sim/niveis.ts) | `CampoNiveis` em unidades, halo de 1 amostra, `alturaEm` pelos triângulos NW–SE (o mesmo corte da malha), normal geométrica e normal suave de vértice, `inclinacaoEm`, `chaoDaCelula` (min/média integral/máx), `amostrarSegmento` (perfil de diagnóstico, não colisão) |
| perfil e campo | [`relevo.ts`](../../web/src/sim/mapa/relevo.ts) | *warp* de domínio (±24 células, onda de 150) sobre `elevacao`, faixa de 32 células que leva a borda do mundo ao fundo do mar sem parede, perfil Hermite monótono por pontos, pesos de material por vértice em RGBA8 de soma 255 |
| dados por chunk | [`relevo_chunk.ts`](../../web/src/sim/mapa/relevo_chunk.ts) | 35×35 alturas (halo), 33×33 pesos e normais; transferível a Worker; `medirRelevo` (histogramas por área de triângulo) |
| números | [`dados/relevo.json`](../../dados/relevo.json) (cópia em `web/src/data/`) | resolução 2, mar 0,28, perfis `referencia` (amplitude de hoje, sem degrau) e `morros` (D1) |
| prévia | [`relevo.html`](../../web/relevo.html), [`relevo_debug.ts`](../../web/src/relevo_debug.ts), [`relevo_diagnostico_view.ts`](../../web/src/relevo_diagnostico_view.ts) | janela 5×5, setas/WASD, botões **perfil** e **cor** (biomas/altura/inclinação), plano do mar, HUD com histogramas; só no `pnpm dev` |
| testes | [`niveis.test`](../../web/tests/niveis.test.ts), [`relevo_campo.test`](../../web/tests/relevo_campo.test.ts), [`relevo_view.test`](../../web/tests/relevo_view.test.ts) | plano analítico, sela (triângulo ≠ bilinear), média integral, perfil do segmento, recusas; cópia dos dados, perfis monótonos, borda do mundo contínua, **10 mil pares de borda** (alturas, pesos e normais idênticos, duas sementes, chunks negativos), isolado = recorte, transferência, legado intacto, histogramas; malha com 2.048 triângulos virados para cima e igual à consulta da sim |

**Medição** (169 chunks em grade espaçada de −56 a +56, semente padrão, Node
no proot; régua relativa, não o navegador):

| perfil | ms/chunk | y mín..máx | mar | <1 u | 1–2 | 2–5 | 5–8 | 8–12 | encosta <5° | 5–15° | 15–35° | 35–45° |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| referência | 9,2 | −3,5..2,7 | 41% | 22% | 25% | 13% | 0 | 0 | 93% | 7% | 0 | 0 |
| morros | 7,2 | −6,9..9,6 | 41% | 14% | 12% | 17% | 15% | 2% | 48% | 42% | 10% | 0,1% |

- O chunk legado mediu 8,9 ms no mesmo processo: a T1 custa o mesmo que o
  gerador atual por chunk (o legado mediu 6,9 e 8,9 ms em execuções
  diferentes deste estudo: a régua oscila ~2 ms aqui).
- `morros` cumpre D1 (colinas 2–5, serras até ~10, nenhuma amostra ≥ 12) e
  D2 (só 0,1% da terra entre 35° e 45°, nada acima).
- Dados por chunk: 22.324 B (alturas 4.900 + pesos 4.356 + normais 13.068);
  ~545 KiB por janela de 25 chunks.

**Limites:** sem aceite visual (o WebGL deste ambiente não rasteriza; abrir
`/relevo.html` no aparelho com `pnpm dev`). Os pesos de material da prévia são
provisórios (sem drenagem nem rocha por declive): o material de verdade é da
T2. O campo ainda não tem `delta` (T6), regra de movimento (T3) nem água (T5).

## 11. Estado da T2 — 2026-12-03

Base `aabdab2`. O jogo passa a desenhar o relevo contínuo; a **regra não
mudou** (andar/pular por nível de célula, T3 não autorizada).

**Como o desenho e a regra concordam.** Novo perfil `jogo` em
[`relevo.json`](../../dados/relevo.json): sem *warp*, sem faixa de borda e
deslocado −0,5 — o CENTRO da célula `(x+0,5, z+0,5)` vale exatamente
`elevacao(x, z)`, o ponto que a regra quantiza. Curva `0,4 + 2,8·h` (a de
`nivelDeJogo`, sem arredondar), costa em `h = 0 → 0,28` (o mar). Teste: em toda
a janela de costa, centro de célula de terra acima do mar e a menos de 0,15 do
nível × 0,4; centro de mar abaixo. O *warp* da T1 fica para quando o gerador for
recalibrado (T4), senão a costa desenhada sairia do lugar da costa da regra.

| peça | onde | o que mudou |
|---|---|---|
| campo da janela | [`janela.ts`](../../web/src/sim/mapa/janela.ts), [`altura_jogo.ts`](../../web/src/sim/mapa/altura_jogo.ts) | `MapaGerado.relevo`: campo de níveis 80×80 (2 por célula, halo) feito no Worker e transferido; `alturaChao`/`alturaJogoEm` (mesmo valor dentro e fora do campo), `chaoMedioDaCelula`, `baseNaPegada` |
| malha | [`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts), [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts) | por chunk: 33×33 vértices, 2.048 triângulos NW–SE, alturas copiadas do campo da janela (divisa idêntica), normais suaves do halo, sem parede/saia; a casca de relevo (neve/lama) reusa a geometria |
| material | `comBiomasRelevo` | patch depois do `chao_view`: 4 pesos por vértice (areia, rocha, mata, campo) das CÉLULAS da regra, interpolados na treliça de 0,5 (mar = areia); no fragmento o peso ganha ruído da textura de detalhe e é afiado — borda em dedos, nem reta nem borrada; tom e luz variam pelo mesmo ruído; fundo submerso escurece com a profundidade. Detalhe, umidade, folhas, neve, pegada e tinta seguem por cima, na ordem de antes |
| mar | `texturaMarChunk`, `geometriaMarChunk` | por chunk e só onde há chão abaixo de 0,28: textura de 1 texel por vértice (33×33, divisa sem costura), cor e alfa pela profundidade, espuma na linha d'água; a costa é a interseção do terreno com o plano. Sai a textura de janela com distância BFS por célula (`construirTexturaMar` fica só no `terreno.html`) |
| grama | [`grama_lote.ts`](../../web/src/sim/grama_lote.ts), [`grama_chunk.ts`](../../web/src/sim/mapa/grama_chunk.ts), [`grama_view.ts`](../../web/src/grama_view.ts), [`chao_view.ts`](../../web/src/chao_view.ts) | planta em `alturaChao − 2 cm` (a do campo da janela; a margem descartada é grampeada); máscara da grama no chão com filtro linear + limiar com ruído (antes `Nearest`: o quadrado da célula na sombra de contato) |
| flora, mata simples, POIs, partículas | [`flora_detalhada.ts`](../../web/src/flora_detalhada.ts), [`world_gen.ts`](../../web/src/world_gen.ts), `mundo_chunks.ts` | tronco na base da pegada (menor chão num raio de 0,25: não flutua na encosta), sub-bosque e POI no chão do ponto, topo das copas das partículas sobre o chão |
| lobo, câmera, caminho, adversário | [`main.ts`](../../web/src/main.ts) `alturaChaoEm`, `CenaJanela.alturaChao` | altura visível = `max(chão, mar)` pela mesma malha; antes, o nível da célula inteira (degrau sob os pés) |
| água de grade | `campoAguaDaJanela` | chão da célula = chão MÉDIO do relevo (integral dos triângulos); mar continua 0 e fixo |

**Verificação.** Suíte inteira verde (50 arquivos); teste novo
[`terreno_relevo.test`](../../web/tests/terreno_relevo.test.ts) (alinhamento à
regra, campo da janela = consulta direta, chunk copiado = chunk sozinho, divisas
de alturas/pesos/normais, pesos do centro = peso da célula, água, malha sem
parede e igual à consulta, ordem do patch no shader, mar texel a texel e UV).
Testes ajustados ao contrato novo: grama do chunk = grama da janela com a altura
contínua (diferença < 1e-6), base do tronco da mata simples, um buffer a mais no
Worker, máscara da grama linear. Os shaders do chão (antes e depois do patch)
foram montados com os chunks do three 0.187 e **validados com
`glslangValidator` como GLSL ES 3.00** (controle negativo: um identificador
errado é rejeitado); isso prova sintaxe e tipos, não a imagem. O smoke
Playwright local não serve de prova aqui: rodado contra o build ANTERIOR à T2
ele já termina com 0 draw calls neste proot (o Chromium dele não rasteriza),
então só o smoke do CI e o aparelho dizem algo sobre a imagem.

**Custo medido** (Node no proot; régua relativa, ruidosa neste aparelho): campo
da janela ~14 ms no Worker; por chunk novo, pesos + alturas ~1,5 ms e
geometria ~1,9 ms na thread principal (os 5 de uma troca, ~17 ms, fatiados
pelos jobs); terreno de **2.048 triângulos por chunk (~51 mil na janela)**, mais
a casca que reusa a geometria; mar = 1 draw call por chunk com água (antes 1 por
janela). FPS e triângulos reais: `?debug=1` no aparelho.

**Limites e próximo passo.** Sem aceite visual: abrir o jogo no aparelho e
conferir costa, borda areia/campo/rocha, encosta sob o lobo, grama e árvores no
chão. Ajustes de desenho prováveis: `BORDA_PADRAO` (ruído/faixa da borda) e as
cores do mar em `terreno_relevo_view`. As páginas de debug antigas
(`terreno.html`, `jogo-chunks.html`) continuam no modelo por nível. T3 (regra
por inclinação) e T4 (morros) seguem sem autorização.

## 12. Estado da T3 e da sombra — 2026-12-03

Base `37e1a4e` (T2 publicada: CI #82 verde, Pages servindo o SHA).

**Regra** ([`mundo.ts`](../../web/src/sim/mundo.ts), números em
[`relevo.json`](../../dados/relevo.json) → `regra`). Vale quando o mapa traz
`relevo` (a janela procedural); sem ele, a regra por nível de sempre:

- `alturaEm`/`nivelEm`: o chão do ponto (a mesma superfície desenhada).
- `falesiaEm`: chão mais íngreme que 45°. A regra é da **superfície**, não da
  direção do passo — a primeira versão, por inclinação do passo, deixava a
  criatura descer um paredão de 67° em zigue-zague pela curva de nível (visto no
  teste do pulo automático). Quem já está na falésia sai descendo ou pela curva
  de nível, nunca subindo (não prende ninguém que caiu nela).
- `limitarSegmento` (corpo e adversário) e `_primeiroBloqueio` param antes da
  falésia; `podeAndar` passa a olhar só "andável" — o degrau entre células não
  conta mais. Água, rocha e tronco continuam por célula.
- `fatorInclinacao`: 1 até 35°, linear até 0,5 em 45° (D2), multiplicado no
  fator de terreno da marcha da rota.
- `pousoValido`: até 0,4 u acima (D3), descer qualquer altura, nunca na falésia.
- Pulo automático ([`corpo.ts`](../../web/src/sim/corpo.ts)): com relevo, o
  "degrau" é a falésia; pula se adiante houver pouso válido que NÃO se alcança
  andando, dentro do alcance e com continuação. Decolagem pela altura do ponto.
- O contorno da rota (`_alvoVisivel`) deixa a altura de lado com relevo: o
  `caminhoLivre` até a continuação é que decide.

**Consequência de D3 a decidir.** Com a malha de 0,5 u, um trecho só é falésia
se subir mais de 0,5 u em meio passo; o pulo sobe 0,4 u. Logo **nenhuma falésia
é escalável por pulo**: o pulo automático só desce paredões e cruza água. Na
amplitude de hoje isso quase não aparece (teste: < 1% dos passos de terra de
uma janela são falésia); com os morros da T4 vira paredão de verdade. Se a
intenção for escalar ressaltos, o pulo precisa subir mais (ex.: 0,8 u).

**Sombra (D5).** A malha do terreno passa a projetar sombra
(`castShadow`); o lado do morro oposto ao sol escurece. Custo: o chão entra no
passe de sombra do sol (~51 mil triângulos na janela). Sem medição de GPU aqui.

**Verificação.** [`relevo_regra.test`](../../web/tests/relevo_regra.test.ts):
números do JSON; encostas de 10–44° andáveis nos dois sentidos; acima de 45°
não sobe e só escapa descendo; falésia não se cruza em diagonal nem
zigue-zague; o antigo degrau de 0,3 u entre células vira encosta andável; água
continua barrando; subsolo ignora a encosta; marcha mais lenta a 42°; pouso do
pulo; pulo automático desce o paredão e segue, e não sobe o que passa de 0,4 u;
mapa sem relevo na regra antiga; na janela do jogo a regra lê o mesmo relevo do
desenho. A suíte antiga inteira continua verde (presets por nível). A
inclinação passou a ser calculada sem alocação (a regra consulta a cada 4 px).

## 13. Estado da T4 — 2026-12-03

Base `028ce87` (T3 publicada). O jogo passa a ter os morros da D1.

| peça | onde | o que mudou |
|---|---|---|
| perfil | [`relevo.json`](../../dados/relevo.json) `perfis.jogo` | a curva de `morros` (planície até ~1 u, colinas 2–5, serras 6–10, teto 12), **sem warp** e com o mesmo deslocamento −0,5: a costa e o centro de cada célula continuam na elevação da regra (o nível por célula fica como rótulo de regra; a altura em unidades é a do relevo) |
| pulo | `regra.pulo_sobe` 0,8 | D3 aumentado: o pulo automático sobe ressalto de até 0,8 u; a continuação depois do pouso é medida em unidades (`corpo._tentarPuloAuto`) |
| rocha | [`terreno_relevo_view.ts`](../../web/src/terreno_relevo_view.ts) | a encosta põe rocha no fragmento: de 22° a 32° (normal suave do chão) a rocha cresce até dominar, em qualquer bioma; a serra (bioma montanha) já era rocha |
| árvores | [`vegetacao.ts`](../../web/src/sim/mapa/vegetacao.ts) | nenhuma árvore em encosta acima de 30° no ponto do tronco (`inclinacaoJogoEm`, cálculo direto: a mesma árvore em qualquer janela) |
| câmera | [`camera3d.ts`](../../web/src/sim/camera3d.ts) `pitchSemOclusao`, [`controls.ts`](../../web/src/controls.ts), [`main.ts`](../../web/src/main.ts) | D4: o chão ao longo do eixo de visão (até 24 u para trás do animal, passo 0,5) acima do raio deixa a câmera mais íngreme só o necessário (margem 0,35, limite 82°); sobe depressa, volta devagar |
| sombra | (T3) | o relevo já projeta sombra |

**Medido** (amostra de 64 chunks espalhados, semente padrão; e três janelas):
terreno de −7 a 9,9 u; acima de 2 u em ~34% da área; encosta abaixo de 15° em
~90% da terra, 15–35° em ~9,5%, falésia (> 45°) praticamente nenhuma — morro
andável, não paredão. Início em terra andável e fora de falésia; da célula de
início se alcança andando ≥ 98,9% da terra da janela (100% em cinco de seis
janelas medidas; o que falta é separado por água).

**Verificação.** [`relevo_morros.test`](../../web/tests/relevo_morros.test.ts)
(escala e encosta, início e alcance ≥ 95% em três janelas, árvores ≤ 30°,
inclinação direta = do campo, rocha no patch antes da cor, câmera: plano não
mexe, morro atrás sobe e o raio passa, morro na frente não, paredão no limite);
[`relevo_regra.test`](../../web/tests/relevo_regra.test.ts) com o pulo de 0,8
(sobe 0,6, não sobe 1,2). Shader do chão revalidado com `glslangValidator`.

**Limites.** Sem aceite visual nem FPS no aparelho. POI (disco de clareira) em
encosta fica plano na altura do centro. As páginas de debug antigas seguem no
modelo por nível. T5 (água no relevo: chuva e bola escorrendo até o vale,
lagos e rios) foi autorizada em pedido posterior; T6 (edição do relevo)
continua sem autorização.

## 14. Estado parcial da T5 — 2026-12-03

O operador pediu continuar a T5 e esclareceu que **rios e lagos devem ser
procedurais ao longo do mundo, com um deles no início**. A implementação está
no código, mas o **aceite visual no aparelho e FPS ainda faltam**: não converter
o teste lógico em aceite visual. Selos locais não fazem enchimento global de
bacias nem garantem uma rede fluvial contínua até o mar (fora do escopo §3.6).

- [`campoAguaDaJanela`](../../web/src/mundo_chunks.ts) agora lê a média do
  relevo também sob o mar: as células costeiras têm profundidade
  `max(0, Y_MAR_JOGO − chão)`; lago e afluente têm nível fixo próprio e os
  afluentes carregam direção de escoamento. O mar por chunk não foi substituído.
- `agua_selo.ts` (código histórico substituído pela [hidrografia G1](../../web/src/sim/mapa/hidrografia.ts)) criava bacias de baixada
  e afluentes meandrados por região de mundo de 128 células e semente, cortando
  o leito no mesmo campo de altura usado pela malha. Um selo obrigatório fica
  próximo ao início. A janela, os halos do chunk, as margens da vegetação, a
  água e o desenho leem os mesmos selos; o mar mascara depressões interiores.
  O teste histórico `agua_selo.test.ts` foi substituído por [hidrografia.test.ts](../../web/tests/hidrografia.test.ts), que prova o ponto de
  partida, ocorrência regional, identidade de borda e leitura pela simulação.
- [`chuva_agua.ts`](../../web/src/sim/chuva_agua.ts) deposita chuva líquida na
  grade ao redor da criatura em nove amostragens intercaladas, sem sorteio;
  neve não deposita. A vazão inicial ajustável vem de [`agua.json`](../../dados/agua.json)
  (`campo.chuva_vazao`: 0,015 unidade/s sob chuva cheia), **número provisório**
  até medição/aceite no aparelho. A bola mantém o volume e raio existentes.
- [`agua_relevo_view.ts`](../../web/src/agua_relevo_view.ts) desenha as poças
  temporárias com a profundidade da simulação, sem redesenhar as células fixas;
  atualização limitada a 10 vezes/s enquanto a água muda, com descarte
  explícito da geometria anterior. **Correção visual (2026-12-03, pedido do
  operador com captura do aparelho):** a primeira versão fazia um quadrado
  horizontal por célula na altura média dela; em encosta isso virava lâminas
  quadradas em degrau, cortadas em linha reta pelo chão. Agora a lâmina é uma
  malha contínua na treliça do terreno (vértices compartilhados), com
  profundidade e nível interpolados entre os centros das células; a altura é
  `max(chão + película, min(nível, chão + profundidade))` (água parada plana,
  água que escorre colada à encosta) e a borda é recortada no fragmento pela
  cobertura com ruído de mundo (`materialAguaRasa`). A margem dos lagos e rios
  fixos usa o mesmo material; os vértices secos da beira herdam o nível em vez
  de mergulhar sob o chão. Conferido por render de software (vista de cima) e
  pelos testes de [`chuva_agua.test.ts`](../../web/tests/chuva_agua.test.ts);
  **falta o olho no aparelho**.
- [`chuva_agua.test.ts`](../../web/tests/chuva_agua.test.ts) prova cobertura da
  chuva, conservação sem evaporação, descida da encosta e geometria da poça.
  [`terreno_relevo.test.ts`](../../web/tests/terreno_relevo.test.ts) passou a
  exigir que o chão do mar seja o mesmo campo do desenho, com nível fixo.

## 15. Estado da T6 — 2026-12-03

O operador autorizou a T6 com publicação direta. O **aceite visual e o FPS no
aparelho continuam pendentes**; o teste lógico não os substitui.

- **Delta esparso por selos.** [`edicao_relevo.ts`](../../web/src/sim/mapa/edicao_relevo.ts)
  guarda a edição como uma lista ORDENADA de selos de mundo (centro, raio,
  altura; sino `(1 − r²/R²)²`). O chão de um vértice é a base procedural mais
  as contribuições somadas na ordem, com arredondamento Float32 a cada soma:
  campo da janela editado selo a selo e chunk gerado do zero dão os mesmos
  bytes, então emenda e normais continuam exatas. O campo conta os selos que já
  recebeu (`edicoes`): aplicar de novo só soma os que faltam.
- **Onde entra.** No boot, no preparo do Worker (antes da grama), no
  construtor da `Mundo` (pré-construção e caminho síncrono) e na troca de
  janela. A `Mundo` lê o mesmo campo, então andar, pulo, falésia e altura da
  criatura mudam na hora. O chunk montado fora do campo da janela soma os
  selos ao próprio campo ([`relevo_chunk.ts`](../../web/src/sim/mapa/relevo_chunk.ts)).
- **Só o chunk sujo é refeito.** [`mundo_chunks.ts`](../../web/src/mundo_chunks.ts)
  (`refazerChunks`) monta de novo, no mesmo quadro, os chunks guardados que o
  selo alcança (terreno, casca, mar, lago, flora, grama e POIs) e os troca no
  cache, na tela e nas janelas em preparo; os outros não são tocados. Grama
  semeada antes de um selo que alcança o chunk é refeita sobre o chão novo.
- **Água.** As células alcançadas recebem o novo chão médio na água de grade e
  voltam a escorrer (`Agua.alterarChao`): a cratera junta água, o aterro empurra
  para fora a que estava parada. Selo que alcance água fixa (`~`) é recusado.
- **Save.** [`save.ts`](../../web/src/sim/mapa/save.ts) passou ao formato 2 com
  `relevo` (lista de selos); o formato 1 continua válido. O jogo guarda o save
  no aparelho (`localStorage`, chave por semente) a cada edição e o carrega no
  boot. A posição do jogador vai no save, mas **não é restaurada** (fora do
  pedido).
- **Limites.** Até 256 selos; |delta| somado no centro de um selo novo até
  1,6 u. Selo de teste: raio 3, altura ±0,8 (encosta de ~22°, andável).
- **Gatilho de TESTE, não habilidade.** O painel de opções ganhou
  *RELEVO (TESTE T6)*: cratera ou aterro 3 células à frente da criatura e
  *apagar edições* (recarrega o jogo). Qual habilidade de jogo abre cratera ou
  levanta barreira é design do P27 e continua com o operador.
- **Provas.** [`edicao_relevo.test.ts`](../../web/tests/edicao_relevo.test.ts):
  incremental = de uma vez; janela, chunk avulso e chunk copiado iguais e
  emenda exata; `Mundo` lê a cratera; água entra na cratera e sai do aterro;
  janela seguinte do preparo traz a mesma cratera e a grama sobre ela; save
  devolve o mesmo chão; na cena só os chunks sujos viram objetos novos, a
  cratera sobrevive à troca de janela e um boot com o save dá a mesma malha.
  O smoke de navegador do CI clica o botão real e confere chão e save.
