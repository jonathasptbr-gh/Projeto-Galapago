> **CONTRATO DO PORT — build Godot v0.48.1 (2026-11-29).** Esta é a referência do build atual que será portado.
> O conceito v2 muda a narrativa, mas **não descarta** este sistema: ele entra
> na versão web. A comunicação sensorial de [`comunicacao.md`](comunicacao.md)
> é conteúdo futuro, não substituta desta fase.

# Água — o campo, o córrego e a bola

> **Atualização web, 2026-12-04 (operador):** o tiro dirigido passa a abrir
> cratera **sem injetar água**. A água do toque simples só é emitida na posição
> da criatura parada, sem alvo nem caminho; uma cratera ao lado do rio ainda
> pode receber naturalmente água do rio interativo. As referências à bola de
> água do tiro abaixo descrevem o port histórico, não a regra web atual.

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

**Água parada não escorre (`ESCOA_MIN` 0,03):** a célula com lâmina mais rasa
que 3 cm não abre cano nenhum — é a "tensão superficial" da física mínima. Sem
ela a poça da bola se espalhava pela terra plana até virar um filme de
sub-milímetro e sumia em menos de 1 s (parecia um piscar). Com ela a bola de
0,35 fica numa lâmina contínua de ~10 células por ~4–5 s até evaporar, e a
lâmina mais funda (fonte, rampa) escorre normalmente. A evaporação da água
parada é **0,006/s** (`dados/agua.json` → `campo.evaporacao`); o chão úmido
seca a 0,08/s, mais devagar que a lâmina.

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
  só reenvia quando `versao` muda. O material das poças lê uma segunda
  textura, `campo_poca`: a mesma grade **filtrada 3×3 e sem o rio fixo**. O
  modelo de canos alterna célula a célula (a água bate e volta); cru, ele
  desenharia um xadrez de círculos — filtrado, é UMA lâmina com borda
  orgânica, e a poça acaba no banco em vez de brigar com a fita do rio.
- **Riacho:** fita que segue `rio_x(z)` e `largura_rio(z)`, em
  `SUPERFICIE_RIO`; UV.x -1..1 dá a borda. A espuma de margem é contínua nos
  DOIS lados (`smoothstep(0,84, 0,99)` + ruído) e o fragmento descarta um
  pouco além dela com ruído (borda orgânica). A amostra do campo é puxada
  para dentro do canal (`−lado·UV.x·0,55`) para a fita não clarear de um lado
  só: a célula do campo é quadrada e a fita é lisa.
- **Filetes:** correm AO LONGO da correnteza. A fita já tem UV própria (UV.y é
  o rio abaixo, UV.x é a travessa), então o ruído anisotrópico (devagar no
  sentido da água, depressa na travessa) desenha riscos compridos e paralelos
  ao fluxo — não fileiras atravessadas. A poça rasa e parada não pinta
  correnteza.
- **Ondulação e brilho:** a frente de onda de vértice e as faixas de brilho
  viajam na direção do `fluxo` (a tangente do canal), não na do vento. O
  vento (`vento_direcao`/`forca`/`tempo`) só dá a intensidade da ondulação e
  o brilho da água parada; o campo de vento não muda a regra da água.
- **Poças:** a malha é reconstruída só com as células de TERRA que têm
  `agua > 0` (o rio fixo fica de fora; a margem úmida é do solo) e as
  vizinhas de 1 célula (a folga da borda filtrada) — quadras de 0,5 unidade,
  cobertura compacta (o custo acompanha a poça, não o mapa). O vértice sobe a
  profundidade do campo filtrado e o fragmento descarta abaixo do `limiar`
  (0,005) com ruído: a borda é o limiar, não um recorte por célula. Sem água
  dinâmica a malha fica vazia. A cor da lâmina é a escala rasa→funda em
  0,004..0,030 (a poça é rasa; sem isso saía leite).
- **Chão úmido:** o `natural.gdshader` já tinha `usar_umidade`; o `mapa.gd`
  liga e entrega a mesma textura. O chão escurece e fica menos áspero onde
  molhou (até 40% mais escuro) e seca a 0,08/s.
- Opaco, sem transparência, sem SSR/refração; compila no Mobile e no
  Compatibility. As duas malhas não projetam sombra.

## A bola de água

- O toque carregado atira **água por padrão**; `--tiro=pedra` (ou
  `corpo.definir_tiro_agua(false)`) volta ao tiro antigo para comparação.
- A carga vira volume: `tiro_agua_volume` 0,35 × `tiro_carga_agua_x` 2,5;
  o raio do respingo é `tiro_agua_raio` 0,9 × `tiro_carga_agua_raio_x` 1,4.
  Os números do tiro moram em `dados/acoes.json` (`combate`); a seção `bola`
  de `dados/agua.json` é a referência de projeto das habilidades de água.
- **A bola cai no PONTO MARCADO:** o `_disparar_carga` mede a distância até o
  fim do caminho (ou até o alvo vivo, que pode andar) e o `_atirar` encurta o
  `alcance` da ÁGUA até lá (nunca além do alcance da carga). Antes ela voava
  o alcance máximo e caía além da marca; agora o depósito sai onde o dedo
  terminou — com o alvo vivo, o empurrão/acerto manda. A **pedra** ignora a
  distância: continua indo até o alcance máximo e não deposita.
- No fim do voo (acerto, ponto marcado ou alcance), o projétil deposita no
  campo; o `main` converte o ponto em célula e chama `agua.adicionar_agua`
  (`volume` 0,35 · `raio` 0,9 no tiro base). O empurrão, o raio e a recarga
  continuam os mesmos.
- A água depositada empoça numa lâmina contínua por ~4–5 s (0,006/s de
  evaporação; a lâmina fina não escorre) e o chão fica úmido mais tempo; se
  cair no rio, o rio leva e o nível não sobe.

## Verificação

- `testes/test_agua.gd` (15): conservação, rampa/poça, parede,
  rio/sorvedouro, evaporação na taxa nova, **lâmina fina não escorre**, chão
  úmido secando, determinismo, despejo e equivalência do conjunto ativo.
- `testes/test_natureza_agua.gd` (3): o mapa monta o rio fixo, vaus secos,
  fluxo unitário e margens.
- `testes/test_agua_jogo.gd` (2): o jogo monta o campo, liga o chão úmido e a
  textura, a malha de poças é contínua e o passo não muda o rio.
- `testes/test_agua_tiro.gd` (7): carga vira volume, acerto/fim do alcance
  deposita, a água cai no ponto marcado e a pedra mantém o alcance e não
  deposita.
- **Cena leve de captura** `testes/cena_agua.tscn` (+ `cena_agua.gd`, fora do
  jogo): monta `Natureza.agua_mapa` + `AguaRio` num palco mínimo, com os modos
  `rio` (vento de través, de propósito, para provar que onda/filetes/espuma
  seguem a correnteza), `poca`, `poca_topo` e `poca_depois` (o chão úmido
  depois que a lâmina secou). Custa ~0,7 s/quadro em 360×640 no softpipe — o
  mapa denso não entra:
  `xvfb-run -a -s "-screen 0 360x640x24" godot --path . --rendering-method
  gl_compatibility --rendering-driver opengl3 --resolution 360x640
  --write-movie ~/tmp/agua/q.png --fixed-fps 10 --quit-after 12
  --scene res://testes/cena_agua.tscn -- --agua-cena=rio`.
- No jogo inteiro: `DEMO_ARGS="" tools/quadros.sh 30 ~/tmp/agua/quadros` (o
  mapa denso é caro no softpipe local).
