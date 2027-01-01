# Desafios — pontos de interesse, eventos e a base das mecânicas

Estado: decidido-não-implementado

O que o jogador resolve no mundo, e com que física. Decidido pelo operador, salvo o marcado como proposta. A premissa, os desequilíbrios, as formas e os elementos estão no [núcleo](nucleo.md).

## Regras de todo desafio

- **Todos têm um quebra-cabeça ou uma lógica a resolver.**
- **O problema é físico, nunca roteiro:** ele é um estado do mundo, e o que o mudar pelas mecânicas do jogo resolve, mesmo por um jeito que ninguém previu. A chuva pode apagar o incêndio; sem as árvores em volta, o raio cai na que sobrou.
- **Sempre dá para resolver** com qualquer elemento ou com nenhum; com o oposto à tarefa, é muito mais complexo.
- **Combinar elementos é bônus,** nunca exigência: resultado melhor ou caminho mais simples.
- **Nenhum jeito vence tudo com facilidade:** cada método tem a sua dificuldade em cada tarefa, como dias enchendo a nascente até transbordar, ou a terra que rende pouco em água funda. Vencer pelo jeito mais difícil também é o jogo.

## Base das mecânicas

Fechada por enquanto: sete propriedades que valem para tudo, e que elementos, clima e animais mudam.

1. **Molhado ou seco.**
2. **Queima ou não.**
3. **Peso.**
4. **Firmeza.**
5. **Altura.**
6. **Temperatura:** evapora, resfria, congela, derrete.
7. **Atratividade:** alta, atrai (alimento, carisma) e também chama o caçador ou a atenção dele; baixa, espanta, faz fugir e mostra medo. Vento, fogo e certas habilidades ou ações mais dinâmicas podem assustar os animais.
   - O susto é forte e passa logo; o carisma é lento de ganhar e dura, e assustar muito a mesma espécie o gasta.

### Vento e fogo (VF1)

