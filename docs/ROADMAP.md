# Roadmap

> Lista única do que fazer, montada pelo questionário do operador em
> 2026-12-04 e expandida com a estrutura narrativa em 2026-12-05.
> O operador aprova um item; o agente executa até o fim (código,
> teste, guia, commit e publicação) e só para em decisão de design, gasto ou
> mudança de escopo. Ordem por dependência; o operador pode trocar.

**Foco:** construir o mundo que vai formar a criatura (ver
[conceito](CONCEITO.md)) e sustentar as três camadas narrativas
([estudo](ESTUDO-CONCEITO-NARRATIVO.md)).

---

## Água — visual e fluidez

**Prioridade máxima** (operador, 2026-12-10): vem antes da Fase 1, porque
pântano, F3 e fauna de água dependem dela. A0–A8c e A7f feitas (o item 4 da A7d virou a A7e)
([guia](guias/agua.md), [direção](conceito/agua.md)). Só aparência e movimento: hidrografia,
travessia e simulação ficam iguais — exceto a revisão do traçado na foz,
incluída na A5 a pedido do operador (2026-12-10), e as velocidades da água
de grade e o tamanho do trecho solto, mudados na A7b com autorização dele
(2026-12-12), e onde a chuva cai e assenta (janela inteira, gota escorrendo
até a depressão), mudado na A7c a pedido dele (2026-12-12), e quanto a chuva
acumula (solo que absorve, poças rasas, teto), mudado na A7d a pedido dele
(2026-12-13), e o nível de rios e lagos na chuva longa (cheia), mudado na
A7e a pedido dele (2026-12-13), e o perfil do leito e os barrancos (chão em
volta do rio), mudados na A8c a pedido dele (2026-12-13).

