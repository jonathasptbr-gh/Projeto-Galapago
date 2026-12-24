import * as THREE from 'three';
import { ateOPlano, raioDoCanto } from './camera_vista';
import { CAMERA_PROXIMA, eixoDaLinha, faixaDoSumico, forcaDasSerras, formaAMais, linhaDaVista, pitchComChao } from './sim/camera_proxima';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig, DISTANCIA_LONGE, aproximacao, calmaDoGiro, margemDaVista, vistaAMais, vistaDePerto } from './controls';
import { VISTA_LARGA } from './sim/vista_larga';
import { ligarTelaGira } from './tela_gira';
import { alivioNevoa, neblinaClimaDePerto } from './nevoa_perto';
import { FAIXAS_SOMBRA, aplicarCaixaSombra, aposAssentar, faixaDaSombra, faltaMapaDaFaixa, ultimaCaixa, type FaixaSombra } from './caixa_sombra';
import { Hud } from './hud';
import { Overlays } from './overlays';
import { PathView } from './path_view';
import { Pipeline, type QuadroEstilo } from './render';
import { alocarMapaDaSombra, definirBlocosDaSombra, definirChaoDaSombra, sombraGuardada, ultimoCorteSombra } from './sombra_tela';
import { criarConferenciaSombra } from './sombra_conferencia';
import { definirSombraSempreRefeita, estadoCacheSombra, invalidarSombra } from './sombra_cache';
import { estadoSombraIndexada, ligarIndexadaNaTela } from './sombra_indexada';
import { estadoSombraSimples } from './copa_sombra_simples';
import { estadoRecorte, ligarRecorteDeChunks } from './recorte_chunks';
import type { World } from './world';
import { Ceu } from './ceu_view';
import { atualizarFolhagem } from './folhagem_view';
import { atualizarUrze } from './urze_view';
import { arvoresDeFrutoPerto, atualizarFrutos, estadoRecorteFrutos, ligarRecorteDeFrutos, procurarComida, refazerFrutos } from './frutos_view';
import { atualizarFolhasDoChao, folhasDoChaoAgora, folhasSoltas, moverFolhasDoChao } from './folhas_chao_view';
import { naBeira } from './sim/comer';
import { estadoRecorteFlora, ligarRecorteFloraNaTela } from './recorte_flora';
import { fracaoDoAno } from './sim/frutos';
import { atualizarOclusao } from './oclusao_view';
import { criarSilhueta, type SilhuetaDoLobo } from './silhueta_lobo';
import { Particulas, type ModoParticulas } from './particulas_view';
import { RespingosAguaView } from './agua_respingos_view';
import { VentoVisivelView } from './vento_visivel_view';
import { ArVentoView, paletaLinear } from './ar_vento_view';
import { FOLHA, GRAMA, lugarDaPeca } from './sim/ar_vento';
import type { AmostraChao } from './sim/vento_visivel';
import { indicePesoJanela } from './sim/mapa/janela';
import { NuvemCrateraView } from './nuvem_cratera_view';
import { nivelContatoRespingo, type ContatoRespingo } from './sim/agua_respingos';
import { fluxoVisualGrade } from './sim/agua_poca';
import {
  atualizarFluidezAgua, atualizarLuzDaAgua, configurarQualidadeAgua, criarPocas, ligarFundoAgua,
  definirPesoCheia, obstaculosDoPerfilAgua, regiaoDaCamera, type FluidezQuadro,
} from './agua_relevo_view';
import { fixarTempoDaBeira } from './beira_viva_view';
import { adiarEpicentros, avancarRastroAgua, criarRastroAgua, tempoDoPasso, densidadeAneisChuva, fluxoVisual, obstaculosNoCorte, obstaculosMaisPerto,
  velocidadeCorrenteza, type BocaPluma, type ObstaculoAgua, type ObstaculoNoCorte } from './sim/agua_fluidez';
import { plantasDaBeiraDoRelevo } from './sim/mapa/plantas_beira';
import { aguaComBordaEm, aguaFixaEm, baciasDoRelevo, naPedraDaMontanha, tetoAguaFixaEm } from './sim/mapa/relevo';
import { corpoNaBoia, ondasDaBoia } from './sim/boia_rastro';
import { pintarPocaNaGrama, pocasNoGramado } from './poca_grama';
import { encontroRioLago, pantanoPerto, pedraNoRio, pedraPorFundura, pontosPertoDaPedra, rotaDeNado, troncoNaAgua } from './sim/agua_esteira';
import { beiraComReflexo } from './sim/beira_reflexo';
import { bocasDaChave, bocasDaTabela, chaveBocas, type BocasJanela } from './sim/mapa/bocas_janela';
import { chover, pesoCheia } from './sim/chuva_agua';
import { type Alvo, type AlvoReativo, montar as montarAlvos, sincronizar as sincronizarAlvos } from './sim/alvos';
import {
  type Habilidade, type Seletor, type Tocavel, chaveHabilidade, imuneAoFogo, marcaValida, pontoVisto, resolverToque, seletorInicial,
} from './sim/marca';
import { type Comando as ComandoCorpo, Corpo, TRACO_JA_ANDADO, type Defs } from './sim/corpo';
import { tracarDoDedo } from './sim/traco_dedo';
import { colisoresDe, colisoresLocais, corridaContraArvore, distanciaAoEixo, marcarPontes, pontesMudaram, raioDoTroncoEmPe, type ColisorMundo } from './sim/contato';
import { condicoesDoClima } from './sim/clima_fauna';
import { traduzir } from './sim/comandos';
import { BarraGiro, DedosNoGiro, DoisDedos } from './sim/dois_dedos';
import { fatorSensibilidade, Gestos, sensibilidadeTraco, type EventoGesto, type GestoCancelado } from './sim/gestos';
import { SUPERFICIE, type AguaDoCorpo, type Mundo, type Terrenos } from './sim/mundo';
import { X0, Z0 } from './sim/natureza';
import { PROF_NADO, VAU_RASO, alturaNaAgua, fatorVau, fundoDoFio, type Agua } from './sim/agua';
import { AlturaDoCorpo, type Apoio } from './sim/altura_corpo';
import { InclinacaoDoCorpo } from './sim/inclina_corpo';
import { abrigoDeCaidas, caidaMaisPerto, ponteDeCaidas, pontoDeVista, troncoAntigoEm, type FormaCaida, type TipoCaida } from './sim/caidas';
import { caidaProvavel, cascaDaArvore, galhoDaArvore } from './sim/flora_plano';
import { DENSIDADE_SUB_BOSQUE_JOGO } from './sim/mapa/preparo';
import { CHAO_MATA, definirFatorChaoMata } from './sim/chao_mata';
import { encostaSemPlanta, pesoDaMontanha } from './sim/mapa/montanha';

import { naClareira, pisoDaMata, sombraNaZona } from './sim/mapa/mata_zonas';
import { PARADAS_DA_MATA, lugarDaMata } from './sim/mapa/lugares_mata_zonas';
import { serraEm } from './sim/mapa/serra';
import { pedraSoltaEm } from './sim/mapa/chao_pedras';
import { chunksDasLajes } from './sim/mapa/chao_pedras';
import { alturaDaLajeEm, lajeSob, versaoDasLajes } from './sim/mapa/lajes_montanha';
import { PedrasSoltasView } from './chao_pedras_view';

import { lugarDaLamina } from './sim/mapa/lamina_beira';
import { NOMES_DA_MONTANHA, lugarDaMontanha, lugarPedido, type LugarDaFormacao, type MensagemLugar, type PedidoLugar } from './sim/mapa/lugares_montanha';
import { lugarDoRelevo, type FormaDoRelevo } from './sim/mapa/lugares_relevo';
import { PARADAS_DA_SERRA, lugarDaSerra } from './sim/mapa/lugares_serra';
import { lugarNaMata, MATA_LUGAR, MEIO_LONGE_AGUA, monteMaisPerto } from './sim/mapa/lugares_mata';
import { mataEm } from './sim/mapa/beira_plantas';
import { coberturaDaMontanha } from './sim/mapa/cobertura_montanha';
import { pontoAlem, pontoAoLado } from './sim/lugar_a_vista';
import { ProcuraLugar, type Proximo } from './procura_lugar';
import { passoTraco, pontoEm } from './sim/trajetoria';
import { v2, type Vec2 } from './sim/vec';
import { ADIANTO_CAMINHO, CameraAuto, FRENTE_MAX, FRENTE_TRECHO, FrenteDaCorrida, PitchSemOclusaoMemo, SEM_OCLUSAO_MONTANHA, type CaminhoAFrente, type OpcoesSemOclusao } from './sim/camera3d';
import { Clima, opcoesDeForcar, type EstadoClima, type OpcaoForcar } from './sim/clima';
import { nevoaDoPantano } from './sim/pantano';
import { Tempo, formatarHora, rotuloData, segundosDoJogoNovo, velocidadeValida } from './sim/tempo';
import { Vento } from './sim/vento';
import { Passagem } from './sim/passagem';
import { RAJADA, custoDaRajada } from './sim/potencial';
import { BRISAS_MAX, RAJADAS_MAX } from './sim/vento_porte';
import {
  MARCHA_LOBO_GALOPE,
  MARCHA_LOBO_PASSO,
  Passada,
  Pegadas,
  patasNoChao,
  type AmostraPata,
  type PataNoChao,
} from './sim/pegadas';
import { criarPegadasView, type PegadasView } from './pegadas_view';
import { andarModelo, pousosAVista, ritmoDoLobo, toqueDoLeitor, trajetoReto } from './patas_lobo';
import { VOLUME, lamaNoPonto } from './pegadas_lama';
import { FOLGA_LAMINA, aguaSobeNaLama, lerVolume } from './sim/relevo';
import { type AmbienteFogo, type Fogo, AMBIENTE_NEUTRO, crescimentoDaEstacao, securaDoTempo } from './sim/fogo';
import { neveDaCopaNaVolta, superficieDepoisDe, superficieNaVolta } from './sim/superficie_volta';
import { CopasDoFogo, abrigoDePlantasDePe, aplicarSeloAoFogo, fogoDaJanela, juncoDePe, plantaQueimada, raioDaTempestade } from './sim/fogo_janela';
import { Rng, smoothstep } from './sim/rng';
import { criarFogoView, type FogoView } from './fogo_view';
import { SomJogo } from './audio/som_jogo';
import { CORREDEIRA_LUGAR, aguaQueSoa, corredeiraMaisPerto, type AguaQueSoa } from './sim/som_ambiente';
import { ligarSomNaTela } from './audio/som_ui';
import { fogoMaisPerto, type ChaoSom } from './sim/som';
import type { Superficie } from './sim/superficie';
import { herdarSobreposicao, type Herdado } from './sim/continuidade';
import type { MapaGerado } from './sim/mapa/janela';
import { GerenciadorJanela, MARGEM_JANELA, origemDaJanela } from './sim/mapa/gerenciador';
import { ALTURA_JANELA, LARGURA_JANELA, TAMANHO_CHUNK } from './sim/mapa/campo';
import type { MensagemFormas, PedidoFormas } from './prefetch_worker';
import { pedrasAltasDa, receberFormas, type FormasDaMontanha, type PedraAlta } from './sim/mapa/formacoes_montanha';
import { pedirPreparoDoBoot, type PreparoBoot, type WorkerPreparo } from './preparo_boot';
import { MARGEM_BACIAS, alturaVisivelPeloTeto, copasDeBuffer, relvaEm, type CopaParticula } from './sim/mapa/estatico_janela';
import { instalarBacias, type Bacia } from './sim/mapa/hidrografia';
import { temperaturaSobre } from './sim/mapa/temperatura';
import { resumoDaFlora } from './flora_detalhada';
import { escolherSemente, urlSemMundo } from './abertura';
import { VERSAO, iniciarVersao } from './versao';
import { baixarTexto, copiarTexto } from './copiar_baixar';
import { ligarTeclado } from './teclado';
import { botaoDeGesto, ligarMouse } from './mouse';
import type { ControleTeclado } from './sim/teclado';
import {
  alvosDaJanela,
  campoAguaDaJanela,
  celulaInicial,
  carregarFloraDaCena,
  construirCenaJanela,
  copasDoChao,
  copasParaParticulas,
  gerarVegetacaoDaJanela,
  assetFloraAtual,
  resumoFloraAtual,
  mundoDaJanela,
  origemDoSelo,
  superficieDaJanela,
  type CenaJanela,
  type ConteudoJanela,
  alturaDoPonto,
  alturaDoLeito,
  aguaSobreSelo,
  limparCrateraDaJanela,
  seloMoveArvore,
} from './mundo_chunks';
import {
  linhaPainelStreaming,
  PX_CELULA,
  relatorioStreaming,
  type CoordenadorStreaming,
  type RespostaPreparo,
} from './streaming_comum';
import { novoCoordenador, type Caixa } from './coordenador_fila';
import { aquecerJanelaInteira } from './aquecer_boot';
import { aquecerTroca } from './aquecer_troca';
import { ESTADO_AQUECER, definirCompiladorFaltantes, prepararAquecimentos } from './aquecer_programas';
import { MetricaQuadros } from './metrica_quadros';
import { MedidorTrabalho } from './medidor_trabalho';
import { TesteGpuJogo, programasProntos } from './teste_gpu_jogo';
import { censoInstancias, censoSombra, censoTela, type Categoria, type ContextoCenso } from './visibilidade';
import { gramaDaFrente, gramaRecortada, opacosAntesDaGrama } from './visibilidade_etapas';
import { CONFIG_MAPA, MapaTestes, irAoEnsaio, modoEnsaio, opcaoDoEnsaio, resultadoGuardado, voltarDoEnsaio, voltouDoEnsaio, type ContextoMapa } from './mapa_testes_view';
import { mostrarResultadoDoMapa } from './resultado_mapa_testes';
import type { Versao } from './sim/mapa_testes';
import type { MomentoCena } from './sim/revisao';
import { CONFIG_REVISAO, abrirRevisao, ligarBotaoRevisao, type Pose } from './revisao_view';
import { MedidorStreaming } from './metrica_streaming';
import {
  arred,
  capacidadesWebgl,
  capacidadesWebgpu,
  E,
  F,
  FAIXAS_HIST,
  jsonCompacto,
  LIMIAR_LENTO_MS,
  LUGARES_SERIE,
  RegistroDesempenho,
  resumoHistograma,
  type AmostraSerie,
  type ContadoresQuadro,
  type ResumoLoaf,
} from './registro_desempenho';
import { ContadorGl } from './contador_gl';
import { FalhaAoBaixar } from './arquivos';
import { aoVoltarContexto } from './contexto_gl';
import { CronometroGpu } from './cronometro_gpu';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import {
  SELO_RELEVO,
  FAIXA_AGUA,
  aplicarEdicoes,
  celulasDoSelo,
  chunksDoSelo,
  crateras,
  criarCraterasMemo,
  fundoDeCratera,
  pesoAguaEditavel,
  raioSoltura,
  recusaEdicao,
  removerArvoresDasCrateras,
  terraDeCratera,
  trechoSolto,
  type EdicaoRelevo,
  type TipoEdicaoRelevo,
} from './sim/mapa/edicao_relevo';
import { VERSAO_GERADOR, criarSave, lerSaveDaSemente, serializarSave } from './sim/mapa/save';
import { ESCOLHAS_IGNORADAS, apagarPreferencia, gravarPreferencia, lerEscolhaDoJogador, lerPreferencia } from './armazenamento';
import { CHAVE_CAMINHO_SO_DESTINO, ESTILO_CAMINHO, rotuloModoCaminho, soDestinoInicial } from './cor_caminho';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import ventoJson from '../../dados/vento.json';
import aguaJson from '../../dados/agua.json';
import fogoJson from '../../dados/fogo.json';
import calendarioJson from '../../dados/calendario.json';
import folhagemJson from '../../dados/folhagem.json';
import climaJson from '../../dados/clima.json';
import particulasJson from '../../dados/particulas.json';
import superficieJson from '../../dados/superficie.json';
import terrenosJson from '../../dados/terrenos.json';
import estiloJson from '../../dados/estilo.json';
import { crescerDaGramaNaArea, gramaDesenhada, type CrescerDaGrama } from './sim/mapa/grama_chunk';
import { feixesDoHorario, lerEstilo } from './estilo';
import { definirFolhagemT3, falhasDaCopa, floraIncompleta, instalarQuedaSeguraT3 } from './flora_detalhada';
import { ESMAECER, ESTADO_ESMAECER } from './sombra_esmaecer';
import { calibracaoPedida, criarPainelCalibracao, type PainelCalibracao } from './calibracao_view';
import { SALTOS_CALIBRACAO, linhasCalibracao, saltoParaProximaEstacao } from './sim/calibracao';
import {
  RAJADA_TESTE, SOPRO_PULO_TESTE, alvoDaVirada, apagarChavesAposentadas, aplicarTestesIniciais, estadoDosTestes, ligarBotoesTestes, rotuloPedraFundura, rotuloRajadaTeste, rotuloSoproPulo, rotuloRioPedra, rotuloNado, rotuloTroncoAgua, rotuloVirada,
} from './testes_versao';
import { DOBRA_RAJADA_ENTRADA, UNIFORME_RAJADAS_ARVORE } from './sim/dobra_arvore';
import { passoCampoArvores } from './vento_arvores_view';
import {
  UNIFORME_BATIDA, baterArvore, dadosDaBatida, dadosDoSopro, passoDasBatidas, passoDoSoproDoBote, soproDoBote, soproEm,
  type Batida, type SoproDoBote,
} from './sim/sopro';
import { ONDAS_FORTE_JOGO, SOPROS_BAIXOS_JOGO } from './flora_vento';
import { consultasComSelos } from './sim/agua_editada';
import { EsperaBacias } from './sim/espera_bacias';
import type { Abalo, TipoAbalo, VentoMicro } from './sim/abalo';
import { criarQuedaDeFrutos, ligarBotoesFrutos } from './frutos_queda';
import { CHAVE_MODO, PERFIS, ROTULO_MODO, dprTravado, modoInicial, proximoModo, qualidadeInicial, type NomeModo, type NomeQualidade } from './qualidade';
import { MedidorPerf, perfPedido } from './medidor_perf';
import { OTIM } from './otim';
import { EMULACAO_MEDIUMP, ULTIMO_MEDIUMP } from './fragmento_mediump';
import { conferirMatrizes, congelarFixo } from './matrizes_fixas';
import { ModoImagem } from './estilo_imagem';
import { ESTILO2_INICIAL, Estilo2 } from './estilo2';
import { criarSobrevivencia } from './sobrevivencia';
import { apagarVidaGuardada, haVidaGuardada, lerVidaGuardada, ligarSalvarVida } from './salvar_vida_view';
import { criarDonoDoSave, esperarAVista, recarregarAoVoltar } from './dono_do_save';
import { posicaoNaJanela, type VidaSalva } from './sim/salvar_vida';
import { chaoFirmePerto } from './sim/chao_firme';
import { noPeDaFormacao } from './sim/mapa/formacoes_montanha';
import { dentroDeRochedo } from './sim/mapa/pedras_montanha';
import { naCoroaDaSerra } from './sim/mapa/pedras_serra';
import { criarTomDaBarra } from './barra_tom';
import { acaoDoCorpo, urlDoRecomeco } from './sim/necessidades';
import { QUEM, criarPerigoView, proximoMotivo, rotuloMotivo, type MundoDoPerigo, type PerigoView, type Quem, type TesteSaida } from './perigo_view';
import { corridaMaxima } from './sim/perigo';
import { CACADORES_TESTE, golpesDela } from './sim/cacadores';
import perigoDadosJson from '../../dados/perigo.json';
import { criarMicrofaunaView, type MicrofaunaView, type MundoMicroView } from './microfauna_view';
import {
  DEFS_MICRO, aguaComPeixes, defsPeixeRio, lugarComBichos, sapoNaLama, temFeixe, type Bicho, type ContextoMicro, type JogadorMicro,
} from './sim/microfauna';
import { criarCenarioVivoView, type CenarioVivoView, type MundoCenaView } from './cenario_vivo_view';
import { lugarDaCena, troncoDoEsquilo, type TroncoCena } from './sim/cenario_vivo';
import type { UniformesVentoPorte } from './pendulo_view';
import { biomaNaJanela } from './sim/flora_f2';
import { juncoMaisPerto } from './sim/mapa/abrigo_junco';
import { ABRIGO_DE_PEDRA, abrigoMaisPerto, type PlantaChao } from './sim/mapa/mancha_contato';
import { atualizarSolDaMancha } from './mancha_contato_view';

const FIXED = 1 / 60;
const PX = PX_CELULA;
// Cadência da superfície do chão em segundos REAIS: um passo agregado por vez.
const CADENCIA_SUPERFICIE = 1 / 30;
// Distância andada entre dois carimbos de pisada (unidades de mundo). O disco
// tem raio 0,4 (JSON; A7b, era 0,26–0,3): os carimbos se sobrepõem e a trilha
// fica contínua — na grama ela abre um corredor estreito (grama_view).
const CARIMBO_PISADA = 0.3;
// Altura de reserva do chão (y=0) enquanto a janela procedural ainda não existe;
// com a janela, `alturaChaoEm` usa o nível de cada célula.
const GROUND_Y = 0;
const TERRENOS = terrenosJson as unknown as Terrenos;

iniciarVersao();
const canvas = document.getElementById('game') as HTMLCanvasElement;
const bar = document.getElementById('bar') as HTMLElement;
const pipeline = new Pipeline(canvas);
/** AC21: a página é o mundo de ensaio do MAPA DE TESTES (sem ler nem gravar o save do jogador). */
const ENSAIO = modoEnsaio();
/** LC4: a REVISÃO, que passa as cenas à espera no mundo de ensaio. */
const revisao = abrirRevisao(ENSAIO);
// Testes da versão (⚙ MEDIÇÃO E TESTES).
// AC21: no ensaio vale o padrão do código e o sub-bosque do `mapa_testes.json`, não a escolha do jogador nem a URL.
if (revisao) revisao.aplicarOpcoes();
else if (ENSAIO) {
  aplicarTestesIniciais('', opcaoDoEnsaio);
  definirFatorChaoMata(CONFIG_MAPA.sub_bosque);
} else {
  apagarChavesAposentadas();
  aplicarTestesIniciais(location.search);
}

/** Com o jogo em duas abas, só a última em que se jogou grava. */
const donoDoSave = criarDonoDoSave(crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
recarregarAoVoltar(donoDoSave, () => location.reload());
// B31: copa T3 que não compila no aparelho é desligada e o erro vai ao console
// e ao painel `?debug=1` (sem copa de reserva, decisão do operador).
instalarQuedaSeguraT3(pipeline.renderer);
const scene = new THREE.Scene();
// L1.2: a cena nunca se move (o GL1 só mexe na câmera).
congelarFixo(scene);
const pocas = criarPocas(scene);
const respingosAgua = new RespingosAguaView(scene);
/** AC12: o vento visível (poeira e gotículas) no sopro e nas rajadas fortes. */
const ventoVisivel = new VentoVisivelView(scene);
/** R22: o vapor do vento e a folha e a grama que ele leva. */
const arVento = new ArVentoView(scene, paletaLinear(particulasJson.folhas.cores), superficieJson.visual.grama.cores);
/** MA3b: o cascalho que a pata joga para trás e o do deslizamento (na montanha e na serra). */
let pedrasSoltas: PedrasSoltasView | null = null;
const chaoDasPedras = {
  // O leito, não a lâmina: a pedra que cai na água afunda.
  leito: (x: number, z: number): number => (mapaJanela ? alturaDoLeito(mapaJanela, x, z) : GROUND_Y),
  altura: (x: number, z: number): number => Math.max(chaoDasPedras.leito(x, z), alturaDaLajeEm(x, z)),
  solta: (x: number, z: number): number => (mapaJanela && alturaDaLajeEm(x, z) === -Infinity ? pedraSoltaEm(x, z, mapaJanela.semente, chaoDasPedras.leito) : 0),
};
/** R32: a folha pousa no chão e para na beira da água. */
const chaoDasFolhas = {
  altura: chaoDasPedras.altura,
  agua: (x: number, z: number): boolean => profundidadeAguaEm(x, z) > 0,
};

/** R32: o corpo, o sopro do pulo e a rajada levantam as folhas do chão. */
function moverFolhas(dt: number): void {
  if (!world?.grama || !corpo) return;
  const g = world.grama.uniforms;
  const c = paraCena(corpo.pos), s = superficie?.amostrar(c.x, c.z);
  moverFolhasDoChao(dt, {
    x: c.x, z: c.z, noChao: !corpo.noAr() && ponteEm(c.x, c.z) === null && profundidadeAguaEm(c.x, c.z) <= 0,
    // Encharcada ou sob a neve, quase não se mexe.
    solta: (1 - 0.85 * (s?.umidade ?? 0)) * (1 - smoothstep(0.05, 0.3, s?.neve ?? 0)),
    vento: { bandas: g.uRajadas.value as Float32Array, base: g.uVentoBase.value as number, dirX: world.wind.dir.value.x, dirZ: world.wind.dir.value.y, sopro: g.uSopro.value as Float32Array },
  }, chaoDasFolhas);
}
/** M-L9: poeira (ou respingo e névoa) que cobre a cratera enquanto os chunks dela montam. */
const nuvemCratera = new NuvemCrateraView(scene);
const contatoNuvem: ContatoRespingo = { x: 0, y: 0, z: 0, nivel: null, leito: 0 };
const rig = new CameraRig();
/** A faixa de zoom da caixa da sombra em uso (`caixa_sombra`: perto 6–15, longe 14–18,75). */
let faixaSombra: FaixaSombra = 'longe';
// L3.2: o chunk fora da vista sai do percurso da câmera principal (não da sombra).
ligarRecorteDeChunks(pipeline.renderer, scene, {
  camera: () => rig.camera,
  chunks: () => cenaJanela?.grupoChunks ?? null,
});
// Lote 6: os frutos fora da vista saem das malhas de fruto (a mesma imagem).
ligarRecorteDeFrutos(scene, () => rig.camera);
// Lote 6: a flora indexada na tela (depois dos recortes: só o que sobrou na vista).
ligarIndexadaNaTela(pipeline.renderer, scene, () => rig.camera, () => OTIM.floraIndexadaTela);
// Lote 9b: as instâncias de flora fora da vista saem do desenho da tela (depois da gêmea; a sombra vê todas).
ligarRecorteFloraNaTela(pipeline.renderer, scene, () => rig.camera);
const hud = new Hud({
  onPuloAuto: () => togglePuloAuto(),
  onCameraAuto: () => toggleCameraAuto(),
  onVelocidade: (v: number) => mudarVelocidade(v),
  onSensTraco: (v: number) => {
    sensTraco = sensibilidadeTraco(v);
    gravarPreferencia('galapago-sens-traco', String(sensTraco));
  },
  onHabilidade: (h) => trocarHabilidade(h),
  onClimaForcado: () => cicloClima(),
  onRecord: () => gravarDados(),
  onCopy: () => copiarRegistro(),
  onApagarRelevo: () => apagarEdicoesRelevo(),
  onTrocarSemente: () => trocarSemente(),
  onModo: () => cicloModo(),
  onPainelDebug: () => togglePainelDebug(),
  onDebugGpu: () => toggleDebugGpu(),
});
/** R15: o bioma onde ela está dá o tom da barra. */
const tomDaBarra = criarTomDaBarra({
  bioma: () => {
    if (!corpo || !mapaJanela) return null;
    const l = localDe(corpo.pos);
    return biomaNaJanela(mapaJanela, l.x, l.y);
  },
});
/** E1: vida e necessidades; a morte guarda as edições e recomeça na origem da semente. */
const sobrevivencia = criarSobrevivencia({
  sPorDia: calendarioJson.escala.segundos_reais_por_dia,
  antesDoRecomeco: () => {
    if (donoDoSave.perdeu()) return false;
    salvarEdicoesRelevo();
    return true;
  },
  // E2: comer perto do lobo (cena) e beber na beira (mapa).
  procurarComida: (alcance, alto, aceita, em) => {
    const r = world?.wolf.root.position;
    if (!r || !tempo) return null;
    const fr = fracaoDoAno(tempo.estado());
    if (!em) return procurarComida(r.x, r.y + world!.wolf.foot, r.z, fr, alcance, alto, aceita);
    // E3d: exatamente o fruto marcado (achado no ponto da marca), se estiver ao alcance dela.
    const a = procurarComida(em.x, r.y + world!.wolf.foot, em.z, fr, 0.08, alto, aceita);
    return a && Math.hypot(a.x - r.x, a.z - r.z) <= alcance ? a : null;
  },
  // E3b: a comida marcada, a posição, a copa mais perto e a ida sozinha.
  comidaMarcada: () => (comidaMarcada && corpo?.marcaId === comidaMarcada.id ? comidaMarcada : null),
  posicao: () => (corpo ? paraCena(corpo.pos) : null),
  procurarAbrigo: (raio, copaMin) => procurarCopa(raio, copaMin),
  irPara: (x, z) => {
    if (!corpo || !mundo) return false;
    const r = moverPara([simDeMundo(x, z)]);
    return !r.startsWith('recusado') && corpo.emRota();
  },
  cancelarRota: () => {
    corpo?.cancelarRota();
  },
  emRota: () => !!corpo && corpo.emRota(),
  naBeira: (raio) => !!corpo && naBeira(profundidadeAguaEm, origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX, raio),
  noSeco: () => !!corpo && profundidadeAguaEm(origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX) < 0.05,
  aoDesligar: () => refazerFrutos(),
  // E3: ar (estação, hora, clima), lugar (GL1), chuva, copa, água e luz.
  ambiente: () => {
    if (!corpo || !world || !tempo || !climaAgora || !mapaJanela) return null;
    const { x, z } = paraCena(corpo.pos);
    const r = world.wolf.root.position;
    return {
      arC: climaAgora.temperatura, lugarC: temperaturaSobre(x, z, mapaJanela.semente, alturaChaoEm({ x, z })), chuva: climaAgora.chuva,
      copa: abrigoEm(r.x, r.z), aguaProf: correSobreAgua() || corpo.saltoDePedra() ? 0 : profundidadeAguaDela(x, z),
      toca: false, luzSolar: tempo.estado().luzSolar,
      mata: amostraChaoVento(r.x, r.z)?.mata ?? 0, // E5b: a mata abriga da chuva
    };
  },
  aoMorrer: () => {
    procuraLugar.parar();
    if (!donoDoSave.perdeu()) apagarVidaGuardada();
    // Recarregar com a tela de morte à vista já recomeça na origem da semente.
    history.replaceState(null, '', urlDoRecomeco(location.href));
  },
  aoCancelarRecomeco: () => atualizarUrl(),
  voltarAVidaGuardada: () => {
    vidaEmEspera &&= haVidaGuardada();
    if (!vidaEmEspera) return false;
    location.reload();
    return true;
  },
});
/** E5c: a vida que voltou neste boot (relógio e posição, em `iniciarSistemas`/`bootJanela`). */
let vidaGuardada: VidaSalva | null = null;
/** Entrou com a SOBREVIVÊNCIA desligada: a vida guardada, se há, espera intacta por ela. */
let vidaEmEspera = false;
/** Toma a posse do save e lê a vida: ao entrar no mundo, depois da abertura (outra aba pode ter jogado enquanto isso). */
function abrirVidaGuardada(): void {
  if (ENSAIO) return;
  donoDoSave.assumir();
  vidaEmEspera = !sobrevivencia.ligada();
  if (vidaEmEspera) return;
  vidaGuardada = lerVidaGuardada();
  if (vidaGuardada) sobrevivencia.restaurarVida(vidaGuardada.sobrevivencia);
}

/**
 * ESTILO VISUAL (adaptação E1–E8, `docs/guias/arte.md#o-visual-do-jogo`): os números de
 * `dados/estilo.json`.
 */
const ESTILO = lerEstilo(estiloJson);
pipeline.configurarEstilo(ESTILO.pos);
pipeline.configurarAtmosfera(ESTILO.atmosfera);
/** As cores dos feixes já lineares (o quadro só copia). */
const CORES_FEIXES = {
  dia: new THREE.Color(ESTILO.atmosfera.feixesCor),
  manha: new THREE.Color(ESTILO.atmosfera.feixesCorManha),
  tarde: new THREE.Color(ESTILO.atmosfera.feixesCorTarde),
};

/**
 * PERFIL DE QUALIDADE (`qualidade.ts`): ALTA, fora do menu (o menu só tem o
 * MODO); `?qualidade=media|baixa` na URL para os testes; nada guardado o
 * escolhe. Aplicado na partida;
 * o mapa de sombra e as partículas entram quando a cena existe.
 */
const qualidade: NomeQualidade = qualidadeInicial(location.search);
/** O `dpr` do perfil atual, com o lado menor do desenho travado em 720 px (2026-12-16). */
function dprDoPerfil(): number {
  return dprTravado(PERFIS[qualidade].dpr, window.innerWidth, window.innerHeight);
}
pipeline.dpr = dprDoPerfil();
pipeline.setQualidade(PERFIS[qualidade].feixes, PERFIS[qualidade].tiltShift, PERFIS[qualidade].fxaa);
ligarFundoAgua(pipeline.fundoAgua);
configurarQualidadeAgua(PERFIS[qualidade].refracaoAgua, PERFIS[qualidade].causticas, PERFIS[qualidade].reflexoAgua, PERFIS[qualidade].fluidezAgua);
// Um programa extra só no boot, em qualquer perfil: voltar para ALTA não compila nada.
pipeline.aquecer();
// Opção de imagem (Normal / Pixel 1/3): fora do menu desde o MODO (2026-12-16);
// começa Normal. Os testes trocam por `__GALAPAGO__.imagem.aplicar`.
const modoImagem = new ModoImagem(pipeline, rig.focus);
modoImagem.aplicar('normal', dprDoPerfil());
// ESTILO2 (docs/guias/render.md#opção-de-imagem): xBR e pintura. `?estilo2=` vence o MODO;
// sem ele, o MODO ARTÍSTICO usa a pintura e o NATURAL o quadro de sempre.
const estilo2 = new Estilo2(pipeline, rig.focus);
// AC21: no ensaio o modo é o padrão (nem a URL nem o guardado do jogador).
let modo: NomeModo = ENSAIO ? modoInicial('', null) : modoInicial(location.search, lerPreferencia(CHAVE_MODO));
function aplicarModo(): void {
  if (ESTILO2_INICIAL === null) estilo2.usar(modo === 'artistico' ? 'pintura' : 'normal');
  // A pintura e o Pixel são presos à grade da câmera ortográfica.
  CAMERA_PROXIMA.cabe = modo !== 'artistico' && ESTILO2_INICIAL === null;
  hud.setModo(ROTULO_MODO[modo]);
}
if (ESTILO2_INICIAL !== null) estilo2.usar(ESTILO2_INICIAL);
aplicarModo();
// T3: a copa de ramos só nas qualidades alta e média (antes da flora nascer).
definirFolhagemT3(PERFIS[qualidade].folhagemT3);
/** RV-D: medidor de FPS para o aparelho (`?perf=1`); desligado é `null` e não custa nada. */
// AC21: no ensaio o medidor só vem da URL do ensaio (que não o pede), nunca do guardado.
const perf = perfPedido(ENSAIO ? '' : location.search, lerEscolhaDoJogador, (k, v) => {
  if (v === null) apagarPreferencia(k);
  else gravarPreferencia(k, v);
})
  ? new MedidorPerf({ pipeline, qualidade: () => qualidade, reaplicarQualidade: () => aplicarQualidade() })
  : null;

let world: World | null = null;
let cenaJanela: CenaJanela | null = null;
let mundo: Mundo | null = null;
let gerente: GerenciadorJanela | null = null;
let mapaJanela: MapaGerado | null = null;
/**
 * T6 — SELOS DO RELEVO (cratera/aterro), em coordenadas de mundo e na ordem em
 * que foram feitos. Só cresce durante a partida; vão para o save no aparelho
 * (`localStorage`, uma chave por semente) e entram em todo campo de janela.
 */
let edicoesRelevo: EdicaoRelevo[] = [];

/**
 * STREAMING DA JANELA (pré-construção, shift pendente, troca e fallback
 * síncrono): a coordenação mora em `coordenador_fila.ts` (o comum em
 * `streaming_comum.ts`), com relógio, Worker, cena e efeitos injetados (e
 * testada em Node). O `main` só a liga no boot e a chama no laço.
 */
let coordenador: CoordenadorStreaming | null = null;
/**
 * Canto de MUNDO da janela: o `main` soma isto às posições locais (px) da
 * `Mundo`: a origem do `GerenciadorJanela`, que muda a cada deslocamento. O
 * valor inicial (canto do mapa NATUREZA) só vale até o boot da janela.
 */
let origemMundo: Vec2 = { x: X0, y: Z0 };
let corpo: Corpo | null = null;
let alvos: Alvo[] = [];
let gestos: Gestos | null = null;
/** WASD/Espaço/Shift no computador (`sim/teclado.ts`). */
let teclado: ControleTeclado | null = null;
let overlays: Overlays | null = null;
let vento: Vento | null = null;
/** V1/B16: a passada do animal na vegetação alta (abre e volta). */
const passagem = new Passagem();
/** P1: pegadas na lama (regra em `sim/pegadas`), a passada do lobo e o desenho. */
const pegadas = new Pegadas();
/** L14: a reserva sem esqueleto; com ele, o toque é o do leitor das patas (`toqueDoLeitor`). */
const passadaLobo = new Passada();
const amostrasPatas: AmostraPata[] = [];
/** L17: a margem da grama por área de 32 u, para `__GALAPAGO__.gramaEm` (captura) e o cenário vivo (R10). */
const gramaCaptura = new Map<string, CrescerDaGrama>();
/** A margem da grama da área de 32 u do ponto. */
function margemDaGramaEm(x: number, z: number): CrescerDaGrama {
  const x0 = Math.floor(x / 32) * 32, z0 = Math.floor(z / 32) * 32;
  const semente = mapaJanela?.semente ?? gerente?.semente ?? 42;
  const chave = `${semente}:${x0}:${z0}`;
  let area = gramaCaptura.get(chave);
  if (!area) {
    // A área lê do mundo só os pontos da grade que as consultas usam (a área inteira custa dezenas de ms).
    area = crescerDaGramaNaArea(x0, z0, 32, 32, semente);
    if (gramaCaptura.size > 256) gramaCaptura.clear();
    gramaCaptura.set(chave, area);
  }
  return area;
}
/** L17: o fator de crescer da grama no ponto (o capim da beira e a grama alta; abaixo de 0,45 não nasce). */
const crescerDaGramaEm = (x: number, z: number): number => margemDaGramaEm(x, z).crescer(x, z);
/** As patas que pousaram neste quadro (lidas logo depois do mixer, em `syncViews`). */
let pousosLobo: PataNoChao[] = [];
let pegadasView: PegadasView | null = null;
aoVoltarContexto(pipeline.renderer, () => pegadasView?.repintar());
let agua: Agua | null = null;
let aguaAcc = 0;
let passoChuva = 0;
let superficie: Superficie | null = null;
let superficieAcc = 0;
let superficieReal = 0;
/**
 * FOGO de grade (P27, 2026-12-04): a grade da janela, o desenho de teste e o
 * estado das habilidades de TESTE (corrida → rastro de fogo, pulo → vento).
 */
let fogo: Fogo | null = null;
/**
 * L4: o mapa da janela de que o `fogo` é. O fogo troca NO quadro da troca
 * (`trocarJanela`): o quadro lê a grade pelo índice local junto com a `Agua`
 * e a `Mundo` novas, então não pode esperar as copas (`definirCopas`, que o
 * coordenador pode chamar um quadro depois).
 */
let fogoDoMapa: MapaGerado | null = null;
let fogoView: FogoView | null = null;
let chuvaRecente = 0;
const rngRaio = new Rng(0x5eed1234);
/**
 * E2b — HABILIDADES POR GESTO (conceito "Toque, marca e habilidades",
 * 2026-12-17): tiro = fogo, segurar parado = cratera, correr = água, bote =
 * vento. Cada uma liga e desliga no SELETOR de ⚙ (todas ligadas por padrão);
 * todas gastam fome. O raio da tempestade seca continua: é do ambiente.
 */
let habilidades: Seletor = seletorInicial(lerEscolhaDoJogador, false);
/**
 * Rajada do bote (habilidade VENTO): força, raio e duração das fontes. A força
 * é 2× a de um vendaval (E2b): o clima VENTANIA multiplica o campo por 2,0 e
 * a rajada do campo base tem força 0,55, então o vendaval é ≈ 1,1 e o bote
 * sopra a 2,2 (antes 1,1, "fraco demais").
 */
const PULO_VENTO = { fontes: 6, anel: 1.2, forca: 2.2, raio: 2.6, duracao: 1.6 };
/** E2b: folga do dedo para acertar um tocável (px da sim; 32 px = 1 m). */
const FOLGA_TOQUE_PX = 26;
/** E2b: a comida marcada (ponto de mundo, m) — não é alvo do corpo, só marca. E3b: com a espécie. */
let comidaMarcada: { id: string; x: number; z: number; especie: string } | null = null;
/** E3b: a espécie de cada comida tocável do último retrato (id → espécie). */
const especieDaComida = new Map<string, string>();
/**
 * E3b: a copa mais perto (m, mundo) com cobertura a partir de `copaMin`, até
 * `raio` m, em anéis a partir da criatura (o lugar dela primeiro).
 */
function procurarCopa(raio: number, copaMin: number): { x: number; z: number } | null {
  if (!corpo || !particulas) return null;
  const c = paraCena(corpo.pos);
  const cobre = (x: number, z: number): boolean => abrigoEm(x, z) >= copaMin;
  return cobre(c.x, c.z) ? c : procurarPerto(raio, cobre);
}
/** O ponto mais perto (m, mundo) que passa em `ok`, em anéis até `raio` m. */
function procurarPerto(raio: number, ok: (x: number, z: number) => boolean): { x: number; z: number } | null {
  if (!corpo) return null;
  const c = paraCena(corpo.pos);
  for (let r = 1.5; r <= raio; r += 1.5) {
    const n = Math.max(8, Math.round(r * 3));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (ok(x, z)) return { x, z };
    }
  }
  return null;
}
/** E4b-1: o raio de toque e de alvo de cada bicho (px da sim). */
const RAIO_BICHO: Record<Quem, number> = { presa: 8, carnivoro: 14, herbivoro: 18 };
/**
 * E2b: a presa e os caçadores como ALVOS do corpo (o tiro e o bote miram e
 * esbarram neles). A posição é a do quadro (px da sim); o esbarrão do tiro e
 * do bote empurra o caçador; a presa só é pega pelo bote (evento).
 */
const bichosAlvo: AlvoReativo[] = QUEM.map((quem) => ({
  pos: { x: 0, y: 0 },
  raio: RAIO_BICHO[quem],
  alvoVisivel: () => !!perigoView?.bicho(quem),
  empurrar: (dir: Vec2, forca: number) => {
    if (quem !== 'presa') perigoView?.esbarrao(quem, dir.x, dir.y, forca / PX);
  },
}));
const ID_BICHO = Object.fromEntries(QUEM.map((q, i) => [q, `reativo:${i}`])) as Record<Quem, string>;
let ultimoCarimbo: Vec2 | null = null;
/** Posição da criatura no quadro anterior: o rumo que o streaming prevê. */
const posAnterior: Vec2 = { x: 0, y: 0 };
/** Onde ela foi desenhada no quadro anterior (`Corpo.vista`): a velocidade da marcha que se vê. */
const vistaAnterior: Vec2 = { x: 0, y: 0 };
/** Velocidade da marcha suavizada (px/s). */
let velMarcha = 0;
let pathView: PathView | null = null;
let last = performance.now();
let acc = 0;
let time = 0;
let tracoStarted = false;
/** Quadro (ms) depois do qual o gesto não é decidido na hora: o dedo que subiu ou desceu pode estar na fila. */
const ENGASGO_MS = 100;
/** O gesto de um quadro lento, decidido depois da fila: os eventos do dedo que esperavam chegam antes. */
function decidirDepoisDaFila(): void {
  window.setTimeout(() => {
    if (gestos && !sobrevivencia.pausado()) processar(gestos.tick(nowMs()));
  }, 0);
}
let gestoPontosMundo: Vec2[] = [];
let gestoIndice = 0;
let gestoCorpoInicio: Vec2 = v2(0, 0);
/**
 * FPS REAL (2026-12-02) do HUD, do painel e do relatório: vem da
 * `metrica` (intervalo bruto do quadro, ANTES do grampo de 0,1 s do `dt`).
 * Antes era medido com o `dt` grampeado, e um engasgo de 1 s contava 0,1 s.
 */
let lastFps = 60;
/**
 * Intervalos reais dos quadros: FPS da janela de 0,4 s, p95/p99/máximo dos
 * últimos 10 s. O primeiro quadro do laço (que traz o tempo do boot) não entra.
 */
const metrica = new MetricaQuadros();
metrica.ignorarProximo();

/**
 * PAINEL DE DIAGNÓSTICO (`?debug=1`) — números na tela, sem console no celular.
 *
 * Existe para separar três causas de FPS caindo que se parecem (2026-11-30):
 * - `geo`/`tex`/`prog` SUBINDO a cada shift → vazamento de recurso;
 * - `tri` SUBINDO conforme o bioma → densidade da janela (floresta/serra);
 * - tudo estável e o fps caindo → térmica do aparelho.
 *
 * `shift` é o ms do último `atualizarJanela`, `n` quantos shifts já houve e
 * `pref` a fase da pré-construção (`—` quando não há). `traco perdidos` conta os
 * pontos que o teto do traço rejeitou — é o número para calibrar o limite no
 * aparelho. Os números do streaming (`shift`, `n`, `pref`, e no relatório
 * `adiamentos`/`pendente`) vêm do `coordenador`.
 */
let painelDebug: HTMLPreElement | null = null;
let pontosPerdidos = 0;
/** O que a última troca de janela herdou da anterior (B1), para o relatório. */
let ultimaHeranca: Herdado | null = null;

/** Últimos shifts fechados, para o relatório de teste (`GALAPAGO_JANELA`). */
const shiftLog: Array<Record<string, unknown>> = [];
const MAX_LOG = 12;

/** Bundle que está rodando (`index-xxxx.js`): identifica a build testada. */
const BUILD = (() => {
  const src = document.querySelector('script[type="module"]')?.getAttribute('src') ?? '';
  return src.split('/').pop() || 'dev';
})();

/**
 * Quadros reais em volta de cada troca (preparo e pós-troca): o `ms` do shift
 * é só CPU do `atualizarJanela`; o engasgo do primeiro desenho fica aqui.
 */
const medidorStreaming = new MedidorStreaming();
/** O quadro da volta do segundo plano não vira "quadro lento" (era o de 29 s). */
let ignorarQuadroLento = false;

/**
 * REGISTRO DETALHADO (2026-12-15): fases do quadro,
 * envios à GPU, histograma, quadros lentos com causa, janelas de troca e
 * série de 10 s (`registro_desempenho.ts`). Sempre ligado e sem alocar por
 * quadro; só entra no JSON do GRAVAR DADOS / COPIAR REGISTRO e numa linha do
 * painel.
 */
const desempenho = new RegistroDesempenho(() => performance.now());
desempenho.ignorarProximo();
/** Envios à GPU, buffers/texturas criados e programas ligados (invólucros no contexto). */
const contadorGl = ContadorGl.instalar(pipeline.renderer.getContext());
/** O que o quadro passa ao fechar (reaproveitado: nada de objeto por quadro). */
const contadoresQuadro: ContadoresQuadro = { envios: 0, bytes: 0, programas: 0, buffers: 0, texturas: 0 };
const amostraSerie: AmostraSerie = {
  fps: 0, p95: 0, heapMb: 0, geometrias: 0, texturas: 0, programas: 0, chunks: 0, triangulos: 0, chamadas: 0, x: 0, z: 0, lugar: 0, zoom: 0,
};
/** Long tasks (> 50 ms) que o navegador viu, quando a API existe (Chrome). */
let longtaskSuportada = false;
try {
  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) desempenho.longtask(e.startTime, e.duration);
    }).observe({ type: 'longtask' });
    longtaskSuportada = true;
  }
} catch {
  longtaskSuportada = false;
}
// Lote 8: o quadro longo (> 50 ms) com as partes dele — scripts, estilo e
// pintura —, para separar trabalho do jogo de espera do navegador/GPU.
try {
  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) {
    new PerformanceObserver((lista) => {
      for (const e of lista.getEntries()) desempenho.loaf(resumirLoaf(e));
    }).observe({ type: 'long-animation-frame', buffered: true });
  }
} catch {
  // Sem a API (fora do Chrome): o registro só não tem a lista.
}

type EntradaLoaf = PerformanceEntry & {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  scripts?: Array<{ invoker?: string; invokerType?: string; duration: number; sourceFunctionName?: string }>;
};
/** Um `long-animation-frame` no formato do registro (aloca: só em quadro > 50 ms). */
function resumirLoaf(bruta: PerformanceEntry): ResumoLoaf {
  const e = bruta as EntradaLoaf;
  let maior: NonNullable<EntradaLoaf['scripts']>[number] | null = null;
  let soma = 0;
  for (const s of e.scripts ?? []) {
    soma += s.duration;
    if (!maior || s.duration > maior.duration) maior = s;
  }
  const rel = (t: number | undefined): number => (t && t > 0 ? arred(t - e.startTime) : -1);
  return {
    t: e.startTime,
    ms: e.duration,
    bloqueio_ms: arred(e.blockingDuration ?? 0),
    render_em: rel(e.renderStart),
    estilo_em: rel(e.styleAndLayoutStart),
    script: maior
      ? {
          invocador: String(maior.invoker ?? '').slice(-60),
          tipo: String(maior.invokerType ?? ''),
          ms: arred(maior.duration),
          funcao: String(maior.sourceFunctionName ?? '').slice(0, 40),
        }
      : null,
    scripts_ms: arred(soma),
  };
}

/**
 * Canário de coleta: um objeto vazio registrado num `FinalizationRegistry`;
 * quando uma coleta GRANDE o recolhe, conta e registra outro (um objeto por
 * coleta, nada por quadro). No celular o `performance.memory` é quantizado e
 * quase parado, então é este o sinal de coleta nos quadros lentos.
 */
if (typeof FinalizationRegistry !== 'undefined') {
  const canario = new FinalizationRegistry<number>(() => {
    desempenho.coletaGc();
    canario.register({}, 0);
  });
  canario.register({}, 0);
  desempenho.gcSuportado = true;
}
/** Isolada (COOP/COEP), o Chrome dá o heap preciso; o GitHub Pages não isola. */
desempenho.heapIsolado = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated === true;

type MemoriaJs = { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } };
/**
 * Heap JS em MB (`performance.memory`, só no Chrome; NaN sem). Cada acesso
 * cria um `MemoryInfo`: lido a cada 1 s, no quadro lento e na série, nunca
 * por quadro. Sem isolamento cross-origin nem `--enable-precise-memory-info`
 * (o celular) o valor vem em faixas e fica em cache por ~20 min: não mostra
 * coleta; o `dispositivo.heap` diz `quantizado` e os quadros lentos o omitem.
 */
function heapMb(): number {
  const m = (performance as unknown as MemoriaJs).memory;
  return m ? m.usedJSHeapSize / 1048576 : Number.NaN;
}

/**
 * Tempo de GPU por passe no registro: o cronômetro do `?perf=1`, ou um próprio
 * quando a extensão existe (no Chrome do Android ela costuma faltar).
 */
function ligarGpuNoRegistro(): void {
  const gl = pipeline.renderer.getContext();
  if (!pipeline.cronometro && typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
    pipeline.cronometro = CronometroGpu.criar(gl);
  }
  const c = pipeline.cronometro;
  if (!c) return;
  c.aoQuadro = (sombra, cena, meio, final) => {
    desempenho.quadroGpu(performance.now(), sombra, cena, meio, final);
    mapaTestes?.quadroGpu(sombra + cena + meio + final);
  };
}
ligarGpuNoRegistro();

/** O aparelho (fixo, lido uma vez) para o registro. */
let dispositivoFixo: Record<string, unknown> | null = null;
/**
 * Lote 12: as capacidades do aparelho (`registro_desempenho`): o WebGL
 * colhido uma vez, o adaptador WebGPU pedido uma vez (promessa; `pendente`
 * até resolver), o ambiente da tela e o ritmo do rAF nos últimos 3 s.
 */
let capacidadesGl: Record<string, unknown> | null = null;
let capacidadesGpu: Record<string, unknown> | null | 'pendente' = 'pendente';
let pedidoWebgpu = false;
function pedirWebgpu(): void {
  if (pedidoWebgpu) return;
  pedidoWebgpu = true;
  void capacidadesWebgpu().then((r) => {
    capacidadesGpu = r;
  });
}
function capacidades(): Record<string, unknown> {
  pedirWebgpu();
  capacidadesGl ??= capacidadesWebgl(pipeline.renderer.getContext() as WebGL2RenderingContext);
  const nav = navigator as Navigator & { deviceMemory?: number };
  const gl = pipeline.renderer.getContext();
  return {
    webgl: capacidadesGl,
    webgpu: capacidadesGpu,
    ambiente: {
      dpr_tela: window.devicePixelRatio,
      dpr_jogo: pipeline.dpr,
      tela: [screen.width, screen.height],
      janela: [window.innerWidth, window.innerHeight],
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      orientacao: screen.orientation?.type ?? null,
      nucleos: navigator.hardwareConcurrency ?? null,
      memoria_gb: nav.deviceMemory ?? null,
      cross_origin_isolado: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated === true,
    },
    ritmo_raf: desempenho.ritmo(performance.now()),
  };
}

/** Lote 12: a caixa e o mapa da sombra em uso e a folga medida (`caixa_sombra`, `sombra_tela`). */
function estadoSombraRegistro(): Record<string, unknown> {
  const s = world?.sun.shadow;
  const c = estadoCacheSombra;
  return {
    caixa_u: [arred(ultimaCaixa.meiaX * 2, 2), arred(ultimaCaixa.meiaY * 2, 2)],
    mapa: s ? [s.mapSize.x, s.mapSize.y] : null,
    profundidade_bits: s?.map?.depthTexture ? (s.map.depthTexture.type === THREE.UnsignedShortType ? 16 : 24) : null,
    fragmento_vazio: OTIM.sombraFragmentoVazio,
    folga_caixa_u: Number.isFinite(c.folgaCaixa) ? arred(c.folgaCaixa, 2) : null,
    folga_caixa_min_u: Number.isFinite(c.folgaCaixaMin) ? arred(c.folgaCaixaMin, 2) : null,
    faixa_y_u: c.faixaYMax.map((v) => (Number.isFinite(v) ? arred(v, 1) : null)),
    // AC6b: por que o mapa guardado foi redesenhado.
    cache: { redesenhos: c.redesenhos, remendos: c.remendos, inteiros: c.inteiros, motivos: { ...c.motivos } },
  };
}

function dispositivo(): Record<string, unknown> {
  const gl = pipeline.renderer.getContext();
  if (!dispositivoFixo) {
    const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number; UNMASKED_VENDOR_WEBGL: number } | null;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const ua = navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').replace(/ ?\(KHTML, like Gecko\)/, '');
    dispositivoFixo = {
      gpu: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''),
      gpu_fabricante: String(gl.getParameter(info ? info.UNMASKED_VENDOR_WEBGL : gl.VENDOR) ?? ''),
      webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
      nucleos: navigator.hardwareConcurrency ?? null,
      memoria_gb: nav.deviceMemory ?? null,
      max_textura: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
      timer_gpu: pipeline.cronometro !== null,
      longtask: longtaskSuportada,
      coleta_gc: desempenho.gcSuportado,
      user_agent: ua.slice(0, 140),
    };
  }
  const t = performance.now();
  const iv = desempenho.intervalos(t);
  const tam = pipeline.getSize();
  const limite = (performance as unknown as MemoriaJs).memory?.jsHeapSizeLimit;
  return {
    ...dispositivoFixo,
    // `quantizado`: o Chrome sem isolamento nem `--enable-precise-memory-info`
    // (o celular) dá o heap em faixas, em cache por ~20 min; os quadros lentos
    // o omitem e o `heap_mb` da série só serve de ordem de grandeza.
    heap: Number.isFinite(heapMb()) ? (desempenho.heapPreciso ? 'preciso' : 'quantizado') : null,
    heap_mudancas: desempenho.mudancasHeap,
    cross_origin_isolado: desempenho.heapIsolado,
    dpr_tela: window.devicePixelRatio,
    dpr_render: pipeline.dpr,
    tela_css: [Math.round(tam.cssW), Math.round(tam.cssH)],
    buffer_desenho: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    alvo_cena: [tam.w, tam.h],
    ...(limite ? { heap_limite_mb: Math.round(limite / 1048576) } : {}),
    // Intervalo de quadro mediano dos últimos 10 s (~16,7 a 60 Hz, ~8,3 a 120 Hz) e o p5.
    vsync_ms: arred(iv.mediana, 2),
    intervalo_p5_ms: arred(iv.p5, 2),
  };
}

function registrarShift(dados: Record<string, unknown>): void {
  const registro: Record<string, unknown> = { t: Math.round(performance.now()), ...dados };
  if (dados.adiado !== true) {
    medidorStreaming.troca(registro);
    // As fases dos quadros de preparo e dos 30 pós-troca entram neste registro.
    desempenho.troca(registro, performance.now());
  }
  shiftLog.push(registro);
  if (shiftLog.length > MAX_LOG) shiftLog.shift();
}

const PARAMS_DEBUG = new URLSearchParams(location.search);
/** `?debug=1` abre o painel sempre; sem ele vale o botão das opções. */
function painelDebugPedido(): boolean {
  // AC21: no ensaio a preferência do jogador não liga o painel (só a URL, para as provas).
  return PARAMS_DEBUG.get('debug') === '1' || (!ENSAIO && lerPreferencia('galapago-debug') === '1');
}

function togglePainelDebug(): void {
  if (painelDebug) {
    painelDebug.remove();
    painelDebug = null;
    gravarPreferencia('galapago-debug', '0');
  } else {
    gravarPreferencia('galapago-debug', '1');
    criarPainelDebug(true);
    atualizarPainelDebug();
  }
  hud.setPainelDebug(painelDebug !== null);
  hud.setDebugGpu(sincronizarGpu, painelDebug !== null);
}

function toggleDebugGpu(): void {
  sincronizarGpu = !sincronizarGpu;
  gravarPreferencia('galapago-debug-gpu', sincronizarGpu ? '1' : '0');
  hud.setDebugGpu(sincronizarGpu, painelDebug !== null);
}

function criarPainelDebug(forcar = false): void {
  if (!forcar && !painelDebugPedido()) return;
  if (painelDebug) return;
  const el = document.createElement('pre');
  el.id = 'debug';
  el.style.cssText = [
    'position:fixed',
    'left:8px',
    'bottom:8px',
    'margin:0',
    'padding:6px 8px',
    'z-index:60',
    'font:11px/1.35 ui-monospace,monospace',
    'color:#fff',
    'background:rgba(0,0,0,.55)',
    'border-radius:6px',
    'white-space:pre',
    'pointer-events:none',
    'text-shadow:0 1px 2px #000',
  ].join(';');
  document.body.appendChild(el);
  painelDebug = el;
}

/** AC21: a configuração de teste em uso, para o resultado do MAPA DE TESTES (duas medidas só se comparam com a mesma). */
function configuracaoDeTeste(): Record<string, unknown> {
  return {
    qualidade,
    modo,
    painel_debug: !!painelDebug,
    esperar_gpu: sincronizarGpu,
    calib: !!painelCalib,
    sub_bosque: CHAO_MATA.fator,
    hud: { caminho_so_destino: ESTILO_CAMINHO.soDestino },
    // As escolhas visuais do jogador (HUD, caminho) que o ensaio deixou no padrão: chave → a dele.
    escolhas_ignoradas: { ...ESCOLHAS_IGNORADAS },
    testes: estadoDosTestes(),
  };
}

/** Linha do painel debug: o que o passe de sombra fez desde a abertura. */
function linhaSombra(): string {
  const c = estadoCacheSombra;
  const total = c.redesenhos + c.remendos + c.inteiros;
  const pct = (n: number): string => (total > 0 ? `${Math.round((100 * n) / total)}%` : '—');
  return `sombra guardada ${OTIM.cacheSombra ? 'on' : 'off'}  remendo ${pct(c.remendos)}  redesenho ${pct(c.redesenhos + c.inteiros)}  último ${c.ultimo}${c.ultimoMotivo ? `:${c.ultimoMotivo}` : ''}`;
}

/** Botões das opções refletem o estado inicial (link ou escolha guardada). */
function sincronizarBotoesDebug(): void {
  hud.setPainelDebug(painelDebug !== null);
  hud.setDebugGpu(sincronizarGpu, painelDebug !== null);
}

/** Trabalho por quadro e fps potencial (sem o teto da tela): ver `medidor_trabalho`. */
const medidorTrabalho = new MedidorTrabalho();
/** Espera da GPU na medição: `&gpu=1` ou o botão ESPERAR GPU; só age com o painel aberto. */
// AC21: no ensaio o ESPERAR GPU guardado pelo jogador não vale (mudaria o tempo do quadro).
let sincronizarGpu = PARAMS_DEBUG.get('gpu') === '1' || (!ENSAIO && lerPreferencia('galapago-debug-gpu') === '1');
const PIXEL_SYNC = new Uint8Array(4);
/** Espera a GPU acabar o que tem (lê 1 pixel); devolve quanto esperou (ms). */
function esperarGpu(): number {
  const t = performance.now(), gl = pipeline.renderer.getContext();
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL_SYNC);
  return performance.now() - t;
}
/** A amostra da GPU: `todoQuadro` é do MAPA DE TESTES (em rajada); `ms`, a última; `um`, a do desenho sozinho. */
const amostraGpu = { todoQuadro: false, ultima: 0, ms: 0, um: 0, vez: 0, comSombra: false };
/** O tempo de `n` desenhos seguidos da mesma cena até a GPU acabar; `sombra`: os desenhos a mais a refazem inteira. */
function rajadaGpu(n: number, sombra: boolean): number {
  const t = performance.now();
  for (let k = 0; k < n; k++) {
    if (sombra && k > 0) invalidarSombra('botao');
    pipeline.render(scene, rig.camera);
  }
  esperarGpu();
  return performance.now() - t;
}
/** O custo do quadro na GPU (`sim/potencial`): a longa e a de um só trocam de ordem a cada vez, depois de uma que a tira do relógio baixo. */
function amostrarEmRajada(): void {
  esperarGpu();
  rajadaGpu(2, false);
  // Dois a dois: um par sem refazer a sombra, o seguinte refazendo sempre (`gpuNaFracao`).
  const vez = amostraGpu.vez++, longaAntes = vez % 2 === 1;
  amostraGpu.comSombra = vez % 4 >= 2;
  const a = rajadaGpu(longaAntes ? RAJADA : 1, amostraGpu.comSombra), b = rajadaGpu(longaAntes ? 1 : RAJADA, amostraGpu.comSombra);
  amostraGpu.um = longaAntes ? b : a;
  amostraGpu.ms = custoDaRajada(amostraGpu.um, longaAntes ? a : b);
}
const AMOSTRA_GPU_MS = 5000;
/** TESTE DE GPU (MEDIÇÃO): o jogo parado, uma etapa do desenho desligada por vez (`teste_gpu_jogo`). */
const testeGpu = new TesteGpuJogo({
  pipeline,
  cena: scene,
  camera: () => rig.camera,
  sol: () => world?.sun ?? null,
  lobo: () => world?.wolf.root ?? null,
  perfil: () => PERFIS[qualidade],
  chegarPerto: (perspectiva) => {
    const altura = rig.height, ligada = CAMERA_PROXIMA.ligada;
    const por = (h: number, proxima: boolean): void => {
      CAMERA_PROXIMA.ligada = proxima;
      rig.setHeight(h);
      if (mapaJanela) rig.fecharNoVeu(origemMundo, LARGURA_JANELA);
      // O estilo do quadro lê a matriz da câmera antes do desenho.
      rig.camera.updateMatrixWorld();
    };
    por(ALTURA_CAMERA_MIN, perspectiva);
    return () => por(altura, ligada);
  },
  prepararQuadro: () => atualizarEstiloDoQuadro(),
  invalidarSombra,
  estavel: () =>
    (ENSAIO ? janelaPronta() : !coordenador?.pendente && (coordenador?.prefetch?.fase ?? 'pronto') === 'pronto') && !corpo?.emRota() && !corpo?.emInercia(),
  aoTerminar: () => {
    metrica.reiniciar();
    metrica.ignorarProximo();
    medidorStreaming.ignorarProximo();
    desempenho.ignorarProximo();
    ignorarQuadroLento = true;
  },
  dadosRegistro: () => ({ versao: VERSAO, build: BUILD, qualidade, modo, imagem: modoImagem.nome, buffer: pipeline.getSize(), dispositivo: dispositivo() }),
  semente: () => mapaJanela?.semente ?? gerente?.semente ?? 42,
  edicoes: () => edicoesRelevo,
});
/** AC21: o MAPA DE TESTES (só no mundo de ensaio, `?ensaio=1`). */
let mapaTestes: MapaTestes | null = null;
/** E5c: a gravação da vida (o MAPA DE TESTES grava antes de ir ao ensaio). */
let salvarVidaAgora: { gravar(): void } | null = null;
/** AC21: o save do jogador gravado agora (vida e edições), antes de ir ao ensaio. */
function gravarSaveAgora(): void {
  salvarEdicoesRelevo();
  salvarVidaAgora?.gravar();
}
/** AC21: o zoom do começo (o ensaio o repõe a cada estação). */
const ALTURA_ENSAIO = rig.height;
/**
 * AC21: liga o roteiro no mundo de ensaio — vida protegida, relógio a 1×, sem
 * câmera automática; o animal parado, sem autonomia, nas estações.
 */
function iniciarEnsaio(): void {
  sobrevivencia.proteger(true);
  tempo?.definirVelocidade(1);
  cameraAuto.ligada = false;
  const pontosSim = (pontos: [number, number][]): Vec2[] => {
    // A rota como um traço: um ponto por metro entre os pontos do trecho.
    if (!corpo) return [];
    const r: Vec2[] = [];
    let [ax, az] = [paraCena(corpo.pos).x, paraCena(corpo.pos).z];
    for (const [x, z] of pontos) {
      const n = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az)));
      for (let k = 1; k <= n; k++) r.push(simDeMundo(ax + ((x - ax) * k) / n, az + ((z - az) * k) / n));
      [ax, az] = [x, z];
    }
    return r;
  };
  const contexto: ContextoMapa = {
    pronto: () => !!corpo && !!mundo && !!tempo && !!clima && !!coordenador,
    janelaPronta,
    programasProntos: () => programasProntos(pipeline.renderer),
    posicao: () => (corpo ? paraCena(corpo.pos) : { x: Number.NaN, z: Number.NaN }),
    porEm: (x, z, yaw) => {
      if (!corpo || !mundo) return;
      corpo.porEm(simDeMundo(x, z));
      corpo.comandar({ acao: 'soltar_segurar' } as ComandoCorpo, mundo, alvos);
      corpo._autoEspera = 1e9;
      corpo.autonomia = 'parado';
      corpo.olhar = v2(0, -1);
      rig.yaw = yaw;
      rig.setHeight(ALTURA_ENSAIO);
    },
    momento: (c, chegando) => {
      porMomento(c, chegando, 1);
      rig.setHeight(c.zoom ?? ALTURA_ENSAIO);
      if (chegando && c.vagalumes && corpo) cenarioVivo?.chamar(localDe(corpo.pos).x, localDe(corpo.pos).y, mundoCena, true);
    },
    manter: (c) => {
      if (c.fogo && fogo && corpo && fogo.queimando() < FOGO_DO_ENSAIO) atearEmVolta(paraCena(corpo.pos));
    },
    cenaAgora: () => {
      const l = corpo ? localDe(corpo.pos) : null, s = l && superficie ? superficie.amostrar(l.x, l.y) : null, v2casas = (n: number): number => Number(n.toFixed(2));
      return {
        clima: climaAgora?.tipo ?? '?', chuva: v2casas(climaAgora?.chuva ?? 0), estacao: tempo?.estado().nomeEstacao ?? '?', hora: v2casas(tempo?.estado().hora ?? 0),
        zoom: v2casas(rig.height), umidade: s ? v2casas(s.umidade) : null, neve: s ? v2casas(s.neve) : null, cheia_m: v2casas(agua?.sobeCheia ?? 0),
        // Chunks fora da vista que a fila não pediu, e a janela seguinte em preparo (`janelaPronta`).
        faltam_chunks: faltaMontar(), preparo: coordenador?.prefetch?.fase ?? null,
        lua: v2casas(tempo?.estado().iluminacaoLua ?? 0),
        poca: corpo ? pocaPerto(paraCena(corpo.pos)) : false, queimando: fogo?.queimando() ?? 0,
        vagalumes: cenarioVivo ? [...cenarioVivo.sim.seres.values()].filter((b) => b.esp === 'vagalume').length : 0,
      };
    },
    sombraInteira: () => invalidarSombra('botao'),
    sombra: () => {
      const c = estadoCacheSombra, refeitas = c.redesenhos + c.inteiros;
      return { passes: refeitas + c.remendos, refeitas };
    },
    amostrarGpu: (liga) => {
      amostraGpu.todoQuadro = liga;
      if (!liga) amostraGpu.vez = 0;
      return amostraGpu;
    },
    custo: () => ({ chamadas: pipeline.getStats().calls, triangulos: pipeline.getStats().triangles }),
    trabalho: () => desempenho.maiorTrabalho(),
    correr: (pontos) => {
      const pts = pontosSim(pontos);
      if (!corpo || !mundo || !pts.length) return;
      moverPara(pts);
      corpo.comandar({ acao: 'segurar' } as ComandoCorpo, mundo, alvos);
    },
    pular: () => {
      if (corpo && mundo) corpo.comandar({ acao: 'pular' } as ComandoCorpo, mundo, alvos);
    },
    janela: () => (mapaJanela ? mapaJanela.origem.join(',') : ''),
    testeGpu,
    dadosRegistro: () => ({
      versao: VERSAO, build: BUILD, qualidade, dpr: pipeline.dpr, buffer: pipeline.getSize(), modo, imagem: modoImagem.nome,
      configuracao: configuracaoDeTeste(), dispositivo: dispositivo(),
    }),
    // O TESTE DE GPU e o mapa já vão no resultado: aqui, só o resto do registro.
    registro: () => ({ ...(JSON.parse(snapshot()) as Record<string, unknown>), teste_gpu: undefined, mapa_testes: undefined }),
  };
  if (revisao) ligarRevisao(contexto);
  else mapaTestes = new MapaTestes(contexto);
}
/** Horas do clima da cena que o chão já pegou: molha de todo e cobre de neve. */
const HORAS_DO_CHAO = 24;
/** A poça que a cena pede tem ao menos esta profundidade (m). */
const POCA_DA_CENA = 0.02;
/** Há água de poça, de verdade, a até 3 m? */
const pocaPerto = (l: { x: number; z: number }): boolean => [-3, -2, -1, 0, 1, 2, 3].some((dx) => [-3, -2, -1, 0, 1, 2, 3].some((dz) => profundidadeAguaEm(l.x + dx, l.z + dz) > POCA_DA_CENA));
/** Clima, relógio (na `velocidade`) e chão de uma cena do ensaio; `chegando`: a janela já é a dela (enche a poça). */
function porMomento(c: MomentoCena, chegando: boolean, velocidade: number): void {
  const op = opcoesClima.find((o) => o.id === c.clima);
  if (!op || !clima || !tempo || !superficie || !agua || !corpo) return;
  clima.forcar(op.estado, op.frioC);
  tempo.definirVelocidade(velocidade);
  tempo.pularPara({ estacao: c.mes ?? op.estacao, diaDaEstacao: c.dia ?? 14, hora: c.hora ?? op.hora });
  const e = tempo.estado(), copa = superficieDepoisDe(superficie, clima.atualizar(e), e.estacao, HORAS_DO_CHAO, folhagemJson);
  if (world) world.folhagem.uNeveCopa.value = copa;
  agua.cheia = agua.encharque = c.cheia ? 1 : 0;
  for (let k = 0; chegando && c.poca && k < 4 && !pocaPerto(paraCena(corpo.pos)); k++) choverAgora(1, 10);
  hud.setClimaForcado(op.rotulo);
  atualizarHudTempo();
}
/** O fogo do ensaio volta a ser aceso, em volta dela, quando sobram menos células queimando que isto. */
const FOGO_DO_ENSAIO = 24;
function atearEmVolta(l: { x: number; z: number }): void {
  if (!fogo || !mapaJanela) return;
  const amb = ambienteDoFogo(0), [ox, oz] = mapaJanela.origem;
  for (let k = 0; k < 24; k++) {
    // Em espiral, de 2 a 9 m: na tela em pé e deitada, sem queimar o chão dela.
    const a = k * 2.4, r = 2 + (7 * k) / 23;
    fogo.acender({ x: Math.floor(l.x + Math.cos(a) * r - ox), y: Math.floor(l.z + Math.sin(a) * r - oz) }, amb, agua ?? undefined);
  }
}
/** LC4: a REVISÃO no mundo de ensaio, com o que o contexto do mapa já sabe fazer. */
function ligarRevisao(m: ContextoMapa): void {
  const pose = (): Pose => ({ ...m.posicao(), olhar: corpo ? [corpo.olhar.x, corpo.olhar.y] : [0, -1], yaw: rig.yaw, altura: rig.height });
  revisao?.ligar({
    pronto: m.pronto,
    programasProntos: m.programasProntos,
    livre: () => procuraLugar.livre(),
    parar: () => procuraLugar.parar(),
    pose,
    porPose: (p) => {
      m.porEm(p.x, p.z, p.yaw);
      if (corpo) corpo.olhar = v2(...p.olhar);
      rig.setHeight(p.altura);
    },
    montanha: (nome) => {
      const parada = NOMES_DA_MONTANHA.find((q) => q === nome), l = parada && lugarDaMontanha(CONFIG_REVISAO.semente, parada);
      return l ? { ...pose(), x: l.x, z: l.z, olhar: [...l.olhar], yaw: yawAtrasDe(l.olhar) } : null;
    },
    serra: (nome) => {
      const parada = PARADAS_DA_SERRA.find((q) => q === nome), l = parada && lugarDaSerra(parada, CONFIG_REVISAO.semente, { x: 0, z: 0 });
      return l ? { ...pose(), x: l.x, z: l.z, olhar: [...l.olhar], yaw: yawAtrasDe(l.olhar) } : null;
    },
    mata: (nome) => {
      const parada = PARADAS_DA_MATA.find((q) => q === nome), l = parada && lugarDaMata(parada, CONFIG_REVISAO.semente, { x: 0, z: 0 });
      return l ? { ...pose(), x: l.x, z: l.z, olhar: [...l.olhar], yaw: yawAtrasDe(l.olhar) } : null;
    },
    momento: (c, chegando) => {
      // Relógio parado: a luz do ANTES é a do DEPOIS.
      porMomento(c, chegando, 0);
      const l = m.posicao();
      if (chegando && c.cratera && !edicoesRelevo.some((s) => Math.hypot(s.x - l.x, s.z - l.z) < 2 * DISTANCIA_SELO)) editarRelevo('cratera');
    },
    trocou: () => invalidarSombra('botao'),
  });
}
/**
 * No jogo normal, os botões do MAPA DE TESTES e, na volta do ensaio, a tela do último
 * resultado da aba (reabre em ⚙ enquanto a aba viver).
 */
function ligarMapaTestes(): void {
  const botoes = { mapaTestes: 'completo', mapaTestesRapido: 'rapido' } as const;
  for (const [id, versao] of Object.entries(botoes)) {
    const b = document.getElementById(id);
    if (b) b.hidden = ENSAIO;
    if (!ENSAIO) b?.addEventListener('click', () => irAoEnsaio(gravarSaveAgora, versao));
  }
  const r = ENSAIO ? undefined : resultadoGuardado()?.mapa_testes, ver = document.getElementById('mapaTestesResultado');
  if (!r || !ver) return;
  ver.hidden = false;
  ver.addEventListener('click', () => mostrarResultadoDoMapa(r));
  // Um resultado estranho não pode impedir o jogo de abrir.
  try {
    if (voltouDoEnsaio()) mostrarResultadoDoMapa(r);
  } catch (e) {
    console.error('MAPA DE TESTES: tela do resultado', e);
  }
}
ligarMapaTestes();
ligarBotaoRevisao(gravarSaveAgora, ENSAIO);
function linhaTrabalho(): string {
  const media = medidorTrabalho.mediaMs;
  const potencial = medidorTrabalho.fpsPotencial;
  if (media === null || potencial === null) return 'trabalho —';
  const fonte = sincronizarGpu && painelDebug ? 'cpu+gpu' : 'cpu';
  return `trabalho ${media.toFixed(1)} ms (max ${(medidorTrabalho.maximoMs ?? 0).toFixed(1)})  potencial ${Math.round(potencial)} fps [${fonte}]`;
}

/** As 4 fases mais caras do quadro nos últimos 10 s (média, ms). */
function linhaFases(): string {
  const caras = desempenho.maisCaras(performance.now(), 4);
  return `fases ${caras.map(([nome, ms]) => `${nome} ${ms.toFixed(1)}`).join('  ')}`;
}

function atualizarPainelDebug(): void {
  if (!painelDebug) return;
  const info = pipeline.renderer.info;
  const { calls, triangles } = pipeline.getStats();
  const tri =
    triangles >= 1e6 ? `${(triangles / 1e6).toFixed(2)}M` : `${Math.round(triangles / 1000)}k`;
  const quadro = metrica.resumo();
  painelDebug.textContent = [
    `versao ${VERSAO}  build ${BUILD}`,
    `fps ${lastFps.toFixed(1)}  tri ${tri}  calls ${calls}`,
    `quadro p95 ${quadro.p95.toFixed(1)}  p99 ${quadro.p99.toFixed(1)}  max ${quadro.maximo.toFixed(1)} ms`,
    linhaTrabalho(),
    linhaFases(),
    `geo ${info.memory.geometries}  tex ${info.memory.textures}  prog ${info.programs?.length ?? 0}`,
    linhaPainelStreaming(coordenador),
    `janela ${origemMundo.x},${origemMundo.y}  chunks ${cenaJanela?.chunksGuardados ?? 0}  traco perdidos ${pontosPerdidos}`,
    linhaSombra(),
    ...falhasDaCopa(),
  ].join('\n');
}
const cameraAuto = new CameraAuto(lerPreferencia('galapago-camera-auto') !== '0');
let tempo: Tempo | null = null;
let clima: Clima | null = null;
let climaAgora: EstadoClima | null = null;
/** R4: névoa do pântano onde a criatura está (0..1), suavizada no tempo real. */
let nevoaPantano = 0;
let climaForcado = 0;
let opcoesClima: OpcaoForcar[] = [];
let ceu: Ceu | null = null;
let particulas: Particulas | null = null;
/** Partículas sempre ligadas (decisão do operador, 2026-12-04). */
let modoParticulas: ModoParticulas = PERFIS[qualidade].particulas;
let velocidade = velocidadeValida(Number(lerPreferencia('galapago-velocidade') ?? '1'));
/** Sensibilidade do traço do dedo (slider em CONTROLE E CÂMERA, 2026-12-15). */
let sensTraco = sensibilidadeTraco(lerPreferencia('galapago-sens-traco'));

/** CAM1: os dedos no canvas — um dedo (gesto), pinça, giro de dois dedos e giro enquanto desenha (`sim/dois_dedos`). */
const dedos = new DoisDedos();
const giroDaBarra = new BarraGiro();
const dedosNoGiro = new DedosNoGiro();

function nowMs(): number {
  return performance.now();
}

/** Quando o dedo se mexeu de verdade (não quando a fila chegou a ele: com o quadro lento, um toque virava segurar). */
function quandoFoi(e: Event): number {
  const agora = nowMs(), atraso = agora - e.timeStamp;
  return atraso >= 0 && atraso <= 2000 ? e.timeStamp : agora;
}

function localDe(q: Vec2): Vec2 {
  return { x: origemMundo.x + q.x / PX, y: origemMundo.y + q.y / PX };
}

/** Ponto local (px da sim) no formato `{x, z}` das vistas de cena. */
function paraCena(q: Vec2): { x: number; z: number } {
  const l = localDe(q);
  return { x: l.x, z: l.y };
}

/**
 * Altura VISÍVEL do chão num ponto de MUNDO (T2 do relevo contínuo): a mesma
 * malha triangular que o terreno desenha, ou a superfície do mar onde o chão
 * está submerso (antes da janela existir, `GROUND_Y`). O lobo, o adversário, o
 * caminho, os marcadores e a câmera leem daqui — nada mais de nível × 0,4.
 */
function alturaChaoEm(l: { x: number; z: number }): number {
  if (!mapaJanela) return GROUND_Y;
  // L1.1: o teto do nível pula a água analítica onde ela fica sob o chão (mesmo número).
  return alturaVisivelPeloTeto(mapaJanela, l.x, l.z);
}

/** D-L4: as alturas do raio da câmera, sem objeto por amostra, e a memória do quadro anterior. */
const chaoDaCamera = (x: number, z: number): number => (mapaJanela ? alturaDoPonto(mapaJanela, x, z) : GROUND_Y);
/**
 * L1.1: as mesmas alturas separadas — o leito (grade) primeiro, a água
 * analítica só onde o teto do nível ainda pode subir a câmera.
 */
const alturasDaCamera = {
  chao: (x: number, z: number): number => (naoSeDesenha(x, z) ? SEM_CHAO : alturaDoLeito(mapaJanela!, x, z)),
  nivel: (x: number, z: number): number | null => aguaFixaEm(x, z, mapaJanela!.semente)?.nivel ?? null,
  teto: (x: number, z: number): number => (naoSeDesenha(x, z) ? SEM_CHAO : tetoAguaFixaEm(x, z, mapaJanela!.semente)),
};
/** MA4: na montanha o raio passa da beira da janela, e lá não há relevo desenhado que tape (nem altura barata). */
const SEM_CHAO = -1e6;
function naoSeDesenha(x: number, z: number): boolean {
  const [ox, oz] = mapaJanela!.origem;
  return x < ox || z < oz || x > ox + LARGURA_JANELA || z > oz + ALTURA_JANELA;
}

/** MA4: quanto (u) em volta dela se procura pedra que a tape, e a altura (u) a partir da qual tapa. */
const PEDRA_PERTO = 8;
const PEDRA_ALTA = 0.8;
let altasDaMontanha: { de: FormasDaMontanha; pedras: PedraAlta[] } | null = null;
/** As pedras altas perto do corpo (px locais): os matacões, que já são colisores, e as formações. */
function pedrasAltasPerto(pos: { x: number; y: number }): PedraAlta[] {
  const m = mapaJanela!, chao = alturasDaCamera.chao, out: PedraAlta[] = [];
  for (const c of colisoresDe(mundo!).perto(pos, pos, PEDRA_PERTO * PX)) {
    if (c.tipo !== 'pedra' || c.altura < PEDRA_ALTA) continue;
    const x = (c.a.x + c.b.x) / 2 / PX + origemMundo.x, z = (c.a.y + c.b.y) / 2 / PX + origemMundo.y, de = chao(x, z);
    out.push({ x, z, raio: c.raio / PX, de, ate: de + c.altura });
  }
  if (!m.montanha) return out;
  if (altasDaMontanha?.de !== m.montanha) {
    // Só as que a janela tem: o chão das outras teria de ser feito aqui, a frio, e travava a chegada por segundos.
    altasDaMontanha = { de: m.montanha, pedras: m.montanha.formacoes.filter((f) => !naoSeDesenha(f.x, f.z)).flatMap((f) => pedrasAltasDa(f, chao)) };
  }
  return out.concat(altasDaMontanha.pedras);
}
const pitchOclusao = new PitchSemOclusaoMemo();
/** MA4: o lobo por cima do relevo que o tapa. */
let silhueta: SilhuetaDoLobo | null = null;
const focoOclusao = { x: 0, y: 0, z: 0 };
/** As opções do raio pela distância da câmera; o mesmo objeto enquanto ela não muda (a memória do raio o compara). */
let semOclusao: OpcoesSemOclusao = SEM_OCLUSAO_MONTANHA;
function semOclusaoDaqui(): OpcoesSemOclusao {
  const distancia = rig.camera.olho;
  if (distancia === Infinity) return SEM_OCLUSAO_MONTANHA;
  if (semOclusao.distancia !== distancia) semOclusao = { ...SEM_OCLUSAO_MONTANHA, distancia };
  return semOclusao;
}
/** CÂMERA PRÓXIMA: quanto (radianos, ≤ 0) a vista já baixou para achar chão, e o ritmo (1/s). */
let desceNoVazio = 0;
const DESCE_RITMO = 1.2;

/** Célula da água de grade da janela no ponto de MUNDO (ou -1 fora). */
function indiceAguaEm(x: number, z: number): number {
  if (!agua || !mapaJanela) return -1;
  const c = { x: Math.floor(x - mapaJanela.origem[0]), y: Math.floor(z - mapaJanela.origem[1]) };
  return agua.dentro(c) ? agua.indice(c) : -1;
}

/**
 * Fluidez da água (A5), por quadro e só uniforms: anéis de chuva pela
 * precipitação do clima, rastro da criatura pela água onde ela está e anéis nas
 * rochas/troncos da margem mais perto dela (listas que a janela já tem).
 * A5b: o rastro vira epicentros fixos no mapa (`avancarRastroAgua`), no mesmo
 * relógio da água (`time`), e o contato parado usa os pés do modelo. MAIN-01: na
 * pausa o rastro e os respingos ficam na idade em que estavam (`atrasoRastro`).
 */
let historicoAgua = criarRastroAgua();
/** Segundos que o relógio da água andou com o jogo pausado: o rastro não os viveu. */
let atrasoRastro = 0;
let ultimosObstaculosAgua: readonly ObstaculoAgua[] = [];
let mapaDasBocas: MapaGerado | null = null;
const bocasPorChave = new Map<number, readonly BocaPluma[]>();

/** Memória de 1 entrada de `aguaFixaEm` (pura em x, z, semente): parado, o mesmo ponto não refaz a hidrografia. */
interface MemoAguaFixa { x: number; z: number; semente: number; r: ReturnType<typeof aguaFixaEm> }
const novoMemoAgua = (): MemoAguaFixa => ({ x: Number.NaN, z: Number.NaN, semente: Number.NaN, r: null });
function aguaFixaMemo(m: MemoAguaFixa, x: number, z: number, semente: number): ReturnType<typeof aguaFixaEm> {
  if (x !== m.x || z !== m.z || semente !== m.semente) {
    m.r = aguaFixaEm(x, z, semente);
    m.x = x; m.z = z; m.semente = semente;
  }
  return m.r;
}
const memoCorrente = novoMemoAgua();
/** As bocas de rio que o ponto pode pedir, guardadas por célula enquanto a janela é a mesma. */
function bocasPerto(x: number, z: number): readonly BocaPluma[] {
  if (mapaJanela !== mapaDasBocas) { bocasPorChave.clear(); mapaDasBocas = mapaJanela; }
  const cx = chaveBocas(x), cz = chaveBocas(z), chave = cx * 0x200000 + cz;
  let r = bocasPorChave.get(chave);
  if (!r) {
    const tBocas = performance.now(), semente = gerente?.semente ?? 42;
    // B39: a tabela do Worker (as mesmas bocas, na mesma ordem); fora dela,
    // a consulta aqui, que com as bacias frias custava ~90 ms num quadro.
    const tabela = mapaJanela ? bocasDoMapa.get(mapaJanela) : undefined;
    r = (tabela && bocasDaTabela(tabela, cx, cz, semente)) ?? bocasDaChave(cx, cz, semente);
    bocasPorChave.set(chave, r);
    desempenho.etapa(E.agua_bocas, performance.now() - tBocas);
  }
  return r;
}
/** Mesmo fluxo visual da lâmina fixa (pluma inclusa); grade viva como reserva. */
function correnteVisualEm(x: number, z: number): [number, number] {
  const semente = gerente?.semente ?? 42;
  const fixa = aguaFixaMemo(memoCorrente, x, z, semente);
  // O trecho que a cratera soltou corre como a grade, não como o rio do mapa.
  if (fixa && !trechoSolto(edicoesRelevo, x, z)) {
    const f = fluxoVisual(fixa, x, z, bocasPerto(x, z));
    return [f[0] * f[2], f[1] * f[2]];
  }
  const i = indiceAguaEm(x, z), f = i >= 0 ? agua?.fluxo[i] : null;
  if (!f || !agua) return [0, 0];
  // A7: a mesma correnteza que a lâmina da grade desenha (vazão ÷ profundidade).
  const g = fluxoVisualGrade(f.x, f.y, agua.agua[i]);
  return [g[0] * g[2], g[1] * g[2]];
}
// GLTFLoader sanitiza os pontos dos nomes originais FF.L / FFB.L para FFL / FFBL.
const OSSOS_PATAS = ['FFL', 'FFR', 'FFBL', 'FFBR'];
let patasLobo: THREE.Object3D[] | null = null;
let peitoLobo: THREE.Object3D | undefined;
const pataMundo = new THREE.Vector3();
const patasXZ = new Array<number>(8).fill(0);
const contatosPatas: ContatoRespingo[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, nivel: null, leito: 0 }));
const contatoCorpo: ContatoRespingo = { x: 0, y: 0, z: 0, nivel: null, leito: 0 };
/** L1.5: a memória da água fixa de cada contato (pata parada no mesmo ponto). */
const memosContato = new WeakMap<ContatoRespingo, MemoAguaFixa>();
/** Amostra a lâmina e o leito NO CONTATO; a célula central não prova pata na água.
 * Fixa: nível analítico da malha; trecho solto/poça: nível da grade viva. */
function superficieRespingo(c: ContatoRespingo): void {
  c.nivel = null;
  if (!mapaJanela || !agua) return;
  c.leito = alturaDoLeito(mapaJanela, c.x, c.z);
  const i = indiceAguaEm(c.x, c.z);
  if (i < 0) return;
  const vivo = !agua.rios.has(i) && agua.agua[i] > 0.015;
  // L1.5: sem lâmina viva, o nível fixo só vale acima de `leito + 0,015`; se
  // nem o teto dele (na mesma conta) passa disso, o contato é seco.
  if (!vivo && tetoAguaFixaEm(c.x, c.z, mapaJanela.semente) + agua.sobeCheia + FOLGA_LAMINA <= c.leito + 0.015) return;
  let memo = memosContato.get(c);
  if (!memo) memosContato.set(c, (memo = novoMemoAgua()));
  const fixa = aguaFixaMemo(memo, c.x, c.z, mapaJanela.semente);
  // Mesma máscara contínua que a malha usa para esconder a lâmina fixa nos selos.
  c.nivel = nivelContatoRespingo({
    // A7e: na cheia o rio/lago está `sobeCheia` acima do nível fixo.
    nivelFixo: fixa ? fixa.nivel + agua.sobeCheia + FOLGA_LAMINA : null,
    nivelVivo: vivo ? agua.chao[i] + agua.agua[i] + 0.004 : null,
    leito: c.leito, pesoAguaEditavel: edicoesRelevo.length ? pesoAguaEditavel(edicoesRelevo, c.x, c.z) : 0,
  });
}
/**
 * AC12: o que há no chão num ponto de MUNDO para o vento visível: a lâmina
 * (a altura visível acima do leito), os pesos de material da janela, a
 * umidade e a neve da superfície e a cobertura de copa. Só é chamado para os
 * candidatos que o vento já aceitou (na brisa calma, nunca); as peças no ar
 * leem só a altura (`alturaDoAr`).
 */
const amostraVento: AmostraChao = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, copa: 0 };
function amostraChaoVento(x: number, z: number): AmostraChao | null {
  const m = mapaJanela;
  if (!m) return null;
  const lx = Math.floor(x - m.origem[0]);
  const lz = Math.floor(z - m.origem[1]);
  if (lx < 0 || lz < 0 || lx >= m.largura || lz >= m.altura) return null;
  const a = amostraVento;
  const visivel = alturaDoPonto(m, x, z);
  a.agua = visivel > alturaDoLeito(m, x, z) + 0.02;
  a.y = visivel;
  a.terra = m.pesos[indicePesoJanela(lx, lz, 0)] ?? 0;
  a.rocha = m.pesos[indicePesoJanela(lx, lz, 1)] ?? 0;
  a.mata = m.pesos[indicePesoJanela(lx, lz, 2)] ?? 0;
  a.campo = m.pesos[indicePesoJanela(lx, lz, 3)] ?? 0;
  const s = superficie?.amostrar(x, z);
  a.umidade = s?.umidade ?? 0;
  a.neve = s?.neve ?? 0;
  a.copa = particulas?.mataEm(x, z) ?? 0;
  // O fundo da cratera é terra revolvida (o chão do chunk usa a mesma conta);
  // os pesos da janela não mudam com a edição.
  if (edicoesRelevo.length) {
    const t = terraDeCratera(craterasAtuais(edicoesRelevo), x, z);
    if (t > 0) {
      a.terra = Math.max(a.terra, t);
      a.campo *= 1 - t;
      a.mata *= 1 - t;
    }
  }
  return a;
}
/** As crateras da sessão para as consultas por ponto (vento visível, som, flores). */
const craterasAtuais = criarCraterasMemo();

/** R22: só a altura do que se vê sob o que anda no ar (cada folha a relê no caminho); `null` fora da janela. */
function alturaDoAr(x: number, z: number): number | null {
  const m = mapaJanela;
  if (!m || x < m.origem[0] || z < m.origem[1] || x >= m.origem[0] + m.largura || z >= m.origem[1] + m.altura) return null;
  return alturaVisivelPeloTeto(m, x, z);
}

/** AC12, R22: um passo do vento visível com os MESMOS dados que a grama (bandas, fundo, sopro). */
function passoVentoVisivel(dt: number, aqui: Vec2, posicaoEstacao: number): void {
  if (!world?.grama) return;
  const g = world.grama.uniforms;
  const ventoAqui = { bandas: g.uRajadas.value as Float32Array, base: g.uVentoBase.value as number,
    dirX: world.wind.dir.value.x, dirZ: world.wind.dir.value.y, sopro: g.uSopro.value as Float32Array };
  const orcamento = qualidade === 'baixa' ? 0.5 : 1;
  ventoVisivel.simulacao.atualizar({ dt, focoX: aqui.x, focoZ: aqui.y, vento: ventoAqui, orcamento }, amostraChaoVento);
  const foco = rig.focus;
  arVento.veus.atualizar(dt, foco, ventoAqui, alturaDoAr, orcamento);
  arVento.anel.atualizar({ dt, sopro: ventoAqui.sopro, orcamento, peca: (x, z, s) => arVento.soltas.pecaDoRolo(x, z, s, lugarDaPeca(x, z, ESTILO.chao, amostraChaoVento(x, z)?.umidade ?? 0, folhasDoChaoAgora().ate, world!.grama?.quenteEm(x, z))) }, amostraChaoVento, alturaDoAr);
  if (particulas) arVento.soltas.atualizar({ dt, foco, vento: ventoAqui, posicaoEstacao, orcamento, ...particulas.folhasAgora }, amostraChaoVento, alturaDoAr);
}

/**
 * L1.13b: os ossos do lobo já têm a matriz de mundo do quadro quando o leitor
 * das patas leu o modelo depois do mixer (`root.updateMatrixWorld(true)`) e a
 * trava refez as pernas que mexeu; nada mais mexe no lobo até a fluidez.
 */
let ossosFrescos = false;
function posicaoDoOsso(o: THREE.Object3D, alvo: THREE.Vector3): THREE.Vector3 {
  // `getWorldPosition` refaria a cadeia de ancestrais com as mesmas matrizes.
  return ossosFrescos ? alvo.setFromMatrixPosition(o.matrixWorld) : o.getWorldPosition(alvo);
}
/** Pés do lobo após o mixer, em mundo; os mesmos x/z continuam no rastro A5b. */
function patasDoLobo(): number[] | undefined {
  if (!world) return undefined;
  patasLobo ??= OSSOS_PATAS.map((n) => world!.wolf.root.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
  if (patasLobo.length !== 4) return undefined;
  for (let i = 0; i < 4; i++) {
    posicaoDoOsso(patasLobo[i], pataMundo);
    patasXZ[i * 2] = pataMundo.x; patasXZ[i * 2 + 1] = pataMundo.z;
    const c = contatosPatas[i];
    c.x = pataMundo.x; c.y = pataMundo.y; c.z = pataMundo.z;
    superficieRespingo(c);
  }
  return patasXZ;
}
/** N1: os obstáculos mais perto, refeitos só quando a lista, o ponto ou o perfil mudam. */
const memoPerto = { lista: null as readonly ObstaculoNoCorte[] | null, x: Number.NaN, z: Number.NaN, n: -1, r: [] as ObstaculoNoCorte[] };
function obstaculosDoQuadro(lista: ObstaculoNoCorte[], x: number, z: number, n: number): ObstaculoNoCorte[] {
  const m = memoPerto;
  if (m.lista !== lista || m.x !== x || m.z !== z || m.n !== n) {
    m.r = obstaculosMaisPerto(lista, x, z, n);
    m.lista = lista; m.x = x; m.z = z; m.n = n;
  }
  return m.r;
}
const VOLUME_LIDO = lerVolume(VOLUME);
/** Quanto a lâmina d'água desenhada no ponto de mundo está acima do nível fixo dela. */
function aguaDesenhadaSobe(x: number, z: number): number {
  const s = superficie?.amostrar(x, z);
  return (agua?.sobeCheia ?? 0) + FOLGA_LAMINA + (s ? aguaSobeNaLama(s.umidade, s.neve, VOLUME_LIDO) : 0);
}
/** Os obstáculos que a água corta agora, guardados para o memo de `obstaculosDoQuadro` (que compara a lista). */
const memoNoCorte = { lista: null as readonly ObstaculoAgua[] | null, passo: 0, r: [] as ObstaculoNoCorte[] };
function obstaculosDoRastro(lista: readonly ObstaculoAgua[]): ObstaculoNoCorte[] {
  // O corte segue a água desenhada (a cheia, a casca de lama), que muda devagar: refeito 2 vezes por segundo.
  const passo = Math.floor(time * 2);
  const m = memoNoCorte;
  if (m.lista !== lista || m.passo !== passo) {
    m.r = obstaculosNoCorte(lista, aguaDesenhadaSobe);
    m.lista = lista; m.passo = passo;
  }
  return m.r;
}
const refeitoPendente = (cx: number, cz: number): boolean => cenaJanela?.refeitoPendente(cx, cz) ?? false;
let pulsoAgua = false;
let atacavaNaAgua = false;
function atualizarFluidez(dt: number, pausa: boolean): void {
  if (pausa) atrasoRastro += dt;
  const tempoRastro = time - atrasoRastro;
  let criatura: FluidezQuadro['criatura'] = null;
  let obstaculos: ObstaculoNoCorte[] = [];
  let patas: number[] | undefined;
  if (corpo) {
    const { x, z } = paraCena(corpo.pos);
    if (!pausa) {
      const acao = pulsoAgua || (!!corpo.ataque && !atacavaNaAgua);
      // Decolagem ainda toca a água; durante o voo só o rastro anterior permanece.
      const profundidade = corpo.noAr() && !pulsoAgua ? 0 : profundidadeAguaDela(x, z);
      const [correnteX, correnteZ] = correnteVisualEm(x, z);
      historicoAgua = avancarRastroAgua(historicoAgua, { x, z, tempo: tempoDoPasso(tempoRastro, acc), profundidade, correnteX, correnteZ,
        dirX: corpo.olhar.x, dirZ: corpo.olhar.y, acao });
      atacavaNaAgua = !!corpo.ataque;
    }
    const r = historicoAgua.contato;
    criatura = { x, z, ...r, dirX: corpo.olhar.x, dirZ: corpo.olhar.y };
    const pes = patasDoLobo();
    if (r.aneis > 0) patas = pes;
    peitoLobo ??= world?.wolf.root.getObjectByName('Torso3');
    if (peitoLobo) {
      posicaoDoOsso(peitoLobo, pataMundo);
      contatoCorpo.x = pataMundo.x; contatoCorpo.z = pataMundo.z;
      // Torso3 é o eixo do peito (~0,42 u); a parte inferior fica 0,14 u abaixo.
      contatoCorpo.y = pataMundo.y - 0.14;
      superficieRespingo(contatoCorpo);
    }
    if (!pausa) respingosAgua.simulacao.atualizar({ tempo: tempoRastro, x, z,
      andando: corpo.emDeslocamento() && !corpo.ataque,
      noAr: corpo.noAr(), dirX: corpo.olhar.x, dirZ: corpo.olhar.y,
      contatos: pes ? contatosPatas : [], corpo: peitoLobo ? contatoCorpo : undefined }, PERFIS[qualidade].respingosAgua);
    const n = obstaculosDoPerfilAgua();
    if (n > 0 && cenaJanela) obstaculos = obstaculosDoQuadro(obstaculosDoRastro(cenaJanela.obstaculosAgua()), x, z, n);
  }
  if (!pausa) pulsoAgua = false;
  ultimosObstaculosAgua = obstaculos;
  // B51b: as ondas dos bichos (fuga e arranque do peixe, mergulho do sapo) entram no fim da
  // lista; o corte pelo perfil é de `rastroNaTela`, aos poucos.
  const ondasMicro = microfauna?.ondas(time) ?? [];
  const epicentros = adiarEpicentros(historicoAgua.epicentros, atrasoRastro).concat(ondasMicro);
  if (world?.grama) {
    const u = world.grama.uniforms, boia = { dados: u.uBoiaOndas.value as Float32Array, caixa: u.uBoiaCaixa.value as Float32Array, toques: u.uBoiaToques.value as Float32Array };
    ondasDaBoia(epicentros, time, boia);
    if (corpo) {
      const { x, z } = paraCena(corpo.pos);
      corpoNaBoia(boia, x, z, !corpo.noAr(), pausa ? 0 : dt);
    }
  }
  const ponta = historicoAgua.ponta ? adiarEpicentros([historicoAgua.ponta], atrasoRastro)[0] : null;
  atualizarFluidezAgua({ ponta, tempo: time, chuva: densidadeAneisChuva(climaAgora?.chuva ?? 0), criatura, obstaculos, epicentros, patas });
  const alturaAlvo = pipeline.getSize().h;
  respingosAgua.atualizar(tempoRastro, alturaAlvo, ceu?.luzGotas ?? world!.hemi.color);
  nuvemCratera.atualizar(time, refeitoPendente, alturaAlvo, ceu?.luzCena ?? world!.hemi.color);
}

let perigoView: PerigoView | null = null;
/** O chão está em chamas no ponto de mundo? */
const queimandoEm = (x: number, z: number): boolean =>
  !!fogo && fogo.estado({ x: Math.floor(x - fogo.origem[0]), y: Math.floor(z - fogo.origem[1]) }) === 'queimando';
/** As chamas dali a ferem? A pergunta única do dano, do sono e do passeio: com a habilidade FOGO, não. */
const chamasAFerem = (x: number, z: number): boolean => !imuneAoFogo(habilidades) && queimandoEm(x, z);
/** MA4: a parede que os bichos também não sobem nem descem: a do paredão e a do barranco, só nas opções que os põem. */
const paredeParaBicho = (x: number, z: number): boolean =>
  !!mundo && mundo.falesiaEm({ x: (x - origemMundo.x) * PX, y: (z - origemMundo.y) * PX });
/** E4: as consultas do perigo, em ponto de mundo (células). */
const mundoDoPerigo: MundoDoPerigo = {
  livre: (x, z) =>
    !!mundo && mundo.andavel({ x: Math.floor(x - origemMundo.x), y: Math.floor(z - origemMundo.y) }, 'superficie') &&
    profundidadeAguaEm(x, z) < PROF_NADO && !paredeParaBicho(x, z),
  parede: paredeParaBicho,
  queimando: queimandoEm,
  chamasAFerem,
  altura: (x, z) => alturaCorpoEm({ x, z }),
  encosta: (x, z) => mundo?.fatorInclinacao({ x: (x - origemMundo.x) * PX, y: (z - origemMundo.y) * PX }) ?? 1,
  apoio: (x, z) => lajeSob(x, z) ?? 'chao',
  // E4b-1: o lugar de afinidade — mata (copa) do carnívoro, água do herbívoro.
  mata: (x, z) => particulas?.mataEm(x, z) ?? 0,
  agua: (x, z) => profundidadeAguaEm(x, z) > 0.05,
  // E4b-2: a água (o carnívoro não entra na funda) e o fruto cedido que ele come.
  prof: (x, z) => profundidadeAguaEm(x, z),
  comerFruto: (x, z) => {
    if (tempo) procurarComida(x, alturaChaoEm({ x, z }), z, fracaoDoAno(tempo.estado()), 0.3, 2.2)?.comer();
  },
};
/** E4b-1: a mordida dela num caçador marcado, parada e perto (intervalo em s). */
let mordidaDelaS = 0;
const DEFS_CRIATURA_CACADOR = perigoDadosJson.cacadores.criatura;
/** E4: um quadro do perigo (caçadores, presa, fogo que queima); E4b-1: o golpe que acerta a empurra. */
function quadroDoPerigo(dt: number): void {
  if (!corpo || !mapaJanela) return;
  perigoView ??= criarPerigoView(scene, sobrevivencia, mapaJanela.semente);
  const l = localDe(corpo.pos);
  const golpe = perigoView.quadro(dt, {
    x: l.x, z: l.y, correndo: corpo.correndo(), noAr: corpo.noAr() && !corpo.naEncostaPulando(), invencivel: corpo.invencivel(),
    // Sem dar pé para ELA (o filhote nada antes), e fundo demais para o carnívoro entrar.
    escondido: profundidadeAguaDela(l.x, l.y) >= Math.max(profNadoDela(), perigoDadosJson.cacadores.saidas.terreno.agua_m),
    // B43 (c): a corrida máxima dela (fase × traço do E5): o carnívoro corre um pouco menos.
    corridaMax: corridaMaxima(corpo.velocidade, sobrevivencia.fatorCorrida(), (acoesJson as { sprint?: { fator?: number } }).sprint?.fator ?? 1.7, PX),
    // E4b-2: as saídas — o abrigo, a água e a ponte, o porte da fase e o fruto marcado (o que ela cede).
    abrigada: escondidaAgora, profAgua: profundidadeAguaEm(l.x, l.y), naPonte: ponteEm(l.x, l.y) !== null, porte: corpo.porte,
    fruto: comidaMarcada && corpo.marcaId === comidaMarcada.id ? comidaMarcada : null,
  }, mundoDoPerigo);
  if (golpe) corpo.levarGolpe({ x: golpe.dx, y: golpe.dz }, golpe.metros * PX, 0.25);
  // A mordida dela: com o caçador marcado e perto, parada no chão, ela morde (gasta fome).
  mordidaDelaS = Math.max(0, mordidaDelaS - dt);
  for (const esp of ['carnivoro', 'herbivoro'] as const) {
    if (corpo.marcaId !== ID_BICHO[esp] || mordidaDelaS > 0 || corpo.emDeslocamento() || corpo.noAr() || corpo.atordoado() || sobrevivencia.dormindo()) continue;
    const b = perigoView.bicho(esp);
    if (!b || Math.hypot(b.x - l.x, b.z - l.y) > DEFS_CRIATURA_CACADOR.mordida_m) continue;
    mordidaDelaS = DEFS_CRIATURA_CACADOR.mordida_s;
    const comFome = sobrevivencia.mordida();
    perigoView.ferir(esp, 'mordida', (comFome ? 1 : 0.5) * sobrevivencia.fatorDano());
  }
}

/** E3d: a microfauna em volta dela (cenário que se come; `microfauna_view.ts`). */
let microfauna: MicrofaunaView | null = null;
/** E3d: dias de jogo contínuos (o comido volta em ~1 dia) e o contexto do último quadro. */
let microDias = 0;
let microFracao: number | null = null;
let microCtx: ContextoMicro | null = null;
let escondidaS = 0;
let escondidaAgora = false;
let microJogador: JogadorMicro | null = null;
/** A altura do chão ou do topo da laje sobre ele. */
function alturaComLaje(x: number, z: number): number {
  return Math.max(alturaChaoEm({ x, z }), alturaDaLajeEm(x, z));
}
/** B63: a água, o junco e a margem dos bichos; no trecho de uma cratera ou aterro, os da água da grade. */
const aguaMicro = consultasComSelos({
  prof: (x, z) => profundidadeAguaEm(x, z),
  // B51: a distância para dentro da lâmina visível (a grade de 1 m molha também o capim da margem).
  borda: (x, z) => (mapaJanela ? aguaComBordaEm(x, z, mapaJanela.semente).borda : -Infinity),
  junco: (x, z, raio, vale) => (mapaJanela ? juncoMaisPerto(x, z, raio, mapaJanela.semente, (p) => juncoDePe(p, fogo) !== null && (!vale || vale(p))) : null),
  // B51b: a margem aberta, onde a grama não nasce (L17: lama ou cascalho descoberto), para o sapo:
  // 0 sob o tapete; 0,5 no chão aberto, até 1 na lama (a das pegadas).
  lama: (x, z) => (crescerDaGramaEm(x, z) < 0.44 ? 0.5 + 0.5 * lamaNoPonto(superficie, cenaJanela?.conteudoAtual?.chunks, x, z) : 0),
  altura: alturaComLaje,
  leito: (x, z) => (mapaJanela ? alturaDoLeito(mapaJanela, x, z) : GROUND_Y),
  lamina: (x, z) => {
    const i = indiceAguaEm(x, z);
    return i >= 0 && agua && agua.agua[i] > 0.015 ? agua.chao[i] + agua.agua[i] : null;
  },
  cheia: () => agua?.sobeCheia ?? 0,
}, () => edicoesRelevo, () => craterasAtuais(edicoesRelevo));
/** DO1: os bichos e as plantas novos esperam as bacias que o Worker manda com a janela. */
const esperaBacias = new EsperaBacias();
/** LC5: o ponto é relva de uma clareira da mata? */
const relvaDaMata = (x: number, z: number): boolean => !!mapaJanela && naClareira(x, z, mapaJanela.semente);
const mundoMicro: MundoMicroView = {
  ...aguaMicro,
  entorno: (x, z, raio) => !coordenador?.workerAtivo || coordenador.workerFalhou || esperaBacias.pronto(x, z, raio, mapaJanela?.semente ?? 42),
  // R6: larvas e insetos na casca do tronco caído antigo.
  troncoAntigo: (x, z) => troncoAntigoEm(caidasDaJanela(), x, z),
  // Serra: abelha, borboleta, cigarra, rato e ave de chão no urzal; o canto deles vem junto.
  coberta: (x, z) => serraEm(x, z, mapaJanela?.semente ?? 42) > 0.5,
  // LC5: borboleta, abelha e grilo na clareira; esquilo, cigarra e rato no bosque; o canto vem junto.
  relva: relvaDaMata,
  // R18: fugindo de um abalo, o bicho do chão procura a consulta única de esconder-se.
  abrigo: (x, z) => abrigoParaEsconder(x, z),
  // R18: o fogo queima quem está numa célula em chamas.
  queimando: (x, z) => {
    if (!fogo || !mapaJanela || !fogo.nAtivos) return false;
    return fogo.estado({ x: Math.floor(x - mapaJanela.origem[0]), y: Math.floor(z - mapaJanela.origem[1]) }) === 'queimando';
  },
  // R18: o pássaro pousa no alto de uma copa perto (a altura onde a copa começa).
  copa: (x, z, raio) => {
    let melhor: { x: number; z: number; raio: number; topo: number } | null = null;
    let dMin = raio;
    for (const c of copasCenario) {
      if (c.topo === undefined || Math.abs(c.x - x) > dMin || Math.abs(c.z - z) > dMin) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d <= dMin) {
        dMin = d;
        melhor = { x: c.x, z: c.z, raio: c.raio, topo: c.topo };
      }
    }
    return melhor;
  },
  bioma: (x, z) => (mapaJanela ? biomaNaJanela(mapaJanela, x, z) : 'planicie'),
  lago: (x, z) => !!mapaJanela && aguaComBordaEm(x, z, mapaJanela.semente).agua?.tipo === 'lago',
  // As pedras grandes na água: o peixe se esconde no vão entre duas.
  pedras: (x, z, raio) => {
    if (!mundo) return [];
    const p = simDeMundo(x, z);
    return colisoresDe(mundo).perto(p, p, raio * PX).filter((c) => c.tipo === 'pedra').map((c) => {
      const l = localDe(c.a);
      return { x: l.x, z: l.y, raio: c.raio / PX };
    });
  },
  // B51d: a corrente do rio (a desenhada: rápida no meio, parada na beira); fora do rio (lago, poça da várzea), nenhuma.
  corrente: (x, z) => {
    if (!mapaJanela) return null;
    const a = aguaComBordaEm(x, z, mapaJanela.semente).agua;
    if (!a || a.tipo !== 'rio' || (a.poca ?? 0) > 0.5) return null;
    const l = Math.hypot(a.direcao.x, a.direcao.y);
    if (l < 1e-6) return null;
    return { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) };
  },
};
/**
 * R18: os ABALOS do quadro (o pouso do pulo e do bote, o fogo, a água, a
 * cratera e o vento da habilidade), lidos pela microfauna e pelo cenário vivo
 * no quadro seguinte (`sim/abalo`).
 */
const abalosMicro: Abalo[] = [];
function abalar(tipo: TipoAbalo, x: number, z: number): void {
  if (abalosMicro.length < 16) abalosMicro.push({ tipo, x, z });
}
/** R18: o sopro do pulo lido na CPU pelos voadores (o mesmo da grama). */
const soproMicro = new Float32Array(8);
let rumoVentoMicro = { x: 1, y: 0 };
const pontoVentoMicro = { x: 0, y: 0 };
const saidaVentoMicro = { x: 0, z: 0 };
const SEM_SOPRO = { x: 0, z: 0 };
/**
 * R18: o vento que leva os voadores — a rajada no ponto (no rumo do vento) mais o sopro do pulo.
 * Devolve sempre o mesmo objeto (vale até a próxima chamada).
 */
const ventoMicro: VentoMicro = (x, z) => {
  pontoVentoMicro.x = x;
  pontoVentoMicro.y = z;
  const r = vento ? vento.rajada(pontoVentoMicro) : 0;
  const s = soproMicro[5] > 0 ? soproEm(soproMicro, x, z) : SEM_SOPRO;
  saidaVentoMicro.x = rumoVentoMicro.x * r + s.x;
  saidaVentoMicro.z = rumoVentoMicro.y * r + s.z;
  return saidaVentoMicro;
};
/** E3d: estação, noite, dias de jogo e a dieta (avança o relógio da microfauna: uma vez por quadro). */
function contextoMicro(): ContextoMicro {
  const e = tempo?.estado();
  if (e) {
    const fr = fracaoDoAno(e);
    if (microFracao !== null) {
      let d = fr - microFracao;
      if (d < 0) d += 1;
      // O pulo de estação do menu (mais de meio ano) não conta como tempo passado.
      if (d < 0.5) microDias += d * e.diasPorAno;
    }
    microFracao = fr;
  }
  return {
    estacao: e?.estacao ?? 0, noite: (e?.luzSolar ?? 1) < 0.15, dias: microDias,
    come: (esp) => sobrevivencia.comeMicro(esp), comFome: sobrevivencia.comFome(),
    // R18c: o clima muda quem sai e quem aparece (a microfauna e o cenário vivo).
    clima: condicoesDoClima(climaAgora),
  };
}
/** E3d: um quadro da microfauna; o pouso do bote pega, a mira automática do bote mira nela. */
function quadroDaMicrofauna(dt: number, eventos: readonly string[]): void {
  if (!corpo || !mapaJanela) return;
  microfauna ??= criarMicrofaunaView(scene, mapaJanela.semente);
  // A mira automática do bote sem marca (px da sim ↔ m, mundo).
  corpo.miraAuto ??= (de, dir, alcance) => {
    if (!microfauna || !microCtx) return null;
    const m = localDe(de);
    const a = microfauna.alvoDoBote({ x: m.x, z: m.y }, { x: dir.x, z: dir.y }, alcance / PX, microCtx);
    return a ? simDeMundo(a.x, a.z) : null;
  };
  const l = localDe(corpo.pos);
  microCtx = contextoMicro();
  const parada = !corpo.emDeslocamento();
  // Parada dentro de copa, moita ou junco: escondida (lido a cada 0,5 s).
  if ((escondidaS -= dt) <= 0) {
    escondidaS = 0.5;
    escondidaAgora = parada && abrigoParaEsconder(l.x, l.y);
  }
  const pouso = eventos.includes('bote:pouso') ? { x: l.x, z: l.y } : null;
  // R18: o pouso do bote (ou de um pulo) espanta no raio; o pulo em cheio pega o bicho do chão.
  if (pouso) abalar('bote', l.x, l.y);
  else if (eventos.includes('pulo:off')) abalar('pouso', l.x, l.y);
  if (soproBote) dadosDoSopro(soproMicro, soproBote.a, soproBote.b, soproBote.idade, soproBote.forca);
  else soproMicro[5] = 0;
  if (vento) rumoVentoMicro = vento.direcao(l);
  microJogador = {
    x: l.x, z: l.y, movendo: !parada, correndo: corpo.correndo(), noAr: corpo.noAr(),
    nadando: nadando(), escondida: escondidaAgora,
    // O pássaro da copa só se pega ao alcance do pulo: a altura dele nesta fase mais o corpo dela.
    alcanceAlto: (acoesJson.pular.altura * corpo.fatorPulo) / PX + DEFS_MICRO.captura.alcance_corpo_m * corpo.porte,
  };
  const comidos = microfauna.quadro(dt, microJogador, microCtx, mundoMicro, pouso, { abalos: abalosMicro, vento: ventoMicro });
  for (const c of comidos) sobrevivencia.comerMicro(c.esp);
}
document.getElementById('chamarMicro')?.addEventListener('click', (ev) => {
  if (!corpo || !microfauna) return;
  const l = localDe(corpo.pos);
  const n = microfauna.chamar(l.x, l.y, mundoMicro);
  (ev.currentTarget as HTMLElement).textContent = `MICROFAUNA EM VOLTA (TESTE): ${n}`;
});
/** R25: há um feixe de juncos na água do peixe? (se ele vai até lá, é o temperamento dele que diz) */
const comFeixe = (p: Bicho): boolean => temFeixe(mundoMicro, p.casaX, p.casaZ);
// B51 (TELEPORTE › LUGARES): o raso com peixe (pela regra do anel) mais perto, de preferência com juncos ao alcance dele;
// ela fica parada no seco a 2,5 m.
document.getElementById('testeAguaPeixes')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !microfauna || !microCtx) return;
  const aqui = localDe(corpo.pos);
  const r = aguaComPeixes(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx, 80, 2.5, comFeixe)
    ?? aguaComPeixes(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx);
  if (!r) {
    procuraLugar.alem(b, 'LEVAR À ÁGUA COM PEIXES', naAguaAlem(null));
    return;
  }
  porNoPonto(r.lobo.x, r.lobo.z);
  microfauna.sim.refazer(r.lobo.x, r.lobo.z, mundoMicro, microCtx);
  b.textContent = `LEVAR À ÁGUA COM PEIXES: ${r.n} A ${Math.round(Math.hypot(r.peixe.x - aqui.x, r.peixe.z - aqui.y))} M`;
});
// B51d (TELEPORTE › LUGARES): o peixe na corrente forte do rio, com juncos na mesma água,
// mais perto; sem juncos, só a corrente forte. Ela fica no seco a 2,5 m.
document.getElementById('testePeixeRio')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !microfauna || !microCtx) return;
  const aqui = localDe(corpo.pos);
  const PR = defsPeixeRio();
  const forte = (p: Bicho): boolean => !!p.corrente && p.corrente.v >= PR.forte_ms;
  const r = aguaComPeixes(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx, 120, 2.5, (p) => forte(p) && comFeixe(p))
    ?? aguaComPeixes(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx, 120, 2.5, forte);
  if (!r) {
    procuraLugar.alem(b, 'LEVAR AO PEIXE NO RIO', naAguaAlem('rio'));
    return;
  }
  porNoPonto(r.lobo.x, r.lobo.z);
  microfauna.sim.refazer(r.lobo.x, r.lobo.z, mundoMicro, microCtx);
  b.textContent = `LEVAR AO PEIXE NO RIO: ${r.n} A ${Math.round(Math.hypot(r.peixe.x - aqui.x, r.peixe.z - aqui.y))} M`;
});
// B51b (TELEPORTE › LUGARES): o sapo na lama aberta da margem mais perto; ela fica parada no seco a ~3 m.
document.getElementById('testeSapoLama')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !microfauna || !microCtx) return;
  const aqui = localDe(corpo.pos);
  const r = sapoNaLama(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx);
  if (!r) {
    procuraLugar.alem(b, 'LEVAR AO SAPO NA LAMA', naAguaAlem(null));
    return;
  }
  porNoPonto(r.lobo.x, r.lobo.z);
  microfauna.sim.refazer(r.lobo.x, r.lobo.z, mundoMicro, microCtx);
  b.textContent = `LEVAR AO SAPO NA LAMA: A ${Math.round(Math.hypot(r.sapo.x - aqui.x, r.sapo.z - aqui.y))} M`;
});
// R18 (TELEPORTE › LUGARES): o lugar com pássaro e bichos de terra mais perto; ela fica parada no seco a 4 m.
document.getElementById('testeLevarBichos')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !microfauna || !microCtx) return;
  const aqui = localDe(corpo.pos);
  const r = lugarComBichos(microfauna.sim, aqui.x, aqui.y, mundoMicro, microCtx);
  if (!r) {
    procuraLugar.alem(b, 'LEVAR AOS BICHOS', naTerraAlem);
    return;
  }
  porNoPonto(r.lobo.x, r.lobo.z);
  microfauna.sim.refazer(r.lobo.x, r.lobo.z, mundoMicro, microCtx);
  b.textContent = `LEVAR AOS BICHOS: ${r.n} (${r.passaros} PÁSSARO${r.passaros > 1 ? 'S' : ''}) A ${Math.round(Math.hypot(r.centro.x - aqui.x, r.centro.z - aqui.y))} M`;
});

/** E3e: o cenário vivo (vagalumes, borboletas, libélulas, esquilos e manchas; `cenario_vivo_view.ts`). Só visual. */
let cenarioVivo: CenarioVivoView | null = null;
/** E3e: as copas da janela (m, mundo), para o tronco do esquilo; as mesmas das partículas. */
let copasCenario: readonly { x: number; z: number; raio: number; topo?: number; porte?: number }[] = [];
const fugindoMicro: { x: number; z: number }[] = [];
const mundoCena: MundoCenaView = {
  ...mundoMicro,
  // O chão das plantas e dos troncos, não a água que uma cratera juntou em volta deles (B63).
  altura: alturaComLaje,
  // R10: as flores ficam dentro da grama local (mais alta na beira).
  grama: crescerDaGramaEm,
  // LC8: a sombra da mata e a grama da montanha escolhem a flor.
  sombra: (x, z) => (mapaJanela ? sombraNaZona(mataEm(x, z, mapaJanela.semente), x, z, mapaJanela.semente) : 0),
  clareira: relvaDaMata,
  relogio: () => performance.now(),
  gramado: (x, z) => {
    // A do Worker primeiro: a conta aqui lê a rocha a frio.
    const relva = mapaJanela && relvaDoMapa.get(mapaJanela), pronta = mapaJanela && relva ? relvaEm(relva, mapaJanela, x, z) : null;
    if (pronta !== null) return pronta;
    const c = mapaJanela ? coberturaDaMontanha(x, z, mapaJanela.semente, (a, b) => alturaChaoEm({ x: a, z: b })) : null;
    return c && c.peso > 0 ? c.grama : 1;
  },
  // R17 (d): no fundo da cratera a flor e a moita saem, como a grama; na parede da montanha e do barranco, e na laje.
  semPlanta: (x, z) => lajeSob(x, z) !== null || (edicoesRelevo.length > 0 && fundoDeCratera(craterasAtuais(edicoesRelevo), x, z))
    || (!!mapaJanela && encostaSemPlanta(x, z, mapaJanela.semente, (a, b) => alturaChaoEm({ x: a, z: b }))),
  // R18c: o raio do tronco em pé (o do contato), para o esquilo subir na casca.
  tronco: (x, z, raio) => troncoDoEsquilo(copasCenario, x, z, raio, (c, i) => comArvoreReal({ x: c.x, z: c.z, raio: raioDoTroncoEmPe(c.porte) }, i)),
};
/**
 * O tronco com o 1º galho (R18e) e a casca desenhada (B62) da árvore da copa
 * `i` (as copas saem de `vegetacao.arvores` na mesma ordem; se não bate,
 * procura pela posição). Sem o asset da flora (a mata simples), como veio.
 */
function comArvoreReal(t: TroncoCena, i: number): TroncoCena {
  const asset = assetFloraAtual();
  const arvores = cenaJanela?.vegetacao.arvores;
  if (!asset || !arvores || !mapaJanela) return t;
  const a = arvores[i] && arvores[i].x === t.x && arvores[i].z === t.z ? arvores[i] : arvores.find((v) => v.x === t.x && v.z === t.z);
  if (!a) return t;
  return { ...t, galho: galhoDaArvore(asset, a) ?? undefined, casca: cascaDaArvore(asset, a, mapaJanela.semente, mundoCena.altura) };
}
/** B64: as copas que o fogo queimou saem das partículas e voltam com a rebrota. */
const copasDoFogo = new CopasDoFogo<CopaParticula>();
function definirCopasJunto(lista: readonly CopaParticula[], cortou = false): void {
  copasCenario = lista;
  cenarioVivo?.troncosMudaram();
  microfauna?.sim.copasMudaram(mundoMicro);
  // O cenário fica com todas (o tronco queimado segue de pé); as partículas, com as que têm copa.
  const inteiras = copasDoFogo.definir(lista, fogo, cortou);
  particulas?.definirCopas(inteiras);
  // A neve cai cheia onde a copa queimou ou a árvore saiu com a cratera (a janela nova já nasce com todas).
  if (copasDoFogo.refazerChao) superficie?.definirCopas(copasDoChao(inteiras));
}
/** O desenho do cenário vivo (nasce no primeiro quadro, ou no aquecimento do boot: AC18). */
function garantirCenarioVivo(): void {
  if (!mapaJanela) return;
  // R11: a rasteira lê o vento da grama (os mesmos uniforms; sem grama, parado).
  cenarioVivo ??= criarCenarioVivoView(scene, mapaJanela.semente, world?.grama
    ? { wind: world.wind, porte: world.grama.uniforms as unknown as UniformesVentoPorte }
    : undefined);
}
/** E3e: um quadro do cenário vivo, depois da microfauna (o esquilo foge junto com o bicho que foge). */
function quadroDoCenario(dt: number, etapa?: (e: number) => void): void {
  if (!corpo || !mapaJanela || !microCtx || !microJogador) return;
  garantirCenarioVivo();
  if (!cenarioVivo) return;
  fugindoMicro.length = 0;
  if (microfauna) for (const b of microfauna.sim.bichos.values()) if (b.estado === 'fugindo' && !b.saindo) fugindoMicro.push(b);
  const e = tempo?.estado();
  cenarioVivo.quadro(dt, microJogador, { posicao: e?.posicaoEstacao ?? e?.estacao ?? 0, noite: microCtx.noite, clima: microCtx.clima }, mundoCena, fugindoMicro,
    { abalos: abalosMicro, vento: ventoMicro }, pipeline.scale / 100);
  // R18: os abalos foram lidos pelos dois.
  abalosMicro.length = 0;
  etapa?.(E.vida_cenario);
  // AC19: a parte da rasteira (o chão das plantas novas e o refazer), medida pelo próprio cenário.
  desempenho.etapa(E.vida_plantas, cenarioVivo.plantasMs());
}
// R25/R34 (TELEPORTE › LUGARES): o grupo de borboletas nas flores e o esquilo mais perto; ela fica parada no seco a 4 e a 5 m.
for (const [id, nome, esp, longe, alem] of [
  ['testeBorboletas', 'LEVAR ÀS BORBOLETAS', 'borboleta', 4, () => naTerraAlem],
  ['testeEsquilo', 'LEVAR A UM ESQUILO', 'esquilo', 5, () => naMataAlem],
] as const) {
  document.getElementById(id)?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela || !microCtx || !tempo) return;
    const e = tempo.estado(), posicao = e.posicaoEstacao ?? e.estacao;
    // De noite os dois dormem, e no inverno não há borboleta: não adianta procurar.
    if (microCtx.noite || (esp === 'borboleta' && Math.round(posicao) % 4 === 3)) {
      b.textContent = `${nome}: SÓ DE DIA${esp === 'borboleta' ? ', FORA DO INVERNO' : ''}`;
      return;
    }
    const aqui = localDe(corpo.pos);
    const r = lugarDaCena(mapaJanela.semente, esp, aqui.x, aqui.y, mundoCena, { posicao, noite: false }, 72, longe);
    if (!r) {
      procuraLugar.alem(b, nome, alem());
      return;
    }
    porNoPonto(r.lobo.x, r.lobo.z);
    b.textContent = `${nome}: ${esp === 'borboleta' ? `${r.n} ` : ''}A ${Math.round(Math.hypot(r.ser.x - aqui.x, r.ser.z - aqui.y))} M`;
  });
}
// R25/R28 (MEDIÇÃO E TESTES): o susto de uma cratera, sem cavar: os bichos a até 6 m dela fogem agora.
document.getElementById('testeAssustar')?.addEventListener('click', () => {
  if (!corpo) return;
  const l = localDe(corpo.pos);
  abalar('cratera', l.x, l.y);
});
/** E3e: os botões de teste — noite com vagalumes e primavera florida (põem vagalumes, ou borboletas, esquilo e libélula, em volta dela). */
function ligarBotoesCenario(): void {
  const chamar = (noite: boolean): number => {
    if (!corpo || !cenarioVivo) return 0;
    const l = localDe(corpo.pos);
    return cenarioVivo.chamar(l.x, l.y, mundoCena, noite);
  };
  const noite = document.getElementById('testeNoiteVagalumes');
  noite?.addEventListener('click', () => {
    if (!tempo) return;
    const e = tempo.estado();
    tempo.pularPara({ estacao: e.estacao, diaDaEstacao: e.diaDaEstacao, hora: 22 });
    noite.textContent = `NOITE COM VAGALUMES (22 H): ${chamar(true)} EM VOLTA`;
    atualizarHudTempo();
  });
  const prima = document.getElementById('testePrimavera');
  prima?.addEventListener('click', () => {
    if (!tempo) return;
    // Dia 12 da primavera, 10 h: depois da rampa da virada (7 dias), a estação firme.
    tempo.pularPara({ estacao: 0, diaDaEstacao: 12, hora: 10 });
    prima.textContent = `PRIMAVERA FLORIDA (10 H): ${chamar(false)} EM VOLTA`;
    atualizarHudTempo();
  });
}

/**
 * E2b — correr = ÁGUA: correndo (sprint ou cauda) na superfície, com a ÁGUA
 * ligada no seletor e fome para a habilidade, ela corre por cima da água
 * (sem vau, sem nado) e, no seco, deixa rastro de água.
 */
function correSobreAgua(): boolean {
  return !!corpo && habilidades.agua && corpo.correndo() && sobrevivencia.podeHabilidade();
}

/** A fundura (u) em que ela perde o pé, pelo porte da fase. */
const profNadoDela = (): number => PROF_NADO * (corpo?.porte ?? 1);

/** Ela não dá pé onde está (correndo por cima da água, dá). */
function nadando(): boolean {
  if (!corpo || correSobreAgua() || corpo.saltoDePedra()) return false;
  const l = localDe(corpo.pos);
  return profundidadeAguaDela(l.x, l.y) >= profNadoDela();
}

/** Fundura (u) da célula abaixo da qual a água nem entra na conta de quem sustenta o corpo. */
const LAMINA_SUSTENTA = 0.1;
/** A água que o corpo sente ao andar e pular (`Mundo.agua`), em px da sim: nadando, vale a superfície, não o leito. */
const aguaDoCorpo: AguaDoCorpo = {
  // O fio que escorre pela parede da cratera não leva o peso dela.
  lamina: (p) => {
    const x = origemMundo.x + p.x / PX, z = origemMundo.y + p.y / PX;
    return profundidadeAguaEm(x, z) >= LAMINA_SUSTENTA ? laminaEm(x, z) : null;
  },
  profNado: () => (correSobreAgua() ? 0 : profNadoDela()),
};

/** A lâmina d'água (topo) no ponto de mundo; sem água, -∞. */
function laminaEm(x: number, z: number): number {
  const i = indiceAguaEm(x, z);
  if (i < 0 || !agua || agua.agua[i] <= 0.01) return -Infinity;
  return agua.chao[i] + agua.agua[i];
}

/** E2b: o rastro de água da corrida (a cada `RASTRO_AGUA.passo_s`, gasta fome por segundo). */
const RASTRO_AGUA = { passo_s: 0.25, volume: 0.12, raio: 0.7 };
let rastroAguaT = 0;
function rastroDeAgua(dt: number): void {
  if (!corpo || !mundo || !agua || !correSobreAgua() || corpo.noAr()) {
    rastroAguaT = 0;
    return;
  }
  if (!sobrevivencia.habilidadeContinua(dt)) return;
  rastroAguaT += dt;
  if (rastroAguaT < RASTRO_AGUA.passo_s) return;
  rastroAguaT = 0;
  const l = localDe(corpo.pos);
  // R18: a água só espanta (no seco e correndo por cima da água).
  abalar('agua', l.x, l.y);
  // no seco deixa rastro; sobre a água só corre por cima
  if (profundidadeAguaEm(l.x, l.y) > 0.05) return;
  agua.adicionarAgua(mundo.celulaDe(corpo.pos), RASTRO_AGUA.volume, RASTRO_AGUA.raio);
}

/** Profundidade da água (fixa ou viva) na célula do ponto de mundo. */
function profundidadeAguaCrua(x: number, z: number): number {
  const i = indiceAguaEm(x, z);
  return i < 0 || !agua ? 0 : agua.agua[i];
}

/** R6: as árvores caídas da janela (`sim/caidas`: abrigo, ponte; o obstáculo é do R7). */
function caidasDaJanela(): readonly FormaCaida[] {
  return cenaJanela?.caidas() ?? [];
}

/** R6: o topo do tronco caído que é ponte em (x, z) (sobre a água ou uma vala), ou `null`. */
function ponteEm(x: number, z: number): number | null {
  const formas = caidasDaJanela();
  if (!formas.length || !mapaJanela) return null;
  const m = mapaJanela;
  return ponteDeCaidas(formas, x, z, (px, pz) => alturaDoLeito(m, px, pz), profundidadeAguaCrua);
}

/** PT1: o topo da pedra de travessia em (x, z), ou `null`. */
function topoDaPedraEm(x: number, z: number): number | null {
  for (const t of contatoSinc.travessias) for (const p of t.passos!) if (Math.hypot(p.x - x, p.z - z) <= t.raio) return p.topo;
  return null;
}

/** O que a sustenta acima da água em (x, z), o tronco-ponte ou a pedra de travessia: a altura do topo, ou `null`. */
function apoioAltoEm(x: number, z: number): number | null {
  return ponteEm(x, z) ?? topoDaPedraEm(x, z);
}

/**
 * Profundidade da água onde ela pisa: 0 em cima da ponte (R6: o tronco sobre
 * o rio é chão — ela anda por cima, sem nadar nem vadear) e da pedra da travessia.
 */
function profundidadeAguaEm(x: number, z: number): number {
  const p = profundidadeAguaCrua(x, z);
  return p > 0 && apoioAltoEm(x, z) !== null ? 0 : p;
}

/**
 * A profundidade que ELA sente: a da grade e, no fio d'água mais estreito que a
 * célula de 1 u (o centro é terra, e a grade o dá por seco), a do rio ali.
 */
function profundidadeAguaDela(x: number, z: number): number {
  const p = profundidadeAguaEm(x, z);
  if (p > VAU_RASO || !mapaJanela || trechoSolto(edicoesRelevo, x, z)) return p;
  const leito = alturaDoLeito(mapaJanela, x, z);
  if (tetoAguaFixaEm(x, z, mapaJanela.semente) - leito <= VAU_RASO) return p;
  const fio = fundoDoFio(aguaComBordaEm(x, z, mapaJanela.semente), leito);
  return fio > p && apoioAltoEm(x, z) === null ? fio : p;
}

/**
 * A consulta única de abrigo para esconder-se (E4b-2: o caçador só a vê de
 * perto; E3d: a microfauna não se assusta): a copa ou a caída (`abrigoEm`),
 * o arbusto e a moita (R14: o abrigo vem da planta, não do desenho da
 * sombra; `sim/mapa/mancha_contato`) e o junco da água (B40), menos os que o
 * fogo levou.
 */
function abrigoParaEsconder(x: number, z: number): boolean {
  if (abrigoEm(x, z) >= 0.5) return true;
  if (abrigoDePlantasDePe(cenaJanela?.abrigosPlantas() ?? [], fogo, x, z) >= 0.5) return true;
  return !!mundoMicro.junco(x, z, 1.2);
}

/** As plantas de abrigo que o fogo não levou (os botões LEVAR A UMA MOITA). */
const abrigosDePe = (): PlantaChao[] => (cenaJanela?.abrigosPlantas() ?? []).filter((p) => !fogo || !plantaQueimada(fogo, p));

/** R14: o nome da planta de abrigo no botão LEVAR A UMA MOITA. */
const NOME_ABRIGO: Readonly<Record<string, string>> = {
  amora: 'AMORA', framboesa: 'FRAMBOESA', rosa_mosqueta: 'ROSA-MOSQUETA', azevinho: 'AZEVINHO', zimbro: 'ZIMBRO', castelo: 'CASTELO DE PEDRA',
  sub_bosque: 'SUB-BOSQUE', samambaia: 'SAMAMBAIA', mirtilo: 'MIRTILO', betula_ana: 'BÉTULA-ANÃ', moita_beira: 'MOITA DE ESCONDER',
};

/**
 * Abrigo no ponto (0–1): a copa das árvores (E3b/E3d) ou, no R6, a árvore
 * caída — debaixo da copa deitada da recente, ou encostada no tronco.
 */
function abrigoEm(x: number, z: number): number {
  const copa = particulas?.coberturaEm(x, z) ?? 0;
  return copa >= 1 ? copa : Math.max(copa, abrigoDeCaidas(caidasDaJanela(), x, z, tempo ? fracaoDoAno(tempo.estado()) : 0.4));
}

/**
 * Altura do CORPO (lobo e adversário) no ponto de mundo: no vau, o pé no
 * leito, com a água pelas pernas; onde não dá pé (mais fundo que
 * `profNado`: `PROF_NADO`, a do porte adulto), nadando na superfície. Em
 * seco, o chão de sempre.
 */
function alturaCorpoEm(l: { x: number; z: number }, profNado = PROF_NADO): number {
  if (!mapaJanela) return GROUND_Y;
  // R6: em cima da caída que é ponte, o topo do tronco (se for mais alto que o chão de sempre); PT1: ou o da pedra.
  const ponte = apoioAltoEm(l.x, l.z);
  if (ponte !== null) return Math.max(ponte, alturaCorpoSemPonte(l, profNado));
  // MA4d: em cima da laje da montanha, o topo dela.
  return Math.max(alturaDaLajeEm(l.x, l.z), alturaCorpoSemPonte(l, profNado));
}

function alturaCorpoSemPonte(l: { x: number; z: number }, profNado: number): number {
  if (!mapaJanela) return GROUND_Y;
  const leito = alturaDoLeito(mapaJanela, l.x, l.z);
  const i = indiceAguaEm(l.x, l.z);
  if (i < 0 || !agua || agua.agua[i] <= 0.01) {
    // L1.5: `alturaChaoEm` é `max(leito, nível)`; se nem o teto do nível
    // menos a do nado chega ao leito, o resultado é o próprio leito.
    if (tetoAguaFixaEm(l.x, l.z, mapaJanela.semente) - profNado < leito) return leito;
    return alturaNaAgua(leito, alturaChaoEm(l), profNado);
  }
  return alturaNaAgua(leito, agua.chao[i] + agua.agua[i], profNado);
}

/**
 * Converte um ponto de tela do chão em ponto de MUNDO (px da sim).
 *
 * `null` quando o raio da câmera não corta o plano do chão (dedo acima do
 * horizonte). Antes a função devolvia a posição do CORPO nesse caso, e era isso
 * que fabricava o salto do traço na troca de janela (2026-11-30): um evento sem
 * projeção virava um delta de tela inteira. Quem chama decide o que fazer com o
 * buraco — `pontosMundo` filtra, o traço do gesto PULA o ponto.
 */
function mundoDeTela(p: Vec2): Vec2 | null {
  // O canvas enche a tela; no giro, a que vale é a da câmera, e não a nova.
  const rect = { left: 0, top: 0, width: telaLarga, height: telaAlta };
  const base = corpo ? localDe(corpo.pos) : null;
  const altura = base ? alturaChaoEm({ x: base.x, z: base.y }) : 0;
  const local = rig.screenToGround(p.x, p.y, rect, altura);
  if (!local) return null;
  return { x: (local.x - origemMundo.x) * PX, y: (local.z - origemMundo.y) * PX };
}

function pontosMundo(screen: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of screen) {
    const mundo = mundoDeTela(p);
    if (mundo) out.push(mundo);
  }
  return out;
}

/**
 * Traço FIXO no chão: cada novo ponto de tela entra como DELTA de mundo a partir
 * do ponto anterior. O primeiro ponto nasce no corpo, não no dedo. Como a
 * câmera acompanha o animal, converter a tela absoluta a cada quadro moveria o
 * traço; acumular os deltas mantém o desenho parado no chão.
 *
 * Ponto de tela sem projeção no chão é PULADO (o índice avança mesmo assim, para
 * o ponto não ser reprocessado a cada quadro).
 */
function pontosMundoGest(): Vec2[] {
  if (!gestos) return [];
  const screen = gestos.pontos();
  while (gestoIndice < screen.length) {
    const i = gestoIndice;
    let world: Vec2;
    if (i === 0) {
      world = { ...gestoCorpoInicio };
    } else {
      const a = mundoDeTela(screen[i - 1]);
      const b = mundoDeTela(screen[i]);
      if (!a || !b) {
        gestoIndice = i + 1;
        pontosPerdidos++;
        continue;
      }
      const last = gestoPontosMundo[gestoPontosMundo.length - 1] ?? gestoCorpoInicio;
      // SENSIBILIDADE POR DIREÇÃO (2026-11-30): o delta de TELA decide o ganho
      // (2× para os lados e para baixo, 1× para cima) e ele multiplica o delta
      // de mundo. No retrato, o traço lateral e o para baixo param de morrer na
      // borda antes de a câmera girar.
      // Sensibilidade do traço (slider, 2026-12-15) multiplica o ganho.
      const ganho = fatorSensibilidade(
        screen[i].x - screen[i - 1].x,
        screen[i].y - screen[i - 1].y
      ) * sensTraco;
      const passo = passoTraco(last, a, b, ganho);
      if (!passo) {
        gestoIndice = i + 1;
        pontosPerdidos++;
        continue;
      }
      world = passo;
    }
    gestoPontosMundo.push(world);
    gestoIndice = i + 1;
  }
  return gestoPontosMundo;
}

function snapshot(): string {
  const now = new Date().toISOString();
  const quadro = metrica.resumo();
  const body = corpo
    ? {
        pos: [Number(corpo.pos.x.toFixed(2)), Number(corpo.pos.y.toFixed(2))],
        emRota: corpo.emRota(),
        rotaT: Number(corpo.rotaT.toFixed(1)),
        totalRota: Number(corpo.totalRota.toFixed(1)),
        carga: Number(corpo.carga().toFixed(3)),
        carregando: corpo.carregando(),
        miraFinalId: corpo.miraFinalId,
      }
    : null;
  const camera = { altura: Number(rig.height.toFixed(2)), yaw: Number(rig.yaw.toFixed(3)) };
  const t = tempo?.estado() ?? null;
  const relogio = t
    ? {
        dia_no_ano: t.diaNoAno,
        estacao: t.nomeEstacao,
        hora: Number(t.hora.toFixed(2)),
        velocidade: tempo?.velocidade ?? 1,
        lua: t.nomeFaseLua,
        iluminacao_lua: Number(t.iluminacaoLua.toFixed(3)),
        luz_solar: Number(t.luzSolar.toFixed(3)),
        elevacao_sol: Number(t.elevacaoSol.toFixed(1)),
      }
    : null;
  const agora = performance.now();
  const relatorio = {
      app: 'galapago-port',
      versao: VERSAO,
      build: BUILD,
      gerado_em: now,
      fps: Number(lastFps.toFixed(1)),
      erros_soltos: window.galapagoCarga?.erros ?? [],
      debug: {
        fps: Number(lastFps.toFixed(1)),
        // Intervalo de quadro REAL nos últimos 10 s (ms, posto mais próximo).
        quadro_p95_ms: Number(quadro.p95.toFixed(1)),
        quadro_p99_ms: Number(quadro.p99.toFixed(1)),
        quadro_max_ms: Number(quadro.maximo.toFixed(1)),
        triangulos: pipeline.getStats().triangles,
        chamadas: pipeline.getStats().calls,
        geometrias: pipeline.renderer.info.memory.geometries,
        texturas: pipeline.renderer.info.memory.textures,
        programas: pipeline.renderer.info.programs?.length ?? 0,
        // ultimo_shift_ms, deslocamentos, adiamentos, pendente, pref (nesta ordem).
        ...relatorioStreaming(coordenador),
        // Chunks guardados pela cena (na tela + retidos por perto).
        chunks: cenaJanela?.chunksGuardados ?? 0,
        traco_perdidos: pontosPerdidos,
        heranca: ultimaHeranca,
      },
      // Registro detalhado: cada troca ganha `fases_preparo` e `fases_pos`.
      shifts: shiftLog,
      // > 34 ms, os 40 últimos, com as fases do quadro anterior e `fora_ms` (o
      // intervalo fora do laço: GPU, compositor, coleta).
      quadros_lentos: desempenho.lentos(longtaskSuportada),
      dispositivo: dispositivo(),
      capacidades: capacidades(),
      sombra: estadoSombraRegistro(),
      // As opções em uso: duas caminhadas só se comparam com as mesmas.
      configuracao: configuracaoDeTeste(),
      sessao: desempenho.resumoSessao(agora),
      histograma: {
        faixas_ms: [...FAIXAS_HIST, '>100'],
        colunas: ['quadros', '%'],
        sessao: resumoHistograma(desempenho.histograma.sessao),
        ultimos_60s: resumoHistograma(desempenho.histograma.ultimos60s(agora)),
      },
      // Lote 8: os piores da sessão (os lentos acima são só os 40 últimos)
      // e os quadros atrás da tela de carregamento.
      piores: desempenho.piores(longtaskSuportada),
      abertura: desempenho.resumoAbertura(),
      fases: desempenho.resumoFases(agora),
      gpu_passes: desempenho.resumoGpu(agora),
      gpu_envios_total: { chamadas: contadorGl.totalEnvios, mb: arred(contadorGl.totalBytes / 1048576, 1), programas: contadorGl.totalProgramas },
      serie: desempenho.resumoSerie(),
      // TESTE DE GPU (MEDIÇÃO): o último resultado, com dispositivo e versão.
      teste_gpu: testeGpu.paraRegistro(),
      // AC21: o último MAPA DE TESTES desta aba (o mesmo JSON do COPIAR RESULTADO).
      mapa_testes: resultadoGuardado()?.mapa_testes ?? null,
      janela: mapaJanela
        ? {
            origem: mapaJanela.origem,
            semente: mapaJanela.semente,
            largura: mapaJanela.largura,
            altura: mapaJanela.altura,
          }
        : null,
      corpo: body,
      sobrevivencia: sobrevivencia.estado(),
      perigo: perigoView?.estado() ?? null,
      microfauna: microfauna?.estado() ?? null,
      cenarioVivo: cenarioVivo?.estado() ?? null,
      alvos: alvos.length,
      camera,
      cameraAuto: cameraAuto.ligada,
      particulas: modoParticulas,
      qualidade,
      clima_forcado: clima?.forcado ?? null,
      tempo: relogio,
      clima: climaAgora
        ? {
            tipo: climaAgora.tipo,
            rotulo: climaAgora.rotulo,
            nuvens: Number(climaAgora.nuvens.toFixed(2)),
            chuva: Number(climaAgora.chuva.toFixed(2)),
            neve: Number(climaAgora.neve.toFixed(2)),
            vento: Number(climaAgora.vento.toFixed(2)),
            neblina: Number(climaAgora.neblina.toFixed(2)),
            temperatura: Number(climaAgora.temperatura.toFixed(1)),
          }
        : null,
  };
  // Listas e objetos simples numa linha só (cabe em ~150 KB).
  return jsonCompacto(relatorio);
}

function gravarDados(): void {
  baixarTexto(`galapago-teste-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, snapshot(), 'application/json');
}

async function copiarRegistro(): Promise<void> {
  await copiarTexto(snapshot());
}

function processar(evs: EventoGesto[]): void {
  if (!corpo || !mundo) return;
  for (const ev of evs) {
    if (ev.gesto === 'trajetoria') {
      // E1b: cada comando custa sono; apagada, ela ignora.
      if (!sobrevivencia.comando()) {
        corpo.dedoNoTraco = tracoStarted = false;
        continue;
      }
      const pts = pontosMundoGest();
      if (pts.length >= 2) {
        const feito = tracarDoDedo(corpo, sobrevivencia, pts, mundo, !tracoStarted, alvos) === TRACO_JA_ANDADO;
        corpo.dedoNoTraco = tracoStarted = false;
        // Soltar o dedo parado no fim do traço que ela já andou não manda nada: a ida sozinha segue.
        if (feito) continue;
        corpo.finalizarRota(alvos);
        // E3b: o instinto pode ignorar o traço que a afasta da comida; a afinidade baixa, largá-lo.
        sobrevivencia.aoTraco('fim', paraCena(pts[pts.length - 1]));
      }
      corpo.dedoNoTraco = tracoStarted = false;
      continue;
    }
    const pm = pontosMundo(ev.pontos);
    if (ev.gesto === 'toque') {
      tratarToque(pm[pm.length - 1] ?? null);
      continue;
    }
    const cmd = traduzir({ ...ev, pontos_mundo: pm, alvo: pm[pm.length - 1] ?? corpo.pos }, gestosJson.mapa);
    if (!cmd || !sobrevivencia.comando(cmd.acao)) continue;
    corpo.comandar(cmd as ComandoCorpo, mundo, alvos);
  }
}

/**
 * E2b — os TOCÁVEIS de agora (px da sim): a presa e os caçadores (inimigos, com
 * SOBREVIVÊNCIA), a comida marcada (ou a que estiver sob o dedo) e o próprio
 * animal. `ponto` acha a comida sob o dedo (o comível mais perto, ao alcance).
 */
function tocaveisAgora(ponto: Vec2 | null): Tocavel[] {
  const out: Tocavel[] = [];
  if (!corpo) return out;
  for (const quem of QUEM) {
    const b = perigoView?.bicho(quem);
    if (b) out.push({ id: ID_BICHO[quem], tipo: 'inimigo', ...vistoEm(simDeMundo(b.x, b.z), RAIO_BICHO[quem]) });
  }
  if (comidaMarcada) out.push({ id: comidaMarcada.id, tipo: 'comida', pos: simDeMundo(comidaMarcada.x, comidaMarcada.z), raio: raioDaComida(comidaMarcada) });
  if (ponto && sobrevivencia.ligada() && tempo) {
    const l = localDe(ponto);
    const chaoDali = alturaChaoEm({ x: l.x, z: l.y });
    const achado = procurarComida(l.x, chaoDali, l.y, fracaoDoAno(tempo.estado()), 0.9 * rig.folgaDoPonto(l.x, chaoDali, l.y), 2.2);
    if (achado) {
      const id = `comida:${achado.x.toFixed(2)},${achado.z.toFixed(2)}`;
      especieDaComida.clear();
      especieDaComida.set(id, achado.especie);
      if (id !== comidaMarcada?.id) out.push({ id, tipo: 'comida', pos: simDeMundo(achado.x, achado.z), raio: raioDaComida(achado) });
    }
  }
  out.push({ id: 'animal', tipo: 'animal', ...vistoEm({ ...corpo.pos }, 12) });
  return out;
}

function raioDaComida(l: { x: number; z: number }): number {
  return raioDoToque(6, rig.folgaDoPonto(l.x, alturaChaoEm(l), l.z));
}

/** O meio do corpo de um animal, em m acima do pé (o toque mira o que se vê, não o pé). */
const MEIO_CORPO_M = 0.45;
/** O pé (px da sim), onde o meio do corpo aparece no plano em que `mundoDeTela` lê o dedo, e o raio do toque, que na CÂMERA PRÓXIMA cresce para o que está longe. */
function vistoEm(pos: Vec2, raio: number): { pos: Vec2; visto: Vec2; raio: number } {
  const chao = corpo ? alturaChaoEm(paraCena(corpo.pos)) : 0;
  const c = paraCena(pos);
  const meio = alturaCorpoEm(c, profNadoDela()) + MEIO_CORPO_M;
  rig.rumoDoOlhar(c.x, meio, c.z, _vTela);
  const k = rig.folgaDoPonto(c.x, meio, c.z);
  return { pos, visto: pontoVisto(pos, meio - chao, _vTela, PX), raio: raioDoToque(raio, k) };
}

/** O raio (px da sim) com que a folga do dedo, fixa no chão, vale `k` vezes mais. */
function raioDoToque(raio: number, k: number): number {
  return (raio + FOLGA_TOQUE_PX) * k - FOLGA_TOQUE_PX;
}

/** Ponto de mundo (m) → px da sim (local da janela). */
function simDeMundo(x: number, z: number): Vec2 {
  return { x: (x - origemMundo.x) * PX, y: (z - origemMundo.y) * PX };
}

/** Manda ela andar pelo traço `pontos` (px da sim) até o último; devolve a resposta do corpo. */
function moverPara(pontos: Vec2[]): string {
  if (!corpo || !mundo) return 'recusado:sem_corpo';
  return corpo.comandar({ acao: 'mover', alvo: pontos[pontos.length - 1], pontos } as ComandoCorpo, mundo, alvos);
}

/** Põe ela no ponto de mundo (m), sem rota (os botões de TELEPORTE). */
function porNoPonto(x: number, z: number): void {
  if (!corpo) return;
  corpo.porEm(simDeMundo(x, z));
}

/** B54: ela cabe ali (mundo), no seco, dentro da janela e fora de árvore, pedra e tronco? */
function chaoLivre(x: number, z: number): boolean {
  return profundidadeAguaEm(x, z) < 0.04 && cabeAli(x, z);
}
/** Idem, no seco ou na água. */
function cabeAli(x: number, z: number): boolean {
  if (!mundo || !corpo) return false;
  const p = simDeMundo(x, z), celula = mundo.celulaDe(p);
  if (!mundo.dentro(celula) || mundo.bloqueio(celula, SUPERFICIE) === 'terreno') return false;
  const corpoPx = corpo.limitesContato().raioCorpo * PX;
  return !colisoresDe(mundo).perto(p, p, 2 * PX).some((c) => distanciaAoEixo(p, c) < c.raio + corpoPx);
}

/** B54: o chão `livre` a `dist` m do alvo mais perto que tem um, no rumo `rumo` se der; `d` = a distância até o alvo. */
function aoLadoDoMaisPerto(alvos: readonly { x: number; z: number }[], de: { x: number; z: number }, dist: number, rumo: number, livre = chaoLivre): { x: number; z: number; d: number } | null {
  for (const { a, d } of alvos.map((a) => ({ a, d: Math.hypot(a.x - de.x, a.z - de.z) })).sort((p, q) => p.d - q.d)) {
    const p = pontoAoLado(a, dist, rumo, livre);
    if (p) return { ...p, d };
  }
  return null;
}

/** Adianta `segundos` de chuva na água da janela, de uma vez. */
function choverAgora(intensidade: number, segundos: number): void {
  if (!agua) return;
  for (let k = 0; k < Math.round(segundos * 30); k++) {
    chover(agua, intensidade, 1 / 30, passoChuva++);
    agua.passo(1 / 30);
  }
}

/**
 * Ela no miolo da janela (fora da margem que troca), nenhuma troca em preparo e todo chunk
 * montado: a pedra, o tronco e a moita só existem para os botões depois disso.
 */
const janelaEmVoltaDela = (): boolean => faltaMontar() === 0;
/** Quantos chunks da janela faltam montar; -1: ela não está no miolo ou há troca em preparo. */
function faltaMontar(): number {
  if (!corpo || !mapaJanela || !cenaJanela || coordenador?.pendente) return -1;
  const { largura, altura, origem: [ox, oz] } = mapaJanela, x = corpo.pos.x / PX, z = corpo.pos.y / PX;
  if (Math.min(x, z, largura - x, altura - z) < MARGEM_JANELA) return -1;
  let faltam = 0;
  for (let a = 0; a < largura; a += TAMANHO_CHUNK) for (let b = 0; b < altura; b += TAMANHO_CHUNK) {
    if (!cenaJanela.chunkMontado((ox + a) / TAMANHO_CHUNK, (oz + b) / TAMANHO_CHUNK)) faltam++;
  }
  return faltam;
}
/** Sem nada andar na fila por isto (ms), o que falta montar está fora da vista e ninguém vai pedir. */
const FILA_QUIETA_MS = 5000;
let filaVista = { estado: '', desde: 0 };
/** MAPA DE TESTES: a janela em volta dela inteira e nada em preparo, ou a fila quieta (parada, ela não pede o que a vista não toca). */
function janelaPronta(): boolean {
  const faltam = faltaMontar(), pre = coordenador?.prefetch;
  if (faltam < 0) return false;
  if (!faltam && (pre?.fase ?? 'pronto') === 'pronto') return true;
  const estado = `${String(mapaJanela?.origem)} ${faltam} ${String(pre?.origem)} ${String(pre?.fase)}`, agora = performance.now();
  if (estado !== filaVista.estado) filaVista = { estado, desde: agora };
  return agora - filaVista.desde >= FILA_QUIETA_MS;
}
/** B54: os lugares que a janela não tem são procurados nas seguintes. */
const procuraLugar = new ProcuraLugar({
  onde: () => (corpo ? paraCena(corpo.pos) : { x: 0, z: 0 }),
  por: (p) => porNoPonto(p.x, p.z),
  pronta: janelaEmVoltaDela,
  mandou: () => !!corpo?.emRota(),
  depois: (f, ms) => void setTimeout(f, ms),
});
for (const caixa of ['lugaresBox', 'momentosBox']) {
  document.getElementById(caixa)?.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest('button');
    if (b && procuraLugar.apertou(b)) ev.stopPropagation();
  }, true);
}
/** B54: além da janela, o próximo ponto na água do `tipo` (ou de qualquer), a `dentro` m da beira ao menos. */
const naAguaAlem = (tipo: 'rio' | 'lago' | null, dentro = 0, mata = 0): Proximo => (vistos) => {
  const semente = mapaJanela?.semente ?? 42;
  return pontoAlem(vistos, (x, z) => {
    const { agua, borda } = aguaComBordaEm(x, z, semente);
    return !!agua && borda >= dentro && (!tipo || agua.tipo === tipo) && (mata <= 0 || mataEm(x, z, semente) >= mata);
  });
};
/** Idem, em qualquer chão seco. */
const naTerraAlem: Proximo = (vistos) => pontoAlem(vistos, (x, z) => aguaComBordaEm(x, z, mapaJanela?.semente ?? 42).borda < -2);
/** Idem, no miolo da mata, longe da água. */
const naMataAlem: Proximo = (vistos) => {
  const semente = mapaJanela?.semente ?? 42;
  return pontoAlem(vistos, (x, z) => mataEm(x, z, semente) >= MATA_LUGAR && aguaComBordaEm(x, z, semente).borda <= -MEIO_LONGE_AGUA);
};

/** As árvores da janela (mundo), as que os lugares do TELEPORTE prometem. */
const arvoresDaJanela = (mapa: MapaGerado): VegetacaoMapa['arvores'] => (vegetacaoDoMapa.get(mapa) ?? gerarVegetacaoDaJanela(mapa)).arvores;

/** Dos pontos em volta de uma pedra ou tronco: o primeiro no raso (4 a 45 cm). */
const pontoRaso = (pts: [number, number][]): [number, number] | undefined =>
  pts.find(([x, z]) => { const p = profundidadeAguaEm(x, z); return p >= 0.04 && p <= 0.45; });
/** O primeiro deles no seco. */
const pontoSeco = (pts: [number, number][]): [number, number] | undefined =>
  pts.find(([x, z]) => profundidadeAguaEm(x, z) < 0.04);

/**
 * E2b — o TOQUE só vale num alvo válido: marca (trava de mira), desmarca
 * (de novo no marcado) ou, com um inimigo marcado, ATIRA (fogo, se ligado no
 * seletor); sem inimigo marcado, no meio de um traço e com fogo, atira para o
 * destino dele (R42). Senão, o toque no vazio não faz nada. Cada ação custa sono.
 */
function tratarToque(pontoEvento: Vec2 | null): void {
  if (!corpo || !mundo) return;
  // o retrato do instante em que o dedo saiu (até 1 s antes), senão o de agora
  const solto = toqueSolto && nowMs() - toqueSolto.t < 1000 ? toqueSolto : null;
  toqueSolto = null;
  const ponto = solto ? solto.ponto : pontoEvento;
  const tocaveis = solto ? solto.tocaveis : tocaveisAgora(ponto);
  const destino = solto ? solto.destino : corpo.destinoDoTraco(); // R42
  const comFogo = habilidades.fogo && sobrevivencia.podeHabilidade();
  const r = resolverToque(ponto, tocaveis, corpo.marcaId, FOLGA_TOQUE_PX, destino, comFogo);
  if (r.acao === 'nada') return;
  if (!sobrevivencia.comando(r.acao)) return;
  // E3b: o toque no próprio animal a faz deitar (com sono) ou acordar.
  if (r.acao === 'animal') {
    sobrevivencia.toqueNoAnimal();
    return;
  }
  if (r.acao === 'marcar') {
    corpo.marcar(r.id);
    const t = tocaveis.find((x) => x.id === r.id);
    comidaMarcada = r.tipo === 'comida' && t
      ? { id: r.id, ...paraCena(t.pos), especie: especieDaComida.get(r.id) ?? '' }
      : null;
    return;
  }
  if (r.acao === 'desmarcar') {
    corpo.marcar('');
    comidaMarcada = null;
    return;
  }
  // tiro = fogo; FOGO desligado no seletor (ou fome zerada): a mesma carga
  // solta no inimigo marcado só um ROSNADO, sem projétil e sem gastar fome.
  corpo.tiroComElemento = comFogo;
  // a fome é gasta no disparo (`tiro:disparo`, no laço): a carga desfeita não custa nada
  corpo.comandar({ acao: 'tiro', alvo: corpo.pos, pontos: [], destino: r.id === '' ? destino : undefined } as ComandoCorpo, mundo, alvos);
}

/**
 * E2b — um quadro da marca: os bichos andam (os alvos seguem) e a marca sai
 * sozinha quando o alvo some (o bicho foi embora, morreu, a comida foi comida).
 */
function quadroDaMarca(): void {
  if (!corpo) return;
  for (const [i, quem] of QUEM.entries()) {
    const b = perigoView?.bicho(quem);
    const a = bichosAlvo[i];
    if (b) a.pos = simDeMundo(b.x, b.z);
  }
  sincronizarAlvos(alvos, bichosAlvo);
  if (corpo.marcaId === '') return;
  if (comidaMarcada && corpo.marcaId === comidaMarcada.id) {
    // a comida comida (ou fora da época) deixa de existir sob a marca
    if ((marcaQuadros = (marcaQuadros + 1) % 15) !== 0) return;
    const l = { x: comidaMarcada.x, z: comidaMarcada.z };
    const ainda = tempo ? procurarComida(l.x, alturaChaoEm(l), l.z, fracaoDoAno(tempo.estado()), 0.3, 2.2) : null;
    // a marca que não é de bicho inimigo sai também quando o alvo sai da tela
    if (!ainda || !sobrevivencia.ligada() || !naTelaMundo(l.x, alturaChaoEm(l), l.z)) {
      corpo.marcar('');
      comidaMarcada = null;
    }
    return;
  }
  if (!marcaValida(corpo.marcaId, tocaveisAgora(null))) corpo.marcar('');
}
let marcaQuadros = 0;
const _vTela = new THREE.Vector3();
/** E2b: o ponto de mundo (m) cai dentro da tela? */
function naTelaMundo(x: number, y: number, z: number): boolean {
  _vTela.set(x, y, z).project(rig.camera);
  return Math.abs(_vTela.x) <= 1 && Math.abs(_vTela.y) <= 1 && _vTela.z <= 1;
}
/** E2b: o ponto e os tocáveis do instante em que o dedo do toque saiu. */
let toqueSolto: { ponto: Vec2 | null; tocaveis: Tocavel[]; destino: Vec2 | null; t: number } | null = null;
/** Um traço começou: a câmera volta a seguir o caminho, e o toque de antes dele já não atira para o caminho velho. */
function comecouTraco(): void {
  cameraAuto.tracoNovo();
  if (toqueSolto) toqueSolto.destino = null;
}

/** E2b: liga ou desliga uma habilidade do seletor (e grava). */
document.getElementById('chamarBichos')?.addEventListener('click', () => perigoView?.chamar());
// B43 (c): o carnívoro perto dela (com SOBREVIVÊNCIA), para testar a corrida.
document.getElementById('predadorPerto')?.addEventListener('click', () => perigoView?.predadorPerto());
// E4b-1 (teste): o caçador com o lugar perto dela; o motivo forçado (NATURAL → FOME → TERRITÓRIO → DISPUTA → CRIA).
for (const [botao, esp] of [['chamarCarnivoro', 'carnivoro'], ['chamarHerbivoro', 'herbivoro']] as const) {
  document.getElementById(botao)?.addEventListener('click', (ev) => {
    const ok = !!perigoView?.trazer(esp);
    const nome = esp === 'carnivoro' ? 'CARNÍVORO' : 'HERBÍVORO';
    (ev.currentTarget as HTMLElement).textContent = ok ? `${nome} PERTO (TESTE)` : `${nome} PERTO: LIGUE SOBREVIVÊNCIA`;
  });
}
// E4b-2 (teste): as saídas; esconder e terreno também a levam ao abrigo ou à água funda (ou ponte) mais perto.
for (const [botao, t] of [['testeCeder', 'ceder'], ['testeEsconder', 'esconder'], ['testeTerreno', 'terreno'],
  ['testeIntimidar', 'intimidar'], ['testeTrato', 'trato']] as const) {
  document.getElementById(botao)?.addEventListener('click', (ev) => {
    const alvo = t === 'esconder' ? procurarPerto(18, abrigoParaEsconder)
      : t === 'terreno' ? procurarPerto(24, (x, z) => ponteEm(x, z) !== null || profundidadeAguaEm(x, z) > 0.4) : null;
    if (alvo) moverPara([simDeMundo(alvo.x, alvo.z)]);
    (ev.currentTarget as HTMLElement).textContent = perigoView?.testeSaida(t as TesteSaida) ?? 'LIGUE SOBREVIVÊNCIA';
  });
}
// R14 (teste): leva ela à moita ou ao arbusto mais perto (até 30 m); parada dentro, fica escondida.
document.getElementById('testeLevarMoita')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mundo) return;
  const aqui = paraCena(corpo.pos);
  const p = abrigoMaisPerto(abrigosDePe(), aqui.x, aqui.z, 30);
  if (!p) {
    procuraLugar.alem(b, 'LEVAR A UMA MOITA', naTerraAlem);
    return;
  }
  // B54: posta ao lado, ela só anda o último metro; a pé desde longe podia parar no caminho.
  const ao = pontoAoLado(p, p.raio + 1, rig.yaw, chaoLivre);
  if (!ao) {
    procuraLugar.alem(b, 'LEVAR A UMA MOITA', naTerraAlem);
    return;
  }
  porNoPonto(ao.x, ao.z);
  moverPara([simDeMundo(p.x, p.z)]);
  b.textContent = `LEVAR A UMA MOITA: ${NOME_ABRIGO[p.especie] ?? p.especie.toUpperCase()} A ${Math.round(Math.hypot(p.x - aqui.x, p.z - aqui.z))} M`;
});
// R14b (teste): põe ela ao lado da moita da beira de rio ou lago mais perto (na janela), de frente para ela.
document.getElementById('testeMoitaBeira')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo) return;
  const aqui = paraCena(corpo.pos);
  const p = abrigoMaisPerto(abrigosDePe().filter((a) => a.especie === 'moita_beira' && !a.mata), aqui.x, aqui.z, Infinity);
  if (!p) {
    procuraLugar.alem(b, 'LEVAR A UMA MOITA DA BEIRA', naAguaAlem(null));
    return;
  }
  const d = Math.hypot(p.x - aqui.x, p.z - aqui.z);
  // A 1,2 raio da borda, no seco, do lado da câmera se der: a moita e a mancha à frente dela.
  const ao = pontoAoLado(p, p.raio * 2.2, rig.yaw, chaoLivre);
  if (!ao) {
    procuraLugar.alem(b, 'LEVAR A UMA MOITA DA BEIRA', naAguaAlem(null));
    return;
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `LEVAR A UMA MOITA DA BEIRA: ${Math.round(d)} M`;
});
// FL1 (teste): põe ela no meio da mata (floresta longe da água) ou na beira de um rio dentro da mata, o mais perto na janela.
for (const [botao, qual, nome] of [['testeMeioMata', 'meio', 'LEVAR AO MEIO DA MATA'], ['testeBeiraMata', 'beira', 'LEVAR À BEIRA DE RIO NA MATA']] as const) {
  document.getElementById(botao)?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela) return;
    const aqui = paraCena(corpo.pos);
    const p = lugarNaMata(mapaJanela, qual, aqui.x, aqui.z, arvoresDaJanela(mapaJanela), rig.yaw, chaoLivre);
    if (!p) {
      procuraLugar.alem(b, nome, qual === 'meio' ? naMataAlem : naAguaAlem('rio', 0, MATA_LUGAR));
      return;
    }
    porNoPonto(p.x, p.z);
    rig.setHeight(ALTURA_CAMERA_MAX);
    b.textContent = `${nome}: ${Math.round(Math.hypot(p.x - aqui.x, p.z - aqui.z))} M · ${CHAO_MATA.fator}×`;
  });
}
// R27 (teste): leva ela ao lado do monte de grama alta mais perto na janela.
document.getElementById('testeGramaAlta')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos);
  const m = monteMaisPerto(mapaJanela, aqui.x, aqui.z);
  const ao = m && pontoAoLado(m, m.raio + 0.9, rig.yaw, chaoLivre);
  if (!m || !ao) {
    procuraLugar.alem(b, 'LEVAR À GRAMA ALTA', naTerraAlem);
    return;
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `LEVAR À GRAMA ALTA: ${Math.round(Math.hypot(m.x - aqui.x, m.z - aqui.z))} M`;
});
// B50 (teste): leva ela ao lado do salgueiro mais perto da janela (as cortinas em pêndulo).
document.getElementById('testeSalgueiro')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos);
  // Do lado da câmera se der, no seco (B54: o salgueiro da margem a punha na água).
  const ao = aoLadoDoMaisPerto(arvoresDaJanela(mapaJanela).filter((a) => a.especie === 'salgueiro' && !a.especieF1), aqui, 3, rig.yaw);
  if (!ao) {
    procuraLugar.alem(b, 'LEVAR A UM SALGUEIRO', naAguaAlem(null));
    return;
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `LEVAR A UM SALGUEIRO: ${Math.round(ao.d)} M`;
});
// AC17 (TELEPORTE › LUGARES): a árvore da margem mais perto com a água entre
// ela e a câmera (o reflexo dela cai no lago); ela fica no seco do lado da câmera.
document.getElementById('testeLagoArvores')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos), arvores = arvoresDaJanela(mapaJanela), semente = mapaJanela.semente;
  const r = beiraComReflexo(arvores, aqui.x, aqui.z,
    { x: Math.sin(rig.yaw), z: Math.cos(rig.yaw) }, profundidadeAguaEm, (x, z) => aguaFixaEm(x, z, semente)?.tipo === 'lago', chaoLivre);
  // a árvore prometida aparece no zoom de partida
  if (r) rig.setHeight(ALTURA_CAMERA_MAX);
  if (!r) {
    // B54: sem árvore do outro lado da água, a margem de lago com árvore na tela.
    const p = lugarNaMata(mapaJanela, 'lago', aqui.x, aqui.z, arvores, rig.yaw, chaoLivre);
    if (!p) {
      procuraLugar.alem(b, 'LEVAR À BEIRA DO LAGO COM ÁRVORES', naAguaAlem('lago'));
      return;
    }
    porNoPonto(p.x, p.z);
    rig.setHeight(ALTURA_CAMERA_MAX);
    b.textContent = `LEVAR À BEIRA DO LAGO COM ÁRVORES: ${Math.round(Math.hypot(p.x - aqui.x, p.z - aqui.z))} M (SEM REFLEXO)`;
    return;
  }
  porNoPonto(r.lobo.x, r.lobo.z);
  b.textContent = `LEVAR À BEIRA DO LAGO COM ÁRVORES: ${Math.round(Math.hypot(r.arvore.x - aqui.x, r.arvore.z - aqui.z))} M`;
});
// AG1b (teste): o encontro de riacho com lago mais perto (até 120 m), onde a
// 0.1.175 mostrou a lâmina sobre a lama e o riacho em degraus: ela fica no lago,
// ao lado da boca do riacho.
document.getElementById('testeRiachoLago')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos);
  const semente = mapaJanela.semente;
  const r = encontroRioLago((x, z) => aguaFixaEm(x, z, semente), aqui.x, aqui.z);
  if (!r) {
    const agua = (x: number, z: number) => aguaFixaEm(x, z, semente);
    // A grade da busca é larga: basta o encontro estar perto de um ponto com água.
    procuraLugar.alem(b, 'LEVAR AO RIACHO QUE ENCONTRA O LAGO', (vistos) => pontoAlem(vistos, (x, z) => !!agua(x, z) && !!encontroRioLago(agua, x, z, 8)));
    return;
  }
  porNoPonto(r.lago[0], r.lago[1]);
  b.textContent = `LEVAR AO RIACHO QUE ENCONTRA O LAGO: ${Math.round(Math.hypot(r.lago[0] - aqui.x, r.lago[1] - aqui.z))} M`;
});
// CB5 (TELEPORTE › LUGARES): a água turva do pântano (a cratera e a cheia ali).
document.getElementById('testePantano')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos), semente = mapaJanela.semente;
  // A busca vai longe e pode levar um segundo: o rótulo avisa antes.
  b.textContent = 'LEVAR A UM PÂNTANO: PROCURANDO…';
  setTimeout(() => {
    if (!corpo) return;
    const p = pantanoPerto((x, z) => aguaFixaEm(x, z, semente), aqui.x, aqui.z);
    if (!p) {
      b.textContent = 'LEVAR A UM PÂNTANO: NENHUM ATÉ 600 M';
      return;
    }
    porNoPonto(p[0], p[1]);
    b.textContent = `LEVAR A UM PÂNTANO: ${Math.round(Math.hypot(p[0] - aqui.x, p[1] - aqui.z))} M`;
  }, 60);
});
// R30 (TELEPORTE › LUGARES): a margem da água branca cheia mais perto, para ouvir a corredeira no volume dela.
document.getElementById('testeCorredeira')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo || !mapaJanela) return;
  const m = mapaJanela, aqui = paraCena(corpo.pos);
  const margemDe = (p: { x: number; z: number }): { x: number; z: number } | null => pontoAoLado(p, 2, rig.yaw, chaoLivre);
  const p = corredeiraMaisPerto({ x: m.origem[0], z: m.origem[1], largura: m.largura, altura: m.altura }, aqui.x, aqui.z, aguaSomEm, (q) => !!margemDe(q));
  const ao = p && margemDe(p);
  if (!ao) {
    procuraLugar.alem(b, 'LEVAR A UMA CORREDEIRA', (vistos) => pontoAlem(vistos, (x, z) => {
      const a = aguaQueSoa(aguaFixaEm(x, z, m.semente));
      return !!a && Math.max(a.branca, a.queda) >= CORREDEIRA_LUGAR;
    }));
    return;
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `LEVAR A UMA CORREDEIRA: ${Math.round(Math.hypot(ao.x - aqui.x, ao.z - aqui.z))} M`;
});
// R33 (TELEPORTE › LUGARES): a vitória-régia mais perto, com ela na água ao lado.
document.getElementById('testeVitoriaRegia')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement, nome = 'LEVAR ÀS VITÓRIAS-RÉGIAS';
  if (!corpo || !mapaJanela) return;
  const aqui = paraCena(corpo.pos), { origem: [ox, oz], largura, altura, semente } = mapaJanela;
  const nenufares = plantasDaBeiraDoRelevo(ox, oz, ox + largura, oz + altura, semente).filter((p) => p.tipo === 'nenufar'
    && Math.hypot(p.x - aqui.x, p.z - aqui.z) > 2 && Math.min(p.x - ox, p.z - oz, ox + largura - p.x, oz + altura - p.z) > 6);
  // Na água: em terra não há onda, só o empurrão.
  const ao = aoLadoDoMaisPerto(nenufares, aqui, 1.1, rig.yaw, (x, z) => profundidadeAguaEm(x, z) > 0.1 && cabeAli(x, z));
  if (!ao) { procuraLugar.alem(b, nome, naAguaAlem('lago', 1)); return; }
  porNoPonto(ao.x, ao.z);
  b.textContent = `${nome}: ${Math.round(ao.d)} M`;
});
// DS10 (TELEPORTE › LUGARES): a poça de chuva no gramado mais perto; sem nenhuma, chove na hora até encher.
// O clima fica em CHUVA, na estação dela (como no botão CLIMA): no tempo aberto a poça seca em menos de um minuto, e no inverno cairia neve.
document.getElementById('testePocaGramado')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement, nome = 'LEVAR A UMA POÇA NO GRAMADO';
  if (!corpo || !agua || !mapaJanela || !world?.grama) return;
  const daJanela = agua, { origem } = mapaJanela, aqui = paraCena(corpo.pos), grama = world.grama.mascara.image.data as Uint8Array;
  const pelado = (x: number, z: number): boolean => edicoesRelevo.length > 0 && fundoDeCratera(craterasAtuais(edicoesRelevo), x, z);
  const noGramado = (x: number, z: number): boolean => chaoLivre(x, z) && !pelado(x, z)
    && grama[Math.floor(z - origem[1]) * daJanela.largura + Math.floor(x - origem[0])] > 0;
  const achar = (): ReturnType<typeof aoLadoDoMaisPerto> => aoLadoDoMaisPerto(pocasNoGramado(daJanela, grama, origem, pelado), aqui, 1.5, rig.yaw, noGramado);
  let ao = achar();
  for (let k = 0; !ao && k < 4; k++) {
    choverAgora(1, 10);
    ao = achar();
  }
  if (!ao) { procuraLugar.alem(b, nome, naTerraAlem); return; }
  const chuva = opcoesClima.findIndex((o) => o.estado === 'chuva');
  if (chuva >= 0) {
    climaForcado = chuva + 1;
    porClimaForcado();
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `${nome}: ${Math.round(ao.d)} M`;
});
// M0/B54/MA1/MA4 (TELEPORTE › LUGARES): os lugares da montanha e as formações dela, um por toque.
const PARADA_MONTANHA = { pe: 'NO PÉ DO PAREDÃO', borda: 'NA BORDA DO PAREDÃO', cume: 'NO CUME', subida: 'NA RAMPA QUE SOBE AO CUME',
  nascente: 'NA NASCENTE MAIS ALTA', cachoeira: 'NO PÉ DA MAIOR CACHOEIRA', lago: 'NO LAGO MAIS ALTO',
  margemPedra: 'MARGEM DE PEDRA', margemSuave: 'ENTRADA SUAVE DE SEIXO', margemComum: 'MARGEM COMUM NO PLATÔ', travessia: 'TRAVESSIA DE PEDRAS' } as const;
/** O giro que põe a câmera atrás de quem olha para `olhar`. */
const yawAtrasDe = (olhar: readonly [number, number]): number => Math.atan2(-olhar[0], -olhar[1]);
const PARADA_FORMACAO = { gigante: 'PAREDÃO GIGANTE', pinaculo: 'PINÁCULO', arco: 'ARCO', laje: 'LAJE' } as const;
function botaoDaMontanha(id: string, titulo: string, proximo: (semente: number) => Promise<{ x: number; z: number; olhar: readonly [number, number]; rotulo: string } | null>): void {
  let esperando = false;
  document.getElementById(id)?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela || esperando) return;
    esperando = true;
    b.textContent = `${titulo}: PROCURANDO…`;
    // O plano ainda no Worker: espera por ele, sem fazer a conta (segundos) de novo.
    const semente = mapaJanela.semente;
    void (planoNoWorker ?? Promise.resolve()).then(() => proximo(semente)).catch(() => null).then((p) => {
      esperando = false;
      if (!p) b.textContent = `${titulo}: NÃO ACHOU, TOQUE DE NOVO`;
      if (!p || !corpo || !mapaJanela) return;
      porNoPonto(p.x, p.z);
      corpo.olhar = v2(p.olhar[0], p.olhar[1]);
      rig.yaw = yawAtrasDe(p.olhar);
      b.textContent = `${titulo}: ${p.rotulo} · CHEGANDO`;
    });
  });
}
let paradaMontanha = 0;
botaoDaMontanha('testePeMontanha', 'MONTANHA', async (semente) => {
  const N = NOMES_DA_MONTANHA, p = (await procurarNaMontanha({ lugarDe: semente, nomes: [...N.slice(paradaMontanha), ...N.slice(0, paradaMontanha)] })).lugar;
  if (!p) return null;
  paradaMontanha = (N.indexOf(p.nome) + 1) % N.length;
  return { ...p, rotulo: PARADA_MONTANHA[p.nome] };
});
// A lista de cada volta: na seguinte, outro pináculo, outro arco, outra laje.
let formacoesAVer: LugarDaFormacao[] = [], voltaDasFormacoes = 0;
botaoDaMontanha('testeFormacoes', 'FORMAÇÕES', async (semente) => {
  if (!formacoesAVer.length) formacoesAVer = (await procurarNaMontanha({ lugarDe: semente, volta: voltaDasFormacoes++ })).formacoes;
  const p = formacoesAVer.shift();
  return p ? { ...p, rotulo: `${PARADA_FORMACAO[p.nome]} · ${p.granito ? 'GRANITO' : 'ROCHA EM CAMADAS'}` } : null;
});
// RT8 (TELEPORTE › LUGARES): a colina, o barranco e a ravina mais perto dela; cada toque, outro lugar.
for (const [botao, nome, forma] of [['testeColina', 'LEVAR A UMA COLINA', 'colina'], ['testeBarranco', 'LEVAR A UM BARRANCO', 'barranco'],
  ['testeRavina', 'LEVAR A UMA RAVINA', 'ravina']] as const satisfies readonly (readonly [string, string, FormaDoRelevo])[]) {
  const vistos: { x: number; z: number }[] = [];
  document.getElementById(botao)?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela) return;

    b.textContent = `${nome}: PROCURANDO…`;
    setTimeout(() => {
      if (!corpo || !mapaJanela) return;
      const p = lugarDoRelevo(forma, mapaJanela.semente, paraCena(corpo.pos), vistos);
      if (!p) {
        vistos.length = 0;
        b.textContent = `${nome}: NENHUM PERTO, TOQUE DE NOVO`;
        return;
      }
      vistos.push(p);
      porNoPonto(p.x, p.z);
      corpo.olhar = v2(p.olhar[0], p.olhar[1]);
      rig.yaw = Math.atan2(-p.olhar[0], -p.olhar[1]);
      b.textContent = `${nome}: ${p.alto.toFixed(1).replace('.', ',')} M DE ALTURA`;
    }, 60);
  });
}
// LC2 (TELEPORTE › LUGARES): a serra, uma parada por toque.
{
  const NOME = { topo: 'NO TOPO', encosta: 'NA ENCOSTA', borda: 'NA BORDA COM A MATA', montanha: 'NA PASSAGEM PARA A MONTANHA' } as const;
  let vez = 0;
  document.getElementById('testeSerra')?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela) return;
    b.textContent = 'SERRA: PROCURANDO…';
    setTimeout(() => {
      if (!corpo || !mapaJanela) return;
      const parada = PARADAS_DA_SERRA[vez++ % PARADAS_DA_SERRA.length], p = lugarDaSerra(parada, mapaJanela.semente, paraCena(corpo.pos));
      if (!p) {
        b.textContent = `SERRA: ${NOME[parada]} NÃO HÁ POR PERTO, TOQUE DE NOVO`;
        return;
      }
      porNoPonto(p.x, p.z);
      corpo.olhar = v2(p.olhar[0], p.olhar[1]);
      rig.yaw = yawAtrasDe(p.olhar);
      b.textContent = `SERRA: ${NOME[parada]}`;
    }, 60);
  });
}
// LC5 (TELEPORTE › LUGARES): a mata em zonas, uma parada por toque.
{
  const NOME = { bosque: 'NO BOSQUE', borda: 'NA BORDA', clareira: 'NA CLAREIRA', trilha: 'NA TRILHA DE BICHO', velha: 'NA ÁRVORE VELHA' } as const;
  let vez = 0;
  document.getElementById('testeMataLugares')?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela) return;
    b.textContent = 'MATA: PROCURANDO…';
    setTimeout(() => {
      if (!corpo || !mapaJanela) return;
      const parada = PARADAS_DA_MATA[vez++ % PARADAS_DA_MATA.length], p = lugarDaMata(parada, mapaJanela.semente, paraCena(corpo.pos));
      if (!p) {
        b.textContent = `MATA: ${NOME[parada]} NÃO HÁ POR PERTO, TOQUE DE NOVO`;
        return;
      }
      porNoPonto(p.x, p.z);
      corpo.olhar = v2(p.olhar[0], p.olhar[1]);
      rig.yaw = yawAtrasDe(p.olhar);
      b.textContent = `MATA: ${NOME[parada]}`;
    }, 60);
  });
}
// B60 (TELEPORTE › LUGARES): onde a água fica mais alta no ar com a MARGEM FIRME desligada; cada toque, outro lugar.
{
  const nome = 'LEVAR À ÁGUA ACIMA DA TERRA', vistos: { x: number; z: number }[] = [];
  document.getElementById('testeLaminaBeira')?.addEventListener('click', (ev) => {
    const b = ev.currentTarget as HTMLElement;
    if (!corpo || !mapaJanela) return;
    b.textContent = `${nome}: PROCURANDO…`;
    setTimeout(() => {
      if (!corpo || !mapaJanela) return;
      const p = lugarDaLamina(mapaJanela.semente, paraCena(corpo.pos), vistos);
      if (!p) {
        vistos.length = 0;
        b.textContent = `${nome}: NENHUM PERTO, TOQUE DE NOVO`;
        return;
      }
      vistos.push(p);
      porNoPonto(p.x, p.z);
      corpo.olhar = v2(p.olhar[0], p.olhar[1]);
      rig.yaw = Math.atan2(-p.olhar[0], -p.olhar[1]);
      b.textContent = `${nome}: ${Math.round(p.alto * 100)} CM SEM A MARGEM FIRME`;
    }, 60);
  });
}
// CAM1 (teste): põe ela logo ATRÁS da árvore de fruto mais perto (até 80 m),
// do lado oposto ao da câmera: a copa fica entre as duas e some no cone, com
// os frutos do galho junto.
document.getElementById('testeArvoreFrutos')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget as HTMLElement;
  if (!corpo) return;
  const aqui = paraCena(corpo.pos);
  // A câmera fica em +(sen yaw, cos yaw) do foco: ela vai 2,5 m para o outro lado.
  const ao = aoLadoDoMaisPerto(arvoresDeFrutoPerto(aqui.x, aqui.z, 80), aqui, 2.5, rig.yaw + Math.PI);
  if (!ao) {
    procuraLugar.alem(b, 'LEVAR A UMA ÁRVORE COM FRUTOS', naTerraAlem);
    return;
  }
  porNoPonto(ao.x, ao.z);
  b.textContent = `LEVAR A UMA ÁRVORE COM FRUTOS: ${Math.round(ao.d)} M`;
});
document.getElementById('motivoTeste')?.addEventListener('click', (ev) => {
  CACADORES_TESTE.motivo = proximoMotivo(CACADORES_TESTE.motivo);
  (ev.currentTarget as HTMLElement).textContent = `MOTIVO (TESTE): ${rotuloMotivo(CACADORES_TESTE.motivo)}`;
  // A disputa precisa de comida: chama a presa.
  if (CACADORES_TESTE.motivo === 'disputa') perigoView?.chamar();
});

function trocarHabilidade(h: Habilidade): void {
  habilidades = { ...habilidades, [h]: !habilidades[h] };
  gravarPreferencia(chaveHabilidade(h), habilidades[h] ? '1' : '0');
  hud.setHabilidades(habilidades);
  if (imuneAoFogo(habilidades)) sobrevivencia.apagarQueimadura();
}

/**
 * Altura do caminho sobre o chão no ponto: 0,02 fixo mais a neve do splat. A
 * casca de relevo levanta até 0,22 (e a vala só afunda onde a trilha é
 * repetida), então o pontilhado e o marcador têm de subir com ela — antes
 * ficavam em y fixo e sumiam embaixo do branco (2026-11-30).
 */
function alturaCaminho(l: { x: number; z: number }): number {
  // O `PathView` soma +0,09 ao valor; a base do terreno entra aqui para o
  // caminho não ficar enterrado no mundo em chunks.
  const base = alturaChaoGuardada(l);
  return base + (superficie ? 0.02 + 0.26 * superficie.amostrar(l.x, l.z).neve : 0);
}

/**
 * L1.4: os pontinhos da rota ficam nos mesmos (x, z) de um quadro ao outro
 * (amostragem fixa desde o início do traço), e `alturaChaoEm` é pura em
 * (x, z) para a mesma janela e as mesmas edições do relevo: a altura de cada
 * um é guardada e só a neve (viva) é lida de novo. Janela, edição ou laje nova
 * esvazia a memória; o teto de pontos só a esvazia antes.
 */
const chaoDoCaminho = { mapa: null as MapaGerado | null, versao: -1, lajes: -1, n: 0, m: new Map<number, Map<number, number>>() };
function alturaChaoGuardada(l: { x: number; z: number }): number {
  const c = chaoDoCaminho;
  const versao = (mapaJanela?.relevo as { edicoes?: number } | undefined)?.edicoes ?? 0;
  if (c.mapa !== mapaJanela || c.versao !== versao || c.lajes !== versaoDasLajes() || c.n >= 8192) {
    c.mapa = mapaJanela; c.versao = versao; c.lajes = versaoDasLajes(); c.n = 0; c.m.clear();
  }
  let col = c.m.get(l.x);
  if (!col) c.m.set(l.x, (col = new Map()));
  let h = col.get(l.z);
  if (h === undefined) {
    h = alturaComLaje(l.x, l.z);
    col.set(l.z, h);
    c.n++;
  }
  return h;
}

/**
 * O comprimento ATUAL do corpo do lobo em px da sim: o da nascença na escala
 * de agora (as fases do E5 mudam `root.scale` com a SOBREVIVÊNCIA ligada).
 */
function comprimentoLoboPx(): number {
  const w = world?.wolf;
  if (!w || !w.comprimento || !w.escalaNascenca) return 0;
  return w.comprimento * (w.root.scale.x / w.escalaNascenca) * PX;
}

/** O caminho está valendo: ela anda por ele, ou o dedo o desenha e ela obedece. Já andado até o fim, não. */
function caminhoVale(): boolean {
  if (!corpo) return false;
  return corpo.emRota() || (!!gestos?.desenhando() && sobrevivencia.obedece() && !corpo.tracoFeito());
}

function livePath(): void {
  if (!corpo || !mundo || !gestos || !world) return;
  if (gestos.desenhando() && sobrevivencia.obedece()) {
    const pts = pontosMundoGest();
    if (pts.length >= 2) {
      // E3b: com a afinidade baixa ela hesita um pouco antes de seguir.
      tracarDoDedo(corpo, sobrevivencia, pts, mundo, !tracoStarted, alvos);
      tracoStarted = true;
    }
  }
  if (caminhoVale()) {
    pathView?.update(
      corpo.traco,
      corpo.tracoT,
      paraCena,
      alturaCaminho,
      comprimentoLoboPx(),
      corpo.totalTraco()
    );
  } else {
    pathView?.update(
      [],
      0,
      paraCena,
      alturaCaminho
    );
  }
}

/** Escreve semente e canto da janela na URL (o link reconstrói o mesmo mundo). */
function atualizarUrl(): void {
  // Morta, o endereço é o do recomeço (a origem da semente).
  if (!gerente || sobrevivencia.morta()) return;
  const url = new URL(location.href);
  url.searchParams.set('semente', String(gerente.semente));
  url.searchParams.set('x', String(gerente.origem[0]));
  url.searchParams.set('z', String(gerente.origem[1]));
  history.replaceState(null, '', url);
}

/**
 * Rebase de TUDO o que é LOCAL (px) quando a janela anda. O mundo não anda: a
 * cena é desenhada em coordenada de mundo (origem + local), então o mesmo
 * ponto continua no mesmo lugar e a câmera não pula.
 */
function rebasearJanela(dx: number, dz: number): void {
  if (!corpo) return;
  corpo.rebasear(dx * PX, dz * PX);
  cenaJanela?.marcarChaoDaSombra();
  invalidarSombra('rebase');
  for (const p of [posAnterior, vistaAnterior]) {
    p.x -= dx * PX;
    p.y -= dz * PX;
  }
  for (const p of gestoPontosMundo) {
    p.x -= dx * PX;
    p.y -= dz * PX;
  }
  gestoCorpoInicio.x -= dx * PX;
  gestoCorpoInicio.y -= dz * PX;
  // o toque que ainda espera virar evento e os bichos mirados também são locais
  for (const p of [
    ...bichosAlvo.map((b) => b.pos),
    ...(toqueSolto ? [toqueSolto.ponto, toqueSolto.destino, ...toqueSolto.tocaveis.flatMap((t) => [t.pos, t.visto])] : []),
  ]) {
    if (!p) continue;
    p.x -= dx * PX;
    p.y -= dz * PX;
  }
  ultimoCarimbo = null;
}

/** M-L8: o que a fase `dados` deixa pronto para a troca (ver `construir.extras`). */
interface ExtrasJanela {
  mapa: MapaGerado;
  /** Quantos selos havia: com um selo novo depois, a troca refaz. */
  selos: number;
  copas: CopaParticula[];
  fogo: Fogo;
}

/** L4: a vegetação e os extras de cada mapa montado (a troca acha os do mapa novo). */
const vegetacaoDoMapa = new WeakMap<MapaGerado, VegetacaoMapa>();
const extrasDoMapa = new WeakMap<MapaGerado, ExtrasJanela>();
/** B39: as bocas do rastro que o Worker calculou para cada mapa (não dependem dos selos). */
const bocasDoMapa = new WeakMap<MapaGerado, BocasJanela>();
/** A grama da montanha na janela, idem (`relvaDaJanela`). */
const relvaDoMapa = new WeakMap<MapaGerado, Uint8Array>();
/**
 * B52: as bacias que o Worker descreveu para a janela entram na memória da
 * hidrografia daqui (as mesmas contas: a água e a grama saem iguais), antes
 * de qualquer consulta da janela nova. Idempotente.
 */
function instalarBaciasDoEstatico(mapa: MapaGerado, estatico: { bacias?: readonly Bacia[] } | undefined): void {
  if (estatico?.bacias?.length) instalarBacias(mapa.semente, estatico.bacias);
}

/** M-L8: os extras valem com o mesmo mapa e os mesmos selos de quando foram feitos. */
function extrasValidos(extras: unknown): ExtrasJanela | undefined {
  const pronto = extras as ExtrasJanela | undefined;
  return pronto && pronto.selos === edicoesRelevo.length && pronto.mapa === mapaJanela ? pronto : undefined;
}

/**
 * Fogo da janela nova: fichas do mapa/vegetação/selos e, onde as janelas se
 * sobrepõem, o fogo e a queimada da anterior (como a água na B1).
 */
function trocarFogo(vegetacao: VegetacaoMapa, pronto?: Fogo): void {
  if (!mapaJanela) return;
  const anterior = fogo;
  const novo = pronto ?? fogoDaJanela(mapaJanela, vegetacao, edicoesRelevo, fogoJson);
  if (anterior) {
    novo.copiarSobreposicaoDe(anterior, novo.origem[0] - anterior.origem[0], novo.origem[1] - anterior.origem[1]);
  }
  fogo = novo;
  fogoDoMapa = mapaJanela;
}

/**
 * B38: o SOPRO do bote que a grama, a flora e as copas veem (`sim/sopro`):
 * a linha do bote (m, coordenadas da cena), a idade (s) e a força. As fontes
 * do `Vento` (abaixo) só mexem o campo da CPU; sem isto nada se mexia na tela.
 */
let soproBote: SoproDoBote | null = null;

/**
 * B48: as BATIDAS na árvore (`sim/sopro`, `UNIFORME_BATIDA`): o esbarrão da corrida
 * balança só a árvore batida, pela mola do B41 — sem sopro, sem vento visível.
 */
const batidas: Batida[] = [];

/**
 * E3c: derrubar frutos (`frutos_queda.ts`): a rajada do bote e o esbarrão da
 * corrida soltam fruto; o esbarrão gasta sede. O balanço da árvore batida
 * (`baterArvore`) é do laço, com ou sem fruto.
 */
const quedaFrutos = criarQuedaDeFrutos({
  fracao: () => (tempo ? fracaoDoAno(tempo.estado()) : null),
  esbarrao: () => sobrevivencia.esbarrao(),
});

/** Bote → vento (habilidade VENTO): o sopro na linha do bote e um anel de rajadas para fora do corpo. */
function ventoDoBote(): void {
  if (!vento || !corpo) return;
  // E3c: a rajada derruba frutos.
  const de = localDe(corpo._boteDe), ate = localDe(corpo._boteAte);
  quedaFrutos.bote({ x: de.x, z: de.y }, { x: ate.x, z: ate.y });
  // B38: o sopro visível, 1× (escolha do teste guiado do T1; fixo no T1b).
  soproBote = soproDoBote(origemMundo, corpo._boteDe, corpo._boteAte, PX, PULO_VENTO.forca);
  const c = localDe(corpo.pos);
  // R18: o vento da habilidade empurra a microfauna como uma rajada forte.
  abalar('vento', c.x, c.y);
  for (let k = 0; k < PULO_VENTO.fontes; k++) {
    const a = (k / PULO_VENTO.fontes) * Math.PI * 2;
    const dir = { x: Math.cos(a), y: Math.sin(a) };
    vento.adicionarFonte(
      { x: c.x + dir.x * PULO_VENTO.anel, y: c.y + dir.y * PULO_VENTO.anel },
      dir,
      PULO_VENTO.forca,
      PULO_VENTO.raio,
      PULO_VENTO.duracao
    );
  }
}

/** A chuva recente segue a de agora e seca com os dias de jogo do passo; devolve os dias de rebrota (0 com o tempo voltando). */
function avancarChuvaRecente(dt: number): number {
  const dias = tempo ? tempo.segundosDeJogo(dt) / 86400 : 0;
  chuvaRecente = Math.max(climaAgora?.chuva ?? 0, chuvaRecente * Math.exp(-dias));
  return tempo && tempo.velocidade < 0 ? 0 : dias;
}

/** Ambiente do fogo neste quadro: clima, estação, vento por célula e rebrota. */
function ambienteDoFogo(dt: number): AmbienteFogo {
  const et = tempo?.estado();
  const dias = avancarChuvaRecente(dt);
  const chuva = climaAgora?.chuva ?? 0;
  const estacao = et?.estacao ?? 1;
  const fracao = et && et.diasDaEstacao > 0 ? et.diaDaEstacao / et.diasDaEstacao : 0.5;
  const v = vento;
  const f = fogo;
  const s = superficie;
  return {
    vento: { x: 0, y: 0 },
    chuva,
    neve: climaAgora?.neve ?? 0,
    neveEm: s && f ? (x, z) => s.neveEm(f.origem[0] + x + 0.5, f.origem[1] + z + 0.5) : undefined,
    secura: securaDoTempo(estacao, fracao, chuvaRecente, fogoJson),
    crescimento: crescimentoDaEstacao(estacao, fogoJson),
    dias,
    ventoEm: v && f ? (x, z) => v.vetor({ x: f.origem[0] + x + 0.5, y: f.origem[1] + z + 0.5 }) : undefined,
  };
}

/**
 * Um quadro do fogo: raio da tempestade seca, o passo da grade (com a água) e o desenho. Com o jogo pausado só o
 * desenho anda: as chamas ondulam, nada queima nem rebrota e raio não cai.
 */
function atualizarFogo(dt: number, pausa: boolean): void {
  if (!fogo || !mundo || !corpo) return;
  const dtSim = pausa ? 0 : dt;
  if (fogo.nAtivos === 0) {
    // L1.6: fogo apagado. O subpasso vazio não lê o ambiente; só a chuva
    // recente anda (a mesma conta) e o raio é sorteado igual (mesmo RNG).
    const raio = raioDaTempestade(rngRaio, climaAgora?.tipo ?? '', climaAgora?.chuva ?? 0, dtSim, fogo.largura, fogo.altura);
    if (raio) {
      const amb = ambienteDoFogo(dtSim);
      fogo.acender(raio, amb, agua ?? undefined);
      fogo.passo(dtSim, amb, agua ?? undefined);
    } else {
      avancarChuvaRecente(dtSim);
      fogo.passo(dtSim, AMBIENTE_NEUTRO, agua ?? undefined);
    }
    fogoView?.atualizar(fogo, time, dt, { x: rig.focus.x, z: rig.focus.z }, alturaChaoDoFogo);
    return;
  }
  const amb = ambienteDoFogo(dtSim);
  const raio = raioDaTempestade(rngRaio, climaAgora?.tipo ?? '', climaAgora?.chuva ?? 0, dtSim, fogo.largura, fogo.altura);
  if (raio) fogo.acender(raio, amb, agua ?? undefined);
  fogo.passo(dtSim, amb, agua ?? undefined);
  fogoView?.atualizar(fogo, time, dt, { x: rig.focus.x, z: rig.focus.z }, alturaChaoDoFogo);
}
const alturaChaoDoFogo = (x: number, z: number): number => alturaChaoEm({ x, z });
/** A altura do chão com a neve por cima num ponto da sim (px), sem fecho novo por quadro. */
const alturaCaminhoDeSim = (q: Vec2): number => alturaCaminho(paraCena(q));

/** Alvos da janela nova; a mira que saiu da janela é limpa. */
function refazerAlvos(nova: MapaGerado, vegetacao: VegetacaoMapa): void {
  if (!corpo || !mundo) return;
  alvos = montarAlvos(
    alvosDaJanela(nova.origem, vegetacao, nova.largura, nova.altura),
    bichosAlvo,
    mundo
  );
  const mirado = corpo.miraFinalId;
  if (mirado && !alvos.some((a) => a.id === mirado)) corpo.miraFinalId = '';
}

// --- T6: edição do relevo ----------------------------------------------------

/** Distância (células) à frente da criatura em que a cratera/aterro de teste nasce. */
const DISTANCIA_SELO = 3;

function chaveSave(semente: number): string {
  return `galapago-save-${semente}`;
}

/** B18: o save guardado é de um build mais novo; este build não grava por cima. */
let saveProtegido = false;

/**
 * Selos guardados desta semente; save ausente, inválido, de outra semente ou de
 * outro gerador (o chão mudou, G1): nenhum (`lerSaveDaSemente`).
 */
function carregarEdicoesRelevo(semente: number): EdicaoRelevo[] {
  if (ENSAIO) return [];

  const leitura = lerSaveDaSemente(lerPreferencia(chaveSave(semente)), semente);
  saveProtegido = leitura.protegido;
  if (leitura.aviso) console.warn(...leitura.aviso);
  return leitura.relevo;
}

/** Grava os selos; sem edição ou com o save protegido (B18), não grava. */
function salvarEdicoesRelevo(): void {
  if (!gerente || !corpo || saveProtegido || !edicoesRelevo.length || donoDoSave.perdeu()) return;
  const posicao: [number, number] = [origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX];
  try {
    const save = criarSave(gerente.semente, posicao, {}, VERSAO_GERADOR, edicoesRelevo);
    if (!gravarPreferencia(chaveSave(gerente.semente), serializarSave(save))) {
      console.warn('GALAPAGO_SAVE_ERRO', 'armazenamento recusou a gravação');
    }
  } catch (err) {
    console.warn('GALAPAGO_SAVE_ERRO', err instanceof Error ? err.message : String(err));
  }
}

/** Soma ao campo da janela os selos que ele ainda não tem (idempotente). */
function sincronizarCampo(mapa: MapaGerado): void {
  if (mapa.relevo) aplicarEdicoes(mapa.relevo, edicoesRelevo);
}

function textoRelevo(extra = ''): string {
  const n = edicoesRelevo.length;
  return `${n} ${n === 1 ? 'edição' : 'edições'}${extra ? ` · ${extra}` : ''}`;
}

/**
 * Cratera/aterro no ponto de impacto do tiro dirigido; sem impacto explícito,
 * ferramenta da HUD de teste a `DISTANCIA_SELO` células à frente. O selo entra
 * no campo da janela, na água de grade e na janela em preparo, refaz os chunks
 * afetados e vai para o save. O tiro não deposita água: somente um rio/lago
 * adjacente pode encher naturalmente a cratera pelo sistema de água interativo.
 */
function editarRelevo(tipo: TipoEdicaoRelevo, impacto?: { x: number; z: number }, cobrar: () => boolean = () => true): void {
  if (!corpo || !mapaJanela || !cenaJanela || !agua) return;
  const l = Math.hypot(corpo.olhar.x, corpo.olhar.y) || 1;
  const arred = (v: number): number => Math.round(v * 100) / 100;
  const selo: EdicaoRelevo = {
    x: arred(impacto?.x ?? origemMundo.x + corpo.pos.x / PX + (corpo.olhar.x / l) * DISTANCIA_SELO),
    z: arred(impacto?.z ?? origemMundo.y + corpo.pos.y / PX + (corpo.olhar.y / l) * DISTANCIA_SELO),
    ...SELO_RELEVO[tipo],
  };
  const m = mapaJanela;
  // Rio interativo (2026-12-04): perto da água o selo é aceito — o trecho em
  // volta dele vira água de grade. Só fora da janela ele é recusado.
  const recusa = recusaEdicao(edicoesRelevo, selo, (x, z) => {
    const lx = x - m.origem[0], lz = z - m.origem[1];
    return lx < 0 || lz < 0 || lx >= m.largura || lz >= m.altura;
  }) ?? (naPedraDaMontanha(selo.x, selo.z, 0.7 * selo.raio, m.semente) ? 'a rocha não cede' : null);
  if (recusa) {
    hud.setRelevo(textoRelevo(`recusado: ${recusa}`));
    return;
  }
  // a fome só é gasta com o chão aceito
  if (!cobrar()) return;
  const t0 = performance.now();
  // M-L9: a nuvem nasce no chão de ANTES do tiro (o que a cena ainda mostra)
  // ou na lâmina, se o centro do selo está na água.
  contatoNuvem.x = selo.x; contatoNuvem.z = selo.z;
  superficieRespingo(contatoNuvem);
  const nivelNuvem = contatoNuvem.nivel;
  const chaoNuvem = alturaChaoEm(selo);
  edicoesRelevo.push(selo);
  // R18: a cratera só espanta (o aterro também sacode o chão).
  abalar('cratera', selo.x, selo.z);
  sincronizarCampo(m);
  if (fogo) aplicarSeloAoFogo(fogo, selo, edicoesRelevo);
  aguaSobreSelo(agua, m, selo);
  // As janelas em preparo têm campo e água próprios: recebem o selo também
  // (L4: todas, W1 e W2 na fila por chunk).
  const preparo = (coordenador?.janelasEmPreparo() ?? []).filter((p) => p.mapa !== m);
  for (const pre of preparo) {
    sincronizarCampo(pre.mapa);
    if (pre.agua) aguaSobreSelo(pre.agua, pre.mapa, selo);
  }
  // Cratera: o fundo perde as árvores (lista, colisão, alvos e partículas);
  // grama, sub-bosque e o chão de terra vêm do campo, nos chunks refeitos.
  const veg = cenaJanela.vegetacao;
  // B72: a árvore no relevo que subiu ou desceu leva a copa e o pé junto (e a que sai, também conta).
  const copasVelhas = seloMoveArvore(veg, selo);
  if (selo.altura < 0) {
    if (limparCrateraDaJanela(m, veg, mundo, edicoesRelevo) > 0) {
      refazerAlvos(m, veg);
    }
    for (const pre of preparo) limparCrateraDaJanela(pre.mapa, pre.vegetacao, pre.mundo, edicoesRelevo);
  }
  if (copasVelhas) definirCopasJunto(copasParaParticulas(veg, (x, z) => alturaChaoEm({ x, z })), true);
  copasDoFogo.soltar(preparo.length);
  if (selo.altura < 0) superficie?.tirarNeve(selo.x, selo.z, selo.raio, (x, z) => fundoDeCratera(craterasAtuais(edicoesRelevo), x, z));
  // Com rio/lago no trecho solto, os chunks dele também trocam a malha fixa.
  const solto = { ...selo, raio: raioSoltura(selo) + FAIXA_AGUA };
  const temAgua = celulasDoSelo(solto).some(([x, z]) => m.celulas[z - m.origem[1]]?.[x - m.origem[0]] === '~');
  // B13: o chunk fora da janela atual que a janela em preparo usa sai do campo dela.
  const outras = preparo.map((p) => ({ mapa: p.mapa, vegetacao: p.vegetacao }));
  const sujos = chunksDoSelo(temAgua ? solto : selo);
  if (selo.altura < 0) for (const [cx, cz] of chunksDasLajes(selo, m.semente)) if (!sujos.some((s) => s[0] === cx && s[1] === cz)) sujos.push([cx, cz]);
  const refeitos = cenaJanela.refazerChunks(sujos, outras);
  // R17 (d): as flores do cenário vivo relêem o chão (não ficam no ar), e os bichos parados também.
  cenarioVivo?.chaoMudou({ x: selo.x, z: selo.z, raio: selo.raio + 1 });
  microfauna?.chaoMudou();
  nuvemCratera.simulacao.emitir({
    x: selo.x, z: selo.z, raio: selo.raio, agua: nivelNuvem !== null,
    y: nivelNuvem ?? chaoNuvem, chunks: sujos,
  }, time);
  salvarEdicoesRelevo();
  const ms = performance.now() - t0;
  hud.setRelevo(textoRelevo(`${tipo} · ${refeitos} chunk${refeitos === 1 ? '' : 's'} · ${ms.toFixed(0)} ms`));
  console.log('GALAPAGO_RELEVO', { tipo, selo, total: edicoesRelevo.length, chunks: refeitos, ms: Number(ms.toFixed(1)) });
}

/**
 * Volta à tela de abertura (S1) para escolher outra semente: a URL perde a
 * semente e o canto (o link teria prioridade sobre a tela). O save desta
 * semente fica guardado; cada semente tem o seu.
 */
function trocarSemente(): void {
  salvarEdicoesRelevo();
  location.assign(urlSemMundo(location.href));
}

/** Apaga as edições desta semente e recarrega (o campo volta a ser o procedural). */
function apagarEdicoesRelevo(): void {
  if (!gerente) return;
  if (!edicoesRelevo.length) {
    hud.setRelevo(textoRelevo());
    return;
  }
  if (!confirm('Apagar as crateras e os aterros desta semente? O jogo vai recarregar.')) return;
  apagarPreferencia(chaveSave(gerente.semente));
  location.reload();
}

// --- streaming da janela (coordenador) -------------------------------------

/** Um Worker do preparo (o `new URL` fica aqui para o Vite empacotá-lo). */
function novoWorkerPreparo(): Worker {
  const w = new Worker(new URL('./prefetch_worker.ts', import.meta.url), { type: 'module' });
  // FL1: o fator do chão da mata, antes de qualquer pedido (as mensagens chegam em ordem).
  w.postMessage({ fatorChaoMata: CHAO_MATA.fator });

  return w;
}

/**
 * MA4: as formas da montanha saem de um Worker só para isso, logo depois do
 * boot, e vão à thread principal e aos Workers do preparo: a primeira chegada à
 * montanha, andando ou pelo TELEPORTE, já as encontra prontas.
 */
let formasProntas: MensagemFormas | null = null;
/** Procura um lugar da montanha num Worker à parte (na thread principal travaria o jogo por segundos). */
function procurarNaMontanha(pedido: PedidoLugar): Promise<MensagemLugar> {
  return new Promise((ok) => {
    // Sem Worker, a conta é daqui mesmo, com a tela parada enquanto dura.
    const aqui = (): void => ok(Promise.resolve(pedido).then(lugarPedido));
    let w: Worker;
    try {
      w = novoWorkerPreparo();
    } catch {
      aqui();
      return;
    }
    w.onmessage = (ev: MessageEvent<MensagemLugar>) => { w.terminate(); ok(ev.data); };
    w.onerror = () => { w.terminate(); aqui(); };
    if (formasProntas) w.postMessage(formasProntas);
    w.postMessage(pedido);
  });
}
/** Cumprida quando o Worker responde ou falha; null: não há o que esperar. */
let planoNoWorker: Promise<void> | null = null;
const workersDoPreparo = new Set<Worker>();
function prepararMontanha(semente: number): void {
  let w: Worker;
  try {
    w = novoWorkerPreparo();
  } catch {
    return; // Sem Worker, cada thread faz as suas quando precisar.
  }
  let soltar = (): void => {};
  planoNoWorker = new Promise((ok) => { soltar = ok; });
  const acabar = (): void => {
    w.terminate();
    planoNoWorker = null;
    soltar();
  };
  w.onmessage = (ev: MessageEvent<MensagemFormas>) => {
    formasProntas = ev.data;
    receberFormas(ev.data.semente, ev.data.formas);
    for (const p of workersDoPreparo) p.postMessage(formasProntas);
    console.log('GALAPAGO_MONTANHA', { formas: ev.data.formas.formacoes.length });
    acabar();
  };
  w.onerror = acabar;
  w.postMessage({ formasDe: semente } satisfies PedidoFormas);
}

/** M-L3: o preparo do boot nos Workers (o primeiro vira o do streaming). */
let preparoBoot: PreparoBoot | null = null;

/**
 * Liga o coordenador do streaming à janela que o boot montou. Tudo o que é do
 * navegador ou do `main` entra aqui: o relógio, o Worker do preparo (o
 * `new Worker(new URL(...))` fica neste arquivo para o Vite empacotá-lo), os
 * construtores com `terrenos.json`/`agua.json` e os efeitos do shift.
 */
function criarCoordenador(
  g: GerenciadorJanela,
  cena: CenaJanela,
  c: Corpo
): CoordenadorStreaming {
  return novoCoordenador<ConteudoJanela>({
    agora: () => performance.now(),
    // L4: o chão que a câmera vê (prioridade, troca e último recurso da fila).
    pegada: () => pegadaDaCamera(),
    tela: () => TELA_PEGADA,
    gerente: g,
    cena,
    criarPorta: (ouvinte) => {
      // M-L3: o Worker que preparou o boot segue como o do streaming (JIT e
      // cache de bacias já quentes para a primeira troca).
      const worker = (preparoBoot?.entregarWorker() as Worker | null) ?? novoWorkerPreparo();
      preparoBoot = null;
      workersDoPreparo.add(worker);
      if (formasProntas) worker.postMessage(formasProntas);
      worker.onmessage = (ev: MessageEvent<RespostaPreparo>) => {
        // O navegador desserializa a mensagem no PRIMEIRO acesso a `data`: é
        // esse custo, na thread principal, que o `clone` do relatório mostra.
        const t = performance.now();
        const resposta = ev.data;
        ouvinte.resposta({ ...resposta, clone: performance.now() - t });
        // Registro: a mensagem roda entre quadros (fica no intervalo do próximo).
        desempenho.mensagemWorker(performance.now() - t);
      };
      worker.onerror = (ev) => ouvinte.erro(ev.message ?? 'worker falhou');
      // Resumo do asset da flora (nomes + triângulos), UMA vez, antes do
      // primeiro pedido que o encontrar pronto: daí o Worker planeja a flora.
      let resumoEnviado = false;
      return {
        enviar: (pedido) => {
          const resumo = resumoEnviado ? null : resumoFloraAtual();
          if (resumo) {
            worker.postMessage({ resumoFlora: resumo });
            resumoEnviado = true;
          }
          worker.postMessage(pedido);
        },
        encerrar: () => {
          workersDoPreparo.delete(worker);
          worker.terminate();
        },
      };
    },
    construir: {
      vegetacao: (mapa) => gerarVegetacaoDaJanela(mapa),
      // T6: o campo recebe os selos ANTES da `Mundo`, da superfície e da água.
      mundo: (mapa, vegetacao) => {
        sincronizarCampo(mapa);
        // B2: um selo feito com o pedido ainda no Worker (`pre.mapa` null)
        // não passou pelo `limparCrateraDaJanela`; a lista sai limpa aqui.
        removerArvoresDasCrateras(vegetacao, crateras(edicoesRelevo));
        vegetacaoDoMapa.set(mapa, vegetacao);
        return mundoDaJanela(mapa, TERRENOS, vegetacao);
      },
      // M-L6: com o banhado e a água fixa do Worker, só repassa.
      superficie: (mapa, vegetacao, estatico) => {
        instalarBaciasDoEstatico(mapa, estatico);
        return superficieDaJanela(mapa, vegetacao, estatico);
      },
      agua: (mapa, estatico) => {
        instalarBaciasDoEstatico(mapa, estatico);
        return campoAguaDaJanela(mapa, aguaJson, estatico);
      },
      // M-L8: copas das partículas e fogo da janela nova, fora do quadro da troca.
      // As copas vêm do Worker (o chão visível lê a água fixa, cara com a
      // memória da hidrografia fria aqui), se ele viu os mesmos selos.
      extras: (mapa, vegetacao, estatico): ExtrasJanela => {
        instalarBaciasDoEstatico(mapa, estatico);
        if (estatico?.bocas) bocasDoMapa.set(mapa, estatico.bocas);
        if (estatico?.relva) relvaDoMapa.set(mapa, estatico.relva);
        const extras: ExtrasJanela = {
          mapa,
          selos: edicoesRelevo.length,
          copas: estatico?.copas && estatico.selos === edicoesRelevo.length
            ? copasDeBuffer(estatico.copas)
            : copasParaParticulas(vegetacao, (x, z) => alturaDoPonto(mapa, x, z)),
          fogo: fogoDaJanela(mapa, vegetacao, edicoesRelevo, fogoJson),
        };
        extrasDoMapa.set(mapa, extras);
        return extras;
      },
    },
    // O corpo nunca é trocado depois do boot; o rebase mexe na posição dele.
    corpo: () => c.pos,
    corpoAnterior: () => posAnterior,
    margem: () => margemDaVista(rig.aspect, rig.escala),
    contarAlvos: () => alvos.length,
    edicoes: () => edicoesRelevo,
    // Registro detalhado: as etapas da troca e do preparo no quadro corrente.
    medir: (etapa, ms) => desempenho.etapa(E[etapa], ms),
    // Lote 8: o job da montagem que mais pesou no quadro (piores da sessão).
    medirPico: (etapa, p) => desempenho.picoPreparo(E[etapa], p.job, p.ms, p.cx, p.cz, p.dados, p.jobs),
    efeitos: {
      rebasear: (dx, dz) => rebasearJanela(dx, dz),
      trocarJanela: (j) => {
        // B1: a área que continua visível herda o que aconteceu nela (neve,
        // pegadas, umidade, água), no instante da troca.
        sincronizarCampo(j.mapa);
        if (mundo && superficie && agua && mundo !== j.mundo) {
          const tHeranca = performance.now();
          const herdado = herdarSobreposicao(
            { origem: origemMundo, mundo, superficie, agua },
            { origem: j.origem, mundo: j.mundo, superficie: j.superficie, agua: j.agua },
          );
          desempenho.etapa(E.troca_heranca, performance.now() - tHeranca);
          ultimaHeranca = herdado;
        }
        origemMundo = j.origem;
        mundo = j.mundo;
        mapaJanela = j.mapa;
        superficie = j.superficie;
        agua = j.agua;
        // AC19: o chão das plantas guardado é o do relevo da janela antiga
        // (crateras fora dela não entravam): relido aos poucos, sem pico.
        cenarioVivo?.chaoMudou();
        // Os bichos relêem todos no mesmo quadro: só com cratera ou aterro no mundo.
        if (edicoesRelevo.length) microfauna?.chaoMudou();
        // L4: o fogo troca junto (ver `fogoDoMapa`): o `construir.mundo` deste
        // mapa guardou a vegetação, e o `extras`, o fogo pronto.
        const vegetacao = vegetacaoDoMapa.get(j.mapa);
        if (vegetacao) trocarFogo(vegetacao, extrasValidos(extrasDoMapa.get(j.mapa))?.fogo);
      },
      refazerAlvos: (nova, vegetacao) => refazerAlvos(nova, vegetacao),
      // As copas das partículas são de MUNDO e só mudam a cobertura sob as
      // árvores: chegam um quadro depois da troca (a troca fatiada da fila).
      definirCopas: (vegetacao, extras) => {
        // M-L8: preparados na fase `dados` com o mesmo mapa e os mesmos selos;
        // selo novo desde então: a conta de sempre, aqui.
        const pronto = extrasValidos(extras);
        definirCopasJunto(pronto ? pronto.copas : copasParaParticulas(vegetacao, (x, z) => alturaChaoEm({ x, z })));
        // Sem a vegetação do mapa na troca (não deve acontecer): o fogo aqui.
        if (fogoDoMapa !== mapaJanela) trocarFogo(vegetacao, pronto?.fogo);
      },
      atualizarUrl: () => atualizarUrl(),
      registrarShift: (dados) => registrarShift(dados),
    },
    log: {
      info: (tag, dados) => console.log(tag, dados),
      aviso: (tag, dados) => console.warn(tag, dados),
    },
  });
}

/**
 * L4: células de folga em volta do chão que a câmera vê, na PEGADA do
 * streaming (o `coordenador_fila` ainda soma `MARGEM_NECESSARIA` para a troca).
 */
const MARGEM_PEGADA = 4;
/**
 * L4: altura (u) das copas que fazem sombra: a sombra de um chunk fora da tela
 * entra nela até `ALTURA_SOMBRA_PEGADA / tan(elevação do sol)` células.
 */
const ALTURA_SOMBRA_PEGADA = 15;
/** L4: teto desse alcance da sombra (sol rasante), em células. */
const ALCANCE_SOMBRA_MAX = 32;
/** L4: o chão vê-se entre o foco e este tanto (u) abaixo dele (vales, beira d'água). */
const DESCIDA_PEGADA = 3;
/**
 * L7: o objeto mais alto (árvore de ~12,4 u e folga) visto
 * a este tanto (u) acima do foco: na borda de baixo da tela (o lado da câmera)
 * ele aparece até `ALTURA_OBJETOS_PEGADA / tan(pitch)` células além do chão
 * (até 21 no zoom mais perto); sem este plano, o chunk dele podia montar já na
 * tela e a árvore surgir na borda de baixo.
 */
const ALTURA_OBJETOS_PEGADA = 15;
const PLANOS_PEGADA = [0, -DESCIDA_PEGADA, ALTURA_OBJETOS_PEGADA];
const PEGADA: Caixa = { x0: 0, z0: 0, x1: 0, z1: 0 };
/** DO1: a pegada sem a margem nem o sol: o que aparece na tela. */
const TELA_PEGADA: Caixa = { x0: 0, z0: 0, x1: 0, z1: 0 };
const PONTO_PEGADA = new THREE.Vector3();
const DIR_PEGADA = new THREE.Vector3();
const CANTOS_PEGADA: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/**
 * L4: a PEGADA DA CÂMERA — a caixa (células de MUNDO) que envolve os 4 cantos
 * da vista intersectados com o chão em `focus.y` e `focus.y − 3` (L7: e com
 * o plano dos objetos altos, `focus.y + 15`), ampliada por
 * `MARGEM_PEGADA` e estendida PARA O SOL (as copas dos chunks de lá projetam
 * sombra para dentro da vista). Sem alocação por quadro (o objeto é o mesmo).
 */
function pegadaDaCamera(): Caixa | null {
  if (!world) return null;
  const camera = rig.camera;
  camera.updateMatrixWorld();
  camera.getWorldDirection(DIR_PEGADA);
  if (Math.abs(DIR_PEGADA.y) < 0.05) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [sx, sy] of CANTOS_PEGADA) {
    PONTO_PEGADA.set(sx, sy, -1).unproject(camera);
    raioDoCanto(camera, sx, sy, PONTO_PEGADA, DIR_PEGADA);
    for (const plano of PLANOS_PEGADA) {
      const y = rig.focus.y + plano;
      const t = ateOPlano(camera, PONTO_PEGADA, DIR_PEGADA, y);
      const x = PONTO_PEGADA.x + DIR_PEGADA.x * t;
      const z = PONTO_PEGADA.z + DIR_PEGADA.z * t;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  }
  if (!Number.isFinite(x0) || !Number.isFinite(z0) || !Number.isFinite(x1) || !Number.isFinite(z1)) return null;
  TELA_PEGADA.x0 = x0; TELA_PEGADA.z0 = z0; TELA_PEGADA.x1 = x1; TELA_PEGADA.z1 = z1;
  x0 -= MARGEM_PEGADA; z0 -= MARGEM_PEGADA; x1 += MARGEM_PEGADA; z1 += MARGEM_PEGADA;
  // Para o sol: `sunDir` aponta do chão para ele.
  const sol = world.sunDir;
  const horizontal = Math.hypot(sol.x, sol.z);
  if (sol.y > 0 && horizontal > 1e-6) {
    const alcance = Math.min(ALTURA_SOMBRA_PEGADA * horizontal / sol.y, ALCANCE_SOMBRA_MAX);
    const ex = (sol.x / horizontal) * alcance;
    const ez = (sol.z / horizontal) * alcance;
    if (ex < 0) x0 += ex; else x1 += ex;
    if (ez < 0) z0 += ez; else z1 += ez;
  }
  PEGADA.x0 = x0; PEGADA.z0 = z0; PEGADA.x1 = x1; PEGADA.z1 = z1;
  return PEGADA;
}

/** Avança a pré-construção um pouco por quadro (ver `coordenador_fila`). */
function atualizarPrefetch(): void {
  if (!gerente || !corpo || !cenaJanela || !mundo || !mapaJanela) return;
  coordenador?.atualizarPrefetch();
}

/**
 * STREAMING (mundo em chunks): a janela anda quando o corpo chega a
 * `MARGEM_SHIFT` (24) células de uma borda — troca pela janela preparada,
 * troca pendente ou, colado na borda da `Mundo` sem ela, espera ali (até
 * `ESPERA_BORDA_MS`) e, com o Worker quebrado, reconstrução síncrona (ver
 * `coordenador_fila`).
 */
function atualizarJanela(): void {
  if (!gerente || !corpo || !world) return;
  if (!mapaJanela) return;
  coordenador?.atualizarJanela();
}


function aplicarQualidade(): void {
  const p = PERFIS[qualidade];
  pipeline.setQualidade(p.feixes, p.tiltShift, p.fxaa);
  configurarQualidadeAgua(p.refracaoAgua, p.causticas, p.reflexoAgua, p.fluidezAgua);
  const dpr = dprDoPerfil();
  if (pipeline.dpr !== dpr) pipeline.setDpr(dpr);
  modoParticulas = p.particulas;
  particulas?.definirModo(modoParticulas);
  definirFolhagemT3(p.folhagemT3);
  // Sem programa novo: o mapa é refeito no tamanho novo no próximo quadro.
  ajustarCaixaSombra();
  // L3.5: perfil novo (copa, mapa, materiais): o mapa de sombra guardado é refeito.
  invalidarSombra('qualidade');
  refazerOutraFaixa();
}

/** O botão MODO: NATURAL ↔ ARTÍSTICO (EM CONSTRUÇÃO), salvo no aparelho. */
function cicloModo(): void {
  modo = proximoModo(modo);
  aplicarModo();
  gravarPreferencia(CHAVE_MODO, modo);
}

/** Sol na tela (passe do estilo): reutilizado, sem alocar por quadro. */
const solTela = new THREE.Vector3();
const quadroEstilo: QuadroEstilo = {
  distanciaFoco: 0,
  focoY: 0,
  luz: new THREE.Color(),
  ladoX: 0,
  ladoY: 0,
  forcaSol: 0,
  camera: rig.camera,
  solDir: new THREE.Vector3(0, 1, 0),
  feixes: new THREE.Color(),
  tempo: 0,
  sombra: new THREE.DirectionalLight().shadow,
  nuvens: { tNuvem: { value: new THREE.Texture() }, uNuvemOff: { value: new THREE.Vector2() }, uNuvemForca: { value: 0 }, uNuvemEscala: { value: 0 }, uNuvemTinta: { value: new THREE.Color() } },
  nublado: 0,
  nevoa: 1,
  fechado: 0,
  aproximacao: 0,
  fimDoVeu: Infinity,
  veu: new THREE.Color(),
  serras: 0,
};
const corFeixeLua = new THREE.Color();

function atualizarEstiloDoQuadro(): void {
  if (!ceu || !world) return;
  solTela.copy(world.sunDir).transformDirection(rig.camera.matrixWorldInverse);
  const lado = Math.hypot(solTela.x, solTela.y);
  const k = lado > 1e-4 ? Math.min(1, lado * 1.5) / lado : 0;
  const q = quadroEstilo;
  q.distanciaFoco = rig.distance;
  q.focoY = rig.focus.y;
  q.luz.copy(ceu.luzCena);
  q.ladoX = solTela.x * k;
  q.ladoY = solTela.y * k;
  q.forcaSol = ceu.forcaSolVisivel;
  q.solDir.copy(world.sunDir);
  // Feixes: tempero, não base. Discretos com o sol alto; fortes na hora
  // dourada, amarelados no nascer e avermelhados no pôr. Luar (opcional) na
  // cor da luz da lua. Pedem contraste: céu limpo dá só uma fração.
  const atm = ESTILO.atmosfera;
  q.nublado = THREE.MathUtils.smoothstep(ceu.nuvensAgora, 0.05, 0.4);
  q.fechado = THREE.MathUtils.smoothstep(ceu.nuvensAgora, 0.45, 0.9);
  const contraste = atm.feixesCeuLimpo + (1 - atm.feixesCeuLimpo) * q.nublado;
  const hora = feixesDoHorario(ceu.elevacaoSolAgora, atm);
  q.feixes
    .copy(CORES_FEIXES.dia)
    .lerp(ceu.tardeAgora ? CORES_FEIXES.tarde : CORES_FEIXES.manha, hora.dourado)
    .multiplyScalar(ceu.forcaFeixes * contraste * hora.fator);
  // E6: a neblina do clima engrossa a névoa baixa (na cor do estilo).
  // Câmera próxima: a névoa da hora e o véu fraco do clima aliviam com a
  // aproximação; a neblina de verdade (chuva, neblina) e a do pântano, não.
  q.aproximacao = aproximacao(rig.height);
  const resta = alivioNevoa(q.aproximacao).nevoaHora;
  q.nevoa = Math.max(
    hora.nevoa * resta,
    neblinaClimaDePerto(climaAgora?.neblina ?? 0, resta) * atm.nevoaClima,
    nevoaPantano
  );
  const luar = atm.feixesLuar * ceu.forcaFeixesLua * contraste;
  if (luar > 0) q.feixes.add(corFeixeLua.copy(world.sun.color).multiplyScalar(luar));
  q.tempo = time;
  q.fimDoVeu = rig.fimDoVeu;
  if (scene.fog) q.veu.copy(scene.fog.color);
  q.serras = forcaDasSerras(q.aproximacao, climaAgora?.neblina ?? 0);
  ceu.cobrirComVeu(Number.isFinite(q.fimDoVeu));
  q.sombra = world.sun.shadow;
  q.nuvens = world.nuvens;
  pipeline.atualizarEstilo(q);
}

const CHAVE_PULO_AUTO = 'galapago-pulo-auto';
function togglePuloAuto(): void {
  if (!corpo) return;
  corpo.puloAuto = !corpo.puloAuto;
  gravarPreferencia(CHAVE_PULO_AUTO, corpo.puloAuto ? '1' : '0');
  hud.setPuloAuto(corpo.puloAuto);
}

/** R7: o que a `Mundo` do corpo já tem dos colisores da flora (lista, mundo, origem). */
const contatoSinc = { lista: null as unknown, mundo: null as unknown, ox: NaN, oz: NaN, marcada: [] as readonly ColisorMundo[], travessias: [] as readonly ColisorMundo[], relidaS: 0 };
/** De quanto em quanto (s) a água é relida: a cheia faz ponte do tronco seco, e a vazante a desfaz. */
const RELE_PONTES_S = 1;

/**
 * R7 (`sim/contato.ts`): as pedras e os troncos caídos dos chunks da janela
 * viram colisores do corpo (px locais); o pulo automático é o PULO AUTO de
 * CONTROLE E CÂMERA.
 */
function sincronizarContato(): void {
  if (!corpo || !mundo) return;
  mundo.agua = aguaDoCorpo;
  const lista = cenaJanela?.colisoresCorpo() ?? [];
  const igual = lista === contatoSinc.lista && mundo === contatoSinc.mundo && origemMundo.x === contatoSinc.ox && origemMundo.y === contatoSinc.oz;
  if (igual && Math.abs(time - contatoSinc.relidaS) < RELE_PONTES_S) return;
  contatoSinc.relidaS = time;
  // B44b: o tronco caído sobre água ou vala (a ponte do R6) vai marcado: ela sobe nele
  const marcada = marcarPontes(lista, (x, z) => ponteEm(x, z) !== null);
  if (igual && !pontesMudaram(contatoSinc.marcada, marcada)) return;
  colisoresDe(mundo).definir('flora', colisoresLocais(marcada, origemMundo, PX));
  Object.assign(contatoSinc, { lista, mundo, ox: origemMundo.x, oz: origemMundo.y, marcada, travessias: marcada.filter((c) => c.tipo === 'travessia' && c.ponte) });
}

/**
 * CAMINHO: PONTILHADO / SÓ DESTINO (⚙ › CONTROLE E CÂMERA, operador
 * 2026-12-17): opção do jogador, gravada como as outras preferências.
 */
function ligarModoCaminho(): void {
  ESTILO_CAMINHO.soDestino = soDestinoInicial(lerEscolhaDoJogador(CHAVE_CAMINHO_SO_DESTINO));
  const b = document.getElementById('caminhoModo');
  const pintar = (): void => {
    if (!b) return;
    b.textContent = rotuloModoCaminho(ESTILO_CAMINHO.soDestino);
    b.classList.toggle('on', ESTILO_CAMINHO.soDestino);
  };
  b?.addEventListener('click', () => {
    ESTILO_CAMINHO.soDestino = !ESTILO_CAMINHO.soDestino;
    gravarPreferencia(CHAVE_CAMINHO_SO_DESTINO, ESTILO_CAMINHO.soDestino ? '1' : '0');
    pintar();
  });
  pintar();
}

function toggleCameraAuto(): void {
  cameraAuto.ligar(!cameraAuto.ligada);
  gravarPreferencia('galapago-camera-auto', cameraAuto.ligada ? '1' : '0');
  hud.setCameraAuto(cameraAuto.ligada);
}

/**
 * Botão do clima: AUTO → cada opção → AUTO. Forçar um clima também leva o
 * relógio para a estação e a hora em que ele faz sentido (neve no inverno de
 * madrugada, tempestade no verão de tarde), para o ambiente ficar coerente.
 */
function cicloClima(): void {
  if (!clima || !tempo) return;
  const total = opcoesClima.length + 1;
  climaForcado = (climaForcado + 1) % total;
  if (climaForcado === 0) {
    clima.forcar(null);
    hud.setClimaForcado(null);
    atualizarHudTempo();
    return;
  }
  porClimaForcado();
}
/** Põe a opção `climaForcado` (> 0), na estação e na hora dela. */
function porClimaForcado(): void {
  if (!clima || !tempo) return;
  const op = opcoesClima[climaForcado - 1];
  clima.forcar(op.estado, op.frioC);
  tempo.pularPara({ estacao: op.estacao, diaDaEstacao: 14, hora: op.hora });
  hud.setClimaForcado(op.rotulo);
  // Feedback imediato: o cartão não espera o próximo ciclo de 0,4 s.
  atualizarHudTempo();
}

/** Cartão do canto: hora, estação, lua e o clima de agora. */
function atualizarHudTempo(): void {
  if (!tempo) return;
  const e = tempo.estado();
  hud.setRelogio(`${formatarHora(e.hora)} · ${e.nomeEstacao}`, e.nomeFaseLua, rotuloData(e));
  const c = clima ? clima.atualizar(e) : null;
  if (c) hud.setClima(`${c.rotulo} · ${Math.round(c.temperatura)}°C`);
  if (painelCalib) {
    let chao = null;
    if (superficie && corpo) {
      const l = localDe(corpo.pos);
      const a = superficie.amostrar(l.x, l.y);
      const lama = superficie.lamaEm(origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX);
      chao = { neve: a.neve, umidade: a.umidade, lama };
    }
    const copa = world?.folhagem ? world.folhagem.uNeveCopa.value : null;
    const forcado = climaForcado > 0 ? opcoesClima[climaForcado - 1]?.rotulo ?? null : null;
    painelCalib.atualizar(linhasCalibracao(e, c, chao, tempo.segundosReaisPorDia, copa, forcado));
  }
}

/** Item 5: painel `?calib=1` (valores e saltos de relógio para calibrar no aparelho). */
let painelCalib: PainelCalibracao | null = null;
function iniciarCalibracao(): void {
  if (painelCalib || ENSAIO || !calibracaoPedida(location.search, lerPreferencia('galapago-calib'))) return;
  painelCalib = criarPainelCalibracao({
    pular: (s) => {
      if (!tempo) return;
      tempo.segundos = tempo.segundos + s;
      atualizarHudTempo();
    },
    proximaEstacao: () => {
      if (!tempo) return;
      tempo.segundos = tempo.segundos + saltoParaProximaEstacao(tempo.estado());
      atualizarHudTempo();
    },
    proximoClima: () => {
      if (!clima) return;
      climaForcado = (climaForcado + 1) % (opcoesClima.length + 1);
      const op = climaForcado > 0 ? opcoesClima[climaForcado - 1] : null;
      clima.forcar(op ? op.estado : null, op?.frioC);
      hud.setClimaForcado(op ? op.rotulo : null);
      atualizarHudTempo();
    },
  }, SALTOS_CALIBRACAO);
}

function mudarVelocidade(v: number): void {
  if (!tempo) return;
  velocidade = velocidadeValida(v);
  tempo.definirVelocidade(velocidade);
  gravarPreferencia('galapago-velocidade', String(velocidade));
}

/** R24: a velocidade medida da corrida e o foco à frente dela. */
const frenteDaCorrida = new FrenteDaCorrida();
/** NDC do alvo (reutilizado; evita alocar um Vector3 por quadro). */
const ndcAlvo = new THREE.Vector3();
/** Alvo da clareira (o animal), reutilizado a cada quadro. */
const oclusaoAlvo = new THREE.Vector3();

/** O giro do jogador (barra, dedos, mouse): a câmera automática espera o próximo traço. */
function girarNaMao(px: number): void {
  if (px === 0) return;
  cameraAuto.girouNaMao(px);
  rig.rotatePixels(px);
}

/** Câmera automática (`CameraAuto`): vira a vista para o fim do caminho. */
function atualizarCameraAuto(dt: number): void {
  if (!cameraAuto.ligada || !corpo || !gestos) return;
  const perto = vistaDePerto(rig.height);
  const calma = perto > 0 ? calmaDoGiro(rig.height) : 1;
  let alvo: Vec2 | null = null;
  if (caminhoVale()) {
    if (corpo.traco.length) alvo = corpo.traco[corpo.traco.length - 1];
    else if (gestoPontosMundo.length) alvo = gestoPontosMundo[gestoPontosMundo.length - 1];
  }
  if (!alvo) {
    virarVista(cameraAuto.assentar(dt, perto, calma));
    return;
  }
  const alvoLocal = localDe(alvo);
  // `lookAt` não atualiza a matriz inversa; sem isto o NDC usaria a câmera do
  // quadro anterior (e a borda errada no primeiro quadro).
  rig.camera.updateMatrixWorld();
  ndcAlvo.set(alvoLocal.x, alturaChaoEm({ x: alvoLocal.x, z: alvoLocal.y }), alvoLocal.y).project(rig.camera);
  const passo = cameraAuto.giro(dt, {
    dx: alvo.x - corpo.pos.x,
    dz: alvo.y - corpo.pos.y,
    ndcX: ndcAlvo.x,
    desenhando: gestos.desenhando(),
    altura: rig.height,
    yaw: rig.yaw,
    perto,
    calma,
  });
  virarVista(passo);
}

function virarVista(passo: number): void {
  if (passo === 0) return;
  rig.yaw = Math.atan2(Math.sin(rig.yaw + passo), Math.cos(rig.yaw + passo));
  rig.updatePosition();
}

/** O tamanho da tela (px de CSS) no último `resize`. */
let telaLarga = 0;
let telaAlta = 0;
let telaAngulo = screen.orientation?.angle ?? 0;

function resize(): void {
  telaLarga = window.innerWidth;
  telaAlta = window.innerHeight;
  rig.setViewport(window.innerWidth, window.innerHeight, matchMedia('(any-pointer: coarse)').matches);
  VISTA_LARGA.aMais = vistaAMais(rig.aspect, rig.escala);
  pipeline.celularDeitado = rig.escala < 1;
  // 720p no lado menor: a janela (PC) ou o giro do aparelho mudam o `dpr`.
  pipeline.dpr = dprDoPerfil();
  pipeline.resize(window.innerWidth, window.innerHeight);
  // Lote 12: a caixa da sombra segue o aspecto da tela (giro do aparelho, janela).
  if (ajustarCaixaSombra()) invalidarSombra('caixa');
  refazerOutraFaixa();
}

/** O giro do aparelho avisa duas vezes (`resize` e `orientationchange`): os alvos só se refazem se o tamanho mudou. De deitado a deitado (180°), só o ângulo muda. */
function telaMudou(): void {
  const angulo = screen.orientation?.angle ?? 0;
  const mudou = window.innerWidth !== telaLarga || window.innerHeight !== telaAlta;
  if (angulo !== telaAngulo || (mudou && (window.innerWidth > window.innerHeight) !== (telaLarga > telaAlta))) {
    telaAngulo = angulo;
    // O que o dedo já desenhou vira chão com a tela em que foi desenhado (a câmera ainda é a dela).
    if (gestos?.desenhando()) pontosMundoGest();
    dedos.soltarPar();
    dedosNoGiro.girou();
  }
  if (mudou) resize();
}

/**
 * Lote 12 (`OTIM.caixaSombraPelaTela`): a caixa e o mapa da sombra pelo
 * aspecto da tela e pela densidade do perfil (`caixa_sombra`). Desligada: a
 * caixa de 68 × 92 u e o mapa quadrado do perfil, como antes. Devolve se mudou.
 */
function ajustarCaixaSombra(): boolean {
  const sombra = world?.sun.shadow;
  if (!sombra) return false;
  return aplicarCaixaSombra(sombra, rig.aspect, PERFIS[qualidade].sombraMapa, OTIM.caixaSombraPelaTela,
    pipeline.renderer.capabilities.maxTextureSize, FAIXAS_SOMBRA[faixaSombra], [FAIXAS_SOMBRA[outraFaixa(faixaSombra)]], rig.escala);
}

function outraFaixa(f: FaixaSombra): FaixaSombra {
  return f === 'perto' ? 'longe' : 'perto';
}

/**
 * B (2026-12-16): o mapa da outra faixa nasce no boot, atrás da tela de
 * carregamento, e fica guardado (`caixa_sombra`): a troca de faixa na pinça
 * só aponta para ele e redesenha, sem alocar ~107 MB no meio do zoom. Sem
 * efeito se ele já está guardado.
 */
function alocarOutraFaixa(): void {
  const sol = world?.sun;
  if (!sol || !OTIM.caixaSombraPelaTela) return;
  if (!faltaMapaDaFaixa(sol.shadow, rig.aspect, PERFIS[qualidade].sombraMapa,
    pipeline.renderer.capabilities.maxTextureSize, FAIXAS_SOMBRA[outraFaixa(faixaSombra)], rig.escala)) return;
  const atual = faixaSombra;
  faixaSombra = outraFaixa(atual);
  if (ajustarCaixaSombra()) alocarMapaDaSombra(sol);
  faixaSombra = atual;
  if (ajustarCaixaSombra()) invalidarSombra('caixa');
}

/** Quanto a tela fica quieta antes de refazer o mapa da outra faixa. */
const ESPERA_OUTRA_FAIXA_MS = 400;
/** O giro do aparelho, a janela e a troca de perfil soltam o mapa da outra faixa: ele nasce de novo aqui, não na pinça. */
const refazerOutraFaixa = aposAssentar(alocarOutraFaixa, ESPERA_OUTRA_FAIXA_MS);

/** A pinça saiu da faixa da caixa: troca a caixa (e o mapa) para a outra. */
function seguirFaixaSombra(): void {
  const f = faixaDaSombra(rig.height, faixaSombra);
  if (f === faixaSombra) return;
  faixaSombra = f;
  if (ajustarCaixaSombra()) invalidarSombra('caixa');
}

/**
 * P1: a passada do lobo marca a lama. A pata que toca o chão pergunta a lama
 * do ponto (`pegadas_lama`) e a regra decide se marca; as marcas desbotam no
 * tempo de JOGO e mais depressa na chuva. O desenho repinta só quando muda.
 * L14/B27: com esqueleto, a pata que marca é a do MODELO — os ossos dos pés
 * lidos depois do mixer (`patas_lobo`), o pouso decidido pelo `ToquePatas`;
 * a marcha sintética (`Passada`) é só a reserva de animal sem esqueleto.
 */
function patasQueTocaram(dt: number): PataNoChao[] {
  if (!corpo) return [];
  const noChao = patasNoChao(corpo.noAr(),
    profundidadeAguaDela(origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX), corpo.porte);
  const rumo = Math.atan2(corpo.olhar.y, corpo.olhar.x);
  const leitor = world?.wolf.patas;
  if (leitor) {
    const toque = toqueDoLeitor(leitor);
    const pousos = toque.amostrar(leitor.ler(amostrasPatas), dt, velMarcha / PX, rumo, noChao);
    // L17/B30: a pata no apoio fica presa na marca (a perna dobra até ela), e B101: no chão da encosta.
    leitor.fixar(toque.desvio, inclinacaoDela.chao);
    ossosFrescos = true;
    return pousosAVista(leitor, pousos);
  }
  const c = paraCena(corpo.pos);
  const marcha = corpo.trotando() ? MARCHA_LOBO_GALOPE : MARCHA_LOBO_PASSO;
  return passadaLobo.avancar(c.x, c.z, rumo, marcha, noChao);
}

/** `dtJogo`: segundos de jogo do quadro (0 com o jogo pausado). */
function atualizarPegadas(dt: number, dtJogo: number): void {
  if (!corpo) return;
  const c = paraCena(corpo.pos);
  const chunks = cenaJanela?.conteudoAtual?.chunks;
  for (const pata of pousosLobo) {
    pegadas.marcar(pata, lamaNoPonto(superficie, chunks, pata.x, pata.z));
  }
  pousosLobo = [];
  pegadas.passo(dtJogo, climaAgora?.chuva ?? 0);
  pegadasView ??= criarPegadasView();
  pegadasView.atualizar(pipeline.renderer, pegadas.lista, pegadas.versao, c.x, c.z, dt);
}

const alturaDela = new AlturaDoCorpo(), inclinacaoDela = new InclinacaoDoCorpo();
/** A altura em que ela se apoia, sem salto ao trocar de apoio (ponte, lâmina, chão). */
function alturaDoApoio(dt: number, x: number, z: number): number {
  // PT1: no salto entre pedras, da altura de um apoio à do outro, e não a da água embaixo.
  const salto = corpo?.saltoDePedra();
  const em = (p: Vec2): number => alturaCorpoEm(paraCena(p), profNadoDela());
  const y = salto ? em(salto.de) + (em(salto.ate) - em(salto.de)) * salto.u : alturaCorpoEm({ x, z }, profNadoDela());
  // E2b: correndo com a ÁGUA ligada ela corre POR CIMA da água (na lâmina).
  const lamina = correSobreAgua() ? laminaEm(x, z) : -Infinity;
  const laje = lajeSob(x, z);
  const apoio: Apoio = lamina > y ? 'lamina' : salto || apoioAltoEm(x, z) !== null ? 'ponte' : laje && y === alturaDaLajeEm(x, z) ? laje : 'chao';
  const olhar = corpo!.olhar, prof = profNadoDela();
  // Na encosta o corpo se deita no chão; em cima do tronco, da pedra da travessia e da lâmina, não.
  const chao = apoio === 'ponte' || apoio === 'lamina' ? null
    : (px: number, pz: number): number => Math.max(apoio === 'chao' ? -Infinity : alturaDaLajeEm(px, pz), alturaCorpoSemPonte({ x: px, z: pz }, prof));
  inclinacaoDela.quadro(dt, chao, x, z, olhar.x, olhar.y, corpo!.porte, corpo!.z / PX);
  return alturaDela.quadro(dt, apoio, Math.max(y, lamina), x, z);
}

function syncViews(dt: number, dtReal: number, pausa: boolean): void {
  ossosFrescos = false;
  if (!world || !mundo || !corpo) return;
  // O quadro mostra o ponto entre os dois últimos passos: ela anda liso em qualquer taxa de quadros.
  const visto = corpo.vista(acc / FIXED);
  const local = localDe(visto);
  const chaoY = alturaDoApoio(dt, local.x, local.y);
  const y = chaoY + inclinacaoDela.sobe + visto.z / PX;
  world.wolf.root.position.set(local.x, y - world.wolf.foot, local.y);
  world.wolf.root.rotation.set(-inclinacaoDela.frente, Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y), -inclinacaoDela.lado, 'YXZ');
  // ANDAR NÃO É SÓ ROTA (2026-11-29): a inércia de chegada, a perseguição e o
  // VAGAR da autonomia movem o corpo com `emRota()` falso. Antes o clipe caía
  // em Idle e o lobo "travava duro" escorregando pelo chão.
  const andando = !pausa && corpo.emDeslocamento();
  const clipe = corpo.ataque
    ? 'Attack'
    : corpo.noAr()
      ? 'Gallop_Jump'
      : andando
        ? (corpo.trotando() ? 'Gallop' : 'Walk')
        : 'Idle';
  world.wolf.setClip(clipe);
  // L17/B30: o ritmo do clipe é a velocidade REAL do corpo ÷ a velocidade
  // natural do clipe (`ritmoDoLobo`): a pata no apoio recua tão depressa
  // quanto o corpo avança e fica parada no chão. Na neve, na rampa, na
  // inércia e no sprint o corpo anda em outra velocidade; ela sai do próprio
  // deslocamento do quadro, então vale para qualquer causa.
  const passoPx = Math.hypot(visto.x - vistaAnterior.x, visto.y - vistaAnterior.y);
  const velPx = dt > 0 ? passoPx / dt : 0;
  // Distância andada na sessão (registro; o rebase move `vistaAnterior` junto).
  if (passoPx < 5 * PX) desempenho.distanciaU += passoPx / PX;
  // O teleporte não é velocidade.
  if (!pausa && passoPx < 5 * PX) frenteDaCorrida.medir((visto.x - vistaAnterior.x) / PX, (visto.y - vistaAnterior.y) / PX, dt);
  posAnterior.x = corpo.pos.x;
  posAnterior.y = corpo.pos.y;
  vistaAnterior.x = visto.x;
  vistaAnterior.y = visto.y;
  // Suaviza a medida: a arrancada e o tranco não dão salto no ritmo do clipe.
  velMarcha += (velPx - velMarcha) * (1 - Math.exp(-Math.max(dt, 0) / 0.12));
  world.wolf.setMarcha(andando ? ritmoDoLobo(clipe, velMarcha / PX / inclinacaoDela.noPlano) : 1);
  world.wolf.patas?.soltar();
  world.wolf.mixer.update(dt);
  // As patas logo depois do mixer: o pouso e a trava (os ossos já presos
  // para o render e para quem ler os pés depois neste quadro).
  pousosLobo = patasQueTocaram(dt);
  desempenho.marca(F.lobo);

  // Eixo da câmera: no animal, mas ADIANTADO ao longo do caminho conforme o
  // trecho que falta. Caminhos longos mostram o destino; a mola abaixo evita
  // que arrancadas/recuos sacudam a vista.
  let fx = local.x;
  let fy = chaoY + 0.55;
  let fz = local.y;
  let aFrente: CaminhoAFrente | null = null;
  if (corpo.traco.length >= 2 && caminhoVale()) {
    const total = corpo.totalTraco();
    const restante = Math.max(0, total - corpo.tracoT);
    const arco = Math.min(restante, FRENTE_TRECHO * rig.height * PX);
    const adiante = pontoEm(corpo.traco, corpo.tracoT + arco) ?? visto;
    aFrente = { dx: (adiante.x - visto.x) / PX, dz: (adiante.y - visto.y) / PX, arco: arco / PX, total: total / PX };
    if (restante > 8) {
      const leadPx = Math.min(restante * 0.42, 10 * PX);
      const ahead = pontoEm(corpo.traco, Math.min(total, corpo.tracoT + leadPx));
      if (ahead) {
        const al = localDe(ahead);
        const ah = alturaChaoEm({ x: al.x, z: al.y }) + 0.55;
        fx = local.x + (al.x - local.x) * ADIANTO_CAMINHO;
        fz = local.y + (al.y - local.y) * ADIANTO_CAMINHO;
        fy = fy + (ah - fy) * ADIANTO_CAMINHO;
      }
    }
  }
  // R24: perto, a vista vai para o lado do caminho; do meio da pinça para perto, só ela.
  const perto = vistaDePerto(rig.height);
  const vista = rig.vistaDaFrente();
  const junto = frenteDaCorrida.junto(dtReal, vista);
  if (!pausa) frenteDaCorrida.rumo(aFrente, rig.height, dtReal);
  if (perto > 0) {
    const f = frenteDaCorrida.foco(vista);
    const falta = frenteDaCorrida.falta;
    rig.focus.x += junto.x * perto;
    rig.focus.z += junto.z * perto;
    fx = THREE.MathUtils.lerp(fx, local.x + f.x - falta.x, perto);
    fz = THREE.MathUtils.lerp(fz, local.y + f.z - falta.z, perto);
    fy = THREE.MathUtils.lerp(fy, chaoY + 0.55, perto);
  }
  rig.ela.set(local.x, chaoY + 0.55, local.y);
  rig.elasticFollow(fx, fy, fz, dtReal, perto);
  atualizarCameraAuto(dtReal);
  // MORRO NÃO TAPA A CRIATURA (T4, decisão D4): se o chão entre a câmera e o
  // animal subir acima do eixo de visão, a câmera fica mais íngreme (sobe) só o
  // necessário; sobe depressa e volta devagar, para não pulsar no relevo.
  // D-L4: parada e sem girar, a câmera reaproveita a conta do quadro anterior.
  focoOclusao.x = local.x;
  focoOclusao.y = chaoY + 0.55;
  focoOclusao.z = local.y;
  // CÂMERA PRÓXIMA: o que tapa é o chão na linha dela à câmera, que só no centro da tela é o eixo.
  const proxima = rig.vistaProxima(rig.pitch);
  const linha = proxima ? linhaDaVista(focoOclusao, rig.focus, proxima) : rig;
  const linhaLivre = pitchOclusao.calcular(
    mapaJanela ? alturasDaCamera : chaoDaCamera,
    focoOclusao,
    linha.yaw,
    linha.pitch,
    mapaJanela,
    (mapaJanela?.relevo as { edicoes?: number } | undefined)?.edicoes ?? 0,
    semOclusaoDaqui()
  );
  const pitchLivre = !proxima ? linhaLivre : linhaLivre < linha.pitch ? eixoDaLinha(linhaLivre, focoOclusao, rig.focus, proxima) : rig.pitch;
  // Na descida a vista baixa um pouco, devagar, para o alto da tela achar chão.
  const descer = proxima && mapaJanela ? pitchComChao(alturasDaCamera.chao, rig.focus, proxima) - rig.pitch : 0;
  desceNoVazio += (descer - desceNoVazio) * (1 - Math.exp(-DESCE_RITMO * Math.max(0, dtReal)));
  const ajusteAlvo = Math.min(pitchLivre - rig.pitch, proxima ? desceNoVazio : 0);
  const kAjuste = 1 - Math.exp(-(ajusteAlvo < rig.ajustePitch ? 10 : 2.5) * Math.max(0, dtReal));
  rig.ajustePitch += (ajusteAlvo - rig.ajustePitch) * kAjuste;
  rig.passoTremor(dtReal);
  rig.updatePosition();
  if (mapaJanela) rig.manterNaJanela(origemMundo, LARGURA_JANELA);
  // Zoom perto numa curva comprida: o adianto e a mola não a tiram da tela.
  // Com a vista girando, o adianto de lado não passa do dele; só o tranco dela (a falta) passa, macio.
  const falta = frenteDaCorrida.falta;
  rig.manterNaVista(local.x - falta.x * perto, chaoY + 0.55, local.y - falta.z * perto, 0, 0, 1 - perto * (1 - FRENTE_MAX));
  rig.manterNaVista(local.x, chaoY + 0.55, local.y, dtReal, perto);
  if (mapaJanela) {
    rig.fecharNoVeu(origemMundo, LARGURA_JANELA);
    rig.lerChaoPerto(alturasDaCamera.chao);
  }
  // CONE DE OCLUSÃO (2026-12-01): a câmera e o animal definem o eixo; o cone
  // vai até a câmera em qualquer zoom (um sistema só, sem máscara, textura ou
  // upload). A posição vem depois do `elasticFollow`/giro para o quadro usar a
  // câmera que vai desenhar.
  atualizarOclusao(
    world.oclusao,
    rig.camera.position,
    oclusaoAlvo.set(local.x, chaoY + 0.5, local.y)
  );
  world.oclusao.uOclusaoSome.value.set(...faixaDoSumico(aproximacao(rig.height), rig.vistaProxima(), rig.pitch));
  VISTA_LARGA.forma = formaAMais(aproximacao(rig.height));
  if (mapaJanela && corpo) {
    silhueta ??= criarSilhueta(world.wolf.root);
    const v = rig.vistaProxima();
    const l = v ? linhaDaVista(focoOclusao, rig.focus, v) : { yaw: rig.yaw, pitch: rig.pitch + rig.ajustePitch };
    const ate = v ? Math.hypot(rig.camera.position.x - local.x, rig.camera.position.z - local.y) : Infinity;
    silhueta.atualizar(alturasDaCamera.chao, pedrasAltasPerto(corpo.pos), local.x, chaoY, local.y, corpo.olhar, l.yaw, l.pitch, corpo.porte, dtReal, ate);
  }
  // L1.13d: com céu, o `ceu.atualizar` deste quadro reescreve a mesma luz
  // inteira (posição, alvo e matrizes) e ninguém a lê antes dele.
  // A sombra centra no centro da tela (`CameraRig.focus`), como a caixa dela supõe.
  seguirFaixaSombra();
  if (!(tempo && clima && ceu)) world.updateSun(rig.focus);
}

/** Lote 8: quadros do laço desde o boot (a abertura olha os primeiros). */
let quadroDoLaco = 0;
/** A tela de carregamento ainda cobre o jogo (até o 2º quadro). */
let telaCobrindo = false;

/** Tira a tela de carregamento (desvanece em 0,5 s) e anota quando, para o registro. */
function tirarTela(): void {
  // DO1: num salto a tela é a de espera; o laço chama de novo quando ele acaba.
  if (esperandoSalto) return;
  const el = document.getElementById('loading');
  telaCobrindo = false;
  desempenho.emAbertura = false;
  if (!el || (el.classList.contains('off') && !el.classList.contains('segura'))) return;
  const m = desempenho.marcosAbertura;
  // O desvanecer só começa quando o navegador entrega o quadro com a classe:
  // se a thread estiver presa, começa depois (o que o registro quer ver).
  el.addEventListener('transitionstart', () => {
    if (m.desvanecerComecou < 0) m.desvanecerComecou = performance.now();
  }, { once: true });
  el.classList.remove('segura');
  el.classList.add('off');
  m.telaSaiu = performance.now();
  m.quadroDaTela = quadroDoLaco;
  // AU1: os sons baixam depois da primeira imagem, um por vez.
  window.setTimeout(() => void som.carregar().then(guardarUsados), 1500);
}

/**
 * AU1 — o som do jogo (`audio/som_jogo.ts`): um retrato curto do quadro (a
 * câmera é o ouvinte; posição, chão e sinais da criatura; hora, vento, chuva,
 * água e fogo). Calado até o primeiro toque e com o SOM desligado.
 */
const som = new SomJogo();
ligarSomNaTela(som);
const somPos = new THREE.Vector3();
const somFrente = new THREE.Vector3();
const somCima = new THREE.Vector3();
/** SM2: a grama desenhada da janela, para o passo soar o que se vê. */
let somGrama: { mapa: MapaGerado; em: (x: number, z: number) => boolean } | null = null;
function pisaGrama(x: number, z: number): boolean {
  const m = mapaJanela;
  // O fundo da cratera e a laje não têm grama.
  if (!m || lajeSob(x, z) || (edicoesRelevo.length > 0 && fundoDeCratera(craterasAtuais(edicoesRelevo), x, z))) return false;
  if (somGrama?.mapa !== m) somGrama = { mapa: m, em: gramaDesenhada(m, margemDaGramaEm, (px, pz) => alturaDoPonto(m, px, pz)) };
  return somGrama.em(x, z);
}
/** SM2: o arbusto ou a moita que ela atravessa (o vão de pedra que abriga não roça). */
const atravessaArbusto = (x: number, z: number): boolean =>
  abrigoDePlantasDePe((cenaJanela?.abrigosPlantas() ?? []).filter((p) => p.especie !== ABRIGO_DE_PEDRA && Math.abs(p.x - x) < 2 && Math.abs(p.z - z) < 2), fogo, x, z) >= 0.5;
const somChao: ChaoSom = { profAgua: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, lama: 0, serapilheira: 0, copa: 0, grama: false, arbusto: false };
const memoSom = novoMemoAgua();
/** R30: a água num ponto, para o som (`AguaEm`). */
function aguaSomEm(x: number, z: number): AguaQueSoa | null | undefined {
  if (!(profundidadeAguaEm(x, z) > 0)) return undefined;
  const a = aguaQueSoa(aguaFixaMemo(memoSom, x, z, gerente?.semente ?? 42));
  // O trecho que a cratera soltou cala: na água da grade, a rasa passa por água branca e oscila.
  return a && trechoSolto(edicoesRelevo, x, z) ? null : a;
}
function quadroDoSom(dt: number, eventos: readonly string[], pausa: boolean): void {
  if (!world || !corpo) return;
  const cam = rig.camera;
  const e = cam.matrixWorld.elements;
  somFrente.set(-e[8], -e[9], -e[10]).normalize();
  somCima.set(e[4], e[5], e[6]).normalize();
  // O ouvinte fica à distância da ortográfica: o lado de cada som não muda com a CÂMERA PRÓXIMA.
  somPos.copy(cam.position).addScaledVector(somFrente, rig.distance - DISTANCIA_LONGE);
  const r = world.wolf.root.position;
  som.quadro({
    dt, pausa, eventos,
    camera: { pos: somPos, frente: somFrente, cima: somCima },
    criatura: r,
    escala: 1,
    correndo: corpo.correndo() && corpo.emDeslocamento(),
    // AU1b: o passo do som segue a fase do clipe de marcha (a passada do corpo).
    passada: world.wolf.faseMarcha?.() ?? undefined,
    chao: () => {
      const a = amostraChaoVento(r.x, r.z);
      if (!a) return null;
      const s = superficie?.amostrar(r.x, r.z);
      somChao.profAgua = profundidadeAguaEm(r.x, r.z);
      somChao.terra = a.terra; somChao.rocha = a.rocha; somChao.mata = a.mata; somChao.campo = a.campo;
      somChao.umidade = a.umidade; somChao.neve = a.neve; somChao.copa = a.copa; 
      somChao.grama = pisaGrama(r.x, r.z);
      somChao.arbusto = atravessaArbusto(r.x, r.z);
      somChao.serapilheira = s?.serapilheira ?? 0;
      somChao.piso = mapaJanela ? pisoDaMata(r.x, r.z, mapaJanela.semente) : null;
      somChao.lama = superficie ? superficie.lamaEm(r.x, r.z) : 0;
      return somChao;
    },
    sinais: sobrevivencia.sinaisSom(),
    luzSolar: tempo ? tempo.estado().luzSolar : 1,
    vento: climaAgora?.vento ?? 0.5,
    chuva: climaAgora?.chuva ?? 0,
    neve: climaAgora?.neve ?? 0,
    sopro: soproBote,
    clarao: ceu?.relampago ?? 0,
    aguaEm: profundidadeAguaEm,
    aguaSom: aguaSomEm,
    bichos: () => microfauna?.sim.bichos.values() ?? [],
    fogoPerto: (x, z, raio) => (fogo && fogo.nAtivos > 0 ? fogoMaisPerto(fogo.origem, fogo.largura, fogo.calor, fogo.ativos(), x, z, raio) : null),
  });
}

/** B52: o início da etapa corrente da fase `agua` (sem closure por quadro). */
let tEtapaAgua = 0;
/** DO1: a tela de espera do salto está na frente, e a cena de lá já foi desenhada uma vez atrás dela. */
let esperandoSalto = false;
let quadrosDoSalto = 0;
/**
 * DO1: um quadro do SALTO (ela foi posta fora da janela): o jogo para atrás da
 * tela de espera e só a janela de lá anda, no orçamento de sempre. `true`
 * enquanto espera. A tela sai no 2º quadro depois da troca: o 1º manda tudo à GPU.
 */
function quadroDoSalto(): boolean {
  const tela = document.getElementById('loading');
  if (!coordenador?.salto || !corpo) {
    if (esperandoSalto && ++quadrosDoSalto >= 2) {
      esperandoSalto = false;
      if (!telaCobrindo) tela?.classList.add('off');
    }
    return false;
  }
  if (!esperandoSalto) {
    esperandoSalto = true;
    if (tela) {
      tela.textContent = 'indo para lá…';
      tela.classList.remove('off');
    }
  }
  quadrosDoSalto = 0;
  posAnterior.x = corpo.pos.x;
  posAnterior.y = corpo.pos.y;
  // A câmera já fica lá: a pegada dela diz que chunks a troca precisa montados.
  const la = localDe(corpo.pos), pref = coordenador.prefetch, y = pref?.mapa && pref.agua ? alturaDoPonto(pref.mapa, la.x, la.y) + 0.55 : rig.focus.y;
  rig.focusOn(la.x, y, la.y);
  atualizarJanela();
  cenaJanela?.processarDescarte(2);
  atualizarPrefetch();
  return true;
}

function etapaAgua(e: number): void {
  const t = performance.now();
  desempenho.etapa(e, t - tEtapaAgua);
  tEtapaAgua = t;
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  // TESTE DE GPU: o quadro é do teste (jogo parado); o relógio do laço não acumula.
  if (testeGpu.quadro(now)) {
    last = now;
    return;
  }
  const inicioTrabalho = performance.now();
  const intervalo = now - last;
  quadroDoLaco++;
  // AC21: o MAPA DE TESTES anda o roteiro (o intervalo é o do quadro inteiro anterior).
  mapaTestes?.quadro(now, intervalo);
  revisao?.quadro(now);
  // Lote 8: quanto o carimbo do 1º quadro é anterior ao callback (o quadro foi
  // agendado durante a última tarefa do boot e só rodou depois dela).
  if (quadroDoLaco === 1) desempenho.marcosAbertura.atrasoRafQ1 = Math.max(0, inicioTrabalho - now);
  // Registro detalhado: abre as fases do quadro.
  contadorGl.zerarQuadro();
  const intervaloValido = desempenho.iniciarQuadro(inicioTrabalho, intervalo);
  // Lote 8: o 2º quadro começa depois de tudo o que o 1º deixou (a espera da
  // GPU, o envio): agora a tela sai e o jogo aparece já andando.
  if (telaCobrindo && quadroDoLaco >= 2) tirarTela();
  // A métrica recebe o intervalo BRUTO, antes do grampo do `dt` abaixo.
  const janelaFpsFechou = metrica.registrar(intervalo);
  const fasePreparo = coordenador?.prefetch?.fase;
  // > 34 ms, com as fases do quadro anterior (o trabalho antes do intervalo).
  if (intervalo > LIMIAR_LENTO_MS && intervaloValido && !ignorarQuadroLento) {
    desempenho.quadroLento(inicioTrabalho, intervalo, fasePreparo ?? null, coordenador?.pendente ?? null, !!gestos?.desenhando(), heapMb());
  } else if (desempenho.heapDevido(inicioTrabalho)) desempenho.leituraHeap(inicioTrabalho, heapMb());
  ignorarQuadroLento = false;
  const preparando = fasePreparo !== undefined && fasePreparo !== 'pronto';
  medidorStreaming.quadro(intervalo, preparando);
  const dtReal = Math.min(0.1, Math.max(0.0001, intervalo / 1000));
  last = now;
  if (!mundo || !corpo || !world) {
    pipeline.render(scene, rig.camera);
    return;
  }

  if (quadroDoSalto()) {
    desempenho.marca(F.preparo);
    fecharQuadroDetalhado(preparando);
    return;
  }

  // E5: o relatório noturno aberto pausa o corpo, o perigo e o relógio.
  const pausa = sobrevivencia.pausado();
  if (gestos) {
    // Na pausa o dedo não desenha nem segura: o gesto acaba, e o caminho já desenhado fica.
    if (pausa) anularGesto(gestos.cancelarTudo(nowMs()), true);
    if (intervalo > ENGASGO_MS) decidirDepoisDaFila();
    else processar(gestos.tick(now));
  }
  if (sobrevivencia.obedece()) teclado?.aplicar(corpo, mundo, alvos, rig.yaw);
  else teclado?.ignorar(corpo);
  // CÂMERA LENTA (decisão do operador, 2026-12-22): enquanto o traço é desenhado, o MUNDO TODO
  // anda devagar (ela, caçadores, fome, relógio, água, vento). Só a câmera, a barra e o som seguem no tempo real.
  const dt = dtReal * (gestos?.planejando() && sobrevivencia.obedece() ? gestosJson.planejamento.escala_tempo : 1);
  time += dt;
  const dtSim = pausa ? 0 : dt;
  // O passo de quem anda em segundos de JOGO (superfície, pegadas, neve da
  // copa): para com o relógio.
  const dtJogo = tempo && !pausa ? tempo.segundosDeJogo(dt) : 0;
  desempenho.marca(F.entrada);
  acc += dtSim;
  sincronizarContato();
  while (acc >= FIXED) {
    corpo.passo(FIXED, mundo, alvos);
    acc -= FIXED;
  }
  // E1: fome, sede, sono e vida (`sobrevivencia.ts`); desligada, não faz nada.
  sobrevivencia.quadro(dt, acaoDoCorpo({
    nadando: nadando(),
    correndo: corpo.correndo(), andando: corpo.emDeslocamento(), trotando: corpo.trotando(),
  }), !corpo.emDeslocamento());
  // R15: o tom da barra segue o bioma onde ela está (`barra_tom.ts`).
  tomDaBarra.quadro(dtReal);
  // E5 + E1b: fase e bloqueios do trecho zerado no corpo.
  sobrevivencia.aplicarCorpo(corpo);
  // E4: caçadores, presa e o fogo que queima (`perigo_view.ts`); desligada, nada.
  if (!pausa) quadroDoPerigo(dt);
  quadroDaMarca();
  desempenho.marca(F.corpo);
  // O streaming vem DEPOIS do passo (o corpo já se moveu) e ANTES dos efeitos
  // desta fatia: depósitos, marcas e tiros nascem na janela nova.
  atualizarJanela();
  desempenho.marca(F.janela);
  // A janela antiga é solta aos poucos, em ETAPAS de até 2 ms por quadro (antes
  // era no mínimo uma janela inteira por quadro, e isso era o engasgo seguinte
  // ao shift), e a próxima começa a ser montada escondida assim que o corpo se
  // aproxima de uma borda.
  cenaJanela?.processarDescarte(2);
  desempenho.marca(F.descarte);
  // M-L9: os chunks refeitos por crateras montam aos poucos (a nuvem cobre).
  cenaJanela?.processarRefeitos(4);
  desempenho.marca(F.refeitos);
  atualizarPrefetch();
  desempenho.marca(F.preparo);
  // AC19: as fases `vida` (etapas `vida_eventos` … `vida_plantas`), `acoes` e
  // `agua` (`agua_passo`, `agua_pocas`), para o registro dizer onde pesou.
  tEtapaAgua = performance.now();
  const eventosCorpo = corpo.drenarEventos();
  // A decolagem e o pouso ainda tocam a água: o rastro bate neste quadro (na pausa, no primeiro depois dela).
  pulsoAgua ||= eventosCorpo.includes('pulo:on') || eventosCorpo.includes('pulo:off') || eventosCorpo.includes('pulo:auto');
  // E1b: o pulo gasta sede; cada habilidade gasta fome e não sai com ela zerada.
  sobrevivencia.eventosCorpo(eventosCorpo);
  // E2b: o bote solta o vento (se ligado no seletor; gasta fome).
  const bote = eventosCorpo.includes('bote:on') || eventosCorpo.includes('bote:mira');
  if (bote && habilidades.vento && sobrevivencia.habilidade('vento')) ventoDoBote();
  // B48: o esbarrão do corpo numa árvore (correndo): ela parou e o caminho
  // se desfez (`sim/corpo`); só aquela árvore balança, sem vento.
  const batidaArvore = eventosCorpo.includes('esbarrao:arvore') ? corpo.esbarraoEm : null;
  if (batidaArvore) {
    baterArvore(batidas, paraCena(batidaArvore.de), paraCena(batidaArvore.arvore));
    rig.chacoalhar();
    // B71: o traço em curso acaba na batida; senão o `livePath` deste mesmo
    // quadro refaria a rota. O dedo só volta a valer num toque novo.
    if (gestos?.desenhando()) anularGesto(gestos.cancelarTudo(nowMs()));
  }
  // E3c: a rajada e o esbarrão da corrida derrubam frutos (só os da árvore batida).
  quedaFrutos.quadro(dt, batidaArvore && paraCena(batidaArvore.arvore));
  etapaAgua(E.vida_eventos);
  // E3d: a microfauna (o pouso do bote e a corrida pegam; insetos ao passar).
  if (!pausa) esperaBacias.quadro(dt);
  if (!pausa) quadroDaMicrofauna(dt, eventosCorpo);
  etapaAgua(E.vida_micro);
  // E3e: o cenário vivo (só visual).
  if (!pausa) quadroDoCenario(dt, etapaAgua);
  desempenho.marca(F.vida);
  // E2b: o bote que cai sobre a presa a pega (e come).
  if (eventosCorpo.includes('bote:acerto:' + ID_BICHO.presa)) perigoView?.esbarrao('presa', 0, 0, 0);
  // E4b-1: o bote, o esbarrão (batida da rota), o golpe do fim do traço e o tiro de fogo ferem o caçador.
  for (const esp of ['carnivoro', 'herbivoro'] as const) {
    const id = ID_BICHO[esp];
    const kd = sobrevivencia.fatorDano(); // E5b: fase, adaptação e aperfeiçoamento
    for (const golpe of golpesDela(eventosCorpo, id, corpo.tiroComElemento)) perigoView?.ferir(esp, golpe, kd);
  }
  // E2b: o rosnado (tiro sem elemento) faz o caçador perto hesitar.
  if (eventosCorpo.some((e) => e.startsWith('rosnado:'))) {
    const l = localDe(corpo.pos);
    perigoView?.rosnado(l.x, l.y);
  }
  // E2b: segurar parado = cratera, à frente da criatura.
  if (eventosCorpo.includes('cratera:pedido') && habilidades.cratera) editarRelevo('cratera', undefined, () => sobrevivencia.habilidade('cratera'));
  // E2b: tiro = fogo — a fome sai no disparo, e o impacto acende fogo. A
  // posição vem rebaseada após o shift acima.
  if (eventosCorpo.includes('tiro:disparo') && corpo.tiroComElemento) sobrevivencia.habilidade('fogo');
  for (const p of corpo.drenarImpactos()) {
    if (fogo) fogo.acender(mundo.celulaDe(p), ambienteDoFogo(0), agua ?? undefined);
    // R18: o fogo espanta e queima a microfauna perto do impacto.
    if (corpo.tiroComElemento) {
      const li = localDe(p);
      abalar('fogo', li.x, li.y);
    }
  }
  desempenho.marca(F.acoes);
  tEtapaAgua = performance.now();
  if (!pausa) rastroDeAgua(dt);
  aguaAcc = Math.min(aguaAcc + (pausa ? 0 : dt), 1 / 10);
  let passosAgua = 0;
  while (aguaAcc >= 1 / 30 && passosAgua < 3) {
    if (agua) {
      // Chuva LÍQUIDA, em tempo real: a neve não despeja água e o acelerador
      // do calendário não transforma uma tempestade em inundação instantânea.
      // A7c: na janela inteira, não só em volta do animal.
      chover(agua, climaAgora?.chuva ?? 0, 1 / 30, passoChuva++);
      agua.passo(1 / 30);
    }
    aguaAcc -= 1 / 30;
    passosAgua++;
  }
  etapaAgua(E.agua_passo);
  // A7c: a chuva molha a janela inteira; a lâmina sai só no recorte da câmera.
  if (agua && mapaJanela) {
    pocas.atualizar(agua, mapaJanela, pausa ? 0 : dt,
      regiaoDaCamera(rig.camera, rig.focus.y, mapaJanela.origem, agua.largura, agua.altura, agua.sobeCheia > 0), bocasPerto);
  }
  // DS10: a poça desenhada chega à textura que a grama lê.
  pintarPocaNaGrama(agua, mapaJanela?.origem ?? [0, 0], pocas.profundidadeDesenhada(), pocas.versaoDesenhada());
  // A7e: na cheia a lâmina da grade toma o rio/lago; a fixa esmaece por baixo.
  definirPesoCheia(agua ? pesoCheia(agua.sobeCheia) : 0);
  // N3b: o nenúfar (cartão da beira) boia na água subida.
  const uCheiaBeira = world?.grama?.uniforms.uBeiraCheia;
  if (uCheiaBeira) uCheiaBeira.value = agua ? agua.sobeCheia : 0;
  etapaAgua(E.agua_pocas);
  desempenho.marca(F.agua);
  atualizarFogo(dt, pausa);
  const copasAgora = fogo ? copasDoFogo.conferir(dt, fogo) : null;
  if (copasAgora) {
    particulas?.definirCopas(copasAgora);
    superficie?.definirCopas(copasDoChao(copasAgora));
  }
  desempenho.marca(F.fogo);

  livePath();
  desempenho.marca(F.caminho);
  syncViews(dt, dtReal, pausa);
  desempenho.marca(F.camera);
  // L1.13c: o estado do relógio depois do avanço, uma vez (as partículas o reusam).
  let etQuadro: ReturnType<Tempo['estado']> | null = null;
  if (tempo && clima && ceu) {
    if (!pausa) tempo.avancar(dt);
    const et = tempo.estado();
    etQuadro = et;
    climaAgora = clima.atualizar(et);
    ceu.aproximacao = aproximacao(rig.height);
    ceu.distanciaFoco = rig.distance;
    ceu.atualizar(et, climaAgora, rig.focus, dt, pipeline.scale / 100);
    // R14: a mancha de contato puxada para o lado oposto ao sol (sem sol volta ao pé).
    atualizarSolDaMancha(ceu.forcaSolVisivel, ceu.luminaresAgua.sol);
    // R4: no banhado a névoa baixa engrossa de madrugada e de manhã cedo, mais
    // provável em clima úmido; entra e sai em ~3 s (andar até o pântano, ou o
    // sorteio do dia virando ao meio-dia), nunca de estalo.
    const lama = superficie && corpo
      ? superficie.lamaEm(origemMundo.x + corpo.pos.x / PX, origemMundo.y + corpo.pos.y / PX) : 0;
    const alvoPantano = nevoaDoPantano(lama, et, climaAgora);
    nevoaPantano += (alvoPantano - nevoaPantano) * Math.min(1, dt / 3);
    // Folhagem: paleta da estação, neve nas copas (segundos de JOGO, como o
    // chão) e folha molhada (segundos reais: a chuva molha na hora e não seca
    // instantaneamente em 1000×). A direção do sol/lua é a viva do `sunDir`,
    // escrita pelo `ceu_view`; a luz é a mesma cor que ilumina o resto.
    atualizarFolhagem(
      world.folhagem,
      et.estacao,
      climaAgora,
      dtJogo,
      pausa ? 0 : dt,
      world.sunDir,
      ceu.luzBrilho,
      fracaoDoAno(et)
    );
    // Item 2: frutos das árvores pelo calendário (`sim/frutos`).
    atualizarFrutos(fracaoDoAno(et));
    atualizarUrze(fracaoDoAno(et));
    // R32: a folha seca que já caiu.
    atualizarFolhasDoChao(fracaoDoAno(et));
    desempenho.marca(F.ceu);
    if (superficie) {
      // A superfície anda em SEGUNDOS DE JOGO (o `fator` e o acelerador já
      // entram aqui, como no relógio), num passo AGREGADO só, a cada 1/30 s
      // real: o tempo todo entra (nada se perde em 1× nem em 1000×). Antes eram
      // 3 passos de 0,1 s + o resto a cada quadro — 4 varreduras da grade
      // inteira por quadro, o maior custo de CPU do laço; neve, umidade e
      // serapilheira mudam em horas de jogo e a pisada é imediata (abaixo).
      superficieAcc += dtJogo;
      superficieReal += dt;
      if (superficieReal >= CADENCIA_SUPERFICIE && superficieAcc > 0) {
        superficie.passoEmPartes(superficieAcc, climaAgora, et.estacao, et.posicaoEstacao);
        superficieAcc = 0;
        superficieReal = 0;
        // A água que encheu uma cratera derrete a neve que cai nela (ou que a volta ao jogo pôs ali).
        for (const c of craterasAtuais(edicoesRelevo)) {
          superficie.tirarNeve(c.x, c.z, c.raio, (x, z) => profundidadeAguaEm(x, z) > 0.02);
        }
      }
      // Pisada: carimba a cada 0,30 unidade andada na superfície (o raio do
      // disco é 0,4, então os carimbos se sobrepõem de propósito: o rastro
      // fica contínuo; o que se evita é carimbar todo quadro parado).
      const w = localDe(corpo.pos);
      const ult = ultimoCarimbo;
      // No ar (bote, pulo) ela não pisa: a trilha recomeça no pouso.
      if (!corpo.noAr() && (!ult || Math.hypot(w.x - ult.x, w.y - ult.y) > CARIMBO_PISADA)) {
        superficie.pisar(w.x, w.y);
        ultimoCarimbo = { x: w.x, y: w.y };
      }
      world.chao?.atualizar(superficie, climaAgora, et.posicaoEstacao);
    }
    desempenho.marca(F.superficie);
    // Grama volumétrica: a estação troca a paleta das cerdas e liga a flor na
    // primavera; a neve e a umidade chegam pelo splat que o chão já subiu.
    // AC10: grama e chão leem a posição contínua (a virada da semana, como as copas).
    world.grama?.atualizar(et.posicaoEstacao, climaAgora);
  }
  pathView?.rotateMarker(time);
  overlays?.update(corpo, corpo.vista(acc / FIXED), alvos, time, paraCena, alturaCaminhoDeSim,
    comidaMarcada && corpo.marcaId === comidaMarcada.id ? simDeMundo(comidaMarcada.x, comidaMarcada.z) : null);
  vento?.avancar(dt);
  if (vento && world) {
    // O clima escala a base do campo; as fontes de habilidade somam por cima.
    vento.ambiente = climaAgora?.vento ?? 1;
    const aqui = localDe(corpo.pos);
    // V2: a próxima rajada nasce atrás do animal (não da origem do mundo).
    vento.centro = aqui;
    vento.semente = gerente?.semente ?? 42;
    const u = vento.uniformizar(aqui);
    // A frente de rajada entra na força visual: é ela que faz a copa (e agora
    // o tronco) dar aquele empurrão a cada tantos segundos.
    const escalaRajada = 1.2 * (0.7 + 0.5 * (climaAgora?.vento ?? 1));
    const rajada = u.frente_total * escalaRajada;
    // V2: as mesmas bandas, com o mesmo fator, atravessam a grama e a flora
    // baixa como ondas no rumo do vento (`sim/vento_porte`, `rajadaEm`).
    if (world.grama) {
      vento.bandasDeRajada(world.grama.uniforms.uRajadas.value as Float32Array, RAJADAS_MAX, aqui, escalaRajada);
      // B50b: as árvores (e as cortinas) leem as mesmas bandas com a entrada esticada (sem degrau).
      vento.bandasDeRajada(UNIFORME_RAJADAS_ARVORE.value, RAJADAS_MAX, aqui, escalaRajada, DOBRA_RAJADA_ENTRADA);
      // V2b: fora das rajadas, só as brisas espaçadas mexem a vegetação; o
      // fundo vai sem a rajada (ela já entra pelas bandas, no ponto).
      vento.brisasPerto(world.grama.uniforms.uBrisas.value as Float32Array, BRISAS_MAX, aqui);
      world.grama.uniforms.uVentoBase.value = u.forca;
      // B38: o sopro do bote envelhece e chega aos materiais (força 0: nada).
      const dSopro = world.grama.uniforms.uSopro.value as Float32Array;
      soproBote = passoDoSoproDoBote(soproBote, dt, dSopro);
      // B50f: as plantas baixas somam este sopro e os que perderam a vaga (onda e mola).
      SOPROS_BAIXOS_JOGO.passo(dSopro, dt);
      passoVentoVisivel(dt, aqui, etQuadro?.posicaoEstacao ?? 0);
    }
    // B48: as batidas na árvore envelhecem (a mola assenta e a vaga se solta).
    if (batidas.length || UNIFORME_BATIDA.value[5] !== 0 || UNIFORME_BATIDA.value[13] !== 0) {
      passoDasBatidas(batidas, dt);
      dadosDaBatida(UNIFORME_BATIDA.value, batidas);
    }
    // Direção com inércia (2,5 s): o campo pode virar, mas o desenho (chuva,
    // neve, folhas, tronco) não troca de lado num quadro.
    const alvoX = u.direcao.x;
    const alvoY = u.direcao.y;
    const dir = world.wind.dir.value;
    const k = 1 - Math.exp(-Math.max(0, dt) / 2.5);
    dir.x += (alvoX - dir.x) * k;
    dir.y += (alvoY - dir.y) * k;
    if (dir.lengthSq() > 1e-6) dir.normalize();
    world.wind.force.value = u.forca + rajada;
    world.wind.time.value = u.tempo;
    // As ondas do vento forte correm a partir do animal, a qualquer distância da origem.
    ONDAS_FORTE_JOGO.passo(u.tempo, dir, aqui.x, aqui.y);
    // B50c (AC14 nº 1): o vento por árvore, com o acúmulo, uma vez por célula na CPU.
    if (world.grama && OTIM.campoVentoArvores) {
      passoCampoArvores(dt, {
        fundo: u.forca,
        dir: { x: dir.x, z: dir.y },
        tempo: u.tempo,
        ondas: ONDAS_FORTE_JOGO,
        rajadas: UNIFORME_RAJADAS_ARVORE.value,
        brisas: world.grama.uniforms.uBrisas.value as Float32Array,
        sopro: world.grama.uniforms.uSopro.value as Float32Array,
        batida: UNIFORME_BATIDA.value,
        centro: { x: aqui.x, z: aqui.y },
      });
    }
  }
  desempenho.marca(F.vento);
  // V1/B16: a passada do animal abre a vegetação alta e ela volta (sem trilho).
  if (world?.grama) {
    const c = paraCena(corpo.pos);
    passagem.atualizar(time, c.x, c.z, !corpo.noAr());
    (world.grama.uniforms.uPassagem.value as Float32Array).set(passagem.dados);
    (world.grama.uniforms.uPassagemCaixa.value as Float32Array).set(passagem.caixa);
    (world.grama.uniforms.uPassagemGrupos.value as Float32Array).set(passagem.grupos);
  }
  // MA3b: o cascalho que a pata joga e a encosta solta que escorre sob o passo.
  if (world?.grama) {
    pedrasSoltas ??= new PedrasSoltasView(scene, world.grama.uniforms, world.nuvens);
    const c = paraCena(corpo.pos);
    pedrasSoltas.atualizar(dt, { x: c.x, z: c.z, noChao: !corpo.noAr() && apoioAltoEm(c.x, c.z) === null && profundidadeAguaEm(c.x, c.z) <= 0, patas: pousosLobo }, chaoDasPedras);
  }
  moverFolhas(dt);
  atualizarPegadas(dt, dtJogo);
  desempenho.marca(F.pegadas);
  if (particulas && tempo && climaAgora && ceu && world) {
    particulas.atualizar(
      dt,
      etQuadro ?? tempo.estado(),
      climaAgora,
      rig.focus,
      { x: world.wind.dir.value.x, y: world.wind.dir.value.y, forca: world.wind.force.value },
      ceu.luzCena,
      pipeline.scale / 100,
    );
  }
  // AC12: os buffers do vento visível (escondido quando nada vive: custo zero na calmaria).
  const alvo = pipeline.getSize();
  ventoVisivel.atualizar(alvo.h, alvo.dpr * (pipeline.scale / 100), ceu?.luzCena ?? world!.hemi.color);
  arVento.atualizar(rig.focus, alvo.w, alvo.h, alvo.dpr * (pipeline.scale / 100), ceu?.luzCena ?? world!.hemi.color,
    ceu && world!.grama ? { grama: world!.grama.uniforms, luz: ceu.luzNoChao } : undefined);
  desempenho.marca(F.particulas);
  // Nuvens: a máscara anda com o vento e fica mais densa com o céu fechado.
  if (world.nuvens) {
    const nuvensAgora = climaAgora?.nuvens ?? 0;
    world.nuvens.uNuvemForca.value = 0.35 + 0.3 * nuvensAgora;
    // A sombra anda com o vento a ~0,35 unidade/s (a máscara cobre ~36).
    const passo = dt * 0.01;
    world.nuvens.uNuvemOff.value.x = (world.nuvens.uNuvemOff.value.x + world.wind.dir.value.x * passo) % 1000;
    world.nuvens.uNuvemOff.value.y = (world.nuvens.uNuvemOff.value.y + world.wind.dir.value.y * passo) % 1000;
  }
  // B39: a fase em etapas (luz e fluidez), para o registro dizer onde pesou.
  const tLuzAgua = performance.now();
  if (ceu) {
    const corCeu = scene.fog instanceof THREE.Fog ? scene.fog.color : ceu.luzCena;
    // B2 reaproveita a hora dourada e suas tintas, sem outro relógio solar.
    const horaBrilho = feixesDoHorario(ceu.elevacaoSolAgora, ESTILO.atmosfera);
    corFeixeLua.copy(ceu.tardeAgora ? CORES_FEIXES.tarde : CORES_FEIXES.manha)
      .lerp(ceu.luminaresAgua.corSol, 1 - horaBrilho.dourado);
    atualizarLuzDaAgua(time, ceu.luzCena, corCeu, rig.camera, ceu.corZenite,
      ceu.luminaresAgua, corFeixeLua);
  }
  const tFluidez = performance.now();
  desempenho.etapa(E.agua_luz, tFluidez - tLuzAgua);
  atualizarFluidez(dt, pausa);
  desempenho.etapa(E.agua_fluidez, performance.now() - tFluidez);
  desempenho.marca(F.luz_agua);
  atualizarEstiloDoQuadro();
  quadroDoSom(dtReal, eventosCorpo, pausa);
  perf?.antes(scene);
  desempenho.marca(F.estilo);
  // Amostra da GPU no jogo: ela se esvazia antes, e do começo do desenho até ler 1 pixel é a latência
  // dela, sempre maior que o custo. Esperar dá um tranco: só com o painel aberto, a cada poucos segundos.
  const amostrar = !amostraGpu.todoQuadro && (painelDebug !== null && (sincronizarGpu || (!ENSAIO && inicioTrabalho - amostraGpu.ultima >= AMOSTRA_GPU_MS)));
  let espera = 0;
  if (amostrar) {
    espera = esperarGpu();
    desempenho.saltar();
    amostraGpu.ultima = inicioTrabalho;
  }
  const tDesenho = performance.now();
  pipeline.render(scene, rig.camera);
  desempenho.marca(F.render);
  if (amostrar) {
    espera += esperarGpu();
    amostraGpu.ms = performance.now() - tDesenho;
    desempenho.amostraGpu(amostraGpu.ms);
    desempenho.saltar();
  } else if (amostraGpu.todoQuadro) {
    const t = performance.now();
    amostrarEmRajada();
    espera = performance.now() - t;
    desempenho.amostraGpu(amostraGpu.ms, true);
    desempenho.saltar();
  }
  perf?.depois();
  // `&gpu=1` (ou ESPERAR GPU): aqui a espera conta; no registro ela vai em `gpu_ms`.
  if (sincronizarGpu && !amostraGpu.todoQuadro) espera = 0;
  medidorTrabalho.registrar(performance.now() - inicioTrabalho - espera);
  perf?.quadro(intervalo, performance.now() - inicioTrabalho - espera);

  const fpsReal = metrica.fps;
  const duracaoJanelaMs = metrica.duracaoJanelaMs;
  if (janelaFpsFechou && fpsReal !== null && duracaoJanelaMs !== null) {
    // HUD e AUTO compartilham a janela real; engasgos entram sem grampo.
    lastFps = fpsReal;
    hud.setFps(lastFps);
    medidorTrabalho.fechar();
    hud.setFpsPotencial(medidorTrabalho.fpsPotencial);
    atualizarPainelDebug();
    particulas?.ajustarAuto(fpsReal, duracaoJanelaMs / 1000);
    atualizarHudTempo();
  }
  fecharQuadroDetalhado(preparando);
  if (telaCobrindo && quadroDoLaco === 1) {
    // Lote 8: atrás da tela, espera a GPU acabar o 1º quadro (1 pixel) e
    // anota quanto levou. Fora do trabalho do quadro.
    desempenho.marcosAbertura.esperaGpuMs = esperarGpu();
  }
}

/** Fecha as fases do quadro com os contadores de GPU/memória e grava a série a cada 10 s. */
function fecharQuadroDetalhado(preparando: boolean): void {
  const mem = pipeline.renderer.info.memory;
  const c = contadoresQuadro;
  c.envios = contadorGl?.envios ?? 0;
  c.bytes = contadorGl?.bytes ?? 0;
  c.programas = contadorGl?.programas ?? 0;
  c.buffers = contadorGl?.buffers ?? 0;
  c.texturas = contadorGl?.texturas ?? 0;
  desempenho.fecharQuadro(c, preparando);
  const t = performance.now();
  if (!desempenho.serieDevida(t)) return;
  const { calls, triangles } = pipeline.getStats();
  const a = amostraSerie;
  a.fps = lastFps;
  a.p95 = metrica.percentil(95);
  a.heapMb = heapMb();
  a.geometrias = mem.geometries;
  a.texturas = mem.textures;
  a.programas = pipeline.renderer.info.programs?.length ?? 0;
  a.chunks = cenaJanela?.chunksGuardados ?? 0;
  a.triangulos = triangles;
  a.chamadas = calls;
  const l = corpo ? localDe(corpo.pos) : null;
  if (l && mapaJanela) {
    const [ox, oz] = mapaJanela.origem, nome = pesoDaMontanha(l.x + ox, l.y + oz, mapaJanela.semente) >= 0.5 ? 'MONTANHA' : mapaJanela.biomas[Math.floor(l.y)]?.[Math.floor(l.x)];
    a.x = l.x + ox;
    a.z = l.y + oz;
    a.lugar = Math.max(0, (LUGARES_SERIE as readonly string[]).indexOf(nome ?? '?'));
  }
  a.zoom = rig.height;
  desempenho.amostrarSerie(t, a);
}

function onBarDown(e: PointerEvent): void {
  dedosNoGiro.baixar(e.pointerId, { x: e.clientX, y: e.clientY });
  giroDaBarra.baixar(e.pointerId, e.clientX);
  bar.setPointerCapture(e.pointerId);
}
/** Onde o dedo está, sem salto se a tela girou com ele nela. */
function pontoDoDedo(e: PointerEvent): Vec2 {
  return dedosNoGiro.ponto(e.pointerId, { x: e.clientX, y: e.clientY });
}
function onBarMove(e: PointerEvent): void {
  const px = giroDaBarra.mover(e.pointerId, pontoDoDedo(e).x);
  girarNaMao(px);
}
function onBarUp(e: PointerEvent): void {
  dedosNoGiro.soltar(e.pointerId);
  giroDaBarra.soltar(e.pointerId);
}

function onDown(e: PointerEvent): void {
  if (!gestos || !botaoDeGesto(e)) return; // mouse não faz gesto; o direito gira a câmera (mouse.ts)
  canvas.setPointerCapture(e.pointerId);
  if (!gestos.desenhando()) {
    // Sem salto na barra: o dedo dela muda de lugar sem girar a vista.
    for (const [id, p] of dedosNoGiro.naTela()) {
      dedos.mover(id, p);
      giroDaBarra.mover(id, p.x);
    }
  }
  dedosNoGiro.baixar(e.pointerId, { x: e.clientX, y: e.clientY });
  const descida = dedos.baixar(e.pointerId, { x: e.clientX, y: e.clientY }, gestos.desenhando(), rig.height);
  // CAM1: o 2º dedo com o 1º desenhando só gira a câmera (o caminho segue);
  // um 3º dedo não faz nada.
  // CAM1b: o 2º dedo na tela para a CÂMERA AUTO até o próximo traço.
  if (descida === 'giro_traco' || descida === 'dois_dedos') cameraAuto.pausar();
  if (descida === 'giro_traco' || descida === 'ignorar') return;
  if (descida === 'dois_dedos') {
    // Cancela o que o 1º dedo começou: segurando, o sprint para aqui (o soltar
    // dele já não é do gesto e não o pararia).
    anularGesto(gestos.cancelarTudo(nowMs()));
    return;
  }
  gestoCorpoInicio = corpo ? { ...corpo.pos } : v2(0, 0);
  gestoPontosMundo = [];
  gestoIndice = 0;
  cameraAuto.esperar();
  gestos.iniciar(e.pointerId, { x: e.clientX, y: e.clientY }, quandoFoi(e));
}

function onMove(e: PointerEvent): void {
  if (!gestos) return;
  const p = pontoDoDedo(e);
  const mov = dedos.mover(e.pointerId, p);
  if (mov.altura !== null) rig.setHeight(mov.altura);
  girarNaMao(mov.girarPx);
  if (!mov.doGesto) return;
  if (gestos.ativo() && !gestos.desenhando() && gestos.segurando()) {
    const min = gestosJson.limiares.desenho_min_px;
    if (Math.hypot(p.x - gestos.inicio().x, p.y - gestos.inicio().y) > min) {
      gestoCorpoInicio = corpo ? { ...corpo.pos } : v2(0, 0);
      gestoPontosMundo = [];
      gestoIndice = 0;
      comecouTraco();
      gestos.recomecar(p, quandoFoi(e));
      tracoStarted = false;
    }
  }
  const desenhava = gestos.desenhando();
  gestos.mover(e.pointerId, p, quandoFoi(e));
  if (!desenhava && gestos.desenhando()) comecouTraco();
  // Aqui NÃO se refaz a rota: o laço chama `livePath()` uma vez por quadro. Um
  // `livePath` por evento de ponteiro repetia Douglas-Peucker + limpeza +
  // marcas dezenas de vezes no mesmo quadro e deixava o arrasto pesado.
}

function onUp(e: PointerEvent): void {
  const p = pontoDoDedo(e);
  dedosNoGiro.soltar(e.pointerId);
  const doGesto = dedos.soltar(e.pointerId);
  if (!gestos || !doGesto) return;
  const t = quandoFoi(e);
  // o toque anterior, vencido, sai com o retrato dele (o de baixo o trocaria); o segurar não nasce na subida
  processar(gestos.tick(t, true));
  // E2b: o que estava sob o dedo AO SOLTAR (o toque só vira evento depois da
  // janela do duplo, e o bicho anda nesse meio tempo).
  if (gestos.ativo() && !gestos.desenhando() && !gestos.segurando()) {
    const ponto = mundoDeTela({ x: e.clientX, y: e.clientY });
    toqueSolto = { ponto, tocaveis: tocaveisAgora(ponto), destino: corpo?.destinoDoTraco() ?? null, t: nowMs() };
  }
  processar(gestos.soltar(e.pointerId, p, t));
  // Idem: o laço desenha a rota no próximo quadro; o gesto apenas termina aqui.
}

/**
 * TOQUE INTERROMPIDO (B2, decisão do operador 2026-12-02): `pointercancel` NÃO
 * é soltar. O que o toque começou é anulado — o traço ao vivo deixa de ser
 * caminho, o segurar não deixa cauda nem termina a habilidade — e nada do que
 * a soltura faria (tiro, pulo, fechar a rota) acontece. `ficaRota` (a pausa): o
 * caminho já desenhado continua valendo.
 */
function anularGesto(estado: GestoCancelado | null, ficaRota = false): void {
  if (!estado) return;
  if (corpo) {
    corpo.dedoNoTraco = false;
    if (estado.desenhando && tracoStarted && !ficaRota) corpo.cancelarRota();
    if (estado.segurando) corpo.cancelarSegurar();
  }
  tracoStarted = false;
  gestoPontosMundo = [];
  gestoIndice = 0;
}

function onCancel(e: PointerEvent): void {
  dedosNoGiro.soltar(e.pointerId);
  const doGesto = dedos.soltar(e.pointerId);
  if (!gestos || !doGesto) return;
  anularGesto(gestos.cancelar(e.pointerId, nowMs()));
}

/** App/aba em segundo plano com o dedo na tela: o toque foi interrompido. */
function cancelarToquesAtivos(): void {
  dedos.limpar();
  dedosNoGiro.limpar();
  giroDaBarra.limpar();
  if (gestos) anularGesto(gestos.cancelarTudo(nowMs()));
}

function ligarEntradas(): void {
  window.addEventListener('resize', telaMudou);
  window.addEventListener('orientationchange', () => {
    telaMudou();
    setTimeout(telaMudou, 120);
  });
  bar.addEventListener('pointerdown', onBarDown);
  bar.addEventListener('pointermove', onBarMove);
  bar.addEventListener('pointerup', onBarUp);
  bar.addEventListener('pointercancel', onBarUp);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  teclado = ligarTeclado(() => document.getElementById('abertura')?.hidden === false);
  ligarMouse(canvas, rig, girarNaMao);
  // Aba oculta: o rAF para, e o 1º quadro de volta traria todo o tempo fora
  // como um "engasgo". Esse quadro não entra, e na volta a métrica recomeça.
  // Ir para o segundo plano também interrompe o toque em curso (B2).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') metrica.reiniciar();
    else cancelarToquesAtivos();
    metrica.ignorarProximo();
    medidorStreaming.ignorarProximo();
    desempenho.ignorarProximo();
    desempenho.visibilidade(document.visibilityState === 'visible', performance.now());
    ignorarQuadroLento = true;
  });
}

/**
 * Sistemas que NÃO dependem da cena: clima, céu, partículas, vento, HUD, gestos,
 * overlays e o laço. O boot da janela procedural entrega `world`, `mundo`,
 * `corpo`, `alvos` e `superficie`; daqui para frente é o jogo.
 */
function iniciarSistemas(copas?: CopaParticula[]): void {
  if (!world || !mundo || !corpo) return;
  gestos = new Gestos(gestosJson.limiares as never);
  overlays = new Overlays(scene);
  // B33: o pontilhado vai à cena desenhada depois do passe final (por cima de tudo).
  pathView = new PathView(pipeline.cenaPorCima);

  // TERRENO (regra da C4 LIGADA): a superfície fala em unidades de MUNDO e o
  // corpo, em px da SIM. O adaptador lê `superficie` e `origemMundo` VIVOS, então
  // o streaming troca a janela sem recriar o corpo nem religar a regra.
  corpo.terreno = {
    // Vau (2026-12-04): na água a marcha cai com a profundidade.
    // MA3b: o deslizamento atrasa o passo por um instante.
    fatorVelocidade: (x, y) =>
      (pedrasSoltas?.sim.fatorPasso() ?? 1) *
      (superficie ? superficie.fatorVelocidade(origemMundo.x + x / PX, origemMundo.y + y / PX, corpo?.olhar) : 1) *
      (correSobreAgua() ? 1 : fatorVau(profundidadeAguaDela(origemMundo.x + x / PX, origemMundo.y + y / PX), corpo?.porte)),
    emChamas: (x, y) => chamasAFerem(origemMundo.x + x / PX, origemMundo.y + y / PX),
  };

  // Jogo novo depois da brotação (dia 9 da primavera, 9 h): copa já cheia.
  tempo = new Tempo(calendarioJson as never, { segundos: vidaGuardada?.relogioS ?? segundosDoJogoNovo(calendarioJson as never) });
  tempo.definirVelocidade(velocidade);
  // E5c: grava a vida a cada poucos segundos e ao esconder/fechar a aba.
  salvarVidaAgora = ligarSalvarVida({
    sobrevivencia,
    relogioS: () => tempo?.segundos ?? null,
    posicao: () => corpo && gerente ? {
      semente: gerente.semente, origemX: gerente.origem[0], origemZ: gerente.origem[1],
      ...paraCena(corpo.pos), olharX: corpo.olhar.x, olharZ: corpo.olhar.y, gerador: VERSAO_GERADOR,
    } : null,
    urlNova: () => urlDoRecomeco(location.href),

    perdeuPosse: () => donoDoSave.perdeu(),
  });
  clima = new Clima(climaJson as never);
  opcoesClima = opcoesDeForcar(climaJson as never);
  if (ENSAIO) iniciarEnsaio();
  ceu = new Ceu(scene, world, calendarioJson as never, world.nuvens, ESTILO.luz, ESTILO.ceu);
  particulas = new Particulas(scene, particulasJson as never);
  if (copas) definirCopasJunto(copas);
  particulas.definirModo(modoParticulas);
  aplicarQualidade();
  vento = new Vento(ventoJson as never);

  hud.setPuloAuto(corpo.puloAuto);
  hud.setCameraAuto(cameraAuto.ligada);
  hud.setVelocidade(velocidade);
  hud.setSensTraco(sensTraco);
  hud.setHabilidades(habilidades);
  hud.setClimaForcado(null);
  const inicial = tempo.estado();
  hud.setRelogio(`${formatarHora(inicial.hora)} · ${inicial.nomeEstacao}`, inicial.nomeFaseLua, rotuloData(inicial));
  iniciarCalibracao();

  const local = localDe(corpo.pos);
  rig.focusOn(local.x, alturaChaoEm({ x: local.x, z: local.y }) + 0.55, local.y);

  coordenador?.iniciarPrefetch();
  (window as unknown as { __GALAPAGO__: unknown }).__GALAPAGO__ = {
    pipeline,
    // MA4: quanto a silhueta do lobo está acesa (0..1).
    silhueta: () => silhueta?.acesa ?? 0,
    // AU1: o estado do som (carregados, camadas, golpes, custo por quadro).
    som: () => som.resumo(),
    // R22: quantos véus, anéis do pulo, folhas e lâminas de grama no ar agora.
    arVento: () => ({ veus: arVento.veus.vivos, aneis: arVento.anel.vivos, pecasDoAnel: arVento.anel.pecas, folhas: arVento.soltas.quantas(FOLHA), grama: arVento.soltas.quantas(GRAMA) }),
    // MA3b: pedras soltas no chão, as que ainda rolam e os deslizamentos até agora.
    pedrasSoltas: () => ({ vivas: pedrasSoltas?.sim.vivas ?? 0, rolando: pedrasSoltas?.sim.rolando ?? 0, deslizes: pedrasSoltas?.sim.deslizes ?? 0, passo: pedrasSoltas?.sim.fatorPasso() ?? 1 }),
    // R32: quantas folhas do chão estão no ar.
    folhasNoAr: () => folhasSoltas.voando,
    imagem: modoImagem,
    // ESTILO2: `usar(nome)` troca na hora (o MODO ARTÍSTICO usa a pintura).
    estilo2,
    // L3.1: o y do chão do último passe de sombra (NaN = rastro inteiro) e quantos saíram.
    corteSombra: ultimoCorteSombra,
    // L3.2: chunks e objetos fora do percurso da câmera; `conferir` liga o teste objeto a objeto.
    recorteChunks: estadoRecorte,
    // L3.3: blocos de sombra da flora (montados, ligados e trocados no último passe, fila).
    get blocosSombra() {
      return cenaJanela?.blocosSombra.estado ?? null;
    },
    // L3.5: o cache do mapa de sombra (redesenhos, remendos, motivos, atraso do sol em px do buffer).
    cacheSombra: estadoCacheSombra,
    // AC13: o esmaecer da sombra na troca de faixa (a duração e as transições).
    esmaecerSombra: { ajuste: ESMAECER, estado: ESTADO_ESMAECER },
    // AC6b: a pose e a região do mapa guardado, e a leitura do mapa (prova do teto, `sombra_conferencia`).
    sombraGuardada,
    conferenciaSombra: () => criarConferenciaSombra(pipeline.renderer),
    // Lote 6: gêmeas indexadas do passe de sombra (trocadas no último passe, compactações e ms).
    sombraIndexada: estadoSombraIndexada,
    // AC15: copas trocadas pela forma simplificada no último passe de sombra.
    sombraSimples: estadoSombraSimples,
    // Lote 6: frutos visíveis no calendário × na vista no último quadro, e as subidas.
    recorteFrutos: estadoRecorteFrutos,
    // Lote 9b: malhas de flora cortadas por instância na tela e instâncias desenhadas no último quadro.
    recorteFlora: estadoRecorteFlora,
    invalidarSombra,
    // Lote 12: a caixa e o mapa da sombra em uso; `ajustarCaixaSombra()` reaplica depois de mexer na chave.
    caixaSombra: ultimaCaixa,
    ajustarCaixaSombra: () => {
      if (ajustarCaixaSombra()) invalidarSombra('caixa');
    },
    // Chaves das otimizações do quadro (antigo × novo no mesmo build, `otim.ts`).
    otim: OTIM,
    // AC18: chunks que compilaram material novo antes da troca (e quantos objetos).
    aquecerProgramas: ESTADO_AQUECER,
    // AC5: a emulação do mediump (bits da mantissa, só captura) e o que cada material pôs em mediump.
    mediump: { emulacao: EMULACAO_MEDIUMP, ultimo: ULTIMO_MEDIUMP },
    // TESTE DE GPU: `iniciar(opcoes)`, `teste.estado`, `paraRegistro()`, `desenharParado()`.
    testeGpu,
    // AC20: o censo de visibilidade (só medição, `bench/visibilidade_censo.mjs`).
    visibilidade: (() => {
      const ctx: ContextoCenso = {
        pipeline,
        cena: scene,
        camera: () => rig.camera,
        sol: () => world?.sun ?? null,
        invalidarSombra,
        desenharParado: () => testeGpu.desenharParado(),
        tesoura: () => estadoCacheSombra.tesoura,
      };
      return {
        tela: (so?: Categoria[]) => censoTela(ctx, so),
        instancias: (folga?: number) => censoInstancias(ctx, folga),
        sombra: () => censoSombra(ctx),
        /** Liga uma variante do estudo (`visibilidade_etapas.ts`) e devolve o desfazer. */
        variante: (nome: string): (() => void) | null => {
          if (nome === 'grama-recorte') return gramaRecortada(scene, rig.camera);
          if (nome === 'grama-frente') return gramaDaFrente(scene, rig.camera);
          if (nome === 'opacos-antes') return opacosAntesDaGrama(scene);
          return null;
        },
      };
    })(),
    // AC21: o MAPA DE TESTES (no ensaio), a ida (`curto`: o roteiro da prova) e o último resultado.
    mapaTestes: () => mapaTestes,
    revisao: () => revisao?.estado ?? null,
    irAoMapaTestes: (versao: Versao) => irAoEnsaio(gravarSaveAgora, versao),
    mapaTestesResultado: resultadoGuardado,
    ensaio: ENSAIO,
    // O JSON do GRAVAR DADOS / COPIAR REGISTRO (captura e smoke).
    registro: () => snapshot(),
    // L1.2: objetos com a matriz de mundo diferente de pai × local (0 = em dia).
    conferirMatrizes: () => conferirMatrizes(scene),
    corpo,
    world,
    // R14: a cena (capturas: ligar e desligar malhas).
    scene,
    rig,
    pathView,
    passagem,
    // R7: captura da beira viva — o relógio da maré fixo num instante (null solta).
    fixarTempoDaBeira,
    lamaEm: (x: number, z: number) => lamaNoPonto(superficie, cenaJanela?.conteudoAtual?.chunks, x, z),
    // L17: o fator de crescer da grama da beira (`margemDaGramaNaArea`) no
    // ponto — abaixo de 0,45 (`GRAMA_SOME`) não nasce grama. A captura das
    // pegadas procura lama descoberta por ele.
    gramaEm: crescerDaGramaEm,
    // P1: um trecho andado pela passada do lobo, marcando as pegadas (captura:
    // o render por software é lento demais para andar).
    andarPegadas: (x0: number, z0: number, x1: number, z1: number, galope = false) => {
      const chunksModelo = cenaJanela?.conteudoAtual?.chunks;
      // L14: o MODELO anda o trecho (clipe, ossos, toque) — o mesmo caminho do jogo.
      if (world?.wolf.patas && corpo) {
        const vel = (galope ? corpo.velocidade : corpo.velocidadeCaminhada) / PX;
        const dt = 1 / 60;
        let n = 0;
        andarModelo(world.wolf, trajetoReto(x0, z0, x1, z1, galope ? 'Gallop' : 'Walk', vel, dt), dt, undefined, (pata) => {
          if (pegadas.marcar(pata, lamaNoPonto(superficie, chunksModelo, pata.x, pata.z))) n++;
        });
        return n;
      }
      const p = new Passada();
      const rumo = Math.atan2(z1 - z0, x1 - x0);
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05));
      let marcou = 0;
      const chunks = cenaJanela?.conteudoAtual?.chunks;
      for (let i = 0; i <= n; i++) {
        const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
        for (const pata of p.avancar(x, z, rumo, galope ? MARCHA_LOBO_GALOPE : MARCHA_LOBO_PASSO)) {
          if (pegadas.marcar(pata, lamaNoPonto(superficie, chunks, pata.x, pata.z))) marcou++;
        }
      }
      return marcou;
    },
    tempo,
    // E3c: balanços e frutos derrubados (rajada e corrida).
    frutos: () => quedaFrutos.estado(),
    /** E3c: as árvores de fruto (base, m, cena) até `raio` m da criatura. */
    arvoresFruto: (raio: number) => {
      const p = corpo ? paraCena(corpo.pos) : null;
      return p ? arvoresDeFrutoPerto(p.x, p.z, raio).map((a) => ({ chave: a.chave, x: a.x, z: a.z })) : [];
    },
    // Os obstáculos do último quadro (cápsula e correnteza) e os epicentros do rastro.
    rastroAgua: () => ({ obstaculos: ultimosObstaculosAgua, epicentros: historicoAgua.epicentros, tempo: time - atrasoRastro }),
    // B45: a profundidade e a correnteza num ponto de mundo (captura das cenas de rastro).
    profundidadeAgua: (x: number, z: number) => profundidadeAguaEm(x, z),
    correnteAgua: (x: number, z: number) => correnteVisualEm(x, z),
    clima,
    get mundo() {
      return mundo;
    },
    get alvos() {
      return alvos;
    },
    get superficie() {
      return superficie;
    },
    get agua() {
      return agua;
    },
    chao: world.chao,
    // Getter: a janela troca no streaming; um valor fixo apontaria para a
    // grama da janela antiga depois do primeiro shift.
    get grama() {
      return world?.grama ?? null;
    },
    get janela() {
      return mapaJanela;
    },
    get cenaJanela() {
      return cenaJanela;
    },
    get vegetacao() {
      return cenaJanela?.vegetacao ?? null;
    },
    // E8: as capturas acendem fogo sem correr com as habilidades de teste.
    get fogo() {
      return fogo;
    },
    get origem() {
      return { x: origemMundo.x, y: origemMundo.y };
    },
    get semente() {
      return gerente?.semente ?? null;
    },
    // T6: os selos do relevo e a ferramenta de teste (o smoke e o operador).
    get edicoesRelevo() {
      return edicoesRelevo.map((e) => ({ ...e }));
    },
    editarRelevo: (tipo: TipoEdicaoRelevo) => editarRelevo(tipo),
    // A7d: capturas adiantam a chuva na água da janela (o headless roda a ~1 fps).
    simularChuva: choverAgora,
  };
  // M-L3: o primeiro desenho (programas compilados e a janela inteira subindo
  // à GPU, ~0,7 s no S24 Ultra) acontece ainda atrás da tela de carregamento,
  // não no primeiro quadro do jogo.
  const tAquecer = performance.now();
  // Malhas vazias (fogo, rota, poças) ficam invisíveis no jogo; aqui aparecem
  // para o programa delas compilar junto (`malhas_vazias.ts`).
  // AC18 (`aquecer_programas`): o que só nasce no jogo nasce já (a microfauna,
  // a pintura das pegadas) e o que os módulos registraram (a flora de todos os
  // materiais, as variantes do esmaecer) entra neste desenho.
  if (mapaJanela) microfauna ??= criarMicrofaunaView(scene, mapaJanela.semente);
  // Os caçadores, a presa e a zona vermelha: escondidos até o primeiro bicho.
  if (mapaJanela) perigoView ??= criarPerigoView(scene, sobrevivencia, mapaJanela.semente);
  silhueta ??= criarSilhueta(world.wolf.root);
  garantirCenarioVivo();
  // AC19: as manchas e a rasteira em volta dela já aqui (eram ~95 ms no 1º quadro do jogo).
  if (cenarioVivo && corpo) {
    const l = localDe(corpo.pos), e = tempo?.estado();
    cenarioVivo.antecipar(l.x, l.y, e?.posicaoEstacao ?? e?.estacao ?? 0, mundoCena);
  }
  pegadasView ??= criarPegadasView();
  pegadasView.aquecer(pipeline.renderer);
  const registrados = prepararAquecimentos(pipeline.renderer);
  // L7: a janela inteira, sem os recortes pela vista e com as malhas vazias
  // escondidas à mostra (`aquecer_boot`).
  const desfazerAquecer = aquecerJanelaInteira(scene, pipeline.cenaPorCima);
  // AC18: as luzes montadas antes do passe de sombra (`prepararLuzes`).
  pipeline.prepararLuzes(scene, rig.camera);
  pipeline.render(scene, rig.camera);
  // AC18: um segundo desenho, com o mapa de sombra refeito. No primeiro, cada
  // malha vai ao passe de sombra com a geometria original (o programa ainda
  // não existe); a partir do segundo, com a gêmea indexada (`sombra_indexada`,
  // só os atributos que o programa lê) — outra chave, outro programa. Sem
  // isto, esse programa compilava no jogo (a variante do esmaecer, na troca).
  invalidarSombra('aquecer');
  registrados.entre();
  pipeline.render(scene, rig.camera);
  desfazerAquecer();
  registrados.desfazer();
  // AC18: daqui em diante, o chunk montado escondido compila o material novo
  // na hora (`mundo_chunks.aoTerminarChunk`), não no desenho da troca.
  definirCompiladorFaltantes((raiz) => pipeline.compilarFaltantes(raiz, scene, rig.camera));
  alocarOutraFaixa();
  // Ler 1 pixel espera a GPU acabar esse desenho (o envio é assíncrono).
  const glAquecer = pipeline.renderer.getContext();
  glAquecer.readPixels(0, 0, 1, 1, glAquecer.RGBA, glAquecer.UNSIGNED_BYTE, PIXEL_SYNC);
  const msAquecer = performance.now() - tAquecer;
  // Lote 8: a tela sai no 2º quadro do laço (`tirarTela`).
  telaCobrindo = true;
  desempenho.emAbertura = true;
  // `off` já (quem espera o boot olha a classe); `segura` a mantém opaca.
  document.getElementById('loading')?.classList.add('off', 'segura');
  // Rede de segurança: o laço parado (aba oculta, erro) não prende a tela.
  setTimeout(tirarTela, 4000);
  console.log('GALAPAGO_BOOT', { primeiroDesenhoMs: Number(msAquecer.toFixed(1)), bootMs: Math.round(performance.now()) });
  console.log('GALAPAGO_PORT_READY', {
    start: corpo.pos,
    alvos: alvos.length,
    origem: origemMundo,
    semente: gerente?.semente ?? null,
  });
  // B17: o relógio do laço parte daqui; o tempo de boot e da tela de abertura
  // não entra como o primeiro "quadro lento".
  last = performance.now();
  requestAnimationFrame(loop);
}

/**
 * Boot do mundo procedural em chunks — o caminho único desde 2026-12-02, quando
 * o mundo antigo (`?mundo=antigo`, cena exportada do Godot) foi removido. A
 * semente vem do link ou da tela de abertura (S1), o canto só do link; o selo
 * mundial escolhe o início e o resto é a janela + `Mundo` + cena.
 */
async function bootJanela(semente: number, origemUrl: [number, number] | null): Promise<void> {
  hud.setSemente(semente);
  // A aba aberta em segundo plano só entra no mundo ao ser vista: não toma o save de quem está jogando.
  if (!ENSAIO) await esperarAVista();
  window.galapagoCarga?.esperar();
  abrirVidaGuardada();
  // E5c: a janela de onde ela estava (mesma semente), mesmo sem `?x=&z=` na URL.
  const salva = vidaGuardada?.posicao?.semente === semente ? vidaGuardada.posicao : null;
  const origemPedida: [number, number] = salva ? [salva.origemX, salva.origemZ] : origemUrl ?? origemDoSelo(semente);
  // T6: crateras e aterros guardados desta semente entram antes de tudo.
  edicoesRelevo = carregarEdicoesRelevo(semente);
  // M-L3: o asset da flora primeiro (o resumo dele vai ao Worker) e o preparo
  // dos 25 chunks nos Workers; a thread principal segue com o mapa, a `Mundo`
  // e a superfície enquanto eles trabalham. Sem Worker, `null` e a cena faz
  // tudo aqui, como antes.
  const etapasBoot: Record<string, number> = {};
  let tEtapa = performance.now();
  const marcarBoot = (nome: string): void => {
    const t = performance.now();
    etapasBoot[nome] = Math.round(t - tEtapa);
    tEtapa = t;
  };
  const assetFlora = await carregarFloraDaCena();
  marcarBoot('asset');
  if (floraIncompleta() && !ENSAIO) await window.galapagoCarga?.semMata();
  if (typeof Worker !== 'undefined') {
    preparoBoot = pedirPreparoDoBoot({
      criarWorker: () => novoWorkerPreparo() as unknown as WorkerPreparo,
      origem: origemDaJanela(...origemPedida),
      semente,
      edicoes: edicoesRelevo,
      resumo: assetFlora ? resumoDaFlora(assetFlora) : null,
    });
  }
  gerente = new GerenciadorJanela(...origemPedida, semente);
  mapaJanela = gerente.mapa;
  origemMundo = { x: mapaJanela.origem[0], y: mapaJanela.origem[1] };
  sincronizarCampo(mapaJanela);
  hud.setRelevo(textoRelevo());
  marcarBoot('mapa');

  const vegetacao = gerarVegetacaoDaJanela(mapaJanela);
  mundo = mundoDaJanela(mapaJanela, TERRENOS, vegetacao);
  superficie = superficieDaJanela(mapaJanela, vegetacao);
  // O save não guarda o chão: a neve, a umidade e as folhas voltam pelo clima dos dias que passaram.
  if (vidaGuardada) superficieNaVolta(superficie, vidaGuardada.relogioS, calendarioJson as never, climaJson as never);
  corpo = new Corpo(acoesJson as unknown as Defs);
  const puloGuardado = lerEscolhaDoJogador(CHAVE_PULO_AUTO);
  if (puloGuardado !== null) corpo.puloAuto = puloGuardado === '1';
  const celula = celulaInicial(mapaJanela, mundo, semente);
  corpo.pos = { ...mundo.centro(celula) };
  const voltou = posicaoNaJanela(salva, semente, mapaJanela.origem, mapaJanela.largura, mapaJanela.altura);
  if (voltou && salva) {
    const ali = { x: voltou.x * PX, y: voltou.z * PX }, [ox, oz] = mapaJanela.origem;
    // Guardada em outro chão (gerador antigo), o ponto pode ter virado parede ou bloco da coroa da serra: ela volta no firme mais perto.
    corpo.pos = salva.gerador === VERSAO_GERADOR ? ali : chaoFirmePerto(mundo, ali, {
      agua: (p) => !!aguaFixaEm(ox + p.x / PX, oz + p.y / PX, semente),
      tapado: (p) => naCoroaDaSerra(ox + p.x / PX, oz + p.y / PX, semente, 0.3) || noPeDaFormacao(ox + p.x / PX, oz + p.y / PX, semente) || dentroDeRochedo(ox + p.x / PX, oz + p.y / PX, semente, (x, z) => alturaChaoEm({ x, z })),
    }, mapaJanela.largura, mapaJanela.altura) ?? corpo.pos;
    if (Math.hypot(salva.olharX, salva.olharZ) > 0.01) corpo.olhar = v2(salva.olharX, salva.olharZ);
  }

  alvos = montarAlvos(
    alvosDaJanela(mapaJanela.origem, vegetacao, mapaJanela.largura, mapaJanela.altura),
    bichosAlvo,
    mundo
  );
  // Puros do mapa: calculados enquanto os Workers preparam a cena (M-L3).
  agua = campoAguaDaJanela(mapaJanela, aguaJson);
  fogo = fogoDaJanela(mapaJanela, vegetacao, edicoesRelevo, fogoJson);
  fogoDoMapa = mapaJanela;
  marcarBoot('sim');
  // L7 (`aquecer_troca`): a herança da troca roda uma vez aqui, sobre cópias,
  // para a primeira troca do jogo não pagar o código frio.
  aquecerTroca({ origem: origemMundo, mundo, superficie, agua }, fogo, mapaJanela, vegetacao, {
    mundo: (m, v) => mundoDaJanela(m, TERRENOS, v),
    superficie: (m, v) => superficieDaJanela(m, v),
    agua: (m) => campoAguaDaJanela(m, aguaJson),
    fogo: (m, v) => fogoDaJanela(m, v, [], fogoJson),
  });
  marcarBoot('aquecerTroca');

  const pedidoBoot = preparoBoot;
  let tEspera = 0;
  world = await construirCenaJanela(scene, mapaJanela, mundo, {
    inicio: corpo.pos,
    edicoes: () => edicoesRelevo,
    vegetacao,
    ...(pedidoBoot
      ? {
          preparo: async () => {
            const t = performance.now();
            const dados = await pedidoBoot.dados;
            tEspera = performance.now() - t;
            return dados;
          },
        }
      : {}),
  });
  marcarBoot('cena');
  etapasBoot.esperaWorker = Math.round(tEspera);
  console.log('GALAPAGO_BOOT', etapasBoot);
  cenaJanela = world as CenaJanela;
  if (vidaGuardada) world.folhagem.uNeveCopa.value = neveDaCopaNaVolta(vidaGuardada.relogioS, calendarioJson as never, climaJson as never, folhagemJson);
  sobrevivencia.aplicarPorte(world.wolf);
  // L3.1: o rastro da sombra para no chão montado que a vista enxerga.
  const cenaChao = cenaJanela;
  definirChaoDaSombra(() => cenaChao.chaoDaSombra());
  // L3.3: a sombra da flora por bloco de 2×2 chunks.
  definirBlocosDaSombra(cenaJanela.blocosSombra);
  // L3.5/C11: com o acelerador do tempo o sol anda rápido demais: o mapa é redesenhado todo quadro.
  definirSombraSempreRefeita(() => Math.abs(tempo?.velocidade ?? 1) > 1);
  coordenador = criarCoordenador(gerente, cenaJanela, corpo);
  // DO1: as bacias em volta da 1ª janela (o preparo do boot não as manda; quase sempre já estão aqui), com a tela na frente.
  const [bx, bz] = gerente.origem;
  baciasDoRelevo(bx - MARGEM_BACIAS, bz - MARGEM_BACIAS, bx + LARGURA_JANELA + MARGEM_BACIAS, bz + ALTURA_JANELA + MARGEM_BACIAS, gerente.semente);
  prepararMontanha(gerente.semente);
  // M-L6: os chunks refeitos por uma cratera também são preparados no Worker.
  const coord = coordenador;
  cenaJanela.ligarPreparoDeChunks((origem, chunks, edicoes, responder) => coord.pedirChunks(origem, chunks, edicoes, responder));
  const vistaDoFogo = criarFogoView(scene);
  fogoView = vistaDoFogo;
  // O chunk refeito ou novo entra com a flora inteira: a queima chega a ela no mesmo quadro.
  cenaJanela.grupoChunks.addEventListener('childadded', () => vistaDoFogo.floraMudou());
  atualizarUrl();
  iniciarSistemas(copasParaParticulas(vegetacao, (x, z) => alturaChaoEm({ x, z })));
}

async function boot(): Promise<void> {
  resize();
  ligarEntradas();
  ligarTelaGira(document.getElementById('telaGira') as HTMLButtonElement | null, document.getElementById('telaGiraDica'));
  criarPainelDebug();
  sincronizarBotoesDebug();
  ligarBotoesTestes(() => invalidarSombra('botao'));
  // AC10: VIRADA DA ESTAÇÃO pula ao meio da próxima virada (grama, chão e copas a 50 %).
  const virada = document.getElementById('testeVirada');
  virada?.addEventListener('click', () => {
    if (!tempo) return;
    tempo.pularPara(alvoDaVirada(tempo.estado().estacao, tempo.mesesPorAno));
    virada.textContent = rotuloVirada(tempo.estado().nomeEstacao);
    atualizarHudTempo();
  });
  ligarBotoesCenario();
  // R8: LOBO NO RIO COM PEDRA — o lobo vai para o lado da pedra (ou tronco) no
  // rio mais rápido da janela, para ver o V e a espuma da frente.
  const rioPedra = document.getElementById('testeRioPedra');
  rioPedra?.addEventListener('click', () => {
    if (!corpo || !cenaJanela) return;
    // B45b: a pedra a céu aberto (sem copa por cima) vence a de baixo do salgueiro.
    const o = pedraNoRio(cenaJanela.obstaculosAgua(), (x, z) => profundidadeAguaEm(x, z) >= 0.05, (x, z) => abrigoEm(x, z) < 0.2);
    if (!o) { procuraLugar.alem(rioPedra, rotuloRioPedra(), naAguaAlem('rio')); return; }
    const pts = pontosPertoDaPedra(o);
    porNoPonto(...(pontoRaso(pts) ?? pontoSeco(pts) ?? pts[0]));
    rioPedra.textContent = rotuloRioPedra(o.corr?.v ?? 0, !!o.pedra);
  });
  // AG1b: as pedras por fundura (a seção na linha d'água menor que a pedra; a
  // pedra inteira abaixo da água, sem marca): o lobo ao lado, no raso.
  for (const [id, fundura] of [['testePedraMeia', 'meia'], ['testePedraSubmersa', 'submersa']] as const) {
    const b = document.getElementById(id);
    b?.addEventListener('click', () => {
      if (!corpo || !cenaJanela) return;
      const o = pedraPorFundura(cenaJanela.obstaculosAgua(), fundura, (x, z) => abrigoEm(x, z) < 0.2);
      if (!o) { procuraLugar.alem(b, rotuloPedraFundura(fundura), naAguaAlem(null)); return; }
      const pts = pontosPertoDaPedra(o);
      porNoPonto(...(pontoRaso(pts) ?? pontoSeco(pts) ?? pts[0]));
      b.textContent = rotuloPedraFundura(fundura, (o.forca ?? 1) ** 2);
    });
  }
  // B45: LOBO NO TRONCO NA ÁGUA (ao lado do tronco deitado no rio mais rápido)
  // e LOBO NADANDO NO RIO / NA ÁGUA PARADA (um trecho reto de nado, `rotaDeNado`).
  const tronco = document.getElementById('testeTroncoAgua');
  tronco?.addEventListener('click', () => {
    if (!corpo || !cenaJanela) return;
    const o = troncoNaAgua(cenaJanela.obstaculosAgua(), (x, z) => profundidadeAguaEm(x, z) >= 0.05);
    if (!o) { procuraLugar.alem(tronco, rotuloTroncoAgua(), naAguaAlem('rio')); return; }
    const pts = pontosPertoDaPedra(o);
    porNoPonto(...(pontoRaso(pts) ?? pts[0]));
    tronco.textContent = rotuloTroncoAgua(o.corr?.v ?? 0);
  });
  for (const [id, rio] of [['testeNadaRio', true], ['testeNadaLago', false]] as const) {
    const b = document.getElementById(id);
    b?.addEventListener('click', () => {
      if (!corpo || !mundo) return;
      const aqui = paraCena(corpo.pos);
      const r = rotaDeNado((x, z) => {
        const prof = profundidadeAguaEm(x, z);
        if (!(prof > 0)) return null;
        const [cx, cz] = correnteVisualEm(x, z);
        const v = Math.hypot(cx, cz);
        return { prof, v, fx: v > 1e-6 ? cx / v : 0, fz: v > 1e-6 ? cz / v : 0 };
      }, aqui.x, aqui.z, rio);
      if (!r) { procuraLugar.alem(b, rotuloNado(rio), naAguaAlem(rio ? 'rio' : 'lago', rio ? 1.5 : 3)); return; }
      porNoPonto(r.de[0], r.de[1]);
      const res = moverPara([simDeMundo(r.para[0], r.para[1])]);
      b.dataset.resposta = res;
      if (res.startsWith('recusado')) { porNoPonto(aqui.x, aqui.z); procuraLugar.alem(b, rotuloNado(rio), naAguaAlem(rio ? 'rio' : 'lago', rio ? 1.5 : 3)); return; }
      b.textContent = rotuloNado(rio, r.v);
    });
  }
  ligarBotoesFrutos(() => (tempo ? fracaoDoAno(tempo.estado()) : null));
  // AC12: RAJADA FORTE AGORA — uma banda forte atrás do animal, no rumo do vento.
  const rajadaBotao = document.getElementById('testeRajada');
  let rajadasTeste = 0;
  rajadaBotao?.addEventListener('click', () => {
    if (!vento || !corpo) return;
    const aqui = localDe(corpo.pos);
    const d = vento.uniformizar(aqui).direcao;
    vento.criarFrente({ x: aqui.x - d.x * RAJADA_TESTE.atras, y: aqui.y - d.y * RAJADA_TESTE.atras },
      RAJADA_TESTE.forca, RAJADA_TESTE.entrada);
    rajadaBotao.textContent = rotuloRajadaTeste(++rajadasTeste);
  });
  // R13: SOPRO DO PULO AGORA — o sopro do bote para a frente do olhar, sem pular.
  const soproPuloBotao = document.getElementById('testeSoproPulo');
  let soprosTeste = 0;
  soproPuloBotao?.addEventListener('click', () => {
    if (!corpo) return;
    const o = corpo.olhar, d = SOPRO_PULO_TESTE.avanco * PX_CELULA;
    soproBote = soproDoBote(origemMundo, corpo.pos, { x: corpo.pos.x + o.x * d, y: corpo.pos.y + o.y * d }, PX, PULO_VENTO.forca);
    soproPuloBotao.textContent = rotuloSoproPulo(++soprosTeste);
  });
  /**
   * B49: nenhuma do tipo na janela — o candidato mais perto além dela
   * (`caidaProvavel`, a regra do mapa); se ali não nasceu, o de outro rumo.
   */
  const caidaAlem = (tipo: TipoCaida | 'ponte'): Proximo => (vistos) => {
    const semente = mapaJanela?.semente ?? gerente?.semente ?? 42;
    for (let n = vistos.length - 1; n < vistos.length + 11; n++) {
      const de = { x: vistos[0].x + 40 * n * Math.cos(n * 2.4), z: vistos[0].z + 40 * n * Math.sin(n * 2.4) };
      const p = caidaProvavel(de.x, de.z, semente, tipo, DENSIDADE_SUB_BOSQUE_JOGO);
      if (p && !vistos.some((v) => Math.max(Math.abs(v.x - p.x), Math.abs(v.z - p.z)) < 24)) return p;
    }
    return null;
  };
  // R6: LEVAR À CAÍDA RECENTE / ANTIGA — o animal ao lado da caída do tipo mais perto (na janela).
  for (const [id, tipo, rotulo] of [['testeCaidaRecente', 'recente', 'LEVAR À CAÍDA RECENTE'], ['testeCaidaAntiga', 'antiga', 'LEVAR À CAÍDA ANTIGA']] as const) {
    const b = document.getElementById(id);
    b?.addEventListener('click', () => {
      if (!corpo) return;
      const aqui = paraCena(corpo.pos);
      const f = caidaMaisPerto(caidasDaJanela(), aqui.x, aqui.z, tipo);
      if (!f) {
        // B49: as caídas ficaram raras — sem nenhuma na janela, vai aonde a regra do mapa põe uma.
        procuraLugar.alem(b, rotulo, caidaAlem(tipo));
        return;
      }
      const p = pontoDeVista(f);
      porNoPonto(p.x, p.z);
      b.textContent = `${rotulo} (${Math.round(Math.hypot(p.x - aqui.x, p.z - aqui.z))} M)`;
    });
  }
  // B44b: LEVAR À PONTE — o animal na cabeceira (no seco) do tronco-ponte mais perto, com o traço ao longo dele.
  const ponteBotao = document.getElementById('testePonte');
  ponteBotao?.addEventListener('click', () => {
    if (!corpo || !mundo) return;
    const aqui = paraCena(corpo.pos);
    const meio = (f: FormaCaida): { x: number; z: number } => ({ x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 });
    let f: FormaCaida | null = null;
    let dm = Infinity;
    for (const k of caidasDaJanela()) {
      const m = meio(k);
      if (ponteEm(m.x, m.z) === null) continue;
      const d = Math.hypot(m.x - aqui.x, m.z - aqui.z);
      if (d < dm) { dm = d; f = k; }
    }
    if (!f) {
      // B49: a ponte é rara — sem nenhuma na janela, vai ao tronco do rio mais perto.
      procuraLugar.alem(ponteBotao, 'LEVAR À PONTE', caidaAlem('ponte'));
      return;
    }
    const l = Math.hypot(f.x1 - f.x0, f.z1 - f.z0) || 1;
    const ux = (f.x1 - f.x0) / l, uz = (f.z1 - f.z0) / l;
    // a cabeceira no seco (a ponta da raiz ou a outra), 1 m antes do tronco
    const ini0 = { x: f.x0 - ux, z: f.z0 - uz }, ini1 = { x: f.x1 + ux, z: f.z1 + uz };
    const daRaiz = profundidadeAguaEm(ini0.x, ini0.z) <= profundidadeAguaEm(ini1.x, ini1.z);
    const [ini, fim] = daRaiz ? [ini0, ini1] : [ini1, ini0];
    porNoPonto(ini.x, ini.z);
    const pontos: Vec2[] = [];
    for (let i = 1; i <= 24; i++) pontos.push(simDeMundo(ini.x + ((fim.x - ini.x) * i) / 24, ini.z + ((fim.z - ini.z) * i) / 24));
    moverPara(pontos);
    ponteBotao.textContent = `LEVAR À PONTE (${Math.round(dm)} M)`;
  });
  // B48: CORRER CONTRA ÁRVORE — o lobo a 7 m da árvore mais perto com um
  // corredor livre, correndo (corrida acelerada) num traço que passa por ela.
  const correrArvore = document.getElementById('testeCorrerArvore');
  correrArvore?.addEventListener('click', () => {
    if (!corpo || !mundo) return;
    const m = mundo;
    const r = corridaContraArvore(colisoresDe(m).lista(), corpo.pos, PX, (a, b) => m.caminhoLivre(a, b, SUPERFICIE));
    if (!r) {
      procuraLugar.alem(correrArvore, 'CORRER CONTRA ÁRVORE', naTerraAlem);
      return;
    }
    corpo.porEm(r.de);
    corpo.comandar({ acao: 'soltar_segurar' } as ComandoCorpo, m, alvos);
    corpo._esbarradas.clear();
    const pontos: Vec2[] = [];
    for (let i = 1; i <= 30; i++) pontos.push({ x: r.de.x + ((r.ate.x - r.de.x) * i) / 30, y: r.de.y + ((r.ate.y - r.de.y) * i) / 30 });
    moverPara(pontos);
    const res = corpo.comandar({ acao: 'segurar' } as ComandoCorpo, m, alvos);
    correrArvore.dataset.resposta = res;
    correrArvore.textContent = res.startsWith('recusado') ? `CORRER CONTRA ÁRVORE: ${res.toUpperCase()}` : 'CORRER CONTRA ÁRVORE';
  });
  ligarModoCaminho();
  try {
    // AC21: o ensaio entra direto no mundo do mapa (sem tela, sem lembrar a semente).
    const { semente, origem } = revisao ? { semente: CONFIG_REVISAO.semente, origem: revisao.origem() }
      : ENSAIO ? { semente: CONFIG_MAPA.semente, origem: null } : await escolherSemente();
    await bootJanela(semente, origem);
  } catch (err) {
    console.error(err);
    if (err instanceof FalhaAoBaixar) window.galapagoCarga?.semRede();
    else window.galapagoCarga?.falhou(err instanceof Error ? err.message : String(err));
    const el = document.getElementById('loading');
    if (el) {
      // AC21: o ensaio que não subiu não prende o jogador (no PWA não há barra de endereço).
      if (ENSAIO) {
        const b = document.createElement('button');
        b.id = 'mapaTestesVoltarErro';
        b.textContent = 'VOLTAR AO SEU JOGO';
        b.style.cssText = 'display:block;margin:16px auto 0;font:inherit;padding:8px 14px;pointer-events:auto';
        b.addEventListener('click', voltarDoEnsaio);
        el.appendChild(b);
      }
    }
  }
}

/** A primeira visita baixa a copa e os sons antes de o service worker assumir: ele fica sabendo e guarda a cópia. */
function guardarUsados(): void {
  if (abriuSemWorker) navigator.serviceWorker.controller?.postMessage({ galapagoUsados: performance.getEntriesByType('resource').map((r) => r.name) });
}
const abriuSemWorker = 'serviceWorker' in navigator && !navigator.serviceWorker.controller;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.addEventListener('controllerchange', guardarUsados, { once: true });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

window.galapagoCarga?.chegou();
void boot();
