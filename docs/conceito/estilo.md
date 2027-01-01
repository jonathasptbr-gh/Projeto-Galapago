# Estilo visual — alvo e modo Artístico

Estado: decidido-não-implementado

O visual que existe está no [guia de arte](../guias/arte.md). Aqui ficam a direção para o que ainda vai nascer (fauna, montanha, faixas frias, pele) e os cortes do modo Artístico (AC11b).

## Alvo

Low poly pintado, com luz de ilustração. É guia de direção, não molde.

- **Formas low poly legíveis:** copas em cartões de folha, samambaias facetadas, troncos e pedras chanfrados; o sombreamento entre facetas é macio, nada de vidro lapidado.
- **Chão pintado:** grama em pinceladas, variação quente/fria, manchas de terra; nem cor chapada nem granulado.
- **Luz quente de um lado**, com feixes; massas claras e escuras bem definidas.
- **Sombras macias e coloridas** (verde/azulado), nunca pretas. Quem projeta sombra do sol fica só com ela; planta baixa, flor e bicho ficam sem mancha de contato, que resta só nos cogumelos.
- **Longe nítido no tempo limpo** (decidido pelo operador): névoa da distância, bruma, névoa baixa e desfoque saem do limpo, ensolarado, nublado e ventania, em qualquer hora. A névoa é do clima (neblina, chuva, tempestade) e do pântano. Fica o véu da câmera próxima, que esconde o fim do mapa. Antes e depois em imagem, com a névoa e o desfoque separados.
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
| 7 | **Efeito discreto** | sem o efeito, sente-se falta; com ele, não se repara | folha que o vento forte leva, tronco submerso sem espuma | vento ilustrativo, som que ensurdece, câmera que sacode |
| 8 | **Uma família, muitos indivíduos** | mesma espécie, tamanhos coerentes, forma e idade variam | muda a anciã na mesma mata | cópias iguais ou versões de tamanhos sem relação |
| 9 | **O tempo passa por tudo** | conferir quatro estações, noite, chuva, neve e fogo | queda e cor por espécie | planta que só funciona na primavera |
| 10 | **A criatura e a consequência se leem** | achar a criatura em 1 segundo; o lugar dá comida, abrigo ou perigo | junco esconde, tronco vira ponte | beleza que esconde o jogo |

**Destaque se faz com cor e lugar, não com tamanho:** inseto grande e contorno foram recusados. O que já foi recusado está nas Armadilhas dos guias, e se lê antes de propor.

## Regras para o que vier

- Planta e objeto nascem dos geradores da [oficina](../../tools/flora/README.md); o material novo entra na cadeia de vento, neve, estação, oclusão e sombra de nuvem.
- Precisa funcionar de noite, na chuva, na neve, no outono, no fogo e no pântano, não só no dia de primavera, e nos dois modos, NATURAL e ARTÍSTICO.
- Sem gasto externo (imagem ou 3D) sem autorização do operador.

## O estilo dos dois modos (decidido pelo operador)

