# Combate, builds e raros

Estado: decidido-não-implementado

A luta é o motor para voltar ao jogo. O marcado como proposta espera o operador. Formas e gestos no [núcleo](nucleo.md), o que cada poder faz nas [habilidades](habilidades.md).

## A luta

- **De leitura** (decidido pelo operador): o caminho desenhado é a tática. O preparo do selvagem se lê, o jogador contorna, atrai ou encurrala, toca e aproveita a brecha ([preparo, golpe e brecha](ecossistema.md#teia-de-fauna-itens-7-a-9-a-validar-com-o-operador)).
- **Modo de combate** (decidido pelo operador): entra ao enfrentar um adversário e deixa o tempo bem lento.
  - Proposta: bem lento enquanto se lê e desenha, mais rápido quando o golpe sai.
- **Até 3 ou 4 inimigos** (decidido pelo operador). Na manada, a maioria só segue o grupo e não ataca. Proposta: no máximo dois atacando por vez.

## Abaixar-se (decidido pelo operador)

- **Sozinho:** sem comando, ele senta e depois deita, só no visual; qualquer comando o levanta na hora.
- **Segurar parado, sem ícone,** abaixa na hora: longe de tudo, deita; perto de bicho ou em combate, fica **sorrateiro**.
- **Sorrateiro:** o traço curto anda abaixado, bem devagar, e os bichos demoram mais a notar. Trotar, correr ou atacar desfaz.
- **Em combate, só some fora da vista:** em moita, junco, fumaça ou atrás de algo. O inimigo o procura onde o viu por último, e o ataque surpresa vale.
- **Na toca, deitar é dormir;** fora dela, é só descanso. Proposta: cada animal se abaixa do seu jeito (o lobo agacha, a cobra se enrola, a garça fica imóvel).
- **Etapas** (divisão do agente): poses e andar abaixado, na E6b (o lobo só tem o clipe `Idle_2_HeadLow`); o quanto os bichos notam, na E6c, a partir de `escondidaAgora`; o combate, na LU1.

## Força de cada animal (decidido pelo operador)

Vale para bicho, árvore caída e pedra solta, sem elemento; rocha presa no chão não sai.

- **Bisão** (só empurra) e **lobo** (agarra): [força](../guias/forca.md), [golpes](../guias/golpes.md) e [pedra](../guias/pedras.md).
- **Garça:** leva só o muito pequeno: galho, pedra miúda, peixe, esquilo.
- **Cobra:** não arrasta nem empurra. Um toque a enrola, e outro, ou andar, a solta. O que está perto decide, nesta ordem:
  - **alvo:** ela o agarra e imobiliza; nem a correnteza nem o vento levam o que ela prende;
  - **árvore, sem alvo ao alcance:** enrosca-se e sobe; outro toque a desce. O bote, de cima, cai no animal mais próximo;
  - **nada:** só se enrola e fica pronta. O bote dado assim alcança mais.

### O bisão é pesado (decidido pelo operador)

O andar, a curva e a inércia estão no [jogo](../guias/peso.md). O resto muda o que há [hoje](../guias/forca.md):

- **Não pula.** Andando, passa por cima do que é mais baixo que as patas; não empurra nada.
- **Tração ("4x4"), nos dois toques, que ligam e desligam:** cabeça baixa, devagar e de patas firmes, empurra tudo o que for maior que graveto. Ligada na corrida, trava as patas, desliza um pouco e para. Um toque segue sendo a chifrada.
- **Ré:** parado, com o joystick puxado bem para trás do corpo, ele anda de costas em linha reta, sem se virar, para tomar distância e bater de novo. Só andando; fora dessa direção, faz a curva de sempre.
- **Correndo sem tração,** no que é mais alto que as patas ele bate e para; o tronco anda um pouco, só do tranco. Árvore pequena cai.
- **Chifrada em árvore:** a pequena cai com uma, a média com duas ou três, inclinando a cada golpe; a grande também cai, mas com bem mais golpes do que o
  [corte](../guias/arvores.md#corte-e-queda) pede.
- **Sulco dos cascos** (as [marcas](../guias/peso.md#cascos-no-chão) já o desenham), só quando a pata desliza: na **derrapagem** (empurra e não mexe) e na **frenagem** (4x4 ligado na corrida). Empurrando o que anda, a pata não desliza.

## Motivo do conflito

A luta vem de um desequilíbrio, e afastar ou acalmar basta ([perigo e combate](nucleo.md#perigo-e-combate-decidido-pelo-operador)). Propostas:

- **Disputa:** a seca junta bisões e lobos na mesma água.
- **Defesa:** um predador ataca um ninho ou uma espécie que está sumindo.
- **Descontrole:** um animal come o elemento errado para aquele lugar e começa a destruir.

## Builds

- **Copiar o animal libera as habilidades dele** (decidido pelo operador). Lutar não é requisito para isso.
- **A build se monta no recanto, com calma, e é de um elemento só** (decidido pelo operador): as habilidades daquele elemento juntadas nas espécies que o jogador aprendeu. Gostar de um animal não dispensa conhecer os outros.
- **A habilidade copiada traz o efeito, e o gesto continua o do corpo** ([regra](habilidades.md#regras)): a mordida do lobo de fogo vira, no bisão, uma chifrada que incendeia.
- Propostas:
  - três espaços, os três comandos; uma build salva por elemento, que entra quando se come a planta;
  - a habilidade emprestada muda com o corpo: maior e mais lenta no grande;
  - o trio de um animal só mantém o combo; o misto ganha liberdade no lugar dele.

## Animal e recanto

- **A troca de animal é só no recanto** (decidido pelo operador): "com qual deles você quer acordar hoje?". Em campo muda só o elemento.
- Os recantos são as bases, e o jogo começa num deles ([marcos](desafios.md#marcos-mapa-e-rumo)).

## Raros e variantes (decidido pelo operador)

- O repertório cresce com **novas espécies**, aos poucos.
- **Animais raros, com habilidades raras, aparecem como evento.** Vencido ou acalmado em luta, o raro libera uma variante de habilidade.
- O evento nasce de regra, nunca de lugar fixo.

## Perguntas abertas

1. O modo de combate entra sozinho ao ser atacado, ou o jogador escolhe? Como se sai?
2. A carga do elemento se guarda ao trocar de animal no recanto?
3. A variante rara serve a qualquer animal ou só à espécie de origem?
4. O golpe de perto, sem tiro nem trava, basta na luta? Medir no primeiro protótipo.
