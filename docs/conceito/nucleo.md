# Núcleo do jogo — o que vem no músculo

Estado: decidido-não-implementado

O que já se joga (barra, toque e marca, comer, dormir, caçadores, fases, relatório, save da vida) está nos guias da [criatura](../guias/criatura.md) e da [fauna](../guias/fauna.md). Aqui fica o que falta, com as [perguntas abertas](#perguntas-abertas) no fim. A ordem é do [roadmap](../ROADMAP.md); a história está na [narrativa](narrativa.md).

## Premissa (regra do operador)

- **O jogador é uma IA dentro de um corpo biológico artificial**, responsável pelo equilíbrio de um mundo vivo. **Não há drone.**
- **Aprende a forma dos animais** convivendo com eles e **absorve elementos** das plantas que come.
- **Com o que tem no momento, resolve os desequilíbrios** do ecossistema. Explorar e interagir são o jogo.
- **O corpo não tem necessidades nem idade:** não precisa comer, beber nem dormir e não envelhece, enquanto tudo em volta come, envelhece e morre. É indício da [simulação](narrativa.md#simulação).
- **Morre só por dano e volta** como slime a um mundo que seguiu em frente.
- Proposta, a confirmar: comer (pegar o elemento) e dormir (passar a noite) ficam como escolha; frio e calor não ferem aos poucos, e o lugar difícil pede a forma certa.

## Desequilíbrios

- Catástrofe, praga, área degradada. **Ignorado, piora; a natureza acaba se ajeitando, com perdas.**
- Nascem do ecossistema e têm mais de uma solução: a praga se resolve com fogo ou trazendo o predador dela.
- O desafio não é conseguir o elemento: é entender o que o lugar precisa e resolver com o que se tem. Para isso o problema se vê a tempo e o jogador sabe onde cada planta nasce.
- Os elementos também podem ser usados contra outros animais.

## Pontos de interesse e eventos (decidido pelo operador)

- **Ponto de interesse:** monumento ou elemento físico do mundo.
- **Evento:** situação que pede ação, ou emergência.
- **O problema é físico, nunca roteiro:** ele é um estado do mundo, e o que o mudar pelas mecânicas do jogo resolve, mesmo por um jeito que ninguém previu. A chuva pode apagar o incêndio; sem as árvores em volta, o raio cai na que sobrou.
- **Sempre dá para resolver** com qualquer elemento ou com nenhum; com o oposto à tarefa, é muito mais complexo.
- **Base das mecânicas** (fechada por enquanto): sete propriedades que valem para tudo, e que elementos, clima e animais mudam: molhado ou seco; queima ou não; peso; firmeza; altura; temperatura (evapora, resfria, congela, derrete); e atratividade.
- **Atratividade:** alta, atrai (alimento, carisma) e também chama o caçador ou a atenção dele; baixa, espanta, faz fugir e mostra medo.
- **Nenhum jeito vence tudo com facilidade:** cada método tem a sua dificuldade em cada tarefa, como dias enchendo a nascente até transbordar, ou a terra que rende pouco em água funda. Vencer pelo jeito mais difícil também é o jogo.
- **Combinar elementos é bônus,** nunca exigência: resultado melhor ou caminho mais simples.
- **Pontos que agradaram:** nascente entupida, árvore gigante sufocada por cipó, pedras que cantam e círculo de pedras. No círculo, a sequência existe porque a física pede (encher, aquecer, tapar, resfriar), não por senha.
- **Eventos que agradaram:** incêndio rumo aos ninhos, enchente que ilha a manada, praga e animal descontrolado.
- Proposta, a confirmar: o monumento não é ruína de gente, é natureza certinha demais, indício da simulação.

## Movimento curto e interação (decidido pelo operador)

- **Controle total:** o animal nunca anda sozinho, nem parado há muito tempo. Sem comando, fica onde está.
- **O começo do traço é um joystick:** enquanto é curto, não desenha caminho e move o animal direto, de bem lento até o passo normal, conforme a distância do dedo ao ponto em que tocou. Dedo parado ali mantém a velocidade; soltar para na hora, sem deslizar. O tempo corre normal.
- **Passando do limite, vira o caminho desenhado,** que começa limpo no animal, e com o mesmo dedo não volta a ser joystick. Traço rápido vai direto ao caminho, sem tranco. O caminho trota; segurar com caminho corre. O limite (cerca de um dedo de largura) se acerta no aparelho.
- **Interagir:** parado e perto de algo, um ícone mostra a ação (pegar, copiar, mexer), só o do item mais próximo; dois toques em qualquer lugar da tela interagem, sem tocar no item.
- **Andando, correndo ou em perigo** não há ícone, e dois toques são o pulo.

## Perigo e combate (decidido pelo operador)

- **A vida fica escondida** e aparece no perigo.
- **O combate tem motivo:** proteger uma espécie de predadores, controlar um animal agressivo ou descontrolado.
- Proposta, a confirmar: afastar ou acalmar basta, sem matar, e o descontrolado tem uma causa a achar.

## Formas

- **Duas vagas:** a forma atual e a anterior, com troca entre as duas. **Cada vaga tem o seu elemento, isolado** do da outra (decidido pelo operador). Experimentar um animal novo não traz arrependimento.
- **A forma se merece** pela convivência (acompanhar, beber onde ele bebe, defender), não por um toque. O animal agressivo não deixa chegar perto para copiar (decidido pelo operador).
- **O começo é a bola de pelo,** um slime peludo ([desenho](../estudos/bola-de-pelo/conceito-1-slime.jpg)): low poly, sem pernas, anda quicando (parada, carga, salto, pouso).
- **Cada animal usa o elemento do seu jeito:** um bisão e uma águia com fogo têm habilidades e estilos diferentes.

## Elementos

- **Independentes da forma:** qualquer animal com qualquer elemento.
- **Um em cada forma,** vindo de planta que em geral não se come. Tem carga, que se reabastece na fonte; comer outra planta troca.
- **A fonte nunca é uma planta só:** onde há uma, há várias juntas, para se abastecer (decidido pelo operador).
- O jogo de hoje tem quatro habilidades de teste (fogo, água, vento e cratera).

| elemento | planta | onde leva |
|---|---|---|
| vento | dente-de-leão | campo aberto |
| fogo | girassol | campo aberto |
| água | copo-de-leite: raro, disputa a margem com o junco sem mudar o visual | margem e brejo |
| terra | rosa-de-pedra | rocha e montanha |

A energia é o quinto; proposta, a confirmar: o estado neutro, sem planta.

## Tempo

- **Sem calendário nem hora na tela** (regra do operador): estação, lua e tempo passado se percebem pelo mundo.
- **Semana de 7 dias = uma estação;** o ano tem 28 dias (~3 h reais sem dormir, ~1,5 h dormindo), com o dia de ~6,4 min de hoje.
- **A lua gira em 9 dias,** fora do compasso da estação: cada verão tem noites diferentes.
- Dormindo, a noite corre acelerada; acordado, há mais tempo de jogo por ano.

## Morte

- Por dano, **volta como slime** depois de um tempo: as estações passaram, o que foi salvo cresceu e o resto mudou.
- **As formas ficam na memória** e são reaprendidas mais depressa.

## Em espera

Ficaram para depois (operador); o que se segue é ideia, não decisão.

### Filhote

Órfão encontrado no mundo ([cena](narrativa.md#o-filhote-órfão)) ou broto de vínculo com um parceiro da fauna, nunca de cruzamento; poucos genes legíveis, o corpo não se herda.

### A planta da metamorfose

Planta rara que devolve ao slime. Com a troca de formas, talvez fique sem função.

## Saúde completa

As barras de fome, sede e sono saem com as necessidades. **A rever com o operador** o que foi escrito com elas: as cores do modo foco, a barra em arcos, o gasto do pulo e o porte por fase. A afinidade e o instinto de hoje, que desobedecem ou andam sozinhos, saem com o controle total.

- **Linguagem corporal** para o que não está na barra: medo, vontades e personalidade (postura, orelhas, andar, som). O medo não entra na barra.
- **Salvamento de emergência:** poucas cargas, invisíveis e raras, que só se ativam em condições específicas.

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

A vida como corpo que aperta as necessidades vale, mas a leitura pesa: a faixa parece moldura e ocupa a tela toda.

- **Arcos no chão** em volta do animal: vida por fora, depois fome, sede e sono. O ângulo é a capacidade.
- **A vida que cai consome as necessidades** sem baixar o máximo delas, ao contrário de hoje.
- **Quando aparece:** escondida no jogo normal, inteira no foco e, no alerta, só o arco do alerta.
- **Risco:** quatro anéis finos podem embolar na câmera distante do celular.

## Cenário destrutível

- Hoje a cratera altera o solo, remove a flora e deixa escombro. Falta a resistência da árvore, a queda na direção do impacto, o tronco que vira obstáculo, a rebrota do que a cratera e a derrubada tiraram. Simulação determinística antes da animação.
- O fogo já queima, rebrota em dias e afeta a microfauna e os caçadores. Faltam fumaça, queimada que dure fora da janela, reação da fauna grande e combustível próprio de cada espécie de árvore.

## Perguntas abertas

1. **Desequilíbrios:** quais entram primeiro, como o jogador os percebe e o que se perde em cada um?
2. **Formas:** quais animais primeiro, quanta convivência cada um pede e o que o slime faz com um elemento?
3. **Carga:** quanto dura e se perde com o tempo?
4. **Relatório noturno e evolução por traços** (o que se joga hoje): ficam, mudam ou saem?
5. **Salvamento de emergência:** quais condições ativam uma carga, e quantas existem?
6. **Vaga e elemento:** ao aprender um animal novo, o elemento da vaga fica ou se perde?
7. **Sem a sobrevivência:** o que limita a corrida, o pulo e os poderes, e o que o jogador sente como pressão?
