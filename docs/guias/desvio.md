# Desvio na corrida

Correndo, o sagaz contorna o que vem pela frente e volta ao rumo, sem derrubar ninguém nem bater em árvore (operador).

É capacidade do animal: o bloco `desvia` das medidas, em [`corpos.json`](../../dados/corpos.json). Hoje só o lobo o tem; sem ele, o animal encosta e [contorna ou esbarra](criatura.md#contato-e-pulo-automático-r7). Andando, no ar, na ponte e na travessia, o lobo é como todos.

Arquivos: `sim/desvio.ts`

## Como ele escolhe

- **Olha à frente** (`olha_s`): prevê a linha que faria sem nada no caminho, seja o traço, o rumo do dedo ou o das teclas. Livre, ele a segue e nada muda.
- **Trilha:** se algo encosta nela, uma grade de etapas e faixas laterais acha o desvio mais barato. Custa sair da linha, abrir, mudar de abertura, passar perto (`folga_m`) e largar a trilha de antes: por isso ele se abre cedo, volta logo e não treme entre dois lados.
- **Vão em que o corpo cabe,** ele passa, rente. O obstáculo baixo que o pulo automático vence entra com um custo: ele o pula se contornar sai mais caro. No teclado não há pulo, e ele contorna.
- **Mais largo que a grade:** no caminho e no joystick, procura a volta antes de encostar (`_procurarAntes`, a mesma busca da [saída](criatura.md#contato-e-pulo-automático-r7)) e corre por ela; no joystick, só até `VOLTA_MAX_M`. No teclado, segue rente pelo lado que avança antes (`rodear`).
- **Sem passagem** (beco, paredão de frente), freia (`freia_m_s2`) e espera. Se o que fecha é o relevo, chega devagar, e o pulo e o contorno de sempre decidem.
- **Fim do traço coberto:** para ao lado. O embalo acaba antes do que está na frente.
- **Na curva,** o corpo se deita para dentro (`deita`, `deita_ate`).

O contato de sempre fica por baixo: o que ele ainda raspa, escorrega, sem esbarrão. Quem liga a trilha ao passo é o `Corpo` (`_desviar`).

**Conferir:** ⚙ › TELEPORTE › **MATA**, correndo; `desvio`.

## O que se move

`corpo.desvio.perigos` é a lista do que vem por aí: lugar, raio e para onde vai por segundo (`Perigo`). Ele se afasta de onde cada um vai estar quando passar ali.

- **Bichos:** o [sistema dos golpes](golpes.md#regra-e-dados) a enche a cada passo da corrida com os do chão por perto, menos os miúdos, os que estão mais altos que ele e os que nadam.
- **O golpe de outro animal,** quando existir, entra na mesma lista.

**Conferir:** `desvio` e `sistema_golpes`.

## Trocar

- **Outro animal que se desvia:** o bloco `desvia` nas medidas dele.
- **Mais cedo, mais longe ou mais solto:** `olha_s` e `folga_m`. Os pesos da escolha ficam em `sim/desvio.ts`.

**Conferir:** `desvio` e `pnpm exec tsc --noEmit`.

**Armadilhas:**

- A trilha se refaz a cada `REFAZ` passos, não a cada um: é o que cabe no quadro.
- Diante do relevo, não parar de vez: o pulo automático do degrau só sai no contato.
