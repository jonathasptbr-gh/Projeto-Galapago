# Inventário de funções — jogo web

> Estado: 2026-12-02, base bf4b149 + remoção do mundo antigo (2026-12-02). O jogo tem um caminho
> só: o mundo procedural em chunks. Este é o checklist de "nada se perde" da
> estabilização: cada linha é uma função que tem de continuar existindo.

Como ler: **sim** = [`web/src/sim/`](<../web/src/sim/>) (puro, testável em
Node); **apr** = apresentação em `web/src/` (three/DOM); **main** =
[main](<../web/src/main.ts>) (boot, laço, entrada, HUD, relatório). Os testes
Vitest em Node ([`web/tests/`](<../web/tests/>); contagem na saída do gate)
rodam sem WebGL, DOM ou aparelho, e **nenhum deles executa `main.ts`**.

**Navegador C — implementado, prova integral pendente do CI Ubuntu x86:**
[smoke Playwright](<../web/e2e/smoke.spec.mjs>), comando `pnpm run test:e2e`
dentro de `web/`, usa o build existente e o
[runner](<../web/playwright.config.mjs>) dono do preview. Exige seed 42,
assets 200, corpo/modelo/terreno/grama, render calls/triângulos positivos,
WebGL sem perda, nenhum erro de página/console/rede/Worker, opções da HUD e
arrasto real por mouse gerando traço. No streaming, pausa a autonomia,
aguarda prefetch real e reposiciona pelo gancho numa faixa andável/plana;
`Corpo.tracar` atravessa a borda pelo loop de main + Worker reais, exigindo
nova origem e `GALAPAGO_JANELA prefetch=true`, sem aplicar janela diretamente.
É cenário preparado, **não percurso humano completo**.

