# Achados em aberto

Rodadas 1 a 4. Caminhos do código a partir de `web/src/`, salvo quando começam por `web/`; provas a partir de `caca/`, ou de `web/tests/caca/` quando marcadas "teste". Mais de um id na linha: o mesmo defeito achado por áreas diferentes, salvo onde a linha diz outra coisa.

### Tira o controle

| id | defeito | como o jogador percebe | onde | prova |
|---|---|---|---|---|
| CF1 R2SEQ-1 | Com o dedo parado no fim do traço, a rota recomeça a cada passo | Chega e não para: segue ou fica num vaivém; ao soltar ainda anda um pouco | main.ts livePath; sim/corpo.ts _terminarRota, _guardarRota | r2_controle_fino/fim_dedo.mjs |
| R4CHEGAR-3 | Traço de ida e volta rente a uma árvore ou pedra alta isolada não acaba | Galopa em círculo até um traço novo; ~1 em 4 num sólido isolado, ~1 % na mata. O B75 não resolveu (118 de 500 na 0.1.368, 119 antes) | sim/corpo.ts _avancarRota (rotaT volta), _alvoVisivel | teste r4_chegar_vaivem.test.ts |
| R4CHEGAR-2 | Em cima de um tronco-ponte ela trava galopando no lugar | Traço que nasce torto na ponte não acaba: 49 de 200 em Node; na semente 42, 4 a 5 de 9 por toque | sim/corpo.ts _centrarNaPonte | r4_chegar/dedo.mjs |
| CF2 | A CÂMERA AUTO desfaz o giro manual com o dedo ainda na tela | Gira pela barra ou 2º dedo durante a rota e a câmera volta sozinha. Decidir a regra | main.ts atualizarCameraAuto | r2_controle_fino/camera_auto.mjs |
| GEST-3 CAM-3 | Dois dedos na barra do topo fazem a câmera saltar | Salto de 0,35° por px entre os dedos; soltar um para o outro | main.ts onBarDown/Move/Up | gestos/barra_dedos.mjs |
| GEST-4 | Com o dedo da câmera na tela, os traços novos do outro dedo são ignorados | Desenha e ela não obedece até soltar tudo | sim/dois_dedos.ts soltar, baixar | gestos/barra_dedos.mjs |
| GEST-1 | Traço muito rápido é descartado | Risco ligeiro não vira rota; raro a 60 fps, mais fácil a 30 fps (~1600 px/s) | main.ts pontosMundoGest (passo > 96 px) | gestos/traco_rapido.mjs |
| GEST-2 QUADRO-3 | A câmera lenta do traço só vale para ela | Com o dedo na tela ela anda a 0,35x; caçador, fome e relógio seguem a 1x. Decisão de design | main.ts escala/dtSim × quadroDoPerigo(dt) | gestos/lento_caca.mjs |
| GEST-6 QUADRO-2 | Tocar fora do relatório noturno, pausado, ainda age | Marca rota, dá bote ou abre cratera com o jogo parado (céticos divididos: grave/menor) | main.ts processar(gestos.tick) antes da pausa | gestos/morte_pausa.mjs |
| GEST-5 JAN-1 | Toque em comida logo antes da troca de janela cai 16 m fora | O anel aparece longe e aquele toque se perde (céticos divididos: grave/menor) | main.ts rebasearJanela (falta toqueSolto) | gestos/comida_troca.mjs |
| CRAT-1 | Árvore invisível que ainda barra, depois de duas crateras no mesmo lugar | Esbarra no nada | mundo_chunks.ts limparCrateraDaJanela | relevo_fogo/e_arvore_invisivel.mjs |
| r4_fogo_raio-1 | Parada depois de atirar fogo perto, ela passeia para dentro das chamas | Perde vida sozinha: 5 de 10 incêndios, todos com impacto a até 3,3 m | sim/corpo.ts _decidirAutonomia | r4_fogo_raio/passeio.mjs |
| r4_vida_real-1 | Bebendo com fome baixa, ela larga a água e vai ao fruto | A sede segue caindo com ela ao lado da água; depende do lugar | sobrevivencia.ts quadroDaIda | r4_vida_real/sede_ou_fome.mjs |
| r4_agua_funda-2 | O bote dado nadando é puxado de volta num quadro | Salta e volta até 1,6 m (só em cratera cheia) | sim/corpo.ts _validarPouso; sim/mundo.ts pousoValido | r4_agua_funda/bote_na_agua.mjs |
| r4_agua_funda-3 | Parede invisível na água funda: o leito íngreme barra quem nada | Para no meio da água sem nada à vista (cratera junto da margem ou no rio) | sim/mundo.ts passoIngreme, falesiaEm | r4_agua_funda/parede_submersa.mjs |
| DESENHO-1 | Depois de perder e recuperar o contexto WebGL, tela preta com água à vista | Volta ao jogo e não vê nada; só na ALTA; girar a tela ou recarregar resolve | render.ts recriarFundoProf; agua_relevo_view.ts | desenho_estado/contexto.mjs |
| INT-1 | Qualquer erro solto depois da abertura cobre o jogo com ERRO NO PORT para sempre | Tela tapada com o jogo vivo atrás. O gatilho real conhecido era o B67, já corrigido | web/index.html (error, unhandledrejection) | interface/f_erro_tres_dedos.mjs |
| r4_celular-1 | Queda de rede ao baixar o jogo pela primeira vez prende em "carregando a mata…" | Sem aviso, nova tentativa nem botão | web/index.html; world_gen.ts carregarLobo | r4_celular/rede.mjs |
| r4_celular-2 | Com sinal fraco o app instalado não abre, embora tenha a cópia completa | Tela branca enquanto a rede não responde; sem rede nenhuma abre em menos de 1 s | web/public/sw.js navegar | r4_celular/sinal_fraco.mjs |

