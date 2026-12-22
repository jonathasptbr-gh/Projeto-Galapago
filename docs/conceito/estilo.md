# Estilo visual — alvo e modo Artístico

Estado: decidido-não-implementado

O visual que existe está no [guia de arte](../guias/arte.md). Aqui ficam a direção para o que ainda vai nascer (fauna, montanha, faixas frias, pele) e os cortes do modo Artístico (AC11b).

## Alvo

Low poly pintado, com luz de ilustração. É guia de direção, não molde.

- **Formas low poly legíveis:** copas em cartões de folha, samambaias facetadas, troncos e pedras chanfrados; o sombreamento entre facetas é macio, nada de vidro lapidado.
- **Chão pintado:** grama em pinceladas, variação quente/fria, manchas de terra; nem cor chapada nem granulado.
- **Luz quente de um lado**, com feixes e bruma leve; massas claras e escuras bem definidas.
- **Sombras macias e coloridas** (verde/azulado), nunca pretas. Quem projeta sombra do sol fica só com ela; planta baixa, flor e bicho ficam sem mancha de contato, que resta só nos cogumelos.
- **Tilt-shift leve**, quase imperceptível, só nas bordas da tela e mais fraco em retrato.
- **Acentos pontuais:** flores em tufos, pedras soltas, troncos com musgo.
- **Descartado:** contorno e luz em faixas de desenho animado (no Natural), iluminação global fiel, textura pintada à mão nos objetos, mundo curvo.

## Regras para o que vier

- Planta e objeto nascem dos geradores da [oficina](../../tools/flora/README.md); o material novo entra na cadeia de vento, neve, estação, oclusão e sombra de nuvem.
- Precisa funcionar de noite, na chuva, na neve, no outono, no fogo e no pântano, não só no dia de primavera, e entrar nos perfis ALTA, MÉDIA e BAIXA.
- Sem gasto externo (imagem ou 3D) sem autorização do operador.

## Cortes do modo Artístico

A [pintura](../guias/render.md#opção-de-imagem) já existe atrás do MODO; faltam os cortes. O Artístico é o modo econômico: ~250 mil triângulos e menos de 150 chamadas por quadro. Vem depois da fila do Natural, e nada aqui muda o Natural.

Referências do operador: [a pintura que ele quer](../estudos/artistico/referencia/pintura-referencia.jpg) e [a primeira versão no aparelho](../estudos/artistico/referencia/pintura-0.1.61-aparelho.jpg), que ele achou verde demais e sem contorno.

Ganho em mil triângulos e em chamadas (ch), no campo / mata / rio, contado antes das últimas otimizações (recontar ao abrir o item). Total da conta: 385 / 438 / 610 mil e 192 / 235 / 276 ch; com C1 a C5: 244 / 283 / 404 mil e 129 / 150 / 186 ch.

| # | corte | por que a pintura esconde | ganho |
|---|---|---|---|
| C1 | pré-passe da grama desligado (`prepasseCartoes`) | ele poupa pixel, e o alvo tem 1/9 dos pixels | −45 / −36 / −80 mil; −14 / −12 / −21 ch |
| C2 | pré-passe das copas desligado (`prepasseCopasT3`) | idem | −23 / −23 / −34 mil; −9 / −16 / −20 ch |
| C3 | sub-bosque e samambaia sem sombra | a sombra da copa cobre a deles | −18 / −23 / −17 mil; −14 / −19 / −14 ch |
| C4 | troncos sem sombra, ou só os de árvore isolada | some na mancha da copa | −34 / −50 / −55 mil; −16 / −27 / −25 ch |
| C5 | o chão não lança sombra | o relevo se lê pelos tons | −20 / −23 / −20 mil; −10 / −11 / −10 ch |
| C6 | vento só no balanço do tufo, sem a onda por lâmina | a mancha chapa as lâminas | custo de vértice, não medido |
| C7 | metade dos cartões e tufos longe da criatura | a grama vira 2–3 manchas | ~−50 / −43 / −88 mil |
| C8 | flores miúdas num desenho só | viram pontos | −7 / −10 / −12 ch |
| C9 | folhas no vento e respingos em poucas pinceladas grandes, ou fora | somem na mancha | não contado |
| C10 | copa da sombra com metade dos cartões | a sombra é uma mancha só | ~−30 / −56 / −65 mil |
| C11 | mapa de sombra menor | a borda da sombra fica no texel de 1/3 | só pixel |
| C12 | recorte mais justo de flora e grama fora da vista | a câmera é ortográfica, não há LOD por distância | não estimado |

- **C1 a C5** não mudam forma e bastam no campo. Na mata faltam o C7 (triângulos) e o C8 (chamadas). No rio, os triângulos só chegam à meta com o C10, e ainda sobram ~25 chamadas: juntar desenhos (troncos, blocos da sombra) ou o C12.
- **Pedem decisão do operador:** C7 (a densidade da grama não se reduz sem ele), C10 (muda a forma da sombra; recusado para o Natural) e C11 (o mapa menor também foi recusado no Natural).

**Tem de continuar visível:** frutos comestíveis em destaque, água de beber, predador e presa, fogo, a criatura com contraste no chão, e chuva e neve, que mudam a sobrevivência. **Arbusto de fruto, criatura, predador e presa ficam inteiros e com sombra** (vale sobre o C3).

**Fraco na pintura de hoje, a corrigir junto:**

- a grama do campo é um mosaico de dois verdes;
- as flores laranja do rio ficam castanhas;
- a chuva some na mancha;
- a margem rasa do rio sai verde-amarelada;
- predador e presa não têm a proteção de contorno que a criatura tem.