Localmente só sintaxe, listagem e gate Node/build são verificáveis: probe
anterior com Chromium 1255/SwiftShader no telefone/proot falhou antes do boot
(`OES_packed_depth_stencil support is required`). O CI não ignora esse erro;
screenshot/trace/diagnóstico de falha ficam como artefato por 7 dias. As linhas
abaixo não contam o smoke ainda pendente como prova concluída. Procedimento e
limites em [WEB](<WEB.md#navegador--smoke-playwright-c>). Teste lógico ou smoke
verde não substitui aceite visual nem medição no aparelho.

## 1. Controles e gestos

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Caminho (rota) | arrastar um dedo desenha a rota ao vivo; o animal segue até o fim, contornando água, rocha e desnível (com relevo, T3: anda até 45°, mais devagar de 35° a 45°, falésia acima) | sim [gestos](<../web/src/sim/gestos.ts>), [comandos](<../web/src/sim/comandos.ts>), [corpo](<../web/src/sim/corpo.ts>), [trajetoria](<../web/src/sim/trajetoria.ts>); main `livePath`; [gestos.json](<../web/src/data/gestos.json>) `limiares`, [acoes.json](<../web/src/data/acoes.json>) `rota` | [gestos.test](<../web/tests/gestos.test.ts>) "um dedo arrasta e já é caminho"; [corpo.test](<../web/tests/corpo.test.ts>) rota, contornos, laço e bico andados, traço apaga o trecho andado; [trajetoria.test](<../web/tests/trajetoria.test.ts>) | projeção tela→chão (`mundoDeTela`, plano na altura do corpo) só em main |
| Traço fixo no chão | o desenho não escorrega quando a câmera anda; salto de projeção é descartado | sim `passoTraco`; main `pontosMundoGest` (teto 96 px) | [traco.test](<../web/tests/traco.test.ts>) passo, teto, ganho, NaN | acúmulo de deltas e "traço perdidos" só em main |
| Sensibilidade por direção | arrastar para os lados/para baixo rende 2×, para cima 1× | sim `fatorSensibilidade` | gestos.test "cima 1×; lados e baixo 2×", contínuo ≥ 1 | calibração no aparelho |
| Planejamento | enquanto desenha, o mundo anda a 0,35× | sim `Gestos.planejando`; main escala o passo; `gestos.json` `planejamento` | gestos.test "planejamento só depois do desenho confirmado" | `escurecer` e `retomada_ms` do JSON não são usados |
| Toque = tiro carregado | o animal para, carrega (anel dourado) e dispara sozinho no alvo marcado ou no fim do caminho | sim corpo (carga/tiro); `acoes.json` `combate` (`tiro_carga_s` 0,5, máx. 1,5); apr [overlays](<../web/src/overlays.ts>) | corpo.test "toque carrega e dispara sozinho", cargas 0/0,75/1,5 s, "tiro sem destino é recusado", "mira no alvo vivo" | o slider de carga citado no `gestos.json` e no teste não existe na HUD (tempo fixo 0,5 s); overlays sem teste |
| Toque duplo = pulo | dois toques: pulo | sim gestos (janela 280 ms, 70 px), corpo; `acoes.json` `pular` | gestos.test "toque fica pendente e vira toque ou duplo"; corpo.test pulo, buffer no ar, pulo curto cai na água | — |
| Segurar = sprint | segurar com caminho: corre 1,7×, gasta energia, cauda ao soltar | sim corpo; `acoes.json` `sprint` | gestos.test limiar 380 ms, um dedo; corpo.test sprint, cauda, rampa preservada | — |
| Pulo automático | opção PULO AUTO: sobe degrau de 1 nível e cruza vão curto; no mundo com relevo (T3/T4) sobe ressalto de até 0,8 u, desce a falésia (> 45°) e cruza vão | sim corpo `puloAuto` (`pular.auto_padrao` false); HUD | corpo.test 9 casos (degrau, 2 níveis, vão, água, sprint); [relevo_regra.test](<../web/tests/relevo_regra.test.ts>) sobe 0,6 u, desce o paredão, não sobe 1,2 u | não persiste entre sessões |
| Sprint → rastro de fogo (TESTE, P27) | toda corrida rápida na superfície acende a célula sob o corpo (um foco); em vegetação verde o fogo só alcança ~2,5 células do foco; espalha por combustível/umidade/vento, para em água, margem, pântano, cratera e aterro, apaga com água e chuva, rebrota pela estação | sim [fogo](<../web/src/sim/fogo.ts>), [fogo_janela](<../web/src/sim/fogo_janela.ts>), [fogo.json](<../web/src/data/fogo.json>); apr [fogo_view](<../web/src/fogo_view.ts>); main `atualizarFogo` | [fogo.test](<../web/tests/fogo.test.ts>), [fogo_janela.test](<../web/tests/fogo_janela.test.ts>) | habilidade provisória; visual de teste; fogo não é salvo; sem efeito na criatura; ligação no main sem teste; aparelho não conferido |
| Pulo → vento (TESTE, P27) | a decolagem do pulo solta um anel de rajadas para fora do corpo (vento visual e o vento que o fogo lê por célula) | sim [vento](<../web/src/sim/vento.ts>) `adicionarFonte`; main `ventoDoPulo` | vento.test (fontes) | habilidade provisória; anel e força sem teste; aparelho não conferido |
| Raio da tempestade seca (P27) | raro, só em tempestade com pouca chuva: acende uma célula da janela | sim `raioDaTempestade` | [fogo_janela.test](<../web/tests/fogo_janela.test.ts>) | ligação no main sem teste |
| Cancelamentos | caminho novo ou segurar cancelam a carga; toque longo não faz nada; 2º dedo vira pinça e descarta o gesto | sim corpo, gestos; main `onDown` | corpo.test "caminho novo cancela a carga", "segurar cancela a carga e corre"; gestos.test "toque longo vira nada", "dois dedos nunca viram toque" | pinça no meio do desenho deixa a rota parcial sem `finalizarRota` — sem teste |
| Toque interrompido (B2) | o sistema tirar o dedo (`pointercancel`, app em segundo plano) anula o que o toque começou: caminho ao vivo descartado, sprint sem cauda, cavar abortado; nenhum tiro, pulo ou fim de rota sai dele, nem do toque pendente do duplo | sim `Gestos.cancelar`/`cancelarTudo`, `Corpo.cancelarRota`/`cancelarSegurar`; main `onCancel`, `visibilitychange` | gestos.test e corpo.test "toque interrompido"; [smoke](<../web/e2e/smoke.spec.mjs>) dispara `pointercancel` real no canvas e confere que só `cancelarRota` é chamado | o que veio de OUTRO toque (carga, pulo) segue; conferir no aparelho com notificação real |
| Pinça (zoom) | dois dedos: vista alta (altura 25, −60°) até íntima (8, −35°); começa a 75% da máxima (18,75, ≈ −51°; operador, 2026-12-04) | apr [controls](<../web/src/controls.ts>) `setHeight`; main `onMove` | [camera.test](<../web/tests/camera.test.ts>) faixa e pitch | números fixos no código (não lê [camera3d.json](<../web/src/data/camera3d.json>)) |
| Barra de giro | arrastar a barra gira a câmera (0,35°/px) | apr `#bar` em [index.html](<../web/index.html>), controls `rotatePixels`; main `onBar*` | sem teste | — |

## 2. Criatura

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Marcha | caminho curto (≤ 45 px) caminha a 28 px/s, longo trota a 110; rampa de 0,3 s; inércia na chegada | sim corpo; `acoes.json` `mover`, `rota`, `embalo` | corpo.test "caminho curto caminha", "longo trota", "rampa", "inércia depois do fim" | — |
| Animação do lobo | clipes Idle/Walk/Gallop/Gallop_Jump/Attack do `Lobo.glb`, passada casada à velocidade real | main `syncViews`; [world_gen](<../web/src/world_gen.ts>) `carregarLobo` | só o predicado: corpo.test "emDeslocamento cobre rota, inércia e vaguear" | escolha de clipe e escala da passada sem teste; visual |
| Energia | barra na base (vermelha < 25%); sprint gasta e recupera | sim corpo; apr [hud](<../web/src/hud.ts>) | corpo.test sprint e neve | barra sem teste |
| Colisão | água, rocha, tronco e falésia barram; rampa sobe | sim [mundo](<../web/src/sim/mundo.ts>); [mundo_chunks](<../web/src/mundo_chunks.ts>) `mundoDaJanela` | [mundo.test](<../web/tests/mundo.test.ts>); corpo.test contornos; [mundo_chunks.test](<../web/tests/mundo_chunks.test.ts>) árvore e mar bloqueiam | — |
| Escavar / subsolo | segurar parado em areia/terra fofa: cava, anda no túnel, sobe | sim corpo, mundo `escavar`; [terrenos.json](<../web/src/data/terrenos.json>) `escavavel` (na janela: praia) | corpo.test "segurar sem caminho cava", "escavar desce, anda no túnel e sobe"; mundo.test | subsolo sem desenho (o lobo segue visível); escavação atravessa a troca de janela na área comum (B1, continuidade.test), fora dela se perde; não é salva |
| Neve atrasa | neve funda deixa o animal lento e o sprint caro; trilha devolve a velocidade | sim [superficie](<../web/src/sim/superficie.ts>) `fatorVelocidade`/`ganhoEnergia`, `corpo.terreno`; [superficie.json](<../web/src/data/superficie.json>) `velocidade` | [superficie.test](<../web/tests/superficie.test.ts>) "gancho de velocidade"; corpo.test "terreno da criatura" | adaptador de coordenadas em main sem teste |
| Autonomia | depois do caminho descansa 5 s e vagueia sozinho | sim corpo | corpo.test determinística, não sai do mundo, descanso 5 s | — |
| Atordoamento | golpe do adversário empurra e atordoa; invencível 0,8 s | sim corpo `levarGolpe`; `acoes.json` `reacao` | [corpo.test](<../web/tests/corpo.test.ts>) direto: direção normalizada, empurrão limitado à força na velocidade do JSON/config alternativa, corte de sprint/cauda com rota guardada, comandos recusados, retomada e invencibilidade do JSON/config alternativa, recusa no subsolo e durante atordoamento; [alvos_adversario.test](<../web/tests/alvos_adversario.test.ts>) com alvo falso | — |

## 3. Adversário, combate e alvos

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Adversário passivo | criatura provisória (cápsula) vagueia | sim [adversario](<../web/src/sim/adversario.ts>); [adversario.json](<../web/src/data/adversario.json>); main `makeAdvView` | alvos_adversario.test vagueia determinístico, não entra na água | modelo provisório |
| Hostil | opção HOSTIL: persegue; bote (círculo), esbarrão (faixa), cuspe (linha); amarelo ao preparar, pisca ao levar golpe, some ao esconder | sim adversario; apr overlays (áreas de perigo); HUD | alvos_adversario.test perseguição, semente, os três golpes acertam quem fica | cores e overlays sem teste; só age com o corpo na superfície |
| Alvos e marca | árvores, POIs e adversário; caminho que termina em cima marca e golpeia; perseguição final | sim [alvos](<../web/src/sim/alvos.ts>), corpo; mundo_chunks `alvosDaJanela` | alvos_adversario.test; corpo.test "fim em cima marca", "perseguição final", "marca nasce durante o caminho"; mundo_chunks.test | `refazerAlvos` (mira limpa no shift) sem teste |
| Batida e embalo | passar pelo adversário empurra e embala | sim corpo; `acoes.json` `batida`, `embalo` | corpo.test "travessia empurra", "empurrão embala", "marcação embala curto" | — |
| Tiro de água → depósito | a bola de água vira depósito no campo de água | sim corpo `drenarDepositos`, [agua](<../web/src/sim/agua.ts>) `adicionarAgua` | [agua.test](<../web/tests/agua.test.ts>) "o depósito da bola vira água" (mapa NATUREZA), "adicionarAgua distribui" | depósito não é desenhado (§7) |

## 4. Câmera

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Seguir com mola | a vista acompanha o animal sem tranco | apr controls `elasticFollow` | sem teste ([camera3d.test](<../web/tests/camera3d.test.ts>) prova a sim [camera3d](<../web/src/sim/camera3d.ts>), que o jogo não usa para isso) | — |
| Foco adiantado | em caminho longo a vista adianta até 10 células | main `syncViews` | sem teste | — |
| Morro não tapa (T4) | o chão entre a câmera e o animal subindo acima do eixo deixa a câmera mais íngreme só o necessário (sobe rápido, volta devagar, limite 82°) | sim `pitchSemOclusao` ([camera3d](<../web/src/sim/camera3d.ts>)); controls `ajustePitch`; main `syncViews` | [relevo_morros.test](<../web/tests/relevo_morros.test.ts>) plano não mexe, morro atrás sobe e o raio passa, morro na frente não, paredão no limite | suavização e efeito no aparelho sem teste |
| Câmera automática | opção CÂMERA AUTO (salva): gira para o destino ficar "para cima"; atraso 0,7 s; acelera perto da borda lateral | main `atualizarCameraAuto`; sim `distanciaMinimaCameraAuto` | camera3d.test "distância mínima do giro automático" | giro (tau, teto, borda NDC) sem teste |
| Oclusão (clareira) | troncos e copas entre câmera e animal ficam transparentes num cone | apr [oclusao_view](<../web/src/oclusao_view.ts>), fiação em [flora_detalhada](<../web/src/flora_detalhada.ts>) e world_gen; `camera3d.json` `clareira` | [oclusao.test](<../web/tests/oclusao.test.ts>) config, uniformes, shader, cone igual nos zooms; [flora_detalhada.test](<../web/tests/flora_detalhada.test.ts>) materiais reais dos seis tipos de instância, hooks no Lambert do three e referências vivas: casca/copa com cone, sub-bosque sem, preservando vento/neve/folhagem e chaves de programa | sem compilação GPU nem aceite da clareira no aparelho; rochas e troncos caídos compartilham casca e também recebem o cone |

## 5. Mundo procedural

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Semente e URL | `?semente=`/`?seed=` e `?x=&z=` (múltiplo de 16) recriam o mesmo mundo; a URL se reescreve a cada troca | sim [semente](<../web/src/sim/mapa/semente.ts>); main `atualizarUrl` | [semente.test](<../web/tests/semente.test.ts>) leitura; [gerenciador.test](<../web/tests/gerenciador.test.ts>) determinismo | escrita da URL sem teste; recarregar volta à janela, não à posição |
| Mundo finito | 2048×2048 células; fora é mar | sim [campo](<../web/src/sim/mapa/campo.ts>) | [mapa.test](<../web/tests/mapa.test.ts>) bordas | — |
| Biomas e relevo | praia, planície, floresta, montanha e oceano; níveis 0–8 | sim campo, [chunk](<../web/src/sim/mapa/chunk.ts>), [ruido](<../web/src/sim/mapa/ruido.ts>) | mapa.test ruído, calibração, cotas (cume 6+), emenda com 0 divergências | — |
| Janela 5×5 | 80×80 células (25 chunks de 16) em volta do animal | sim [janela](<../web/src/sim/mapa/janela.ts>), [gerenciador](<../web/src/sim/mapa/gerenciador.ts>) | mapa.test janela e chunk isolado; gerenciador.test | — |
| Troca (shift) e rebase | a 16 células da borda a janela anda um chunk; nada pula na tela | sim gerenciador; apr [coordenador_janela](<../web/src/coordenador_janela.ts>) `atualizarJanela` (rebase → origem/mundo/mapa/superfície/água → alvos → cena → copas/URL); main `rebasearJanela` (efeito injetado) | gerenciador.test margem, 8 passos, limites; [prefetch_janela.test](<../web/tests/prefetch_janela.test.ts>) rebase sem teleporte; mundo_chunks.test rebase do corpo e do adversário; [coordenador_janela.test](<../web/tests/coordenador_janela.test.ts>) ordem dos efeitos e rebase único com o (dx, dz) certo | o rebase do lado main (posição anterior, gesto) sem teste: o coordenador é testado com efeitos falsos |
| Pré-construção | a janela seguinte é preparada antes: Worker + montagem em fatias de 5 ms; a troca só aplica | sim [preparo](<../web/src/sim/mapa/preparo.ts>), gerenciador `preverAproximacao`/`direcaoMaisProxima`; apr [prefetch_worker](<../web/src/prefetch_worker.ts>), mundo_chunks `preparar`/`passo`/`aplicar`, coordenador_janela `atualizarPrefetch` (início a 40 células, folga 4, passo de 5 ms, discordância de 60 quadros, vigia de 15 s); main liga o Worker (`criarCoordenador`) | prefetch_janela.test regra pura, aproximação, parado, dados do preparo = síncrono, terreno em 25 regiões; coordenador_janela.test pedido → dados → cena → pronto, resposta de id antigo ignorada, discordância de 60 quadros e alvos alternados, pronta e perto mantida, vigia de 15 s, troca de ponteiros sem reconstrução (relógio, Worker e cena falsos) | Worker real (módulo no build, transferência), montagem/`aplicar` em WebGL e custo no aparelho sem prova; aberto (2026-12-02): durante a discordância a montagem PAUSA por até 60 quadros |
| Shift pendente e fallback | sem janela pronta o shift espera; a 2 células da borda reconstrói síncrono (engasgo) | apr coordenador_janela `atualizarJanela`, `naBordaDaMundo` | coordenador_janela.test um adiamento por origem, Worker com erro → pendente e síncrono só a 2 células, ordem do fallback, regressão do preparo obsoleto | engasgo real do síncrono só no aparelho; corrigido em 2026-12-02: o fallback não descartava o preparo que mirava a janela que virou a atual (montava uma duplicata dela e adiava o shift seguinte) |
| Descarte fatiado | a janela velha é solta em etapas de 2 ms | apr mundo_chunks `executarDescarte` | mundo_chunks.test 4 casos | vazamento de GPU só visível no painel de debug |
| Início e adversário | o animal nasce no selo do mundo; o adversário num POI a ≥ 10 células | mundo_chunks `celulaInicial`, `celulaAdversario` | mundo_chunks.test | — |
| Vegetação e POIs | árvores por bioma (5 espécies); clareiras e ninhos como discos marrons | sim [vegetacao do mapa](<../web/src/sim/mapa/vegetacao.ts>); apr mundo_chunks `criarPois` | [vegetacao_mapa.test](<../web/tests/vegetacao_mapa.test.ts>) determinismo, só em terra, mais densa na floresta, não pula ao deslizar | discos de POI sem teste |
| Flora detalhada | mata com 24 malhas instanciadas e sub-bosque; densidade 0,28 / 0,7 | apr flora_detalhada; asset [flora.json](<../web/public/data/flora.json>) | [flora_detalhada.test](<../web/tests/flora_detalhada.test.ts>), [flora_asset.test](<../web/tests/flora_asset.test.ts>); [flora_fallback.test](<../web/tests/flora_fallback.test.ts>) fetch falho → cena real monta cilindros/copas da vegetação no boot e na janela seguinte, sem pedras/troncos fixos nem flora detalhada (só carregamento do lobo substituído) | sem WebGL/aparelho; a falha do loader fica em cache, sem retentativa; log do fallback informa draw calls/triângulos de flora como zero apesar da mata montada |
| Terreno e mar | relevo contínuo por chunk (T2, 2026-12-03): malha de altura de 2 segmentos por célula, sem degrau nem parede; cor pelos 4 pesos de material com borda orgânica no fragmento; mar por chunk pela profundidade (espuma na linha d'água, raso translúcido) | [terreno_relevo_view](<../web/src/terreno_relevo_view.ts>), [altura_jogo](<../web/src/sim/mapa/altura_jogo.ts>), [relevo_chunk](<../web/src/sim/mapa/relevo_chunk.ts>) | [terreno_relevo.test](<../web/tests/terreno_relevo.test.ts>) (alinhamento à regra, emendas, malha sem parede, patch do material, mar) | visual: aceite no aparelho pendente; `construirTerreno` (blocos) ficou só para o mapa NATUREZA dos testes |
| Grama volumétrica | cerdas e cartões, flores na primavera, orla menor, sombras | sim [vegetacao](<../web/src/sim/vegetacao.ts>), [grama_lote](<../web/src/sim/grama_lote.ts>); apr [grama_view](<../web/src/grama_view.ts>) | [vegetacao.test](<../web/tests/vegetacao.test.ts>) (grade NATUREZA), [grama.test](<../web/tests/grama.test.ts>), prefetch_janela.test matrizes | desempenho no aparelho |

## 6. Superfície do chão e folhagem

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Neve no chão | acumula no frio (menos sob copa), derrete em umidade, levanta o chão | sim superficie, [relevo](<../web/src/sim/relevo.ts>); apr [chao_view](<../web/src/chao_view.ts>), [relevo_view](<../web/src/relevo_view.ts>); `superficie.json` | superficie.test neve; [chao.test](<../web/tests/chao.test.ts>); [relevo.test](<../web/tests/relevo.test.ts>); [continuidade.test](<../web/tests/continuidade.test.ts>) | B1: atravessa a troca de janela na área que continua visível; o que saiu da janela se perde (decisão "por enquanto") |
| Umidade e lama | chuva molha, chão seca devagar | sim superficie, relevo | superficie.test degelo e umidade; relevo.test lama; continuidade.test | idem |
| Serapilheira | folhas no chão por estação | sim superficie | superficie.test serapilheira; continuidade.test | idem |
| Pegada e trilha | pisar marca a cada 0,3 unidade; trilha escura e vala na neve | main carimbo; sim superficie `pisar`, relevo trilha | superficie.test pisada; relevo.test trilha e vala; continuidade.test; [smoke](<../web/e2e/smoke.spec.mjs>) confere a pegada depois de uma troca real | carimbo em main sem teste; idem |
| Neve nos objetos | troncos e pedras ganham neve | apr [neve_objetos](<../web/src/neve_objetos.ts>) | [neve_objetos.test](<../web/tests/neve_objetos.test.ts>) | — |
| Folhagem por estação | paleta da estação, neve na copa, folha molhada | sim [folhagem](<../web/src/sim/folhagem.ts>); apr [folhagem_view](<../web/src/folhagem_view.ts>); [folhagem.json](<../web/src/data/folhagem.json>) | [folhagem.test](<../web/tests/folhagem.test.ts>) | — |

## 7. Água

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Mar | plano de água com costa por janela | apr mundo_chunks `criarMar`, mapa_view | mapa_view.test | — |
| Campo de água / poças | nada: a sim roda a 30 Hz, recebe depósitos e escoa para o mar, mas **não é desenhada** | sim agua; mundo_chunks `campoAguaDaJanela`; [agua.json](<../web/src/data/agua.json>) | agua.test (campo genérico e mapa NATUREZA); mundo_chunks.test mar fixo; continuidade.test (água, fluxo e conjunto ativo atravessam; próximo passo idêntico) | sem desenho; fora da área comum se perde |
| Rio | não há rio na janela procedural; a regra de rio da sim serve só ao mar | sim agua `rio` | agua.test rio | sem uso de jogo |

## 8. Clima e tempo

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Relógio e calendário | hora, estação e lua no cartão; dia de 24 min; ano de 4×28 dias | sim [tempo](<../web/src/sim/tempo.ts>); [calendario.json](<../web/src/data/calendario.json>) | [tempo.test](<../web/tests/tempo.test.ts>) | — |
| Acelerador | slider 1–1000× (log), salvo | apr hud; sim tempo | tempo.test acelerador | conversão do slider sem teste |
| Sol, lua e céu | domo com gradiente, estrelas, disco do sol/lua, uma luz direcional | apr [ceu_view](<../web/src/ceu_view.ts>) | tempo.test luz, nascer/pôr, fases, direção do luminar | ceu_view sem teste |
| Plano de clima | 7 estados, 3–5 segmentos por dia, sem saltos; rótulo e °C no cartão | sim [clima](<../web/src/sim/clima.ts>); [clima.json](<../web/src/data/clima.json>) | [clima.test](<../web/tests/clima.test.ts>) | — |
| Clima forçado | botão CLIMA: AUTO → cada opção → AUTO; leva o relógio à estação/hora coerente | main `cicloClima`; sim `forcar` | clima.test "clima forçado" | ciclo do botão + `pularPara` sem teste; não persiste |
| Chuva, neve e folhas | partículas pelo clima, estação e vento; abrigo sob a copa | apr [particulas_view](<../web/src/particulas_view.ts>); [particulas.json](<../web/src/data/particulas.json>) | [particulas.test](<../web/tests/particulas.test.ts>) intensidades e cobertura de copa | desenho sem teste |
| Partículas AUTO/ON/OFF | botão salvo; AUTO cai a 0,4 com fps < 38 e volta com > 52 (limiares do JSON) | apr `AutoqualidadeParticulas` em [particulas_view](<../web/src/particulas_view.ts>); main liga a janela real da métrica | [particulas.test](<../web/tests/particulas.test.ts>): espera em tempo real, histerese, engasgo que o `dt` grampeado escondia, ON/OFF, entrada inválida | efeito visual e FPS no aparelho |
| Nuvens | sombra de nuvem anda com o vento, densidade pelo clima | apr [nuvens](<../web/src/nuvens.ts>); main | particulas.test máscara em loop; chao.test e grama.test patch | movimento sem teste |
| Vento | brisa, rajadas e frentes movem copas, troncos, grama e partículas; direção com inércia de 2,5 s | sim [vento](<../web/src/sim/vento.ts>); main; [vento.json](<../web/src/data/vento.json>) | [vento.test](<../web/tests/vento.test.ts>); clima.test vento do clima | inércia em main sem teste; fontes de habilidade sem uso |
| Raios | clarão em tempestade forte a cada 4–12 s | apr ceu_view | sem teste | — |
| Neblina | névoa encurta a vista com neblina e precipitação | apr ceu_view | sem teste | — |

## 9. HUD, opções, debug e relatório

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Cartão do topo | GALÁPAGO, "web · port", relógio, lua, clima, fps | index.html, hud; fps REAL de [metrica_quadros](<../web/src/metrica_quadros.ts>) (intervalo bruto, janela de 0,4 s) desde 2026-12-02 | [metrica_quadros.test](<../web/tests/metrica_quadros.test.ts>) a conta do fps (engasgo de 1 s entra inteiro); o cartão em si sem teste | versão é texto fixo, não o SHA do `version.json` |
| Opções ⚙ | HOSTIL, PULO AUTO, CÂMERA AUTO, ACELERADOR, CLIMA, PARTÍCULAS, GRAVAR, COPIAR | index.html, hud, main | sem teste | só câmera auto, partículas e acelerador persistem (`localStorage`) |
| Painel `?debug=1` | fps real, triângulos, draw calls, linha `quadro p95/p99/max` em ms (últimos 10 s), geometrias/texturas/programas, ms e nº de shifts, fase do preparo, janela, traço perdidos | main; metrica_quadros | metrica_quadros.test fps, percentis (posto mais próximo), máximo, janela de 10 s, reiniciar; coordenador_janela.test a linha do streaming | montagem do painel sem teste |
| Relatório copiável | GRAVAR DADOS baixa JSON; COPIAR REGISTRO copia (reserva `execCommand`): build, fps, debug, shifts, quadros > 50 ms, corpo, adversário, câmera, tempo, clima | main `snapshot`; metrica_quadros | metrica_quadros.test os números; o JSON em si sem teste | `fps` e `debug.fps` são o fps real desde 2026-12-02, com `debug.quadro_p95_ms`/`quadro_p99_ms`/`quadro_max_ms`; o 1º quadro e a volta de aba oculta não entram; campos `modo`/`cena`/`mundoModo` ficaram só por compatibilidade |
| Carga e erro | "carregando a mata…"; "ERRO NO PORT" com a mensagem | index.html; main `boot` | sem teste | — |
| Gancho de teste | `window.__GALAPAGO__` e logs `GALAPAGO_*` no console | main | sem teste | — |

## 10. PWA, páginas auxiliares e save

| função | o que o jogador vê | onde | prova atual | lacuna |
|---|---|---|---|---|
| Manifest | instalável, tela cheia, retrato, ícones 192/512 | [manifest](<../web/public/manifest.webmanifest>) | sem teste | — |
| Service worker | cópia offline completa por build; dados/modelo pela rede com reserva local; atualização após fechar as abas antigas | [sw.js](<../web/public/sw.js>), [carimbo](<../web/build/service_worker.ts>) | [hash/manifest](<../web/tests/service_worker_build.test.ts>); [PWA real](<../web/e2e/pwa.spec.mjs>) com fixture A→B, dados/modelo, offline e preservação de cache alheio | fixture PWA não valida a imagem do jogo; instalação real no aparelho ainda depende de revisão |
| `jogo-chunks.html` | protótipo F5: lobo com setas/WASD | [jogo-chunks](<../web/jogo-chunks.html>), [andarilho](<../web/src/sim/mapa/andarilho.ts>) | [andarilho.test](<../web/tests/andarilho.test.ts>) | só no `pnpm dev`: o build publica apenas `index.html` |
| `debug-mapa.html` | mapa 2D por bioma, setas e "terra" | [debug-mapa](<../web/debug-mapa.html>) | — | idem |
| `terreno.html` | terreno 3D por chunk | [terreno](<../web/terreno.html>), mapa_view | mapa_view.test | idem |
| `relevo.html` | prévia T1 do relevo contínuo: perfis `morros`/`referencia`, cor por bioma, altura ou inclinação, HUD com histogramas | [relevo](<../web/relevo.html>), [relevo_debug](<../web/src/relevo_debug.ts>), [niveis](<../web/src/sim/niveis.ts>), [relevo_chunk](<../web/src/sim/mapa/relevo_chunk.ts>) | [niveis.test](<../web/tests/niveis.test.ts>), [relevo_campo.test](<../web/tests/relevo_campo.test.ts>), [relevo_view.test](<../web/tests/relevo_view.test.ts>) | idem; sem aceite visual no aparelho |
| Save versionado | nada (não ligado) | sim [save](<../web/src/sim/mapa/save.ts>) | [save.test](<../web/tests/save.test.ts>) ida e volta, versão futura recusada | ninguém grava nem lê: posição e escavações se perdem; só URL e preferências persistem |

## Módulos puros sem uso no jogo (preservar)

[afinidade](<../web/src/sim/afinidade.ts>) ([afinidade.test](<../web/tests/afinidade.test.ts>)),
save, [direcao](<../web/src/sim/direcao.ts>), [visibilidade](<../web/src/sim/visibilidade.ts>),
`sim/camera3d` (exceto a distância mínima), fontes de habilidade do vento,
rio/fontes da água, a classe `Controls` de controls.ts e os ajustes de
qualidade/Pixel Pass de [render](<../web/src/render.ts>) (nenhum botão os usa).
Testes ainda presos à grade NATUREZA (46×62), mas que provam módulos usados:
[natureza.test](<../web/tests/natureza.test.ts>), [world_gen.test](<../web/tests/world_gen.test.ts>),
vegetacao.test, grama.test, superficie.test e agua.test.

## Pontos de integração sem teste mais arriscados

- **Coordenação de streaming**: desde 2026-12-02 em
  [coordenador_janela](<../web/src/coordenador_janela.ts>), com a lógica
  (alvo do preparo, discordância de 60 quadros, vigia de 15 s, shift pendente,
  fallback a 2 células, troca de ponteiros) testada com fakes; seguem sem
  prova a fiação em main (`criarCoordenador`), o Worker real, o `aplicar` em
  WebGL e o custo no aparelho.
- **Estado na troca de janela (B1)**: superfície, água e escavações da área
  comum são herdadas no instante da troca ([continuidade](<../web/src/sim/continuidade.ts>));
  o que saiu da janela se perde por decisão do operador ("por enquanto").
- **Entrada**: pinça no meio do desenho; projeção
  tela→chão com o plano na altura do corpo.
- **FPS**: medição corrigida em 2026-12-02 — HUD, painel e relatório usam o
  intervalo real ([metrica_quadros](<../web/src/metrica_quadros.ts>)); desde o
  B3 a autoqualidade das partículas recebe o mesmo FPS e a duração real da
  janela fechada. A fiação em main (1º quadro, `visibilitychange`) não tem teste.
- **Service worker**: B4 tem prova real de atualização/offline em fixture (§10); confirmar a instalação PWA no aparelho.
- **Câmera automática e foco adiantado** só em main.
- **Worker**: carregamento do módulo no build, transferência de buffers,
  falha → só fallback síncrono.

## Lacunas prioritárias

1. Continuidade na troca de janela corrigida no B1 para a área que continua
   visível (Node + smoke); fora dela o estado se perde até haver decisão de
   guardar o mundo (save). Conferir no aparelho a neve atravessando a troca.
2. Coordenação de prefetch/shift: lógica testada em
   [coordenador_janela.test](<../web/tests/coordenador_janela.test.ts>) desde
   2026-12-02, com o preparo obsoleto do fallback corrigido; seguem sem prova
   o Worker real, o WebGL e o aparelho (engasgo e vazamento só pelo painel
   `?debug=1`), e a pausa da montagem durante a discordância segue aberta.
3. Toque interrompido corrigido no B2 (anula a ação, com prova no navegador);
   falta conferir no aparelho com uma interrupção real do sistema.
4. Autoqualidade com FPS real corrigida no B3 (testada em Node); falta conferir
   no aparelho que a redução ocorre só em travada real.
5. Cache sem versão corrigido no B4; prova de atualização/offline automatizada, instalação real no aparelho ainda pendente.
6. Poças/depósitos de água sem desenho no jogo.
7. Câmera automática, foco adiantado e mola sem teste; câmera do jogo com
   números fixos fora de `camera3d.json`.
8. Pinça interrompe o desenho sem `finalizarRota` (marca/mira do fim).
9. Oclusão/fallback da flora: fiação dos materiais e montagem da mata simples
   no boot/shift provadas em Node (§4/§5); compilação GPU e visual no aparelho
   seguem sem prova.
10. Subsolo sem desenho e save não ligado (escavações fora da área comum se
    perdem na troca de janela).
