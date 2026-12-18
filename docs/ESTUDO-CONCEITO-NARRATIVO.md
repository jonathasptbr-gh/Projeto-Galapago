# Estudo de Conceito: Narrativa + Mundo Procedural — Galápago

> Análise de como a narrativa de três camadas casa com o mundo procedural atual,
> identificando pontos de convergência, contradições e o que precisa ser desenvolvido.
> Organizado por ordem de dependência para correlacionar com o [roadmap](ROADMAP.md).

---

## 1. Visão Geral do Estado Atual

### 1.1 O que JÁ EXISTE no código (guias do código)

| Sistema | Estado | Arquivos-chave |
|---------|--------|----------------|
| **Mundo procedural infinito** | ✅ Completo | `sim/mapa/` — chunks 16×16, janela 5×5, semente determinística, bacias/rios/lagos, biomas, alturas contínuas |
| **Pântano (terreno)** | ⚠️ Parcial | `relevo.ts`, `hidrografia.ts` geram pântano, mas **não** há lentidão de travessia nem neblina baixa (roadmap #1) |
| **Flora F1 (6 árvores)** | ✅ Modelos prontos | `flora_detalhada.ts`, `flora_f1.json` — âncoras de fruto existem, **frutos não aparecem** (roadmap #2) |
| **Flora F2/F3** | ❌ Não iniciado | Roadmap #3, #4 — arbustos/chão e plantas de água/pântano |
| **Clima/estações** | ✅ Base existe | Temperatura, relógio, neve, chuva, nuvens, vento — **precisam calibração** (conceito/mundo.md) |
| **Criatura (Lobo.glb)** | ⚠️ Placeholder | `corpo.ts` — caminho, movimento, colisão, energia, autonomia. **Sem progressão, vida/dano/morte, adversário** |
| **Gestos/Entrada** | ✅ Completo | Rota viva, tiro, pulo, sprint, escavar, zoom, câmera — **não pressupõe inimigo** |
| **Habilidades de teste** | ✅ Toggle | Cratera, água, fogo, vento — **só para teste, não mecânicas definitivas** |
| **Edição de relevo/save** | ✅ Limitado | Crateras/aterros (256 edições), `localStorage` por semente — **não salva população, fogo, história** |
| **Memória do mundo (G4/G5)** | ❌ Conceito apenas | `conceito/ecossistema.md` — marcas locais que envelhecem, registro populacional/zonas sazonais |

### 1.2 O que a NARRATIVA Exige (três camadas)

| Camada | Resumo | Requisitos no Mundo |
|--------|--------|---------------------|
| **1. Drone Observador → Treinador** | IA controla drone, adota filhote, treina/guia criatura | Criatura com **progressão visível**, **resposta a comandos**, **ciclo de vida**, **mecânicas de treinamento** |
| **2. Simulação Autônoma** | Mundo roda sozinho; jogador explora infinidade para achar circunstâncias de espécies raras | **Ecossistema autônomo** (fauna, flora, clima, memória), **espécies raras emergentes**, **registros persistentes** |
| **3. Jogador = Galápago (IA que evolui)** | IA desenvolve empatia, ganha corpo robô, vive no mundo real | **Sistema de empatia/apego**, **mudança de "corpo" (drone → robô)**, **final com registro de DNA/clone** |

---

## 2. Análise de Convergência (O que Combina)

| Elemento Narrativo | Suporte Atual no Código | Gap |
|--------------------|------------------------|-----|
| **Mundo infinito sem civilização** | ✅ Mundo sem borda, sem mar, ±2²⁰ células | Nenhum — base perfeita |
| **Ecossistema nativo intocado** | ✅ Geração procedural determinística, biomas, hidrografia | Falta fauna, interações ecológicas, memória |
| **Estações afetando flora/fauna** | ✅ Clima/estações existem (precisam calibração) | Falta frutos sazonais (F1), flora F2/F3, fauna migratória |
| **Criatura adotada/treinada** | ⚠️ Corpo existe, gestos de rota/tiro/pulo | Falta **progressão**, **afinidade**, **sistema de treinamento**, **ciclo de vida** |
| **Simulação autônoma (rodar sozinha)** | ✅ Mundo determinístico, janela móvel | Falta **fauna com comportamento**, **memória ecológica**, **populações persistentes** |
| **Registro de DNA/clone no final** | ❌ Não existe | Precisa de **sistema de genoma da criatura**, **persistência entre sessões**, **meta-jogo** |
| **Empatia/apego do jogador** | ❌ Não existe | Precisa de **feedback emocional da criatura**, **marcos de desenvolvimento**, **consequências de cuidado/negligência** |
| **Troca de corpo (drone → robô)** | ❌ Não existe | Precisa de **mudança de representação visual/controle**, **novo moveset** |

---

## 3. Análise de Contradições / Tensões

| Tensão | Descrição | Resolução Sugerida |
|--------|-----------|-------------------|
| **Criatura "não criada por ninguém" vs. adoção** | Narrativa: filhote encontrado por interação inicial. Código: criatura única (Lobo.glb) spawnada fixa. | **Sistema de spawn dinâmico de filhote** — evento procedural (ninho, toca, abandono) que o drone descobre. Não spawn fixo. |
| **"Simulação roda autônoma" vs. jogador necessário** | Narrativa: simulação roda sozinha, jogador explora infinidade. Código: mundo só existe na janela 5×5 chunks; fora dela, estado pode se perder (`continuidade.ts`). | **Implementar memória G4/G5** — marcas locais + registro populacional que persistem fora da janela. Simulação de populações em background (simplificada). |
| **"Sem adversário provisório" vs. predadores na fauna** | Conceito: adversário provisório saiu, volta com combate. Ecossistema: lobo/víbora/águia como predadores. | **Predadores = parte do ecossistema, não "inimigos de jogo"**. Eles caçam por fome, não por "aggro no jogador". Criatura pode ser presa. Combate = consequência ecológica, não mecânica central. |
| **Habilidades de teste (tiro/água/fogo/vento) vs. elementos definitivos** | Código: habilidades de teste ligam cratera, água, fogo, vento. Conceito: elementos terra/ar/água/fogo com combinações por desenhar. | **Separar claramente**: "Habilidades de teste" = ferramenta de dev. "Elementos da criatura" = sistema de progressão/desbloqueio narrativo. Não confundir. |
| **Save limitado (256 edições) vs. história longa** | Save atual só guarda edições de relevo. Narrativa exige registro de DNA, ciclo de vida, empatia, marcos. | **Novo sistema de save narrativo** — separado do save de relevo. Guarda: genoma da criatura, marcos de desenvolvimento, estado do ecossistema (populações, áreas queimadas/colhidas), escolhas do jogador. |
| **"Núcleo redesenhado do zero" vs. gestos atuais** | Gestos atuais (rota, tiro, pulo) pressupõem controle direto. Narrativa: drone → treinador → empatia → corpo robô. | **Manter gestos base**, mas **adicionar camada de "comando/treino"**: gestos viram "sinais" que a criatura aprende a interpretar. Progressão: controle direto → sugestão → parceria → autonomia compartilhada. |

---

## 4. O que Precisa Ser Desenvolvido (Organizado por Dependência)

### NÍVEL 0 — Fundação Técnica (Já existe, só calibrar)
| Item | Descrição | Dependência |
|------|-----------|-------------|
| **Calibração de clima/estações** | Números e aparência de temperatura, neve, chuva, vento, noite em diferentes horas/aparelhos | Base para flora sazonal, fauna migratória, comportamento da criatura |
| **Janela móvel + prefetch estável** | Já implementado — validar em mobile real | Base para mundo contínuo infinito |

---

### NÍVEL 1 — Mundo: Pântano + Água (Roadmap #1, #4)
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Pântano completo** | Banhado mais comum em volta de lagos, travessia lenta (35°–45°), neblina baixa visual | Nível 0 | Cria nicho ecológico para F3, fauna de pântano, dificuldade de exploração |
| **Plantas de água/pântano F3** | Taboa, nenúfar, agrião, junco, cascalho de margem — nichos de água/margem | Pântano (#1) | Recursos para criatura, habitat para microfauna, indicação visual de pântano |

> **Nota:** Roadmap tem F3 dependendo de #1 (pântano). Correto.

---

### NÍVEL 2 — Flora: Frutos + Arbustos (Roadmap #2, #3)
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Frutos nas árvores F1** | Frutos visíveis nas 6 árvores (âncoras existem), aparecem/somem com calendário sazonal | Nível 0 (clima/estações calibrado) | **Comida primária da criatura**, indicador visual de estação, alvo de exploração |
| **F2 — Arbustos e chão** | Amora, framboesa, mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem, cogumelos — por nicho | F1 (camada de fruto) | Diversidade de dieta, nichos de chão, recursos para microfauna, coleta pelo jogador/drone |

> **Nota:** Roadmap tem F2 dependendo de #2. Correto.

---

### NÍVEL 3 — Ecossistema: Fauna + Memória (Conceito/ecossistema.md + Roadmap "Depois")
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Microfauna M0–M3** | Insetos, peixes, sapos, bandos de pássaros — reagem a água, comida, clima, fogo | F2 (recursos), F3 (habitat água) | **Indicadores de saúde do ecossistema**, presa para fauna maior, atmosfera viva |
| **Fauna média/grande** | Coelho/cervo (presas), bisão (manada), lobo/víbora/águia (predadores), javali (opcional) — movimentos sazonais vale/serra | Microfauna (base trófica), Flora (comida/abrigo) | **Teia alimentar autônoma**, espécies raras para descobrir (camada 2), predadores naturais da criatura |
| **Memória do mapa G4/G5** | Marcas locais que envelhecem (colheitas, derrubadas, queimadas), registro pequeno de população/zonas sazonais | Fauna + Flora (o que memorizar) | **Simulação autônoma persistente**, escassez local incentiva exploração, história do mundo visível |
| **Interações ecológicas** | Fauna reage a: água (bebe/migra), comida (busca), clima (abriga), fogo (foge), jogador (cautela/curiosidade) | Fauna + Memória | **Mundo que "roda sozinho"**, circunstâncias únicas para cada espécie (camada 2) |

---

### NÍVEL 4 — Criatura: Vida, Desenvolvimento, Treinamento (Conceito/nucleo.md + "Núcleo de jogo" no Roadmap)
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Sistema de vida/dano/morte** | De quem é a vida, perigos que machucam, o que derrota significa, feedback visual | Ecossistema (predadores, perigos ambientais) | **Base para empatia** — criatura pode morrer, jogador sente perda |
| **Progressão da criatura** | Crescimento físico, aprendizado de habilidades, mudança de comportamento por experiência | Vida/dano/morte | **Camada 1: treinamento** — gestos viram "sinais" que criatura aprende |
| **Sistema de treinamento/guia** | Drone usa gestos (rota, toque, pinça) como **sinais semânticos**; criatura associa sinal → ação → recompensa | Progressão + Gestos atuais | **Core loop camada 1** — adoção → primeiros sinais → resposta → vínculo |
| **Afinidade/Empatia (métrica oculta)** | Medida interna de confiança, apego, sincronia. Afeta: resposta a sinais, autonomia, busca por jogador, reação a perigo | Treinamento + Tempo + Cuidado (comida, proteção) | **Camada 3: Galápago** — empatia do jogador medida pelo jogo |
| **Ciclo de vida completo** | Filhote → juvenil → adulto → velho → morte natural. Cada fase: tamanho, habilidades, necessidades, vulnerabilidades | Progressão + Afinidade | **Arco emocional** — adoção de filhote, crescimento, envelhecimento, perda |
| **Genoma da criatura (DNA)** | Genes hereditários: tamanho, cor, metabolismo, temperamento, aptidões. Mutação leve por geração. | Ciclo de vida | **Camada 2/3: registro de DNA no final**, clone, continuidade genética |

> **Decisão de design necessária:** O "núcleo de jogo" será redesenhado do zero (roadmap). Esta é a **maior decisão de design** — definir *o que a criatura faz para sobreviver*, *como se desenvolve*, *papel do jogador*. Deve ser alinhado com a narrativa **antes** de implementar.

---

### NÍVEL 5 — Narrativa: Camadas 1, 2, 3 Integradas
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Evento de adoção (início)** | Drone encontra filhote em circunstância procedural (ninho caído, mãe morta, abandono). Interação inicial: aproximar, alimentar, proteger. | Criatura (filhote spawnável), Ecossistema (circunstâncias) | **Gancho camada 1** — "você adota", propósito muda de observador → treinador |
| **Pesquisador IA (diálogos/logs)** | Voz fria, comandos profissionais, logs de pesquisa. Revelação gradual: ele é IA que falhou em desenvolver empatia. | Sistema de diálogos/logs (novo) | **Camada 2/3** — espelho do jogador, tensão narrativa |
| **Descoberta da simulação** | Evidências no mundo: bordas de chunk sutis, repetições genéticas, "falhas" na natureza, logs antigos. | Memória do mundo (G4/G5), fauna rara | **Camada 2** — jogador percebe que explora uma simulação |
| **Mudança de corpo (drone → robô)** | No clímax: jogador/IA recebe corpo físico robótico. Controle muda: novos movimentos, interação tátil real, presença no mundo. | Afinidade máxima + progressão narrativa | **Camada 3** — realização do nome "Galápago" (adaptação/apego) |
| **Registro de DNA + objetivo de clone** | No fim: sequenciar DNA da criatura cuidada. Objetivo: achar laboratório/clonagem no "mundo real" (gancho próximo jogo). | Genoma da criatura + Narrativa | **Bridge para próximo jogo** — continuação genética |

---

### NÍVEL 6 — Final Inesperado + Gancho Próximo Jogo
| Item | Descrição | Dependência | Narrativa |
|------|-----------|-------------|-----------|
| **Interrupção da pesquisa** | Evento externo (falha de sistema, decisão ética, ataque, anomalia) encerra simulação abruptamente. Jogador fica no limbo. | Todas camadas narrativas | **Gancho inesperado** — não final "feliz", abre continuação |
| **Próximo jogo: Mundo civilizado** | Civilização humana (ou pós-humana), criaturas clonadas/domesticadas, batalhas com propósito utópico (restauração ecológica, não dominação). | DNA clonado + Final interrompido | **Sequência estilo Pokémon mas utópico** — fora do escopo atual |

---

## 5. Mapa de Dependências (Visual)

```mermaid
graph TD
    A[Nível 0: Calibração Clima/Estações] --> B[Nível 1: Pântano + Neblina]
    A --> C[Nível 2: Frutos F1 Sazonais]
    B --> D[Nível 1: Plantas F3 Água/Pântano]
    C --> E[Nível 2: Arbustos/Chão F2]
    D --> F[Nível 3: Microfauna M0-M3]
    E --> F
    F --> G[Nível 3: Fauna Média/Grande + Comportamento]
    G --> H[Nível 3: Memória G4/G5 + Interações Ecológicas]
    H --> I[Nível 4: Vida/Dano/Morte da Criatura]
    I --> J[Nível 4: Progressão + Treinamento + Afinidade]
    J --> K[Nível 4: Ciclo de Vida + Genoma/DNA]
    K --> L[Nível 5: Evento Adoção + Pesquisador IA]
    L --> M[Nível 5: Descoberta Simulação + Mudança Corpo]
    M --> N[Nível 5: Registro DNA + Objetivo Clone]
    N --> O[Nível 6: Final Interrompido + Gancho Jogo 2]
```

---

## 6. Correlação com Roadmap Atual

| Roadmap Item | Nível neste Estudo | Status | Ação |
|--------------|-------------------|--------|------|
| **1. Pântano completo** | Nível 1 | **Agora** | Implementar — base para F3 e fauna de pântano |
| **2. Frutos F1** | Nível 2 | **Agora** | Implementar — requer clima calibrado (Nível 0) |
| **3. F2 Arbustos/Chão** | Nível 2 | **Agora** | Implementar — depende de F1 |
| **4. F3 Plantas Água/Pântano** | Nível 1 | **Agora** | Implementar — depende de Pântano (#1) |
| **Vida, dano, morte** | Nível 4 | **Depois** | **Decisão de design maior** — alinhar com narrativa antes |
| **Cenário destrutível** | Nível 3/4 | **Depois** | Integrar com elementos (fogo/terra/ar) e ecossistema |
| **Elementos (terra/ar/combinações)** | Nível 4 | **Depois** | Separar de "habilidades de teste" — sistema de progressão |
| **Microfauna M0–M3** | Nível 3 | **Depois** | Implementar após F2/F3 (recursos/habitat) |
| **Memória mapa G4/G5** | Nível 3 | **Depois** | Crítico para simulação autônoma (camada 2) |
| **Fauna grande** | Nível 3 | **Depois** | Implementar após microfauna + flora + memória |
| **Núcleo de jogo** | Nível 4 | **Depois** | **Redesenhar do zero** — workshop com operador + narrativa |

---

## 7. Próximas Decisões de Design (Perguntas para o Operador)

1. **Núcleo de sobrevivência:** O que a criatura *faz* para sobreviver? (Comer, beber, dormir, fugir, caçar, construir, migrar?) Como isso vira *mecânica de jogo* para o jogador/drone?
2. **Treinamento vs. Autonomia:** Qual o equilíbrio? Jogador dá comandos diretos → sugestões → criatura age sozinha baseada em confiança?
3. **Morte da criatura:** É game over? Perda permanente? Reinício com novo filhote (genética herdada)? Como isso afeta a empatia?
4. **Genoma/DNA:** Quão complexo? Poucos genes visuais/comportamentais ou simulação genética profunda?
5. **Pesquisador IA:** Como se comunica? Logs de texto? Voz sintetizada? Interface de "relatório de missão"?
6. **Final interrompido:** Que tipo de evento? Falha técnica? Decisão ética? Anomalia no mundo? Invasão externa?
7. **Save narrativo:** Separado do save de relevo? O que persiste entre sessões? (Genoma, marcos, estado do mundo, escolhas)

---

## 8. Recomendação de Ordem de Execução

1. **Nível 0** — Calibrar clima/estações (já existe, só ajustar números + testar em mobile)
2. **Nível 1** — Pântano completo (roadmap #1) → F3 plantas água/pântano (roadmap #4)
3. **Nível 2** — Frutos F1 (roadmap #2) → F2 arbustos/chão (roadmap #3)
4. **Nível 3** — Microfauna → Fauna grande → Memória G4/G5 → Interações ecológicas
5. **PAUSA PARA DECISÃO DE DESIGN** — Workshop "Núcleo de Jogo + Narrativa" (Nível 4 + 5)
6. **Nível 4** — Implementar vida/dano/morte, progressão, treinamento, afinidade, ciclo de vida, genoma
7. **Nível 5** — Integrar camadas narrativas (adoção, pesquisador, descoberta, mudança corpo, DNA)
8. **Nível 6** — Final interrompido + documentação de gancho para Jogo 2

---

## 9. Itens Fora de Escopo Atual (Registrados para Futuro)

- **F4 Colmeia/Mel** — não selecionado (roadmap)
- **Evolução por vivência (P5), fatia vertical (P7), loop diário (P8)** — descartados (roadmap)
- **Otimização Godot (P25)** — projeto migrado para three.js
- **Próximo jogo civilizado (Pokémon utópico)** — depende de conclusão deste jogo

---

> **Este estudo deve ser lido junto com:** [CONCEITO.md](CONCEITO.md), [ROADMAP.md](ROADMAP.md), [conceito/ecossistema.md](conceito/ecossistema.md), [conceito/mundo.md](conceito/mundo.md), [conceito/nucleo.md](conceito/nucleo.md), [guias/mundo.md](guias/mundo.md), [guias/criatura.md](guias/criatura.md), [guias/flora.md](guias/flora.md).
---

## 10. Decisões do operador (workshop da Fase 3, 2026-12-14)

O núcleo de jogo decidido está em [conceito/nucleo.md](conceito/nucleo.md). O que é história:

- **Antes da adoção, o drone voa sozinho e observa.** As **cenas de adoção**
  são eventos procedurais espalhados pelo mapa, em biomas variados. Cada
  bola de pelo aparece **sem companhia por um motivo** que está na cena, e
  esse motivo é parte do que leva o jogador a se aproximar. Exemplos: presa
  num lamaçal com a mãe já enterrada na lama, encolhida e tremendo sozinha em
  cima de uma árvore, fugindo de um predador. As variações seguem regra
  (**Tudo é procedural**), não lugar fixo.
- **Gatilho por atenção:** a cena só pode surgir quando o drone **voa devagar
  para observar** uma região. Quem passa rápido rumo a um destino não a
  encontra. Assim o jogador pode procurar o bioma onde quer adotar, e o
  ambiente do primeiro dia já entra no filtro do arquétipo.
- **Pesquisador:** fica **ambíguo até o fim** (humano ou IA) e é revelado no
  final. Fala nos logs e no relatório noturno.
- **Simulação:** a camada continua, com indícios **extremamente sutis** ao
  longo do jogo. A revelação vem só no final ou no pré-final.
- **Final:** a direção se mantém (corpo robô no clímax, registro de DNA,
  pesquisa interrompida como gancho do próximo jogo). Os detalhes ficam para
  a Fase 4.
- A tabela do nível 5 (seção 4) passa a valer com estas mudanças: o evento de
  adoção é **múltiplo e escolhido pelo jogador** (deixa de ser um único
  evento), e a "revelação gradual" do pesquisador vira **ambiguidade até o
  fim**.

## 11. A IA no corpo — decisões do operador (2026-12-18)

Conceito, sem lote: nada disto vai para a gerência agora. A conversa partiu
de uma observação do operador: o jogo já dá muita imersão na natureza e
controle direto do animal. Como 99% da gameplay é controlar o animal, o
jogador se identifica com ele, e não com um drone que cuida dele. Forçar a
afinidade para liberar o controle tende a frustrar.

- **O jogador é uma IA dentro de um corpo biológico artificial**, um clone
  feito para ela explorar a natureza de forma natural. **Não há drone.** A
  partida já começa dentro do corpo, com bioma e motivo sorteados ou
  escolhidos.
- **Três relações, cada uma com uma função:**
  - **Com o corpo, dominar: a sintonia.** O corpo novo tem instintos
    próprios (o instinto de fome, a recusa do tóxico, o desmaio de sono, a
    hesitação no traço), que competem com a vontade da IA. Com a sintonia,
    o controle fica mais pronto e direto, até largar o caminho e controlar o
    corpo direto. Os atributos evoluem **pelo uso**, como exercício (correr
    dá velocidade, nadar dá força na água, o esforço dá fôlego), e **pelo
    relatório noturno**, que consolida as escolhas maiores (arquétipo,
    elemento). "Meu corpo ainda não me obedece" frustra menos que "meu bicho
    não me obedece".
  - **Com o filhote, cuidar.** O filhote segue, imita e se distrai: aqui o
    descontrole é aceito, divertido e tem motivo. Vem por **dois caminhos**:
    um órfão encontrado no mundo, que adota você, ou um filho seu com um
    parceiro da fauna (genoma), que só vem no adulto.
  - **Com o pesquisador, conversar.** É a comunicação mais completa, com
    mensagens e o relatório. Ele continua **ambíguo até o fim** (humano ou
    IA).
- **Uma vida é uma partida.** A morte encerra a partida, sem passar para
  outro corpo. **O mundo lembra:** a próxima partida pode ser no mesmo mundo,
  com o filhote da vida anterior adulto, como fauna, e o pesquisador
  lembrando de você, o que é um indício sutil da simulação.
- **A vida inteira é a história.** O clímax vem na velhice: a revelação da
  simulação, do pesquisador e do registro de DNA. A escolha final ainda está
  em aberto.
- **Modo infinito, separado da história.** Nele dá para continuar
  evoluindo, rejuvenescer ou trocar de arquétipo. É um modo de jogo, não a
  história.
- **O que muda no conceito.** O [núcleo](conceito/nucleo.md#jogador-drone-e-criatura)
  e o músculo do [roteiro](ROADMAP.md#músculo--depois-do-teste-do-esqueleto)
  precisam ser revistos quando a camada do músculo for decidida:
  - item 14: o vínculo vira a sintonia com o corpo;
  - itens 16a e 17: as cenas de adoção do drone e as visões do drone saem
    (a cena de adoção pode virar a chegada do filhote órfão);
  - a camuflagem do drone sai;
  - item 15: o genoma passa ao filho com a fauna;
  - item 18: as mensagens do pesquisador sobem de peso.
  O esqueleto não muda: ele já joga como controle direto com afinidade
  mínima.

### 11.1 Bola de pelo e reprodução (operador, 2026-12-18)

- **A bola de pelo é um slime peludo** ([conceito 1](estudos/bola-de-pelo/conceito-1-slime.jpg)):
  - low-poly e sem pernas, anda quicando;
  - quatro estados: parada, carga (achata), salto (estica) e pouso (espalha);
  - a carga e o salto são o bote do E2b;
  - o "splat" do pouso mostra, sem dizer, que o corpo é artificial.
- **Só a linhagem do jogador é slime.** Você e os seus filhos nascem slime.
  A fauna se reproduz dentro da espécie (o lobo tem lobinho) e a natureza
  continua natural. O filhote órfão encontrado no mundo é um filhote natural
  da espécie dele.
- **O filho nasce de vínculo e broto, nunca de cruzamento.** Um ritual de
  convivência com um parceiro da fauna (brincar, dividir comida, dormir
  junto) deixa o corpo adaptável colher o DNA do parceiro e gerar um broto,
  uma bola de pelo nova. Nenhuma espécie é incompatível.
- **Herança:** personalidade e tendências vêm do jogador. Os traços do
  parceiro puxam o filho para o arquétipo dele ao crescer. O ambiente onde
  o filho vive decide o resto, pelo filtro do arquétipo.

### 11.2 A planta da metamorfose (operador, 2026-12-18)

Uma planta rara que permite trocar de espécie. É aceita como coisa
**natural** daquele mundo, uma metamorfose e não magia. Os animais também a
usam, mas raramente.

- **O que faz:** devolve quem a come, jogador ou animal, ao **estágio de
  slime** (bola de pelo). Depois o corpo se refaz num animal pelos sistemas
  já definidos: o filtro do ambiente vivido, a especialização pelo uso e o
  relatório. Vale igual para o jogador e para os animais.
- **Como acontece:** num casulo ou durante o sono, numa toca ou num abrigo
  parecido. Quem está mudando fica exposto, então o lugar importa.
- **O que se guarda:** a mente fica (memória, personalidade, filhote e
  vínculos). O treino se perde: a sintonia e os atributos do corpo velho
  caem, e o corpo novo precisa ser dominado de novo.
- **Raridade:** só em **lugares raros**, específicos e escondidos, poucas
  por região.
- **Liga com o resto:**
  - É o mecanismo, dentro do mundo, para trocar de arquétipo (inclusive no
    modo infinito).
  - O slime deixa de ser só da linhagem do jogador: qualquer animal que
    come a planta passa por ele. Os nascimentos da fauna continuam naturais
    (11.1).
  - Um animal em metamorfose, encontrado no mundo, é uma cena rara e uma
    pista sutil.
