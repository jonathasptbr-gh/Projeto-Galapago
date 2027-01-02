# O bisão pesado: passo, curva e inércia

Filmado do jogo, no Natural, a 15 quadros por segundo de vídeo. `comum` é a câmera de sempre; `lado` é de perto. "Antes" é o que está no ar.

| vídeo | o que olhar |
|---|---|
| `lado_a_lado-normal_lado` | o passo: antes, os pares juntos; agora, uma pata de cada vez |
| `lado_a_lado-volta_anda` e `_comum` | meia-volta andando: antes, quase no próprio eixo; agora, um U |
| `lado_a_lado-volta_corre` e `_comum` | meia-volta correndo: o U abre mais, e ele perde velocidade na curva |
| `devagar_lado`, `normal_lado` | o passo, no dedo leve e no normal |
| `galope_lado`, `galope_comum` | do passo ao galope |
| `freia_lado`, `freia_comum` | correndo num caminho: freia antes do fim e para nele |
| `solta_lado`, `solta_comum` | correndo no joystick, o dedo solta: ele ainda vai uns 2 m no capim alto (3,5 m no chão limpo), com a garupa baixa |
| `zig_comum` | o traço em zigue-zague |
| `mata_comum` | a mata no joystick, andando e correndo |

Em `tiras/`:

- `passo`: antes e depois, com a pata que está no chão em verde, e embaixo cada pata no tempo.
- `meia_volta_…`: a volta, quadro a quadro.

O rastro azul atrás dele é o da corrida, que já existia.