### Perde progresso

| id | defeito | como o jogador percebe | onde | prova |
|---|---|---|---|---|
| r2_boot_abas | Aba esquecida regrava a vida velha por cima da nova, a cada 4 s | Joga numa aba e perde a vida (ou volta a que morreu); crateras também | salvar_vida_view.ts:63; main.ts salvarEdicoesRelevo | r2_boot_e_volta/abas.mjs |
| VIDA-1 INT-2 | Com SOBREVIVÊNCIA desligada, um save antigo decide onde e quando o jogo abre | Perde o lugar aonde chegou, não a vida (céticos divididos: grave/menor) | main.ts vidaGuardada, boot | vida/off_volta.mjs |

### Quebra a imagem

| id | defeito | como o jogador percebe | onde | prova |
|---|---|---|---|---|
| r2_fauna-1 | Uma rajada de vento comum leva todos os pássaros, que não voltam | A mata em volta fica sem pássaro | sim/microfauna.ts (vento chama voar) | r2_fauna/ave_vento.mjs |
| r2_fauna-2 | Na virada dia/noite os bichos à vista trocam no mesmo quadro | Uns somem e outros surgem na frente dela | sim/cenario_vivo.ts, sim/microfauna.ts refazer | r2_fauna/crepusculo.mjs |
| r3_codigo_novo-1 | Perto de cratera, a poça da chuva troca os bichos num quadro (regressão do B63) | Somem à vista, às vezes a 4–5 m, ~40 s depois de chover | sim/microfauna.ts conferirAgua; sim/agua_editada.ts | teste r3_codigo_novo_poca.test.ts |
| r2_fauna-3 | O carnívoro treme ao contornar árvore, pedra ou água | O corpo gira para lá e para cá a cada quadro | sim/perigo.ts moverContornando | teste r2_fauna_treme.test.ts |
| r2_fauna-4 | Quando o herbívoro foge do fogo, a manada e os filhotes somem de uma vez | Desaparecem 4 s depois e podem voltar de estalo | perigo_view.ts:256-259 | r2_fauna/manada_some.mjs |
| r2_fauna-7 | Pássaro assustado perto da água para no ar, 0,5 m acima dela | Bica o vazio; ~1 em 4 sustos na beira | sim/microfauna.ts voar | r2_fauna/ave_agua.mjs |
| r4_agua_funda-1 | A bola de pelo some debaixo d'água em lago e rio | Trechos sem ver a criatura; o nado ignora o porte | main.ts alturaCorpoSemPonte; sim/agua.ts PROF_NADO | r4_agua_funda/filhote_atravessa.mjs |
| r2_boot_neve | Recarregar no inverno apaga a neve do chão | Nevasca caindo em chão limpo; folhas caídas também | main.ts superficieDaJanela no boot | r2_boot_e_volta/neve.mjs |
| r4_fogo_raio-2 | A copa que queima encolhe descendo pelo tronco | Bolinha de folhas no pé da árvore; na rebrota sobe de volta | fogo_view.ts aplicarCelula | r4_fogo_raio/copa_e_chao.mjs |
| r4_fogo_raio-3 | O chão queimado fica escondido sob a grama verde | Só 1 a 13 % da mancha aparece | fogo_view.ts atualizarChao | r4_fogo_raio/copa_e_chao.mjs |
| FOGO-1 BUF-2 | O fruto fica no ar depois que a copa queima | Frutas flutuando na árvore nua | fogo_view.ts malhasFlora; frutos_view.ts | relevo_fogo/b_fruta_e_flash.mjs |
| FOGO-3 | Quadrados cinzentos de queimada no fundo da cratera, no inverno | Raro | sim/fogo.ts removerCombustivel | relevo_fogo/c_inverno_fome.mjs |
| FOGO-4 BUF-3 | Copa queimada volta inteira por até 1/3 s ao abrir cratera perto | Piscada (céticos divididos: imagem/menor) | fogo_view.ts REFRESCO_FLORA_S | relevo_fogo/b_fruta_e_flash.mjs |
| BUF-1 | Fruto derrubado é invisível durante a queda | Some do galho e aparece no chão | frutos_view.ts animarQuedas | teste desenho_buffers_fruto_derrubado.test.ts |
| AGD1 | Cratera ou aterro no pântano deixa a água cristalina em volta | Mancha verde-azulada na água parda | agua_relevo_view.ts:1500 (turvos) | teste r2_agua_desenho_pantano.test.ts |
| r3_enchente-1 | Cratera num riacho estreito corta o rio e seca | O rio corre dos dois lados e o meio fica seco; 7 de 42 rios | mundo_chunks.ts soltarTrechos; sim/agua.ts (só 4 vizinhas) | r3_enchente/riacho.mjs |
| R2SEQ-2 | Na ponte de tronco, a altura dela salta num quadro no meio do pulo | Aparece de repente no topo; solavanco no bote por cima | main.ts alturaCorpoEm | r2_sequencias/ponte2.mjs |
| AGUA_CORPO-1 | O rastro na água some acima de 60 Hz | Em tela de 90/120 Hz ela não deixa esteira | sim/agua_fluidez.ts avancarRastroAgua | agua_corpo/rastro_hz.mjs |
| CLIMA-1 | A luz da chuva, neve, neblina e água salta até 12–13x num quadro | Clarão ou apagão no anoitecer, no amanhecer e no nascer ou pôr da lua | ceu_view.ts:499 | teste clima_tempo_luz.test.ts |
| CLIMA-2 | As ondas do vento forte aceleram e invertem longe da origem | Mata agitada demais; mal se nota até ~300 u | sim/vento_forte.ts | teste clima_tempo_ondas.test.ts |
| CLIMA-3 | As folhas que caem giram mais rápido quanto mais longa a sessão | Folhas viram hélice | particulas_view.ts:758 | teste clima_tempo_folhas.test.ts |
| CAM-1 | Ela sai da tela por 4–6 s com zoom próximo e rota comprida em curva | Perde a criatura de vista | main.ts syncViews (alvo da câmera) | camera/some_pinca.mjs |
| CAM-2 | Triângulo sem chão no canto de cima, com a tela deitada no navegador | Buraco no canto | streaming_comum.ts MARGEM_SHIFT | camera/borda.mjs |
| QUADRO-1 | O lobo treme ~2 px quando o quadro não é exatamente 1/60 s | Vibração leve ao correr | main.ts syncViews (sem interpolação) | quadro/tremor.mjs |
| r3_deslocamento-1 | Passeando sozinha, ela gira o corpo inteiro num quadro | Vira de estalo até 179°, a cada 2,5–3 s | sim/corpo.ts _autonomia | r3_deslocamento/passeio.mjs |
| VIDA-2 INT-8 | Desligar SOBREVIVÊNCIA na tela de morte deixa a tela presa | Recarregar ou religar limpa (céticos divididos: imagem/menor) | sobrevivencia.ts:472-487 | vida/morte_off.mjs |
| VIDA-4 | Exausta, arrastar o dedo a faz marchar parada e desloca a vista 2,4–3 m | Corre no lugar | main.ts livePath, syncViews | vida/apagada_dedo.mjs |
| INT-3 | Segunda abertura sem rede, depois de uma visita só: árvores sem folhas | Mata pelada offline | web/public/sw.js; web/build/service_worker.ts | interface/e2_offline_abertura.mjs |

