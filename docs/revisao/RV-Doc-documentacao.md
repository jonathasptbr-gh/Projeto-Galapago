# RV-Doc — levantamento da documentação

> Frente **RV-Doc** da [revisão depois da Fase 1](../ROADMAP.md#revisão-depois-da-fase-1-agendada-pelo-operador).
> Só levantamento (2026-12-14): nenhum documento foi reescrito. Os lotes no
> fim esperam o plano único da gerência e a aprovação do operador. Números
> medidos no clone em `ce565f8`, com o histórico completo.

## Resumo

- **O guia da água virou diário.** `guias/agua.md` tem 3 007 linhas em 41
  seções, uma por item (A1, A2 … V3b, L12, R7), em ordem de entrega. O
  contrato diz que guia é curto e que não há histórico; na prática os guias
  da água e da flora (740 linhas) são o histórico. O vento mora quase todo
  no guia da água.
- **O roadmap pesa no método.** O `ROADMAP.md` está em 213 dos 361 commits
  dos últimos 14 dias (59 %, a um ponto do vermelho do `reavaliar.sh`).
  Metade do arquivo (21 de 40 KB) são linhas já feitas, e há células de
  tabela com até 1 270 caracteres: no celular, a tabela não se lê.
- **O contrato não descreve a prática de hoje.** Gerência, sessões filhas,
  relatório fixo por `send_message` e push direto em `main` estão espalhados
  num só parágrafo de 50 linhas do protocolo (Fechar). O `AGENTS.md` ainda
  manda perguntar ao operador e abrir a sessão seguinte, o que a sessão filha
  não deve fazer.
- **Há textos desatualizados que o guardião não pega:** prosa que diz
  "futuro" para o que já existe, "R5 vem depois" com a R5 feita, estudos
  decididos que ainda dizem "o operador escolhe", um conceito que descreve a
  temperatura como global depois do GL1.
- **Os nomes renomeados estão em ordem.** maré→onda, figueira→tília,
  emergente→bétula, palmeira→salgueiro e butiá→pereira só aparecem como
  histórico ("no lugar de"), no código e nos docs. O calendário de 6,4 min
  está certo no guia do clima. Exceções: a lista abaixo.

## 1. Inventário

Últ. = data do último commit; c = quantos commits mexeram no arquivo.

### Contrato, método e máquina

| arquivo | linhas | para quem | últ. | c |
|---|---|---|---|---|
| `AGENTS.md` | 92 | todo agente | 12-14 | 72 |
| `CLAUDE.md` | 13 | sessão na nuvem | 12-12 | 5 |
| `PROTOCOLO-AGENTES.md` | 156 | todo agente | 12-13 | 20 |
| `AMBIENTE.md` | 106 | agente (máquina) | 12-12 | 11 |
| `PROMPT-DE-SESSAO.md` | 70 | agente (passagem) | 12-12 | 4 |
| `ROADMAP.md` | 301 | operador e gerência | 12-14 | 213 |

### Guias do que existe

| guia | linhas | seções | últ. | c |
|---|---|---|---|---|
| `guias/agua.md` | **3 007** | 41 `##` + 8 `###` | 12-14 | 92 |
| `guias/flora.md` | 740 | 12 `##` | 12-14 | 27 |
| `guias/web.md` | 210 | 4 | 12-14 | 23 |
| `guias/arte.md` | 163 | 3 | 12-14 | 19 |
| `guias/mundo.md` | 158 | 5 | 12-14 | 7 |
| `guias/clima.md` | 142 | 2 | 12-14 | 16 |
| `guias/criatura.md` | 53 | 2 | 12-14 | 6 |

### Conceitos e estudos

| arquivo | linhas | estado | últ. |
|---|---|---|---|
| `CONCEITO.md` | 44 | parte desatualizada | 12-14 |
| `conceito/montanha.md` | 513 | proposta viva (MB) | 12-14 |
| `conceito/biomas.md` | 354 | decidido (GL0) + diagnóstico velho | 12-14 |
| `conceito/agua.md` | 315 | 70 % são análises já executadas | 12-13 |
| `conceito/tabela-elementos-criatura.md` | 175 | a revisar (item 13) | 12-05 |
| `conceito/nucleo.md` | 123 | decidido em parte | 12-14 |
| `conceito/estilo.md` | 52 | executado (E0–E8) | 12-12 |
| `conceito/mundo.md` | 41 | metade executada | 12-14 |
| `conceito/ecossistema.md` | 38 | vivo | 12-14 |
| `conceito/elementos.md` | 25 | parte superada pelo núcleo | 12-04 |
| `ESTUDO-M0-MONTANHAS.md` | 329 | decidido → MB | 12-14 |
| `ESTUDO-R7-BEIRA-VIVA.md` | 269 | decidido (D) e feito | 12-14 |
| `ESTUDO-T3-FOLHAGEM.md` | 263 | decidido (E) e feito | 12-14 |
| `ESTUDO-CONCEITO-NARRATIVO.md` | 240 | §1–9 velhos; §10 vivo | 12-14 |

Todos os arquivos de `web/src/` e `web/src/sim/` são citados por algum guia.
Quatro dados não são: `camera3d.json`, `folhagem.json`, `relevo.json` e
`terrenos.json`.

### Guias longos e como dividir

**`guias/agua.md` (3 007 linhas).** Cada seção conta o pedido, a decisão do
operador, os números medidos e as imagens de um item. Para saber "como é a
margem hoje" é preciso ler N1, N2, CB, CB2, CB3, R1, R2, L6, L11 e R7 e
somar as camadas. Proposta: um guia por sistema, escrito no presente, com o
estado atual e uma linha de origem por regra ("N2, 2026-12-13"); o resto
fica no git.

| guia novo | junta | tamanho-alvo |
|---|---|---|
| `agua.md` | bacias, contorno, foz, rios orgânicos, A1–A8c, cheia, poças, chuva (A7c–A7f, B1), R7 | ~350 |
| `beira.md` | receitas de margem e chão da beira: R1–R5, N1, N2, N4–N6, CB–CB3, L6, L11, P1/L17 | ~350 |
| `beira-flora.md` (ou dentro de `flora.md`) | N3, N3b, R6, R6b, L2, L3, L7, L12 | ~200 |
| `vento.md` (ou dentro de `clima.md`) | V1–V3b (agua), L13, L15, sub-bosque V3b (flora), "Vento e fogo" (clima) | ~200 |

**`guias/flora.md` (740 linhas)** tem o mesmo formato por item (T1, T2, T2b,
T3, GL3a, item 3): virar um guia por camada (espécies e onde nascem,
modelos e oficina, folhagem e T3, frutos e calendário), ~300 linhas.

**`conceito/montanha.md` (513)** fica como está até o operador decidir as
10 perguntas (junto com a 5b); depois, o que for decidido sai do conceito e
vai para o roadmap.

### Desatualizado em relação ao código (o guardião não pega)

| onde | o que diz | o que é hoje |
|---|---|---|
| `guias/mundo.md` §Regra e desenho | "Pântano mais comum, lentidão e neblina baixa são **futuro**" | feitos na R4 (`pantano.ts`, guia da água e do clima) |
| `guias/clima.md` §Vento e fogo | "As copas e os troncos seguem o vento rígido de antes" | as copas seguem a lei da altura desde a V3b |
| `guias/clima.md` §Calendário | "foi dividido por 4 (o dia encurtou ~3,73×)" | `calendario.json` diz "divididas por ~3,73"; os dois não podem valer |
| `guias/arte.md` §Perfis | tabela de 9 linhas | `qualidade.ts` tem ainda `fluidezAgua`, `respingosAgua` e `folhagemT3` (BAIXA sem T3), fora da tabela |
| `guias/agua.md` | `pesoDaPoca` | o nome não existe mais no código |
| `guias/criatura.md` (abertura) | "o futuro núcleo será redesenhado com o operador" | o núcleo foi decidido em 2026-12-14 (`conceito/nucleo.md`), só não foi implementado |
| `conceito/biomas.md` §Clima e estação hoje | "a temperatura é um número só para o mundo inteiro… não depende do lugar nem da altitude" | o GL1/GL1b deu temperatura por lugar |
| `conceito/mundo.md` | pântano como proposta "para discussão" | é a R4, feita |
| `conceito/elementos.md` | "Vida, dano e morte (P30): decidir…" | decidido no núcleo (barra unificada, morte permanente) |
| `CONCEITO.md` | "Rascunho para revisão (2026-12-04)"; próxima construção = "rios, depois F1 e F2" | tudo isso está feito; a próxima é RV, 5b, GL2 e montanha |
| `ESTUDO-R7`, `ESTUDO-T3`, `ESTUDO-M0` (abertura) | "o operador escolhe a opção" | escolhidas: D, E e o plano MB |
| `ESTUDO-R7` (título e texto) | "mini-maré" | o operador corrigiu para ondulação da margem (onda); o guia já diz isso |
| `ESTUDO-CONCEITO-NARRATIVO` §4 e §6 | "Roadmap #1, #4", "Pântano + Água" como pendentes | numeração e estado velhos; só a §10 vale |
| `AMBIENTE.md` §Sessão na nuvem | clone em `/home/user/Projeto-Galapago`; o preparo faz `fetch --unshallow` e `pnpm install` | na sessão filha (aberta pela gerência), o clone está em `/home/user/projeto-galapago`, raso (50 commits), sem `node_modules`, e em HEAD destacado |
| `PROMPT-DE-SESSAO.md` | caminho da nuvem com maiúsculas; fecha com o "encerramento de ciclo" | o mesmo caminho errado; com gerência, a passagem é dela |

### No roadmap (prosa e estado)

- **Rios, margens e pântano:** "R1–R4 e R6 feitas; a R5 vem **depois**" — a
  R5 e a R7 estão feitas e o bloco inteiro também.
- **"Margens naturais (Agora)"** e **"Fase 1 (depois dos blocos de margens e
  rios)"**: títulos velhos; a Fase 1 fechou.