Regras e visual fechados com o operador; o de hoje está no [guia](../guias/clima.md#campo-de-vento).

- **O vento forte empurra conforme o peso** (decidido pelo operador): folha, semente, fumaça e brasa voam; o bicho pequeno é arrastado; o grande também é empurrado, bem menos, conforme a escala do vento.
- **O vento do clima é de escala pequena e muito difuso** (decidido pelo operador): só leva o que é pequeno e leve. Empurrar bicho é do vento das habilidades. **Vento não se desenha com linha,** nem o das habilidades: mostra-se pelo ambiente e, se preciso, por vapor esparso, como fumaça.
- **O vento em lâmina corta** (decidido pelo operador), bicho ou coisa: é o objetivo dela, com poder de corte fraco. O fino (capim alto, cipó, galho, árvore fina) sai num golpe, e a árvore grande, em dois ou mais; pedra fica inteira. Proposta: ela se vê pelo corte que abre.
- **A árvore cortada tomba para o lado do golpe** e fica no chão como tronco (decidido pelo operador); queda simples primeiro, acabamento depois.
  - **No chão** (decidido pelo operador, [imagens](https://github.com/jonathasptbr-gh/Projeto-Galapago/blob/claude/vf1e-imagens/LEIA.md)): a copa guarda quase todo o volume do lado do céu e amassa só onde encosta no solo.
  - **No baque,** folhas voando, poeira e galhos miúdos. O toco tem corte redondo, em cor de madeira discreta.
  - **Quem está no caminho** é empurrado de lado, só o bastante para sair do tronco; não se fere por enquanto. O mato cortado fica cortado até a rebrota (item 20).
- **O fogo fere todos,** menos quem está com o elemento fogo: a conta já existe, e a criatura perde vida por ela na E6g. No chão queimado, carvão e cinza em pó, como na [imagem da chama](https://github.com/jonathasptbr-gh/Projeto-Galapago/blob/claude/vf1-grao/ensaio-vf1-grao/LEIA.md), com poucas brasas, macias (operador).
- **A chama nasce de uma base larga, grudada no chão e unida de uma à outra** (decidido pelo operador), com as pontas de cima mais finas: nada de chama que flutua. Ela não se abre para mostrar o animal nem o inimigo.
- **A fumaça se vê até onde ela age** (decidido pelo operador), sobe mais e fica no ar por mais tempo depois do fogo. O jeito dela fica. Com a fumaça menor junto do chão (R66), a área em que ela esconde e espanta encolhe junto.
- **A fumaça sobe e vira nuvem** (decidido pelo operador; R66): bem menor junto do chão, e só focos pequenos depois do fogo. Passa um tempo na altura que se vê, sem ficar na tela; a que dura fica acima da vista, escurece o lugar e faz sombra, amorfa e pouco precisa.
- **A fumaça avisa de longe** (decidido pelo operador): falta a fauna de grande porte reagir a ela, na E6c.
- **Etapas** (divisão do agente):
  - **Cada forma de vento entra com quem a usa,** ao lado do anel no [vento local](../guias/clima.md#campo-de-vento): o peso pequeno e o grande, na E6b, que empurra o corpo; faixa que inverte, sucção que acompanha um corpo, coluna que sobe (e a parte que sobe na resposta) e ar parado, na E6e.
  - Depois: **VF1d**, o que falta do [desenho do fogo](../guias/render.md#chama-e-fumaça): a chama e a fumaça acima, a queimada em pó, o capim que some por sorteio e as flores e plantas miúdas que queimam junto; **VF1e**, corte e queda da árvore (até a E6e).

## Pontos de interesse

- **O que são:** monumento ou elemento físico do mundo.
- **Os que agradaram:** nascente entupida, árvore gigante sufocada por cipó e pedras que cantam.
- **São puzzles físicos naturais** (decidido pelo operador): nada de círculo de pedras nem de exigir muitos elementos. O que se explora são os combos.
- **O monumento** não é ruína de gente, é natureza certinha demais, indício da simulação.

## Marcos, mapa e rumo

**Decidido pelo operador:** os marcos servem para renascer e se localizar, e um mapa permite se localizar e marcar pontos. O mundo é grande, e a câmera de cima mostra pouco horizonte. O que não está marcado é proposta.

- **O recanto é a base** (decidido pelo operador): só ali se troca de animal e se monta a [build](combate.md#animal-e-recanto).
- **O marco é um recanto** (decidido pelo operador): um lugar pequeno, bonito e seguro, planejado como um mini jardim, às vezes isolado, às vezes mais aberto. O jogo começa no primeiro.
  - Dois tipos aprovados em imagem ([ensaio](https://github.com/jonathasptbr-gh/Projeto-Galapago/blob/claude/e6h-recanto/ensaio-recanto/LEIA.md)): vale com riacho; clareira com lagos e uma entrada só, com árvore alta só atrás da toca. Um a cada ~600 u (3 minutos a trote).
  - **100% seguro e abastecido:** o fogo nunca entra; sempre planta da estação, e água com peixe ou bicho por perto para o carnívoro.
  - **A toca muda com o lugar:** barranco no vale, raízes na mata, laje no campo e na pedra. É um bom lugar para fazer um ninho, não o ninho de outro animal: sem palha, só terra limpa e umas folhas soltas. No vale ela precisa ler melhor de cima.
- **Entra no mapa quando ele o acha,** e caçador não entra nele. Deitar é interagir com a toca, e ali se dorme ([código que serve](nucleo.md#tempo)).
- **Renascer** (decidido pelo operador, sem casulo): no recanto conhecido mais próximo de onde caiu. A tela escurece, e ele acorda na toca, estações depois, no animal que o jogador escolher.
- **Menu do jogo** (decidido pelo operador, para o futuro): o fundo é o próprio animal dormindo ali mesmo, onde a pessoa saiu, em recanto ou não. Iniciar não troca de tela: as opções se fecham, e ele acorda.
- **O mapa é a memória dele** e continua depois da morte. Começa vazio e desenha só o que foi visto: rios, montanhas, marcos, onde vive cada animal e onde nasce cada planta de elemento. Do alto se vê mais longe.
- **Abrir** (decidido pelo operador): afastar a câmera com dois dedos além do limite; o mundo vira mapa, no mesmo rumo da tela, e o jogo espera.
- **Rumo:** um toque no mapa marca o ponto, um por vez. Uma marca na borda da tela mostra a direção ao parar ou virar, e some. Sem número de distância.
- **O mundo também orienta:** pássaros em círculo sobre um recanto, trilhas de animais que levam à água.
- **Fora, por enquanto:** viajar na hora de um recanto a outro.

## Eventos

- **O que são:** situação que pede ação, ou emergência.
- **Os que agradaram:** incêndio rumo aos ninhos, enchente que ilha a manada, praga e animal descontrolado.

## Pequenas interações não motivadas (decidido pelo operador)

O que se faz onde se está, sem evento. **Constantes e reativas:** ninguém pede nada; o jogador mexe e o mundo responde. O mundo precisa ser detalhadamente interativo, e a criatividade do jogador faz o resto.

Três regras que se combinam, em vez de cenas prontas:

1. **Tudo o que se mexe muda algo de verdade** no mundo, pela [base das mecânicas](#base-das-mecânicas).
2. **Cada animal tem o que quer, o que teme e com o que brinca,** e por isso reage a qualquer coisa, até ao que ninguém previu.
3. **Quem é afetado vem até o jogador,** sem aviso na tela.

Exemplos:

- **Consequência do que ele fez, querendo ou não:**
  - barrar o rio forma uma represa e seca o rio à frente, e os animais vêm confrontá-lo para que resolva;
  - derrubar uma árvore o deixa protegendo os filhotes até a mãe vir buscá-los;
  - o incêndio que ele criou é dele para lidar.
- **Descoberta:** tocas e cantos com objetos brilhantes ou com animais escondidos, que brigam ou brincam com ele.
- **Brincadeira:** animais que passam correndo e deixam um rastro para ir atrás.
- **Objetos estranhos ou diversos** para pegar e levar para perto dos animais, para ver a reação de cada um.

## A nascente entupida (primeira prova do jogo)

Fechada pelo operador, que a quer junto da revisão das nascentes (R47, no [Estacionamento](README.md#estacionamento)): ali já se pedem o lago represado e os diques de tronco e pedra.

- **O problema é um estado:** a água não chega à lagoa. Chegou, está resolvido.
- **Pistas:** faixa de capim amarelo no verde, leito de pedras seco e lagoa de lama rachada; subindo o leito, chão encharcado e água presa atrás de troncos secos em cima e molhados embaixo.
- **O tamanho da prova:** um riacho curto, da nascente até uma lagoa.
- **Nunca duas iguais:** muda o que entope (tronco, pedra ou lama), se está seco ou molhado e a forma do lugar.

Caminhos já imaginados; são exemplos, não lista fechada:

| com | como |
|---|---|
| terra | abre a passagem, ou cava um desvio, que muda o caminho da água |
| fogo | queima os troncos secos; molhados, não pegam, então abrir a terra antes atrapalha. No vale seco o fogo se espalha |
| vento | seca o tronco para o raio, ou derruba uma árvore inclinada sobre a barragem |
| água, a oposta | enche aos poucos, por dias, até transbordar e levar tudo |
| nenhum | tira tronco por tronco, atrai um animal pesado ou espera a cheia da tempestade |
| dois juntos | vento e fogo queimam mais depressa; terra e fogo salvam a mata em volta |

**A volta:** a água desce na hora pelo leito; nos dias seguintes vêm o verde, os sapos e os insetos; ficam os copos-de-leite, fonte nova de água, e um animal novo para copiar.

**O que o jogo ainda não tem:** riacho que seca e volta (hoje rio não seca nem tapado), tronco que queima e abre passagem, árvore que cai, raio que busca o ponto mais alto (hoje é sorteado) e memória do que rebrotou.
