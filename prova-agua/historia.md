# História dos consertos da água: que pergunta cada um repetia

Base 701f86f0. `H` = `web/src/sim/mapa/hidrografia.ts`, `M` = `web/src/sim/mapa/margem_chunk.ts`.
LIDO nos diffs/corpos; as linhas são de hoje; as medidas estão no fim (`contas_*.json`, `anel.txt`).

## As perguntas e onde moram hoje

| pergunta | dono | outras contas vivas | nº |
|---|---|---|---|
| P1 a que distância estou da linha d'água? | `calcularAguaEm` H:3759-3761 (`raio·fator·0,7 − distância`, mais lago, poça, várzea) | sem o `fator`: `margemVivaEm` H:4076, `distanciaDaAguaEm` H:4899, `aguaPertoEm` H:4928, `foraDaAguaEm` H:4954, `beiraDoAltoEm` H:4996, meia da queda `cachoeiras.ts:61`; do eixo: `hidroEm` H:5008 | 7 |
| P1b a mesma linha, na malha | `margemETetoDoCampo` M:98 | margem da grade solta em `sim/agua_poca.ts:251`; `distanciaDaParada` H:3621 (grade de 0,5 u) | 2 |
| P2 a que altura está a água? | `niveis[]` do rio (`tracarRio` H:1534) + corte final em `calcularAguaEm` | `aguaPertoEm` H:4928 (média), anel da lâmina M:458-476 (maior dos 8 vizinhos), `naBorda` M:500 (`q.topo/q.baixo`), folha da queda `traco_queda.ts:104` (nível a −0,1/−0,35 u, +0,03) | 4 |
| P2b folga da lâmina 0,008 | `FOLGA_LAMINA` `sim/relevo.ts:128` | literais M:478, M:500, H:3738/3813/3821/3836, `beira_plantas.ts:811` | 7 |
| P3 qual água manda neste ponto? | `calcularAguaEm` (`bordaPerto`, `outroRio`) | `margemVivaEm` H:4048 escolhe pelo contorno sem fator; `caiDeFato` `cachoeiras.ts:42` e `ladoDoCorte` M:306 consultam o nível, não refazem a escolha | 1 |
| P4 que altura tem o chão junto da água? | `chaoCortado` H:2449 | `margemFirme` H:3636, `chaoDoLago` H:4524 (outros casos, não cópias); a malha de 0,5 u só amostra | 0 |
| P5 onde o objeto corta a água? | `sim/agua_corte.ts` | nenhuma | 0 |
| P6 por onde a água cai? | `traco_queda.ts` | a largura vem de P1 (`q.meia`), sem fator | — |

## Commit → pergunta