- **Revisão depois da Fase 1:** "ao fechar a Fase 1, antes do GL1" — o GL1
  e o GL1b já estão feitos.
- **Frentes**, linha "Mapa e relevo": "depois: M0 (opção escolhida)" — o M0
  terminou e virou o MB/M1–M11. Linha "Chão da beira": "não pode andar junto
  com a R5" — a R5 está feita.
- **Item 22:** a célula mistura o que foi feito ("em 2026-12-12", três vezes)
  com o que falta.
- O bloco **Estilo visual** está todo feito e é histórico.

### Duplicação e contradições entre guia, conceito e roadmap

- **Vento** em três guias: `clima.md` (Vento e fogo), `agua.md` (V1–V3b,
  com ~370 linhas) e `flora.md` (L13, L15, sub-bosque V3b). O `clima.md`
  resume e aponta para os outros, mas o resumo ficou velho (copas).
- **Pântano (R4)** em `agua.md`, `clima.md` (névoa e lama), `criatura.md`
  (marcha −25 %), `mundo.md` (como "futuro") e `conceito/mundo.md` (como
  proposta).
- **Calendário** em `clima.md`, `conceito/biomas.md` (duas vezes, §Clima e
  §Decisões), `roadmap` (item 5 e GL1, cada um com o calendário inteiro) e
  `calendario.json` (`_leia`). O número é o mesmo; o texto repetido é o risco.
