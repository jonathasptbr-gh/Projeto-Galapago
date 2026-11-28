# Água — o campo, o córrego e a bola

> O córrego do mapa NATUREZA deixou de ser uma fita estática: ele é o
> **primeiro cliente** do sistema de água do P27 (o ensaio do commit
> `64f0d2f`), o mesmo campo que as habilidades de água vão usar. Fonte única
> dos números do campo: `dados/agua.json`; da regra: `sim/agua.gd`; do
> desenho: `jogo/mundo3d/natureza/agua_rio.gd` + `agua.gdshader`; do mapa:
> `sim/natureza.gd`. Mapa: [`mapa`](mapa.md). Vento: [`vento`](vento.md).

## O que é e o que já existe

- **Campo puro** (`sim/agua.gd`): `RefCounted`, sem nó, sem `Input`, sem
  `_process` e sem sorteio global. Cada célula guarda o chão, a profundidade de
  água, a umidade e o fluxo. Só `passo(dt)` move o estado.
- **Córrego de nível fixo:** as células de `~` do mapa são fixas — recebem
  água e a levam embora, mantendo a profundidade e a correnteza prescritas.
- **Poças de habilidade:** `fonte` (jato contínuo) e `adicionar_agua` (despejo
  instantâneo, a bola) depositam água na terra; ela escorre para o mais baixo,
  empoça, molha o chão e evapora.
- **Bola de água:** o tiro carregado do toque é água por padrão; a carga vira
  volume. É o teste jogável do campo, não uma habilidade nova de combate.
- **Ainda não existe:** a água empurrar/atrasar a criatura, apagar fogo,
  cavar/represar terreno ou interagir com o vento além da ondulação da
  superfície. Isso é P26/P27 e decisão do operador.

## Espaço e unidades

- Plano local do mapa `(x, z)`; **1 unidade = 1 célula da sim = 32 px**.
- `chao`, `agua` e `umidade` em unidades locais (metros); `umidade` é 0..1.
- `fluxo` é um vetor `(x, z)` em unidades/s; o desenho o usa para os filetes.
- A grade é 46×62, a mesma de `sim/natureza.gd`; a célula `(cx, cz)` cobre
  `x ∈ [X0+cx, X0+cx+1]`, `z ∈ [Z0+cz, Z0+cz+1]`.

## O campo (`sim/agua.gd`)

Modelo de **canos virtuais**: cada célula guarda o fluxo de saída para as
quatro vizinhas; o fluxo ganha embalo com a diferença de superfície
(`GRAVIDADE` 9) e perde com o atrito (`ATRITO` 0.25), e nunca tira mais água
do que a célula tem. Não é fluido: é física mínima barata e determinística.

| chamada | contrato |
|---|---|
| `_init(w, h, cfg := {})` | mescla `cfg` sobre `PADRAO`; cfg ausente/parcial/inválido não quebra. |
| `definir_chao(c, altura)` | altura do chão da célula (unidades). |
| `definir_agua(c, prof)` | profundidade instantânea (testes/ferramentas); não vale em célula de rio. |
| `adicionar_agua(c, volume, raio)` | despejo instantâneo; distribui o volume nas células de terra dentro do raio (peso linear), ignora rio; devolve o volume aplicado. |
| `fonte(c, vazao)` | fonte contínua (unidades/s); `0` remove; ignora rio. |
| `rio(c, prof, dir, velocidade)` | célula fixa: profundidade constante, fluxo prescrito, umidade 1; recebe água e a leva embora; não entra no conjunto ativo. |
| `margem(c, valor)` | piso permanente de umidade (margem do rio), que o passo não seca. |
| `passo(dt)` | avança em subpassos de até `subpasso_max`; `dt` inválido é ignorado. |
| `campo(c)` | `{agua, umidade, fluxo}` da célula. |
| `total()` | soma das profundidades (rio incluído). |
| `versao` | incrementa quando o campo muda; o desenho só reenvia a textura então. |

**Desempenho:** só as células ativas (com água, umidade ou fonte) são
iteradas; rio e terra seca ficam de fora. Medido no mapa 46×62: **0,001 ms**
por passo com só o rio (0 células ativas) e **0,37 ms** com 150 células
ativas; o mapa não paga nada quando o córrego está parado.

