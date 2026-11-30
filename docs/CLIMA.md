# Clima, calendário e superfície — plano (candidato a P31)

> **Estado: C1, C2, C3 e C4 entregues em 2026-11-29** — relógio/lua, clima,
> partículas e a superfície do chão (detalhe, neve que acumula, trilha,
> degelo, umidade e serapilheira). O que ficou para o aparelho e os números
> ajustáveis estão na [§12](#12-retomar-daqui--o-que-ficou-para-o-aparelho);
> a próxima fatia é a **C5** (estações e ganchos).
> Pedido do
> operador na mesma data: dia e noite com sol/lua graduais e fase lunar;
> estações que filtram os climas do dia; calendário (1 h de jogo = 1 min
> real, mês de 28 dias, ano de 4 estações) com um **acelerador** de tempo;
> superfície de terreno texturizada que muda com o clima (grama, neve que
> cria trilhas); partículas por estação.
>
> As fatias e o aceite estão na [§8](#8-fatias-aceite-e-custo). **Este plano
> não autoriza trabalho:** a primeira fatia é escolha do operador. O registro
> na fila ([`PEDIDOS-EM-ESPERA`](PEDIDOS-EM-ESPERA.md)) também é do operador;
> o nome "P31" aqui é antecipação, não reserva.
>
> Onde o plano encosta no que já existe: [mapa](gdd/mapa.md) (grade e
> camadas), [vento](gdd/vento.md) (campo de ar), [agua](gdd/agua.md) (campo
> de água), [arquitetura](ARQUITETURA.md) (as duas camadas) e
> [otimização](OTIMIZACAO.md) (orçamento no aparelho).

## 1. O que entra

| pedido | vira | camada |
|---|---|---|
| dia e noite, sol e lua graduais | relógio + céu + luz | sim + desenho |
| fase da lua alterando a luz (e o ambiente no futuro) | fase lunar exposta | sim |
| estações filtrando os climas | tabela de pesos + plano do dia | sim |
| calendário e acelerador | `tempo.ts` + slider no HUD | sim + HUD |
| superfície texturizada, neve e trilhas | camada de chão (splat) | sim + shader |
| partículas por estação | chuva, neve, folhas, pó | desenho |

Fica **fora** deste plano, registrado para não virar promessa: a criatura
reagir ao clima (P5/P30), marés e eventos de lua cheia (gancho, §3.4),
chuva apagando fogo (P27), som de chuva/trovão, relâmpago como dano.

## 2. Calendário e relógio

Um número manda: **`segundos_reais_por_dia`**. Todo o resto é consequência
dele e de `dias_por_mes` (`dados/calendario.json`).

| ritmo | dia de jogo | mês (28 dias) | ano (4 meses) |
|---|---|---|---|
| **1×** | 1 440 s = **24 min** | 11 h 12 min | 44 h 48 min |
| **1000×** (teto) | 1,44 s | 40 s | **2 min 41 s** |

- 1×: `1440 s / 24 h` = **1 h de jogo em 60 s reais**, como pedido.
- O acelerador é um **slider** no painel de opções — escala logarítmica de 1×
  a 1000×, guardado no aparelho. Ele multiplica **só a passagem do tempo**: o
  calendário (mês de 28 dias, quatro estações, a lua) não muda com ele.
- No teto o ano fecha em **2 min 41 s**, abaixo dos 5 min pedidos. O antigo
  "modo de teste" (mês de 3 dias em 1 min) saiu em 2026-11-29 a pedido do
  operador: o slider faz o mesmo papel sem comprimir o calendário.
- A sim guarda **segundos de jogo** acumulados (`dt_real × fator`), nunca lê
  `Date`/`performance.now`: o mesmo `dt` dá o mesmo estado (regra de
  [arquitetura](ARQUITETURA.md)).
- Derivados: `dia = floor(t/86400)`, `hora`, `estacao = floor(dia/28)`,
  `dia_da_estacao = dia % 28`. O ano começa no **equinócio de primavera**.

Consequência a confirmar com o operador: no modo normal um ano leva
**44 h 48 min de jogo real**. Para quem joga, isso é uma estação por sessão
longa; o acelerador resolve a validação (e o slider deixa o jogador escolher
o ritmo), mas o número de projeto continua sendo 1×.
A alternativa (barata) é o mesmo relógio com outro preset — a decisão é de
design, não de código.

## 3. Sol, lua e noite

### 3.1 O dia varia com a estação

O comprimento do dia sai da **declinação solar**, que é zero no equinócio do
dia 0 e extrema nos solstícios (dias 28 e 84) — não é uma tabela por estação,
então não existe degrau na virada do mês:

```
declinação(d) = −24,1° · sen(2π · d / 112)
luz(d)        = acos(−tan(latitude) · tan(declinação)) / π
```

- **14 h de dia no solstício de verão** (dia 28: nasce 5h, põe 19h) e
  **10 h no de inverno** (dia 84: nasce 7h, põe 17h); 12 h nos equinócios
  (dias 0 e 56).
- A conta usa o dia **fracionário**: a declinação anda durante o dia, não
  pula à meia-noite.
- A mesma declinação alimenta a **posição** do sol (latitude −30°): 84° de
  elevação ao meio-dia no verão, 36° no inverno, e o meio-dia fica no
  **norte** (hemisfério sul). Sombras curtas no verão, longas no inverno, de
  graça.
- Sem salto na virada do dia, do mês ou do ano: a curva é contínua por
  construção (e há teste).

### 3.2 Luz

| horário | o que acontece |
|---|---|
| nascer | sol entra com cor quente (laranja), intensidade sobe em ~40 min |
| dia | sol branco-quente; intensidade cai com nuvem (§4) |
| pôr | espelho do nascer; crepúsculo de ~40 min |
| noite | sol sai, **lua entra em crossfade** — nunca corte seco |

- **Uma** luz direcional com sombra, que é sol de dia e lua de noite: o custo
  de sombra não dobra. A troca é um **cruzamento contínuo** — direção, cor e
  intensidade interpolam pelo peso da lua —, nunca um corte num quadro. A
  hemisférica acompanha: céu azul de dia, azul profundo de noite e **quente no
  crepúsculo** (é ela que pinta o tom do chão na hora dourada).
- **Piso de luz noturna**: a cena nunca fica abaixo de um mínimo, senão o
  celular não joga às 3h. Valor em dados; decisão de design (§11).
- Céu: **domo invertido** (raio 120, centrado no foco, dentro do `far` 200)
  com gradiente por direção, desenhado antes da cena e sem escrever
  profundidade — 1 draw call. Substitui o `scene.background` de cor única; a
  cor do fundo e da névoa acompanha o horizonte. (A tela cheia com quad foi
  descartada: com câmera ortográfica o domo não tem recorte de plano
  distante.)
- Estrelas: `Points` (~260) presos ao foco, apagando com a luz do dia (na C2,
  também com nuvem). Fora de escopo: Via Láctea, nuvens volumétricas.
- Névoa: `Fog` curta e sutil; a cor vem do horizonte e a densidade do clima
  (nublado/chuva/neblina). Não pode lavar a mata — teto em dados.

### 3.3 Fase da lua

- **Uma lunação = um mês** (28 dias). Nova no dia 0, cheia no dia 14. O
  calendário e o céu contam a mesma história, e o acelerador não desalinha a
  lua (ele não mexe no calendário).
- `iluminacao = (1 − cos(2π · fase)) / 2`; a luz noturna é
  `0,10 + 0,90 · iluminacao` (curva a calibrar no aparelho).
- A lua nasce **deslocada do sol** pelo mesmo ângulo da fase: cheia nasce no
  pôr do sol e se põe no nascer; nova anda junto do sol e não aparece de
  noite. É o que faz a noite ter noites.
- Nomes para o HUD: nova, crescente fina, quarto crescente, crescente gibosa,
  cheia, minguante gibosa, quarto minguante, minguante fina.

### 3.4 O gancho do "futuro afeta elementos ambientais"

`clima.lua` expõe `fase` e `iluminacao` prontos. Nada além da luz lê isso
agora. Ficam anotados como clientes futuros: maré/nível do rio, eventos de
lua cheia, comportamento noturno da criatura, plantas que abrem à noite.

## 4. Clima

### 4.1 Estados e canais

O clima não é um rótulo: são **canais contínuos** (0–1), e o rótulo é só o
que o HUD mostra. É o que evita chuva que liga e desliga.

| estado | nuvem | precip. | vento | névoa | temp. |
|---|---|---|---|---|---|
| limpo | 0,08 | 0 | 0,5 | 0,05 | +1 |
| ensolarado | 0,03 | 0 | 0,6 | 0,02 | +2 |
| nublado | 0,75 | 0,05 | 0,7 | 0,10 | 0 |
| chuva | 0,88 | 0,55 | 1,0 | 0,25 | −2 |
| tempestade | 0,98 | 0,95 | 2,2 | 0,35 | −3 |
| ventania | 0,35 | 0 | 1,8 | 0,08 | −1 |
| neblina | 0,55 | 0,05 | 0,25 | 0,80 | −1 |

- **Neve não é um estado**: é a precipitação desenhada quando a temperatura
  está baixa. Abaixo de **1,5 °C** é neve pura; entre 1,5 e **4,5 °C** a
  precipitação é mistura (a faixa de 3 °C é a transição). A mesma frente vira
  chuva no outono e neve no inverno, e o HUD troca o rótulo sozinho.
- Temperatura = base da estação + hora do dia + canal do clima. Partida:
  primavera 18 °C, verão 27, outono 14, inverno **1** (noite −3, dia +5) —
  neve de madrugada, degelo ao meio-dia.

### 4.2 Pesos por estação (soma 100)

| estado | primavera | verão | outono | inverno |
|---|---|---|---|---|
| limpo | 25 | 30 | 20 | 10 |
| ensolarado | 20 | 30 | 12 | 5 |
| nublado | 25 | 12 | 28 | 30 |
| chuva | 20 | 14 | 22 | 15 |
| tempestade | 8 | 12 | 6 | 4 |
| ventania | 1 | 2 | 10 | 20 |
| neblina | 1 | 0 | 2 | 16 |

Números de partida, para calibrar no aparelho — o que importa é a **forma**:
verão solar com tempestade de tarde, outono de vento, inverno de neblina e
vento, primavera de chuva.

### 4.3 O plano do dia

- À meia-noite (de jogo) nasce o plano: **3 a 5 segmentos** de 4 a 9 h, cada
  um com um estado sorteado pelos pesos da estação e vizinhança (repetir o
  mesmo estado é raro; tempestade não vira limpo no minuto seguinte).
- Semente do dia = `hash(ano, dia)`: o mesmo dia é sempre o mesmo clima, com
  ou sem recarga da página, e o teste consegue prever.
- Troca de estado em **rampa de ~40 min de jogo**: canais interpolam, a chuva
  engrossa, o vento sobe. Nada de pop.
- Dentro do segmento, um ruído lento (±15%) evita "chuva constante de
  planilha".

### 4.4 O que o clima move

| canal | quem lê |
|---|---|
| nuvem | luz do sol/lua, estrelas, cor do céu |
| precipitação + temperatura | partículas (§6) e superfície (§5) |
| vento | **o campo de vento** ([vento](gdd/vento.md)): multiplica a base (brisa, vento forte, turbulência) por `Vento.ambiente` — as fontes de habilidade continuam somando por cima, sem serem escaladas |
| névoa | `Fog` e, no futuro, visão do adversário |
| umidade | campo de água ([agua](gdd/agua.md)): chuva molha, não enche o rio |

O vento é o caso mais delicado: o campo `Vento` já tem brisa, rajadas e
turbulência. O clima entra como **multiplicador de ambiente** e direção
preferida, sem apagar nenhuma camada existente — senão P27 perde a base.

## 5. Superfície do terreno

O chão é `Solo_continuo` (22 816 triângulos, `MeshLambertMaterial` com cor
por vértice, um material para todo o chão). Na C4 ele deixou de ser cor
chapada; na C5 ganhou cerdas 3D e, na C6, uma casca de relevo que levanta a
neve e a lama. A malha do chão continua a mesma — o que muda é o que é
desenhado por cima dela.

### 5.1 Duas camadas, uma malha

1. **Detalhe**: uma textura pequena em tons de cinza (128×128, grama/terra
   riscada), amostrada **em coordenada de mundo** (`world.xz`), não em UV —
   a malha exportada não tem UV útil. Multiplica a cor do vértice:
   `cor *= base + forca · detalhe` (0,80 + 0,40 no JSON). Uma textura serve
   para grama, terra, areia e rocha porque a cor vem do vértice; o que muda é
   o grão. Ela é **gerada em código** (sem asset; ver §8.11).
2. **Splat**: uma textura RGBA de **2×2 por célula** (92×124 = 45 KB) com
   quatro máscaras escritas pela sim:

| canal | nome | o que significa |
|---|---|---|
| R | neve | profundidade de neve (0–1) |
| G | umidade | chão molhado (chuva, degelo) |
| B | serapilheira | folhas no chão, por estação |
| A | pegada | o que foi pisado: terra na grama, trilha na neve |

O shader lê o splat por posição de mundo. **Não há segundo material nem
segunda malha**: o chão continua uma draw call, com dois `texture2D` a mais.

### 5.2 O que o shader faz, em ordem

1. detalhe multiplica a cor do vértice;
2. umidade escurece (×0,72) e esfria de leve;
3. serapilheira mistura um tom de folha seca com ruído;
4. **neve** cobre: `mix(cor, neve, smoothstep(0, 0.35, R))`, com grão próprio
   e um brilho raro (faísca) onde a neve é funda;
5. **pegada** aparece dentro da neve e na grama: na neve vira trilha
   compacta (azul-acinzentada, mais escura, com borda irregular); na grama
   vira terra batida;
6. tinta sazonal global (`uTinta`) por cima de tudo — outono quente, inverno
   frio, primavera saturada.

Borda orgânica como a da [água](gdd/agua.md): limiar com ruído, não um
degrau de texel.

### 5.3 Neve: acúmulo, degelo, pisada

Grade própria em `sim/superficie.ts`, na mesma resolução do splat (2×2 por
célula — 11 408 texels, barato de varrer):

- **Acúmulo**: `taxa = precipitação × frio × exposição`. `exposição` é 1 no
  aberto e ~0,35 sob copa (máscara estática calculada das `arvores()` de
  [natureza](gdd/mapa.md)); água aberta não recebe neve; parede de desnível
  não recebe.
- **Degelo**: acima de ~3 °C a neve derrete devagar; o que derrete vira
  umidade (G), e a umidade seca com o tempo.
- **Pisada**: cada passo carimba um disco pequeno (raio 0,26, `pegada` +0,30;
  desde 2026-11-30 — antes era 0,4/+0,55 e a trilha saturava em dois passos).
  A pegada **isolada** aparece pela cor/bump da casca de relevo; a **vala
  geométrica** só abre com A alto (`smoothstep(0,55; 0,95)`), isto é, depois de
  várias passadas no mesmo lugar — a trilha nasce do uso. A trilha **fica** e
  esfria devagar (meia-vida ~0,75 dia de jogo); neve nova só a cobre quando
  volta a nevar.
- Tudo em `Float32Array`, `passo(dt)` a 10 Hz, só a região tocada é reescrita
  na textura — o upload é de 45 KB, não do mundo.

### 5.4 A trilha como mecânica, não como enfeite

O pedido era visual ("neve que cria trilhas"). A proposta é dar função —
senão é tinta:

- neve funda (R > 0,5) e não pisada: **−35% de velocidade** e +30% de
  energia por célula;
- trilha compacta (A > 0,6): velocidade normal, de graça;
- na grama, o mesmo canal A vira **caminho de terra** onde a criatura passa
  muito — o inverno apaga, o verão refaz.

Resultado de jogo: no inverno o mapa fica mais lento e a criatura **constrói
o próprio caminho** andando; a trilha de ontem é a estrada de hoje. É a
mesma ideia da trilha `p` do mapa, agora nascida do uso.

Isto mexe na regra de movimento, então era **decisão do operador** (§11).
**Decidido em 2026-11-29: a regra está ligada** (`velocidade.ativo: true`).
O `Corpo` recebe uma `RegraTerreno` opcional (injetada pelo `main` com a
conversão px→mundo) e a consulta em `_avancarRota` escala as DUAS velocidades
da marcha (a do deslocamento e a da projeção da rota); o gasto do sprint leva
`×(1 + ganhoEnergia)`. Pulo, inércia de chegada e empurrão externo não são
escalados de propósito — a regra é da marcha. Tudo em `sim/corpo.ts`, com
teste (0,65× na neve, 1× na trilha, +30% de energia no sprint).


### 5.5 Custo

+2 buscas de textura no chão (22 mil triângulos), 1 upload de 45 KB a 10 Hz,
nenhuma malha nova, nenhum material novo. O que pesa de verdade é o shader
por pixel no celular — cabe no orçamento do P25, mas mede-se antes de
prometer (§8, C4).

## 6. Partículas

Um módulo, três sistemas, todos **dirigidos por uniform** (a posição é
calculada no shader, não em JS):

| sistema | forma | teto | quando |
|---|---|---|---|
| chuva | `LineSegments` (risco curto e fino) | 700 | chuva líquida, densidade pela precipitação |
| neve | `Points` com deriva e gingado | 1800 | neve, densidade pela precipitação sólida |
| folhas | `Points` com textura de folha girando | 600 | outono (muito), primavera (flor), verão (quase nada), inverno (nada) |

O pólen/poeira da primavera ficou para depois: as folhas já cobrem o "tem
coisa no ar" e cada sistema custa um shader a mais para calibrar no aparelho.

- Chuva e neve usam uma caixa em volta do foco da câmera, com "wrap" no
  shader (`mod` no volume): sai de um lado, entra do outro — nunca esvazia nem
  recarrega.
- As folhas **não usam caixa**: cada uma nasce na copa de uma árvore (pelo
  `topoDaCopa` da espécie) e cai dali, então não aparecem flutuando na frente
  das copas nem sobre o chão aberto.
- O movimento usa o **relógio de apresentação**, não o do jogo: a 1000× a
  chuva continua caindo como chuva em vez de virar risco.
- Vento das partículas é o **mesmo** campo do [vento](gdd/vento.md), mas cada
  sistema escala o seu: a chuva inclina só um pouco (traço deitado não lê como
  chuva), a neve deriva e a folha voa.
- A luz da cena entra por uniform (`Ceu.luzCena`): de noite a chuva, a neve e
  as folhas escurecem junto com o resto, em vez de brilhar sozinhas (a folha
  usa o quadrado da luz, que é o que apaga o dourado no breu).
- Sob copa chove menos: um fator global pela cobertura de copa no foco (não
  é máscara por partícula — isso fica para a C4, junto da neve no chão).
- Qualidade: `AUTO/ON/OFF` nas opções. AUTO derruba a contagem para 40% se o
  fps cair abaixo de 38 e volta ao cheio acima de 52 (com 1,5 s de espera
  entre decisões). Sem partículas, o clima continua legível por luz, névoa e
  chão molhado.

## 7. Camadas e arquivos

| arquivo | papel |
|---|---|
| `web/src/sim/tempo.ts` | calendário, dia/noite, posição do sol e da lua, fase — puro |
| `web/src/sim/clima.ts` | plano do dia, canais, temperatura, ambiente de vento |
| `web/src/sim/superficie.ts` | neve, umidade, pegada na grade; fator de velocidade |
| `web/src/ceu_view.ts` | céu em tela cheia, estrelas, luz, névoa, nuvens e relâmpago |
| `web/src/particulas_view.ts` | chuva, neve e folhas (volume com deslocamento integrado) |
| `web/src/nuvens.ts` | máscara de nuvem (céu + sombra no chão) |
| `web/src/chao_view.ts` | material do chão: detalhe + splat + máscara de grama (liga em `world.ts` e em `world_gen.ts`) |
| `web/src/folhagem_view.ts` | copas: paleta da estação, queda de folha, neve e brilho de chuva |
| `web/src/grama_view.ts` | cerdas 3D (abrem caminho na pegada) e flores da primavera |
| `web/src/relevo_view.ts` | casca de relevo da neve/lama (malha do chão duplicada) |
| `web/src/sim/relevo.ts` | altura/cobertura da neve e da lama — puro, com teste |
| `web/src/sim/folhagem.ts` | paleta por estação, neve nas copas e molhado — puro, com teste |
| `web/src/sim/vegetacao.ts` | máscara de grama, sementes de tufos e flores — puro, com teste |
| `web/src/main.ts` | avança tempo/clima/superfície no laço, liga as views |
| `web/src/hud.ts`, `index.html`, `style.css` | relógio, estação, clima, lua e as opções |
| `dados/calendario.json` | escala, mês, estações, sol, lua |
| `dados/clima.json` | estados, pesos por estação, temperatura, rampas |
| `dados/superficie.json` | resolução, acúmulo, degelo, pisada, velocidade + `visual` (detalhe, cores, tinta, grama, flores) |
| `dados/folhagem.json` | paleta das 4 estações, neve nas copas e molhado |
| `web/tests/tempo.test.ts`, `clima.test.ts`, `superficie.test.ts`, `chao.test.ts`, `folhagem.test.ts`, `vegetacao.test.ts` | provas |

Os JSON de `dados/` são a fonte; a cópia em `web/src/data/` é a que o build
importa (hoje é cópia manual, como os outros).

Aviso de cache: o `sw.js` guarda por URL e serve do cache primeiro. Textura
nova é buscada normalmente; textura **alterada** fica velha até subir a
constante `CACHE`. A C4 não criou asset de textura: o grão do chão é gerado
em código (`chao_view.ts`), então não há URL nova para cachear.

## 8. Fatias, aceite e custo

Cada fatia cabe numa sessão e termina com `tools/testes.sh` verde. A ordem
é de dependência, não de gosto: C1 é a base de tudo.

| fatia | entrega | aceite |
|---|---|---|
| **C1 — Relógio, sol e lua** ✔ | `tempo.ts`, `ceu_view.ts` (luz + domo + estrelas + disco), HUD com hora/estação/lua, slider de tempo | ano em 2 min 41 s no teto (1000×); nascer/pôr batem com a tabela da §3.1; crossfade sol→lua; sem salto na virada do dia e do ano; testes verdes |
| **C2 — Clima** ✔ | `clima.ts`, pesos, plano do dia, vento/neblina/luz reagindo, HUD | a mesma semente dá o mesmo dia; a frequência de cada estado por estação bate com a tabela (teste estatístico); transições suaves; neve só no frio |
| **C3 — Partículas** ✔ | `particulas_view.ts` + qualidade | chuva, neve e folhas visíveis e dirigidas; sob copa chove menos; fps no alvo no aparelho |
| **C4 — Superfície** ✔ | `superficie.ts`, `chao_view.ts`, textura de detalhe e splat, neve/trilha/degelo/umidade | grama lê como grama; neve acumula e a pisada desenha trilha; degelo na primavera; chuva escurece; fps no alvo |
| **C5 — Folhagem e grama** ✔ | paleta das copas por estação, queda de folha, neve nas copas, brilho de chuva, grama 3D com flores | outono/inverno mudam a mata; a grama abre caminho em vez de virar terra; fps no alvo |
| **C6 — Volume de neve e lama** ✔ | casca de relevo (malha do chão duplicada) com espessura, grão e faísca | a neve e a lama têm volume, não só cor; fps no alvo |

Custo: C1 **M** (entregue), C2 **M** (entregue), C3 **S/M** (entregue),
C4 **G** (entregue — era a única com risco real de shader no celular),
C5 **S**. O que sobra da C4 é a medição de fps no aparelho (§12.4).

### 8.1 O que a C1 entregou

| arquivo | o que é |
|---|---|
| `web/src/sim/tempo.ts` | relógio puro: calendário, declinação, sol, lua, fase, temperatura |
| `web/tests/tempo.test.ts` | 22 provas (calendário, sol, lua, continuidade, determinismo) |
| `web/src/ceu_view.ts` | domo de céu, estrelas, disco do luminar, luz direcional e hemisférica, névoa |
| `dados/calendario.json` | fonte dos números (escala, estações, sol, lua, paleta do céu) |
| `web/src/world.ts`, `world_gen.ts`, `world_types.ts` | `sunDir` e `hemi` no contrato da cena |
| `web/src/main.ts`, `hud.ts`, `index.html`, `style.css` | relógio no laço, HUD e o **slider de tempo** (1×–1000×) |
| `docs/gdd/mapa.md` | a linha "ciclo dia/noite não existe" saiu |

### 8.2 C1.1 — os ajustes pedidos no aparelho (2026-11-29)

- **Tom**: a hemisférica passou a seguir o horizonte (crepúsculo quente) e caiu
  de 1,25 para 0,9 no dia, e o sol ganhou força perto do horizonte. O
  nascimento agora é `#ffb167` com 0,98 de intensidade e o meio-dia `#fff1d0`
  com 2,2 — a hora dourada existe.
- **Sem tranco**: sol e lua são UMA luz; a sombra fica **sempre** ligada,
  porque mexer em `castShadow` recompila os materiais e travava o quadro no
  amanhecer. Maior salto medido num dia inteiro, de minuto em minuto: 5,2° de
  direção — e nessa hora a luz já está apagada (peso só da lua).
- **Rio**: o shader da água não recebe luz (não é Lambert) e ficava branco de
  noite. Agora o relógio manda `uLuz`: de noite o rio cai para ~0,09
  (azul-escuro), no crepúsculo pega o tom quente, e ao meio-dia fica como era.
  O mesmo uniforme foi para a água do `world_gen.ts`.

### 8.3 C2 — o clima (entregue em 2026-11-29)

| arquivo | o que é |
|---|---|
| `web/src/sim/clima.ts` | plano do dia (3–5 segmentos), canais contínuos, rótulo, neve por temperatura |
| `web/tests/clima.test.ts` | 17 provas (plano, determinismo, pesos por estação, transições, neve, rótulo, vento, clima forçado) |
| `dados/clima.json` | estados, pesos por estação, rampa, neve, limites do vento |
| `web/src/ceu_view.ts` | nuvem come a luz, desbota o céu, fecha a névoa e apaga as estrelas |
| `web/src/sim/vento.ts` | `Vento.ambiente` escala a base do campo |
| `web/src/main.ts`, `hud.ts`, `index.html` | clima no laço e `chuva · 12 °C` no cartão |

O que o teste prova: o mesmo dia dá o mesmo clima; a frequência de cada estado
por estação segue a tabela (600 dias por estação, ±7 pontos); a maior mudança
de canal entre um minuto e o seguinte é 0,06 (sem pop, inclusive na virada do
dia); neve só abaixo de 4,5 °C, nenhuma no verão e bastante no inverno.

O que ainda **não** aparece na tela: o chão molhado/nevado (C4).

### 8.4 C3 — as partículas (entregue em 2026-11-29)

| arquivo | o que é |
|---|---|
| `web/src/particulas_view.ts` | chuva (linhas), neve e folhas (pontos) num volume que segue o foco |
| `web/tests/particulas.test.ts` | 8 provas: intensidade por clima/estação e cobertura de copa |
| `dados/particulas.json` | caixa, contagens, velocidades, cores das folhas por estação, limites do AUTO |
| `web/src/ceu_view.ts` | `luzCena` (a luz do cenário num tom só) para o que não é iluminado |
| `web/src/main.ts`, `hud.ts`, `index.html` | partículas no laço e o botão `PARTÍCULAS: AUTO/ON/OFF` |

Provado localmente: os três pares de shader **compilam e linkam** num WebGL2
real; com uma tempestade forçada no outono, o sistema de chuva acende com 420
riscos, a neve fica apagada e as folhas saem com 140; o botão cicla
AUTO→ON→OFF e guarda a escolha no aparelho. O que só o aparelho diz é o
gosto: densidade, tamanho e velocidade — tudo em `dados/particulas.json`.

### 8.5 Botão de clima forçado (entregue em 2026-11-29)

O painel de opções ganhou a subdivisão **TEMPO** (acelerador + clima). O
botão `CLIMA: AUTO` percorre AUTO → limpo → ensolarado → nublado → chuva →
tempestade → ventania → neblina → neve, e cada parada:

- aplica o estado base por `Clima.forcar` — o plano do dia continua intacto e
  o AUTO devolve o controle a ele;
- leva o relógio para a **estação e a hora** em que aquele clima faz sentido
  (neve no inverno às 7h, tempestade no verão às 17h, neblina no inverno às
  6h), então luz, temperatura e partículas ficam coerentes;
- a neve soma `frio_c −5 °C` para continuar neve mesmo ao meio-dia;
- o cartão do canto atualiza na hora, sem esperar o ciclo de 0,4 s.

A lista mora em `dados/clima.json` (`forcar`), com teste que confere se todo
estado existe e se estação/hora estão na faixa. É ferramenta de teste: não
salva entre aberturas (o jogo volta em AUTO).

### 8.6 Ajustes de luz e partículas (entregue em 2026-11-29)

Depois da C3, no aparelho:

- **Noite nublada**: o cinza da nuvem passou a acompanhar o dia (à noite é
  quase preto), a bruma do horizonte escurece junto e o piso de luz cai 35%
  quando há nuvem — antes o céu, a névoa e o fundo ficavam lavados de cinza
  claro na madrugada. A sombra também acompanha: `sun.shadow.intensity` vai a
  zero com nuvem fechada (é soma de luz difusa, não de sol), sem ligar/desligar
  `castShadow` — que recompila o material e travava o quadro.
- **Folhas**: cada uma nasce na copa de uma árvore e cai dali (`aBase`), em
  vez de vagar pela caixa da câmera; com isso não ficam "coladas" na frente
  das copas. O brilho segue o quadrado da luz da cena, então de noite são
  quase silhueta.
- **Chuva**: a inclinação do vento foi limitada (deriva 0,3): o traço fica
  quase vertical mesmo em tempestade; a neve continua derivando.

### 8.7 Chuva com peso e ventania que verga (entregue em 2026-11-29)

- **Chuva com densidade variável**: a contagem segue a precipitação líquida
  direto (garoa 0,2 · chuva 0,55 · tempestade 0,95) sobre um teto de 700
  riscos, e o próprio risco muda com a intensidade (mais comprido e mais
  rápido na tempestade). Medido no jogo: 458 riscos numa chuva e 700 na
  tempestade.
- **Folhas na ventania**: a densidade cresce com o vento (outono calmo ~390,
  vendaval 600), e o vendaval aumenta o desvio, o rodopio e a queda. O botão
  **VENTANIA** passou a levar ao **outono**, que é onde há folhas no ar.
- **Tronco verga**: a casca ganhou um shader; acima de ~0,45 de força visual o
  topo do tronco se curva na direção do vento (a direção do mundo é levada ao
  espaço local pela matriz da instância, senão cada tronco vergaria para o
  lado da própria rotação). A frente de rajada agora entra na força visual, e é
  ela que dá o empurrão a cada ~10 s. Medido: força 0,56 → 1,44 numa ventania.
  Limite conhecido: a **sombra** do tronco não acompanha a curva (o passe de
  sombra usa outro material); com 0,3 de amplitude não aparece.

### 8.8 Neblina no rio, neve densa e vento estável (entregue em 2026-11-29)

- **Rio na neblina**: a água é `ShaderMaterial` e não recebia névoa — na
  neblina ela ficava nítida e clara em cima de um cenário fechado. Entrou a
  névoa do three (`fog: true` + chunks + uniformes `fogColor/fogNear/fogFar`),
  a mesma do cenário. Medido com neblina: névoa de 41 a 114, e a água com a
  névoa ligada.
- **Neve com intensidade**: teto subiu para 1800 flocos e a contagem segue a
  precipitação sólida; na nevasca o floco também cresce e cai mais rápido.
  Medido: 1079 flocos numa neve comum (era ~500).
- **Vento estável**: o `uniformizar()` devolvia a direção com o desvio local
  (um seno de ~7 s, ±0,22 rad) — era isso que fazia a chuva e as folhas
  trocarem de lado o tempo todo. Agora o uniforme devolve a direção
  **ambiente**, o vaivém da brisa caiu para 0,25 rad e o giro subiu para 120 s,
  e a direção do desenho tem inércia de 2,5 s. Teste novo: a direção não gira
  mais que 1,5° a cada 0,5 s.

### 8.9 Nuvens, raios e continuidade (entregue em 2026-11-29)

- **Nuvens visíveis**: o domo ganhou uma camada de nuvem amostrada da mesma
  máscara do chão (`web/src/nuvens.ts`, textura 128×128 gerada por ruído
  periódico), com densidade pelo canal de nuvem do clima.
- **Sombra de nuvem no chão**: o material do chão multiplica a cor difusa por
  essa máscara na posição de mundo, deslocada pelo vento (~0,35 unidade/s; uma
  volta da máscara cobre ~36 unidades). **Ajuste de 2026-11-29:** a sombra
  deixou de ser um LIMIAR em 0,5 (com borda de 0,04 no céu limpo) e virou uma
  **rampa contínua** `smoothstep(0,28; 0,82; máscara)`. O limiar antigo virava
  um degrau no meio da máscara e era ele que marcava as "camadas" internas da
  sombra — e a borda ainda mudava de nitidez com a cobertura. A nuvem do domo
  ganhou a mesma rampa larga (`smoothstep(0,32; 0,86; ...)`).
- **Raios**: só o clarão, sem raio desenhado. Em tempestade de verdade
  (chuva > 0,65, vento > 1,4, céu > 0,85) sorteia um clarão a cada 4–12 s;
  ele sobe luz e céu e apaga em ~0,4 s. Medido: o hemisférico salta de 0,18
  para 2,65.
- **Continuidade**: a intensidade das partículas agora tem inércia (1,2 s) em
  vez de pular com o ruído do clima; chuva e neve desbotam na borda da caixa
  (o teleporte do `mod` deixa de aparecer) e a folha desbota no começo e no
  fim da queda. A rajada visual soma TODAS as bandas vivas (`frente_total`): a
  soma das duas mais fortes trocava de banda e dava o pulo das árvores.
- **Partículas menos "ventadas"**: a neve caiu para deriva 0,45 (era 1,2) e o
  gingado por floco caiu de 0,4 para 0,14 — ela desce, não passeia; a folha
  também perdeu parte do deslocamento lateral. O vento do desenho continua o
  mesmo das árvores, então o que se vê é coerente: se a mata balança pouco, a
  neve também não voa.
- **Copa e tronco juntos**: a copa balançava na direção do mundo aplicada ao
  espaço LOCAL (cada árvore ia para o lado da própria rotação) — era isso que
  parecia soltar a folhagem do tronco. Agora as duas usam a direção convertida
  pela matriz da instância e a **mesma curva do tronco na altura da copa**
  (`força · (y/6)² · onda`), com um tremor pequeno (0,06) por cima: a copa fica
  assentada no tronco em vez de deslizar para o lado. A força satura
  (`clamp((força−0,35)/1,6) · 0,55`), então rajada forte inclina sem arrancar.
- **O pulo das árvores**: a força visual somava só as DUAS bandas de rajada
  mais fortes; quando uma banda nova passava a segunda, a soma dava um degrau
  e a árvore pulava. Agora o `uniformizar()` devolve `frente_total` (soma de
  todas as frentes vivas) e o desenho usa essa. Medido no jogo: o maior salto
  da força visual caiu de **0,52 para 0,044** a cada 30 ms numa ventania.
- **Rio na neblina**: além da névoa por distância, a água se dissolve na cor
  da névoa (`uNeblina`): com neblina 0,82 ela mistura ~74% — deixa de ser a
  faixa mais clara da cena.

### 8.10 Últimos ajustes da sessão (2026-11-29)

- **Nuvens maiores e mais lentas**: máscara de ~36 unidades (era 22) e a
  sombra anda a ~0,35 unidade/s (era 1,1); no domo o padrão também cresceu.
- **Ventania mais forte de novo**: a resposta do tronco/copa subiu para
  `clamp((força−0,35)/1,2) · 0,85` e o tremor da copa para 0,1.
- **Inércia das partículas**: a posição era `posição + velocidade × tempo`.
  Como a velocidade muda com a rajada, toda a trajetória era recalculada e as
  partículas teleportavam (aceleravam, "viajavam" e paravam de repente).
  Agora o deslocamento e a queda são **integrados por dt** em uniforms
  acumulados (`uDesloc`, `uQuedaDesloc`, `uQuedaFase`) — elas aceleram e
  desaceleram de verdade. Os acumuladores dão a volta no tamanho da caixa
  (periódica), então não perdem precisão.

### 8.11 C4 — a superfície do chão (entregue em 2026-11-29)

| arquivo | o que é |
|---|---|
| `web/src/sim/superficie.ts` | grade 2×2 por célula (92×124), neve/umidade/serapilheira/pegada, `passo`, `pisar`, `amostrar`; exposição estática por copa e por símbolo de terreno |
| `web/tests/superficie.test.ts` | 21 provas: texel no ponto de mundo, byte = round(valor·255), neve só no frio, saturação, copa, água, degelo→umidade, secagem por meia-vida, pisada e decaimento, determinismo, bordas, regra de velocidade dormente |
| `web/src/chao_view.ts` | textura de detalhe 128×128 **gerada em código** (sem asset), splat RGBA em coordenada de mundo, tinta sazonal, patch do `MeshLambertMaterial` |
| `web/tests/chao.test.ts` | 7 provas da injeção no fonte real do Lambert: `vChaoXZ`, `tSplat`, `map_fragment` 1×, convivência com o patch de nuvens, cacheKey `|nuvem|chao`, splat só sobe quando a sim suja, tinta por estação |
| `dados/superficie.json` | números da sim + seção `visual` (só desenho); cópia em `web/src/data/` |
| `web/src/world.ts`, `world_gen.ts`, `world_types.ts` | o chão das DUAS cenas recebe o mesmo material; `World.chao` |
| `web/src/main.ts` | superfície no laço (`dt · fator · velocidade`, passo de 0,1 s), pisada a cada 0,30 unidade, `__GALAPAGO__.superficie` e `.chao` |

O que foi decidido na entrega:

- **Detalhe gerado em código**, não o PNG de 64×64 do plano (§5.1): some o
  asset, some o aviso de cache do `sw.js`, e a textura emenda no repeat. A
  mesma textura serve grama, terra, areia e rocha porque a cor vem do vértice.
- **Splat sem cópia**: o `DataTexture` é montado em cima do `Uint8Array` da
  sim e só sobe quando `consumirSujo()`; 45 KB, sem upload por quadro em 1×.
- **Copa da cena**: a exposição da neve usa as 85 árvores de
  `cena.mundo.objetos` (`copa` de 46 px → raio de ~0,83 célula), não o
  `arvores()` do gerador — quem está na tela é a cena detalhada.
- **Cor do vértice compensada**: no ponto `map_fragment` a cor por vértice
  ainda não entrou (o `color_fragment` multiplica depois). O patch lê
  `vColor`, monta a cor final e divide de volta; sem isso a neve sairia verde
  em cima da grama.
- **Parede vertical não recebe neve/folha/pegada**: `faceUp` pela normal de
  MUNDO (`vChaoNormal.y`); detalhe e umidade continuam em qualquer face.
- **A pressa do 1×**: `dt · fator · velocidade` com `fator` = 60 dá ~10 passos
  de 0,1 s por quadro. O teto de 3 passos + **um** passo agregado com o resto
  mantém a superfície no ritmo do relógio em qualquer multiplicador (sem o
  agregado, a neve andaria 3× mais devagar em 1×).
- **Regra de jogo ligada**: `velocidade.ativo: true` (decisão do operador) —
  neve funda atrasa a marcha em 35%, a trilha compacta devolve a velocidade e
  o sprint custa 30% mais energia na neve. O `Corpo` consulta a superfície por
  uma `RegraTerreno` injetada no `main` (px→mundo); pular/inércia/empurrão não
  mudam (§5.4).

O que **não** foi provado localmente: a leitura na tela e o fps — o WebGL
local perde o contexto (§12.4). Provado aqui: os 263 testes, o build, e o
material real (Mesh e InstancedMesh com cor por instância) **compilando e
linkando** num WebGL2 com SwiftShader, sem `Shader Error` e com
`gl.getError() = 0`.

### 8.12 C5 — folhagem por estação e clima (entregue em 2026-11-30)

- **Paleta das copas**: duas cores-alvo por estação (`dados/folhagem.json`); a
  instância escolhe entre elas pelo hash da posição (outono com amarelo e
  vermelho na mesma mata). Primavera puxa para o verde vivo; inverno para o
  marrom.
- **Queda de folha**: no inverno 70% dos tufos de folha colapsam por hash (sem
  trocar a malha nem a matriz); primavera/verão ficam inteiros. Só a copa
  rígida perde folha — sub-bosque e capim só mudam de cor.
- **Neve nas copas**: integra a neve do clima (segundos de JOGO), acumula só
  no frio e derrete acima de 3 °C; cobre o topo da folha pela normal de mundo,
  com grão por folha.
- **Chuva**: a folha escurece e ganha um **especular** (Blinn-Phong 28) quando
  o sol/lua bate — o brilho usa a direção viva e a cor da luz da cena.
- **Gramado em duas camadas** (ajuste de 2026-11-30, o operador pediu >10×):
  **carpete** de ~62,3 mil cartões texturizados (textura 128×128 de 12 lâminas
  curvas gerada em código; ~20 cartões/célula no miolo, inclinados 18° para
  cobrir de cima) + ~36,9 mil tufos de cerdas de **geometria curva** (2
  segmentos, base larga e ponta fina, em leque). **~580 mil triângulos, 3 draw
  calls**; cobertura estimada <1% de chão à mostra.
- **Borda orgânica e plantio na altura** (ajuste de 2026-12-01): um **campo de
  densidade** 4×4 amostras/célula (184×248), com distância com sinal, duas
  passadas de média e ruído de valor periódico, desmancha a orla em 1–2
  células (densidade 0,10 fora → 0,33 no fio → 0,88 a meia célula dentro) e o
  semeio planta cada candidato se `densidade ≥ 0,12` (corte DURO, não chance),
  com franja de até 0,6 célula. Água, rocha, trilha, **areia pura (`.`) e vau
  (`v`)** ficam SEM grama — nem a franja entra —, e uma **margem contínua de
  0,6 célula** (`campoAgua`) afasta a grama do rio antes de ela cair na água. Um **campo de altura** 4× (símbolo + legenda, 1 nível = 0,4) leva o
  Y do plantio na matriz (afundado 2 cm), então rampa/planalto não ficam com
  grama flutuando nem em degrau. Água, rocha e trilha ficam sem grama.
  Tudo mantém vento, abertura pela pegada `A`, neve `R` (encurta e branqueia),
  umidade `G`, cores por estação, flores e a máscara de grama (sem terra).
  A normal da grama é fixa para CIMA (senão o `DoubleSide` escurecia metade
  dos cartões).
- **Orla encolhida e adensada** (segunda queixa, 2026-12-01): um **campo de
  profundidade** 8× (distância até fora-da-grama, normalizada por 2,5 células)
  encolhe o cartão/cerda de **0,4 na fronteira a 1 no miolo** e repete o
  elemento **1/f²** vezes — a contagem é determinística e inversa da ÁREA, então
  o preenchimento fica constante enquanto o tamanho cai (na fronteira, 6,25×
  mais elementos de 40% do tamanho). O campo de borda passou a **8×8 amostras
  por célula** e o ruído tem **três oitavas** (≈3 células, 0,75 e 0,35): a
  borda ganha enseadas e pontas em vez de seguir a linha reta da máscara. A
  área gramada recede e termina numa franja de MUITOS tufos PEQUENOS, em vez de
  um recorte de billboards grandes — inclusive em ilhas pequenas e isoladas,
  que ficam inteiras na escala da orla. O orçamento da prova sobe para ~820 mil
  triângulos no pior caso sintético; o mapa real fica em ~580 mil.
- **Sombras na grama** (ajuste de 2026-12-01): cartões e cerdas com
  `receiveShadow` — sol, árvores e objetos escurecem a grama — e a **sombra de
  nuvem** encadeada no mesmo material do chão (`|nuvem|grama`). Sem
  `castShadow` (grama fina não paga o passe).
- **Sombreamento artificial**: a textura do cartão grava base escura (0,45) →
  ponta (1,0), borda de silhueta 0,62 e variação por lâmina; o shader soma AO
  vertical, AO por instância (0,86–1,0) e contato no pé, e o chão escurece 10%
  sob a máscara de grama. É o "vão" entre as lâminas que dá volume ao gramado.
- **A grama não vira terra**: o chão recebe uma **máscara de grama** (R8,
  1 byte/célula, compartilhada pelo mesmo uniforme) e a parcela de terra da
  pisada é multiplicada por `(1 − grama)`; na grama a pisada só escurece de
  leve. A trilha na neve continua.
- Provado localmente: 292 testes, build, e os três programas (chão, grama,
  flor) compilando/linkando em WebGL2 com `gl.getError() = 0`.

### 8.13 C6 — volume de neve e lama (entregue em 2026-11-30)

- **Casca de relevo**: uma cópia da malha do chão (mesma `geometry`, mesmas
  matrizes; 22,8 mil triângulos, **1 draw call**) deslocada no vértice por
  `R·0,22 + (1−cobreNeve)·G·0,05` unidades — só nas faces de topo. Paredes e
  fundo são descartados no fragmento, antes da luz.
- **Cobertura e trilha no fragmento** (ajuste de 2026-11-30): R/G/A são
  amostrados por fragmento, com o limiar empurrado por ruído do detalhe — antes
  a borda seguia os triângulos e saía em corte quadrado. A **trilha** pinta a
  neve compactada (`cor_trilha`, azul-acinzentada escura) e o gradiente de A
  perturba a normal (`trilha_bump`); o ruído da trilha é menor que o da borda
  (a pegada inicial não pode ser comido por ele), e um escurecimento de 16% por
  cima reforça a leitura no branco. O vértice afunda a **vala** só com A alto.
- **Pegada inicial visível**: o carimbo é raio 0,30 e +0,40 de A (satura no
  terceiro passo); `trilha_borda` [0,03; 0,26] faz o **primeiro** passo já
  pintar a neve compactada inteira.
- **Neve nos objetos** (`neve_objetos.ts`): pedras, troncos e troncos caídos
  recebem a neve pela normal de mundo e pelo R do splat, com a mesma borda
  ruidosa — antes ficavam escuros no meio do branco.
- **Neve por altura nas folhas**: só as folhas altas da copa branqueiam
  (`vFolhaY − vFolhaBaseY`); as baixas/internas ficam abrigadas.
- **Caminho acima da neve**: os pontinhos e o marcador sobem com a neve do
  splat (até 0,26 unidade); antes ficavam sob a casca e sumiam.
- **Textura volumétrica**: o grão do chão (a mesma textura de detalhe) vira
  **bump** pelas derivadas de tela (`dFdx/dFdy`) depois do
  `normal_fragment_begin`, e a neve funda ganha uma faísca rara. É o que a
  casca tem de "volumétrico" sem normal map, UV ou asset novo.
- **Neve cobre a lama**: `cobreNeve`/`cobreLama` são complementares (as bordas
  são as mesmas do JSON), então a casca levanta uma coisa OU outra, nunca soma.
- **Sombra de nuvem**: a casca recebe o mesmo patch de nuvem do chão; sem isso,
  sob nuvem a neve ficaria mais clara que o terreno em volta.
- **O chão continua embaixo**: a cor de neve/umidade do `chao_view` segue lá,
  então a borda da casca não tem buraco — só a espessura começa.
- Provado: 304 testes, build, e os quatro programas (chão Mesh/Instanced,
  casca Mesh/Instanced) compilando/linkando com `gl.getError() = 0`.
- Limitações registradas: overdraw da casca (medir fps no aparelho), a borda do
  descarte é a região mais sensível a micro z-fight (mitigada por
  `polygonOffset`), e a casca não recebe a tinta sazonal (só a sombra de nuvem).

### 8.14 O que falta do pedido de volume

Nada de estrutura: neve, lama, cerdas e flores estão no jogo. O que fica para o
aparelho é **gosto e fps** (alturas, bordas e cores no `visual.volume`) e a
grama em células de planalto/rampa, que hoje nasce no nível do chão.

## 9. Testes

- `tempo.test.ts`: 1 h = 60 s no normal e 20 s de dia no teste; mês de 28
  dias; ano de 4 meses; dia + noite = 24 h; 14 h/10 h nos solstícios;
  continuidade na virada do dia, do mês e do ano; fase lunar anual.
- `clima.test.ts`: determinismo por semente; pesos por estação em 10 mil
  dias com tolerância; neve só abaixo do limiar; rampa nunca salta mais que
  X por passo; vento dentro de faixa.
- `superficie.test.ts` (21): neve só no frio e no aberto; sob copa acumula
  menos; água não recebe; degelo vira umidade; secagem/pegada por meia-vida;
  pisada sobe pegada e baixa neve; determinismo byte a byte; nada de NaN nem
  fora de 0–1; a reserva do código repete o JSON; a regra de velocidade
  desligada devolve 1 e a ligada atrasa/devolve na trilha.
- `chao.test.ts` (7): a injeção no fonte REAL do `ShaderLib.lambert` — as
  âncoras, o `vChaoXZ`, o `tSplat`, a convivência com o patch de nuvens
  (`|nuvem|chao`), o splat que só sobe quando a sim suja, a tinta por estação
  e a textura de detalhe 128×128.
- `folhagem.test.ts` (12): paleta das 4 estações, queda alta no inverno,
  neve nas copas só no frio (com degelo), molhado com inércia, sem NaN.
- `vegetacao.test.ts` (11): máscara de grama 46×62 só em `,`, sementes
  determinísticas dentro da célula, flores só na grama, reserva do cfg.
- `relevo.test.ts`: altura 0 no seco, neve domina a lama, bordas
  complementares, trilha/vala, entrada absurda sem NaN, reserva × JSON e a
  injeção da casca no fonte real do Lambert.
- `neve_objetos.test.ts`: injeção nos objetos (splat, normal de mundo, borda),
  convivência com o vento da casca e uniforms.
- `world_gen.test.ts`: continua valendo — o material novo não muda geometria.

Prova visual é do operador no aparelho: o ambiente local não rasteriza WebGL
de forma confiável ([AGENTS](../AGENTS.md)) — o contexto é perdido no meio do
boot e a tela sai branca. O que se consegue provar localmente: as contas, o
build, e o **shader compilando e linkando** num WebGL2 real (o do domo na
C1; o do chão, em Mesh e em InstancedMesh com cor por instância, na C4, com
`gl.getError() = 0`). O resto é julgamento de tela, no celular.

## 10. Riscos

| risco | mitigação |
|---|---|
| shader de chão pesado no celular | prova curta antes da C4: um retângulo de neve estático com a mesma conta, medido no aparelho |
| noite ilegível (e pior no Pixel Pass, 6 níveis) | piso de luz e, se preciso, mais níveis à noite; conferir com o passe ligado |
| céu em tela cheia muda a cor de tudo | o pipeline converte linear→sRGB no fim; céu entra no mesmo espaço |
| duas cenas (`world.ts` ativo e `world_gen.ts` testado) | o material do chão mora em `chao_view.ts` e é ligado nos dois; nada de duas verdades |
| partículas somem/engasgam | caixa com wrap, teto, AUTO por fps |
| `sw.js` servir textura velha | subir `CACHE` quando o asset mudar |

Regras que **não** mudam: `Mundo` continua mandando em altura, colisão e
caminho; o vento continua com todas as camadas; a água continua com o rio de
nível fixo. Clima e superfície são **leitura** dessas regras, não substituto.

## 11. Decisões abertas (operador)

1. **Ritmo do ano**: respondido em 2026-11-29 — o ritmo de projeto fica em
   1× (44 h 48 min por ano) e o **slider** de 1× a 1000× é de quem joga.
2. **Neve com regra**: respondido em 2026-11-29 — **ligada** (§5.4): neve
   funda atrasa, a trilha devolve e o sprint custa mais. O que fica aberto é
   só a calibragem dos números (`atraso`, `trilha`, `ganho_energia`).
3. **Noite**: quanto de piso de luz? A noite pode ser escura a ponto de
   mudar o jeito de desenhar o caminho?
4. **Partículas**: ligadas por padrão no celular médio, ou AUTO começando
   baixo?
5. **Primeira fatia**: respondido em 2026-11-29 — o operador puxou a C4
   depois de C1/C2/C3; a C4 está entregue (§8.11) e a próxima é a C5.

## 12. Retomar daqui — o que ficou para o aparelho

> Esta seção existe para uma **sessão nova** continuar sem reler o histórico.
> O registro do que a C4 entregou está na [§8.11](#811-c4--a-superfície-do-chão-entregue-em-2026-11-29).

### 12.1 Onde estamos

| fatia | estado |
|---|---|
| C1 — relógio, sol e lua | entregue (com o acelerador em slider de 1×–1000×) |
| C2 — clima | entregue (plano do dia, canais, botão de clima forçado) |
| C3 — partículas | entregue (chuva, neve, folhas; AUTO por fps) |
| **C4 — superfície do chão** | **entregue em 2026-11-29** — falta a leitura de fps no aparelho |
| **C5 — folhagem e grama** | **entregue em 2026-11-30** — falta a leitura de fps no aparelho |
| **C6 — volume de neve e lama** | **entregue em 2026-11-30** — falta a leitura de fps no aparelho |

Já publicado: relógio de 24 min por dia (1×), ano de 44 h 48 min, lua com fase,
clima com 3–5 segmentos por dia, chuva/neve/folhas, nuvens com sombra móvel,
relâmpago, rio que escurece e se dissolve na neblina, troncos que vergam, e o
chão com grão, neve que acumula, trilha, degelo, chão molhado e serapilheira.

### 12.2 O que a C4 entregou

1. **Chão texturizado**: textura de detalhe 128×128 gerada em código (sem
   asset) amostrada em coordenada de mundo, multiplicando a cor por vértice —
   a grama deixa de ser cor chapada.
2. **Splat RGBA** de 2×2 por célula (46×62 → 92×124, 45 KB): R neve, G
   umidade, B serapilheira, A pegada.
3. **Neve**: acumula com precipitação × frio × exposição (0 sob copa), derrete
   acima de ~3 °C, cobre a trilha do mapa.
4. **Trilha**: a pisada sobe `A`, baixa `R` e esfria devagar (meia-vida ~0,75
   dia de jogo); na grama o mesmo canal vira terra batida.
5. **Gancho de jogo (decisão)**: neve funda atrasa a criatura e a trilha
   devolve a velocidade. Decidido em 2026-11-29: **ligado** (§5.4).

### 12.3 Onde mexer

| arquivo | papel |
|---|---|
| `web/src/sim/superficie.ts` (novo) | grades de neve/umidade/pegada, `passo(dt)`, `pisar(ponto)` |
| `web/src/chao_view.ts` (novo) | textura de detalhe + splat + material do chão |
| `web/src/world.ts` | ligar o material novo no `groundMat` (nome `chao`) |
| `web/src/main.ts` | avançar a superfície, passar o corpo/caminho |
| `dados/superficie.json` (novo) | resolução, acúmulo, degelo, pisada, velocidade |
| `web/tests/superficie.test.ts` (novo) | determinismo, bordas 0–1, neve só no frio |

### 12.4 A prova que faltou (fps no aparelho)

O chão é o shader de maior área da tela. O plano pedia uma **prova curta**
antes de crescer; ela não foi feita porque o WebGL local não rasteriza
(§12.5) — a fatia entrou inteira. A primeira medição é do operador: abrir o
jogo, olhar o **fps do cartão** num dia limpo e com o botão **NEVE**, e
caminhar para ver a trilha. Se o chão pesar, o corte barato é o detalhe
(menos uma amostra) ou o splat a 10 Hz; nenhum dos dois muda a malha.

### 12.5 Como foi provado até aqui (para repetir)

- O **WebGL local perde o contexto**: não confie em screenshot. Para shader
  novo, extraia o fonte com `?raw` e compile num contexto WebGL2 com o prelúdio
  do three (foi assim com partículas, água e copa).
- **Nomeie o material** (`mat.name = 'chao'`): o erro do three imprime
  `Material Name: ...`, e aí dá para filtrar no console do navegador.
- Para testar comportamento sem tela: a página expõe `window.__GALAPAGO__`
  (`tempo`, `clima`, `ceu`, `particulas`, `world`), então dá para forçar clima,
  hora e ler uniforms.
- Gate: `tools/testes.sh` (guardião + testes + build). `push` em `main`
  publica no Pages; o CI (`Web` e `Pages`) leva ~1 min.

### 12.6 Ajustes que ficaram na mão do aparelho

- **Nuvens**: tamanho/velocidade (`nuvens.ts` → `uNuvemEscala`; `main.ts` →
  `passo`).
- **Vento**: força do tronco e da copa (`world.ts`, constante `0.85`), deriva
  da neve (`dados/particulas.json` → `neve.deriva`).
- **Raios**: frequência e duração (`ceu_view.ts` → `atualizarClarao`).
- **Noite**: piso de luz (`dados/calendario.json` → `luz_minima_noite`).
- **Chão — grão**: escala e contraste da textura de detalhe
  (`dados/superficie.json` → `visual.detalhe`: `escala`, `base`, `forca`).
- **Chão — neve**: quão branca e quão rápido acumula (`visual.neve` e
  `acumulo.taxa_hora`); degelo em `degelo.taxa_hora`.
- **Chão — molhado e serapilheira**: `visual.umidade.forca`,
  `visual.serapilheira.forca`, `umidade.chuva_hora`.
- **Chão — pegada e tinta**: `visual.pegada.*`, `pisada.*` e
  `visual.tinta.forca` (a tinta é sutil de propósito).
- **Neve com regra**: `velocidade.ativo` (hoje `true`), `atraso`, `trilha` e
  `ganho_energia` em `dados/superficie.json`.
- **Pegada e vala**: `pisada.raio/pegada` e `visual.volume.vala/trilha_borda`.
- **Neve nos objetos**: `visual.neve_objetos` (normal, limiar, cor, força).
- **Grama densa**: `visual.grama.por_celula` (12) e `altura`; 32,5 mil tufos é
  o teto; acima disso a contagem é espaçada.

### 12.7 Decisões abertas (para o operador)

1. **Neve com regra**: respondido — ligada (neve funda atrasa, a trilha
   devolve). Resta saber, no aparelho, se 35% de atraso é o gosto.
2. **Chão**: o grão, o branco da neve e a tinta da estação estão no gosto? Os
   números estão no JSON, sem tocar em código.
3. **Fps**: o chão aguenta no aparelho? Se não, cortar detalhe ou splat.