Pouca cor por cena, em manchas grandes, com silhueta limpa e a criatura saltando do fundo. Tom **vivo** por enquanto.
No Natural, só a cor e o contraste mudaram ([guia](../guias/arte.md#o-visual-do-jogo)); o Artístico tem ainda a copa em massa, a sombra simples e a água plana ([guia](../guias/render.md#modo-artístico)).

## Cortes do modo Artístico

O Artístico é o modo econômico: ~250 mil triângulos e menos de 150 chamadas por quadro. Vem depois da fila do Natural, e nada aqui muda o Natural.

**Meta** ([contrato](../../AGENTS.md#regras-do-produto)): 60 quadros no S20 FE; além da placa de vídeo, a CPU dele, hoje de 12 a 17 ms por quadro, precisa de folga.

**Hoje**, nas estações do ensaio, em 720p:

| lugar | chamadas | triângulos | contra o Natural |
|---|---|---|---|
| campo | 131 | 194 mil | igual; mapa de sombra com 1/4 dos pixels |
| mata | 248 | 388 mil | +1 chamada, +3 mil; mapa com 1/4 dos pixels; a copa pinta 7 % mais, pelo recorte |
| margem do rio, na tempestade | 124 | 229 mil | igual (sem sol, o mapa não se desenha) |

Ele ainda custa quase o mesmo que o Natural. Campo e margem já cabem na meta; a mata passa ~140 mil triângulos e ~100 chamadas.

| # | corte | por que o estilo novo aceita | ganho no campo / mata / margem |
|---|---|---|---|
| C1 | pré-passe da grama desligado (`prepasseCartoes`) | não muda a imagem, mas em 720p ele poupa pixel: só medindo no aparelho | −37 / −43 / −24 mil; −20 / −21 / −14 ch |
| C2 | pré-passe das copas desligado (`prepasseCopasT3`) | idem | −1 / −44 / −23 mil; −1 / −18 / −4 ch |
| C3 | sub-bosque e samambaia sem sombra | a sombra macia da copa cobre a deles | −6 / −6 / 0 mil; −4 / −12 / 0 ch |
| C4 | troncos sem sombra, ou só os de árvore isolada | some na mancha da copa | −4 / −38 / 0 mil; −5 / −23 / 0 ch |
| C5 | o chão não lança sombra | já quase não pesa | −2 / 0 / 0 mil; −1 / 0 / 0 ch |
| C6 | vento só no balanço do tufo, sem a onda por lâmina | a grama se lê em manchas | custo de vértice, não medido |
| C7 | metade dos cartões e tufos longe da criatura | nada esconde: a grama continua à vista | até −63 / −76 / −49 mil |
| C8 | flores miúdas num desenho só | mesma imagem | só chamadas, a contar |
| C9 | folhas no vento e respingos em poucas peças grandes, ou fora | manchas grandes no lugar de pontos | não contado |
| C10 | copa da sombra com metade dos cartões | a sombra é uma mancha macia | −1 / −12 / 0 mil |
| C12 | recorte mais justo de flora e grama fora da vista | não muda a imagem | não estimado |

- Na mata, C1 a C4 juntos deixam ~256 mil triângulos e ~174 chamadas: os triângulos ficam na linha, e faltam ~25 chamadas, do C8, do C12 ou de juntar desenhos (troncos, blocos da sombra).
- **Pedem decisão do operador:** C7 (a densidade da grama não se reduz sem ele) e C10 (muda a forma da sombra; recusado para o Natural).

**Etapas (operador, sobre o ensaio: ramo `claude/ae2-arte-plana`, `ensaio-ae2/LEIA.md`),** todas só no Artístico:

1. **formas simples** (operador, 28/12; antes, a imagem para ele aprovar): grama, junco (mais grosso), samambaia, arbusto, pássaro e animal com menos detalhe miúdo, na forma básica, arredondada e suave, de limite nítido. Chão, plantas, copas e troncos planos, com sombra de borda nítida;
2. rocha, montanha, fogo, chuva, neve e animais planos, e o contraste do lobo na neve. A água segue de cor sólida: o enfeite submerso não se desenha, e a revisão decide se o chão sob ela também sai (ela só deixa ver o fundo até 0,13 u);
3. C3 e C4, menos arbusto de fruto e animal, e C7: metade dos tufos. C1 e C2 só com ganho no aparelho. Copas mais unificadas (operador): painéis maiores e mais desenhados, sem volume pesado de detalhe;
4. imagem em 540 com contorno e a câmera presa à grade dela;
5. juntar desenhos até menos de 150 chamadas.

**Tem de continuar visível:** frutos comestíveis (pela cor e pelo lugar), água de beber, predador e presa, fogo, a criatura com contraste no chão, plantas de elemento, e chuva e neve, que mudam o mundo. **Arbusto de fruto, criatura, predador e presa ficam inteiros e com sombra** (vale sobre o C3).