| # | etapa | o que entrega | decisão do operador |
|---|-------|---------------|---------------------|
| A0 | ~~**Estudo**~~ feito | diagnóstico, três direções, peças e custos (estudo no git; direção no [conceito](conceito/agua.md)) | escolhido em 2026-12-10: **cristalino**, reflexo **R2** (por tela), brilho **B2** (trilha do sol) |
| A1 | ~~**Correções e contorno**~~ feito | bolinhas, franja néon, água leitosa, ordem de desenho; distância à margem, linha d'água definida com espuma fina, terra molhada ([guia](guias/agua.md#contorno-da-água-a1)) | **canal reto:** a causa é o traçado da hidrografia (o meandro zera na foz); revisão agendada na A5 |
| A2 | ~~**Transparência e profundidade**~~ feito | leito visível no raso, absorção de cor pela profundidade, refração do fundo (ALTA), cáusticas no raso (ALTA/MÉDIA) ([guia](guias/agua.md#transparência-e-profundidade-a2)) | intensidade: padrão cristalino em `estilo.json` (`agua.absorcao`, `refracao`, `causticas`), ajuste a pedido |
| A3 | ~~**Reflexo por tela (R2)**~~ feito | cena visível refletida com Fresnel e profundidade copiada; céu pintado fora da tela/sem acerto; ALTA cheio, MÉDIA reduzido, BAIXA só céu ([guia](guias/agua.md#reflexo-por-tela-a3)) | escolhido em 2026-12-10: **nítido, 0,8** (`agua.reflexo_nitidez`); R2 não mostra superfícies ocultas |
| A4 | ~~**Ondas e brilho do sol (B2)**~~ feito | normais de onda animadas; revisão de 2026-12-11: reflexo físico do disco do sol/lua em ondulações capilares presas ao mundo (só de frente para o astro, raro de lado, nada de costas), dourado/vermelho no nascer e pôr, luar prateado ([guia](guias/agua.md#ondas-e-reflexo-do-sol-e-da-lua-a4)) | escolhido em 2026-12-10: **discreto, 0,45** (`agua.brilho`) |
| A5 | ~~**Traçado da foz e fluidez**~~ feito | foz: o rio serpenteia até o lago, boca em trombeta, confluência sem poço ([guia](guias/agua.md#traçado-da-foz-a5)); fluidez: correnteza pela `direcao` e pelo declive do nível (Manning), corredeiras brancas, marolas no lago, anéis de chuva, rastro da criatura e anéis em pedra/tronco, nos três perfis ([guia](guias/agua.md#fluidez-a5)) | traçado aprovado pelo operador em 2026-12-11 (`10e35e6`) |
| A5b | ~~**Ajustes da fluidez**~~ feito ([guia](guias/agua.md#fluidez-a5)) | 1) **Rastro e anéis da criatura presos ao mapa:** cada ação deixa um epicentro fixo na posição e na hora em que aconteceu (a onda feita na beira abre ali, não acompanha o animal); ao andar, **envelope de ondas circulares tangentes do histórico**, com inclinação suave da superfície e espuma fraca — não setas recortadas nem Kelvin físico literal. Velocidade relativa à água visual (pluma inclusa): **parado na corrente emite a jusante**, acompanhando a água quase não marca, contra ela marca mais. No lago parado: contato sutil no corpo/patas. Perfis 24/12/6 preservam pontos recentes e encurtam a cauda. 2) **Foz sem fronteira:** a correnteza hoje morre de uma vez na entrada do lago; o fluxo deve entrar no lago se espalhando e enfraquecendo aos poucos | resultado e destaque aprovados pelo operador em 2026-12-11 (`32fdc80`) |
| A5c | ~~**Reforma da hidrologia e bordas dos rios**~~ feito ([guia](guias/agua.md#bordas-dos-rios-a5c)) (pedido do operador, 2026-12-11; depois da A5b, antes da A5d) | revisar a [hidrografia](../web/src/sim/mapa/hidrografia.ts) e o desenho da margem para tirar **todo tipo de ponta e polígono** das bordas dos rios: margem contínua e fluida, sem bicos, dentes ou trechos facetados; regra em `sim/` com teste, travessia e vau conferidos | aprovar o novo traçado/borda (muda rios e margens dos mundos já vistos) |
| A5d | ~~**Respingos da caminhada na água**~~ feito ([guia](guias/agua.md#respingos-de-caminhada-a5d)) | gotas nos contatos animados das patas e no baixo peito interceptado pela água, em rajadas limitadas e trajetórias no mundo; rastro preservado, pool 96/48/24 nos três perfis | conferir no aparelho: caminhar, parar e sair de lago/rio |
| A6 | ~~**Estados e fechamento**~~ feito ([guia](guias/agua.md#estados-e-fechamento-a6)) | noite, chuva, neve, outono, pântano conferidos nos três perfis; pântano parado e turvo (`agua.turva`); respingos na luz real (sem acender à noite); custo medido por perfil, sem peça a cortar | conferir no aparelho: pântano de dia e de noite, respingos à noite |
| A7 | ~~**Água dinâmica no estilo**~~ feito ([guia](guias/agua.md#água-dinâmica-no-estilo-a7)) (pedido do operador, 2026-12-12) | a água viva da grade — poças da chuva, água que escorre ou acumula depois de cratera/aterro, trecho solto do rio, depósito do tiro de teste — ganha a linguagem dos lagos: contorno com linha d'água e espuma fina, transparência pela profundidade, reflexo R2 e brilho B2, correnteza na direção do fluxo da grade, marolas e anéis de chuva na poça parada, rastro da criatura, e costura sem degrau com a lâmina fixa; três perfis só por uniforms. Hidráulica, nível e travessia não mudam | conferir no aparelho: cratera junto ao rio, chuva forte; decidir se a grama deita sob a poça ([conceito](conceito/agua.md#fora-do-que-existe)) |
| A7b | ~~**Correções e desempenho da água dinâmica**~~ feito ([guia](guias/agua.md#correções-e-desempenho-a7b)) (pedido do operador, 2026-12-12, sobre a A7) | 1) trecho solto não transborda a borda nativa do rio; 2) sem pontos fixos de ondulação (mini círculos) na cratera da beira; 3) poça rasa com borda estável (sem piscar nem deformar); 4) chuva enche e a lâmina escoa bem mais devagar, corpos d'água menos agitados; 5) trilha da criatura na grama mais forte, abrindo a poça embaixo (também na grama seca); 6) desempenho: a água de grade só onde o relevo foi editado, não o entorno do rio; método pode mudar se o resultado for igual ou melhor | conferir no aparelho: cratera na beira do rio, chuva, trilha na grama |
| A7c | ~~**Chuva, chão molhado, trilha e lama**~~ feito ([guia](guias/agua.md#chuva-chão-molhado-trilha-e-lama-a7c)) (pedido do operador, 2026-12-12, depois de ver a A7b) | 1) **trilha na grama:** a pegada não some com a grama — a cerda **inclina** bem mais (a poça embaixo fica visível) e **volta** à posição depois de um tempo curto, sem rastro sem fim (hoje a pegada tem meia-vida de 18 h de jogo ≈ 18 min reais, e a A7b encolhe a cerda até sumir); 2) **chão molhado antes da poça:** a chuva escurece o chão aos poucos e só depois empoça (hoje a umidade do splat sobe 0,5/h de jogo ≈ 1–2 min reais, e a poça vem em 15–60 s); 3) **chuva na região toda:** a chuva molha a janela inteira, não só os 24×24 em volta da criatura; ao chegar numa região onde já chovia, ela já está molhada/empoçada (inclui as faixas novas da troca de janela); medir o custo; 4) **lama × poça:** a pisada na lama e a casca de lama com a água da poça desenham polígonos e fronteiras retas — bordas fluidas e suaves | conferir no aparelho: chuva chegando, andar na grama molhada e na lama |
| A7d | ~~**Avaliação da A7c: trilha, poças e teto da chuva**~~ feito (itens 1–3; o 4 espera decisão) ([guia](guias/agua.md#solo-que-absorve-poças-rasas-e-teto-da-chuva-a7d)) (pedido do operador, 2026-12-13) | 1) **trilha na grama** sem abrir o chão: as cerdas do caminho ficam com o mesmo desenho e proporção do gramado (hoje deitam ~77° e parecem 3–4× mais longas) e só inclinam de leve, umas para cada lado, desenhando a trilha; 2) **alagamento que não depende do animal:** ao andar na chuva a região nova já chega com poças e alagamento parecidos; **poças rasas isoladas** como estágio entre o chão molhado/lama e o alagamento; 3) **teto do alagamento:** o solo absorve e a água evapora, a tempestade não alaga o mapa inteiro; 4) **rio coberto** quando o alagamento passa do nível dele (virou a A7e, decisão do operador 2026-12-13) | conferir no aparelho: chuva chegando, andar na chuva, trilha na grama |
| A7e | ~~**Cheia dos rios e chuva mais densa**~~ feito ([guia](guias/agua.md#cheia-dos-rios-e-lagos-a7e), [clima](guias/clima.md#pingos-de-chuva-a7e)) (pedido do operador, 2026-12-13, depois da A7d) | 1) **cheia:** na chuva longa e na tempestade rios e lagos sobem e transbordam na margem baixa; a lâmina do alagamento cobre o rio e a borda dele e assume a superfície; intensidade casada com as poças e o teto da A7d (que não mudam) e volta ao normal depois; 2) **pingos de chuva** mais numerosos e maiores, sobretudo na tempestade, nos três perfis | conferir no aparelho: tempestade longa perto do rio (cheia e vazante), densidade da chuva e da tempestade |
| A7f | ~~**Borda da cheia sem polígonos**~~ feito ([guia](guias/agua.md#borda-da-cheia-a7f)) (pedido do operador, 2026-12-13, depois da A7e) | na cheia e na vazante a beira da água sai lisa, com a mesma suavização de contorno das poças, em vez de segmentos retos e dentes afiados; ritmo, nível e alcance da cheia (A7e) e poças/teto (A7d) não mudam | conferir no aparelho: tempestade longa perto do rio ou lago (cheia e vazante) |
| A8 | **Rios orgânicos: hierarquia e bordas** (pedido do operador, 2026-12-12) | 1) **hierarquia:** nascente fina e rasa (riacho), que engrossa ao juntar afluentes; rio largo e com correnteza não nasce do nada; nascentes decoradas (pedras, vegetação de cobertura dentro d'água); 2) **bordas irregulares e orgânicas** da lâmina e do leito (hoje lisas demais); 3) o entorno — grama, vegetação, pedras, lama e enseadas na margem — sem cortes retos ou quadrados. Estudo com capturas feito; o operador escolheu a **direção B** em duas fatias. **A8a** ~~hierarquia e margem irregular~~ feita ([guia](guias/agua.md#rios-orgânicos-hierarquia-e-bordas-a8)): nascente em fio d'água, afluente mais fino, o principal engrossa depois de cada junção, margens e lago com ondulação própria. **A8b** ~~margem viva~~ feita ([guia](guias/agua.md#rios-orgânicos-hierarquia-e-bordas-a8)): olho d'água entre pedras na nascente, praia na curva de dentro e barranco na de fora, lama em manchas, pedras e seixos na beira, grama que some aos poucos, espuma só na correnteza | conferir no aparelho: nascente, confluência e foz |
| A8c | ~~**Margem com corpo**~~ feito (observações do operador sobre a A8b, 2026-12-13; [guia](guias/agua.md#margem-com-corpo-a8c)) | 1) **nível do rio na subida:** problema antigo — subindo para a nascente a lâmina fica desregulada e muitas vezes flutua acima do animal, em vez de ficar rasa ou num canal/degrau; 2) **objetos na linha d'água:** pedras abaixo do nível ou sem corpo na linha d'água (sem ondulação/espuma em volta); rever e melhorar as ondulações de obstáculos (pedras, troncos caídos), com o rastro levado pela corrente; 3) **relevo da lama:** a terra/lama da margem é lisa, só colorida — dar saliências e desníveis usando o sistema de lama existente, para casar com a grama texturizada e a água viva; musgo/limo com textura onde a grama some; 4) **barrancos íngremes de verdade** (pedido ao abrir a sessão): paredes de erosão ocasionais na curva de fora e canais encaixados, orgânicas, sem prender o lobo; ajuste: nível nunca acima do chão (nascente em baixada) e lama entrando na água; tipos de margem analisados no [conceito](conceito/agua.md#tipos-de-margem-análise-2026-12-13) | conferir no aparelho: nascente subindo, pedras e troncos na beira, lama da margem, barrancos |

---

## Estilo visual

Adaptação estética pedida pelo operador em 2026-12-09 ([conceito](conceito/estilo.md)),
concluída na E8. Só aparência: mundo, simulação, câmera e mecânicas ficaram
iguais. Os itens 2–4 da Fase 1 nascem neste estilo.

| # | etapa | o que entrega | decisão do operador |
|---|-------|---------------|---------------------|
| E0 | ~~**Registro**~~ feito | conceito, este bloco, guia de arte apontando | ordem no roadmap; versionar a imagem-alvo? |
| E1 | ~~**Luz, cor, sombra**~~ feito | tone mapping suave, gradação, sombra colorida e macia, luz envolvente, bruma por profundidade, FXAA, paleta em `dados/estilo.json` | aprovar paleta e contraste |
| E2 | ~~**Feixes + tilt-shift**~~ feito | feixes guiados pelo sol (somem com chuva/noite), discretos com sol alto e fortes na hora dourada (amarelo no nascer, vermelho no pôr), névoa baixa, desfoque leve por profundidade | intensidade |
| E3 | ~~**Árvores**~~ feito | normais esféricas nas copas, cartões de folha nos geradores da oficina | — |
| E4 | ~~**Samambaia, pedra, tronco**~~ feito | geradores novos no lugar da cena histórica (samambaia, rocha, tronco caído); cor por vértice, normais suaves, chanfro | — |
| E5 | ~~**Chão e grama**~~ feito | grama pintada (lâminas largas, base escura → ponta clara, quente/frio, terra) no sistema atual; ao final, feixes de luz iluminando folhas, arbustos e grama (hoje só o ar) | — |
| E6 | ~~**Água e céu**~~ feito | água, céu, nuvens e neblina na paleta nova | — |
| E7 | ~~**Criatura**~~ feito | pelo pintado por material no `Lobo.glb`, fosco, com massas quentes/frias; olhos, nariz e modelo preservados | troca de modelo = decisão + gasto |
| E8 | ~~**Estados e fechamento**~~ feito | noite, chuva, neve, outono, fogo, pântano conferidos; sombra do sub-bosque ligada; perfis de qualidade ALTA/MÉDIA/BAIXA; chave e código do visual antigo retirados | aprovado em 2026-12-10 |

---

## Fase 1 — Fundação do Mundo (Agora)

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 1 | **Pântano completo** | banhado mais comum em volta dos lagos, travessia lenta (35°–45°) e neblina baixa visual | — |
| 2 | **Frutos nas árvores F1** | frutos visíveis nas 6 árvores (âncoras existem), aparecendo/sumindo com calendário sazonal | — |
| 3 | **F2 — arbustos e chão** | amora, framboesa, mirtilo, rosa-mosqueta, azevinho, morango silvestre, cenoura-selvagem, cogumelos por nicho | 2 (camada de fruto) |
| 4 | **F3 — plantas de água e pântano** | taboa, nenúfar, agrião, junco, cascalho de margem nos nichos de água/margem/pântano | 1 |
| 5 | **Calibração de clima/estações** | números e aparência de temperatura, neve, chuva, vento, noite validados em mobile real ([conceito](conceito/mundo.md)) | — |

---

## Fase 2 — Ecossistema Base (Próximos, em ordem)

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 6 | **Microfauna M0–M3** | insetos, peixes, sapos, bandos de pássaros reagindo a água, comida, clima, fogo | 3, 4 (recursos/habitat) |
| 7 | **Arquétipos básicos da fauna** | definição dos papéis ecológicos: presa (coelho/cervo), manada (bisão), predador (lobo/víbora/águia), oportunista (javali) — base para IA e spawns | 6 |
| 8 | **Fauna grande — implementação** | coelho, cervo, bisão, lobo, víbora, águia (javali opcional) com movimentos sazonais vale/serra | 7 |
| 9 | **IA dos animais do ecossistema** | comportamento autônomo: buscar água/comida, fugir de fogo/predador, migrar por estação, interagir entre si (caça, fuga, disputa territorial) | 8 |
| 10 | **Memória do mapa e zonas por estação (G4–G5)** | marcas locais que envelhecem (colheitas, derrubadas, queimadas), registro de população/zonas sazonais, escassez local incentiva exploração | 9 |

---

## Fase 3 — Sistemas da Criatura (Núcleo de Jogo)

> **Decisão de design obrigatória antes de iniciar a Fase 3.** Workshop com operador para definir: o que a criatura faz para sobreviver, como se desenvolve, papel do jogador/drone, vida/morte, progressão, empatia, genoma. Ver [conceito/nucleo.md](conceito/nucleo.md) e [estudo](ESTUDO-CONCEITO-NARRATIVO.md#nível-4--criatura-vida-desenvolvimento-treinamento-conceitonucleomd--núcleo-de-jogo-no-roadmap).

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 11 | **Sistema de saúde e dano** | vida da criatura, perigos que machucam (predadores, ambiente, fome, sede), feedback visual de ferimento, o que significa derrota (morte permanente? reinício com herança genética?) | 10, **decisão de design** |
| 12 | **Sistema de adaptação e desenvolvimento da criatura** | crescimento físico (filhote→juvenil→adulto→velho), aprendizado por experiência (associação sinal→ação→recompensa), mudança de comportamento por vivência, necessidades por fase | 11 |
| 13 | **Sistema de habilidades elementais e combos** | terra, ar, água, fogo como elementos da criatura (não "habilidades de teste"); desbloqueio progressivo, combinações elementais (ver [tabela 5×5](conceito/tabela-elementos-criatura.md)), uso pela criatura em sobrevivência/exploração | 11, 12 |
| 14 | **Sistema de treinamento/guia (drone→criatura)** | gestos viram "sinais semânticos" (rota, toque, pinça = comandos); criatura associa sinal→ação; afinidade/confiança oculta afeta resposta, autonomia, busca por jogador | 12, 13 |
| 15 | **Genoma da criatura (DNA)** | genes hereditários: tamanho, cor, metabolismo, temperamento, aptidões; mutação leve por geração; base para registro de DNA no final | 12 |
| 16 | **Núcleo de jogo integrado** | loop completo: sobrevivência (comer, beber, dormir, fugir), desenvolvimento, treinamento, empatia, ciclo de vida, morte/herança — redesenhado do zero alinhado à narrativa | 11–15 |

---

## Fase 4 — Sistemas do Drone e Narrativa

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 17 | **Sistemas do drone: visões de foco e objetivos** | modos de visão (normal, térmica, ecológica, genética), marcação de objetivos (rastrear, analisar, proteger, coletar), HUD contextual para treinamento e pesquisa | 14 |
| 18 | **Sistema de mensagem interativa com o "pesquisador"** | interface de logs/relatórios, diálogos ramificados, revelação gradual da natureza do pesquisador (IA que falhou em empatia), missões de observação/análise | 16 |
| 19 | **Ordem narrativa de eventos aleatórios** | sistema de "eventos narrativos procedurais" que guiam o rumo da história: encontro com filhote (adoção), descoberta de anomalia, falha de sistema, revelação da simulação, clímax (corpo robô), final interrompido — com variações por seed | 17, 18 |

---

## Fase 5 — Polimento, Finalização e Otimização

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 20 | **Cenário destrutível** | vegetação removida por tiro/elementos, árvores que caem (direção por impacto), tronco vira obstáculo, regrowth, arena transformada por conflito — simulação determinística antes da animação | 13, 16 |
| 21 | **Calibragem visual / micros ajustes** | iluminação, paletas, neblina, partículas, shaders, UI, feedback visual de todos os sistemas acima — passada única após tudo funcional | 19, 20 |
| 22 | **Otimização de processamento** | primeira passada sem perda visual feita em 2026-12-12 ([guia](guias/web.md#trabalho-que-o-quadro-não-faz)); montagem dos chunks novos fora do quadro (Worker + etapas) em 2026-12-12; plano da flora no Worker em 2026-12-12; falta: profiling mobile, chunk culling, instancing, fps potencial (sem o teto da tela) na HUD e painel de debug pelas opções em 2026-12-12; mais worker offload, LOD, texture atlasing, memory budget, frame pacing — deixar rodando 60fps em mobile alvo | 21 |

---

## Fora do roadmap (confirmados)

- Descartados em 2026-12-04: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25).
- Não escolhidos: F4 (colmeia e mel).
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho preparado no item 19.

