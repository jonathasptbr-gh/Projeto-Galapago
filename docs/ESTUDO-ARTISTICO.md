# Estudo do modo Artístico — a pintura e o que pode sair

> AC11a do [roteiro](ROADMAP.md) (linha AC11), 2026-12-16. Duas partes:
> **a pintura**, publicada atrás de `?estilo2=pintura` (sem o parâmetro nada
> muda), e **a lista de cortes**, só escrita. Nada do jogo foi cortado: os
> cortes são o AC11b, depois da fila do Natural. O Artístico é o modo
> econômico do seletor (meta: ~250 mil triângulos e menos de 150 chamadas);
> o Natural, a qualidade máxima, não tem teto.

## A pintura

Para abrir no celular (semente 42):

| link | o que faz |
|---|---|
| [`?estilo2=pintura`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=pintura) | a pintura |
| [`?estilo2=xbr`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=xbr) | a base (Pixel 1/3 + xBR) |
| [`?estilo2=normal`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=normal) | o quadro de sempre |
| `&pinta=2,6,0.45,0.35,0.5,0.18` | os números da pintura: raio das manchas (1–3), degraus de valor (3–10), frio da sombra, dourado da luz, força do longe, escurecido da borda (vazio = padrão) |

Código: [`estilo_pintura.ts`](../web/src/estilo_pintura.ts) (o passe e o
gancho), [`sim/estilo2.ts`](../web/src/sim/estilo2.ts) (o parâmetro, puro),
[testes](../web/tests/estilo2.test.ts). Em `render.ts` e `main.ts`, nada; no
TESTE DE GPU, uma linha (a etapa `pintura`).

Parte do xBR inteiro (a câmera em degraus do Pixel 1/3, o alvo de 1/3 e a
ampliação xBR-lv2). Entre a cena e a ampliação entra **um passe no alvo
pequeno** (1/9 dos pixels da tela), na cor linear, antes do acerto de cor de
sempre:

1. **Manchas chapadas:** Kuwahara de 4 quadrantes (raio 2 = 3×3 texels por
   quadrante, ~6 px da tela): fica a média do quadrante de menor variância
   da cor. Só entram texels **da mesma superfície** (profundidade a menos de
   0,35 u da do centro), para a criatura e os bichos não se misturarem com a
   grama embaixo.
2. **Perspectiva atmosférica em 3 faixas:** pela profundidade, o longe vai
   para a cor da bruma do jogo (que segue o dia e a noite) puxada para o
   frio, mais clara e menos saturada. As faixas ocupam do foco até o topo da
   tela na partida. A bruma lisa do passe final sai (é esta).
3. **Poucos tons:** o valor (claro-escuro) em 6 degraus na escala toda; cada
   forma fica com 2–4. O degrau se decide pela vizinhança, e não pelo texel,
   para a grama não piscar entre dois degraus; o primeiro degrau não levanta
   o quase-preto (a noite continua escura).
4. **Sombra colorida:** os degraus escuros puxam para azul-esverdeado frio e
   mais saturado; os claros, para dourado. O vermelho nunca sobe na sombra e
   o azul nunca sobe na luz, então nada vai para o rosa ou o magenta (o teste
   confere os vetores). A cor de base continua a da estação.
5. **Contorno de forma:** onde a forma está na frente da vizinha (salto de
   profundidade de 0,3–0,8 u), um escurecido de 18 % na cor dela, mais
   saturado. Sem linha preta.
6. **Destaque:** o texel cujo matiz difere muito da mancha em volta (fruto,
   flor, olho, a criatura cinza na grama verde) fica com a cor dele e com o
   próprio valor, e quase não esfria. Verde sobre verde continua chapado.

O xBR amplia o resultado: os degraus viram contornos lisos, como recorte de
guache. Névoa baixa, feixes e o acerto de cor do passe final continuam.

### Como ficou

[Comparativo](estudos/artistico/comparativo.jpg): NORMAL × XBR × PINTURA no
campo (onde o lobo nasce), na mata (`--lobo 131,190`), no rio
(`--lobo 141,203`), na noite (o campo às 23 h do dia 10) e na chuva (o campo
com chuva forçada). SwiftShader, 390×844 CSS, ALTA.

- **Bom:** grama e copas viram massas de 2–4 tons, com borda nítida; a
  sombra das copas vira uma mancha fria inteira; o longe clareia em faixas;
  a noite fica como no Normal (escura, fria); a água continua lisa e clara.