- **`conceito/agua.md`**: sete das dez seções são "análise/observação de
  2026-12-13" de itens já feitos (N1–N6, CB, CB2, N3b, R6b). Pelo contrato,
  conceito é "ideia ainda não implementada": essas seções são histórico.
- **Pedido do operador repetido:** o mesmo pedido aparece na célula do
  roadmap, na abertura da seção do guia e na observação do conceito (ex.: CB2,
  N3b, R6b).
- **`ESTUDO-CONCEITO-NARRATIVO.md` × `conceito/nucleo.md`:** o núcleo
  decidido está nos dois (§10 e o conceito), e o `CONCEITO.md` resume de novo.

## 2. Roadmap

**Tamanho:** 301 linhas, 40,5 KB, 50 linhas riscadas ("feito") que somam
21,2 KB. As células mais longas: T2b (1 269 caracteres), R7 (1 192), T3
(1 047), V3 (845), GL1 (841).

**Para o operador no celular:**
- Tabela de 4 colunas com célula de 1 000+ caracteres vira rolagem lateral
  no app; o que ler primeiro (o que está aberto) fica no meio de 50 linhas
  feitas.
- A ordem não ajuda: Frentes e Bugs estão no topo (bom); logo depois vêm
  quatro blocos inteiros feitos (Água, Margens, Rios, Estilo) antes do que
  está aberto (5b, RV, GL2–GL7, M1–M11, Fases 2–5).

