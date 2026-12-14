# Estudo R7 — beira viva: mini-maré e margem que segue o micro-contorno

Pedido do operador (2026-12-14): a borda dos rios é linear e fixa — só muda
na enchente. Ele quer um **vai e vem bem lento** da linha d'água e que a
borda **siga as irregularidades pequenas da margem**, não só o
macro-contorno do rio ("o rio faz a curva, mas se há uma pequena
irregularidade na margem, ele não se contorna nela"). Este é o estudo;
**nenhum código de jogo mudou**. O operador escolhe a opção
([decisão](#o-que-o-operador-decide)).

Protótipo usado nas imagens (fora do repositório, numa cópia de trabalho da
sessão): o jogo real com ~50 linhas a mais nos shaders da lâmina e do chão,
ligadas por uma chave de captura (`modo` 0 = o jogo de hoje, 1 = B, 2 = C,
3 = B + C). Captura por software (Chromium + SwiftShader, 390×844, semente
42 e 7, 09:02 da primavera), com as **copas escondidas** só para ver a beira
(a sombra delas fica) e a câmera travada no ponto, então antes e depois são
o mesmo enquadramento (os pares foram alinhados por correlação de fase,
porque a câmera foca na altura do lobo). **Mede imagem, não FPS do aparelho.** As medidas de
números vêm de um teste temporário em Node sobre a hidrografia (sementes 42,
7 e 1234).

## Diagnóstico — por que a linha d'água segue só o macro-contorno

![Hoje, no zoom do jogo: curva com praia de cascalho, brejo, lago e beira comum (semente 42) e laje numa garganta (semente 7)](estudos/r7/antes_jogo.jpg)

![Hoje, de perto (zoom 0,4)](estudos/r7/antes_perto.jpg)

1. **A linha d'água é um desenho do contorno do rio, não o encontro da
   água com o chão.** A lâmina recorta a água no zero de `margemAgua`, a
   distância com sinal à beira calculada em
   [`agua_margem`](../web/src/sim/agua_margem.ts) **nos vértices da treliça
   de 0,5 u** e interpolada linearmente no triângulo (`dMargem` em
   [`agua_relevo_view`](../web/src/agua_relevo_view.ts)). Desde a A5c essa
   travessia sai do **contorno analítico** da hidrografia (`borda`:
   distância à polilinha fina do rio × o ruído de largura de ~4–10 u da
   A8a/N2), porque a interseção plano × chão na treliça fazia dentes. O
   único detalhe a mais é um ruído de 2,5 u e ±6 cm no shader.
2. **O chão foi feito para obedecer a essa linha.** O perfil da margem
   (`chaoCortado`, A8c) deixa o chão `LABIO` (6 cm) sob o nível na beira e
   ainda 3 cm sob o nível por `PRAIA_BEIRA` (0,4 u) além dela. Medido
   (3 sementes, 658 pontos de beira): a interseção fina nível × chão (passo
   de 2 cm) fica **0,5–0,8 u terra adentro** da linha desenhada (mediana
   −0,55 u; brejo −0,62; barranco −0,84). Ou seja: perto da linha o chão
   está abaixo da água e quem decide onde a água acaba é o contorno, não o
   relevo.
3. **O chão não tem relevo pequeno na beira.** O desvio do chão contínuo
   ao linear entre vértices de 0,5 u é de **0,4–0,9 cm** (mediana por tipo;
   P99 1,5 cm no cascalho, 5–7 cm no barranco e na laje, onde há parede).
   Não há "irregularidade" geométrica para a água contornar.
4. **O que o olho lê como irregularidade é pintura e objeto.** A borda da
   lama (ruído de ~2 u e ~0,7 u, `lamaBordaRuido`), o grão e os calhaus da
   praia, a casca de lama com torrões de ±2,5 cm por vértice, os seixos, as
   pedras e os tufos de capim. Nenhum deles entra na conta da água. Pior: o
   chão molhado **já usa** um micro-ruído na altura (`hRec` = altura sobre a
   água + ruído de textura de ±3 cm, N1), e a água não — os dois andam
   desencontrados.
5. **Nada se move na linha.** O "vai e vem" de hoje é só a faixa de espuma
   (`vaivem`, 0,24 ± 0,05 u da linha, ~7 s); a linha e o chão molhado são
   fixos. O nível só muda na cheia (A7e: até 15 cm em 90 s) e na lâmina da
   grade (poças, alagamento).
6. **No gramado e na beira comum a linha mal aparece.** O capim alto da
   beira (CB2, até 2,2× rente à água) chega até 0,03 u da água e cobre a
   linha de cima. É ali que o micro-contorno menos se vê, e onde uma beira
   que avança mais arrisca molhar a grama.

### Inclinação: o que manda no tamanho do vai e vem

A linha anda na horizontal **(subida do nível − micro-relevo) ÷
inclinação do chão**. Medido logo terra adentro da linha (0–0,5 u; as
mesmas 3 sementes):

| tipo de margem | inclinação P10 / P50 / P90 | a beira anda com 1 cm | com 2 cm (P50 / P90) | com 3 cm |
|---|---|---|---|---|
| praia de cascalho | 0,11 / 0,14 / 0,15 | 0,07 u | 0,14 / 0,18 u | 0,21 u |
| brejo / várzea | 0,08 / 0,14 / 0,22 | 0,07 u | 0,15 / 0,24 u | 0,22 u |
| gramado | 0,09 / 0,14 / 0,21 | 0,07 u | 0,14 / 0,22 u | 0,21 u |
| beira comum | 0,10 / 0,17 / 0,25 | 0,06 u | 0,12 / 0,20 u | 0,18 u |
| lago | 0,06 / 0,19 / 0,30 | 0,05 u | 0,11 / 0,26 u | 0,16 u |
| barranco (pé) | 0,08 / 0,14 / 0,27 | 0,07 u | 0,14 / 0,22 u | 0,21 u |
| laje | 0,12 / 0,17 / 0,29 | 0,06 u | 0,12 / 0,16 u | 0,18 u |

O lobo tem ~1 u de comprimento: **2 cm de maré dão um vai e vem de 10–25
cm**, visível de perto e sutil no zoom do jogo, como pedido. No barranco a
conta mede o pé (a faixa rasa antes da parede); na parede a linha não anda.

## Opções

### A — linha pela interseção real nível × terreno no fragmento

Trocar o recorte pelo encontro da água com o chão, por pixel (profundidade
da cena, ou altura do chão em alta resolução).

- **Sozinha, não resolve:** pelo item 2 do diagnóstico, a linha andaria
  0,5–0,8 u para dentro da terra em toda a beira (o chão foi cortado sob o
  nível ali) e voltariam os dentes que a A5c tirou; pelo item 3, o chão não
  tem micro-relevo para ela seguir. A cópia de profundidade só existe em
  ALTA e MÉDIA (o BAIXA não tem cópias).
- **O que fica dela:** fazer a conta **na altura**, por fragmento, e não na
  distância por vértice — é o que B e C fazem, sem ler a profundidade da
  cena.
- Custo: leitura da profundidade copiada por fragmento de beira; risco alto
  (mexe na linha de toda a água, na várzea e nas lagoas que dependem do
  contorno analítico). **Não recomendada.**

### B — micro-relevo na faixa da beira

Um campo de alturas pequeno (ondas de ~0,3 a ~1,8 u, ±2–3 cm), **o mesmo
para a água e para o chão**: a linha d'água anda `−micro ÷ inclinação`
(entra nas reentrâncias, recua nas pontas), o chão molhado e a lama seguem a
mesma altura, e o chão ganha um sombreado leve do relevo (pontas claras,
baixos escuros) para a forma ler de cima.

![Praia de cascalho de perto: hoje × B × B + C](estudos/r7/cascalho_opcoes.jpg)

![Brejo de perto: hoje × B × B + C](estudos/r7/brejo_opcoes.jpg)

- **Determinística e testável:** o ruído é o de valor com hash inteiro da
  água (`aguaHash`), reproduzível em TS. Mora em `web/src/sim/` como regra
  pura (sem `Math.random`), com a amplitude pela receita da margem.
- **Custo no protótipo:** 3 oitavas de ruído (12 hashes) no fragmento da
  lâmina e no do chão da beira; nenhum triângulo, malha ou passe novo; um
  float a mais por vértice da lâmina (a inclinação). Na versão final, 1–2
  leituras de uma textura gerada em código no lugar das oitavas.
- **Risco:** baixo na água; médio na flora (o que nasce rente à linha —
  grama, junco, seixos — precisa ler o mesmo campo, senão uma ponta de
  terra fica sem grama ou a água entra num tufo).

### C — mini-maré: o nível local oscila devagar

O nível desenhado sobe e desce `amp` (1–3 cm) num ciclo de ~11 s, com a
**fase andando ao longo da margem** (~25 u) e uma segunda onda mais curta
que quebra a regularidade: trechos vizinhos não sobem juntos. A linha, a
espuma e a faixa molhada acompanham; o **chão molhado segue com atraso**
(fica escuro onde a água esteve nos últimos ~3 s e seca depois), o que dá a
faixa lisa de "recém-molhado" que a maré deixa.

![C sozinha na praia de cascalho: seis quadros de um ciclo de 11 s](estudos/r7/cascalho_C_seq_prancha.jpg)

- Sem B a linha anda **paralela a si mesma**: o vai e vem existe, mas a
  forma continua a do rio.
- **Custo:** 1 ruído + 2 senos na lâmina, 3 avaliações (com o atraso) no
  chão da beira; uniforms por quadro (o relógio da água, que já existe).
- **Risco:** a lâmina precisa subir o bastante para cobrir a faixa em que a
  beira avança (no protótipo, `amp` + 0,8 × micro); a lâmina só vai até o
  primeiro vértice seco (≤ 0,7 u), então o avanço é limitado a ~0,45 u.

### D — B + C (recomendada)

A água entra e sai das reentrâncias, devagar, cada trecho no seu tempo.

![B + C na praia de cascalho: seis quadros de um ciclo](estudos/r7/cascalho_BC_seq_prancha.jpg)

![Onde a beira andou entre o quadro mais alto e o mais baixo (vermelho)](estudos/r7/cascalho_BC_seq_andou.jpg)

Animação curta (6 quadros de um ciclo, em loop):
[praia de cascalho](estudos/r7/cascalho_BC_seq.gif) ·
[brejo](estudos/r7/brejo_BC_seq.gif) · [lago](estudos/r7/lago_BC_seq.gif).

Nos outros tipos de margem:

![Brejo / várzea, B + C](estudos/r7/brejo_BC_seq_prancha.jpg)

![Brejo: onde a beira andou no ciclo](estudos/r7/brejo_BC_seq_andou.jpg)

![Lago, B + C](estudos/r7/lago_BC_seq_prancha.jpg)

![Laje (semente 7), B + C](estudos/r7/laje7_BC_seq_prancha.jpg)

![No zoom do jogo, pares hoje × B + C: cascalho, brejo, lago, laje (semente 7)](estudos/r7/jogo_antes_depois.jpg)

No zoom do jogo a diferença é sutil, como pedido: lê-se como a beira
viva, não como uma onda. O barranco, a beira comum e o gramado ficaram
sem prancha própria: no barranco a linha quase não anda (parede), e na
beira comum e no gramado o capim alto cobre a linha (item 6 do
diagnóstico).

## O que muda por tipo de margem

| margem | micro-relevo | maré | observação |
|---|---|---|---|
| praia de cascalho | o mais forte (±3 cm, grão de ~0,3–0,8 u, em volta dos seixos) | cheia | é onde o pedido mais aparece: a água lambe a praia |
| brejo / várzea, banhado | lóbulos largos (~1–2 u) | cheia | o chão é quase plano: avanço maior; a casca de lama segue a mesma altura |
| lago | médio | cheia, ciclo mais longo (~14 s) | a margem pelo relevo (N4) ganha recorte fino |
| beira comum, gramado | fraco | metade | o capim alto cobre a linha; a grama tem de recuar até a maré alta |
| barranco | só no pé | só no pé | na parede a linha não anda (inclinação alta) |
| laje | as fendas (`fendaDaLaje`) viram baixos: a água entra nelas | fraca | rocha seca rápido: atraso curto |
| junco (N3/L7) | — | — | o junco da terra já vive até 0,35 u da linha: a maré alta molha a base, como deve |

## Convivência com o que existe

- **Enchente / alagamento (A7e, A7f):** a maré soma ao nível fixo e some
  com a cheia (`amp × (1 − pesoCheia)`): na cheia a borda é a da lâmina da
  grade e não pode haver duas linhas. Poças e alagamento da chuva (lâmina
  da grade) ficam sem maré.
- **Chuva (A7):** os anéis e o chão molhado da chuva não mudam; com chão já
  encharcado a faixa de recém-molhado some no escuro geral (o atraso só
  vale no seco). Opcional: vento/chuva aumentarem um pouco a amplitude.
- **Pegadas na lama (P1):** a lama das pegadas (`lamaDaBeira`) é a da
  causa, sem o ruído da borda; a maré não a muda. A marca na faixa que a
  água cobre continua (a água é transparente por cima); se o operador
  quiser, a maré pode apagar mais depressa a marca abaixo da maré alta.
- **Flora da beira:** grama (`margemDaGramaNaArea`, `BEIRA_SECA` 0,03 u),
  seixos (`decorDaMargem`) e o que nasce na terra rente à água leem a
  **linha da maré alta com o micro-relevo** (o mesmo campo puro), não a
  linha média: grama nunca fica dentro d'água e a faixa que a maré descobre
  é terra molhada, como na natureza. O que boia (nenúfar, agrião, folhas)
  fica dentro da lâmina; 1–2 cm ficam bem abaixo do viés de 15 cm
  (`BOIA_VIES`) que já evita o corte.
- **Travessia, nível, respingos e hidráulica:** não mudam (só desenho,
  como toda a A0–A8). O respingo e o contato da pata continuam no nível
  fixo; 2 cm não aparecem neles.

## Custo esperado no celular

| peça | hoje | com D |
|---|---|---|
| triângulos, malhas, passes, texturas, draw calls | — | iguais (nenhum novo) |
| atributos por vértice da lâmina | posição, cor, margem, profundidade, fluxo, turvo | + 1 float (inclinação) |
| fragmento da lâmina | ~ruídos da fluidez, reflexo, brilho | + 1 leitura de textura (micro) + 1 ruído + 2 senos, só no contorno |
| fragmento do chão | mistura da beira | + 1 leitura (micro) + 3 senos, só onde `naBeira` (até 2 u da água) |
| CPU por chunk com água | `margemDoCampo` (~27 ms) | + o laço da inclinação na lâmina (desprezível) |
| perfis | — | ALTA e MÉDIA: B + C; BAIXA: B com a maré parada (só uniforms) |

O custo de GPU **não foi medido**: a captura por software não mede o
aparelho, e a conta acima é de instruções (o protótipo usa 3 oitavas de
ruído onde a versão final leria uma textura). FPS real só no aparelho
(`?debug=1`), na etapa 2.

### Limites do protótipo (o que as imagens mostram e a versão final corrige)

- **Costura reta na água** (praia de cascalho, B): a lâmina sobe alguns
  cm para a beira poder avançar, e a borda dos triângulos do anel seco
  (0,5 u) aparece onde o chão está abaixo dela. Na versão final a subida
  vale só para os vértices molhados e o avanço tem teto até o anel.
- **Degraus na laje** (semente 7, no zoom do jogo): na garganta o chão
  do anel seco fica abaixo do nível; com a lâmina erguida, o anel inteiro
  aparece em escada. Mesma correção.
- O lobo e os troncos se mexem entre os quadros (o vento e o lobo
  andando); no "o que mudou" isso aparece em vermelho junto com a beira.
- O micro-relevo do protótipo é um ruído genérico; o do jogo segue a
  receita de cada margem (tabela acima) e pinta o chão junto.

## Plano em etapas (se o operador escolher D)

1. **Regra pura** (`web/src/sim/beira_viva.ts`): `microRelevoEm(x, z,
   receita)`, `mareEm(x, z, t)` e `beiraAnda(...)` (deslocamento ÷
   inclinação, com teto); amplitude por receita (tabela acima). Testes em
   3 sementes: determinismo, média zero, teto por tipo, nada fora da faixa,
   inclinação da treliça × analítica.
2. **Desenho:** atributo de inclinação na lâmina; a lâmina e o chão leem o
   mesmo campo (textura gerada em código a partir da regra pura); recorte,
   espuma, chão molhado com atraso, sombreado do micro-relevo; perfis por
   uniforms. Capturas antes/depois em todos os tipos.
3. **Flora e lama:** grama, seixos e plantas da terra pela linha da maré
   alta; casca de lama e borda da lama pelo mesmo micro-relevo; saída com a
   cheia (A7e/A7f). Testes: nenhum fio de grama sob a maré alta, junco da
   terra dentro da faixa, nada muda na travessia.

## O que o operador decide

1. **Opção:** D (B + C) — recomendada —, só B (contorno fino, parado), só C
   (vai e vem com a forma de hoje) ou nenhuma.
2. **Amplitude e ritmo:** proposta 2 cm e ~11 s (a beira anda 10–25 cm);
   pode ser 1 cm (mais sutil) ou 3 cm (mais visível).
3. **Onde vale:** em toda água fixa (rio, lago, lagoas, brejo) ou só na
   água parada (lago, remanso, brejo) — no rio correndo, maré não é o que se
   espera; ali poderia ficar só o micro-contorno.
4. **Recém-molhado:** a faixa escura que a água deixa ao recuar — com ou
   sem.
