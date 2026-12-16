# Estudo ESTILO2 — pixel com borda, aquarela e chão pintado

> Pedido do operador em 2026-12-16, continuação do [estudo PX](ESTUDO-PX-ESTILO.md):
> estilos que mantêm a nitidez e simplificam a forma e a conta. É um
> documento de decisão; o operador escolhe o que vira opção do jogo. O
> protótipo está publicado atrás do parâmetro `?estilo2=`. Sem o parâmetro,
> nada muda: o padrão e a opção IMAGEM ficam como estavam.
>
> **Desfecho (operador, 2026-12-16):** o xBR é o caminho e vira a base do
> modo Artístico ([roteiro](ROADMAP.md), linha "Estilo de imagem (PX)"). A
> aquarela e o chão pintado foram descartados e o código deles **saiu do
> jogo** no mesmo dia: hoje só `?estilo2=xbr`, `?estilo2=pintura` e `?estilo2=normal` existem
> (qualquer outro valor abre o Normal), em [`estilo2.ts`](../web/src/estilo2.ts)
> e [`sim/estilo2.ts`](../web/src/sim/estilo2.ts); a pintura do AC11a
> (`?estilo2=pintura`) parte dele ([estudo do modo Artístico](ESTUDO-ARTISTICO.md)). O resto deste documento
> e as capturas em `estudos/estilo2/` ficam como registro do que foi medido.

## O que foi testado

Para abrir no celular (semente 42; troque o valor de `estilo2`):

