# Criatura — entrada e corpo existentes

A criatura visível é o [Lobo.glb](../../web/public/models/Lobo.glb), ator
provisório. O [corpo](../../web/src/sim/corpo.ts) decide caminho, movimento,
colisão, saltos, energia, autonomia e ações; os clipes do modelo são apenas
apresentação em [`main.ts`](../../web/src/main.ts). Vida, fome, sede, sono e
morte existem em versão crua ([sobrevivência](#sobrevivência-e1)); não há
progressão, afinidade, dano nem adversário ativo: o resto do núcleo entra no
esqueleto ([conceito](../conceito/nucleo.md#esqueleto-jogável)).

## Gestos e ações

- Um dedo arrasta para desenhar uma rota viva no chão. A
  [`Gestos`](../../web/src/sim/gestos.ts) classifica eventos; a
  [`trajetoria.ts`](../../web/src/sim/trajetoria.ts) simplifica pontos, e
  [`corpo.ts`](../../web/src/sim/corpo.ts) acompanha/contorna objetos, água e
  desníveis. Caminho curto anda; longo trota; após a rota há inércia e,
  após descanso, autonomia. Na lama cada pata do modelo deixa a marca onde
  pousa: os ossos dos pés são lidos depois do clipe
  ([água](agua.md#pegadas-na-lama-p1)); nadando (água acima de `PROF_NADO`)
  a pata não marca o leito. A regra vale para qualquer animal.
  O clipe de marcha anda no ritmo da velocidade real do corpo (passo ~1,6×,
  galope ~1,7× na velocidade de jogo) e a pata no apoio fica presa no chão,
  com a perna dobrando até ela (L17,
  [água](agua.md#pegadas-na-lama-p1)); a velocidade de jogo não mudou. O terreno freia a marcha: neve funda −35%, lama
  do banhado −25% ([água](agua.md#pântano-completo-r4)) e, na água, o vau.
- Toque simples com destino: tiro carregado, dirigido ao alvo marcado ou fim
  da rota. Dois toques: pulo; o pouso, manual ou automático, segue a regra
  do relevo (até `puloSobe` acima da decolagem, nunca na falésia) e, fora
  dela, recua pela linha do salto até o pouso válido. Segurar com rota: sprint com gasto de energia;
  segurar parado em terreno escavável: escavar. Pinça controla zoom (altura
  ortográfica de 6 a 18,75, partida na máxima; o pitch segue a reta de
  `pitchDaAltura`, ≈ −50,8° longe — faixa do operador em
  2026-12-15, antes 8 a 25 com partida em 18,75). **Vista íntima**
  (operador, 2026-12-16): o pitch é uma reta da altura 18,75 (≈ −50,8°, o de
  partida de sempre) à 6 (−23°; era −32,1° até a 0.1.45 e −26,1° na 0.1.46,
  que deitava só de 12 a 6, de repente no meio), ≈ 2,2° por unidade de altura
  em toda a pinça. O quadro sobe também em reta com a pinça (`aproximacao`):
  0 na altura de partida, 0,4 da meia altura na 6, com o animal a 30 % da
  altura da tela a partir de baixo (terço de baixo): a vista passa por cima
  dele e mostra mais do que vem à frente (na 0.1.46–0.1.47 o deslocamento
  entrava só de 12 a 6). O deslocamento é do quadro (`top`/`bottom` da ortográfica),
  não da câmera: ela segue no raio do foco, então o cone de oclusão, o
  tilt-shift pela distância e o modo pixel ficam iguais; a sombra e o céu
  centram em `CameraRig.centroTela` (o centro da tela no plano do foco); barra
  lateral gira a câmera. `pointercancel`/aba oculta cancelam o gesto inacabado,
  sem transformá-lo em tiro.
- **Sensibilidade do traço (2026-12-15):** slider em Opções > CONTROLE E
  CÂMERA, de 0,5× a 3× (padrão 1×, salvo em `galapago-sens-traco`). Multiplica
  o ganho por direção (`fatorSensibilidade`): com 2×, o mesmo arrasto de dedo
  rende o dobro de traço. O limite do passo (`LIMITE_PASSO_TRACO_PX`) cresce
  junto, para o arrasto rápido não ser descartado.
- **Teclado (computador, 2026-12-15):** W A S D andam direto, sem rota nem
  traço, relativos à câmera (W = fundo da tela; diagonais normalizadas);
  Espaço pula; Shift segurado andando é o sprint (parado não cava). A regra é
  [`sim/teclado.ts`](../../web/src/sim/teclado.ts) e passa pelo mesmo corpo
  (`Corpo.dirigir`): mesma velocidade, rampa, terreno, sprint, colisão; contra
  a parede escorrega; soltar freia na inércia de fim de rota. Começar a andar
  cancela a rota de toque. Sem contorno nem pulo automático. A escuta
  ([`teclado.ts`](../../web/src/teclado.ts)) ignora campos de texto e
  Ctrl/Alt/Meta e solta tudo no `blur`; `(pointer: fine)` + `(hover: hover)`
  marcam o computador (um toque de dedo desmarca) e mostram a linha TECLADO
  nas opções. No celular nada muda.
- **Mouse (computador, 2026-12-15):** botão direito segurado + arrastar gira
  a câmera pelo mesmo caminho da barra lateral (`rotatePixels`, 0,35°/px), e o
  W segue o yaw novo na hora; o menu de contexto do canvas fica bloqueado e o
  giro solta no `pointerup`, ao sair da janela e no `blur`. A roda dá zoom
  pelo caminho da pinça (`setHeight`, pitch junto): para frente aproxima,
  `deltaMode` normalizado e teto por evento, para mouse e touchpad renderem
  parecido. No canvas o mouse não faz gesto nenhum (nem rota, toque, duplo
  toque ou segurar; o esquerdo não age no jogo): no computador o andar é o
  WASD. HUD e painéis seguem clicáveis; dedo e caneta seguem iguais. Regras e escuta
  em [`mouse.ts`](../../web/src/mouse.ts).
- [`comandos.ts`](../../web/src/sim/comandos.ts),
  [`alvos.ts`](../../web/src/sim/alvos.ts),
  [`gestos.json`](../../dados/gestos.json) e
  [`acoes.json`](../../dados/acoes.json) contêm parâmetros de gestos,
  velocidades, cargas, sprint, batida e reações. `alvos.ts` aceita objetos e
  alvos reativos genéricos; **não** pressupõe inimigo no mundo. Objeto do mapa
  (árvore, tronco, ponto de interesse) nunca é alvo: não recebe batida na
  travessia, mira nem golpe no fim da rota; a árvore é só obstáculo e o toque
  nela leva ao chão sob o dedo (B34). Só o alvo reativo (que tem `empurrar`)
  reage; no jogo de hoje a lista de reativos está vazia.
- O pontilhado do caminho e o marcador do destino ([`path_view.ts`](../../web/src/path_view.ts))
  são desenhados numa cena própria depois do passe final
  (`Pipeline.cenaPorCima`), sem profundidade: nada da cena os cobre, e a
  névoa e o tilt-shift não os borram. Têm contorno escuro fino. Os botões
  CAMINHO POR CIMA e CONTORNO DO CAMINHO, em TESTES DA VERSÃO, voltam ao
  desenho antigo para comparar (B33; capturas [antes](../estudos/caminho/antes.jpg)
  e [depois](../estudos/caminho/depois.jpg)).
- [`controls.ts`](../../web/src/controls.ts) cuida da câmera ortográfica,
  mola, pitch, zoom e barra de giro; oclusão da mata diante do corpo em
  [`oclusao_view.ts`](../../web/src/oclusao_view.ts). CÂMERA AUTO e PULO AUTO
  são opções separadas.

## Painel de opções (⚙)

O ⚙ do cartão do topo abre o painel no topo da tela, centrado, dentro das
áreas seguras e da altura visível (`dvh`/`innerHeight`); se o conteúdo passa
da altura, a lista rola por dentro, sem rolar o jogo. A versão fica no título
(**OPÇÕES · VERSÃO 0.S.P**, e **ATUALIZAR PARA …** logo abaixo quando houver).
O resto vem em seis categorias recolhíveis (`<details>`, cabeçalho de 44 px
com seta), **sempre fechadas** ao abrir o painel, também ao reabrir na mesma
partida (nada lembra quais estavam abertas; operador, 2026-12-16); abrir uma
não fecha as outras:

| categoria | botões |
|---|---|
| IMAGEM E DESEMPENHO | MODO: NATURAL / ARTÍSTICO (EM CONSTRUÇÃO) ([web](web.md#modo-natural-e-artístico)) |
| CONTROLE E CÂMERA | CÂMERA AUTO, PULO AUTO, HABILIDADES DE TESTE |
| SOBREVIVÊNCIA | SOBREVIVÊNCIA, RELÓGIO DE TESTE, REPOR FOME, SEDE, SONO E CALOR (TESTE) |
| TEMPO E CLIMA | ACELERADOR, CLIMA |
| MUNDO E SAVE | SEMENTE / TROCAR SEMENTE; RELEVO EDITADO / APAGAR EDIÇÕES |
| MEDIÇÃO E TESTES | PAINEL DEBUG, ESPERAR GPU, TESTE DE GPU, GRAVAR DADOS, COPIAR REGISTRO; TESTES DA VERSÃO ([web](web.md#testes-da-versão)); SOMBRA (TESTE) |

Fecha pelo ✕, pelo ⚙, por Esc ou **tocando fora do painel**: enquanto ele
está aberto, um fundo (`#configFundo`) cobre o jogo e engole o toque inteiro
(do dedo descer até o `click` que vem depois de soltar), então o toque que fecha não manda o lobo andar nem
mexe a câmera. Comportamento em
[`painel_opcoes.ts`](../../web/src/painel_opcoes.ts).

## Opções de teste

**HABILIDADES DE TESTE** começa desligada e persiste em `localStorage`.
Ao ligar: tiro faz cratera, tiro de água alimenta o campo, sprint acende fogo
e pulo lança vento. A habilidade desligada não desliga clima natural, raios ou
os próprios sistemas de mundo. **CLIMA: AUTO** fica nas opções como comando
de forçar estado para examinar a cena, não por essa chave. O menu não tem
botões de gerar cratera/aterro; mantém **APAGAR EDIÇÕES**. Partículas ficam
sempre ligadas. Em **MEDIÇÃO E TESTES**, **PAINEL DEBUG** abre o painel de números
(o mesmo do `?debug=1`, com a linha `fases` das 4 mais caras) e **ESPERAR
GPU** inclui o desenho na medição; os dois persistem. **TESTE DE GPU** roda
~1 min com o jogo parado e mostra quanto cada etapa do desenho custa (tabela
e frases "a sombra custa X ms de Y"); tocar de novo cancela, e fechar o
painel, tocar outra opção ou sair do app também — o jogo volta como estava
([web](web.md#teste-de-gpu)). **GRAVAR DADOS** /
**COPIAR REGISTRO** levam o registro detalhado de desempenho ([web](web.md)).
Em **SOMBRA (TESTE)**, **SOMBRA NA GRADE** e **SOMBRA GUARDADA** (OFF → 0,5
px → 1 px) ligam e desligam as otimizações L3.4 e L3.5 da sombra, ligadas por
padrão desde 2026-12-15 ([web](web.md)); a escolha persiste. O cartão do topo mostra o fps real e, embaixo, o `potencial`
(quantos quadros caberiam sem o teto da tela, ver [web](web.md)). A HUD e os botões vivem em
[`index.html`](../../web/index.html) / [`hud.ts`](../../web/src/hud.ts).

## Sobrevivência (E1)

Primeiro item do esqueleto (2026-12-16). Regra pura em
[`sim/necessidades.ts`](../../web/src/sim/necessidades.ts); tela e opção em
[`sobrevivencia.ts`](../../web/src/sobrevivencia.ts); números provisórios em
[`necessidades.json`](../../dados/necessidades.json).

- **Fome, sede e sono** começam cheios e caem com o tempo e com a ação
  (parado 0,85×, andando 1×, trote 1,25×, sprint 2×, nadando 1,5×). Andando,
  a sede zera em 2,5 dias de jogo (≈ 16 min reais), a fome em 3 e o sono em
  3,2; parado, a sede leva ≈ 19 min. Comer e beber repõem (E2, abaixo);
  dormir repõe o sono (E3, abaixo).
- **Vida:** cada necessidade zerada tira a vida inteira em meio dia de jogo
  (≈ 3 min; duas zeradas, o dobro); sem nenhuma zerada ela volta em um dia.
- **Estamina** é a energia do sprint de sempre (a barra fina da base).
- **Barra:** retângulos com rótulo e número (VIDA, FOME, SEDE, SONO), acima
  da energia, à esquerda, sempre visíveis com a opção ligada; abaixo de 25 %
  ficam vermelhos.
- **Morte:** vida zero escurece a tela com a causa ("MORREU DE SEDE") por
  3 s; as edições do relevo são gravadas e o jogo recarrega na mesma semente
  sem o canto da janela, isto é, na origem da semente
  (`urlDoRecomeco`). Daí em diante o lobo nasce **bola de pelo** (metade do
  tamanho, `galapago-bola-de-pelo`); as fases (E5) ainda não existem, então
  ele fica pequeno. O recomeço volta o calendário ao dia 9 da primavera.
- **Relógio:** as necessidades andam no tempo **real**, não no ACELERADOR
  do calendário (que serve para ver estações). **RELÓGIO DE TESTE** (1× →
  10× → 60×, salvo em `galapago-relogio-teste`) acelera só a sobrevivência:
  a 60× a sede zera em ≈ 16 s. **REPOR (TESTE)** enche as três.
- **SOBREVIVÊNCIA: OFF** (salvo em `galapago-sobrevivencia`, ligada por
  padrão): a barra some, nada cai, ninguém morre e o lobo volta ao tamanho
  de sempre — o jogo de antes. As necessidades não ficam no save: recarregar
  a página as enche de novo.
- O registro (COPIAR REGISTRO) traz `sobrevivencia` com os valores.

## Comer e beber (E2)

Regra pura em [`sim/comer.ts`](../../web/src/sim/comer.ts); números
provisórios no bloco `comer` de
[`necessidades.json`](../../dados/necessidades.json). Só com SOBREVIVÊNCIA
ligada.

- **Forma: parar perto.** O jogador leva a criatura até a comida ou a água e
  para; parada há 0,4 s, ela age sozinha. Não há botão: é o que dá para jogar
  no celular sem tela nova. Andar interrompe.
- **Beber:** na beira de qualquer água (rio, lago, poça da chuva), isto é,
  dentro dela ou com água a até 1,2 u em volta, enche a sede em 5 s reais
  (0,2/s, sem o relógio de teste). Tem prioridade sobre comer.
- **Comer:** a cada 0,8 s, a mordida no comível mais perto a até 1,1 u na
  horizontal e 1,4 u acima do chão dela: fruto **maduro** na moita ou planta
  de chão, fruto **caído** de árvore, cogumelo (F1/F2, pelo calendário de
  cada um em `dados/frutos.json`). O fruto alto na copa fica fora do
  alcance; a pinha não se come. Saciada (fome ≥ 98 %), não morde. A fome
  reposta é por espécie (maçã, pera, cenoura, boleto 0,15; amora e frutas
  miúdas 0,03–0,05).
- **Tóxico** (o `scanner: toxico` do registro: azevinho, mata-moscas): a
  mordida não repõe fome e tira 25 % da vida; quatro matam ("MORREU
  ENVENENADO"). Ela não sabe de antemão: o jogador aprende a evitar.
- **Retorno:** uma linha curta sob as barras (COMEU AMORA, BEBENDO, SEDE
  MATADA, AZEVINHO: FEZ MAL).
- **O comido some** da planta (o desenho da camada de fruto pula ele) e
  **volta pela regra da janela**: fica escondido enquanto ainda estaria
  maduro ou no chão neste ciclo; quando o calendário o leva para fora disso,
  o registro o esquece e no ano seguinte ele cresce de novo. O registro é só
  da sessão (nada vai ao save; recarregar devolve tudo); desligar
  SOBREVIVÊNCIA o limpa e o fruto volta na hora.

## Noite, sono e frio (E3)

Regra pura em [`sim/frio_sono.ts`](../../web/src/sim/frio_sono.ts) e no
passo de [`sim/necessidades.ts`](../../web/src/sim/necessidades.ts);
números provisórios no bloco `frio_sono` de
[`necessidades.json`](../../dados/necessidades.json). Só com SOBREVIVÊNCIA
ligada; desligada, nada muda (nem a energia do sprint).

- **Dormir — forma: parar e esperar.** Parada há 3 s reais (sem estar
  comendo ou bebendo), com o sono abaixo de 70 % **ou à noite**
  (`luzSolar` < 0,3), ela se deita: a linha diz DORMINDO. Andar acorda; de
  dia, com o sono cheio, ela acorda sozinha (à noite segue deitada). Sem
  botão nem arte nova, como o "parar perto" do E2.
- **Sono:** dormindo ao relento ele vai de 0 a 100 % em 8 h de jogo
  (≈ 2 min reais); **sob copa cheia ou na toca (subsolo), 2× mais rápido**
  (a copa parcial fica no meio; a cobertura é a mesma das partículas).
  Dormindo, fome e sede caem a 0,6× e o sono não cai.
- **Temperatura sentida** = ar (base da estação + ciclo do dia + estado do
  clima, a mesma do HUD) + **lugar** (GL1: latitude e altitude,
  `temperaturaMedia`) − 8 °C × molhado + 2 °C × abrigo. Na origem, a noite
  de primavera seca (~14 °C) não esfria; o inverno, a serra fria, a chuva
  molhada à noite sim.
- **CALOR** (barra azul, 1 = aquecida): abaixo de **6 °C** sentidos ele cai,
  mais depressa quanto mais frio (10 °C abaixo zera em ≈ 0,25 dia ≈ 1,6 min);
  acima, volta em 0,1 dia (≈ 40 s). **O calor é o teto da estamina:** a
  energia do sprint não passa dele, então o frio gasta a estamina primeiro;
  com o calor zerado, a vida cai como numa necessidade zerada ("MORREU DE
  FRIO"). A linha diz COM FRIO enquanto a sentida está abaixo do limiar.
- **Molhado:** a chuva a céu aberto molha (a chuva cheia, de 0 a 1 em 20 s
  reais; a copa e a toca abrigam), entrar em água a partir de 0,2 u molha na
  hora; seca em 90 s. Acima de 30 % a linha diz MOLHADO.
- **Relógio:** calor e sono andam no tempo do E1 (real × RELÓGIO DE TESTE);
  deitar, molhar e secar são em segundos reais. **REPOR** enche também o
  calor. O registro traz `calor`, `dormindo`, `molhado` e `sentidaC`.
- **Fora:** calor extremo (o verão chega a ~33 °C ao meio-dia; não ficou
  trivial dizer o que ele gasta). Necessidades seguem fora do save.

## Perigo mínimo (E4)

Regra pura em [`sim/perigo.ts`](../../web/src/sim/perigo.ts); malhas em
[`perigo_view.ts`](../../web/src/perigo_view.ts); números provisórios em
[`perigo.json`](../../dados/perigo.json). Só existe com **SOBREVIVÊNCIA**
ligada: desligada (ou morto), nada aparece, nada morde e nada queima.
Posições em coordenada de mundo (célula = metro), sem arte nova.

- **Predador** (cápsula escura com cabeça vermelha): aparece a cada 70–160 s
  (vezes o RELÓGIO DE TESTE), a qualquer hora, a 13 m; persegue a 3,6 m/s
  (o trote é 3,4, o sprint 5,8) e morde a 1,1 m: 0,2 de vida a cada 1,4 s
  (parado, morre em ≈ 6 s, "MORTO POR PREDADOR"). Escapa-se **correndo**
  (depois de chegar a menos de 4,5 m, se o lobo abre mais que isso ele
  desiste: um sprint cheio, ≈ 2,2 s de energia, basta a partir da mordida;
  só trotando ele segue mordendo), **pulando** perto dele (perde o rastro
  por 2,5 s e não morde no ar) ou na **água funda** / no subsolo (não entra,
  não morde e desiste em 3 s). Também desiste depois de 30 s e foge do fogo.
- **Presa** (bolinha clara): aparece a cada 35–80 s a 8 m, vaga devagar e,
  com o lobo a menos de 5 m, foge a 4,4 m/s por 4 s e cansa (2,2 m/s) por
  4 s: o trote não a alcança na fuga, o sprint sim. Pegá-la é comê-la:
  +0,35 de fome (dieta onívora). Some em 2 min, longe (28 m) ou no fogo.
- **Fogo** ([`sim/fogo.ts`](../../web/src/sim/fogo.ts)): estar numa célula
  queimando tira 0,25 de vida por segundo ("QUEIMADO").
- Predador e presa não entram em água funda nem em célula não andável e
  contornam com desvios curtos; fora da janela carregada ficam parados.
- O registro traz `perigo` (estado de cada um e os relógios de aparecer).

## Fases e relatório noturno (E5)

Regra pura em [`sim/fases.ts`](../../web/src/sim/fases.ts); painel e ganchos
em [`sobrevivencia.ts`](../../web/src/sobrevivencia.ts); números provisórios
no bloco `fases` de [`necessidades.json`](../../dados/necessidades.json). Só
com **SOBREVIVÊNCIA** ligada: desligada, o lobo tem o tamanho normal, a
velocidade e o pulo de sempre, e não há relatório.

- **Fases:** a vida começa como **bola de pelo** (0,5× do tamanho, 0,7× da
  velocidade, 0,6× da altura do pulo, 0,7× de resistência ao frio) e cresce:
  **filhote** com 1 dia de jogo de idade (0,75× / 0,85× / 0,8× / 0,85×),
  **adulto** com 3 dias (tudo 1×). A idade corre no tempo do E1 (real ×
  RELÓGIO DE TESTE): a 1×, filhote em ~6,4 min reais e adulto em ~19 min; a
  60×, em ~6 s e ~19 s. O lobo é o corpo de todas, só muda de escala; a troca
  aparece na linha de aviso (VIROU FILHOTE) e a barra mostra a fase e o dia.
- **Resistência ao frio** divide a queda do CALOR (E3): 0,7 gasta o calor
  1/0,7 ≈ 1,4× mais rápido.
- **Relatório noturno:** ao anoitecer (luz do sol abaixo de 0,3 depois de ter
  passado de 0,6 — uma vez por noite; quem nasce de noite espera a próxima),
  o jogo **pausa** (corpo, perigo, relógio do mundo e necessidades) e um
  painel de texto oferece três opções de locomoção: VELOCIDADE, PULO ou
  RESISTÊNCIA AO FRIO. A escolha fecha o painel.
- **Favorece, não garante:** a escolha pega com **60 %** de chance e soma
  **+10 %** ao traço (o número vale `fase × (1 + ganhos)`; os ganhos somam
  noite a noite); senão nada muda. O resultado sai na linha de aviso
  ("VELOCIDADE +10%" ou "PULO: NÃO PEGOU").
- **Morte:** zera idade, fase e escolhas; o recomeço (E1) é a bola de pelo na
  origem da semente. Como as necessidades, idade e escolhas ficam fora do
  save: recarregar a página começa uma vida nova.
- No corpo ([`sim/corpo.ts`](../../web/src/sim/corpo.ts)): `fatorVelocidade`
  multiplica a velocidade de marcha e trote; `fatorPulo`, a altura do pulo.
- O registro (`sobrevivencia`) traz `fase`, `idadeDias`, `relatorio`,
  `ganhos` e `escolhas`.