## O córrego no mapa (`sim/natureza.gd`)

- `Natureza.agua_mapa(cfg)` monta o campo: células `~` com chão `FUNDO_RIO`
  (-0,48) e nível fixo até `SUPERFICIE_RIO` (-0,12); vau com chão -0,05 e
  margem 0,35; faixa de margem (fora do vau) com chão 0 e umidade 0,55. Os
  números de projeto vêm de `dados/agua.json` (seção `rio` e
  `campo.margem_*`), com as constantes como reserva.
- A direção da correnteza é a tangente do canal para o sul (z+), normalizada;
  `CORRENTE_RIO` é 0,9 unidade/s. O vau continua seco e andável; o rio
  continua bloqueando a passagem.
- `mundo_dict()` não muda: a regra do mapa (terrenos, objetos, início,
  adversário) é a mesma de antes; a água é só o campo por cima.

## O desenho (`agua_rio.gd` + `agua.gdshader`)

- **Textura de campo** 46×62, RGBA8: R = profundidade × 2; G/B = fluxo
  x/z codificado em 0,5 + 0,5·escala; A = umidade. Filtro linear; o desenho
  só reenvia quando `versao` muda.
- **Riacho:** fita que segue `rio_x(z)` e `largura_rio(z)`, em
  `SUPERFICIE_RIO`; UV.x -1..1 dá a borda. O fragmento descarta perto da
  borda com ruído (borda orgânica), pinta espuma na beirada, escurece com a
  profundidade e corre filetes na direção do fluxo.
- **Poças:** a malha é reconstruída só com as células de TERRA que têm
  `agua > 0` (o rio fixo fica de fora; a margem úmida é do solo). Cada quadra
  guarda o centro da célula na UV; o vértice sobe pela profundidade e o
  fragmento recorta um contorno orgânico. Sem água dinâmica a malha fica
  vazia: nenhum fragmento de poça é desenhado.
- **Chão úmido:** o `natural.gdshader` já tinha `usar_umidade`; o `mapa.gd`
  liga e entrega a mesma textura. O chão escurece e fica menos áspero onde
  molhou.
- **Vento:** a superfície ondula de leve com `vento_direcao`/`vento_forca`/
  `vento_tempo`; o campo de vento não muda a regra da água.
- Opaco, sem transparência, sem SSR/refração; compila no Mobile e no
  Compatibility. As duas malhas não projetam sombra.

## A bola de água

- O toque carregado atira **água por padrão**; `--tiro=pedra` (ou
  `corpo.definir_tiro_agua(false)`) volta ao tiro antigo para comparação.
- A carga vira volume: `tiro_agua_volume` 0,35 × `tiro_carga_agua_x` 2,5;
  o raio do respingo é `tiro_agua_raio` 0,9 × `tiro_carga_agua_raio_x` 1,4.
  Os números do tiro moram em `dados/acoes.json` (`combate`); a seção `bola`
  de `dados/agua.json` é a referência de projeto das habilidades de água.
- No fim do voo (acerto ou alcance), o projétil deposita no campo; o `main`
  converte o ponto em célula e chama `agua.adicionar_agua`. O empurrão, o
  alcance, a recarga e o acerto no alvo continuam os mesmos.
- A água depositada escorre, empoça e evapora; se cair no rio, o rio leva e o
  nível não sobe.

## Verificação

- `testes/test_agua.gd`: conservação, rampa/poça, parede, rio/sorvedouro,
  evaporação, umidade, determinismo, despejo e equivalência do conjunto ativo.
- `testes/test_natureza_agua.gd`: o mapa monta o rio fixo, vaus secos, fluxo
  unitário e margens.
- `testes/test_agua_jogo.gd`: o jogo monta o campo, liga o chão úmido e a
  textura, e o passo não muda o rio.
- `testes/test_agua_tiro.gd`: carga vira volume, acerto/alcance deposita,
  pedra não deposita.
- Oráculo: `DEMO_ARGS="" tools/quadros.sh 30 ~/tmp/agua/quadros`; abrir os
  PNG do riacho. A poça do tiro é avaliada no aparelho (o mapa denso é caro no
  softpipe local).
