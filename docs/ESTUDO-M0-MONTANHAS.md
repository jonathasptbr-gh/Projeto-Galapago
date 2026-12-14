# Estudo M0 — montanhas com forma

Pedido do operador (2026-12-14): "As montanhas e elevações estão
completamente vazias e sem forma. O terreno sobe gradualmente, mas não temos
penhascos, aclives, rochas, paredões, e nem mesmo uma altitude significativa
para dar a real percepção de montanha." Este é o estudo do item
[M0](ROADMAP.md); **nenhum código de jogo mudou**. O operador escolhe a
opção ([decisão](#o-que-o-operador-decide)).

Protótipo usado nas imagens (fora do repositório, numa cópia de trabalho da
sessão): o jogo real com uma chave de build (`VITE_M0`) que liga as opções —
A e B mexem na altura do chão (`baseJogo` em
[`relevo.ts`](../web/src/sim/mapa/relevo.ts), então desenho, regra de andar,
água e flora leem o mesmo chão), C e E acrescentam ~20 linhas ao shader do
chão ([`terreno_relevo_view.ts`](../web/src/terreno_relevo_view.ts)) e D põe
pedras instanciadas na janela. Captura por software (Chromium + SwiftShader,
390×844, verão às 11 h com o tempo forçado em ensolarado), o lobo levado ao
mesmo ponto da serra em cada versão; zoom do jogo (altura 18,75) e perto
(×0,45). **Mede imagem, não FPS do aparelho.** Os números vêm de um teste
temporário em Node sobre a altura do chão: 512 × 512 células em volta do
fundo da bacia da origem, passo de 1 u, sementes 20261130, 42, 7, 1234 e 99
(a 99 é a mais acidentada).

![Hoje, no zoom do jogo e de perto: três pontos de serra (sementes 42 e 7)](estudos/m0/m0_hoje.jpg)

## Diagnóstico — por que a serra não lê como montanha

### 1. A serra é um planalto baixo e quase plano

| medida (5 sementes) | hoje |
|---|---|
| altura da serra (mediana · P90 · máximo) | 7,0–7,7 · 8,9–10,5 · 11,3–12,0 u |
| inclinação da serra (mediana · P90) | 5–12° · 11–24° |
| serra acima de 20° · 35° · 45° | 0,6–18,6% · 0–0,5% · **0%** |
| todo o chão acima de 20° · 35° · 45° | 0,3–6,4% · 0–0,13% · **0%** |
| desnível dentro de um quadro de 32 × 32 u na serra (mediana · P90) | 3,2–5,0 · 4,9–7,4 u |

"Serra" aqui é elevação acima de 0,56 (onde o bioma serra domina). O perfil
`jogo` de [`relevo.json`](../web/src/data/relevo.json) leva a elevação 0,5 a
5 u e o teto 1,0 a 12 u, mas quase nada passa de 0,75: o divisor de águas
das bacias de 256 células ([`bacia.ts`](../web/src/sim/mapa/bacia.ts)) é uma
faixa larga, o perfil da bacia é um `smoothstep` e o topo é saturado
(`saturar`). A serra do jogo é **um planalto a ~7 u, com lombadas de 1–3 u**
— ~12 lobos de altura (o lobo tem ~1,2 u de comprimento e ~0,6 u de altura),
mas espalhados por 60–100 u de chão.

![Corte de 120 u em escala real: hoje (cinza) e as opções A, B e A+B](estudos/m0/m0_corte.png)

### 2. O gerador não cria penhasco

A regra da criatura ([`mundo.ts`](../web/src/sim/mundo.ts), `REGRA_RELEVO`
de `relevo.json`) já tem a falésia: acima de 45° não se entra, de 35° a 45°
a marcha cai até a metade, o pulo sobe até 0,8 u e desce qualquer altura.
Mas **0% do chão gerado passa de 45°** em todas as sementes medidas; o que
existe de parede vem só do degrau do leito do rio (hidrografia, laje R5) e
das crateras e aterros de [`edicao_relevo.ts`](../web/src/sim/mapa/edicao_relevo.ts).
A serra é um `ridged` suave (`campo.ts`, ×0,7 numa escala de 64 u) somado a
fBm: tudo é derivada contínua e pequena, não há degrau, estrato nem escarpa.

### 3. A crista em grade

O `ridged` e o fBm são **ruído de valor sem rotação**: as cristas e os
vales pequenos seguem os eixos x e z. Hoje isso é quase invisível porque é
baixo; **ampliar a altura amplia o defeito** — no mapa da opção A as
paredes saem em quadrados e anéis retos (veja a semente 99 abaixo). Por
isso toda opção que aumenta altura precisa girar o domínio do ruído (o
protótipo de B já faz: cada oitava num ângulo).

![Mapa de 512 × 512 u (sementes 42 e 99): relevo sombreado; bege > 20°, amarelo > 35°, vermelho > 45° (falésia), azul = chão andável isolado do centro por falésias](estudos/m0/m0_mapas.jpg)

### 4. A câmera de cima não lê altura pequena

A câmera é ortográfica ([`controls.ts`](../web/src/controls.ts)): mostra
8 u (perto) a 25 u (longe) na vertical da tela, com inclinação de −35° a
−60°; na partida (18,75 u, −51°) o retrato do celular vê **~8,7 u de
largura e ~24 u de chão em profundidade**. Sem perspectiva não há pista de
tamanho pela distância: a altura só aparece por **luz, sombra, oclusão e
silhueta**. Consequências medidas:

- Dentro de uma tela, a serra de hoje sobe 2–3 u em 24 u (~6°): é o mesmo
  que chão plano com a luz um pouco diferente.
- Uma parede **de costas** para a câmera some se for mais íngreme que
  90° − |inclinação da câmera|: **39°** na partida, 30° no zoom longe, 55°
  no perto. Penhasco de costas só se lê pela borda de cima — sem marca,
  ele é invisível.
- Uma parede **de frente** aparece esticada (altura × cos 51° = 0,63 da
  altura, mais o pé), então ela lê bem se tiver cor de rocha e sombra.

### 5. O que a serra tem hoje

- **Cor:** o bioma serra pinta o "planalto" cinza-azulado (`#9a9aa2`), mas a
  grama cobre o chão em todo lugar com menos de ~30°, e a rocha pela
  encosta (`rochaEncosta` 22–32°, T4) quase nunca aparece porque o chão
  quase nunca passa de 22°. Resultado: um plano bege-esverdeado.
- **Flora:** árvore com densidade 0,012 (a floresta tem 0,22) e nenhuma
  acima da linha de árvore (nível 5,5, ~7 u); mirtilo em tapete e
  framboesa baixa ([flora](guias/flora.md)). Não há neve.
- **Rocha:** só a rocha pequena do sub-bosque (1,5% das células, 0,2–0,7 u)
  e as pedras da margem viva. Nenhum bloco, matacão ou tálus.

## Opções

Cada opção foi prototipada na mesma serra (semente 42 em (325, 300) e
(151, 312); semente 7 em (286, −43)). Os números são das 5 sementes.

![Semente 42 em (325, 300), zoom do jogo: hoje, A, B, A+B; C, E e D sozinhos sobre o relevo de hoje; tudo junto](estudos/m0/m0_opcoes_p1_jogo.jpg)

![O mesmo ponto de perto (zoom ×0,45)](estudos/m0/m0_opcoes_p1_perto.jpg)

![Semente 42 em (151, 312), zoom do jogo — em A a parede sai em dente de serra, seguindo a grade do ruído](estudos/m0/m0_opcoes_p2_jogo.jpg)

![Semente 7 em (286, −43), zoom do jogo — topo de planalto: B só muda onde passa uma escarpa, e o lago do alto some com B (a hidrografia mudou)](estudos/m0/m0_opcoes_p3_jogo.jpg)

![Antes e depois no mesmo ponto: hoje → B → A+B → A+B+C+D+E](estudos/m0/m0_antes_depois.gif)

O que as imagens mostram:

- **C, D e E sobre o relevo de hoje quase não mudam nada** — não há
  encosta para pintar de rocha, pé de paredão para o tálus nem parede para
  escurecer. O problema é de forma, e a forma vem de A e B.
- **A** só aparece como sombreado mais forte e, onde a encosta passa de
  45°, como parede em dente de serra (a grade do ruído).
- **B** cria as linhas de paredão e os degraus, mas a parede sem C é da
  cor do campo e some de costas para a câmera.
- **A + B + C + D + E** é o primeiro que lê como serra na câmera do jogo:
  degraus de rocha com estratos, paredes escuras, topo mais claro.

| | hoje | A | B | A + B |
|---|---|---|---|---|
| altura máxima da serra | 11–12 u | 24–26 u | 15–18 u | 26–31 u |
| desnível num quadro de 32 u (mediana) | 3–5 u | 9–13 u | 5,5–8 u | 11–15,5 u |
| serra acima de 35° | ≤ 0,5% | 4–43% | 5–14% | 12–42% |
| serra acima de 45° (falésia) | 0% | 1–23% | 3–9% | 7–29% |
| chão andável isolado do centro | 0% | 0–0,5% | 0,01–0,23% | 0,1–1,8% |
| testes de mapa e hidrografia (77) | passam | 1 falha (forma da foz) | passam | passam |
| custo da altura por amostra (Node) | 1,3 µs | igual | +0,4–0,6 µs | +0,4–0,6 µs |

### A — mais amplitude (só o perfil)

O perfil `jogo` ganha nós acima de 0,5: 0,6 → 8,5 u, 0,7 → 13, 0,85 → 20,
1,0 → 26 (hoje 8 e 12). A **elevação não muda**, então biomas, nível de
regra, linha de árvore e flora continuam iguais; muda só a altura.

- **Faz:** a serra vira serra: topos de 20–26 u, encostas de 18° de mediana.
- **Não faz:** forma. A encosta fica íngreme por igual, sem degrau nem
  parede, e o penhasco que aparece segue a grade do ruído (quadrados na
  semente 99). Na semente 99, 23% da serra vira falésia — muito.
- **Criatura:** muita encosta entre 35° e 45° (metade da marcha) sem razão
  visível; pouco chão isolado.
- **Água:** um teste de forma da foz falha (a boca do rio muda com o vale
  mais fundo); "rio não sobe" passa.
- **Temperatura (GL1b):** nada muda — `deltaAltitude` lê a elevação pelo
  `nivelContinuo` (1–8), e A não mexe na elevação (ver
  [altitude e frio](#altitude-e-frio-gl1)).

### B — escarpas, paredões e terraços por regra

Três peças somadas na altura (unidades) só onde a elevação é de colina ou
serra (máscara de 0,42 a 0,6), todas funções puras de `(x, z, semente)`:

1. **Crista afiada:** `ridged` com o cubo da oitava e o domínio **girado**
   em cada oitava (some a grade), +até 3 u no alto da serra.
2. **Terraços:** em manchas de ~90 u, o chão vira escada de passo 1,8 u com
   a parede em 22% do passo — em encosta suave a parede é um barranco
   inclinado; em encosta forte ela passa de 45° e vira paredão. Um ruído de
   ~9 u abre **rampas** na parede (o anel nunca fecha o morro).
3. **Escarpas:** a curva de nível 0,5 de um ruído de ~48 u vira um degrau de
   até **3,5 u** (paredão de 60–80°, mais alto que o pulo de 0,8 u); um
   segundo ruído corta a linha em trechos — **a escarpa termina**, sempre há
   volta.

- **Limite do protótipo:** os terraços seguem as curvas de nível do chão
  de hoje, que têm a grade do ruído de valor (problema 3): saem retos e em
  esquadro em alguns trechos. A versão final gira também o ruído da serra
  em `campo.ts` (mexe na elevação → recalibrar os biomas) ou deforma o
  terraço com ruído girado. A sombra do paredão alto tem serrilhado em
  escada (resolução do mapa de sombra).
- **Faz:** a forma — linhas de paredão, platôs, degraus — com a altura de
  hoje (+3–6 u). É o que o olho lê como "montanha" nesta câmera.
- **Criatura:** paredões barram e o lobo para neles; a rota riscada não tem
  busca de caminho (o desvio de [`corpo.ts`](../web/src/sim/corpo.ts) é um
  leque curto), então numa escarpa de 30 u o jogador risca a volta. **Pular
  de cima** é livre (desce qualquer altura): se cair num poço cercado de
  paredões (0,01–0,23% do chão), **fica preso**. A versão final precisa de
  uma regra que proíba isso (ver plano).
- **Água:** a hidrografia escava sobre o chão novo, então **rios mudam
  de traçado** onde B mexe (na semente 42, em (325, 300), aparece um rio
  que hoje passa em outro lugar). Todos os 77 testes passam (mapa, biomas e hidrografia; inclui
  "o rio não sobe" em 10 sementes). Onde a escarpa corta um rio, o leito
  desce o degrau de uma vez — vira **corredeira ou cachoeira** sem desenho
  próprio (não verificado em imagem).

### C — material de rocha pela inclinação

No shader do chão: rocha nua pela **face do triângulo** (não pela normal
suavizada do vértice) de ~25° a 44°, com **estratos** — faixas horizontais
de ~1 u, claras e escuras, deformadas por ruído; entre 25° e 35° o verde
vira terra seca. A rocha pela encosta de hoje (22–32°) fica e ganha
estratos. **Neve no topo** depende do GL1/GL2 e não entra aqui.

- **Faz:** pinta o paredão e o barranco de rocha — sem ele, B é uma parede
  verde. Sozinho (relevo de hoje), quase não muda nada: não há encosta.
- **Limite do protótipo:** a rocha pela face do triângulo (0,5 u) deixa
  **facetas em bloco** claras e escuras nas imagens de perto; a versão
  final mistura a normal suavizada do vértice com a da face e afina a
  faixa, sem degrau por triângulo.
- **Falta:** a grama (tufos de [`grama_chunk.ts`](../web/src/sim/mapa/grama_chunk.ts))
  não olha a inclinação e continua nascendo na parede; a versão final
  corta a grama acima de ~35°. A textura estica na parede alta (a malha é
  um plano de alturas); estratos por altura disfarçam bem, um triplanar
  completo custaria mais.

### D — blocos, matacões e tálus

Pedras instanciadas (icosaedro deformado, ~80 triângulos, três variantes):
**tálus** (0,15–0,5 u, muitas) no pé de chão íngreme e mais alto, e
**matacões** (0,8–1,8 u, raros) no alto da serra plana.

- **Faz:** dá escala e "assinatura" de serra; marca o pé do paredão.
- **Criatura:** no protótipo as pedras não bloqueiam. Na versão final o
  matacão grande vira obstáculo (célula bloqueada, como tronco), o tálus
  não; nenhum pode fechar uma rampa (sorteio fora das rampas).
- **Custo:** ver [custo](#custo-no-celular).

### E — leitura na câmera

No shader do chão: **tom frio e claro com a altitude** (névoa de altura
simples), **parede escura** (o chão acima de ~45° escurece até 55%: vira
um contorno de tinta) e **linha de contorno** fina a cada 2 u. A sombra
do relevo já existe (o chão projeta sombra desde a D5).

- **Faz:** resolve o problema 4 — a parede de costas para a câmera, que
  some, deixa a borda marcada; o planalto fica mais claro que o vale.
- **Risco:** a linha de contorno tem cara de mapa; o operador pode querer
  só a parede escura e o tom da altura.

### F — combinações

A **A + B + C + D + E** é a que lê como montanha nas imagens. A + B
sozinho já tem forma e altura, mas sem C a parede é verde e sem E a parede
de costas some.

## Altitude e frio (GL1)

O GL1b esfria pela **elevação**: `deltaAltitude` em
[`temperatura.ts`](../web/src/sim/mapa/temperatura.ts) usa
`nivelContinuo(h)` = 1 + 7·h, saturado em 8 (−1,5 °C por nível acima do 2
na faixa amena, até −3 °C na tundra). **Nenhuma opção deste estudo mexe na
elevação** — A muda só o perfil (elevação → altura em u) e B soma degraus
em u por cima —, então o nível continua 1–8 e a temperatura do topo é a
mesma de hoje. Não há topo acima do nível 8 nem frio além do que o GL1b já
calcula (−48 °C na calota é do GL1b, não do M0).

O custo é uma pequena incoerência: dois pontos com a mesma elevação podem
diferir até ~6 u (B) e o topo de 18 u (M3) tem o frio do nível 8, como o
de 12 u hoje. A proposta é **manter assim**: o frio continua previsível e
calibrado pela elevação, e o M0 não precisa limitar ΔT nem rever o fator.
Se o operador quiser que o paredão mais alto esfrie mais, o caminho
seguro é um termo pequeno pela altura extra em u, com teto (p.ex. −0,3 °C
por u, no máximo −2 °C), não estender o nível acima de 8.

## Custo no celular

- **Malha do chão:** igual. Continua 33 × 33 vértices por chunk (~2 mil
  triângulos; ~51 mil por janela, também no passe de sombra). A malha é um
  plano de alturas a cada 0,5 u: um paredão de 3,5 u ocupa 2–3
  triângulos (faceta visível de perto; não há negativo nem parede a 90°).
- **Geração (B):** +0,4–0,6 µs por amostra de altura (1,3 → 1,7–1,9 µs, em
  Node); a altura com a água custa 8–13 µs, então o preparo do chunk no
  Worker cresce ~5%. Puro em `(x, z, semente)`: emenda de chunk e
  determinismo como hoje (os testes de emenda e de sementes passam).
- **Shader (C + E):** ~20 linhas e uma leitura de textura a mais por
  fragmento do chão (as derivadas de tela já são usadas pela margem);
  programa do chão único, sem draw call nova.
- **Pedras (D):** na janela de 80 u, 108 pedras no relevo de hoje e 803
  com B (o tálus segue as paredes). Com o icosaedro de 80 triângulos, o
  quadro do protótipo passou de ~438 mil para ~569 mil triângulos
  (**+30%**, pedra e sombra dela); draw calls +3 (+3 na sombra), uma por
  variante. É caro demais assim: a versão final usa pedra de 12–20
  triângulos para o tálus (de cima ela é um borrão), a de 80 só no
  matacão, sombra só no matacão e um teto de pedras por chunk — a meta é
  ficar abaixo de +5% de triângulos.

## Recomendação

**B + C + E, com metade de A, depois D** — em etapas:

1. **M1 — forma (B) e girar o ruído.** `relevoB` puro em `sim/mapa/`
   (crista girada, terraços com rampa, escarpas em trechos), aplicado à
   altura do perfil `jogo`; elevação, biomas e nível de regra intactos.
   Junto, a **regra que impede ficar preso**: teste em várias sementes que
   inunda o chão andável (passos ≤ 45° e subidas de pulo ≤ 0,8 u) a partir
   do fundo de cada bacia e exige alcançar todo chão aonde se chega
   pulando de cima; onde falhar, o gerador abre rampa (o trecho da escarpa
   termina antes). Mais os testes de hoje (rio não sobe, emenda de chunk,
   mesma semente → mesmo mundo) e a escarpa suprimida a poucos u do eixo
   do rio até haver desenho de cachoeira. Efeito colateral aceito: o
   mundo de cada semente muda na serra (rios e lagos do alto podem mudar
   de lugar); as crateras salvas continuam valendo pela coordenada.
2. **M2 — rocha e leitura (C + E).** Rocha pela face do triângulo com
   estratos, terra seca de 25° a 35°, grama cortada acima de ~35°, parede
   escura e tom da altitude; a linha de contorno só se o operador quiser.
3. **M3 — altura (metade de A).** Perfil com teto ~18 u (0,7 → 10,5,
   1,0 → 18), já com o ruído girado; recalibrar a foz (o teste que falhou
   com A) e combinar com o GL1 que a temperatura lê a **elevação** (ou o
   nível), como o GL1b já faz — o M3 não muda o clima.
4. **M4 — pedras (D).** Tálus no pé dos paredões e matacões no alto, por
   chunk, puros e determinísticos (sorteio por hash da célula, como a
   flora), com a malha na oficina (estilo da rocha E4); matacão grande
   bloqueia, tálus não; nunca numa rampa.
5. **Depois (fora do M0):** cachoeira onde o rio desce a escarpa; neve no
   topo pelo GL2; queda alta machucando, quando o item 11 existir.

## O que o operador decide

1. **Opção:** B + C + E (+ metade de A, depois D) — recomendada —; só
   C + E (cor e leitura no relevo de hoje: muda pouco, não há encosta); só A
   (mais alto, sem forma); ou A + B inteiros (o mais dramático; 7–29% da
   serra vira falésia).
2. **Quão alta:** teto da serra 12 u (hoje), **~18 u (proposta)** ou 26 u
   (A inteiro). Mais alto = mais escalada lenta; o frio do topo não muda
   (vem da elevação, [GL1](#altitude-e-frio-gl1)).
3. **Quão frequente o penhasco:** proposta ~3–9% da serra acima de 45°
   (B do protótipo), paredão de até 3,5 u, rampa a cada ~10 u nos terraços;
   pode ser mais raro (só escarpas, sem terraços) ou mais alto (5–6 u).
4. **Onde:** só na serra (proposta) ou também nas colinas (elevação
   0,3–0,5) com degraus menores.
5. **Leitura:** parede escura e tom da altitude (proposta); **linha de
   contorno** sim ou não.
