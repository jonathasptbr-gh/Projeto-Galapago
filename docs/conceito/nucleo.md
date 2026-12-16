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
- **Opção SOBREVIVÊNCIA** em ⚙, ligada por padrão; desligada, o jogo é o de
  hoje, para os testes de desempenho e de visual. As habilidades de teste
  (cratera, água, fogo, vento) continuam como ferramenta, não como mecânica.
- **Aceite de cada item:** dá para morrer disso e dá para evitar, jogando
  no celular.
- **Decisões do operador para o esqueleto** (2026-12-16): **controle
  direto**, como hoje — sinal e vínculo ficam para o músculo; sem comer ou
  beber, a criatura aguenta **~2–3 dias de jogo** (15–20 min reais) até
  perder vida; a nova bola de pelo nasce **na origem da semente**, no mesmo
  mundo; um predador genérico que aparece **a qualquer hora**, sem
  preferência pela noite.
- **Escolhas provisórias da direção**, mantidas pelo operador: dieta
  onívora; o fruto comido some até a regra da janela trazê-lo de volta (a
  memória do mundo é músculo); o relatório começa só com a categoria
  locomoção.
- **Fica para o músculo:** sinal e vínculo, cargas de salvamento,
  descendência e genoma,
  elementos, drone visível e camuflagem, fauna de verdade, cenas de adoção,
  desenho final da barra, linguagem corporal.
- **Não é a fatia vertical (P7, descartada):** a fatia é um pedaço do jogo
  polido; o esqueleto é o jogo inteiro em versão crua.

## Jogador, drone e criatura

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

- **Necessidades:** fome, sede, sono, temperatura (frio e calor pelo lugar,
  ligados ao mapa global) e segurança (medo de predador, fogo, tempestade).
- **Barra unificada, sempre visível:** uma barra grande de **vida geral** com
  as barras internas de **estamina, fome, sede e sono** dentro dela. Tudo é
  entrelaçado: perder vida reduz a estamina, e fome, sede ou sono sem
  reposição descontam vida e estamina. O desenho visual da barra é um item
  próprio.
- **Linguagem corporal** para o que não está na barra: medo, vontades e
  personalidade (postura, orelhas, andar, som).
- **Leitura do drone:** serve **só para o ambiente** (uma leitura rápida e
  pontual), não para o estado da criatura.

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
