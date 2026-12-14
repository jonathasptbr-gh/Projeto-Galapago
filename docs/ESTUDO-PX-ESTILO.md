# Estudo PX — estilo de imagem (pixelado × pintura)

> Estudo pedido pelo operador em 2026-12-14: dois estilos de imagem e o quanto
> aliviam o desempenho. Base: o [RV-D](revisao/RV-D-desempenho.md) (o jogo é
> limitado pela GPU, por pixel). **Decidido em 2026-12-14** ([abaixo](#decisão-do-operador)):
> virou a opção **IMAGEM** das configurações (Normal, Pixel 1/3, Automática);
> o parâmetro `?estilo=` e as variantes descartadas saíram do código. As
> tabelas abaixo são o registro do estudo, com os links que existiam nele.

## O que foi testado

| link | o que faz |
|---|---|
| `?estilo=pixel3` | cena num alvo de **1/3** da resolução do perfil (260×563 num celular de 390×844 CSS na ALTA), ampliada sem suavização |
| `?estilo=pixel4` | o mesmo em **1/4** (195×422) |
| `?estilo=pintura` | cena em **1/2** + Kuwahara **generalizado** (8 setores, pesos polinomiais) sobre a imagem menor, ampliada com suavização |
| `?estilo=pinturaleve` | cena em 1/2 + Kuwahara **clássico** (4 quadrantes 3×3), a alternativa barata |
| `?estilo=meia` | controle: só a resolução 1/2, sem filtro |
| `&paleta=1` | cor quantizada (6 níveis por canal) com pontilhado Bayer 4×4 preso ao mundo |
| `&alfa=a2c` / `&alfa=0.5` | recorte por alfa: alpha-to-coverage (com MSAA 4× no alvo pequeno) ou outro limiar |
| `&trava=0` | solta a câmera da grade de texels (só para comparar a cintilação) |

Tudo combina com `?perf=1`. O HUD é HTML e continua nítido em todos. Sem
`?estilo=` o quadro é o mesmo de antes do protótipo: conferido pela soma de
todos os bytes da tela em três quadros, contra o build anterior.

**Pós revisto por estilo:** no pixelado sai o FXAA e o tilt-shift (desfoque
sobre pixel vira borrão); os feixes ficam, no passe em meia resolução do alvo
pequeno (1/6–1/8 da tela, de graça), e o passe final lê o centro de cada
texel, então névoa, bruma e feixes também ficam em blocos. Na pintura sai o
FXAA (o filtro já assenta as bordas); tilt-shift e feixes ficam.

**Cintilação ("pixel crawl"):** a câmera é **travada na grade de texels** —
anda só de texel em texel no desenho, e o resto volta como deslocamento da
imagem final em pixels da tela, então o movimento continua liso.

## Custo medido

SwiftShader (GPU por software) no contêiner, semente 42, ALTA, 390×844 CSS,
lobo parado, relógio de jogo fixo em 1/60 s por quadro. **Números relativos**
(tempo de quadro com espera da GPU ÷ o atual na mesma cena); o FPS real é o
do aparelho, pelo `?perf=1`.

| variante | alvo | campo | mata | rio | noite | chuva |
|---|---|---:|---:|---:|---:|---:|
| atual | 780×1688 | 100% | 100% | 100% | 100% | 100% |
| pixel3 | 260×563 | **41%** | 54% | 49% | 41% | 42% |
| pixel4 | 195×422 | **41%** | 51% | 47% | 37% | 38% |
| meia (controle) | 390×844 | 51% | 61% | 57% | 51% | 52% |
| pinturaleve | 390×844 | 57% | 69% | 62% | 56% | 57% |
| pintura (generalizado) | 390×844 | 107% | 111% | 100% | 111% | 99% |
| pixel4 + paleta | 195×422 | 38% | — | — | 37% | 39% |
| pixel4 + alpha-to-coverage | 195×422 | 41% | — | — | 40% | 41% |
| pixel3 + limiar 0,5 | 260×563 | 42% | — | — | 41% | 42% |

### Quanto do ganho sobra

Baixar a resolução só corta o trabalho **por pixel**. O mapa de sombra
(4096² na ALTA), as ~270–370 chamadas e os ~0,75–0,93 M triângulos ficam
iguais em qualquer estilo. Medido (o mesmo quadro com e sem redesenhar a
sombra, e a extrapolação do pixel4, que já tem 1/16 dos pixels):

| cena | sombra | resto fixo (vértices, chamadas, JS) | por pixel | teto do ganho |
|---|---:|---:|---:|---:|
| campo | 14% | 23% | 63% | ~63% |
| mata | 35% | 13% | 52% | ~52% |
| rio | 29% | 15% | 57% | ~57% |
| noite | 15% | 18% | 67% | ~67% |

Ou seja: **o pixel 1/3 já leva quase todo o ganho possível** e o 1/4 quase
não acrescenta (41% × 41% no campo). Na mata, um terço do quadro é a sombra
da copa T3, que nenhum estilo toca. A sombra de copa mais simples já
decidida (forma opaca, mapa 2048, a cada 2 quadros) soma com qualquer
estilo; com pixel, um mapa ainda menor passaria despercebido.

**Ressalva:** no SwiftShader o trabalho de vértice pesa mais que numa GPU de
celular, e um filtro cheio de contas (o Kuwahara) também. No aparelho o
ganho do pixel deve ser maior que o medido aqui (o RV-D viu −46 a −57% só com
DPR 2→1) e a diferença entre as duas pinturas pode encolher.

## Problemas visuais

Imagens em [`estudos/px/`](estudos/px/): cada cena em ATUAL × PIXEL 1/3 ×
PIXEL 1/4 × PINTURA × PINTURA LEVE, com o recorte ampliado (quadro vermelho)
embaixo — [campo com salgueiro](estudos/px/campo.jpg),
[mata](estudos/px/mata.jpg), [rio](estudos/px/rio.jpg),
[noite](estudos/px/noite.jpg), [chuva](estudos/px/chuva.jpg),
[variações do pixel](estudos/px/variacoes-pixel.jpg) e
[cintilação](estudos/px/cintilacao.jpg).

- **Grama (pixel):** as pinceladas viram **granulado** de 1 texel — o
  contrário do "chão pintado, não granulado" do [alvo](conceito/estilo.md).
  Fica com cara de pixel art, mas de outro jogo. A massa clara/escura das
  sombras se mantém.
- **Salgueiro e copas (pixel):** a 1/3 os galhos pendentes viram tracejados
  ainda legíveis; a 1/4 somem em manchas. Copas T3 ficam boas (folhas grandes).
- **Água:** bonita nos dois estilos; no pixel as linhas da correnteza viram
  degraus limpos. **Alpha-to-coverage estraga a água** (a cópia do fundo com
  MSAA sai errada: o rio fica azul opaco) — descartado.
- **Noite:** sem perda grave; o lobo continua legível. No pixel o escuro
  ganha ruído de grama.
- **Chuva:** no pixel os riscos de chuva viram tracejados finos; na pintura o
  filtro **apaga a chuva** (traço fino é exatamente o que o Kuwahara alisa).
- **Pintura:** some o detalhe da grama e do salgueiro (vira mancha de cor),
  bordas ficam limpas; parece desfoque mais do que pincelada nesta escala da
  câmera. A versão leve fica quase igual à generalizada aqui.
- **Paleta:** 6 níveis com pontilhado é pesado demais (xadrez visível); só
  valeria com paleta escolhida à mão.
- **Limiar do recorte:** 0,5 no lugar de 0,3 não mudou a cintilação nem o custo;
  só afina a grama.

### Cintilação medida

Câmera andando 0,37 texel por quadro no campo, alvo pixel4, diferença média
de brilho entre quadros seguidos depois de alinhar o deslocamento inteiro
(0–255), e a fração de texels que trocam de cor (> 24):

| | mudança média | texels trocando |
|---|---:|---:|
| câmera **solta** | 7,5 | 8,2% |
| câmera **travada na grade** | 0,40 | 0,1% |
| travada + alpha-to-coverage | 0,69 | 0,2% |
| travada + limiar 0,5 | 0,40 | 0,1% |
| câmera parada (só o vento) | 0,21 | 0,1% |

A trava **resolve a cintilação ao andar** (o que sobra é o vento). Não
cobre o **giro** da câmera automática nem o **zoom** da pinça: aí a grade
muda e a grama ferve por alguns quadros. Para um estilo pixel definitivo, a
câmera precisaria girar em passos (ou só com a imagem parada) e o zoom em
degraus inteiros.

## Recomendação

1. **Pintura generalizada: não.** No contêiner custa mais que o atual. Se a
   pintura for o caminho, é a **leve** (−31 a −44%), e mais por desempenho
   que por estilo: nesta distância da câmera ela parece desfoque.
2. **Pixel 1/3 é o melhor custo:** −46 a −59% e já perto do teto; o 1/4 não
   paga a perda do salgueiro e da grama. Exige trava da câmera (feita),
   giro/zoom em degraus (não feito) e aceitar a grama granulada — uma
   **mudança de direção de arte**, não um ajuste.
3. **Só pelo desempenho**, sem mudar o estilo, a medida equivalente é a
   resolução 1/2 com suavização (`meia`, −39 a −49%) — é o que uma qualidade
   automática ou um DPR menor já dariam, e o que o operador decidir para o
   estilo pode vir por cima.

## Decisão do operador

**2026-12-14:** a imagem vira uma **opção nas configurações** (botão IMAGEM,
abaixo de QUALIDADE; descrita no [guia web](guias/web.md#opção-de-imagem)),
com Normal de padrão:

- **Normal** — o quadro de sempre (sem gancho no `Pipeline`);
- **Pixel 1/3** — o `pixel3` deste estudo, com a trava na grade e, agora,
  giro e zoom em degraus (abaixo);
- **Automática** — o D-L2 do RV-D: teto do DPR no da tela e escala de render
  em degraus até a meia resolução suavizada (a `meia` deste estudo) quando o
  FPS médio fica abaixo de ~45; opcional, desligada por padrão.

Saíram do código o `?estilo=`, a pintura, a pintura leve, o pixel 1/4, a
paleta, o recorte por alfa e a trava como parâmetro. Captura das três
opções no jogo (semente 42, ALTA, 390×844):
[opções](estudos/px/opcoes.jpg).

### Giro e zoom em degraus (Pixel 1/3)

A câmera que desenha o alvo pequeno anda em degraus — giro de 1,5°,
inclinação de 1°, altura da vista de 10%, com histerese de ¾ de degrau —
e a posição continua travada na grade de texels. O passe final leva o alvo
até a câmera de verdade por uma afim (o alvo tem 6% de folga em volta para
ela não ler fora dele nos cantos), então na tela o giro e o zoom continuam
lisos e os texels só trocam de conteúdo no degrau.

Medido num banco de prova determinístico (o `Pipeline` e a câmera do jogo,
cena fixa com 6000 lâminas de grama recortadas por alfa e caixas; 390×844,
DPR 2): diferença média de brilho entre quadros seguidos, depois de alinhar
o anterior pela afim do chão (0–255), e a fração de pixels que trocam (> 24).
Giro a 0,6° por quadro (36°/s, o ritmo da câmera automática), zoom de 1% por
quadro (a pinça), andar a 0,37 texel por quadro.

| | giro | zoom | andar |
|---|---:|---:|---:|
| Normal (referência: o que a própria vista muda) | 5,4 · 3,8% | 5,2 · 3,8% | 3,8 · 1,6% |
| Pixel do estudo (só a trava) | 11,6 · 15,3% | 11,4 · 14,8% | 2,5 · 3,2% |
| Pixel 1/3 com degraus | **6,8 · 9,0%** | **4,7 · 6,0%** | 2,6 · 3,1% |

No giro, a grama só "ferve" no quadro do degrau (≈ 11,9, como antes) e nos
outros fica em ~3 (a reamostragem dos blocos), contra ~11,6 em todo quadro
antes; no zoom, picos de 8–12 nos degraus e ~2,5 entre eles. Andar não
mudou. O que o jogador sente: girando, a grama pisca uma vez a cada 1,5° em
vez de todo quadro (à velocidade da câmera automática, ~24 vezes por segundo
em vez de 60; no fim do giro, que desacelera, bem menos); na pinça, um
pisco a cada ~10% de zoom. Entre os degraus a imagem gira e escala inteira,
como uma pixel art ampliada: os blocos ficam um pouco desiguais (até 10% maiores
no meio de um degrau de zoom). Coisas altas (copas) podem "balançar" até ~1–2
texels entre um degrau e outro do giro, porque a afim é exata só no chão do
foco. Normal: sem nenhuma mudança (mesma soma de bytes que o build anterior
nos três quadros do banco de prova).

**Não medido:** o custo do Pixel 1/3 com a folga de 6% (estimado: 2–3 pontos
acima dos 41–54% da tabela de custo) e a cintilação no jogo de verdade (o
vento soma ~0,2 em qualquer opção).