**O que mudar:**
1. **Linhas feitas → `docs/HISTORICO.md`** (ou para o git, como diz o
   contrato). No roadmap fica, por bloco fechado, uma linha: "A0–A8c, R1–R7,
   N1–N6, CB–CB3, P1, V1–V3b: feitos — [guia]". O contrato hoje proíbe
   arquivo de histórico; ou o operador abre essa exceção, ou as linhas
   simplesmente saem (o git e os guias guardam o resto). Recomendo a
   segunda.
2. **Uma frase por item, sem pedido nem decisão dentro da célula.** O próprio
   roadmap pede isso ("cada linha diz o que entrega em uma frase") e os itens
   novos não seguem. A decisão do operador vai para o guia ou o conceito.
3. **Aberto primeiro:** Frentes → Bugs → Retoques → itens abertos em ordem
   de execução → fases futuras → feitos (uma linha por bloco).
4. **Frentes:** tirar os SHAs da coluna "agora" (quando a frente está
   parada, "—" basta; o SHA está no relatório e no git). Hoje a coluna "agora"
   de 7 das 8 frentes é uma lista de commits.
5. **Bugs:** a tabela vazia com a nota "O L12 fechou" é ruído; com zero
   bugs, uma linha "nenhum aberto".
6. **Retoques (item 21):** a lista está no meio do bloco Bugs; merece
   título próprio, logo depois.

**O roadmap e o termômetro do método.** O `reavaliar.sh` dá amarelo por
causa do roadmap (59 % dos commits). 111 dos 300 commits desde 12-07 são da
gerência ("roadmap: …"). Como a gerência mexe nele a cada relatório, o sinal
"um só arquivo" deixou de medir vaivém. Opções: o `reavaliar.sh` ignora
`docs/ROADMAP.md` nesse sinal, ou o estado das frentes sai do roadmap (ver o
lote D6). É decisão do operador (mexer no limite é mudar o contrato).

## 3. Contrato (AGENTS.md, PROTOCOLO, CLAUDE.md)

### O que a prática mudou

| regra escrita | prática de hoje |
|---|---|
| AGENTS §Ritmo: ao fechar, perguntar ao operador e abrir a sessão nova | a sessão filha entrega à gerência e **para**; a gerência abre a próxima |
| AGENTS §Relatório: "o que foi feito, como testar, próximo passo" | formato fixo: entregue, commit, como testar, não verificado, decisão pendente, inteiro por `send_message` |
| Protocolo §Executar: "um escritor por clone por vez" | várias sessões escrevem em `main` ao mesmo tempo, cada uma no seu clone; a regra real é "uma frente por sistema" e `git pull --rebase` antes do push, que só está no roadmap |
| Protocolo §Começar: "ler o item do roadmap" | a sessão filha recebe o item no prompt da gerência |
| AGENTS §Documentação: "não há histórico" | os guias da água e da flora são o histórico, por item |
| AGENTS: só roadmap, guia e conceito | há relatórios em `docs/revisao/`, estudos `ESTUDO-*` e imagens em `docs/estudos/`; nenhum dos três tipos os cobre |
| Gerência "mantém Frentes e Bugs" | ela também risca itens, escreve "Como roda" e decide ordem (ex.: "gerência, 2026-12-14" no item 5) |

### Obsoleto

- **Protocolo §Fechar → "Passagem para sessão nova"**: um parágrafo de ~50
  linhas com seis regras datadas (12-09, 12-12, 12-13 ×4), três modos
  (proot, nuvem, gerência) e o limite de cadeia de 8. Difícil de seguir e
  de saber o que vale.
