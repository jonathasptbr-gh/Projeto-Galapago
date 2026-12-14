# Núcleo do jogo — conceito

A premissa é: a criatura se desenvolve no ecossistema para sobreviver e
explorar, e **primeiro se constrói o mundo**. Este arquivo guarda as decisões
do workshop da Fase 3 (operador, 2026-12-14). É conceito, não autoriza código:
a ordem fica no [roadmap](../ROADMAP.md) e a história no
[estudo narrativo](../ESTUDO-CONCEITO-NARRATIVO.md).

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
- **Ainda aberto:** o que acontece depois da morte (segue a linhagem, se
  houver descendente? nova bola de pelo?), quais condições ativam uma carga e
  quantas cargas existem.

## Perguntas ainda abertas

- Elementos ([tabela 5×5](tabela-elementos-criatura.md)): se ficam, como se
  ligam aos arquétipos e ao relatório.
- Genoma: profundidade, e o que a linhagem herda.
- Vínculo: o que o aumenta e o que o reduz.
- Envelhecimento: o ciclo de vida não segue o calendário ano a ano.

**Descartados:** evolução por vivência P5, fatia vertical P7, loop diário P8,
afinidade do modelo antigo, adversário provisório, troca de ator P29 e
otimização antiga P25.