- **A melhorar (rodadas de gosto):** (1) a criatura fica legível pela forma
  e pela cor, mas com **menos contraste** que no Normal (o valor dela cai no
  mesmo degrau da grama em volta); (2) os frutos e flores laranja ficam como
  pontos pequenos (já eram pequenos no xBR); (3) a **chuva some**: o
  Kuwahara apaga os riscos finos, sobra só o escurecido do tempo; (4) na
  mata a meia-sombra vira uma massa verde-escura grande.

### Custo

Um desenho a mais por quadro (2 triângulos), no alvo pequeno, com
4·(raio+1)² + 6 leituras por texel (42 com raio 2): ~4,7 leituras por pixel
da tela, contra as 21 da xBR. **Tempo no aparelho: não medido.** A etapa
`pintura` do TESTE DE GPU (só aparece com `?estilo2=pintura`) tira o passe e
dá o custo dele. O tempo do passe soma no trecho `cena` do `?perf=1`.

## O que um quadro pintado não mostra

Contagem do quadro (todos os passes, `renderer.info`, por objeto), ALTA,
Normal, SwiftShader 390×844, jogo parado; build de 2026-12-16 anterior ao
AC2 (`afdcefc`), que muda só a sombra andando. Por quadro:

| | campo | mata | rio |
|---|---:|---:|---:|
| **total** | **385 mil / 192** | **438 mil / 235** | **610 mil / 276** |
| grama: tufos | 58 mil / 14 | 50 mil / 12 | 95 mil / 18 |
| grama: cartões | 45 mil / 14 | 36 mil / 12 | 80 mil / 21 |
| grama: pré-passe dos cartões | 45 mil / 14 | 36 mil / 12 | 80 mil / 21 |
| copas | 23 mil / 9 | 23 mil / 16 | 34 mil / 20 |
| copas: pré-passe | 23 mil / 9 | 23 mil / 16 | 34 mil / 20 |
| troncos e galhos | 11 mil / 10 | 19 mil / 19 | 24 mil / 23 |
| chão, relevo e beira | 27 mil / 16 | 25 mil / 12 | 26 mil / 17 |
| sub-bosque, samambaia, taboa | 6 mil / 14 | 4 mil / 14 | 3 mil / 10 |
| flores | 0,2 mil / 7 | 0,3 mil / 10 | 0,4 mil / 12 |
| frutos e arbustos de fruto | 4 mil / 6 | 6 mil / 7 | 7 mil / 7 |
| água, céu, lobo | 5 mil / 11 | 3 mil / 7 | 4 mil / 10 |
| sombra: copas | 61 mil / 17 | 113 mil / 28 | 129 mil / 25 |
| sombra: troncos | 34 mil / 16 | 50 mil / 27 | 55 mil / 25 |
| sombra: chão | 20 mil / 10 | 23 mil / 11 | 20 mil / 10 |
| sombra: sub-bosque | 18 mil / 14 | 23 mil / 19 | 17 mil / 14 |
| sombra: lobo e outros | 5 mil / 8 | 4 mil / 9 | 5 mil / 12 |

(triângulos / chamadas). Tempo da GPU no aparelho (TESTE DE GPU, S24 Ultra,
mata parada): flora 36 %, sombra 27 %, copas 21 %, grama 19 %, chão 15 %
(0.1.23, [estudo GEO](ESTUDO-GEOMETRIA.md)); depois, a sombra caiu para ~19 %
(lote 12) e as copas para ~20 % (AC1). O Pixel 1/3 + xBR em si já poupa a
parte do quadro que escala com a resolução: ~43 % do tempo da GPU no
aparelho ([estudo WEB](ESTUDO-WEB-GRAFICO.md)), com 1/9 dos pixels.

Candidatos para o AC11b, do mais barato de decidir ao mais caro:

