> **CONTRATO DO PORT — build Godot v0.48.1 (2026-11-29).** Esta é a referência do build atual que será portado.
> O conceito v2 muda a narrativa, mas **não descarta** este sistema: ele entra
> na versão web. A comunicação sensorial de [`comunicacao.md`](comunicacao.md)
> é conteúdo futuro, não substituta desta fase.

# Mapa e camadas

> Como o mundo é organizado em camadas LÓGICAS (regra) e de DESENHO
> (apresentação). **Desde 2026-11-27 o mapa do jogo é a NATUREZA** (a mata,
> `sim/natureza.gd`), o único: a ilha de teste **Fundação**
> (`dados/mapas/fundacao.json`, com a extensão de parkour e o baú) saiu por
> decisão do operador; o texto dela está no git até `f38962a`.

## Camadas lógicas (sim/mundo.gd)

| camada | o que é |
|---|---|
| **superfície** | uma grade de células; cada célula tem um terreno (dados/terrenos.json) com `altura` (níveis), `andavel`, `escavavel` |
| **subsolo** | grade própria de TÚNEIS (`=`); células escavadas viram túnel |

Regras (testadas em `testes/test_mundo.gd`):

- **ANDAR** só vence diferença de altura de até 0,5 nível; a **rampa** (`altura` 1,5) liga o chão (1) ao planalto (2).
- **PULAR** pousa em célula andável até 1 nível ACIMA (descer, qualquer altura) e passa por cima de água e obstáculos no caminho; sem pouso válido, pula no lugar.
- **ESCAVAR** em célula escavável desce ao subsolo; escavar de novo sob uma célula escavável (ou já aberta) sobe. No subsolo não dá para pular. Desde a v0.9 cavar é a **habilidade do segurar parado** (o gesto não precisa ser em cima do animal).
- **Objetos com tronco** (árvore) bloqueiam a célula deles.

**No mundo com relevo contínuo** (a janela procedural; T3 do
[relevo orgânico](relevo-organico.md), decisões do operador de 2026-12-03) as
duas primeiras regras viram de inclinação, em `web/src/sim/mundo.ts`
(`REGRA_RELEVO`, números em `dados/relevo.json` → `regra`):

- **ANDAR** vale em chão de até **45°**; de 35° a 45° a marcha cai até a
  metade. Chão mais íngreme que 45° é **falésia**: não se entra nela de lado
  nenhum (nem em zigue-zague pela curva de nível); quem já está nela só sai
  descendo ou pela curva de nível. O degrau entre células deixou de contar.
- **PULAR** pousa até **0,4 unidade acima** (um nível antigo) — descer,
  qualquer altura — e nunca na falésia. Com a malha de 0,5 unidade, toda falésia
  sobe mais de 0,5 em meio passo: o pulo automático hoje só **desce** paredões
  (e cruza água); subir um paredão pede pulo maior (decisão D3).
- Água, rocha e tronco continuam barrando por célula; escavar e o subsolo não
  mudam. Os mapas de teste por símbolo (`^`, `/`, `q`) seguem a regra por nível.

Posições em **pixels de mundo** (célula = 32 px); a conversão célula↔pixel é do `sim/mundo.gd`.

## Camadas de desenho (z_index, de trás para frente)

| z | camada | faz |
|---|---|---|
| −20 | **parallax fundo** | mar profundo, anda DEVAGAR (0,35×) — visto pela água semitransparente |
| 0 | **chão** | xadrez por terreno; níveis altos sobem na tela com PAREDE na face sul; água deixa ver o fundo; buracos escuros |
| 1 | **trilha** | o traço riscado, liso |
| 2 | **objetos (y-sort)** | troncos e a CRIATURA, ordenados pela base |
| 15 | **subsolo** | só visível com a criatura embaixo da terra: escurece tudo e desenha os túneis; a criatura sobe para z 20 |
| 30 | **copas** | subcamada de VISIBILIDADE |
| 40 | **parallax frente** | nuvens, andam RÁPIDO (1,35×) |
| — | **HUD** | CanvasLayer, na resolução da tela |

## Câmera orbital 3D (P24; pinça contínua na v0.44)

