# Mundo — decisões ainda abertas

> Propostas para discussão, não parte do código pronto nem autorização de
> implementação. O comportamento atual está nos
> [guias do mundo](../guias/mundo.md), [água](../guias/agua.md) e
> [clima](../guias/clima.md).

- **Pântano** (R4 do [roadmap](../ROADMAP.md#blocos-fechados);
  objetivo do operador, 2026-12-13): não é um lugar de medo, é um ambiente
  **úmido o tempo todo**, e tudo nele segue dessa umidade. Bonito nos dias
  de sol por causa da água; inconveniente para cruzar por causa da lama e da
  água; mais chance de névoa em certas horas do dia e em certos climas. Banhado
  mais comum ao redor dos lagos, com a várzea (R3) como transição. Não
  confundir pântano (terreno) com lago (água).
- **Realidade ilustrada** (operador, 2026-12-13): o mundo parte da ecologia
  real, simplificada e um pouco caricata. A referência é a chuva, as poças e o
  alagamento que já existem.
- **Clima e ciclos:** a temperatura, o relógio, neve, chuva, nuvens e vento
  existem, mas números e aparência devem ser calibrados na cena real, em
  diferentes horas, estações e aparelhos. A noite não precisa se tornar
  outro sistema de progressão: luminosidade e legibilidade são decisões
  visuais, não fatos garantidos por testes lógicos.
- **Mundo contínuo:** já não há mar nem borda; preservar divisores de águas,
  rios, margens, bacias e encaixe de chunks ao alterar o gerador. Novas
  zonas sazonais e memória ecológica são propostas de
  [ecossistema](ecossistema.md), não atributos do mapa atual.

## Biomas com lógica de globo — estudo, 2026-12-14

Pedido do operador: faixas de clima em padrão, como num globo, em que um eixo
leva do início ameno até a neve permanente e o outro varia os biomas do mesmo
clima. Veredito: **viável e barato na geração**, e **combina** se só esfriar a
partir do início ameno (o ecossistema é temperado, T2). A recomendação é
temperatura por latitude menos altitude, com a umidade atual escolhendo o
bioma dentro da faixa e o mundo inicial intacto. O estudo completo, com as
alternativas, os números de escala e a proposta de itens, está em
[biomas](biomas.md).

Os estudos detalhados anteriores continuam recuperáveis no histórico git,
mas não devem ser tratados como instruções para replicar números ou metas do
build antigo.

## Árvores caídas, contato e rio — conceito fechado, 2026-12-17

Polido com o operador para os retoques R6, R7 e R8 do roadmap.

**R6 · Árvores caídas em dois tipos.**

- **Recente** (1 para cada 3 antigas, rara e chamativa): a árvore viva
  deitada rente ao chão, com as raízes expostas e o torrão redesenhado. A
  folhagem é uma **copa deitada simplificada** (menos cartões, cor mais
  fraca) ajeitada pela gravidade (o salgueiro muda o desenho todo); as
  folhas rentes ao chão reagem quando o animal passa.
- **Antiga** (a comum): só o tronco, com raízes sem torrão.
- **Raízes** nos dois tipos: as curtas viram restos mais grossos (hoje finas
  demais); as inteiras, mais longas e numerosas. Nem toda raizeira leva
  torrão.
- **Não envelhece:** cada caída nasce recente ou antiga pela regra do mapa
  e fica assim (mundo que muda com o tempo é músculo).
- **Serve para:** **abrigo** (sob a folhagem da recente ou encostada na
  antiga conta como lugar bom para dormir e se esconder), **passagem**
  (tronco sobre rio ou vala vira ponte, ela anda por cima), **comida** (o
  cogumelo ostra que já existe, e larvas e insetos da microfauna no tronco
  antigo) e **obstáculo** (pela regra do R7).

**R7 · Contato e pulo automático.**

- **Pulo automático volta como padrão** para obstáculos e desníveis
  **baixos** (tronco fino, pedra pequena, degrau de barranco), sem gastar o
  bote; o alto exige o bote do jogador.
- **Tronco ou pedra no caminho:** ela tenta contornar ou pular — o que for
  mais natural pelo tamanho e pela altura.
- **Obstáculo estreito** (árvore em pé, pedra estreita): ela **dá a volta**,
  sem travar.
- **Ponte** (B44, operador, 2026-12-17): ao encostar num tronco caído sobre
  água ou vala, ela **sobe sozinha** (o pulo automático dos baixos) e
  **prefere caminhar por cima do tronco** quando o traço passa perto dele
  ou segue no sentido dele; se o traço cruza o tronco, contorna ou pula.
- **Árvore:** ela só **esbarra** nela na **corrida acelerada** (o esbarrão
  que balança a copa e derruba fruto, E3c); andando ou trotando, contorna.

**R8 · Rastro na água do rio.**

- **Pedra e tronco no rio:** um **V de esteira** rio abaixo, **preso ao
  objeto** (alinhado a ele), com uma **faixa de espuma branca na frente**,
  onde a água bate; mais forte quanto mais rápido o rio.
- **O animal na água:** andando ou nadando, deixa **um V de esteira** atrás;
  parado, **anéis que se abrem**. Bem visível nos dois casos (hoje quase não
  aparece).

## Sub-bosque (FL1) — conceito fechado, 2026-12-18

Pedido do operador: a mata está com o chão ralo, "muitas árvores em um
campo"; há poucas moitas na beira dos rios; faltam arbustos e plantas
pequenas. Ele sabe que vai pesar e deixa a otimização para depois.

- **Quantidade:** ~2× o chão de hoje como padrão, com um botão em ⚙ ›
  TESTES DA VERSÃO para comparar 1×, 2× e 3× no celular, e o custo medido
  numa etapa do TESTE DE GPU.
- **Plantas:** as que já existem, com mais tamanhos (também menores) e mais
  variação: o arbusto da beira, as moitas, as samambaias, o mirtilo, o
  morango e as flores rasteiras. Espécies novas de sub-bosque ficam para
  depois.
- **Distribuição:** **espalhado por igual** na mata. É escolha do operador:
  sem manchas nem passagens desenhadas. Na beira dos rios há mais moitas, e
  menores, como ele pediu.
- **Otimização, num lote logo depois do FL1:** a planta pequena que já está
  na sombra de uma árvore grande não desenha a própria sombra (ideia do
  operador). Vale para a sombra do sol e para a mancha de contato
  ([R14](estilo.md#sombras-de-contato--conceito-fechado-2026-12-17)). Antes,
  medir o custo do FL1 no TESTE DE GPU.
