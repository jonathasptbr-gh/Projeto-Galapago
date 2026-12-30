/** O DESENHO da água: poças, espelho, luz, quedas e o que se pendura no render. */
import * as THREE from 'three';
import estiloJson from '@dados/estilo.json';
import { feixesDoHorario, lerEstilo } from '@/estilo';
import { OTIM } from '@/otim';
import { perfilDoModo } from '@/qualidade';
import { configurarAguaPlana, definirAguaPlana } from '@/agua_plana';
import { MAX_OBSTACULOS_AGUA } from '@/agua_correnteza';
import { informarAnimal } from '@/agua_espelho';
import { aquecerReflexoDaAgua, atualizarFluidezAgua, atualizarLuzDaAgua, configurarQualidadeAgua, criarPocas, definirPesoCheia,
  ligarFundoAgua, ligarReflexoDaAgua, regiaoDaCamera } from '@/agua_relevo_view';
import { RespingosChuvaView } from '@/agua_respingos_chuva_view';
import { QuedasView } from '@/quedas_view';
import { pintarPocaNaGrama } from '@/poca_grama';
import { VOLUME } from '@/pegadas_lama';
import { densidadeAneisChuva, obstaculosMaisPerto, obstaculosNoCorte, type ObstaculoAgua, type ObstaculoNoCorte } from '@/sim/agua_fluidez';
import { pesoCheia } from '@/sim/chuva_agua';
import { FOLGA_LAMINA, aguaSobeNaLama, lerVolume } from '@/sim/relevo';
import type { Jogo, Quadro, Sistema } from './tipos';

const ESTILO = lerEstilo(estiloJson), VOLUME_LIDO = lerVolume(VOLUME);
const TARDE = new THREE.Color(ESTILO.atmosfera.feixesCorTarde), MANHA = new THREE.Color(ESTILO.atmosfera.feixesCorManha);

export type VistaDaAgua = Sistema & { pocas(q: Quadro): void; luz(q: Quadro): void; fluidez(q: Quadro): void };