- **Arquivo do prompt em `~/workspace/estudos/<frente>/`**: na nuvem nada
  persiste, e com gerência o prompt vai no `create_session`.
- **`AMBIENTE.md` §Máquina de referência (proot)** como "a que o operador usa
  hoje": desde 12-12 o trabalho roda na nuvem; o proot é secundário.
- **`AMBIENTE.md` §Credenciais**: cofre `~/.dsh`, token em arquivo e
  `extraHeader` só valem no proot; na nuvem o `gh` vem do proxy.

### O que falta

- **Papéis:** quem é a gerência, a sessão de trabalho, a sessão de
  levantamento (como esta) e o agente de segundo plano; o que cada um pode
  escrever (código, roadmap, `docs/revisao/`).
- **Como publicar da sessão filha:** clone raso e HEAD destacado; push com
  `git push origin HEAD:main` depois do `pull --rebase`; completar o
  histórico antes do `reavaliar.sh`; `pnpm install` antes do gate.
- **Tipo de documento "relatório"** (`docs/revisao/`, estudos): quando nasce,
  quando morre (ex.: apagado depois que o lote executa) e se entra no mapa.
- **Prazo de um estudo:** o estudo decidido deveria encolher para "decisão +
  link" ou sair (ver §4).
- **`CLAUDE.md`** está correto e curto; só depende do `AMBIENTE.md` ficar
  certo.

## 4. Estudos e imagens

| estudo | decisão | proposta |
|---|---|---|
| `ESTUDO-T3-FOLHAGEM.md` | opção E, feita (T3, T3b) | sair; a decisão e as 3 imagens usadas ficam no guia da flora |
| `ESTUDO-R7-BEIRA-VIVA.md` | opção D, feita (R7) | sair; o guia da água já tem as imagens e a correção para onda |
| `ESTUDO-M0-MONTANHAS.md` | absorvido no plano MB | fica como referência até M1–M3; depois sai |
| `ESTUDO-CONCEITO-NARRATIVO.md` | §10 decidido; §1–9 velhos | a §10 vai para `conceito/nucleo.md`; o resto sai |

"Sair" = apagar do repositório (o git guarda) e tirar do mapa documental.

**Imagens em `docs/estudos/`** (todas citadas por algum documento; nenhuma
órfã):

| pasta | arquivos | tamanho | citada em |
|---|---|---|---|
| `r7/` | 28 | 4,9 MB | guia da água, estudo R7 |
| `t3/` | 15 | 3,0 MB | guia da flora, estudo T3 |
| `m0/` | 8 | 1,6 MB | estudo M0 |
| `gl3a/` | 5 | 1,2 MB | guia da flora |
| `mb/` | 2 | 0,5 MB | conceito da montanha |
| `item5/` | 1 | 0,1 MB | guia do clima |

São ~11 MB na árvore, 8 GIFs. O repositório tem 110 MB no `.git`; o maior
peso não é de docs (`cena.json` 8 MB e as várias versões de `flora_t3.json`,
`flora_frias.json`, `flora_f1.json` e `flora.json`, assunto da RV-C). Os
docs somam ~49 MB no histórico, a maior parte de versões do roadmap e do
guia da água (213 e 92 versões).

Apagar os estudos decididos tira ~6 MB da árvore (r7 e t3, salvo as imagens
que o guia mantém), não do histórico. Regra proposta: guia usa no máximo uma
ou duas imagens por seção, JPG de até ~200 KB; GIF só no estudo.

## 5. Lotes propostos

Para depois do levantamento das outras frentes. Só documentação: nenhum
lote mexe no jogo. Cada lote é uma sessão; nenhum depende de outro, salvo
onde indicado.

