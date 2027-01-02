# Elemento do animal

O animal do jogador nasce com a água na corrida e o vento no bote, em todos os animais, até existirem as plantas e as habilidades (operador). Um toque nele desliga os dois e outro liga. O que falta está nas [habilidades](../conceito/habilidades.md#regras).

Arquivos: `sistemas/elemento.ts`, `sim/elemento.ts`

- **Um dono só:** [`sistemas/elemento.ts`](../../web/src/sistemas/elemento.ts) guarda se está ligado (`ativo`). Todo efeito de elemento pergunta ali, e só os [comandos](criatura.md#comandos) o mudam (`alternarElemento`).
- **Começa ligado.** A escolha fica no aparelho, e vale também ao trocar de animal.
- **O tiro de ⚙** não depende dele.

## O toque nela

- **Onde:** no corpo como aparece na tela, da cabeça à cauda (voando, também de asa a asa), com `FOLGA_NELA_PX` de folga em volta, em qualquer zoom (`tocaNela`). O dedo em cima de outro bicho é do [golpe](golpes.md), mesmo colado nela; na folga, vale quem está mais perto do dedo. Inseto não conta.
- **Quando:** depois da janela do toque duplo, com o que estava sob o dedo ao soltar. Dois toques nela são o bote, e arrastar a partir dela traça o caminho, sem mexer no elemento.
- **Com algo na boca** também liga e desliga; para soltar, toca-se fora dela.
- No teclado, **Q**.

**Conferir:** testes `elemento` e `sistema_entrada` (o toque na tela, perto e longe, com o rato ao lado).

## O que muda

| | ligado | desligado |
|---|---|---|
| correr no seco | deixa um rastro de água (`rastroDeAgua`), que seca em poucos segundos (mais, onde ela passa de novo), apaga o fogo só onde passa e espanta os bichos | nada |
| correr na água | por cima dela (`correSobreAgua`), sem perder velocidade; parada, também para atirar ou barrada, cai nela | a vau ou a nado, como cada corpo sabe |
| bote | solta o [sopro](clima.md#sopro-do-bote-e-do-pulo) e [corta](arvores.md#corte-e-queda) por onde voa | só o corpo: derruba bicho, esbarra e assusta; no pouso do lobo, o tranco ainda solta o fruto perto |

- A poça do rastro não a ergue do chão nem a leva parede acima (`LAMINA_CORRENDO`, no [chão](../../web/src/sistemas/chao.ts)).
- Desligado em cima da água, ela afunda ali e segue no passo da água. A rajada das asas da garça é do corpo e fica.

**Conferir:** ⚙ › TELEPORTE › **LAGO**, correndo; testes `corre_na_agua`, `sistema_vento` e `sistema_corte`.

## O sinal

No corpo, curto, sem ícone (operador): ao ligar, gotas saltam dela em roda; ao desligar, ela se sacode e a água sai dos flancos (`gotasDoSinal`, `sacodida`). As gotas são grãos do [ar](clima.md#vento-visível), maiores e azuladas (`do_corpo`), para se lerem na câmera comum.

**Conferir:** um toque nela, parada e correndo; teste `elemento`.
