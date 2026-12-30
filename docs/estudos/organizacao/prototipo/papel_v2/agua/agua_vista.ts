/** O DESENHO da água na v2: poças, espelho, luz, quedas e o que se pendura no render. */
import * as THREE from 'three';
import estiloJson from '@dados/estilo.json';
import { feixesDoHorario, lerEstilo } from '@web/estilo';
import { perfilDoModo } from '@web/qualidade';
import { configurarAguaPlana, definirAguaPlana } from '@web/agua_plana';
import { MAX_OBSTACULOS_AGUA } from '@web/agua_correnteza';
import { informarAnimal } from '@web/agua_espelho';
import { aquecerReflexoDaAgua, atualizarFluidezAgua, atualizarLuzDaAgua, configurarQualidadeAgua, criarPocas, definirPesoCheia,
  ligarFundoAgua, ligarReflexoDaAgua, regiaoDaCamera } from '@web/agua_relevo_view';
import { RespingosChuvaView } from '@web/agua_respingos_chuva_view';
import { QuedasView } from '@web/quedas_view';
import { pintarPocaNaGrama } from '@web/poca_grama';
import { VOLUME } from '@web/pegadas_lama';
import { densidadeAneisChuva, obstaculosMaisPerto, obstaculosNoCorte, type ObstaculoAgua, type ObstaculoNoCorte } from '@web/sim/agua_fluidez';
import { pesoCheia } from '@web/sim/chuva_agua';
import { FOLGA_LAMINA, aguaSobeNaLama, lerVolume } from '@web/sim/relevo';
import type { Jogo, Quadro, Sistema } from '../tipos';
import type { Rastro } from './agua_contato';


export function criarVistaDaAgua(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'camera' | 'janela' | 'cena' | 'corpo' | 'clima' | 'ceu' | 'agua'>) {
  // Contas feitas de JSON e cores que se escrevem: não são tabela `as const`, então nascem aqui e não no topo.
  const ESTILO = lerEstilo(estiloJson), VOLUME_LIDO = lerVolume(VOLUME);
  const TARDE = new THREE.Color(ESTILO.atmosfera.feixesCorTarde), MANHA = new THREE.Color(ESTILO.atmosfera.feixesCorManha);
  // `palco` e `pipeline` são da casca, que já existe: a malha e o gancho do render nascem aqui.
  const pocas = criarPocas(jogo.palco), quedas = new QuedasView(jogo.palco), respingosChuva = new RespingosChuvaView(jogo.palco);
  const grade = jogo.palco.getObjectByName('pocas_relevo') as THREE.Mesh, corSol = new THREE.Color();
  // FORA DA LISTA: `antesDaCena` é um campo só do `Pipeline`, chamado por ele dentro do render.
  ligarFundoAgua(jogo.pipeline.fundoAgua);
  ligarReflexoDaAgua(jogo.pipeline);
  const noCorte = { lista: null as readonly ObstaculoAgua[] | null, passo: 0, r: [] as ObstaculoNoCorte[] };
  const perto = { lista: null as readonly ObstaculoNoCorte[] | null, x: NaN, z: NaN, r: [] as ObstaculoNoCorte[] };

  const desenhadaSobe = (x: number, z: number): number => {
    const chao = jogo.janela.superficie.amostrar(x, z);
    return jogo.agua.cheia + FOLGA_LAMINA + (chao ? aguaSobeNaLama(chao.umidade, chao.neve, VOLUME_LIDO) : 0);
  };
  function obstaculos(tempo: number, x: number, z: number): ObstaculoNoCorte[] {
    const lista = jogo.cena.obstaculosAgua(), passo = Math.floor(tempo * 2);
    if (noCorte.lista !== lista || noCorte.passo !== passo) Object.assign(noCorte, { lista, passo, r: obstaculosNoCorte(lista, desenhadaSobe) });
    if (perto.lista !== noCorte.r || perto.x !== x || perto.z !== z) {
      Object.assign(perto, { lista: noCorte.r, x, z, r: obstaculosMaisPerto(noCorte.r, x, z, MAX_OBSTACULOS_AGUA) });
    }
    return perto.r;
  }

  return {
    mudou: {
      janela: 'relê a cada uso', // `pocas` compara a água e o mapa com os que guardou e refaz a malha no próprio momento
      salto: 'relê a cada uso',
      relevo: 'relê a cada uso', // idem, com os selos do campo
      queimada: 'não o afeta',
      copas: 'não o afeta',
      lajes: 'não o afeta',
    },
    aquecer(raiz) { aquecerReflexoDaAgua(jogo.pipeline, raiz, jogo.palco, jogo.camera.camera); },
    /** Tem de rodar também no boot, antes do primeiro `aquecer`: o que compila depende do MODO. */
    tela({ modo }) {
      const p = perfilDoModo(modo);
      configurarAguaPlana(ESTILO.artistico);
      configurarQualidadeAgua(p.refracaoAgua, p.causticas, p.reflexoAgua);
      definirAguaPlana(modo === 'artistico');
    },

    // --- momentos, na ordem do quadro ---
    pocas(q: Quadro): void {
      const { mapa, agua } = jogo.janela, { camera, focus } = jogo.camera, chuva = jogo.clima.chuva;
      // A câmera aqui é a do quadro ANTERIOR (`camera` vem depois).
      pocas.atualizar(agua, mapa, q.dt, regiaoDaCamera(camera, focus.y, mapa.origem, agua.largura, agua.altura, agua.sobeCheia > 0), jogo.agua.bocas);
      respingosChuva.atualizar({
        chuva, tempo: q.tempo, camera, foco: focus, chunks: jogo.cena.grupoChunks,
        janela: { origem: mapa.origem, largura: agua.largura, altura: agua.altura }, grade, alturaPixels: jogo.pipeline.getSize().h, luz: jogo.ceu.luzGotas,
      });
      pintarPocaNaGrama(agua, mapa.origem, pocas.profundidadeDesenhada(), pocas.versaoDesenhada());
      definirPesoCheia(pesoCheia(agua.sobeCheia));
    },
    luz(q: Quadro): void {
      const ceu = jogo.ceu, nevoa = jogo.palco.fog instanceof THREE.Fog ? jogo.palco.fog.color : ceu.luzCena;
      corSol.copy(ceu.tardeAgora ? TARDE : MANHA).lerp(ceu.luminaresAgua.corSol, 1 - feixesDoHorario(ceu.elevacaoSolAgora, ESTILO.atmosfera).dourado);
      atualizarLuzDaAgua(q.tempo, ceu.luzCena, nevoa, jogo.camera.camera, ceu.corZenite, ceu.luminaresAgua, corSol, ceu.semLuaAgora);
    },
    fluidez(q: Quadro, r: Rastro): void {
      const eu = r.criatura;
      informarAnimal({ raiz: jogo.cena.wolf.root, comprimento: jogo.corpo.comprimento(), nivel: r.nivelDoCorpo, naPoca: pocas.aoPeDe(eu.x, eu.z) });
      atualizarFluidezAgua({ ponta: r.ponta, tempo: q.tempo, chuva: densidadeAneisChuva(jogo.clima.chuva), criatura: eu,
        obstaculos: obstaculos(q.tempo, eu.x, eu.z), epicentros: r.epicentros, patas: r.patas });
      quedas.atualizar(jogo.cena.grupoChunks, jogo.camera.camera, q.tempo, jogo.ceu.luzGotas);
    },
  } satisfies Sistema & Record<string, unknown>;
}
