# EP1 — plantas e sombra refeitas mirando só a mesma imagem

Estado: aberto
Destino: o que entrar vai ao [guia do desenho](../../guias/render.md).

Ensaio separado: nada em `web/src/` muda. Base fixa: `fc64485e`. Lugar: a estação OUTONO NA MATA do [mapa de testes](../../guias/medicao.md#mapa-de-testes).

## O alvo, pelo que se vê e reage

- **Na tela:** copa rendada de folhas soltas, tronco facetado, moita; cor da estação, neve, folha que cai cartão a cartão, vento e rajada, copa que some no cone do animal, planta que abre na passagem, fogo, fruto preso ao galho, árvore curvada da beira.
- **Na sombra:** mancha rendada que muda com a queda, a curva da beira e o sol. **Ela não tem vento, cor, neve, cone nem passagem.** Do que a planta faz na tela, a sombra só precisa de forma, queda e curva.

## O quadro de hoje

Pior quadro em retrato (412 × 915, sombra refeita), contado por `bench/visibilidade_censo.mjs`: 317 chamadas, 515 mil triângulos.

| parte | chamadas | triângulos |
|---|---|---|
| sombra: troncos | 37 | 72 mil |
| sombra: copas (já na forma simples) | 36 | 57 mil |
| sombra: sub-bosque e arbusto | 25 | 20 mil |
| sombra: rocha, moita da beira, chão, lobo | 26 | 31 mil |
| tela: copas (pré-passe e cor) | 36 | 79 mil |
| tela: grama (pré-passe, cor, cerda) | 44 | 143 mil |
| tela: tronco, sub-bosque, moita, rocha | 54 | 35 mil |
| tela: o resto | 59 | 78 mil |

A sombra é 35% dos triângulos e 39% das chamadas; nela, o tronco pesa mais que a copa.

## Cinco desenhos do zero

| | desenho | vértices | área pintada | chamadas | CPU |
|---|---|---|---|---|---|
| A | **Sombra com modelo próprio, assado no mundo:** tronco, moita e pedra em malha grossa (erro abaixo de ~1,5 texel), copa em poucos tufos virados para o sol, com renda e queda na textura; já no lugar e curvado, num buffer só por janela | sombra 180 → ~55 mil tri | igual ou menor | sombra 124 → ~20 | sombra −50% |
| B | **Carimbo de profundidade por árvore** (impostor visto do sol), refeito aos poucos | quase zero | ~14 milhões de texels com `gl_FragDepth` e `discard` | ~5 | remontar carimbos |
| C | **Folhagem adiada:** um passe de vértice grava material e normal, um passe de tela ilumina | tela −80 mil tri | mais banda (dois alvos) | −33 | −0,5 ms |
| D | **Flora da tela num buffer só** com tabela de instâncias | igual | igual | tela −50 | −1 a 1,5 ms |
| E | **Sombra da copa por opacidade projetada no chão**, sem mapa | quase zero | leitura a mais em todo receptor | −36 | igual |

Contra o que o [desenho](../../guias/render.md#armadilhas-do-desenho) já recusou:

- **A** não é a forma opaca (a renda fica), nem mapa menor, nem pular quadro. É o passo além da copa simples aprovada, e entra no tronco, que ninguém tinha simplificado.
- **B** é impostor (recusado na tela por perder reações, que a sombra não tem). Cai pela conta: a sombra gira com o sol, a árvore de 3 u de raio erra 1 texel a cada ~0,3°, e a área com `gl_FragDepth` perde o descarte antecipado.
- **C** troca vértice por banda, que é o ponto fraco da GPU de ladrilhos, e pede reescrever todo material. **D** só poupa CPU. **E** perde a sombra sobre tronco, bicho e outra copa.

**Escolhido: A.** Conta no aparelho, se a sombra custar pelo vértice como a copa mediu:

- GPU: `sombra-objetos` de 6,7 para ~3 ms por redesenho, ~1,8 ms por quadro (a sombra se refaz em cerca de metade), 13 a 15% do quadro;
- CPU da sombra: de ~3 para ~1,5 ms. Passa dos 20% pedidos sobre a parte das plantas.

## Critério, escrito antes de medir

- **Imagem:** a diferença na tela entre hoje e o ensaio não passa da que o operador já aprovou, medida igual: a da copa inteira para a copa simples na sombra. Vale em três datas (copa cheia, outono, inverno).
- **Trabalho:** sombra com no máximo 45% dos triângulos e dos vértices, 30% das chamadas e 110% dos fragmentos.
- **Reações:** queda, curva da beira e sol andando mudam a sombra do ensaio como a de hoje.
- **Para** se, depois de dois ajustes de forma, a imagem ou o trabalho ficar fora. Teto da sessão: 40 pontos.

## O que o ensaio mediu

Três datas com sol, todas as versões no mesmo instante e com as mesmas plantas. Imagem é a diferença média na tela (0 a 255) contra hoje; a régua é a do critério (copa inteira × copa simples).

Três versões do desenho A: **tudo** (copa em tufos, tronco, moita e pedra), **sem copa** (a copa fica como hoje) e **salgueiro** (sem copa, mais o salgueiro em tufos).

| data | versão | triângulos | vértices | chamadas | área (M texels) | imagem | régua |
|---|---|---|---|---|---|---|---|
| outono | hoje | 178 mil | 278 mil | 128 | 14,8 | – | 3,35 |
| | tudo | 62 mil | 100 mil | 48 | 16,1 | **5,89** | |
| | sem copa | 102 mil | 204 mil | 76 | 15,9 | 0,91 | |
| | salgueiro | 82 mil | 159 mil | 73 | 18,3 | 3,03 | |
| verão | hoje | 132 mil | 220 mil | 93 | 15,7 | – | 3,27 |
| | tudo | 51 mil | 83 mil | 36 | 10,3 | **6,36** | |
| | sem copa | 86 mil | 175 mil | 54 | 18,4 | 0,38 | |
| | salgueiro | 68 mil | 135 mil | 52 | 20,5 | 3,04 | |
| inverno | hoje | 132 mil | 183 mil | 127 | 12,7 | – | 2,64 |
| | tudo | 49 mil | 75 mil | 39 | 10,1 | **3,76** | |
| | sem copa | 65 mil | 119 mil | 65 | 13,8 | 0,80 | |
| | salgueiro | 64 mil | 117 mil | 62 | 13,8 | 0,88 | |

- **Contra o critério, nenhuma versão passa inteira.** "Tudo" reprova na imagem nas três datas, depois dos dois ajustes (limiar e eixo do tufo; vistas e altura do sol).
- **"Sem copa" passa na imagem no zoom normal e reprova no trabalho:** triângulos −35 a −51%, vértices −21 a −35%, chamadas −41 a −49%, área +7 a +17%. "Salgueiro" foi testada depois dos dois ajustes e também reprova no trabalho.
- **A régua é folgada para o tronco.** Tirar da sombra todo tronco, moita e pedra dá 3,3 a 3,5 no outono e no inverno, quase a régua, e só 0,52 no verão. Contra essa referência, o erro de "sem copa" é cerca de 30% da parte trocada no outono e no inverno e 64% no verão, onde ela quase não aparece.
- **Zoom perto:** inverno 1,28 (régua 2,85); **outono 2,47, acima da régua de 2,24**. A olho, lado a lado, não se vê a diferença em nenhum zoom.
- **Em movimento** (jogo, sol e vento andando, de 2 a 4 instantes): o erro não cresce, e a mudança de um instante ao outro é a mesma (outono 7,56 / 7,20 / 7,04 hoje, 7,57 / 7,20 / 7,04 no ensaio).
- **CPU da sombra, só o JavaScript, no contêiner:** "tudo" 1,7–1,9 → 0,5 ms; "sem copa" 1,5–1,8 → 0,8–1,0 ms. O ganho vem do buffer único por janela, não da malha grossa.
- **No quadro inteiro do outono,** "sem copa" tira cerca de 15% dos triângulos e 16% das chamadas quando a sombra se refaz.

## Veredito: vale em parte

**O desenho do zero não vence como um todo.** A copa simples de hoje já está perto do limite: em tufos ela muda a mancha no chão. O que sobra de ganho está no **tronco, na moita e na pedra**, que ainda entram na sombra com a malha da tela.

- **Ganho provável no aparelho, estimado e não medido:** 1,8 a 2,8 ms por redesenho da sombra, ou 0,9 a 1,4 ms por quadro (7 a 10% da GPU), e só se a sombra custar pelo vértice. A área pintada não cai; se o custo estiver nela, o ganho é zero.
- **Caminho barato:** trocar só a malha de sombra de tronco, moita e pedra dentro do mecanismo atual, como se fez com a copa simples. Malhas geradas na oficina; a curva da beira continua por `aCurva`. Leva os triângulos, não a CPU nem as chamadas.
- **Caminho inteiro:** o buffer por janela leva também a CPU e as chamadas, mas pede assar no Worker a cada janela e refazer nele fogo, cratera, árvore derrubada, esmaecer do chunk, corte pelo contorno e a assinatura do cache. Não se paga antes de provar o caminho barato.
- **Reações:** as da tela não são tocadas. Na sombra, queda, curva e sol foram mantidos.
- **O que se perde:** o detalhe fino do contorno de galho, moita e pedra na mancha; medido, não visto a olho.

**Medida que decide, no aparelho:** no TESTE DE GPU, a sombra com e sem tronco, moita e pedra. Se tirar os três poupar menos de ~2 ms dos 6,7, o caminho barato não vale o lote. Ela não foi posta no jogo.

**Sem verificar:** GPU real (o contêiner desenha por software); fogo, cratera, árvore derrubada, esmaecer do chunk, neve no chão e noite; paisagem e outros lugares; rajada e passagem isoladas (a sombra não as contém).

## Repetir o ensaio

Fora do pacote do jogo; o que geram fica em `/tmp/ep1`. Precisam de `web/` instalado e com build, e de `meshoptimizer` em `/tmp/ep1/mo` (`npm install --prefix /tmp/ep1/mo meshoptimizer`).

1. `node daemon.mjs 7001 outono &` abre o jogo na estação e espera ordens.
2. `./cena.sh 7001 outono '{"cena":{"clima":"ensolarado","mes":2,"dia":20,"hora":10}}'` põe a data e extrai as plantas.
3. `./varia.sh 7001 outono "--so ^(?!Folhas) --vistas 1 --elv 45 --lim .3"` assa, conta e compara a versão "sem copa"; para "tudo", `"--vistas 8 --tile 32 --lim .3 --sol 1 --el 11"`.
4. `./r.sh 7001 cpu.js` mede a CPU das versões carregadas; `./prova.sh 7001 outono 4` compara em movimento (antes, `assa.mjs --sai /tmp/ep1/outono/B.json`).

Peças: [daemon.mjs](ensaio/daemon.mjs) e [r.sh](ensaio/r.sh) (navegador), [cena.sh](ensaio/cena.sh) e [extrai.js](ensaio/extrai.js) (cena), [assa.mjs](ensaio/assa.mjs) (assa os modelos),
[poe.fn.js](ensaio/poe.fn.js) (põe na cena), [lib.js](ensaio/lib.js) e [cpu.js](ensaio/cpu.js) (contam e cronometram), [varia.sh](ensaio/varia.sh), [prova.sh](ensaio/prova.sh) e [compara.py](ensaio/compara.py) (comparam).