| link | o que faz |
|---|---|
| [`?estilo2=normal`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=normal) | o quadro de sempre (para comparar na mesma página) |
| [`?estilo2=xbr`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=xbr) | o **Pixel 1/3** da opção IMAGEM (a mesma câmera em degraus, travada na grade) com a ampliação **xBR nível 2** no lugar da crua |
| [`?estilo2=aquarela`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=aquarela) | a cena em **1/2** com borda escurecida, granulação, leve vazamento e o papel em resolução cheia por cima |
| [`?estilo2=chao`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=chao) | **chão pintado**: longe do lobo, a grama baixa de cartões sai e vira pincelada no shader do chão |
| [`?estilo2=aquarelachao`](https://jonathasptbr-gh.github.io/Projeto-Galapago/?semente=42&estilo2=aquarelachao) | aquarela + chão pintado (a combinação opcional) |
| `&raio=6` | (com `chao`) o raio em volta do lobo em que os cartões ficam; padrão 4 u |
| `&aq=0.45,0.6,1,0.16` | (com `aquarela`) borda, granulação, vazamento (texels) e papel |

Com o parâmetro, não mexa na opção IMAGEM: ela troca o passe final e
desfaz o estilo do estudo até recarregar. O HUD continua nítido em todos (é
HTML). Código: [`estilo2.ts`](../web/src/estilo2.ts) (passes finais e troca
na hora), `estilo2_glsl.ts` (chão pintado nos shaders da grama e do chão,
removido) e [`sim/estilo2.ts`](../web/src/sim/estilo2.ts)
(regras puras, com [testes](../web/tests/estilo2.test.ts)).

### Pixel 1/3 com xBR

A ampliação escolhida é a **xBR nível 2** (Hyllian), num passe só, no
passe final. Por que ela e não as outras:

- **MMPX** (McGuire e Gagiu, 2021) amplia só 2×, numa grade inteira; o
  Pixel 1/3 tem 3× com 6% de folga e uma afim que gira e escala entre
  degraus, então a grade da tela nunca bate inteira com a do alvo;
- **ScaleFX** é 3× exato e o mais bonito em pixel art parada, mas são 4–5
  passes com alvos intermediários no tamanho final, e também exige grade
  inteira;
- **xBR-lv2** decide a borda pela fração do texel em que o pixel da tela cai
  (`fract`), então aceita qualquer escala e a afim do giro; a borda tem
  ~1 pixel da tela de largura (pela derivada da posição). Custa 21 leituras
  por pixel da tela, só da imagem pequena.

Névoa, bruma e feixes continuam lendo o centro do texel (como no Pixel
1/3); só a cor passa pela xBR. Sem FXAA e sem tilt-shift, como no Pixel 1/3.

### Aquarela

A cena em meia resolução (a `meia` do PX) e, no passe final:

- **borda escurecida**: média perto (1,5 texel) contra média longe
  (3,5 texels) — só onde a **forma** muda (copa × chão, água × margem), não
  em cada lâmina de grama; o pigmento sai do meio da aguada e vai para a
  borda (o meio clareia um pouco, a borda escurece);
- **granulação**: o pigmento assenta nos vales do papel, mais nos tons
  médios e escuros;
- **vazamento**: a leitura da cena escorre ~1 texel por um campo lento (não
  é desfoque: nenhuma média de vizinhos entra na cor);
- **papel em resolução cheia**: textura de 256² gerada por código (relevo de
  papel prensado a frio, sem asset), presa à tela, 1 texel por pixel, com o
  relevo iluminado de lado. É ela que dá ao olho o detalhe fino.

A cor segue o modelo de Bousseau et al. (2006), `C' = C − (C − C²)(d − 1)`:
a densidade `d` escurece na própria cor, sem contorno preto (o alvo de arte
proíbe contorno). Lição do PX respeitada: nenhum filtro alisa a imagem.

### Chão pintado

- **Cartões e cerdas** da grama baixa saem longe do lobo: na borda cada tufo
  tem o seu raio (4 ± 1,5 u, sorteado pela posição) e encolhe para o chão
  em 0,6 u, então a borda rareia em vez de ser um círculo. O **capim alto**
  (o da beira, ≥ 0,45 u) fica sempre. Perto do lobo a grama de verdade
  continua abrindo caminho como hoje (passagem e pegada).
- O trecho de grama (8 u) cuja caixa inteira está fora do maior raio e que
  não tem capim alto sai do desenho (nem o vértice roda). O que tem um tufo
  alto continua desenhado: os outros tufos dele só encolhem no vértice.
- **No chão**, onde a máscara diz grama (fora da clareira de terra e da
  neve), entra a pincelada: traços afilados em células de 0,33 u, cada um
  com centro, ângulo e tom sorteados (escuro frio da base, cor da estação,
  claro da ponta), nas cores da grama da estação e na mancha quente/fria do
  chão. O rumo dos traços segue a vista (a lâmina de pé aparece vertical na
  tela, como os cartões), e o vento verga cada traço.
- **A trilha** (pegada `A`) continua no chão pintado: traço deitado e sem o
  claro, um pouco mais escura. Perto do lobo os cartões penteiam como hoje.

## Custo medido

SwiftShader (GPU por software) no contêiner, semente 42, ALTA, 390×844 CSS
(720 × 1559 com a trava em 720p), lobo parado, relógio virtual e jogo
congelado: cada variante desenhada **na mesma página, cena e câmera**, em 3
rodadas intercaladas de 4 quadros. **Números relativos** (tempo de quadro
com espera da GPU ÷ Normal); a mediana dos 12. O ruído entre rodadas da
mesma variante chegou a ±15 %: diferenças de menos de ~10 pontos não dizem
nada. O FPS real é o do aparelho, pelo `?perf=1`.

| variante | alvo | campo | mata | rio | noite | chuva |
|---|---|---:|---:|---:|---:|---:|
| Normal | 720×1559 | 100% | 100% | 100% | 100% | 100% |
| Pixel 1/3 + xBR | 254×551 | **31%** | **37%** | **42%** | **37%** | **36%** |
| Aquarela | 360×780 | 42% | 53% | 47% | 47% | 43% |
| Chão pintado | 720×1559 | 86% | 101% | 102% | 103% | 100% |
| Aquarela + chão | 360×780 | 38% | 47% | 46% | 46% | 46% |
| *sem grama* (referência) | 720×1559 | 76% | 108% | 88% | 91% | 88% |

Cenas: campo com o salgueiro (onde o lobo nasce), mata ciliar
(`--lobo 131,190`), rio (`--lobo 141,203`), noite (o campo às 23 h) e chuva
(o campo com chuva forçada). Normal: 1,0–1,3 s por quadro, 217–340 mil
triângulos, 122–171 chamadas; o chão pintado tira 10–18 chamadas (os
trechos de grama longe do lobo).

Pixel 1/3 cru (a opção IMAGEM de hoje) × xBR, medidos à parte na mesma
página (3 rodadas × 4 quadros): campo **28 % × 36 %**, mata **30 % × 39 %** do
Normal. A xBR custa ~8–9 pontos do Normal a mais que a ampliação crua (as
21 leituras por pixel da tela). Imagem lado a lado em
[Pixel 1/3 cru × xBR](estudos/estilo2/pixel-cru-xbr.jpg).

`sem grama` é uma referência, não uma variante: todas as malhas de grama
escondidas. Mostra quanto a grama pesa **aqui**. Esconder a grama inteira poupa só 0–24 % (e na mata o
quadro fica **mais** lento): onde a grama sai, o chão passa a ser sombreado
nesses pixels.

### Por que o chão pintado economiza pouco

- **O pré-passe já levou a maior parte.** O "14–24 camadas por pixel, grama
  35 % da GPU" é do registro 0.1.38. Na 0.1.40 o pré-passe de profundidade
  dos cartões virou padrão ([guia](guias/web.md#trabalho-que-o-quadro-não-faz)):
  as camadas escondidas fazem só o teste de alfa, só a da frente é
  sombreada, e o chão embaixo da grama não é sombreado. O que sobra de custo
  da grama é o vértice (8 vértices × ~120 mil instâncias na janela) e as
  camadas do pré-passe, e tirar a grama devolve ao chão os pixels que ela
  cobria.
- **O chão pintado faz conta onde antes o chão não rodava**: a pincelada (4
  traços por pixel) roda em todo pixel de grama, inclusive nos que o
  pré-passe escondia.
- **Um tufo alto segura o trecho**: 31 % dos trechos de cartão da janela têm
  ao menos uma planta ≥ 0,45 u (o capim alto fica) e continuam desenhados.
  Os outros tufos deles encolhem no vértice, mas o vértice roda.
- No campo, onde quase tudo é grama baixa, o chão pintado ganhou 14 %; na
  mata, no rio, à noite e na chuva, nada.

No aparelho a proporção pode ser outra (o SwiftShader pesa o vértice mais
que uma GPU de celular, e o Adreno pesa o recorte por alfa). Só o
`?perf=1` com os links acima diz; pelo contêiner, o chão pintado **não é uma
medida de desempenho**.

## Problemas visuais

Imagens em [`estudos/estilo2/`](estudos/estilo2/): cada cena em NORMAL ×
PIXEL XBR × AQUARELA × CHÃO PINTADO × AQUARELA+CHÃO, com o recorte ampliado
(quadro vermelho) embaixo, no tamanho real do buffer —
[campo](estudos/estilo2/campo.jpg), [mata](estudos/estilo2/mata.jpg),
[rio](estudos/estilo2/rio.jpg), [noite](estudos/estilo2/noite.jpg),
[chuva](estudos/estilo2/chuva.jpg), [Pixel 1/3 cru × xBR](estudos/estilo2/pixel-cru-xbr.jpg) e [movimento](estudos/estilo2/movimento.jpg).

- **Pixel 1/3 + xBR:** a grama granulada do Pixel 1/3 cru (o "feio" do PX)
  vira manchas arredondadas, como pinceladas chapadas; as copas ganham
  contorno de recorte de papel, e os galhos e o salgueiro continuam
  legíveis. Lê como ilustração vetorial mais do que como pixel art. Na água
  as linhas da correnteza ficam limpas. A chuva vira tracejado (como no
  Pixel 1/3). Ainda é uma **mudança de direção de arte**.
- **Aquarela:** sobre a grama recortada em 1/2, cada lâmina vira um borrão
  serrilhado de 2 px — o mesmo problema do PX: parece imagem pequena com
  textura, mais do que aquarela. A borda escurecida aparece bem onde a forma
  muda (copa contra o chão, margem), e o papel dá grão fino. Sem contorno
  preto. À noite quase não se distingue do Normal.
- **Chão pintado:** o gramado longe do lobo vira traços em pé, nas cores da
  estação; lê como "grama pintada", e os tufos altos esparsos ficam em 3D.
  Problemas: (1) em volta do lobo continua uma **ilha de cartões** (raio
  ~4 u); a borda rareia tufo a tufo, mas a ilha é visível e anda com ele;
  (2) a lama da margem e as clareiras de terra **aparecem mais**, porque os
  cartões vizinhos não as cobrem mais (rio, mata); (3) na chuva o traço fica
  mais claro que o cartão molhado; (4) a trilha longe do lobo vira só uma
  faixa mais escura de traços deitados.
- **Aquarela + chão:** a melhor das pinturas: sem lâmina recortada, a meia
  resolução não serrilha, e a pincelada com a borda e o papel lê como
  aquarela de verdade. Ficam os problemas (1) e (2) do chão pintado.

### Movimento

Câmera andando **1 pixel da tela por quadro** (6 quadros, jogo congelado),
no campo: diferença média de brilho entre quadros seguidos depois de
alinhar a translação (0–255) e a fração de pixels que trocam (> 24). Mapa
de diferença ×4 em [movimento](estudos/estilo2/movimento.jpg).

| | mudança média | pixels trocando |
|---|---:|---:|
| Normal | 0,27 | 0,02 % |
| Pixel 1/3 + xBR | 0,06 | 0,02 % |
| Aquarela | 7,7 | 5,3 % |
| Chão pintado | 0,25 | 0,02 % |
| Aquarela + chão | 6,4 | 3,7 % |

O xBR herda a câmera em degraus do Pixel 1/3 (andar não troca texel até o
degrau) e fica estável; o chão pintado, preso ao mundo, também. Na
aquarela, quase toda a diferença é o **papel parado na tela** enquanto o
mundo anda (é a folha: o efeito de "vidro de box" de todo filtro de
aquarela) e a reamostragem da imagem em 1/2. No celular isso aparece como
uma textura fixa por cima da cena andando. Giro e zoom não foram medidos.

## Sem o parâmetro nada muda

Sem `?estilo2=`, nenhum trecho do estudo entra em shader nenhum
(`ESTILO2_LIGADO` falso; o `Estilo2` nem é criado) e o Pixel 1/3 da opção
IMAGEM usa o mesmo passe final de antes. Conferido no SwiftShader contra o
build de `ea1c033`, no campo, com relógio virtual, jogo congelado e os
relógios e o vento dos materiais fixos:

- **os programas compilados são os mesmos**: 44 programas, mesmo hash do
  texto de todos os shaders, no build antigo (duas execuções) e no novo;
- **soma dos bytes da tela**: três quadros iguais dentro de cada execução;
  entre execuções a cena não fica idêntica (o estado do carregamento varia),
  e o novo difere de cada execução do antigo **menos** do que duas execuções
  do antigo diferem entre si (3,5–5,7 % × 8,4 % dos pixels, máximo 31 de 255
  nos dois casos).

Testes puros em [`estilo2.test.ts`](../web/tests/estilo2.test.ts): o
parâmetro, quais cartões ficam, o papel e as âncoras dos shaders.

## Recomendação

1. **Se o Pixel 1/3 ficar como opção, trocar a ampliação crua pela xBR.**
   É a mais barata de todas (31–42 % do Normal), estável ao andar, e tira o
   granulado que fez o Pixel 1/3 parecer feio. Custa ~8–9 pontos a mais que o cru (28–30 % → 36–39 %
   no campo e na mata). Continua sendo
   outra direção de arte (ilustração chapada), não o "low poly pintado" do
   alvo.
2. **Aquarela sozinha: não.** Custa 42–53 %, mas sobre a grama recortada em
   1/2 parece imagem pequena, como a pintura do PX.
3. **Aquarela + chão pintado é o candidato a uma opção "Pintura"**, se o
   operador gostar do jeito: 38–47 % do Normal e a imagem mais próxima de
   uma aquarela. Antes de virar opção, resolver a ilha de cartões em volta do
   lobo (talvez cartões só na passagem) e a lama que aparece.
4. **Chão pintado sozinho: não como desempenho.** No contêiner ele não
   economiza (86–103 %) porque o pré-passe da 0.1.40 já tirou o custo das
   camadas. Como **estilo** (grama em pinceladas, do alvo de arte) ele
   funciona e é a base do item 3. Vale um `?perf=1` no aparelho com
   `?estilo2=chao` × `?estilo2=normal` na mata antes de descartar de vez.
5. O que decide é o aparelho: abrir os links com `&perf=1` e trocar o
   `estilo2` na mesma cena.

## Não verificado

- O FPS e o tempo de GPU no aparelho (`?perf=1` com cada link): o
  SwiftShader pesa vértice e conta muito diferente de uma GPU de celular.
- O giro e o zoom da câmera no xBR (a câmera em degraus é a do Pixel 1/3,
  medida no PX; a xBR não muda quando o texel troca).
- Neve, outono e fogo com o chão pintado (só primavera nas capturas).
