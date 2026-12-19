# Estudo AC20 — quem não é visto, não é lembrado

Estado: aberto
Destino: [decisões pendentes do roadmap](../../ROADMAP.md#decisões-pendentes)

> Pedido do operador (2026-12-18): "descobrir tudo que processamos
> graficamente que não precisam ser processados, pois não estão aparecendo na
> tela [...] mesma qualidade atual, não exatamente pixel a pixel, mas
> basicamente igual ao olho normal". **Vale para as sombras também.**
>
> Este estudo **não muda o jogo**. Entrega o censo do que é desenhado sem
> aparecer (contado no navegador, nas estações do MAPA DE TESTES), as
> propostas em ordem de ganho e risco, **seis etapas novas no TESTE DE GPU**
> (`vis-*`, só no bloco delas) e o teste guiado `ac20_visibilidade` (rodar o
> MAPA DE TESTES e colar o JSON). O operador escolhe o que vira lote.

## Método

**Onde:** o mundo de ensaio do MAPA DE TESTES (AC21: semente 20261130,
primavera dia 14, SUB-BOSQUE 3×), nas 5 estações de
[`dados/mapa_testes.json`](../../../dados/mapa_testes.json), no **dia limpo
das 10 h** (o clima em que as etapas do TESTE DE GPU rodam), ALTA, tela de
412 × 915 css. O jogo trava em 720p: o alvo da cena sai **720 × 1600**, o
mesmo do S24 (1 152 000 pixels).

**Como:** [`web/src/visibilidade.ts`](../../../web/src/visibilidade.ts) (só
medição, `__GALAPAGO__.visibilidade`) e
[`web/bench/visibilidade_censo.mjs`](../../../web/bench/visibilidade_censo.mjs)
(fora do CI). Três contas no quadro parado, sem programa novo (só estado de
estêncil, profundidade, `renderOrder` e `castShadow`):

1. **Tela (estêncil):** a cena inteira desenhada num alvo próprio com
   estêncil; para cada categoria, um desenho em que o estêncil soma cada
   fragmento dela que **passa** na profundidade (**pintado**: o sombreamento
   roda inteiro e grava) e outro com os que **falham** (escondidos já na hora;
   baratos onde a GPU testa a profundidade antes do sombreamento); um passe
   final marca quem **ficou** em cada pixel. Pintado − ficou = trabalho
   coberto depois. Fragmento descartado pelo alfa (`discard`) não toca o
   estêncil: fica fora das duas contas (no cartão da grama, ~40 % do
   rasterizado, AC7).
2. **Instâncias:** cada chamada do quadro (tela e sombra) é vista no
   `renderBufferDirect`; a esfera de cada instância (+1 u de folga para o
   vento) é testada contra a vista (tela) ou contra o retângulo da tesoura
   da sombra (sombra). Fora = vértices enviados e calculados que não pintam.
3. **Sombra (texels):** o mapa redesenhado inteiro (sem os blocos de sombra e
   sem a tesoura, na pose de antes) com tudo, sem cada categoria e só com
   ela, lido texel a texel no retângulo que a vista lê. O receptor é o chão:
   um texel tem sombra quando o mapa fica à frente do chão. **Cobre** = a
   sombra que a categoria faz sozinha; **muda** = a que some sem ela (a que
   nenhuma outra sombra já faz). Cobre − muda = sombra desenhada que não
   aparece. Conferência: o mapa de tudo desenhado de novo no fim deu 0 texels
   diferentes nas 5 estações.

**Os ms** saem do 2º TESTE DE GPU da 0.1.169 no S24 (quadro parado 59,7 ms,
22,8 de envio na CPU): flora 23,0, sombra 21,9 por redesenho (P1 poupa 16,3
parado), copas 12,2 (8,0 delas no mapa de sombra), água 6,0, luz da água
3,9, troncos 2,5, microfauna 0,7, cenário vivo 0,2; **resolução 1× poupa
9,3 ms** com 67 % menos pixels, ou seja, só ~14 ms do quadro crescem com o
pixel na tela. Parado, a sombra fica guardada (P1); **andando com o sol
mexendo ela é redesenhada quase todo quadro** (registro da 0.1.169: ~34 mil
redesenhos em 36 min, motivo "sol"): o que se poupa na sombra vale nesses
quadros. A estimativa é a fração do trabalho que não aparece × o custo da
parte; o S24 confirma pela etapa de cada proposta.

## O que o censo achou

### Tela: fragmentos pintados por categoria (milhares)

| estação | pintados / pixels | cartão da grama: pré-passe pintado → fica | sob a copa | sob plantas, tufos, moitas, bichos | cor do cartão pintada → fica | copas: pré-passe pintado → fica | chão pintado → fica (sob a água) |
|---|---|---|---|---|---|---|---|
| mata | 3,47× | 2632 → 955 | 15 | 347 | 1104 → 955 | 16 → 5 | 42 → 36 |
| campo | 4,01× | 3274 → 958 | 0 | 523 | 1127 → 958 | — | 25 → 22 |
| lago | 3,61× | 1980 → 542 | 106 | 582 | 719 → 542 | 50 → 34 | 420 → 262 (235) |
| salgueiro | 3,68× | 1951 → 501 | 329 | 328 | 641 → 501 | 277 → 133 | 387 → 240 (213) |
| rio | 4,11× | 2594 → 543 | 638 | 374 | 698 → 543 | 497 → 277 | 187 → 152 (132) |

Além disso, o pré-passe da grama **falha** na profundidade 4,0 a 7,8 milhões
de vezes por quadro (escondido já na hora do desenho) e descarta pelo alfa
uma parte que o estêncil não vê.

### Instâncias desenhadas fora da vista (tela) e fora da tesoura (sombra)

| estação | cartões da grama (e a gêmea) | tufos e flores | moitas da beira | bichos (cenário vivo e microfauna) | sombra: plantas baixas | sombra: rochas | sombra: copas, troncos |
|---|---|---|---|---|---|---|---|
| mata | 14 983 de 20 755 (72 %) | 2 147 de 5 454 (39 %) | 0 de 40 | 365 de 475 (77 %) | 64 de 171 (37 %; 13 de 35 mil tri.) | 15 de 62 | 4 de 29, 4 de 35 |
| campo | 3 390 de 11 346 (30 %) | 2 396 de 6 663 (36 %) | — | 316 de 477 (66 %) | 106 de 216 (49 %; 22 de 48 mil) | 6 de 16 | 0, 0 |
| lago | 11 905 de 16 123 (74 %) | 7 871 de 10 330 (76 %) | 951 de 2 349 | 274 de 366 (75 %) | 90 de 198 (45 %; 20 de 43 mil) | 41 de 73 | 3 de 28, 4 de 32 |
| salgueiro | 8 533 de 13 100 (65 %) | 5 791 de 8 356 (69 %) | 900 de 2 202 | 340 de 444 (77 %) | 115 de 230 (50 %; 23 de 49 mil) | 66 de 95 | 4 de 28, 6 de 32 |
| rio | 12 709 de 19 323 (66 %) | 7 164 de 10 857 (66 %) | 552 de 1 051 | 315 de 384 (82 %) | 108 de 233 (46 %; 22 de 51 mil) | 32 de 114 | 2 de 31, 3 de 33 |

A flora na tela (árvores, plantas) quase não tem instância fora: o recorte
por instância do lote 9b já tira. A grama não tem esse recorte (o trecho é
cortado pela caixa, e o trecho é uma faixa da largura do chunk). Na sombra
o recorte por instância é desfeito de propósito ("a sombra vê todas"): a
tesoura corta os fragmentos, mas os vértices são calculados.

### Sombra: o que cada categoria põe no mapa e o que aparece (milhares de texels)

| estação | com sombra | copas cobre → muda | troncos | plantas baixas | moitas (casca) | chão |
|---|---|---|---|---|---|---|
| mata | 444 de 3110 | 208 → 157 (25 % escondida) | 49 → 12 (**75 %**) | 205 → 195 (5 %) | 37 → 24 (35 %) | 0 visível |
| campo | 288 de 3128 | 80 → 61 (24 %) | 13 → 2 (**85 %**) | 206 → 198 (4 %) | 8 → 7 | 0 visível |
| lago | 513 de 3150 | 305 → 228 (25 %) | 58 → 5 (**91 %**) | 183 → 166 (9 %) | 57 → 33 (42 %) | 0 visível |
| salgueiro | 491 de 3150 | 295 → 215 (27 %) | 55 → 4 (**93 %**) | 173 → 149 (14 %) | 62 → 37 (40 %) | 0 visível |
| rio | 637 de 3598 | 341 → 233 (32 %) | 69 → 11 (**84 %**) | 188 → 150 (20 %) | 170 → 114 (33 %) | 0 visível |

O **chão** entra no mapa de sombra em todo redesenho (12 a 18 chamadas, 25 a
37 mil triângulos, e cobre o retângulo inteiro de profundidade), e às 10 h
não muda nenhum texel de sombra nas 5 estações: o relevo delas é baixo
demais para fazer sombra em si mesmo com o sol a ~50°.

## Achados

1. **O pré-passe do cartão da grama pinta 2,7 a 3,9 vezes o que fica.** Metade
   do excesso é grama sobre grama (as camadas e os trechos chegam em qualquer
   ordem de profundidade); o resto fica embaixo de quem é desenhado **depois**
   dele: o pré-passe das copas (até 638 mil fragmentos no rio), plantas,
   tufos, moitas e bichos (328 a 582 mil). O passe de cor do cartão
   (`EqualDepth`) pinta 13 a 25 % além do que fica, embaixo das plantas,
   tufos, moitas e bichos (o pré-passe deles não existe: eles gravam a
   profundidade depois do cartão).
2. **Copas, plantas e bichos desenhados antes do pré-passe da grama** tiram
   parte desse excesso sem mudar a imagem (só a ordem; a profundidade decide
   igual): o pré-passe da grama pinta 7 a 30 % menos (mais onde há copa: rio
   e salgueiro) e a cor do cartão 6 a 8 % menos; as plantas que ficam sob a
   copa passam a pintar um pouco mais (rio: 32 → 68 mil). Os
   tufos e as moitas **não** entram: sem pré-passe, pintados antes do cartão
   eles se sombreiam inteiros e o cartão os cobre depois (a 1ª versão da
   variante os levava junto e eles pintaram 3 a 6× mais).
3. **A grama da frente para trás pinta 20 a 27 % menos no pré-passe** (variante
   `grama-frente`: as instâncias de cada malha ordenadas pela profundidade na
   vista). A cor não muda (já é `EqualDepth`).
4. **30 a 77 % das instâncias de grama desenhadas estão fora da vista** (o
   trecho é uma faixa de 16 u; a vista em retrato é estreita). Com a variante
   `grama-recorte` (só as que tocam a vista + 0,6 u) **os fragmentos pintados
   e escondidos de todas as categorias saem iguais, número a número**, nas 5
   estações: o que sai não pintava nada. É vértice e envio de instância.
5. **A faixa do junco (B40) pinta a água inteira** para escurecer só a faixa
   perto do junco: 105 a 261 mil fragmentos por quadro (lago 261 mil, com 270
   mil pixels de água), e onde a faixa é 0 ela multiplica a cor por 1. A
   água em si não se sobrepõe (pintados = pixels cobertos) e o chão sob a
   água aparece pela refração (é preciso).
6. **75 a 93 % da sombra dos troncos fica dentro da sombra da copa** do
   próprio tronco. O tronco entra inteiro no mapa (17 a 25 mil triângulos).
7. **O chão no mapa de sombra não fez sombra visível em nenhuma estação**
   (achado acima). Só o relevo forte (morro, borda de cratera) com o sol
   baixo faz sombra em si mesmo.
8. **No passe de sombra, 37 a 50 % das instâncias de plantas baixas (e 25 a
   70 % das rochas) estão fora da tesoura**: vértices calculados que a
   tesoura joga fora. Copas e troncos quase não (a caixa da sombra já os
   corta por malha).
9. **FL1b (planta pequena na sombra de árvore grande) é pequeno:** só 4 a
   20 % da sombra das plantas baixas fica sob outra sombra (5 % na mata, 20 %
   no rio). Tirar a sombra delas pela vizinhança de uma copa poupa pouco e
   arrisca furar o chão claro entre as copas; o item 8 poupa mais no mesmo
   passe.
10. **A sombra das copas se sobrepõe 24 a 32 %** (copa sobre copa, e as
    plantas embaixo). Não há como tirar a parte coberta sem mudar a renda:
    fica como está.
11. **Os bichos (cenário vivo e microfauna) têm 66 a 82 % das instâncias fora
    da vista**: a matriz de cada um é montada na CPU, sobe toda quadro
    (`frustumCulled = false`) e é desenhada. Pela GPU é pouco (as duas
    etapas somam 0,9 ms); na CPU é o trabalho de desenho do `quadro` deles,
    fora a simulação.
12. **O que já está bem:** o céu só pinta onde nada pintou (1 152 mil
    fragmentos escondidos, 0 pintados); o chão é quase todo escondido na hora
    (o pré-passe da grama vem antes); a flora na tela já é recortada por
    instância; a água não se sobrepõe; frutos têm recorte próprio.

### Variantes medidas no navegador (milhares de fragmentos pintados)

| estação | pré-passe da grama: hoje → da frente → opacos antes | cor do cartão: hoje → opacos antes | instâncias de grama na tela: hoje → recortada |
|---|---|---|---|
| mata | 2632 → 2115 (−20 %) → 2416 (−8 %) | 1104 → 1021 (−8 %) | 20 755 → 5 201 |
| campo | 3274 → 2389 (−27 %) → 3031 (−7 %) | 1127 → 1055 (−6 %) | 11 346 → 7 209 |
| lago | 1980 → 1444 (−27 %) → 1710 (−14 %) | 719 → 662 (−8 %) | 16 123 → 3 761 |
| salgueiro | 1951 → 1506 (−23 %) → 1510 (−23 %) | 641 → 600 (−6 %) | 13 100 → 4 062 |
| rio | 2594 → 1933 (−25 %) → 1803 (−30 %) | 698 → 654 (−6 %) | 19 323 → 5 928 |

## Propostas, em ordem de ganho e risco

Nenhuma fica ligada: cada uma vira lote só com o "sim" do operador, depois
da medida no S24.

| nº | proposta | ganho estimado (S24) | risco visual | etapa que mede |
|---|---|---|---|---|
| 1 | **Chão fora do mapa de sombra onde o relevo não faz sombra**: por chunk, o maior declive contra a altura do sol decide se o chão entra no passe | 1–3 ms por redesenho **com o sol alto** (12–18 chamadas a menos no envio, 25–37 mil triângulos, o retângulo inteiro de profundidade); some de manhã cedo e no fim da tarde | baixo, com os cuidados das ressalvas (cratera, divisa de chunks, margem, sol baixo) | `vis-sombra-sem-chao` (o teto: tira o chão todo) |
| 2 | **Recorte por instância no passe de sombra, pela tesoura** (o do lote 9b, sem desfazer na sombra; com as plantas baixas e rochas primeiro) | 1–2 ms por redesenho (~15–20 % dos triângulos do passe) | baixo: vento, sopro e trilha tiram vértice da esfera da instância (folga pelo teto do deslocamento) | sem etapa própria; o teto da parte das plantas é `vis-sombra-sem-plantas` |
| 3 | **Recorte por instância da grama na tela** (baldes como o da flora; 30–77 % das instâncias saem) | 0,5–1,5 ms se o S24 pesar vértice na grama; ~0,05 ms de CPU e a subida da seleção ao mexer a câmera | baixo: iguais parado, número a número; com rajada uma ponta pode sumir na borda sem folga pelo teto do deslocamento | `vis-grama-recorte` |
| 4 | **Grama da frente para trás** (2 a 4 ordens guardadas por trecho, a do quadrante da câmera) | 0,3–1 ms (−20 a −27 % do pré-passe) | baixo: empate exato entre cartões coplanares; memória: uma cópia das instâncias por ordem guardada | `vis-grama-frente` |
| 5 | **Copas, plantas, troncos e bichos antes do pré-passe da grama** (só `renderOrder`) | 0,2–0,8 ms (o pré-passe da grama pinta 7–30 % menos, mais onde há copa; a cor do cartão 6–8 % menos) | baixo: empates de profundidade já mudaram pixels antes (AC5, AC8) | `vis-opacos-antes-da-grama` |
| 6 | **Troncos na sombra só até a base da copa** (a parte de cima cai dentro da sombra da copa) | até ~1 ms por redesenho (75–93 % da sombra do tronco não aparece) | baixo: pelos furos da renda da copa, a linha do tronco deixa de aparecer dentro da sombra dela | `vis-sombra-sem-troncos` (o teto: tira o tronco todo) |
| 7 | **Faixa do junco só onde há faixa** (a geometria cortada na largura da faixa) | até o custo da etapa `grama-sem-sombra-junco` (já existe), na beira d'água | nenhum: fora da faixa ela multiplica por 1 | `grama-sem-sombra-junco` |
| 8 | **Bichos fora da vista sem matriz nem subida** (a simulação continua; folga para não pipocar na borda) | ≤ 0,7 ms de GPU (75 % de 0,9) e a parte de desenho do `quadro` deles na CPU | baixo: com folga de alguns metros, nenhum | `cenario-vivo` e `microfauna` (já existem) × fração fora |
| — | FL1b, sombra das copas sobrepostas | pequeno / sem proposta (achados 9 e 10) | — | `vis-sombra-sem-plantas` dá o teto |

Dependências: a 5 depende do B53 (o PRÉ-PASSE DAS COPAS sai; sem ele a cor
da copa, que tem `discard`, iria antes da grama — ainda vale, mas o custo
muda); a 2 e a 3 usam o mesmo mecanismo do recorte da flora; a 1, a 2 e a 6 só
valem nos quadros que redesenham a sombra (andando, sol mexendo).

## Ressalvas da revisão

Revisão da gerência (2026-12-18): o estudo não muda o jogo, as etapas
restauram tudo e o método vale. O texto das propostas foi corrigido assim:

- **Propostas 2 e 3 (recorte por instância na sombra e na tela): risco
  baixo, não nenhum.** O vento (B50), o sopro e a trilha levam vértices para
  fora da esfera da instância, e a folga do censo (1 u na contagem, 0,6 u na
  variante `grama-recorte`) foi medida com o quadro parado. Com rajada, uma
  ponta pode sumir na borda da vista ou da tesoura. A proposta precisa de
  folga pelo teto do deslocamento, como o recorte da flora do lote 9b.
- **Proposta 5 (opacos antes da grama): risco baixo, não nenhum.** Empates
  de profundidade já mudaram pixels antes (MEDIUMP do AC5, ordem dos opacos
  do AC8). Pedem prova byte a byte no SwiftShader antes do lote.
- **Proposta 1 (chão fora da sombra), cuidados:**
  - o declive é recalculado a cada selo de edição do relevo (a borda da
    cratera nasce no meio do jogo);
  - o declive é medido por triângulo, com a costura entre chunks (penhasco
    na divisa);
  - a sombra do barranco da margem cai na água e nas plantas, não só no
    chão; o censo só olhou o chão como receptor;
  - com o sol baixo quase todo chunk volta ao mapa: o ganho de 1–3 ms é o
    das 10 h e some de manhã cedo e no fim da tarde;
  - falta conferir quem lê o mapa além dos receptores. O corte do passe
    (`ChaoDaSombra` em `sombra_tela`) usa as caixas das malhas de chão, não
    a profundidade do chão no mapa. Os feixes leem o mapa ao longo do raio
    da vista: sem o chão no mapa, eles podem mudar abaixo da superfície
    (conferir em print).
- **Custo das etapas:** as 6 novas somam ~20–40 s ao TESTE DE GPU e ao MAPA
  DE TESTES.
- **Subida depois das variantes de grama:** o desfazer de `vis-grama-recorte`
  e `vis-grama-frente` solta a geometria rasa, e com ela os buffers de
  vértice (pequenos) que ela dividia com a original. O primeiro quadro
  seguinte os sobe de novo, num pico curto. O teste descarta os primeiros
  quadros de cada bloco, então a medida não pega esse pico.

## Etapas novas no TESTE DE GPU

Em [`teste_gpu_jogo.ts`](../../../web/src/teste_gpu_jogo.ts)
(`etapasVisibilidade`) e [`visibilidade_etapas.ts`](../../../web/src/visibilidade_etapas.ts).
Só no bloco delas; nenhum programa novo; negativa = quanto a proposta
pouparia. Entram sozinhas no MAPA DE TESTES (mata, dia limpo).

| etapa | o que faz no bloco |
|---|---|
| `vis-grama-recorte` | cada malha de grama (cartão e gêmea, tufos, flores, moitas) desenha só as instâncias que tocam a vista |
| `vis-grama-frente` | as mesmas malhas com as instâncias da frente para trás |
| `vis-opacos-antes-da-grama` | plantas, troncos, rochas, frutos, bichos, lobo e o pré-passe das copas com `renderOrder` −3 |
| `vis-sombra-sem-troncos` | troncos e galhos fora do mapa de sombra (teto da proposta 5) |
| `vis-sombra-sem-plantas` | plantas baixas e rochas fora do mapa de sombra (teto do FL1b e da proposta 3) |
| `vis-sombra-sem-chao` | o chão fora do mapa de sombra (teto da proposta 1) |

## O que só o S24 confirma

- Quanto do custo da grama é vértice (propostas 4 e 6) e quanto o Adreno
  poupa com fragmento que falha cedo num programa com `discard` (proposta 2:
  o censo conta pintados; o aparelho diz o tempo).
- O custo de cada chamada e do chão no passe de sombra (proposta 1) e dos
  troncos (proposta 5) — a sombra é redesenhada a cada bloco do teste.
- Os números deste estudo são de uma estação por vez, de dia e parado; a
  chuva (poças), a noite e o sol baixo mudam a sombra e a água.

## Medido no S24 (0.1.213, 2026-12-18) — cruzamento da gerência

Fonte: TESTE DE GPU solto (0.1.213, ALTA, DPR 1,753, nublado, mundo do
operador, ref 38,85 ms com leitura de 1 pixel) e MAPA DE TESTES (0.1.213;
o JSON chegou cortado antes das etapas `vis-*`). O Adreno não expõe o
cronômetro de GPU (`timer_gpu: false`): o mapa só mede o intervalo entre
quadros, preso no vsync de 16,6 ms.

| Proposta | Estimado | Medido (dif, faixa) | Leitura |
|---|---|---|---|
| P1 chão fora da sombra (`vis-sombra-sem-chao`) | 1–3 ms | **6,7 ms** (−0,4 a 13,7) | maior ganho, mas faixa larga; repetir com sol alto |
| P3 recorte da grama na tela (`vis-grama-recorte`) | 0,5–1,5 | **2,5 ms** (2,15 a 5,05) | firme, acima do estimado |
| P2 plantas fora da tesoura (teto `vis-sombra-sem-plantas`) | 1–2 | 1,5 ms (0 a 2,6) | dentro do estimado |
| P6 troncos na sombra (teto `vis-sombra-sem-troncos`) | ≤1 | 0,85 ms (−0,7 a 1,6) | pequeno |
| P4 grama da frente para trás (`vis-grama-frente`) | 0,3–1 | 0,55 ms (−6,9 a 1,25) | ruído; não vale agora |
| P5 opacos antes da grama (`vis-opacos-antes-da-grama`) | 0,2–0,8 | −0,2 ms | **sem ganho**; descartar |

Contexto do mesmo teste: sombra inteira 8,3 ms; flora 11,45; chão 5,4;
copas 5,25; água 3,95; pré-passe da grama poupa 8,05 (tirá-lo custa); DPR 1,5
poupa 5,35 e DPR 1 9,55. No mapa (mata, dia limpo, ref 56,9): sombra 16,55,
água 15,75, luz da água 11,05, **água sem R8/B45 7,65** (mesma imagem, AC16),
reflexo só do céu 11,0.

**Cautela (operador):** as estações do mapa não estavam onde dizem — na
"mata" e no "lago com árvores" não havia árvore à vista. Mata e campo ficam em
16,6 ms cravados (0 % acima de 17), lago e salgueiro em 15–30 % de quadros de
33 ms. As medidas por estação valem como "água × sem água", não como mata.

## Como repetir

Os números de todas as tabelas estão em [`censo.json`](censo.json) (as
3 contas e as 3 variantes por estação).

Em `web/`, depois de `pnpm build`:

```sh
node bench/visibilidade_censo.mjs --saida censo.json            # 5 estações, ~8 min
node bench/visibilidade_censo.mjs --estacoes rio --partes tela --variantes ""
```

No S24: ⚙ › MEDIÇÃO E TESTES › MAPA DE TESTES (≈5 MIN); as etapas `vis-*`
saem em `etapas` no JSON (teste guiado `ac20_visibilidade`).