export function criarVistaDaAgua(jogo: Pick<Jogo, 'cena3d' | 'pipeline' | 'camera' | 'janela' | 'cena' | 'corpo' | 'clima' | 'ceu' | 'agua' | 'contato'>): VistaDaAgua {
  const { cena3d, pipeline, camera } = jogo;
  const pocas = criarPocas(cena3d), quedas = new QuedasView(cena3d), respingosChuva = new RespingosChuvaView(cena3d);
  const grade = cena3d.getObjectByName('pocas_relevo') as THREE.Mesh, corSol = new THREE.Color();
  // FORA DO QUADRO: um lugar só no `Pipeline` (`antesDaCena` é um campo, não uma lista) e o `onBeforeRender` das lâminas.
  ligarFundoAgua(pipeline.fundoAgua);
  ligarReflexoDaAgua(pipeline);
  let noCorte = { lista: null as readonly ObstaculoAgua[] | null, passo: 0, r: [] as ObstaculoNoCorte[] };
  let perto = { lista: null as readonly ObstaculoNoCorte[] | null, x: NaN, z: NaN, r: [] as ObstaculoNoCorte[] };
  const luzGotas = (): THREE.Color => jogo.ceu?.luzGotas ?? jogo.cena!.hemi.color;
  const desenhadaSobe = (x: number, z: number): number => {
    const s = jogo.janela!.superficie.amostrar(x, z);
    return jogo.agua.cheia + FOLGA_LAMINA + (s ? aguaSobeNaLama(s.umidade, s.neve, VOLUME_LIDO) : 0);
  };
  const obstaculos = (tempo: number, x: number, z: number): ObstaculoNoCorte[] => {
    const lista = jogo.cena!.obstaculosAgua(), passo = Math.floor(tempo * 2);
    if (noCorte.lista !== lista || noCorte.passo !== passo) noCorte = { lista, passo, r: obstaculosNoCorte(lista, desenhadaSobe) };
    if (perto.lista !== noCorte.r || perto.x !== x || perto.z !== z) perto = { lista: noCorte.r, x, z, r: obstaculosMaisPerto(noCorte.r, x, z, MAX_OBSTACULOS_AGUA) };
    return perto.r;
  };

  return {
    nome: 'agua_vista',
    aquecer(raiz) { aquecerReflexoDaAgua(pipeline, raiz, cena3d, camera.camera); },
    preparar: 'a lâmina do rio nasce no chunk (`mundo_chunks`)',
    rebase: 'a cena fala em mundo',
    troca: '`pocas` compara a água e o mapa com os que guardou, e refaz a malha inteira no próprio `pocas`',
    mudou: '`pocas` compara os selos do campo',
    tela({ modo }) {
      const p = perfilDoModo(modo), plana = modo === 'artistico';
      configurarAguaPlana(ESTILO.artistico);
      configurarQualidadeAgua(p.refracaoAgua, p.causticas, p.reflexoAgua);
      definirAguaPlana(plana);
      OTIM.sombraJunco = !plana; // FURO: chave da grama; o DONO vê esta (objeto importado)
    },
    gravar: 'só desenho',

    pocas(q) {
      const { mapa, agua } = jogo.janela!;
      // A câmera aqui é a do quadro ANTERIOR (`camera` vem depois).
      pocas.atualizar(agua, mapa, q.sim, regiaoDaCamera(camera.camera, camera.focus.y, mapa.origem, agua.largura, agua.altura, agua.sobeCheia > 0), jogo.agua.bocas);
      respingosChuva.atualizar(jogo.cena && {
        chuva: jogo.clima.agora?.chuva ?? 0, tempo: q.tempo, camera: camera.camera, foco: camera.focus, chunks: jogo.cena.grupoChunks,
        janela: { origem: mapa.origem, largura: agua.largura, altura: agua.altura }, grade, alturaPixels: pipeline.getSize().h, luz: luzGotas(),
      });
      pintarPocaNaGrama(agua, mapa.origem, pocas.profundidadeDesenhada(), pocas.versaoDesenhada());
      definirPesoCheia(pesoCheia(agua.sobeCheia));
      const u = jogo.cena?.grama?.uniforms.uBeiraCheia; // FURO: idem `boia`
      if (u) u.value = agua.sobeCheia;
    },
    luz(q) {
      const ceu = jogo.ceu;
      if (!ceu) return;
      const nevoa = cena3d.fog instanceof THREE.Fog ? cena3d.fog.color : ceu.luzCena;
      corSol.copy(ceu.tardeAgora ? TARDE : MANHA).lerp(ceu.luminaresAgua.corSol, 1 - feixesDoHorario(ceu.elevacaoSolAgora, ESTILO.atmosfera).dourado);
      atualizarLuzDaAgua(q.tempo, ceu.luzCena, nevoa, camera.camera, ceu.corZenite, ceu.luminaresAgua, corSol, ceu.semLuaAgora);
    },
    fluidez(q) {
      const c = jogo.contato, lobo = jogo.cena?.wolf.root, eu = c.criatura;
      informarAnimal(lobo && eu ? { raiz: lobo, comprimento: jogo.corpo!.comprimento(), nivel: c.nivelDoCorpo, naPoca: pocas.aoPeDe(eu.x, eu.z) } : null);
      atualizarFluidezAgua({ ponta: c.ponta, tempo: q.tempo, chuva: densidadeAneisChuva(jogo.clima.agora?.chuva ?? 0), criatura: eu,
        obstaculos: jogo.cena && eu ? obstaculos(q.tempo, eu.x, eu.z) : [], epicentros: c.epicentros, patas: c.patas });
      c.respingos.atualizar(c.tempoRastro, pipeline.getSize().h, luzGotas());
      quedas.atualizar(jogo.cena?.grupoChunks ?? null, camera.camera, q.tempo, luzGotas());
    },
  };
}
