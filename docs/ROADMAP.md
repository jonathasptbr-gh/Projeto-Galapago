# Roadmap

> Lista única do que fazer, montada pelo questionário do operador em
> 2026-12-04. O operador aprova um item; o agente executa até o fim (código,
> teste, guia, commit e publicação) e só para em decisão de design, gasto ou
> mudança de escopo. Ordem sugerida pelo agente; o operador pode trocar.

**Foco:** construir o mundo que vai formar a criatura (ver
[conceito](CONCEITO.md)).

## Agora

| # | item | o que entrega | depende de |
|---|---|---|---|
| 1 | **Pântano completo** | pântano mais comum (o banhado em volta dos lagos cresce), andar lento dentro dele e neblina baixa | — |
| 2 | **Frutos nas árvores F1** | frutos desenhados nas âncoras que as seis árvores já têm, aparecendo e sumindo com o calendário | — |
| 3 | **F2 — arbustos e chão** | amora, framboesa, mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem e cogumelos, pelo nicho de cada um | 2 (camada de fruto) |
| 4 | **F3 — plantas de água e pântano** | taboa, nenúfar, agrião, junco e cascalho de margem | 1 |

## Depois

Guardados, sem ordem; entram no "Agora" quando o operador puxar.

- **Vida, dano e morte** (antigo P30) — com o combate; o adversário
  provisório saiu e volta quando o combate for desenhado.
- **Cenário destrutível** (antigo P26) — vegetação que o tiro remove, árvores
  que caem, a arena que se abre.
- **Elementos, o que falta** (antigo P27) — terra e ar como elementos de
  verdade, combinações; no fogo: fumaça, guardar a área queimada, efeito na
  fauna e fichas de combustível próprias das árvores F1.
- **Microfauna** (M0–M3) — insetos, peixes, sapos e bandos de pássaros perto
  do jogador.
- **Memória do mapa e zonas por estação** (G4–G5) — marcas que se recuperam
  com o tempo, registro de população, migração.
- **Fauna grande** — coelho, cervo, bisão, lobo, víbora, águia (javali
  opcional).
- **Núcleo de jogo** — o que a criatura faz, como se desenvolve e sobrevive:
  será redesenhado do zero quando o mundo estiver maduro.

## Fora do roadmap

- Descartados em 2026-12-04: evolução por vivência (P5), fatia vertical (P7),
  loop diário (P8), troca do modelo do lobo (P29) e o plano de otimização do
  Godot (P25).
- Não escolhidos: F4 (colmeia e mel).

## Feito

- 2026-12-05 — ferramenta opcional `tools/captura.sh`: print real do jogo
  (publicado ou `--local`) com verificação de quadro/contexto, e o shim
  [`jitfix.c`](../tools/captura/jitfix.c) que destrava o WebGL por software no
  proot do Android. Fora do gate.
- 2026-12-04 — reorganização: docs do Godot, histórico, resíduos e PixelLab
  apagados; adversário, afinidade e páginas de prévia removidos; habilidades
  de teste ligadas nas opções; partículas sempre ligadas; as cinco árvores
  antigas refeitas pela oficina; contrato e protocolo reescritos. Estudos
  substituídos por [guias do código](guias/web.md) e
  [conceitos pendentes](conceito/ecossistema.md); novo
  [conceito](CONCEITO.md) é rascunho para revisão do operador.