| lote | arquivos | o que muda | risco |
|---|---|---|---|
| **D1 — Contrato e protocolo** | `AGENTS.md`, `PROTOCOLO-AGENTES.md`, `PROMPT-DE-SESSAO.md` | papéis (gerência, sessão filha, levantamento, segundo plano); relatório fixo; regra de escrita concorrente (`pull --rebase`, uma frente por sistema); o parágrafo da passagem vira uma lista curta por modo; tipo "relatório" e prazo de estudo | **médio**: é o contrato; o operador aprova o texto. Mexer nele no meio de outras frentes confunde as sessões abertas: rodar entre lotes |
| **D2 — Ambiente da nuvem** | `AMBIENTE.md`, `CLAUDE.md` | caminho em minúsculas; sessão filha rasa, sem `node_modules`, em HEAD destacado; como publicar; proot vira seção secundária | baixo |
| **D3 — Roadmap enxuto** | `ROADMAP.md` | blocos feitos viram uma linha cada; uma frase por item; aberto primeiro; Frentes sem SHAs; Retoques com título próprio; prosa velha (R5, GL1, M0) corrigida | **médio**: a gerência escreve nele o tempo todo; fazer com as frentes paradas, com a gerência executando ou aprovando |
| **D4 — Guia da água dividido** | `guias/agua.md` → `agua.md`, `beira.md` (+ trechos para flora e vento); todos os links de entrada (~58: roadmap 33, flora 7, conceito da água 7, clima 5, criatura 3, arte 2, montanha 1) | reescrever no presente, por sistema; âncoras novas; imagens só as necessárias | **alto**: maior lote, muitos links. O guardião pega âncora quebrada, mas não pega fato perdido: conferir cada regra contra o código (`sim/mapa/margem_*`, `beira_*`, `agua*`). Depois de D3, que reduz os links do roadmap |
| **D5 — Flora e vento** | `guias/flora.md`, `guias/clima.md` (vento), trechos do D4 | flora por camada; um só lugar para o vento (copas na lei da altura) | médio; depois de D4 |
| **D6 — Conceitos e estudos** | `CONCEITO.md`, `conceito/agua.md`, `conceito/mundo.md`, `conceito/biomas.md`, `conceito/elementos.md`, os quatro `ESTUDO-*`, `docs/estudos/` | tirar o que já foi executado; a §10 narrativa vai para o núcleo; estudos decididos saem; mapa documental atualizado | baixo a médio: apagar é reversível pelo git, mas o operador pode querer os estudos visíveis — confirmar a lista |
| **D7 — Correções pontuais** | `guias/mundo.md`, `guias/clima.md`, `guias/arte.md`, `guias/criatura.md` | os itens da tabela "desatualizado" (pântano futuro, copas rígidas, divisão por 4 × 3,73, tabela dos perfis, `pesoDaPoca`, núcleo) e os 4 dados sem guia | baixo; pode ir primeiro, sozinho, ou dentro de D4/D5 |
| **D8 — Termômetro** (opcional) | `tools/reavaliar.mjs`, `PROTOCOLO-AGENTES.md` | o sinal "um só arquivo" deixa de contar o `ROADMAP.md`, ou conta só os commits que não são da gerência | médio: muda o limite, decisão do operador |

**Ordem sugerida:** D7 → D2 → D1 → D3 → D4 → D5 → D6 (D8 junto com D1, se
aprovado). As correções pontuais e o ambiente são baratos e tiram erro do
caminho de quem executar os lotes de código da revisão; o contrato e o
roadmap vêm antes da divisão dos guias porque definem o formato.

**Decisões do operador antes da execução:**
1. Linhas feitas do roadmap: apagar (o git guarda) ou ir para um
   `HISTORICO.md` (exceção ao contrato)?
2. Estudos decididos (T3, R7, narrativo §1–9): apagar ou manter como
   referência?
3. O `reavaliar.sh` passa a ignorar o roadmap no sinal "um só arquivo"?

## Não verificado

- Os números dos guias não foram conferidos um a um contra o código: a
  amostra cobriu janela e chunks (`mundo.md`), perfis de qualidade
  (`arte.md`), calendário (`clima.md`), nomes de arquivos e de funções em
  crase de todos os guias. Os 3 007 do guia da água merecem a conferência
  inteira no lote D4.
- Não abri as imagens; "citada" quer dizer que algum `.md` aponta para ela.
- A leitura no celular foi estimada pelo tamanho das linhas, não vista no
  app.
