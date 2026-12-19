# Núcleo do jogo — conceito

A premissa é: a criatura se desenvolve no ecossistema para sobreviver e
explorar. O mundo base veio primeiro; agora o núcleo entra **em versão crua**
(o [esqueleto](#esqueleto-jogável), operador, 2026-12-16). Este arquivo
guarda as decisões do workshop da Fase 3 (operador, 2026-12-14). É conceito,
não autoriza código: a ordem fica no [roadmap](../ROADMAP.md) e a história no
[estudo narrativo](../ESTUDO-CONCEITO-NARRATIVO.md).

## Esqueleto jogável

Decisão do operador (2026-12-16), proposta pela direção: antes de mais mundo
ou acabamento, o núcleo inteiro entra **cru** sobre o mundo de hoje, para
provar o loop e descobrir o que o mundo precisa ter. Os itens são E1–E6 do
[roadmap](../ROADMAP.md#esqueleto--o-jogo-em-versão-crua-agora).

- **Pergunta que ele responde:** sobreviver guiando a criatura é
  interessante, e o mundo de hoje dá motivo para explorar? A resposta decide
  a ordem do músculo (fauna, genoma, elementos, mundo novo).
- **Tudo, mas tosco:** necessidades, comer e beber, noite e frio, perigo,
  fases e relatório. Nenhum sistema de sobrevivência fica de fora; nenhum
  fica bonito.
- **Sem arte nova:** o lobo serve de corpo para todas as fases (a bola de
  pelo é ele pequeno); predador e presa são formas simples; barra e relatório
  são retângulo e texto. O que ficar feio vai para o Estacionamento.
- **Números provisórios** em `dados/`, para afinar jogando; um relógio de
  teste acelerado deixa ver uma vida inteira numa sessão curta.
- **Opção SOBREVIVÊNCIA** em ⚙, **desligada por padrão** (operador,
  2026-12-17); desligada, o jogo é o de antes, com o lobo no tamanho
  normal, para os testes de desempenho e de visual. As habilidades de teste
  (cratera, água, fogo, vento) continuam como ferramenta, não como mecânica.
- **Aceite de cada item:** dá para morrer disso e dá para evitar, jogando
  no celular.
- **Decisões do operador para o esqueleto** (2026-12-16): **controle
  direto** pelo traço, com uma [afinidade mínima](#afinidade-mínima)
  (2026-12-17) — o vínculo completo fica para o músculo; sem comer ou
  beber, a criatura aguenta **~2–3 dias de jogo** (15–20 min reais) até
  perder vida; a nova bola de pelo nasce **na origem da semente**, no mesmo
  mundo; um predador que aparece **a qualquer hora**, sem preferência
  pela noite — trocado em 2026-12-17 pelos [caçadores](#caçadores), que
  vivem num lugar e atacam por um motivo.
- **Comida mínima** em todo lugar, pela [microfauna e pela grama](ecossistema.md#comida-mínima-e-microfauna)
  (2026-12-17).
- **Salvar a vida** (operador, 2026-12-17): a vida inteira vai ao save, e recarregar a página continua de onde parou. Entram vida, fome, sede, sono e estados; fase, idade, as escolhas e os pesos do relatório; afinidade e recusas; e o relógio do jogo. A morte apaga essa vida guardada. Caçadores e microfauna voltam pela regra da janela, sem memória nova.
- **Escolhas provisórias da direção**, mantidas pelo operador: dieta
  onívora (com opção nas configurações para trocar a dieta); o fruto comido some até a regra da janela trazê-lo de volta (a
  memória do mundo é músculo); o relatório começa só com a categoria
  locomoção.
- **Fica para o músculo:** o vínculo completo, cargas de salvamento,
  descendência e genoma,
  elementos, drone visível e camuflagem, fauna de verdade, cenas de adoção,
  desenho final da barra, linguagem corporal.
- **Não é a fatia vertical (P7, descartada):** a fatia é um pedaço do jogo
  polido; o esqueleto é o jogo inteiro em versão crua.

## Jogador, drone e criatura

> **Em revisão (operador, 2026-12-18):** sem drone. O jogador é uma IA num corpo biológico artificial, com sintonia com o corpo, filhote e pesquisador ([estudo, seção 11](../ESTUDO-CONCEITO-NARRATIVO.md#11-a-ia-no-corpo--decisões-do-operador-2026-12-18)). O texto abaixo é o de antes e vale até a revisão do músculo.

- **O jogador é a IA do drone.** A relação vai **do sinal ao direto**. No
  começo a criatura é arredia e só recebe **sinais**: os gestos de hoje (rota,
  toque, pinça) viram pedidos que ela pode ou não atender. Com o **vínculo**,
  a resposta fica mais pronta, e com vínculo alto o jogador ganha um controle
  quase direto.
- **O drone observa e não tem braço:** voa, ilumina, marca e emite luz e som,
  mas não pega nada. Tem **camuflagem**, ou invisibilidade parcial, que pode
  ficar constante ou ser ligada em certos momentos (conflito, outros animais
  por perto). Assim ele observa sem espantar a fauna.
- **Uma criatura por vez.** A **linhagem** serve à progressão, não à
  expansão: quando houver descendente, o jogo segue com ele, e nunca com um
  grupo. Não há matilha do jogador. Matilha e bando são só da fauna (NPC). Com
  os outros animais há **convivência**: interações e ajudas ocasionais, sem
  recrutar ninguém.
- **Exceções futuras** (DLC, fora do escopo): criaturas coletivas, como um
  enxame de insetos, que tecnicamente é um indivíduo só.

## Forma e desenvolvimento

- **Fases:** **bola de pelo** (um filhote sem forma, um slime fofinho), depois
  **filhote com arquétipo** e depois **adulto**. A espécie não é fixa: o lobo
  de hoje é um dos arquétipos possíveis, não a criatura.
- **O arquétipo é escolhido em duas etapas:**
  1. **Filtro do ambiente:** o que a criatura viveu (terreno, bioma e faixa,
     clima, comida, perigos) limita as opções. Por exemplo, muito terreno
     aberto aponta para pernas.
  2. **Relatório noturno:** em cada categoria (locomoção, cobertura, dieta…)
     aparecem **3 opções** num **relatório ao pesquisador**. O jogador escolhe
     como quem escreve uma análise, dando a chance de uma opção sobre as
     outras. Exemplo: "o animal andou muito em terreno aberto e deve
     desenvolver pernas; qual forma é mais provável: quadrúpede, bípede, seis
     ou mais pernas?". A escolha **favorece** um resultado, mas não o garante.
- O relatório noturno é o **ritual de progressão**. Ele junta mecânica
  (desenvolvimento) e narrativa (a voz do pesquisador) e aproveita a noite (dia
  de ~6,4 min, ver [biomas](biomas.md#decisões-do-operador-gl0-2026-12-14)).

## Necessidades e barra unificada

Conceito polido com o operador em 2026-12-16 (perguntas da direção). Vale
já para o esqueleto: a versão crua pode ser simples no desenho, não na regra.

- **Uma barra só, na base da tela, minimalista** (R9, operador,
  2026-12-17): cores sólidas, sem margem, sem texto nem número. A **vida é
  uma faixa vermelha grossa**; **por dentro dela** corre a **linha com três
  trechos lado a lado — fome | sede | sono** —, só em cor.
  - **Ícones só no alerta:** o ícone de um trecho aparece, piscando sobre
    ele, quando o trecho fica baixo ou zera.
  - **Vida ferida:** a faixa vermelha encurta e o pedaço perdido fica um
    instante em tom claro antes de sumir (o tamanho do golpe); uma **sombra
    mostra sempre o tamanho máximo**, para se ver quanto falta.
  - **Estados** (frio, calor, queimadura, envenenado): um ícone sólido
    pequeno por estado ativo, na **ponta esquerda da vida**, pulsando devagar
    enquanto tira vida.
- **As necessidades são a energia.** Não há estamina separada: toda ação,
  de caminhar a usar habilidade, gasta um ou mais trechos; ficar parado
  quase não gasta. Cada ação tem a sua **receita**, desproporcional: puxa
  sobretudo o trecho do seu tipo e um pouco dos outros.
  - **Fome = habilidades e ataque.** As habilidades (no esqueleto, as de
    teste: cratera, água, fogo, vento) gastam fome.
  - **Sede = movimento:** correr, acrobacias (pulo), nadar, andar.
  - **Sono = respostas e instintos:** cai devagar enquanto ela está
    acordada, e **cada comando do jogador custa um pouco** — quanto mais se
    controla o animal, mais ele cansa (no músculo: mandar contra a vontade
    dela cansa mais). Dormir repõe.
- **Trecho vazio, ação fraca:** a ação que precisa de um trecho zerado ainda
  sai, mas fraca — salvo os bloqueios abaixo.
- **Trecho zerado tira vida** e traz o seu efeito:
  - **fome zerada:** não usa habilidades, ataque com dano reduzido;
  - **sede zerada:** não corre nem faz acrobacias;
  - **sono zerado:** perde quase todo o controle — ela decide sozinha: na
    versão crua, ignora a maior parte dos comandos, procura a copa ou toca
    mais perto e deita; se demorar, desmaia onde estiver. Dormindo assim, só
    **acorda sozinha com o sono cheio**; o jogador pode acordá-la tocando
    nela a partir de 25 %.
- **Caixa e linha se apertam:** o dano encolhe a caixa, e a linha não cabe
  além dela — **os três trechos perdem juntos a mesma proporção do
  máximo** (ferido a 60 %, cada um só enche até 60 %). Ferimento vira menos
  energia.
- **Recuperar vida:** a caixa se expande por **regeneração passiva**,
  mais rápida quanto mais cheios estão os trechos e mais lenta quanto mais
  vazios; **um trecho zerado anula a regeneração**. Não há teto além do
  aperto do dano.
- **Frio, calor e queimadura não são trechos:** são um **ícone no canto da
  caixa** que tira vida por segundo, pouco e constante. O **frio também
  gasta fome** e o **calor gasta sede**. Eles **não cortam a regeneração**
  (só um trecho zerado a anula).
- **Gasto absoluto:** cada ação gasta sempre a mesma quantidade; com a
  caixa ferida e os trechos menores, eles esvaziam mais rápido.
- **Segurança (medo)** não entra na barra: fica para a linguagem corporal.
- **Linguagem corporal** para o que não está na barra: medo, vontades e
  personalidade (postura, orelhas, andar, som).
- **Leitura do drone:** serve **só para o ambiente** (uma leitura rápida e
  pontual), não para o estado da criatura.

## Modo foco e barra em círculo — ideia em estudo, 2026-12-19

Avaliação do operador sobre a barra do R12/R15b: o conceito (vida como corpo
que aperta as necessidades) vale, mas a leitura visual pesa. A vida lê como
moldura, o vazio vinho parece dano e a faixa do máximo ocupa a tela toda.
**Só ideia em estudo (operador, 2026-12-19): nada decidido, nada vai
para a fila.**

- **Modo foco.** Ativa com um **caminho curto e o dedo quase parado** por
  alguns segundos. Não é o gesto parado da habilidade, que continua sendo
  dela.
  - A tela acinzenta, e os pontos de interesse (comida, rastros, água,
    perigo) ganham cor.
  - O **tempo quase para** (~0,2×) para ler o ambiente.
- **Barras em semicírculo no chão**, em volta do animal (operador, 2026-12-19):
  - vida, fome, sede e sono, cada uma num **semicírculo próprio**, sem um anel de vida apertando as outras;
  - cada semicírculo **estica e encolhe** conforme o valor;
  - quando a vida cai, ela **consome** as necessidades (o que está cheio
    diminui), mas o total delas não muda: a ideia é que é preciso
    reabastecer a vida, e não que o limite fica menor (operador, 2026-12-19).
  - **um nível do anel para cada um** (operador, 2026-12-19): vida por fora,
    depois fome, sede e sono, sempre nessa ordem, com um espaço entre os
    níveis;
  - a **capacidade é o ângulo** do arco (de 180° até ~300° no máximo), para
    comparar de forma justa entre níveis de raios diferentes. Cada barra
    cresce sozinha conforme a espécie e o treino (mais estômago, mais
    resistência à sede ou ao cansaço), e cada arquétipo ganha uma silhueta
    própria;
  - cuidado: 4 anéis finos podem embolar na câmera distante do celular. No
    foco os anéis podem ser mais grossos.
- **Quando a barra aparece:**
  - escondida no jogo normal;
  - inteira no modo foco;
  - nos alertas (necessidade baixa, dano, frio, veneno), **só o arco do
    alerta**, que some quando o alerta passa.

## Toque, marca e habilidades

Conceito polido com o operador em 2026-12-17. Vale já para o esqueleto e
substitui o mapa de gestos de hoje.

- **O toque marca, não anda.** Um toque só vale **num alvo válido**
  ("tocável": comida, presa, predador, elemento interativo, o próprio
  animal). Toque em lugar nenhum não cria caminho. Andar é só pelo **traço**
  (a rota desenhada), o comando forte.
- **A marca é uma trava de mira** ("foque aqui"):
  - **em inimigo:** com alvo marcado, **cada toque fora de um tocável
    atira** nele, sem mirar de novo. Sem alvo marcado não há tiro;
  - **em comida ou elemento interativo:** ela anda até lá sozinha se a
    afinidade estiver alta ou o sono controlado (o sono é um modificador
    temporário da afinidade); senão a marca fica e é preciso levá-la com o
    traço, que também depende da afinidade.
- **Gestos:** traço = andar (curto anda, longo trota); segurar com traço =
  correr; dois toques = pular; segurar parado = habilidade do chão; toque
  fora de tocável com alvo marcado = tiro.
- **O pulo é um bote** (operador, 2026-12-17): com impulso, para cima e
  para frente, e **mais longe** que o pulo de hoje; parada ela também dá o
  bote. Funciona como um **esbarrão mais forte**: concentra a área, é mais
  difícil de acertar e **dói mais que o esbarrão e menos que a mordida**;
  gasta bem **mais sede** que correr (o vento, se ligado, sai junto e gasta
  fome). **Com alvo marcado a até ~1,5× o comprimento do bote**, ela pula
  **mirando nele** e ajusta o salto para cair no alvo; mais longe, pula
  reto na direção em que vai.
- **Habilidades por gesto, todas gastam fome:**
  - **tiro = fogo**;
  - **segurar parado = cavar cratera** (o "escavar" antigo deixa de
    existir);
  - **correr = água:** no seco deixa rastro de água; sobre a água, corre por
    cima dela;
  - **pular = vento**, com força de **duas vezes um vendaval** (o de hoje
    está fraco demais).
  Cada uma liga e desliga num **seletor de habilidades** nas configurações.
- **Traço e afinidade:** com afinidade baixa ela **hesita e às vezes larga a
  rota**; com alta segue na hora. Nunca trava o jogo por completo.

## Comer, beber e dormir

Conceito polido com o operador em 2026-12-17.

- **Comer com fome controlada:** tocar no comível o marca, e ela vai comer
  (pela regra da marca, acima).
- **Instinto de fome:** fraco enquanto a fome não está baixa e cada vez mais
  forte conforme ela cai: ela **desvia sozinha para o comível conhecido mais
  perto** e ignora cada vez mais os comandos que a afastam dele.
- **O que repõe:** tudo repõe fome pelo tamanho; **fruta suculenta dá também
  um pouco de sede**; a **presa (carne) dá mais fome**.
- **Beber é automático** na beira da água.
- **Tóxico:** liga o **ícone de envenenado** no canto da caixa (dano baixo
  por segundo por um tempo, gastando sede), como frio e queimadura.
- **Recusa em graus:** depois de passar mal, ela recusa aquela espécie, e o
  grau de recusa cresce a cada repetição. No grau alto, só obedece com
  afinidade muito alta — e mandar comer veneno **reduz a afinidade**.
- **Dormir é com toque no animal:** com o sono abaixo da metade (ou à noite
  com menos de 80 %), tocar nela a faz deitar. **Sombra de árvore** e **mata
  fechada** são os lugares bons; em **campo aberto** ela também deita, mas
  recupera mais devagar e fica exposta. Sono zerado: ela vai dormir sozinha
  (ver a barra).

## Frutos e pasto

Conceito polido com o operador em 2026-12-17.

- **Menos frutos, mais destaque:** cerca de **metade dos frutos por árvore**
  de hoje; o **maduro** fica mais saturado e ganha um **contorno ou brilho
  leve** que se lê de longe (no Natural e no Artístico); o verde não tem
  destaque.
- **Derrubar:** **correr esbarrando** na árvore ou a **rajada do pulo
  (vento)** balança a copa e derruba **1 a 3 frutos maduros** por balanço;
  esvaziar uma árvore pede vários balanços, e cada um gasta pela receita da
  ação (sede na corrida, fome no vento).
- **No chão:** o fruto derrubado ou caído sozinho se come pela marca; fica
  bom **2–3 dias de jogo**, depois **apodrece** e some; o podre comido faz
  mal leve (ícone de envenenado curto).
- **Nutrição, do mais para o menos:** **carne > fruta e verdura > pasto**.
  A fruta dá também um pouco de sede.
- **Pasto:** a dieta **herbívora** come grama em qualquer lugar, sozinha,
  como bebe água; o **herbívoro de grande porte** (arquétipo, músculo) gasta
  em troca muita fome e sede em tudo. No esqueleto a dieta se troca nas
  configurações ([comida mínima](ecossistema.md#comida-mínima-e-microfauna)).

## Perigo e caça

Conceito polido com o operador em 2026-12-17, para refazer o E4.

- **Quem ataca:** os [caçadores](#caçadores), abaixo.
- **Aviso:** quando o predador entra no raio de caça, um **ícone de
  alerta** aparece no canto da caixa e a criatura se vira para ele (o começo
  da linguagem corporal).
- **Defesa:** marcado o predador, o **tiro de fogo o fere e o afugenta**;
  ferido, ele foge e volta mais tarde. Matá-lo exige vários tiros, e cada
  tiro gasta fome: defender-se é uma escolha de gasto. Correr, pular e água
  funda continuam como fuga.
- **Mordida:** com alvo marcado e perto, ela **para e morde** (gasta fome;
  dano reduzido com a fome zerada); em movimento, o ataque dela é o
  esbarrão (ver [caçadores](#caçadores)). Serve para a presa e para se
  defender.
- **Caça:** marca a presa; ela persegue sozinha se a afinidade deixa, senão
  o jogador a leva com traço e corrida; ao alcançar, morde e come (a carne
  dá mais fome).

## Caçadores

Conceito polido com o operador em 2026-12-17. Substitui o predador genérico
que aparecia a qualquer hora: cada caçador **vive num lugar** e ataca **por
um motivo**, e o jogador aprende a ler os dois.

- **Lugar de afinidade:** cada caçador tem uma área de ronda em volta de um
  lugar que ele habita por afinidade — um lago pequeno, uma nascente, um
  bosque, um capão de mata. Pode ter ou não um ninho, e pode ter ou não
  filhotes no ninho ou em volta. Dentro da área ele é agressivo; fora, recua.
- **O caçador também pode ser herbívoro.** Os motivos:
  - **carnívoro:** fome, território, disputa de comida e defesa da cria;
  - **herbívoro:** território ou manada e defesa da cria — nunca fome.
- **Motivo → padrão (previsível ao olhar básico):**
  - **fome** = emboscada (parado, agachado no capim ou na mata) e, se
    falhar, perseguição;
  - **território** = rodear e expulsar até a borda da área;
  - **disputa** = vai direto na comida, não nela;
  - **cria** = fica entre ela e o lugar e investe se ela insistir;
  - **herbívoro** = aviso (bufa, cava o chão, abaixa a cabeça) e, se ela não
    recua, investida em linha reta, forte e desviável com um pulo de lado;
    não persegue longe;
  - **grupo** (matilha: um empurra, outros cortam a fuga) só em espécies
    sociais, no músculo.
  O jogador lê o motivo pela **postura e pelo ritmo**, sem ícone sobre ele:
  é o treino do olhar para a linguagem corporal.
- **A dieta dela muda o trato:** para o carnívoro, criatura **herbívora é
  presa** (caça para comer); **carnívora é concorrente** (disputa presa e
  território, briga e expulsa, raramente persegue até matar); onívora fica
  no meio.
- **Disputa é só pela carne** (presa e carcaça); o carnívoro não guarda
  fruto. **Herbívoro ferido revida** com investida na hora (operador,
  2026-12-17). Números de tempo e dano seguem provisórios até um lote de
  ajuste depois do teste do E6.
- **O caçador tem fome e fôlego:** saciado, ignora a criatura fora do
  território; faminto, arrisca mais. Na perseguição ele cansa: vence quem
  aguenta mais.
- **Como lidar, além de fugir e lutar:**
  - **ceder a comida** — largar a presa ou o fruto e sair; ele fica com a
    comida e para;
  - **esconder-se** — parada na mata densa ou no capim alto, ele perde o
    rastro;
  - **usar o terreno** — água funda, pulo para o alto, fogo entre os dois;
    cada caçador tem um ponto fraco de terreno;
  - **intimidar é automático** — não recuar ou avançar às vezes faz ele
    ceder; a chance cresce com o **tamanho dela em relação a ele** e com a
    **vida dela**, e cai com a **fome dele** e com a **proximidade do lugar
    dele** (perto da cria quase nunca cede).
- **Ataques do caçador** (operador, 2026-12-17): os **mesmos movimentos
  básicos da criatura** — morder, esbarrar, correr, acelerar, saltar,
  atirar e usar uma habilidade parado —, com as mesmas limitações óbvias
  (**parar** para morder, para carregar o tiro e para a habilidade parada).
  A diferença é o **tempo de preparação**: cada ataque marca uma **zona
  vermelha no chão** que carrega e depois o golpe cai nela.
  - **Preparação** de ~1 s no começo (lento de propósito), ajustada por
    espécie: mordida e esbarrão um pouco mais rápidos, tiro e habilidade
    parada mais lentos.
  - **Esbarrão** é o ataque em movimento (o animal com garra arranha nele):
    mostra a **linha** carregando; desviar dela escapa.
  - **Mordida** exige parar: mantendo a caminhada ela já costuma sair da
    área (o tamanho da área muda por animal).
  - **Salto (bote):** a zona aparece **onde ele vai pousar**; sair dela
    antes de carregar escapa. Serve para fechar distância.
  - **Emboscada** é a exceção: a zona aparece, mas carrega na **metade do
    tempo** — quem não viu o caçador agachado leva a mordida.
  - **Dano:** mordida > salto > esbarrão; o esbarrão dói pouco mas é o mais
    frequente; garra aumenta o dele.
  - **No esqueleto, só os ataques físicos;** tiro e habilidade parada ficam
    para caçadores com elemento, no músculo.
- **Quem percebe o ataque escapa.** A fuga normal vem quando o caçador
  **cansa** ou **avalia que o esforço não vale** (longe demais do lugar
  dele, esforço gasto ou a gastar); a corrida dela (sede) só **acelera** o
  desvencilhar, em vez de ser a única saída.
- **A criatura tem as mesmas limitações:** para para morder, atirar e usar
  a habilidade parada; em movimento, o ataque dela é o esbarrão. A zona
  vermelha é só do caçador.

- **No esqueleto: um de cada**, em forma simples — um **carnívoro
  solitário** e um **herbívoro de manada**, cada um com o seu lugar de
  afinidade. A matilha e a fauna variada ficam para o músculo.

## Fases e relatório

Conceito polido com o operador em 2026-12-17, para refazer o E5.

- **O relatório abre quando ela dorme à noite** (pelo toque, em lugar bom ou
  ruim): dormir é a porta do ritual. Ele traz **3 opções vindas do que ela
  viveu** (o que mais fez: correr, nadar, pular, passar frio, caçar…).
- **Noites acumulam, a lua aplica:** cada escolha noturna soma peso a uma
  opção; a mudança acontece **na troca de fase da lua (a cada 7 dias)**,
  sorteada pelos pesos (favorece, não garante). Sem escolhas, o que ela
  viveu decide sozinho.
- **Cada mudança tem três camadas:** **especialização** (a receita de gasto
  na barra, ex.: correr gasta menos sede), **adaptação** (os números do
  corpo, ex.: velocidade) e **evolução** (a mudança física — a principal,
  que leva ao arquétipo). No esqueleto a evolução é **nome e efeito**,
  escrita no relatório; o modelo do lobo não muda.
- **O tema das escolhas muda com a fase:**
  - **bola de pelo:** moldar o **arquétipo** (classes de partes: locomoção,
    cobertura, dieta, sentidos e o que o arquétipo pedir);
  - **filhote:** moldar o **elemento inicial**; no jogo, libera uma
    habilidade a cada tantos dias. **No ambiente de teste as quatro (fogo,
    água, vento, cratera) ficam liberadas** pelo seletor;
  - **adulto:** o **desempenho** e, raramente, o segundo elemento.
- **Aperfeiçoamento do adulto** (músculo): usar uma ação melhora os números
  dela — velocidade, pulo, dano — sem mudar nada no corpo. Supera o
  descarte da "evolução por vivência" (P5), que era outra coisa.
- **Frio e molhado:** molhada (chuva ou água), o frio começa mais cedo e dói
  mais; copa e mata abrigam da chuva.

## Afinidade mínima

Decisão do operador (2026-12-17): o esqueleto tem controle direto, mas uma
**afinidade oculta e mínima** já entra, com mudanças sutis para cima e para
baixo. É o começo do [vínculo](#vínculo); o resto dele segue no músculo.

- **Sobe:** necessidade atendida (levá-la a comida, água ou lugar de dormir
  quando precisa) e tempo junto explorando.
- **Desce:** sobretudo **tempo com necessidades baixas sem atender**; também
  comandos demais e mandar comer o que ela recusa.
- **Pesa em:** seguir a marca sozinha, hesitar no traço, obedecer comer o
  recusado. O sono controlado sobe a afinidade de forma temporária.

## Vida e morte

- A morte é **permanente**, mas a história permite alguns **salvamentos de
  emergência**: cargas **invisíveis**, bem exclusivas, que só se ativam em
  condições específicas. Depois de gastas as cargas, a morte não tem volta.
- **Depois da morte:** se a criatura teve **descendente**, o jogo segue com
  ele. Se não teve, começa uma **nova bola de pelo** no mesmo mundo.
- **Ainda aberto:** quais condições ativam uma carga e quantas existem.

## Vínculo

- O vínculo leva do sinal ao controle direto e cresce com três coisas:
  **cuidar das necessidades** (guiar até comida, água e abrigo quando ela
  precisa), **sinais coerentes** (o sinal que leva a algo bom reforça; o que
  leva a nada ou a perigo enfraquece) e **tempo junto e exploração**
  (descobrir lugares, passar noites perto).
- Proteger do perigo **não** foi escolhido como fonte de vínculo.

## Elementos

- A [tabela 5×5](tabela-elementos-criatura.md) **fica**, mas é outro tipo de
  desenvolvimento, **só da fase adulta**. O corpo (arquétipo) é moldado uma
  vez, devagar, pelo relatório. O elemento vem de **ações ativas** e pode ser
  **feito e refeito** com mais fluidez: é a **build de habilidades**, que o
  jogador troca com mais liberdade do que troca o corpo.
- A fonte provável é a **comida** ou o **combate**, e deve **incentivar a
  exploração e a atividade no ecossistema**. Ainda não está decidida.
- A tabela de hoje foi escrita para um jogo de combate (vantagem de um
  elemento sobre outro, ultimates). Ela precisa ser revista quando o item
  entrar.

## Genoma e linhagem

- **Poucos genes legíveis.** Como todo filhote começa como bola de pelo,
  qualquer que seja a espécie dos pais, o **corpo não é herdado**: o
  descendente pode ter arquétipo diferente dos pais. O que passa adiante são
  **traços de personalidade** e **traços independentes do arquétipo**, como
  bônus ou tendências.

## Ciclo de vida e reprodução

- **Ritmo das fases:** a **bola de pelo** dura cerca de 1 semana (~45 min
  reais), o **filhote** cerca de 1 estação (~3 h), e o resto da vida é
  **adulto**.
- **A vida total é proporcional à de animais reais.** Um canídeo de 10 a 13
  anos, com o ano de 12 h, vive de 120 a 150 h reais. O jogador médio **não
  verá a criatura morrer de velhice**: a morte comum vem de perigo, fome, frio
  etc. A velhice existe, mas é rara.
- **Descendente:** só na **fase adulta**, com um **parceiro da fauna** do
  ecossistema e sob condições (estação, saúde, vínculo; a detalhar). Nasce
  uma bola de pelo que herda traços dos dois (ver genoma).

## Fonte dos elementos

- **Comida rara num lugar certo** carrega o elemento. Por exemplo: fruto da
  serra queimada, peixe do lago congelado, cogumelo do pântano. Para os
  carnívoros, **caçar e comer são a mesma coisa**, então a caça também é
  fonte: a presa traz o elemento do lugar onde viveu. Trocar de comida troca
  a build.

**Descartados:** evolução por vivência P5, fatia vertical P7, loop diário P8,
afinidade do modelo antigo, adversário provisório, troca de ator P29 e
otimização antiga P25.
