# Força do corpo

O que um animal empurra, derruba, atira e não move, sem elemento (operador). É capacidade dele, nos dados; hoje só o bisão a tem. O golpe em si está nos [golpes](golpes.md); o lobo, que agarra, também.

Arquivos: `sim/empurrao.ts`, `sim/peso_sentido.ts`, `sim/peso_cortada.ts`, `sim/corpo_forca.ts`

Os números são as medidas `empurra`, `firma` e `sobe_no_baixo` do animal, em [`corpos.json`](fauna.md#o-corpo-de-cada-animal), e o bloco dele em [`golpes.json`](golpes.md#regra-e-dados).

O `Corpo` faz o passo de sempre e então pergunta a `MundoQueCede` o que há na frente; quem responde é o sistema dos [troncos](golpes.md#tronco-que-se-arrasta) e o do [corte](arvores.md#corte-e-queda). Sem `empurra`, nada disso roda.

## O que sai da frente

- **Todo tronco caído,** do antigo ao recente com raiz e copa e o da árvore cortada. Ele encosta a testa baixa (`encosta_m`, `meia_m`) ou o corpo; pelo meio, o tronco vai inteiro; pela ponta, gira e pesa [menos](#o-peso-sentido) ([`empurrao.ts`](../../web/src/sim/empurrao.ts)).
- **A [pedra solta](pedras.md)** de `pedra_kg`: arrasta a chata e rola a redonda, reto para a frente enquanto ela está na largura da testa (`reta`).
- **O peso sai do tamanho:** a madeira seca pesa `KG_M3` por metro cúbico, e a verde, com a raiz e a copa, bem mais. O da cortada é o da grossura no corte e o da [espécie](#o-peso-sentido). `meio_kg` é o que tira metade do passo, andando e correndo; `minimo`, o que sempre lhe resta.
- **Nada atravessa nada:** árvore, pedra alta, outro tronco, paredão e borda da janela o barram. Barrado de um jeito, ainda vai sem virar ou só gira; sem saída, prende (`PRENDE_S`), e o bisão o contorna ou passa por cima. Afastando-se, ele se solta.
- **Fica onde parou,** até o jogo fechar (a cortada, também no save): escorrega um pouco, assenta no chão dali e volta a ser obstáculo, ponte e abrigo.
- **A copa da cortada** cede ao corpo; o miolo dela barra no que está no caminho. Na água, boia. Enquanto anda, está fora das listas da janela, que só mudam ao soltar e ao parar.
- **No chão irregular, o antigo nasce em parte enterrado** e aflora no toque (`AFLORA_S`): mais devagar, parecia andar sozinho, longe da testa.
- **A copa segue nos galhos:** a recente anda e fica com a ponta erguida como estava, até `GALHOS`.
- **Da recente** ficam a cova e a terra, sem o capim do torrão, que some da grama (`arrancar`, pelos pés de `pesDaTouceira`). Da cortada fica o toco, e o pé dela desce dele.

**Conferir:** testes `forca_bisao`, `cortada_levada`, `sistema_troncos` e `caida_tronco_copa` (o capim do torrão).

## O peso sentido

O que é comprido pesa pelo ponto em que se pega, com a outra ponta no chão ([`peso_sentido.ts`](../../web/src/sim/peso_sentido.ts), operador): no centro de massa, tudo; nas pontas, perto da metade, e as duas somam o todo. É uma conta só, para a boca do lobo, o empurrão e a cabeçada do bisão. A pedra pesa inteira.

- **O centro de massa** sai do fuste desenhado (`centroDoTronco`): a ponta grossa pesa mais que a fina; a copa o puxa para ela, e as raízes, para o pé.
- **A árvore cortada** ([`peso_cortada.ts`](../../web/src/sim/peso_cortada.ts)): o raio do tronco no corte, a madeira verde da espécie e o que a copa pesa em partes do tronco (`peso`, em `corte.json`). Queimada, é só o tronco, mais leve.
- **Num mapa comum** o lobo leva duas em dez, as de até uns 3 m; arrasta três ou quatro em dez, até uns 5 m; as outras só puxa.
- **Na cabeçada,** é a velocidade do ponto batido que sai dessa conta; a coisa anda e gira o que lhe cabe.

**Conferir:** teste `peso_sentido`.

## O que cai e o que o para

- **Árvore pequena,** correndo: tronco de até `raio_m` de raio na altura do corte **e** até `alto_m` de altura. Cai com a [queda](arvores.md#corte-e-queda) de sempre, mais depressa e para o lado (`LEVADA`), e ele perde o passo por um instante (`resta`). Andando, não cai, mesmo logo depois de correr.
- **Árvore grande, rocha presa no chão e tudo o que não cede:** correndo, ele bate de frente e para. A câmera treme; a árvore balança `abala` vezes o esbarrão do lobo, e o caminho acaba.
- **Mais baixo que as pernas** (`contato.passaPorCima`): ele sobe, e o corpo acompanha (`sobreOBaixo`), contando do fundo: quem nada não sobe na pedra submersa.

**Conferir:** ⚙ › TELEPORTE › **MATA**, correndo com o bisão; teste `forca_bisao`.

## Cabeçada e patas firmes

- **Um toque:** recolhe, baixa a testa e investe. Com alvo no leque, no preparo ele anda até a testa (`testa_m`) encostar, a até `chega_m_s`, ou recua se está perto demais. Chega `CHEGA_S` antes do golpe, porque o desenho vem um quadro atrás.
- **De lado ou de costas** para o alvo, primeiro se vira. Na ponte ele bate sem andar. **Correndo,** ele não para: segue, e acerta o que a testa tocar.
- **Só sai do lugar o que a testa toca** (`arremessa`): o bicho cai e capota, e o tronco e a pedra andam pelo peso contra `kg`, os do bisão, desde o quadro do golpe. O que ela não alcança, ou o que tem algo no meio, não se move.
- **A testa segue o chão da frente** (`testa` e `baixo`, na [forma](../../web/src/corpos/forma.ts)): na descida ela baixa até ele, na subida ergue, na cabeçada e empurrando.
- **Correndo,** ele também derruba o bicho em que esbarra.
- **Dois toques, parado:** as patas se firmam por `firma.dura_s`. Nenhum golpe o empurra (`levarGolpe`, que hoje ninguém usa); só a árvore que tomba em cima dele o tira dali. Andar as solta. Firme, ele não golpeia. **Andando,** é o pulo baixo de sempre.
- **Toques metralhados** não golpeiam: na pausa do pulo, o toque é recusado.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **BICHOS, TRONCO, ÁRVORES E PEDRAS PARA OS GOLPES**, com o bisão; testes `forca_bisao` e `bisao`.

## Trocar

- **Outro animal com força:** os blocos `empurra` e `firma` nas medidas dele, e a `postura` e o `golpe` na peça do desenho.
- **O que é pequeno:** `derruba` em `corpos.json`.
- **Outra coisa que cede:** uma lista a mais em `troncos.empurrar`, com a vara dela.

**Conferir:** `forca_bisao` e `pnpm exec tsc --noEmit`.

**Armadilhas:**

- No caminho traçado e andando, a testa não o barra: com ela, ele travava entre duas árvores. Quem dá a volta é o contorno.
- O colisor da árvore é mais largo que o tronco dela: para a testa vale o tronco (`arvore`), senão ele para no ar.
