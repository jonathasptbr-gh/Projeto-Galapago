# Habitat — plano de desenvolvimento (geografia, flora, microfauna)

> **Plano · 2026-12-03, base `56c8cea`.** Pedido do operador: a partir do
> [estudo do ecossistema](ecossistema.md), planejar o habitat na ordem
> **geografia → flora → fauna de microcosmo**. **Não é contrato, não autoriza
> implementação e não entra na fila por existir.** O operador autorizou
> especificamente **G1, depois F0**, sem mar nem borda, com conífera na serra
> e microfauna por código em fatias posteriores; isto não autoriza G2–G5,
> F1–F4 nem M0–M4. Várias fatias dependem das decisões abertas do estudo
> ([§9 de lá](ecossistema.md#9-decisões-em-aberto)), listadas aqui como
> **portões**. Os animais grandes (coelho, cervo, bisão, lobo, víbora, águia)
> ficam fora deste plano; ele só deixa os ganchos que eles vão usar.

## Em um minuto

- **Uma peça nova sustenta as três fases:** o **campo de habitat**, puro em
  `(x, z, semente)` como o resto do mapa: altitude, declive, umidade,
  distância à água e tipo de água por célula. A geografia o produz; a flora e
  a microfauna só o **consultam** (nicho), sem recalcular nada.
- **Geografia (G1–G5):** tirar o mar e a borda, trocar o mundo finito por
  regiões com **bacia fechada** (serra → nascente → rio → lago ou pântano),
  seis biomas por gradiente de umidade, início na margem de um lago e marcas
  do mapa que envelhecem.
- **Flora (F0–F4):** primeiro recuperar a **oficina autoral de malhas** (o
  gerador do Godot ainda está no histórico do git) como ferramenta Node;
  depois as espécies em lotes — árvores estruturais, arbustos de fruta,
  plantas de margem e pântano —, todas descritas por dados (nicho, porte,
  variação, estações, fruto).
- **Microfauna (M0–M4):** um núcleo de simulação barato (aparece perto do
  observador, população global persistente), depois insetos, vida aquática e
  pássaros em bando; tudo instanciado, animado no shader, com orçamento.
- **O que já existe e é reaproveitado:** bacias regionais de água
  ([hidrografia.ts](../../web/src/sim/mapa/hidrografia.ts)), pesos contínuos de
  bioma ([campo.ts](../../web/src/sim/mapa/campo.ts)), planejamento puro da
  flora ([flora_detalhada.ts](../../web/src/flora_detalhada.ts)), folhagem por
  estação ([folhagem.json](../../dados/folhagem.json)), partículas do clima e
  o save com edições de relevo ([save.ts](../../web/src/sim/mapa/save.ts)).

## 1. Princípios que valem para todas as fases

1. **Simulação pura primeiro.** Campo, nicho, distribuição e comportamento
   moram em `web/src/sim/`, determinísticos, sem `Math.random`, com teste. O
   desenho só lê o plano (como `planejarFlora` já faz).
2. **Três camadas do estudo** ([§4](ecossistema.md#4-memória-do-mapa-e-memória-do-mundo)):
   **base** (nasce da semente, volta igual), **marcas** (envelhecem com tempo
   e distância) e **memória** (registro pequeno e permanente). Toda peça nova
   declara em qual camada vive.
3. **Chunk independente.** Tudo que a geografia produz sai de `(cx, cz,
   semente)` com halo, como hoje; emenda entre chunks é teste obrigatório.
4. **Dados em `dados/`.** Espécies, nichos, estações e orçamentos em JSON
   (`habitat.json`, `flora_especies.json`, `microfauna.json`, nomes a
   confirmar), com `_leia` e valores de reserva no código, como
   [clima.json](../../dados/clima.json).
5. **Qualidade e orçamento juntos.** Cada fatia visível tem aceite no aparelho
   e medição de FPS comparável; nenhuma fatia reduz a qualidade atual da mata.
   Os números de orçamento abaixo são **provisórios**, a medir.

## 2. Portões (decisões do estudo que travam fatias)

| portão | decisão ([estudo §9](ecossistema.md#9-decisões-em-aberto)) | trava | recomendação deste plano |
|---|---|---|---|
| P-mar | 8. mundo sem mar e sem borda: quando o gerador muda | G1–G3 | antes da flora nova, para não plantar duas vezes |
| P-butiá | 5. palmeira vira butiá; carvalho dominante | F1 | sim aos dois |
| P-lista | 6. frutas, plantas e insetos da primeira fatia | F1–F3, M1 | os lotes mínimos de §4.3 e §5.3 |
| P-água | 4. fauna aquática mínima e corvos | M2, M3 | peixinhos, girinos, sapo e libélula sim; corvos depois |
| P-memória | 7. tempo de recuperação e envelhecimento do save | G4 | marcas com meia-vida em dias de jogo, número a calibrar |
| P-modelo | modelo autoral ou baixado para a microfauna | M1–M3 | autoral (malhas de 20 a 300 triângulos); sapo pode vir do Quaternius já catalogado |

## 3. Fase G — geografia

**Objetivo:** o terreno passa a seguir o ciclo regional da água do estudo
([§3](ecossistema.md#3-geografia)); o bioma nasce do gradiente de umidade,
não de faixas de altura.

### 3.1 Estado atual × alvo

| tema | hoje (código) | alvo |
|---|---|---|
| limite | mundo de 2048×2048, mar fora (`dentroDoMundo`) | sem borda; regiões se repetem com variação pela semente |
| nível de base | `h ≤ 0` é oceano | sem oceano; o ponto mais baixo de cada bacia é lago, pântano ou campo seco |
| água | 1 lago + 1 afluente curto por região de 128 células (antigo `agua_selo.ts`; agora [hidrografia.ts](../../web/src/sim/mapa/hidrografia.ts)) | bacia completa: nascente na serra, riacho, rio, lago ou pântano |
| biomas | praia, montanha, floresta, planície (`pesosBioma`) | serra, campo, floresta densa, borda da mata, margem, pântano |
| praia | costa que desagua no mar (`desagua`) | praia de rio: areia e cascalho na margem |
| início | praia ou planície baixa perto de `(0,0)` | margem de lago perto de `(0,0)` |
| edições | selos de relevo guardados para sempre | marcas que envelhecem (G4) |

### 3.2 Fatias

**G1 — campo hidrológico regional (sim pura).**
- Macro-região de bacia (ordem de 256 a 512 células, a calibrar) com uma
  **serra-caixa-d'água**, uma ou mais nascentes e um **ponto terminal** (lago,
  pântano ou banhado). Generaliza o selo de hoje: mesma ideia analítica e
  local, com raio de busca nas regiões vizinhas, sem enchimento global.
- O rio desce por um caminho meandrado da nascente ao terminal, largura
  crescente (riacho → rio), cortando o leito no mesmo campo de altura que a
  malha, a `Mundo` e a água já leem (o padrão da T5).
- Elevação sem mar: o continente vira relevo regional; o `OFF` e o teste de
  oceano saem. **Recalibrar** as constantes de `campo.ts` (o próprio arquivo
  avisa) e regravar as cotas de bioma nos testes.
- Saída por célula: `distAgua`, `tipoAgua` (nascente, riacho, rio, lago,
  pântano) e `umidadeHidro`.
- Aceite: prévia 2D (a do `relevo.html`) mostrando bacias, rios contínuos sem
  corte na divisa de chunk; teste de emenda com 10 mil bordas; custo por
  chunk medido contra os 0,62 ms da F0.

**G2 — seis biomas pelo gradiente.**
- Umidade final = clima macro (ruído de hoje) + proximidade de água + altitude.
- Pesos contínuos, somando 1: **serra** (alto, declive), **campo** (seco,
  plano), **floresta** (úmido), **margem** (perto da água), **pântano** (baixo,
  plano, junto ao terminal). A **borda da mata** não é peso próprio: é a faixa
  de transição da floresta (peso entre ~0,3 e ~0,7), o que mantém a regra de
  ecótono ([mapa procedural §6.5](mapa-procedural.md#65-ecologia-e-regra-ecótono-não-muro)).
- Afeta: `ChunkMapa.pesos` (4 → 5 planos), `materialDeBioma`, o splat do chão,
  a grama e a vegetação. Pântano ganha regra: andar lento e neblina baixa (a
  neblina do rio do [clima](../CLIMA.md) é o ponto de partida).
- Aceite: render de cada bioma no aparelho; cotas globais registradas; nenhuma
  fronteira reta.

**G3 — início, horizonte e save.**
- Início na margem do lago mais próximo de `(0,0)` (o selo obrigatório perto
  do início já existe e muda de papel).
- Sem mar: espuma, profundidade e cor do mar passam aos lagos; a névoa de
  horizonte continua escondendo a janela.
- Mundo sem borda: hash inteiro e rebase da janela já existem; acrescentar
  teste de andar longe da origem (precisão). Se o operador preferir, um mundo
  finito muito grande serve de etapa intermediária.
- Save formato 3: o gerador muda, então edições antigas de relevo não batem
  com o chão novo; descartar com aviso, sem quebrar o boot.

**G4 — memória do mapa** (portão P-memória).
- Cada marca (selo de relevo, árvore removida, buraco, fruta colhida) guarda
  o instante de jogo em que nasceu; o peso dela decai com o tempo e mais
  rápido longe do jogador. Marca esgotada sai do save.
- Registro permanente separado e pequeno: população estimada por espécie,
  extintas, protegidas, fatos da história. A microfauna (M0) já escreve nele.
- Aceite: a cratera some depois do tempo calibrado; a mesma cratera continua
  enquanto o jogador está perto; save não cresce sem limite.

**G5 — zonas sazonais (gancho da migração).**
- Consulta pura por região: pasto de verão (serra mais próxima) e abrigo de
  inverno (vale, pântano). Só dados para a fauna grande futura; a microfauna
  usa a mesma consulta para estação.

### 3.3 Estado da implementação G1 (2026-12-03)

- **Implementado localmente; aceite visual/FPS no aparelho pendente.** Bacias
  regionais fechadas em [bacia.ts](../../web/src/sim/mapa/bacia.ts) e
  [hidrografia.ts](../../web/src/sim/mapa/hidrografia.ts): 1–2 rios por bacia,
  leitos e lagos cortados na malha, pântanos em parte das bacias, distância,
  tipo e umidade hídrica consultáveis; o início é seco, perto do lago. Sem
  mar, praia oceânica ou borda geográfica; `±2²⁰` é só limite de precisão do
  save/entrada, não parede do mundo. O plano de mar também saiu da cena e da
  prévia de debug. Edições de terreno do gerador anterior são descartadas com
  aviso ao carregar; restante do save permanece.
- **Evidência automatizada:** teste de bacias nas sementes 0–49 e em região
  remota; todo ponto amostrado nos rios das 49 bacias conserva água, nível
  descendente e não atravessa divisor; 10 mil amostras repetidas após inversão
  da ordem da consulta e 10 mil pares ladeando emendas de chunks sem degrau;
  `tools/testes.sh` passa. Na janela da semente 42 a
  recalibração de densidade mantém 152 árvores, 417 plantas/rochas de sub-bosque
  e ~747 mil triângulos de flora (<800 mil; não é medição de FPS). A região
  inicial pode ter margens separadas por água: a porção andável conectada ao
  jogador é medida e não é minúscula, mas não se exige que toda a janela
  seja acessível a pé sem atravessar o rio.
- **Não implementado:** seis biomas e margem de G2, marcas temporais de G4,
  zonas sazonais G5. Imagem no aparelho, comparação visual e desempenho real
  ainda são portões de aceite, não aprovados pelo teste lógico.

## 4. Fase F — flora

**Objetivo:** a mata atual continua (qualidade preservada) e ganha as
espécies do estudo ([§6](ecossistema.md#6-flora-que-serve-de-comida)), com
nicho, variação e estações descritos por dados.

### 4.1 F0 — a oficina autoral de malhas

- A mata é **autoral**, gerada por código ([MODELOS-3D](../MODELOS-3D.md)).
  O gerador original saiu com o Godot, mas está no histórico:
  `git show c9be619^:jogo/mundo3d/natureza/malhas.gd` (525 linhas: árvore,
  figueira, emergente, arvoreta, palmeira, samambaia, sub-bosque, capim,
  rocha, tronco). Hoje o [flora.json](../../web/public/data/flora.json) é um
  asset congelado e não dá para criar espécie nova nele.
- Portar para `tools/flora/` (Node, sem dependência de rede): semente →
  malha no formato de `MalhaFlora` (posições + cor por vértice), com os mesmos
  ramos curvos, ramúsculos e folhas geométricas.
- Saída **candidata** por espécie/variante em
  [tools/flora/candidates/todas/](../../tools/flora/candidates/todas/), fora
  do runtime. Só **após aceite visual** exportar para
  `web/public/data/flora/<especie>.json` e carregar sob demanda; o
  [flora.json](../../web/public/data/flora.json) atual permanece intacto.
- Prancha por espécie para o operador (vista lateral e de cima, CPU, como a de
  [modelos 3D](../MODELOS-3D.md#fluxo-do-achado-à-aprovação)), com triângulos
  por variante.
- Aceite: as 5 espécies atuais regeneradas lado a lado com as congeladas, mesma
  silhueta e orçamento; ferramenta reprodutível (mesma entrada, mesmos bytes).

**Estado F0 (2026-12-03): ferramenta pronta; substituição visual não aceita.**
A [oficina Node](../../tools/flora/README.md) porta os triângulos, ramos,
folhas, massas, proxies e as cinco árvores atuais mais quatro famílias de
sub-bosque; capim fica disponível como extra sem equivalente no asset antigo.
Na semente histórica, as [24 malhas candidatas](../../tools/flora/candidates/todas/comparacao.json)
têm variantes e pares completos e saída repetível, mas **não são idênticas**:
21/24 têm a mesma contagem de triângulos, enquanto Figueira_1 ganha uma
pernada (+99 tri lenho, +736 copa) e Palmeira_0 uma fronde (+140 copa).
Caixas, cores e hashes diferem porque RNG, cores e precisão Godot não são
byte-idênticos no port JS. Há pranchas ortográficas lado a lado **do organismo
inteiro**: [mata](../../tools/flora/candidates/todas/Arvore_Mata_0.svg),
[figueira](../../tools/flora/candidates/todas/Arvore_Figueira_1.svg),
[emergente](../../tools/flora/candidates/todas/Arvore_Emergente_0.svg),
[arvoreta](../../tools/flora/candidates/todas/Arvore_Arvoreta_0.svg) e
[palmeira](../../tools/flora/candidates/todas/Arvore_Palmeira_0.svg).
A prancha CPU prova silhueta e escala estáticas, **não prova materiais,
translucidez, vento, sombra, qualidade Three/Godot nem FPS**. Nenhum asset do
jogo foi trocado; aceite visual no aparelho e decisão de ajuste de fidelidade
ficam pendentes antes de integrar carga por espécie.

### 4.2 Modelo de dados de uma espécie

Um registro em `dados/flora_especies.json` descreve tudo que muda de uma
espécie para outra; o código não ganha `if` por espécie:

- **forma:** gerador e parâmetros (altura, copa, ramos, folha), número de
  variantes de malha, orçamento de triângulos;
- **nicho:** pesos de bioma, faixa de umidade, altitude, declive máximo,
  distância à água, tolerância à sombra;
- **distribuição:** densidade, raio mínimo entre indivíduos, agrupamento
  (bosque, moita, tapete), dominância;
- **estações:** cor de folha por estação (estende `folhagem.json`), queda de
  folha, flor, fruto;
- **comida:** item, estação, atrito (altura, espinho, cavar, água), classe do
  Scanner (comestível, venenoso, alucinógeno).

### 4.3 Lotes de espécies (portões P-butiá e P-lista)

| lote | espécies | bioma | observação |
|---|---|---|---|
| **F1 árvores estruturais** | carvalho (dominante, bolotas), macieira silvestre, cerejeira, castanheiro, butiazeiro | floresta, borda, encosta, campo e margem | butiazeiro reaproveita o gerador da palmeira (estipe, cacho laranja) |
| **F2 arbustos e chão** | amora, framboesa, mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem, cogumelos | borda, clareira, serra, campo, floresta úmida | o azevinho é a planta-armadilha do Scanner |
| **F3 água e pântano** | taboa, nenúfar, agrião, junco, cascalho de margem | margem, pântano, nascente | lê `tipoAgua` do G1; nenúfar flutua no nível fixo do lago |
| **F4 mel** | oco de árvore com colmeia | floresta, borda | a abelha é da microfauna (M1) |

As espécies atuais ganham papel: mata alta e emergente na floresta densa,
figueira na encosta abrigada, arvoreta na borda. A ausência de conífera numa
mata temperada com neve é **pergunta ao operador**, não proposta do estudo.

### 4.4 Variação (três níveis)

1. **Malha:** 2 a 3 variantes por espécie, sementes diferentes no gerador.
2. **Instância:** escala, giro, inclinação, tom e matiz por hash da célula
   (como `corDaArvore` hoje), faixas definidas por espécie.
3. **Tempo:** estação e clima no shader, sem trocar malha: cor e queda de
   folha (já existem), flor na primavera, fruto quando maduro, neve na copa.

O **fruto é camada própria**: instâncias pequenas e baratas presas a pontos de
ancoragem gerados com a copa, ligadas pelo calendário e apagadas pela colheita
(uma marca do G4). Assim colher não refaz a árvore.

### 4.5 Padrões de distribuição

- **Nicho por pontuação:** cada célula dá uma nota por espécie a partir do
  campo de habitat; o sorteio por hash escolhe entre as notas.
- **Agrupamento:** ruído de baixa frequência por espécie (bosque de carvalho,
  moita de amora, tapete de morango), não pontos soltos uniformes.
- **Sucessão na borda:** da floresta para o campo, árvore → arvoreta →
  arbusto de fruta → capim alto.
- **Exclusão:** raio mínimo entre troncos, nada sobre água fixa, POI, trilha
  ou clareira do início (regras que `planejarFlora` já aplica).

### 4.6 Implementação no código

- `Especie` em [vegetacao.ts](../../web/src/sim/mapa/vegetacao.ts) deixa de
  ser lista fixa: a tabela de espécies por bioma sai do registro de dados.
- `planejarFlora` passa a iterar o registro; tronco/copa pareados por
  espécie e variante (hoje `parDaEspecie`), mais a camada de fruto.
- Orçamento por chunk (triângulos e instâncias) com teto e prioridade; o que
  passar do teto sai primeiro do sub-bosque, nunca da árvore estrutural.
- Aceite por lote: prancha aprovada, render no aparelho por bioma, FPS
  comparável à mata de hoje; testes de determinismo, emenda, cotas por bioma e
  fruto aparecendo e sumindo com o calendário.

## 5. Fase M — fauna de microcosmo

**Objetivo:** a vida pequena do estudo ([§5.2](ecossistema.md#52-fauna-de-ambiente)
e [§7](ecossistema.md#7-insetos)) — insetos, pássaros pequenos, peixes, sapos e
girinos, libélulas — como ambiente legível, comida com atrito e alarme.

### 5.1 M0 — núcleo da simulação

- `web/src/sim/microfauna.ts`, alimentado por `dados/microfauna.json`: por
  espécie, habitat (do campo), estação, hora, clima, comportamento, classe do
  Scanner, cor (regra do aposematismo) e orçamento.
- **Teoria do Observador:** indivíduos só existem num raio em volta do
  observador. Os **focos** (colmeia, cardume, bando, moita com borboletas)
  são fixos por hash da célula; o indivíduo nasce do foco ao entrar no raio e
  some ao sair, sem custo fora da vista.
- **População global** no registro permanente (G4): a densidade de cada foco
  é escalada por ela; espécie extinta não materializa.
- Comportamentos como máquinas de estado curtas: vagar, pousar, fugir
  (raio de alarme), seguir (gancho para o bisão), voltar ao foco.
- Passo fixo e `Rng` com semente (sem `Math.random`); longe da câmera, passo
  mais raro.

### 5.2 Modelos e animação (portão P-modelo)

- **Autoral**, pela mesma oficina da F0 (`tools/fauna/`): corpo de inseto,
  peixe e pássaro pequeno em 20 a 300 triângulos, cor por vértice na paleta
  do jogo. Baixar modelo para bicho de poucos pixels não compensa o crédito e
  a licença; o **sapo** pode vir do Quaternius (CC0, já em
  [MODELOS-3D](../MODELOS-3D.md#candidatos-registrados-2026-11-26)).
- **Animação no vertex shader** (batida de asa, nado, pulo) com fase por
  instância: um `InstancedMesh` por espécie, sem esqueleto.
- **Abaixo de poucos pixels na tela vira partícula** (mosquito, vaga-lume,
  mariposa distante), reaproveitando o sistema de
  [partículas](../../web/src/particulas_view.ts).

### 5.3 Lotes

| fatia | espécies | onde · quando | comportamento-chave |
|---|---|---|---|
| **M1 insetos** | gafanhoto, borboleta laranja (venenosa) e marrom (segura), libélula, vaga-lume, mosquito, mariposa, abelha, larva em tronco podre, rola-bosta | campo, borda, margem, pântano, noite de verão | pula ao passar; foge rápido (libélula); brilho (vaga-lume); vem à luz do drone (mariposa); larva parada no tronco caído |
| **M2 aquática** | peixinhos em cardume, girinos, sapo, libélula sobre a água | lago, rio, raso da primavera, margem e pântano | cardume confinado à água com profundidade, foge da sombra; sapo pula para a água e coaxa à noite |
| **M3 pássaros pequenos** | bando de pássaros pequenos (corvos depois) | árvores, chão aberto, frutinhas | alarme em bando que se propaga; come frutinhas (marca de colheita); segue o rebanho (gancho) |

Ordem M1 → M2 → M3: insetos e água são mais baratos e já têm
habitat pronto depois do G1–G2; o bando precisa de árvores e frutos da F1–F2.

### 5.4 Estação, hora e clima

- Inverno quase sem inseto; pássaros e peixes continuam (mais lentos).
- Chuva esconde borboletas e abelhas; mosquito cresce depois da chuva.
- Noite: vaga-lume (verão), mariposa, sapo; dia: borboleta, gafanhoto,
  cigarra.
- Os mesmos canais do [clima](../CLIMA.md) e do calendário já existentes.

### 5.5 M4 — ganchos de jogo (só ganchos)

Pegar inseto (energia), veneno, alucinógeno (marcado como fictício no
estudo), alarme que avisa a presa: a regra de jogo depende do conceito, dos
gestos e do Scanner, que são design do operador. M4 deixa só a interface
(evento de alarme, item de comida, classe do Scanner).

### 5.6 Orçamento inicial (a medir)

| classe | ativos no raio | chamadas de desenho |
|---|---|---|
| insetos | até ~300 | 1 por espécie visível |
| pássaros | até ~40 | 1 por espécie |
| peixes e girinos | até ~60 | 1 por espécie |
| partículas | dentro do teto atual de partículas | — |

Aceite por lote: ver no aparelho cada espécie no habitat e na hora certos;
FPS comparável à cena sem microfauna; testes de determinismo dos focos,
confinamento à água, raio de materialização e população escalando densidade.

## 6. Ordem e dependências

| ordem | fatia | depende de | autorização |
|---|---|---|---|
| 1 | G1 campo hidrológico | P-mar | sim, própria |
| 2 | G2 seis biomas | G1 | própria |
| 3 | G3 início, horizonte, save | G2 | própria |
| 4 | F0 oficina autoral | — (pode correr junto da G1, outro escritor não) | própria |
| 5 | F1 árvores estruturais | F0, G2, P-butiá | própria |
| 6 | F2 arbustos e chão · F3 água e pântano | F1 · G1 | própria cada |
| 7 | M0 núcleo · M1 insetos | G2 | própria cada |
| 8 | M2 aquática | G1, M0, P-água | própria |
| 9 | M3 pássaros · F4 mel | F1–F2, M0 | própria cada |
| 10 | G4 memória · G5 zonas | P-memória | própria cada |

Uma fatia por vez no clone (um escritor), cada uma fechada com
`tools/testes.sh` e aceite visual quando for visível.

## 7. Riscos

| risco | impacto | mitigação |
|---|---|---|
| recalibrar `campo.ts` muda o mundo inteiro e quebra cotas e saves | alto | G1 com prévia 2D antes do jogo; save 3 com descarte avisado |
| bacia local gera rio interrompido na divisa da região | alto | raio de busca nas regiões vizinhas e teste de continuidade do leito |
| mundo sem borda perde precisão longe da origem | médio | hash inteiro, rebase existente e teste de distância |
| espécies novas estouram triângulos | alto | orçamento por espécie e por chunk; prancha com contagem antes de entrar |
| microfauna custa CPU fora da vista | médio | só no raio do observador, passo raro longe, instanciado |
| port do gerador perde o visual da mata | alto | comparação lado a lado com o asset congelado antes de trocar |

## 8. O que o operador decide para começar

1. Os portões de §2, em especial **P-mar** (abre a G1).
2. Se o primeiro pacote é **G1** sozinho ou **G1 + F0** em sequência.
3. Conífera na serra: entra na F1 ou não.
4. Microfauna autoral (recomendado) ou baixada.
