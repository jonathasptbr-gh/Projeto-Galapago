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
pântano, F3 e fauna de água dependem dela. Hoje a água não tem contorno
definido, reflexo nem brilho de sol, e há defeitos visíveis
([estudo](conceito/agua.md)). Só aparência e movimento: hidrografia,
travessia e simulação ficam iguais — exceto a revisão do traçado na foz,
incluída na A5 a pedido do operador (2026-12-10).

| # | etapa | o que entrega | decisão do operador |
|---|-------|---------------|---------------------|
| A0 | ~~**Estudo**~~ feito | [diagnóstico, três direções com referências, peças e custos](conceito/agua.md) | escolhido em 2026-12-10: **cristalino**, reflexo **R2** (por tela), brilho **B2** (trilha do sol) |
| A1 | ~~**Correções e contorno**~~ feito | bolinhas, franja néon, água leitosa, ordem de desenho; distância à margem, linha d'água definida com espuma fina, terra molhada ([guia](guias/agua.md#contorno-da-água-a1)) | **canal reto:** a causa é o traçado da hidrografia (o meandro zera na foz); revisão agendada na A5 |
| A2 | ~~**Transparência e profundidade**~~ feito | leito visível no raso, absorção de cor pela profundidade, refração do fundo (ALTA), cáusticas no raso (ALTA/MÉDIA) ([guia](guias/agua.md#transparência-e-profundidade-a2)) | intensidade: padrão cristalino em `estilo.json` (`agua.absorcao`, `refracao`, `causticas`), ajuste a pedido |
| A3 | ~~**Reflexo por tela (R2)**~~ feito | cena visível refletida com Fresnel e profundidade copiada; céu pintado fora da tela/sem acerto; ALTA cheio, MÉDIA reduzido, BAIXA só céu ([guia](guias/agua.md#reflexo-por-tela-a3)) | escolhido em 2026-12-10: **nítido, 0,8** (`agua.reflexo_nitidez`); R2 não mostra superfícies ocultas |
| A4 | ~~**Ondas e brilho do sol (B2)**~~ feito | normais de onda animadas; revisão de 2026-12-11: reflexo físico do disco do sol/lua em ondulações capilares presas ao mundo (só de frente para o astro, raro de lado, nada de costas), dourado/vermelho no nascer e pôr, luar prateado ([guia](guias/agua.md#ondas-e-reflexo-do-sol-e-da-lua-a4)) | escolhido em 2026-12-10: **discreto, 0,45** (`agua.brilho`) |
| A5 | ~~**Traçado da foz e fluidez**~~ feito | foz: o rio serpenteia até o lago, boca em trombeta, confluência sem poço ([guia](guias/agua.md#traçado-da-foz-a5)); fluidez: correnteza pela `direcao` e pelo declive do nível (Manning), corredeiras brancas, marolas no lago, anéis de chuva, rastro da criatura e anéis em pedra/tronco, nos três perfis ([guia](guias/agua.md#fluidez-a5)) | traçado aprovado pelo operador em 2026-12-11 (`10e35e6`) |
| A5b | ~~**Ajustes da fluidez**~~ feito ([guia](guias/agua.md#fluidez-a5)) | 1) **Rastro e anéis da criatura presos ao mapa:** cada ação deixa um epicentro fixo na posição e na hora em que aconteceu (a onda feita na beira abre ali, não acompanha o animal); ao andar, **envelope de ondas circulares tangentes do histórico**, com inclinação suave da superfície e espuma fraca — não setas recortadas nem Kelvin físico literal. Velocidade relativa à água visual (pluma inclusa): **parado na corrente emite a jusante**, acompanhando a água quase não marca, contra ela marca mais. No lago parado: contato sutil no corpo/patas. Perfis 24/12/6 preservam pontos recentes e encurtam a cauda. 2) **Foz sem fronteira:** a correnteza hoje morre de uma vez na entrada do lago; o fluxo deve entrar no lago se espalhando e enfraquecendo aos poucos | resultado e destaque aprovados pelo operador em 2026-12-11 (`32fdc80`) |
| A5c | ~~**Reforma da hidrologia e bordas dos rios**~~ feito ([guia](guias/agua.md#bordas-dos-rios-a5c)) (pedido do operador, 2026-12-11; depois da A5b, antes da A5d) | revisar a [hidrografia](../web/src/sim/mapa/hidrografia.ts) e o desenho da margem para tirar **todo tipo de ponta e polígono** das bordas dos rios: margem contínua e fluida, sem bicos, dentes ou trechos facetados; regra em `sim/` com teste, travessia e vau conferidos | aprovar o novo traçado/borda (muda rios e margens dos mundos já vistos) |
| A5d | ~~**Respingos da caminhada na água**~~ feito ([guia](guias/agua.md#respingos-de-caminhada-a5d)) | gotas nos contatos animados das patas e no baixo peito interceptado pela água, em rajadas limitadas e trajetórias no mundo; rastro preservado, pool 96/48/24 nos três perfis | conferir no aparelho: caminhar, parar e sair de lago/rio; sem aceite visual presumido |
| A6 | **Estados e fechamento** | noite, chuva, neve, outono, pântano conferidos; custo nos perfis de qualidade | aprovar |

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
| 5 | **Calibração de clima/estações** | números e aparência de temperatura, neve, chuva, vento, noite validados em mobile real | — |

> Itens 1–4 já estavam no roadmap; item 5 (calibração) foi extraído do [conceito/mundo.md](conceito/mundo.md) como pré-requisito para sazonalidade real.

---

## Fase 2 — Ecossistema Base (Próximos, em ordem)

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 6 | **Microfauna M0–M3** | insetos, peixes, sapos, bandos de pássaros reagindo a água, comida, clima, fogo | 3, 4 (recursos/habitat) |
| 7 | **Arquétipos básicos da fauna** | definição dos papéis ecológicos: presa (coelho/cervo), manada (bisão), predador (lobo/víbora/águia), oportunista (javali) — base para IA e spawns | 6 |
| 8 | **Fauna grande — implementação** | coelho, cervo, bisão, lobo, víbora, águia (javali opcional) com movimentos sazonais vale/serra | 7 |
| 9 | **IA dos animais do ecossistema** | comportamento autônomo: buscar água/comida, fugir de fogo/predador, migrar por estação, interagir entre si (caça, fuga, disputa territorial) | 8 |
| 10 | **Memória do mapa e zonas por estação (G4–G5)** | marcas locais que envelhecem (colheitas, derrubadas, queimadas), registro de população/zonas sazonais, escassez local incentiva exploração | 9 |

> Itens 6, 8, 10 existiam em "Depois" sem ordem; 7 e 9 são novos (arquétipos + IA ecológica) e vêm antes da fauna grande completa.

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

> Itens 11, 13 existiam como "Vida, dano e morte" e "Elementos" em "Depois"; 12, 14, 15, 16 são novos ou refinados para casar com a narrativa.

---

## Fase 4 — Sistemas do Drone e Narrativa

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 17 | **Sistemas do drone: visões de foco e objetivos** | modos de visão (normal, térmica, ecológica, genética), marcação de objetivos (rastrear, analisar, proteger, coletar), HUD contextual para treinamento e pesquisa | 14 |
| 18 | **Sistema de mensagem interativa com o "pesquisador"** | interface de logs/relatórios, diálogos ramificados, revelação gradual da natureza do pesquisador (IA que falhou em empatia), missões de observação/análise | 16 |
| 19 | **Ordem narrativa de eventos aleatórios** | sistema de "eventos narrativos procedurais" que guiam o rumo da história: encontro com filhote (adoção), descoberta de anomalia, falha de sistema, revelação da simulação, clímax (corpo robô), final interrompido — com variações por seed | 17, 18 |

> Itens 17, 18, 19 são novos, essenciais para as camadas 1, 2, 3 da narrativa.

---

## Fase 5 — Polimento, Finalização e Otimização

| # | item | o que entrega | depende de |
|---|------|---------------|------------|
| 20 | **Cenário destrutível** | vegetação removida por tiro/elementos, árvores que caem (direção por impacto), tronco vira obstáculo, regrowth, arena transformada por conflito — simulação determinística antes da animação | 13, 16 |
| 21 | **Calibragem visual / micros ajustes** | iluminação, paletas, neblina, partículas, shaders, UI, feedback visual de todos os sistemas acima — passada única após tudo funcional | 19, 20 |
| 22 | **Otimização de processamento** | profiling mobile, chunk culling, instancing, worker offload, LOD, texture atlasing, memory budget, frame pacing — deixar rodando 60fps em mobile alvo | 21 |

> Item 20 existia em "Depois"; 21 e 22 são novos (calibragem visual final + otimização como último passo).

---

## Fora do roadmap (confirmados)

- Descartados em 2026-12-04: evolução por vivência (P5), fatia vertical (P7), loop diário (P8), troca do modelo do lobo (P29), plano de otimização do Godot (P25).
- Não escolhidos: F4 (colmeia e mel).
- Próximo jogo (civilizado estilo Pokémon utópico): fora de escopo; gancho preparado no item 19.

---

## Feito

- 2026-12-10 — água A1: [contorno da água](guias/agua.md#contorno-da-água-a1) — distância à margem por vértice (`sim/agua_margem.ts`, com teste), linha d'água nítida com espuma fina, água inteira até a beira e transparente no raso, terra molhada e verde úmido no lugar da franja néon, cintilação sem grade, ordem de desenho fixa. O canal reto do rio na foz ficou para decisão (é traçado da hidrografia).
- 2026-12-10 — estilo E8 (fim): [perfis de qualidade](guias/arte.md#perfis-de-qualidade) ALTA/MÉDIA/BAIXA nas opções (resolução, feixes, tilt-shift, mapa de sombra, FXAA e partículas), sombra do sub-bosque ligada (samambaia, arbusto, rocha, tronco caído, escombros) e retirada da chave "Estilo: novo/antigo" com todo o código do visual antigo; os estados (noite, chuva, neve, outono, fogo, pântano) já tinham sido conferidos.
- 2026-12-10 — estilo E5: no estilo novo o [chão e a grama](guias/arte.md#o-visual-do-jogo) ficam pintados (manchas quente/fria, lâmina de base escura e ponta clara, cartão de pinceladas largas, grama mais baixa, clareiras de terra) e o feixe acende a superfície embaixo dele; o antigo fica idêntico.
- 2026-12-10 — estilo E3: no estilo novo as copas de todas as árvores (F0 e F1) viram cartões de folha triangulares com normais esféricas ([guia da flora](guias/flora.md#reproduzir-a-arte)), ~1/4 dos triângulos das copas; o antigo fica idêntico.
- 2026-12-09 — estilo E1: luz, cor e sombra do [estilo novo](guias/arte.md#o-visual-do-jogo) (luz envolvente, sombra macia, FXAA, bruma, tone mapping e gradação em `dados/estilo.json`), paleta em `dados/estilo.json`; a chave novo/antigo existiu até a E8. Paleta e contraste aprovados pelo operador.
- 2026-12-09 — estilo E0: [conceito de estilo](conceito/estilo.md), bloco no roadmap e guia de arte apontando.
- 2026-12-05 — ferramenta opcional `tools/captura.sh`: print real do jogo (publicado ou `--local`) com verificação de quadro/contexto, e o shim [`jitfix.c`](../tools/captura/jitfix.c) que destrava o WebGL por software no proot do Android. Fora do gate.
- 2026-12-04 — reorganização: docs do Godot, histórico, resíduos e PixelLab apagados; adversário, afinidade e páginas de prévia removidos; habilidades de teste ligadas nas opções; partículas sempre ligadas; as cinco árvores antigas refeitas pela oficina; contrato e protocolo reescritos. Estudos substituídos por [guias do código](guias/web.md) e [conceitos pendentes](conceito/ecossistema.md); novo [conceito](CONCEITO.md) é rascunho para revisão do operador.