| item | o que a pintura esconde | corte | ganho (campo / mata / rio) |
|---|---|---|---|
| C1 pré-passe da grama | o pré-passe poupa **fragmento**; com 1/9 dos pixels sobra pouco a poupar | desligar no Artístico (chave `prepasseCartoes`) | −45 / −36 / −80 mil; −14 / −12 / −21 ch |
| C2 pré-passe das copas | idem | desligar no Artístico (`prepasseCopasT3`) | −23 / −23 / −34 mil; −9 / −16 / −20 ch |
| C3 sombra do sub-bosque | a mancha de sombra da copa cobre a dele | o sub-bosque e a samambaia não lançam sombra | −18 / −23 / −17 mil; −14 / −19 / −14 ch |
| C4 sombra dos troncos | debaixo da copa ela some na mancha; o fuste aparece pouco | troncos sem sombra, ou só os de árvore isolada | −34 / −50 / −55 mil; −16 / −27 / −25 ch |
| C5 sombra do chão no chão | o relevo se lê pelos tons, não pela autossombra | o chão não lança sombra | −20 / −23 / −20 mil; −10 / −11 / −10 ch |
| C6 movimento fino da grama | o Kuwahara chapa as lâminas e a câmera anda em degraus | vento só no balanço do tufo, sem a onda por lâmina | custo de vértice (ALU), sem triângulo; não medido |
| C7 densidade da grama | a grama vira 2–3 manchas por área | metade dos cartões e tufos longe da criatura; perto, como está | ~−50 / −43 / −88 mil (metade de tufos + cartões); 0 ch |
| C8 flores miúdas | viram pontos de 1 texel | juntar num desenho só, ou só as de flora F2 | ~0 tri; −7 / −10 / −12 ch |
| C9 partículas pequenas | folhas no vento e respingos somem no Kuwahara | trocar por poucas pinceladas grandes, ou cortar | não contado aqui (0 na cena parada) |
| C10 copa da sombra | a sombra pintada é uma mancha só | copa da sombra com metade dos cartões | ~−30 / −56 / −65 mil; 0 ch. **Pede decisão:** muda a forma da sombra (recusado para o Natural no D-L3) |
| C11 mapa de sombra menor | a borda da sombra fica no texel de 1/3 | 2048 → 1024 | pixel, sem triângulo; o TESTE DE GPU já tem a etapa do 2048 |
| C12 LOD mais agressivo | a câmera é ortográfica: não há LOD por distância ([estudo GEO](ESTUDO-GEOMETRIA.md)); o que existe é recorte de instância fora da vista | recorte mais justo da flora e da grama (instâncias fora do alvo de 1/3 com a folga dos 6 %) | não estimado |

## O que tem de continuar visível

- **Frutos comestíveis**, em destaque: hoje 4–7 mil / 6–7 ch. Ficam, com a
  cor deles (o destaque de matiz do passo 6 já os protege). Os arbustos de
  fruto ficam inteiros, com sombra.
- **Água para beber**: rios, lagos, poças (1–3 mil / 1–5 ch); a pintura não
  muda a água.
- **Predador e presa** (E4, em andamento): os modelos e a sombra deles ficam
  como os do lobo; contam no item "lobo e outros".
- **Fogo** (E4): chama e brasa como estão; a pintura guarda o matiz (laranja
  na grama verde) pelo passo 6.
- **A criatura**: modelo, sombra (2 mil + 2 mil) e o contraste com o chão
  (ponto 1 de "A melhorar").
- **A barra** (vida, fome, sede, sono): é HTML, não custa GPU e fica nítida
  em todos os estilos.
- A chuva e a neve, que mudam a sobrevivência (molhado, frio), precisam de um
  sinal visível: hoje a chuva some na pintura (ponto 3 de "A melhorar").

## Quanto falta para a meta

Meta: ~250 mil triângulos e menos de 150 chamadas.

| | campo | mata | rio |
|---|---:|---:|---:|
| hoje | 385 mil / 192 | 438 mil / 235 | 610 mil / 276 |
| C1–C5 (decisões de pós e sombra, sem mudar forma) | 244 mil / 129 | 283 mil / 150 | 404 mil / 186 |
| + C7 (densidade da grama) | ~194 mil / 129 | ~240 mil / 150 | ~316 mil / 186 |
| + C8, C10 | ~164 mil / 122 | ~184 mil / 140 | ~251 mil / 174 |

No campo C1–C5 já basta. Na mata falta a densidade da grama e um pouco de
chamada. No **rio** (a cena mais cheia) os triângulos chegam à meta só com a
copa da sombra simplificada (C10, que pede decisão), e as chamadas ficam
~25 acima: o resto tem de vir de juntar desenhos (troncos na tela, 23 ch;
blocos da sombra) ou de mais recorte (C12). São estimativas por soma de
contadores (as fatias não se sobrepõem); o ganho em ms só o aparelho dá, pelo
TESTE DE GPU, com as etapas que já existem (grama, pré-passes, sombra, flora).

## Não verificado

- O tempo da pintura no aparelho (etapa `pintura` do TESTE DE GPU, não
  rodada) e o FPS com ela.
- Giro e zoom da câmera com a pintura (a câmera em degraus é a do Pixel 1/3;
  as manchas trocam quando o texel troca).
- Estações além da primavera, neve, tempestade e hora dourada.
- Fogo, predador e presa do E4 na pintura (não estavam nas cenas).
- Os contadores são do SwiftShader na tela de 390×844 CSS; no aparelho a
  vista tem a mesma proporção, mas a contagem pode variar com a janela
  carregada.
