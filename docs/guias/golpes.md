# Golpes do corpo

O que cada animal faz sem elemento: o golpe de um toque, o da corrida e o do bote. Acertam bicho, tronco caído e [pedra solta](pedras.md). Ninguém morre (operador). O que o bisão empurra e derruba está na [força](forca.md); o que falta, nas [habilidades](../conceito/habilidades.md#primeiros-animais); o gesto, na [criatura](criatura.md#toque-tiro-e-bote).

## Regra e dados

Arquivos: `sim/golpes.ts`, `sistemas/golpes.ts`, `corpos/mordida_lobo.ts`

Dados: `golpes.json`

[`golpes.json`](../../dados/golpes.json) diz, por animal, alcance, leque, força, preparo, pausa, o que o golpe atinge e o que faz; a [regra](../../web/src/sim/golpes.ts) só lê os números, sem perguntar qual é o animal.

O [sistema](../../web/src/sistemas/golpes.ts) põe no quadro onde ela e a boca estão e quem está perto: [bichos](#o-bicho-que-leva-o-golpe), [troncos](#tronco-que-se-arrasta) e [pedras](pedras.md).
Alvo é quem cumpre `AlvoDeGolpe` (`sim/alvos.ts`).

- **Um toque golpeia:** no que está a até `mira_m` do ponto tocado; sem nada ali, no mais perto à frente, dentro do leque. Ela se vira para ele, sem largar o caminho. Só anda até a pedra e o que não leva andando; o bisão investe até a testa encostar. Sem nada ao alcance, morde o ar.
- **Alcança só o mesmo chão:** nem por cima ou por baixo do paredão (o barranco até `DEGRAU_M` não barra, nem a ladeira que se anda, até `LADEIRA_M` de desnível), nem por trás de árvore ou pedra alta (`BOCA_PASSA_M`). Vale para os três golpes.
- **Com algo na boca,** outro toque solta, fora dela (nela é o [elemento](elemento.md#o-toque-nela)). Golpe levado, troca de animal e TELEPORTE também soltam. Ela não come nem derruba ninguém enquanto segura, nem come no meio da mordida.
- **O peso** (`carrega`, em partes do peso dela, o `kg` de `corpos.json`): até `livre` ela corre e pula, pouco mais devagar; acima disso só anda (a corrida acaba), vira devagar e não pula nem sozinha; acima de `leva` (20 kg no lobo, operador), [arrasta de costas](#o-que-se-arrasta-de-costas); acima de `maximo`, [puxa sem levar](#o-pesado-demais).
- **Lobo:** um toque morde e segura; o bote derruba quem está no salto e no pouso, e o vento dele ([elemento](elemento.md)) só espanta os bichos no pouso.
- **Anuaf:** um toque o [camufla](percepcao.md#camuflagem), sem procurar ninguém; correndo, rola e derruba quem está na frente, com menos força que o lobo. O lobo, correndo, não derruba: [desvia](desvio.md) (operador).
- **Bisão:** a [cabeçada](forca.md#cabeçada-e-patas-firmes) joga o que a testa toca, e correndo ele derruba.
- **Cobra e garça** ainda não golpeiam: o toque não faz nada.
- **O tiro** não se usa no jogo comum: volta ao toque por ⚙ › MEDIÇÃO E TESTES › **TOQUE**, até os elementos.

**Golpe novo:**

1. O bloco do animal em `golpes.json`: `toque`, `corrida` e `bote`, cada um só se ele tiver. Mesma forma, outros números: acaba aqui.
2. A pose, com o nome de `toque.pose`, na peça do animal (`corpos/`), lida de `corpo.golpes.pose` e somada ao andar. Se ele segura, a peça diz onde fica a boca (`Ator.boca`).
3. Efeito que não é segurar nem derrubar: um valor novo em `faz`, resolvido em `Golpes.acertar`, e o que o alvo sofre, em `AlvoDeGolpe`. Sem alvo (`GestoDoToque`), o golpe só avisa, e outro sistema faz.
4. Alvo de outro tipo: uma lista a mais em `cada`, no sistema.
5. Testes em várias sementes, como em `golpes.test.ts`.

**Conferir:** ⚙ › MEDIÇÃO E TESTES › **BICHOS, TRONCO, ÁRVORES E PEDRAS PARA OS GOLPES**. Testes `golpes` e `sistema_golpes`.

## O bicho que leva o golpe

Arquivos: `sim/golpeado.ts`, `tombo_view.ts`

Cai, fica `zonzo_s` no chão, levanta e foge, igual para todos ([`golpeado.ts`](../../web/src/sim/golpeado.ts)); para onde foge é da espécie (`foge`).

- **Não atravessa nada:** árvore, pedra, tronco e parede o param. O da terra não cai na água; o peixe não sai dela. Solto dentro de uma parede, parte de onde ela está. Com água ou parede entre ele e a toca, muda a toca para onde está.
- **Rato** foge para a toca, **pássaro** voa, **sapo** vai para a água, **esquilo** sobe na árvore. **Peixe** escorrega da boca: leva o empurrão e nada para longe.
- **Só são soprados,** por pequenos demais para se ver cair: insetos, cigarra, borboleta, libélula e vagalume.
- **O jogado capota** uma volta e meia no rumo em que vai, para de patas para cima, esperneia e balança; rola de volta, cambaleia e só então foge. O que só foi pego e solto deita de lado. Tem de se ler na câmera comum, sem aumentar o bicho nem efeito de desenho animado (operador).
- **No capim,** o pulo passa por cima dele (`JOGA_ALTO`), o caído fica sobre o amassado (`sobre`) e abre o mato em volta (`camaDe`, na [passagem](clima.md#passagem-na-vegetação)): mais baixo, o rato sumia.
- **Onde bate,** saltam lâminas e um pouco de pó; na água, gotas (`tombo` em `golpes.json`, `sortearTombo` em `sim/baque.ts`, [no ar](clima.md#vento-visível)).
- **O pássaro** se desenha no alto do capim; na boca, a altura conta do chão (`daBoca`).

**Conferir:** testes `golpes` e `tombo`.

## Tronco que se arrasta

Arquivos: `sim/tronco_levado.ts`, `sim/reboque.ts`, `sistemas/troncos.ts`, `troncos_view.ts`

O tronco [antigo](flora.md#árvores-caídas) de até `leva` vai com ela e fica onde ela o soltar, até o jogo fechar. O peso sai do tamanho e de [onde ela morde](forca.md#o-peso-sentido): o mesmo tronco ela leva pela ponta e só arrasta pelo meio. A árvore [cortada](#a-árvore-cortada-na-boca) segue a mesma regra, com a copa. A caída recente, com raiz, não sai do lugar na boca.

- **Pela ponta,** essa sobe até a boca e a outra risca o chão; perto do centro de massa (`EQUILIBRA`), sobe inteiro (`erguido`).
- **É reboque** ([`reboque.ts`](../../web/src/sim/reboque.ts), operador), levando e de costas: a ponta do chão só anda pela linha do tronco, nunca de lado. Em volta dela, ela não sai do lugar; contra ela, ele recua pela própria linha.
- **Quem se acomoda é o corpo:** fica a `AO_LADO_DELE` dele (`DE_COSTAS_A_ELE`, arrastando) e não passa por cima: virando contra ele, dá a volta pelo lado livre, com a boca no lugar; levando, se o rumo passa para o outro lado, espera encostado até ele se alinhar (`virarSemCruzar`).
- **Pelo meio,** sobe inteiro e segue a boca, ao lado do corpo (`seguirABoca`).
- **Não passa** por árvore, pedra alta, outro tronco, paredão e borda da janela: trava, e escapa se ela insiste (`ESCAPA_M`) e fica ali. Passa por cima do que é baixo.
- **Deita na linha mais baixa que não fura o chão** nem a laje. Com as pontas nas duas margens, é ponte; na água, boia com parte de fora.
- **Solto, volta a ser tudo o que era:** obstáculo, ponte, abrigo, marca na água e sombra. Na boca, sai das listas da janela (`porLevados`), que só mudam ao pegar e ao soltar.
- **O desenho é o mesmo:** a malha do item com o grupo levado. O do mapa some por célula ([`fogo_view.ts`](../../web/src/fogo_view.ts), dono das instâncias da flora), e os cogumelos da casca somem com ele (no que só cede, ficam).

### A árvore cortada na boca

De qualquer espécie, derrubada por quem for, depois que para de balançar. O [peso](forca.md#o-peso-sentido) é o da madeira e da copa dela.
- **Pelo corte ou pelo tronco,** é como o antigo, com a copa atrás. Puxado de cima do toco, o pé desce a `CAI_DO_TOCO_M_S` (`foraDoToco`); o toco fica.
- **Pela copa,** a boca pega um galho da beira virada para ela (`galhoPerto`). A larga (`LARGA_M`) não cabe ao lado do corpo: por leve que seja, vem de costas (`soPuxado`), e o corpo dá a volta nela toda e no tronco (`DA_COPA`, `DO_TRONCO`).
- **O miolo da copa barra** em árvore, pedra e paredão (`MIOLO`, `paredeNaCopa`); folha e ramo fino cedem, e moita não a prende.
- **O lugar novo vai ao save** (`ForaDoLugar`), e quem volta a acha ali (`trazer`).
### O que se arrasta de costas
De `leva` a `maximo`, tronco, árvore cortada ou pedra. Ela anda até a boca encostar, morde e dá as costas para onde vai (`VIRA_DE_COSTAS`); enquanto não se vira, quase não sai do lugar (`DE_LADO_VAI`).

- **A boca não sai da casca:** o alvo dela é o ponto mordido, e o que vem a segue a até `VEM_M_S`. O tronco vai deitado no chão; pego pela ponta, ela sobe `ERGUE_PESADO_M`.
- **Vira-se de uma vez** para o rumo pedido ou o caminho adiante. Com o tronco entre os dois, escolhe uma manobra (`Manobra`): recua para onde já está de costas até ele girar, ou dá a volta com a boca no lugar, se o rumo está longe demais (`RECUA_ATE`, `RECUA_NA_ROTA`), falta chão ou o que ele traz não vem. As duas viram para lados opostos: a escolhida vale até acabar ou falhar. Na copa larga, puxada em linha com o pé, o passo entorta para o lado do rumo (`torto`).
- **Pego pelo meio,** vem atravessado (`seguirDeCostas`), com a ponta a até `VARRE_M_S`, sem girar sozinho nem entrar no corpo dela.
- **Barrado,** ela estica e para; insistindo por `ESCAPA_S`, larga. Nunca fica presa. Em água funda, larga também.

### O pesado demais

Acima de `maximo`, e a caída recente: ela se vira, anda até a boca alcançar a casca (`chega_m_s`; barrada, estica o pescoço, e sem alcançar desiste) e puxa duas vezes (`puxa_s`), parada.

- **A boca não sai da casca,** e é o corpo que vai para trás, com as quatro patas no lugar ([`mordida_lobo.ts`](../../web/src/corpos/mordida_lobo.ts)), depois da trava delas. Recua só o que as pernas alcançam. Casca mais baixa que as patas: o peito desce, e a garupa fica.
- **O ponto da casca** sai da malha desenhada (`cascaVista`), não da forma do contato: o tronco é torto, e a recente fica erguida.
- **O antigo cede** até `CEDE_M` com a força do puxão, menos quanto mais pesa, e volta; a recente não se mexe.

**Conferir:** testes `troncos`, `sistema_troncos`, `cortada_levada`, `reboque`, `arrasto_lobo`, `pesado_torto` e `puxada_lobo`.
