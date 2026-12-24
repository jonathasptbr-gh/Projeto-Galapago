# Núcleo do jogo — o que vem no músculo

Estado: decidido-não-implementado

O que já se joga (barra, toque e marca, comer, dormir, caçadores, fases, relatório, save da vida) está nos guias da [criatura](../guias/criatura.md) e da [fauna](../guias/fauna.md). Aqui fica o que falta, com as [perguntas abertas](#perguntas-abertas) no fim. A ordem é do [roadmap](../ROADMAP.md); a história está na [narrativa](narrativa.md).

## Premissa (regra do operador)

- **O jogador é uma IA dentro de um corpo biológico artificial**, um clone feito para ela explorar a natureza de forma natural. **Não há drone.** A partida já começa dentro do corpo, com bioma e motivo sorteados ou escolhidos.
- O motivo da troca: quase toda a gameplay é controlar o animal, então o jogador se identifica com ele, e não com quem cuida dele de fora. Prender o controle atrás de afinidade frustra.
- **Três relações, cada uma com uma função:** com o corpo, dominar ([sintonia](#sintonia)); com o filhote, cuidar ([filhote](#filhote)); com o pesquisador, conversar ([narrativa](narrativa.md#pesquisador)).
- **Uma criatura por vez.** O jogador não tem matilha nem recruta ninguém; com os outros animais há convivência e ajuda ocasional. Bando e matilha são só da fauna.

## O que o esqueleto ainda responde (E6)

Sobreviver nesse corpo é interessante, e o mundo de hoje dá motivo para explorar? A resposta decide a ordem do músculo. Até lá o esqueleto não muda: controle direto, com uma afinidade mínima e oculta que é o começo da sintonia.

## Sintonia

O antigo vínculo com a criatura vira a sintonia da IA com o corpo que ela habita.

- **O corpo tem instintos próprios** que competem com a vontade da IA: o instinto de fome, a recusa do tóxico, o desmaio de sono, a hesitação no traço. "Meu corpo ainda não me obedece" frustra menos que "meu bicho não me obedece".
- **Com a sintonia, o controle fica mais pronto e direto**, até largar o caminho desenhado e controlar o corpo direto. Nunca trava o jogo por completo.
- **Cresce com** a necessidade atendida a tempo, sinais coerentes (o que leva a algo bom reforça; o que leva a nada ou a perigo enfraquece) e tempo de convivência e exploração. Escapar do perigo não conta (decisão do operador).
- **Mandar contra a vontade do corpo cansa mais:** o comando já gasta sono; o que contraria o instinto gasta mais.
- **Treino pelo uso**, como exercício: correr dá velocidade, nadar dá força na água, esforço dá fôlego. Hoje só o adulto treina, e só velocidade, pulo e dano.

## Saúde completa

- **Linguagem corporal** para o que não está na barra: medo, vontades e personalidade (postura, orelhas, andar, som). O medo não entra na barra.
- **Salvamento de emergência:** poucas cargas, invisíveis e raras, que só se ativam em condições específicas. Gastas, a morte não tem volta.

### Modo foco (decidido pelo operador)

- **Entrar:** desenhando a rota, o dedo para na tela por cerca de 1 segundo (o tremor não conta). Segurar parado sem ter desenhado continua sendo da habilidade, e segurar com rota, da corrida.
- **Sair:** voltar a desenhar, e a rota segue de onde estava, ou soltar o dedo, e ela anda a rota desenhada. A cor volta na hora.
- **No foco:** a tela acinzenta aos poucos e o tempo quase para (~0,2×). Não custa nada à criatura.
- **A marca tem a cor da barra que ela enche**, lida da mesma fonte (`CORES_BARRA`, com o tom do bioma), nunca copiada:

| marca | cor | o que é |
|---|---|---|
| comida | amarelo da fome | fruto, pasto que ela come, presa e carcaça |
| água | azul da sede | água que se bebe |
| descanso | roxo do sono | abrigo que faz dormir melhor: hoje copa cheia e árvore caída; no futuro a toca, que recupera mais e se marca mais forte |
| perigo | vermelho da vida | o que a fere: caçador, fogo |
| rastro e ponto de interesse | branco | o que não enche barra nenhuma |

- **Alcance:** só o que está por perto; o escondido atrás de algo aparece mais fraco. Não revela o mapa.
- Forma ou símbolo acompanha a cor, para ler sem depender só dela.

### Escalada (decidido pelo operador)

Quem joga sabe, antes de ir, se dá para passar. Vale em toda pedra e degrau, e não só na montanha.

- **Três alturas fixas**, medidas do pé ao topo do apoio e multiplicadas pelo porte da fase:
  - **degrau baixo:** sobe andando;
  - **altura média:** pula de apoio em apoio;
  - **altura maior, até um limite:** agarra a borda com as patas da frente e se puxa.
- Parede mais alta que isso, sem apoio no meio, não passa.
- **O traço responde:** enquanto se desenha, o pontilhado vira arco onde ela pula e muda de cor no ponto exato em que não passa.
- **Fiel ao caminho:** ela usa os apoios mais próximos do traço, em qualquer direção; não dá a volta nem escolhe outra rota. É menos preso que a [ponte](../guias/criatura.md): a automação só cuida do gesto.
- **Pulo com cara de pulo:** mira, agacha, salta e pousa com as patas na pedra e o corpo inclinado; nunca se joga contra o bloco.
- **Descida:** as mesmas regras, com limite de queda.
- **Pedra é o que se vê:** o apoio é o topo desenhado, sem parede invisível. O pulo gasta sede, como hoje.

### Barra em arcos (ideia em estudo, nada decidido)

O conceito da barra (a vida como corpo que aperta as necessidades) vale, mas a leitura pesa: a vida parece moldura, o vazio parece dano e a faixa ocupa a tela toda.

- **Barras em arcos no chão**, em volta do animal, um nível para cada: vida por fora, depois fome, sede e sono, sempre nessa ordem e com espaço entre os níveis. Cada arco estica e encolhe com o valor.
- **A vida que cai consome as necessidades**, mas o máximo delas não muda: a ideia é reabastecer a vida, e não um limite menor. Isso troca a regra de hoje, em que o ferimento baixa o teto dos três trechos.
- **A capacidade é o ângulo** (de 180° a ~300°), para comparar níveis de raios diferentes. Cresce por espécie e treino, e cada arquétipo ganha uma silhueta de barra.
- **Quando aparece:** escondida no jogo normal, inteira no foco e, no alerta, só o arco do alerta.
- **Risco:** quatro anéis finos podem embolar na câmera distante do celular; no foco podem ser mais grossos.

## Corpo e desenvolvimento

- **A espécie não é fixa:** o lobo de hoje é um dos arquétipos possíveis, não a criatura. Bola de pelo → filhote com arquétipo → adulto.
- **A bola de pelo é um slime peludo** ([desenho](../estudos/bola-de-pelo/conceito-1-slime.jpg)): low poly, sem pernas, anda quicando. Quatro estados: parada, carga (achata), salto (estica) e pouso (espalha); a carga e o salto são o bote. O espalhar do pouso mostra, sem dizer, que o corpo é artificial.
- **Filtro do ambiente:** o que ela viveu (terreno, bioma e faixa, clima, comida, perigos) limita as opções do relatório. Muito terreno aberto aponta para pernas. Hoje pesam as ações, o frio e a comida, não o terreno nem o bioma.
- **Relatório completo:** as categorias (locomoção, cobertura, dieta, sentidos, órgão) já existem. Falta que as três opções sejam formas de corpo, limitadas pelo filtro e escritas como análise ao pesquisador.
  Exemplo: "qual forma é mais provável: quadrúpede, bípede, seis ou mais pernas?". A escolha favorece, não garante.
- **A evolução muda o corpo de verdade.** No esqueleto ela é nome e efeito; o modelo não muda.
- **Dieta com corpo:** o herbívoro de grande porte pasta em qualquer lugar e, em troca, gasta muita fome e sede em tudo.
- **Ritmo real:** bola de pelo ~1 semana de jogo (~45 min), filhote ~1 estação (~3 h), o resto adulto. No esqueleto o filhote dura só uma semana.
- **A vida total é proporcional à de animais reais:** um canídeo de 10 a 13 anos vive de 120 a 150 h reais.

## Uma vida é uma partida (regra do operador)

- **A morte encerra a partida**, sem passar para outro corpo nem para o descendente.
- **O mundo lembra:** a próxima partida pode ser no mesmo mundo, com o filhote da vida anterior adulto, como fauna, e o pesquisador lembrando de você.
- **Modo infinito, separado da história:** nele dá para continuar evoluindo, rejuvenescer ou trocar de arquétipo.

## Filhote

Ele segue, imita e se distrai: aqui o descontrole é aceito, divertido e tem motivo. Vem por dois caminhos:

- **Órfão encontrado no mundo**, que adota você: um filhote natural da espécie dele ([cena](narrativa.md#o-filhote-órfão)).
- **Filho seu**, só no adulto, com um parceiro da fauna. **Nasce de vínculo e broto, nunca de cruzamento:** um ritual de convivência (brincar, dividir comida, dormir junto) deixa o corpo adaptável colher o DNA do parceiro e gerar um broto, uma bola de pelo nova. Nenhuma espécie é incompatível.
- **Nascer slime é só da linhagem do jogador.** A fauna se reproduz dentro da espécie (o lobo tem lobinho).

**Genoma:** poucos genes legíveis. O corpo não é herdado. Personalidade e tendências vêm do jogador; os traços do parceiro puxam o filho para o arquétipo dele; o ambiente onde o filho vive decide o resto, pelo filtro.

## A planta da metamorfose

Planta rara que permite trocar de espécie. É coisa natural daquele mundo, não magia; os animais também a usam, raramente.

- **O que faz:** devolve quem a come, jogador ou animal, ao estágio de slime. O corpo se refaz pelos sistemas de sempre: filtro do ambiente, treino pelo uso e relatório.
- **Como acontece:** num casulo ou no sono, numa toca ou abrigo. Quem está mudando fica exposto, então o lugar importa.
- **O que se guarda:** a mente (memória, personalidade, filhote e vínculos). A sintonia e os atributos do corpo velho caem, e o corpo novo precisa ser dominado de novo.
- **Onde:** só em lugares raros, específicos e escondidos, poucas por região. Um animal em metamorfose é uma cena rara e uma pista sutil.

## Elementos

- **É a build de habilidades**, feita e refeita com mais liberdade que o corpo.
- **A fonte é comida rara num lugar certo:** fruto da serra queimada, peixe do lago congelado, cogumelo do pântano. Para o carnívoro, caçar também é fonte: a presa traz o elemento do lugar onde viveu. Trocar de comida troca a build, e isso puxa a exploração.
- **Primário e secundário:** o primeiro dá a substância e a defesa; o segundo, o ataque, a mobilidade e o comportamento. O jogo de hoje tem quatro habilidades de teste (fogo, água, vento e cratera), que não são poderes definitivos.

Tabela para rever antes do item 13 (foi escrita para um jogo de combate):

| 1º ↓ · 2º → | Terra | Água | Ar | Fogo | Energia |
|---|---|---|---|---|---|
| **Terra:** denso, defensivo | Terremoto | Vegetal | Carapaça alada | Metal | Cristal |
| **Água:** fluido, adaptável | Lodo | Maremoto | Nuvem | Gêiser | Gelo |
| **Ar:** leve, veloz | Poeira | Tempestade | Furacão | Fumaça | Som |
| **Fogo:** agressivo, radiante | Lava | Brasas | Plasma | Explosão | Eletricidade |
| **Energia:** neutro, suporte | Fósseis | Ácido | Vazio | Luz | Mitológico |

- **Elemento repetido é catástrofe:** pico de poder, curto e caro (terremoto, maremoto, furacão, explosão).
- **Mitológico é a exceção:** forma única, inspirada em animais primitivos (*Tiktaalik*, *Anomalocaris*, *Hallucigenia*, *Opabinia*), sem partes intercambiáveis.
- **Energia sozinha é o animal real**, sem marca de elemento: o estado inicial e o de recomeço entre especializações.

## Cenário destrutível

- Hoje a cratera altera o solo, remove a flora e deixa escombro. Falta a resistência da árvore, a queda na direção do impacto, o tronco que vira obstáculo, a rebrota do que a cratera e a derrubada tiraram e o lugar transformado pelo conflito. Simulação determinística antes da animação.
- O fogo já queima, rebrota em dias e afeta a microfauna e os caçadores. Faltam fumaça, queimada que dure fora da janela, reação da fauna grande e combustível próprio de cada espécie de árvore.

## Perguntas abertas

1. **Elemento em que fase?** Uma decisão diz só no adulto, vindo da comida rara; outra, mais nova e já no esqueleto, dá o elemento inicial ao filhote pelo relatório e o segundo, raro, ao adulto.
   A premissa nova reforça a segunda: o relatório consolida arquétipo e elemento. Como isso combina com a build refeita pela comida?
2. **Velhice:** o clímax da história vem nela, mas a vida inteira leva 120–150 h e a velhice foi pensada como rara. A vida encurta, ou o clímax tem outro gatilho?
3. **Metamorfose e idade:** voltar ao slime reinicia a idade (rejuvenesce) também na história, ou só no modo infinito?
4. **Começo da partida:** bioma e motivo sorteados ou escolhidos? No mesmo mundo ou num novo?
5. **Controle direto na sintonia alta:** qual é o gesto no celular?
6. **Salvamento de emergência:** quais condições ativam uma carga, e quantas existem?
7. **Filho:** em que estação, com que saúde e com quanto vínculo o broto acontece?
8. **Elementos:** dois ou mais por criatura? A troca tem custo ou espera? A catástrofe é equipável ou só em certos momentos? Como se chega ao Mitológico?
   Há vantagem de um sobre outro (proposta antiga: terra > água > fogo > ar > terra, energia neutra), só no dano ou também no comportamento? O elemento se liga a marcos da história?
9. **Elementos no corpo e no mundo:** o elemento muda a aparência (partes, paleta, efeito)? O fogo dela acende o do mundo e a água dela enche a do mundo, como hoje?