### Custa desempenho

| id | defeito | como o jogador percebe | onde | prova |
|---|---|---|---|---|
| DESENHO-2 | Depois de recuperar o contexto WebGL, a sombra otimizada não volta | Chamadas +26 a 80 % até recarregar | sombra_tela.ts:689 | desenho_estado/contexto2.mjs |

### Menor

| id | defeito | onde | prova |
|---|---|---|---|
| GEST-7 | Morta, ela continua andando e obedece ao traço | sobrevivencia.ts morrer, comando | gestos/morte.mjs |
| QUADRO-4 | Toque curto se perde num engasgo de ~200 ms ou mais | main.ts onUp (nowMs) | quadro/toque_engasgo.mjs |
| JAN-2 | O anel do inimigo pisca fora do lugar por um quadro na troca de janela | main.ts quadroDaMarca | janela/t2_marca.mjs |
| JAN-4 | Poças surgem de estalo na troca de janela depois de chuva forte | sim/agua.ts preencherFaixaNova | janela/t6_chuva.mjs |
| BAT-1 | Batida repetida no mesmo alvo com o dedo na tela (3 em vez de 1) | sim/corpo.ts:938 | teste janela_batida.test.ts |
| VIDA-3 | Depois de beber, demora ~5 s para começar a comer | sim/comer.ts:224 | vida/beira_presa.mjs |
| VIDA-5 | O painel da mudança de lua não volta depois de recarregar | sobrevivencia.ts restaurarVida | vida/lua_pausa.mjs |
| FOGO-2 | Chuva comum e neve caindo não apagam o fogo (o guia diz que apagam) | sim/fogo.ts; dados/fogo.json | teste relevo_fogo_chuva.test.ts |
| CRAT-2 | Cratera recusada gasta 4 % da fome e conta no dia | main.ts:3936 | relevo_fogo/d_fome.mjs |
| CLIMA-4 | Árvore nua continua soltando folha | particulas_view.ts intensidadesDe | teste clima_tempo_folhas.test.ts |
| r2_longe_e_tempo-2 | As folhas que caem trocam de cor à meia-noite; a copa leva 7 dias | particulas_view.ts:392 | teste r2_longe_e_tempo_virada_folhas.test.ts |
| AGUA_CORPO-3 | Salto de ~0,3 u ao parar de correr sobre a água e no fim da ponte | main.ts syncViews | agua_corpo/altura.mjs |
| AGUA_CORPO-4 | O bote pousa dentro de tronco ou pedra alta | sim/corpo.ts _pousarBote | agua_corpo/bote_dentro.mjs |
| R4CHEGAR-4 | O bote atravessa o tronco de árvore em pé (decidir a regra) | sim/corpo.ts _voarBote | r4_chegar/bote.mjs |
| INT-5 | Som que falha uma vez ao baixar nunca é pedido de novo | audio/motor_som.ts:74-85 | interface/c_som.mjs |
| INT-6 | PULO AUTO não é guardado | main.ts togglePuloAuto | interface/a_prefs_vida.mjs |
| AGD2 | Nublado ou neblina: anéis de chuva na água sem pingo no ar | sim/agua_fluidez.ts:48 | r2_agua_desenho/nublado.mjs |
| AGD3 | Nublado ou neblina: o solo não seca e um resto de poças fica | sim/chuva_agua.ts:63 | r2_agua_desenho/nublado.mjs |
| AGD5 | Marca de ponte velha depois da cheia: ela atravessa o tronco por dentro | main.ts sincronizarContato | r2_agua_desenho/ponte_velha.mjs |
| AGD6 | Em fios estreitos de água ela pisa na água sem onda nem freio | main.ts profundidadeAguaCrua | r2_agua_desenho/vau_seco.mjs |
| AGD7 | A água da cratera muda até 9 cm de nível na troca de janela, com chuva | mundo_chunks.ts:579 | teste r2agua_cratera.test.ts |
| r3_enchente-2 | Na cheia o sapo da margem fica 5–18 cm sob a água | main.ts aguaMicro; microfauna_view.ts | r3_enchente/sapo.mjs |
| r3_enchente-3 | Na cheia some a corrente do rio que entra no lago | agua_relevo_view.ts:1474 | teste r3_enchente_lamina.test.ts |
| r3_enchente-4 | A faixa alagada em volta do pântano fica cristalina | agua_relevo_view.ts (turvos) | teste r3_enchente_lamina.test.ts |
| r4_imagem-1 | Na cheia, girar muito depressa mostra o leito seco por 1–8 quadros | agua_relevo_view.ts criarPocas | r4_imagem/giro_cheia.mjs |
| r2_fauna-5 | O bote que acerta o caçador o desloca 1,25 m num quadro | sim/cacadores.ts:567 | r2_fauna/empurrao.mjs |
| r2_fauna-6 | O bote no chão come o pássaro da copa, até 3,5 m acima (decidir a regra) | sim/microfauna.ts capturaDe | r2_fauna/bote_na_copa.mjs |
| r2_fauna-8 | O rato que volta para casa vira de estalo a cada passinho | microfauna_view.ts:1220, 1244 | r2_fauna/rato_gira.mjs |
| r2_fauna-9 | Correndo por cima da água (ÁGUA), fica encharcada | main.ts:356 | r2_fauna/corre_agua.mjs |
| r2_necessidades_longo-1 | Exausta, a caminho da copa, obedece ao traço e dorme longe | main.ts livePath | r2_necessidades_longo/exausta_traco.mjs |
| r2_necessidades_longo-2 | O relatório da noite abre com ela ainda andando até a copa | sobrevivencia.ts quadro | r2_necessidades_longo/exausta_traco.mjs |
| r4_vida_real-2 | Parada na água funda não bebe, e o toque diz DEITOU sem ela dormir | sim/necessidades.ts acaoDoCorpo | r4_vida_real/agua_funda.mjs |
| r2_boot_morta | Recarregar na tela de morte: a vida nova nasce perto da morte, não na origem | sobrevivencia.ts:586 | r2_boot_e_volta/morta.mjs |
| r2_longe_e_tempo-1 | A adulta acelera a cada lua, sem teto (~2x com 18 h de vida) | sim/fases.ts fator | teste r2_longe_e_tempo_luas.test.ts |
| CF3 | Duplo toque com o segundo toque demorado não vira bote | sim/gestos.ts tick, soltarCaminho | r2_controle_fino/duplo.mjs |
| CF4 r3_combate-3 | A fome do tiro é cobrada na carga: tocar de novo cobra dobrado, cancelar cobra sem disparar (dois achados, um conserto) | main.ts:2354; sim/corpo.ts _cmdTiro | r2_controle_fino/duplo.mjs |
| CF5 | Com zoom próximo, 10–15 % dos toques certeiros não marcam o bicho | main.ts mundoDeTela; sim/marca.ts | r2_controle_fino/toque_bicho.mjs |
| CF6 | No teclado sem SOBREVIVÊNCIA, Shift segurado não volta a correr | sim/teclado.ts sprintPedido | r2_controle_fino/teclado.mjs |
| r3_estacoes_neve-1 | Em neve média a velocidade alterna 65 % e 100 % sem parar | sim/superficie.ts fatorVelocidade | r3_estacoes_neve/marcha_na_neve.mjs |
| r3_estacoes_neve-2 | O fogo lê a neve só sob ela e aplica ao mapa todo | main.ts ambienteDoFogo | r3_estacoes_neve/fogo_neve.mjs |
| r3_estacoes_neve-3 | Os anéis da carga e do golpe somem sob a grama e a neve | overlays.ts | r3_estacoes_neve/anel.mjs |
| r3_estacoes_neve-4 | Bote e pulo deixam trilha na neve | main.ts (superficie.pisar) | r3_estacoes_neve/no_ar.mjs |
| r3_estacoes_neve-6 | Pássaros e insetos cantam a pleno na nevasca | sim/som.ts mixAmbiente | teste r3_estacoes_neve_regra.test.ts |
| r3_estacoes_neve-7 | Cratera na neve que enche de água mantém neve no fundo | main.ts editarRelevo | r3_estacoes_neve/cratera_agua.mjs |
| r3_combate-1 | O golpe do fim do traço vale como tiro de fogo, com FOGO desligada | main.ts:3928; sim/corpo.ts _golpeFinal | r3_combate/apos_rosnado.mjs |
| r3_combate-2 | Segurar para correr no fim do caminho abre cratera com ela andando | sim/corpo.ts _cmdSegurar | r3_combate/segurar_fim.mjs |
| r3_combate-4 | Dormindo, ela morde o caçador marcado e vence a luta | main.ts quadroDoPerigo | r3_combate/morde_dormindo.mjs |
| r3_combate-5 | Persegue por 3 s um caçador que já foi embora | sim/corpo.ts _perseguir | r3_combate/fantasma.mjs |
| r3_interface_som-1 | O som de goles continua com ela dormindo | sobrevivencia.ts:895 | r3_interface_som/gole_dormindo.mjs |
| r3_interface_som-2 | Com chuva, uma poça toma o lugar do som do rio | sim/som.ts aguaMaisPerta | r3_interface_som/rio_calado.mjs |
| r3_interface_som-3 | Ao longo do rio, o som da água pula de volume | sim/som.ts aguaMaisPerta | r3_interface_som/rio_margem.mjs |
| r3_deslocamento-2 | O passeio sozinho ignora fase, fraqueza e chão | sim/corpo.ts _autonomia | r3_deslocamento/passeio_vel.mjs |
| r3_deslocamento-3 | Traço para trás a faz deslizar de costas por ~0,1 s | sim/corpo.ts _guardarRota | r3_deslocamento/volta.mjs |
| r3_deslocamento-4 | Parada na carga, no rosnado ou na hesitação, galopa no lugar | sim/corpo.ts emDeslocamento | r3_deslocamento/carga.mjs |