A câmera é **ortográfica orbital** (`sim/camera3d.gd`, `dados/camera3d.json`):
o foco segue a criatura, a barra do topo gira o `yaw` 360° e a **pinça ajusta a
aproximação continuamente**. A altura do mundo visível interpola de **25
unidades** (vista de longe, `pitch` −60°) a **8 unidades** (máxima aproximação,
`pitch` −35°), e **para onde for solta** — não há mais dois estados de zoom nem
controle de movimento próprio da vista próxima: o caminho é o mesmo gesto em
qualquer aproximação. A projeção continua visual; não altera altura ou colisão
da simulação. O valor atual aparece no registro do diagnóstico.

## Transparência das copas (copa vazada)

No mundo 3D, folhas e madeira das árvores que ficam **entre a câmera e a
criatura** somem por **dither ordenado 4×4**, numa abertura circular centrada
nela (`jogo/mundo3d/natureza/natural.gdshader` e `folha.gdshader`,
`raio_foco`). Na v0.44 o raio subiu de 1,9 para **2,6 unidades** na vista de
longe (≈133 px de raio numa tela de 1280) e o `main` o encolhe junto com a
aproximação (até **1,45** na máxima), então a abertura **cresce em pixels de
tela** com o zoom — ≈232 px no perto — sem apagar a mata. Fora do passe de
sombra: a sombra projetada continua inteira. O mesmo mecanismo serve para
telhado, ponte e arco.

## O mapa: NATUREZA (sim/natureza.gd)

- Gerado por código puro com semente fixa: `Natureza.mundo_dict()` devolve a
  grade no formato de mapa do `sim/mundo.gd` — `celulas` (um caractere por
  célula, legenda em `dados/terrenos.json`), `inicio`, `objetos` (`arvore`
  com `copa`, `tronco` que bloqueia) e `adversarios`.
- 46×62 células: mata (`,`), a trilha (`p`), o riacho (`~`) com vaus (`v`) e
  a clareira de terra fofa (`:`, onde se cava). O chão andável é plano (nível
  1); só o leito do riacho desce.
- **Cinco espécies de árvore** (`sim/natureza.gd`): mata alta (dominante, duas
  variantes), figueira (duas), emergente, arvoreta e palmeira. A espécie sai do
  **nicho** — palmeira na margem do riacho, arvoreta na clareira e na borda da
  trilha — e cada indivíduo varia em altura, largura, inclinação e tom. O
  tronco continua bloqueando a célula; a espécie não muda a regra.
- O desenho 3D é `jogo/mundo3d/natureza/` (malhas, mapa, shaders natural e
  folha), na mesma escala da sim (`jogo/mundo3d/espaco.gd`). Direção de arte:
  [ARTE](../ARTE.md#mata-3d--direção-em-avaliação-2026-11-26).
- O vento da mata ([`vento`](vento.md)) — hoje só VISUAL, balançando as folhas
  — mora na `sim/vento.gd` (campo) + `folha.gdshader` (balanço das folhas).
- O RIACHO é o primeiro cliente da ÁGUA do P27 ([`agua`](agua.md)): o mesmo
  campo de grade (`sim/agua.gd`) que as habilidades vão usar. As células `~`
  são nível FIXO (o rio leva a água que chega), com correnteza para o sul,
  margem úmida e o vau seco; as poças de uma habilidade aparecem no mesmo
  campo. O desenho (`agua_rio.gd` + `agua.gdshader`) tem borda orgânica,
  espuma, filetes e chão úmido. A regra de bloqueio do `~` não mudou.
- `q` (plataforma, altura 3) segue em `terrenos.json` só para o teste do
  degrau de DOIS níveis do corpo; `^` (planalto) e `/` (rampa) para os testes
  de desnível.

## Ainda não existe

- O **ciclo dia/noite existe** desde a C1 do [plano de clima](../CLIMA.md):
  relógio, sol e lua com fase, estações e comprimento do dia variável. O
  **clima** existe desde a C2 (céu, luz, névoa e vento reagindo; neve pela
  temperatura) e as **partículas** de chuva, neve e folhas desde a C3. Falta
  a **superfície** do chão (C4): neve acumulada, trilha e chão molhado.
- A vegetação BALANÇA com o vento ([`vento`](vento.md)) — e no vento forte o
  **tronco** também verga no topo — e o riacho CORRE e molha
  ([`agua`](agua.md)). A água ainda não empurra/atrasa a criatura nem
  apaga fogo; o vau continua o único jeito de atravessar.
- Afinidade alterando o movimento (P4).
- Pulo com física de pouso (hoje cair na água é só "precisa de outro pulo").
