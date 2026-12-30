# Coop, live service e plataforma

Estado: decidido-não-implementado

Direção para o futuro (decidido pelo operador): nada daqui está na fila, mas o que se fizer hoje vai nesse rumo.

## Decidido pelo operador

- **Jogo grátis, com venda só de cosméticos:** skins de animal e de habilidade, acessórios e decoração do recanto. Nada que dê vantagem.
- **Coop, com conteúdo exclusivo.**
- **Sem troca entre jogadores:** não cabe num jogo de animais.

## O que o trabalho de hoje já respeita

1. A aparência do animal fica separada do corpo que joga.
2. O efeito visual da habilidade fica separado da regra dela.
3. Cada animal, habilidade e item tem um código fixo, que não muda com o nome.
4. O jogo roda local, sem servidor; conta, compra, rede e save passam por uma camada própria.

## O que se sabe do coop

- Dois navegadores conversam direto (WebRTC), sem servidor de jogo. O mundo sai da semente, então só as mudanças viajam.
- Lado a lado, **sem um celular que processe tudo** (operador): cada um cuida do seu animal e do que está perto dele, e avisa as diferenças. Bicho e fogo têm um dono por vez, que passa ao outro.
- Falta o aperto de mão: por QR code na tela, sem servidor, ou por um servidor mínimo, só para apresentar os dois.
- **Difícil:** os dois mexerem na mesma coisa; a passagem de dono sem salto; a queda da conexão; redes que bloqueiam a conversa direta.

## Perguntas abertas

1. Skins mudam a regra do [corpo albino](nucleo.md#formas)?
2. O que é o conteúdo exclusivo do coop?
3. Haverá PvP? Pede equilibrar todas as builds.
4. Proposta, a confirmar: sem caixas de sorte.
5. Quando entra o servidor de contas e compras, e em que lojas o jogo sai?
