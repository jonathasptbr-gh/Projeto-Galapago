# Controles e câmera baixa

Estado: decidido-não-implementado

O jogo é o mesmo em todo controle: mesmas ações, habilidades e regras. O que cada gesto faz está no [núcleo](nucleo.md#movimento-curto-e-interação-decidido-pelo-operador); o que cada poder faz, nas [habilidades](habilidades.md).

## Quatro jeitos de jogar (decidido pelo operador)

| jeito | para quem | como anda |
|---|---|---|
| **Caminho** | celular, com um dedo | a trilha desenhada, desde o toque; é o padrão |
| **[Joystick invisível](../guias/criatura.md#joystick-invisível)** | celular, com uma ou duas mãos | controle direto, sem nada desenhado na tela |
| **Joystick na tela** | celular, com as duas mãos | controle direto, com botões |
| **Teclado e mouse** | computador | controle direto, sem caminho, com a mesma adaptação |

- **Dois modelos do joystick:** em pé, os controles ficam embaixo; deitado, um conjunto em cada lado da tela.
- **Nada de misto:** caminho que começa como joystick foi testado e recusado (operador), por ser inconsistente. O caminho é só trilha.
- **Escolhe-se em ⚙.** O invisível já é do jogo e basta por todo o esqueleto; o da tela, o teclado e o mouse vêm depois dele (operador). Os comandos são separados do gesto: todo jeito pede as mesmas ações.

## Mira

Com caminho, o alvo é o fim dele. Sem caminho (decidido pelo operador):

- **Toque rápido no botão:** a habilidade sai para a frente do animal.
- **Segurar e arrastar o botão:** a mira aparece no chão, e a habilidade sai ao soltar.
- **No computador:** a mira é o ponto do chão sob o mouse.

**No joystick invisível** (decidido pelo operador):

- **O toque começa a carregar.** Sem mais nada, o tiro sai para a frente dela no tempo de sempre.
- **Pôr o dedo de novo e arrastar, enquanto carrega,** move um marcador no chão, como o destino de uma caminhada, em vez de girar a câmera. O tempo da carga deixa de valer: o tiro sai ao soltar, no marcador.
- **Depois do disparo,** o toque simples abre o buraco, como hoje; segurar e arrastar só gira a câmera, porque o momento do tiro passou.
- **Esse gesto é um coringa,** conforme o tipo de tiro: uns aceitam só o segundo toque, outros a mira depois do disparo, outros tiros seguidos. Cada tiro diz o que aceita.
- **As mesmas ajudas do caminho:** câmera automática, desvio de obstáculo, pulo automático e travessia por pedras e troncos. O giro da câmera pode ser invertido em ⚙.

## Botões (proposta)

Quatro, para não cobrir a tela:

1. habilidade (o um toque);
2. pulo, esquiva ou bote (o dois toques);
3. correr; mantido, ativa a habilidade de movimento;
4. o ícone de interagir, que só aparece quando há algo a fazer.

O dedo no resto da tela gira a câmera. Falta escolher as teclas. Tamanho e lugar se acertam no aparelho.

## Câmera baixa (decidido pelo operador)

- **Não é a câmera principal:** a vista de cima segue sendo a do jogo. A baixa serve para aproveitar paisagem, cenário e a caminhada sob as árvores, e pode preparar as cavernas.
- **No fim da pinça,** a câmera desce até perto do chão, atrás do animal, com perspectiva, horizonte e giro livre para os lados e para cima e para baixo.
- **Joga-se nela com controle direto, sem caminho.** Proposta: quem joga com caminho usa ali o joystick invisível.
- **O mundo ao longe** é o R46 do [Estacionamento](README.md#estacionamento).
- **Ordem:** ensaio de imagens primeiro (vale, mata e montanha, com um horizonte simples, sem mexer no jogo). Aprovado, o mundo ao longe, medido no S24, e depois a câmera livre e o acabamento de perto. Tudo isso, com o ensaio, depois do esqueleto (operador).
- **Riscos:** o quadro mostra mais triângulos (abrir a lente a 45° já custou 2 a 3 vezes mais); grama, copa, sombra e água foram feitas para a vista de cima; a câmera não pode entrar em morro, tronco nem água.
