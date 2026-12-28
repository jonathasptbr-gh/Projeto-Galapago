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

## Princípios

Valem para tudo o que nasce, do agente ou do operador. Se um falha, a peça não está pronta.

| # | princípio | como conferir | exemplo do jogo | erro que evita |
|---|---|---|---|---|
| 1 | **Tudo tem causa** | dizer em uma frase por que está ali | a cachoeira cai de uma laje; o rio corre no fundo do vale | água, pedra ou flor que surge do nada |
| 2 | **Nasce do lugar, não pousa nele** | base enterrada, mesma rocha do chão | na montanha, a rocha grande é a parede que sobressai | esfera solta, planta flutuando |
| 3 | **O lugar escolhe a planta** | sombra, umidade, altura e frio decidem | junco só em água lenta | samambaia no campo ao sol |
| 4 | **Zonas, não sorteio por igual** | a tela tem cheio, vazio e borda | moitas em touceiras, urze em manchas | pontilhado uniforme |
| 5 | **Cheio de perto, legível de longe** | chão coberto; três massas de valor na tela | gramado cheio com copa clara e sombra funda | chão nu ou tudo no mesmo verde |
| 6 | **Reage a ela, e volta** | cada elemento novo tem ao menos uma reação | capim que abre, pedra empurrada, bicho que foge | cenário de papelão |
| 7 | **Efeito discreto** | sem o efeito, sente-se falta; com ele, não se repara | vento como névoa, tronco submerso sem espuma | vento ilustrativo, som que ensurdece, câmera que sacode |
| 8 | **Uma família, muitos indivíduos** | mesma espécie, tamanhos coerentes, forma e idade variam | muda a anciã na mesma mata | cópias iguais ou versões de tamanhos sem relação |
| 9 | **O tempo passa por tudo** | conferir quatro estações, noite, chuva, neve e fogo | queda e cor por espécie | planta que só funciona na primavera |
| 10 | **A criatura e a consequência se leem** | achar a criatura em 1 segundo; o lugar dá comida, abrigo ou perigo | junco esconde, tronco vira ponte | beleza que esconde o jogo |

**Destaque se faz com cor e lugar, não com tamanho:** inseto grande e contorno foram recusados. O que já foi recusado está nas Armadilhas dos guias, e se lê antes de propor.

## Regras para o que vier

- Planta e objeto nascem dos geradores da [oficina](../../tools/flora/README.md); o material novo entra na cadeia de vento, neve, estação, oclusão e sombra de nuvem.
- Precisa funcionar de noite, na chuva, na neve, no outono, no fogo e no pântano, não só no dia de primavera, e entrar nos perfis ALTA, MÉDIA e BAIXA.
- Sem gasto externo (imagem ou 3D) sem autorização do operador.

## Estilo novo (decidido pelo operador)

Pouca cor por cena, em manchas grandes, com silhueta limpa e a criatura saltando do fundo. Tom **vivo** por enquanto. A receita do ensaio (valores e imagens) vai no pedido de cada sessão; é ponto de partida, não código do jogo.

- **Natural (CR1): só a cor e o contraste.** Copas e sombra ficam como estão, com o mapa em 4096.
- **Artístico (AE1): o pacote inteiro, no lugar da pintura de hoje:** a cor, as copas em massa (topo claro, base escura, folha quase lisa) e a sombra simples, com mapa menor.
- **Vale em todo estado:** quatro estações, chuva, neve, noite, fogo e pântano, com ajuste próprio onde o tom não serve. No ensaio, a chuva de outono achatou tudo, água e junco destoaram e a grama tinha um tom fixo, que no jogo segue a estação.

## Cortes do modo Artístico

Vêm depois do estilo novo (AE1), que troca a [pintura](../guias/render.md#estilo-artístico).
Ela desenha 1/9 dos pixels; sem ela, a conta e a coluna "por que a pintura esconde" se refazem ao abrir o item.
O Artístico é o modo econômico: ~250 mil triângulos e menos de 150 chamadas por quadro. Vem depois da fila do Natural, e nada aqui muda o Natural.

**Meta** ([contrato](../../AGENTS.md#regras-do-produto)): 60 quadros no S20 FE; além da placa de vídeo, a CPU dele, hoje de 12 a 17 ms por quadro, precisa de folga.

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
| C12 | recorte mais justo de flora e grama fora da vista | longe, a câmera é ortográfica: não há LOD por distância | não estimado |

- **C1 a C5** não mudam forma e bastam no campo. Na mata faltam o C7 (triângulos) e o C8 (chamadas). No rio, os triângulos só chegam à meta com o C10, e ainda sobram ~25 chamadas: juntar desenhos (troncos, blocos da sombra) ou o C12.
- **Pedem decisão do operador:** C7 (a densidade da grama não se reduz sem ele), C10 (muda a forma da sombra; recusado para o Natural). O C11 já foi aprovado, só no Artístico, com o estilo novo.

**Tem de continuar visível:** frutos comestíveis em destaque, água de beber, predador e presa, fogo, a criatura com contraste no chão, e chuva e neve, que mudam a sobrevivência. **Arbusto de fruto, criatura, predador e presa ficam inteiros e com sombra** (vale sobre o C3).

**Fraco na pintura de hoje, a não repetir no estilo novo:**

- a grama do campo é um mosaico de dois verdes;
- as flores laranja do rio ficam castanhas;
- a chuva some na mancha;
- a margem rasa do rio sai verde-amarelada;
- predador e presa não têm a proteção de contorno que a criatura tem.