| commit | o que consertou | pergunta / estado | hoje |
|---|---|---|---|
| 5a73e00f | linha d'água em escada (linha fina de 0,5 u, contorno na margem) | P1, P2 | dono único do contorno; 7 contas paralelas |
| 9562fc86 | ruído de seno na beira, só no celular | nenhuma: precisão | — |
| 7438278b | dentes na margem | P1b (ruído do sombreador) | uma conta |
| 10e35e6a | traçado da foz | P3 | uma |
| 1b14841b | água suspensa na beira | P4 × P2 | uma (`chaoCortado`) |
| 9313e43c | borda da cheia em polígonos | P1b × P2: grade solta × água fixa | duas (M:98 e `sim/agua_poca.ts:251`) |
| 2b797c9c | rio acima do chão local | P2 (piso no destino) × P4 | uma |
| 384aac9d | degraus na divisa | P1b e P4 calculados depois do recorte | uma (`margemETetoDoCampo`, `chaoDoChunk`) |
| 952d9c94 | degraus da água solta | P2: água guardada contada como altura; estado da faixa nova | uma |
| 98b6b186 | espuma com pow negativo | nenhuma: domínio | — |
| 6558b317, 7e155533 | ondulação da margem; flora pela maré | P1 (o alcance da linha) | dono `sim/beira_viva` |
| 646a1cf3, e66e984e, a443a55f | contorno e esteira do objeto | P5 | uma |
| b025d2f1, acf498ba | AG1 feito e revertido | desenho, sem conta dupla | — |
| 7b7ea504 | lagoa de baixada além de onde o rio desce | P1 × P2 (contorno sem o nível) | uma (`teto` em `baixadasEncaixadas`) |
| cd2713ba, c809d0ba | terra da beira abaixo da água | P2 × P4; a 2ª troca o contorno analítico pela água que existe | uma, mais a grade `distanciaDaParada` |
| 841cf865 | lagoa solta no sopé | P3 | uma |
| f4c696c1 | "uma conta só por regra" | tira cópias (478 mil pontos, 0 diferença) | não tocou as 5 de distância |
| efd51623, a5f7a92a, 6c9ce3d1, beef1721 | rios e quedas da montanha | P3, P2; 6c9ce3d1 remenda `distanciaDaAguaEm` | a cópia segue |
| 042018a5 | 1ª consulta ≠ seguintes | estado: Float64 da conta × Float32 guardado | um dono |
| 155cd4a7, fa662c0b | memória não esquecida ou não contada | estado: caches da hidrografia | `esquecerBacias` |
| 5c214a8c | margens de pedra | P4 | uma |
| 16a6021a | aterro da trilha dentro do lago | **P1, pela conta paralela** (`distanciaDaAguaEm` "erra uns 4 u") | contornada na trilha, não consertada |
| b8923dca | malha das poças sem o resto da relaxação | estado da grade | um |
| 7b492b27 | beira em dentes de triângulo | P1b: faixa da margem × faixa dos canais | uma (`conta`) |
| 6a49f81b, 469bb51a, 9e29fb18 | lâmina no ar na curva | P4 (leito íngreme) × passo da malha | uma |
| 8e4b38a1, 85e7dbc2, 1f385db8, d7e7d7bc | cachoeira | P6, P1 (largura), P2 (topo) | folha e lâmina seguem em malhas próprias |
| 55b947c0 | a coluna | P6 | uma (`passaApertado` H:474) |
| e6e3ff9d | cortina onde outro rio já baixou a água | P3: lista de quedas × água | uma (`caiDeFato`) |
| 1c10f094, 1e66677b, f38da32c | corredeira, reflexo na poça | P2 no sombreador | uma por efeito |
| e9b6de17, c215fec9, e4600e7b, 6a6b4c7b | linha branca × borda recortada | P1b: a ondulação somada em dois lugares | uma (`dMargem`) |
| 0c4c0302 | plantio lê água de longe | nenhuma: ordem de trabalho | — |

## Medidas (sementes 1, 2, 6, 7, 14, 42, 99, 2024; 194 a 354 pontos da beira por semente, a 160 u do começo)

Diferença para a linha d'água de `calcularAguaEm`, em u (mediana; p90; pior das 8 sementes):

| conta | mediana | p90 | pior |
|---|---|---|---|
| `foraDaAguaEm` | 0,06–0,11 | 0,20–0,30 | 3,65 |
| `beiraDoAltoEm` | 0,06–0,11 | 0,20–0,30 | 7,66 |
| `aguaPertoEm` | 0,05–0,06 | 0,10–0,17 | 3,07 |
| `distanciaDaAguaEm` | 0,06–0,10 | 0,44–1,57 | 3,07 |
| `hidroEm().distAgua` (eixo) | 0,60–0,68 | 1,17–1,57 | 8,00 |
| nível de `margemVivaEm` | 0 | 0 | 0,01 |
| nível de `aguaPertoEm` | 0 | 0–0,22 | 1,16 |
| meia largura da queda (51–120 quedas) | 0,11–0,15 | 0,23–0,34 | 1,66 |
| topo da queda | 0 | 0–0,005 | 1,09 (semente 99) |

As medidas de distância têm erro próprio de até 0,1 u (passo da procura da beira).
Nenhum ponto caiu na montanha (só a queda e os lugares dos bugs são de lá): a escolha entre rios da encosta em `margemVivaEm` não foi medida.

## Ensaio do anel da lâmina (M:458-476), comprimento de beira acima de 0,12 u / 0,2 u

| lugar | maior (hoje) | vizinho mais perto |
|---|---|---|
| B84 semente 2 | 11,15 / 0 | 0,36 / 0 |
| B84 semente 1 | 3,96 / 0 | 0,55 / 0 |
| B108 semente 42 | 13,85 / 9,26 | 10,24 / 6,48 |
| B108 semente 14 | 19,42 / 16,87 | 15,64 / 12,95 |
| B108 semente 2024 | 9,75 / 7,48 | igual |
| B108 semente 6 | 3,89 / 2,77 | 2,44 / 2,07 |
| B113 semente 2 | 2,89 / 0,32 | 2,17 / 0,32 |
| B113 semente 99 | 5,68 / 1,85 | 5,37 / 1,85 |
