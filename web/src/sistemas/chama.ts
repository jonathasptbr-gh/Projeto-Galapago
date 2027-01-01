/**
 * A CHAMA E A FUMAÇA (VF1d): onde o fogo arde, com que altura (`sim/chama_altura`), o calor que o desenho mostra e as nuvens que ele
 * solta (`sim/chama`), e quem os pinta: os véus no Natural (`chama_view`), a facetada no Artístico (`chama_facetada_view`), sem fumaça. Só lê o fogo.
 */
import * as THREE from 'three';
import fogoJson from '../../../dados/fogo.json';
import { carregarFloraT3 } from '../flora_detalhada';
import { assetFloraAtual } from '../mundo_chunks';
import { arvoreDesenhada } from '../sim/flora_plano';
import type { ArvoreDesenhada } from '../sim/chama_folhagem';
import { criarChamaFacetada } from '../chama_facetada_view';
import { INTEIRA, criarChamaView } from '../chama_view';
import { type ArDaFumaca, CAMPOS, CampoDaChama, ChaoDaChama, NuvensDeFumaca, listarChama } from '../sim/chama';
import { AlturaDoQueQueima } from '../sim/chama_altura';
import { PlantasEmChamas } from '../sim/chama_planta';
import { MapaDoVolume } from '../sim/chama_volume';
import { Rng } from '../sim/rng';
import type { Jogo, Quadro, Sistema, Tela } from './tipos';

/** O calor anda a 20 por segundo; o movimento da chama, a cada quadro, na GPU. */
const PASSO_S = 1 / 20;
/** Pedaços que cabem na lista (o desenho corta pelo teto dele). */
const LISTA = 1800;
/** O que passa da borda da tela e ainda entra: a língua alta, o clarão e a luz no chão (m). */
const MARGEM = 4;
/** A língua cede a esta parte do vento do lugar (m/s por unidade de força); a fumaça vai com a da regra (`leva_ms`). */
const VENTO_MS = 1.6;

export function criarChama(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'janela' | 'cena' | 'chao' | 'camera' | 'ceu' | 'vento' | 'fogo' | 'corte'>, vista = criarChamaView(jogo.pipeline)) {
  const facetada = criarChamaFacetada(jogo.palco), nuvens = new NuvensDeFumaca(new Rng(0x51f0a9)), pedacos = new Float32Array(LISTA * CAMPOS);
  const plantas = new AlturaDoQueQueima((x, z) => jogo.cena.grama.alturaEm(x, z));
  const emChamas = new PlantasEmChamas();
  const PV = new THREE.Matrix4(), v4 = new THREE.Vector4(), vento = { x: 0, y: 0 };
  const ar: ArDaFumaca = {
    get foco() { return jogo.camera.rig.focus; },
    leva: (x, z) => { const v = jogo.vento.em(x, z); return { x: v.x * fogoJson.fumaca.leva_ms, y: v.y * fogoJson.fumaca.leva_ms }; },
    regra: (x, z) => jogo.fogo.fumaca(x, z),
  };
  let mapa: MapaDoVolume | null = null;
  let campo: CampoDaChama | null = null, chao: ChaoDaChama | null = null, sobra = 0, ligada = true;

  /** O campo da janela de agora, com o calor que a anterior tinha. */
  function daqui(): CampoDaChama {
    const { mapa } = jogo.janela;
    if (!campo || !chao || campo.origem[0] !== mapa.origem[0] || campo.origem[1] !== mapa.origem[1]) {
      const novo = new CampoDaChama(mapa.largura, mapa.altura, mapa.origem);
      if (campo) novo.herdar(campo);
      campo = novo;
      sobra = PASSO_S; // Conta já neste quadro: sem isso a chama piscaria na troca.
      chao = new ChaoDaChama(mapa.largura, mapa.altura, mapa.origem, jogo.chao.visivel);
    }
    return campo;
  }

  let copas: ((nome: string) => ArrayLike<number> | undefined) | null = null;
  /** A malha da árvore em pé neste ponto, como o plano a desenha. */
  function desenhada(x: number, z: number): ArvoreDesenhada | null {
    if (!copas) { void carregarFloraT3().then((t) => { const feitas = new Map<string, ArrayLike<number> | undefined>(); copas = (nome) => { if (!feitas.has(nome)) feitas.set(nome, t?.flora.malha(nome)?.v); return feitas.get(nome); }; }); return null; }
    const asset = assetFloraAtual(), a = asset && jogo.cena.vegetacao.arvores.find((q) => q.x === x && q.z === z), d = a && arvoreDesenhada(asset, a, jogo.janela.mapa.semente, jogo.chao.leito);
    return d ? { ...d, x, z, giro: a.giro, folhas: copas(d.tronco.replace('Troncos_', 'Folhas_')), madeira: asset.meshes[d.tronco].v } : null;
  }

  /** O campo anda com o que passou (`sobra`). */
  function andar(c: CampoDaChama, luz: boolean): void {
    const { grade } = jogo.fogo;
    const arvores = jogo.corte.dePe(jogo.cena.vegetacao.arvores), moitas = jogo.cena.abrigosPlantas();
    plantas.lugar(grade, arvores, moitas);
    emChamas.lugar(grade, arvores, moitas);
    emChamas.brilho(grade, c.acima, c.sob);
    c.passo(grade, plantas, sobra, luz);
    if (!luz || !chao) return;
    if (!mapa || mapa.origem[0] !== c.origem[0] || mapa.origem[1] !== c.origem[1]) mapa = new MapaDoVolume(c.largura, c.altura, c.origem, Math.round(jogo.camera.rig.focus.y));
    mapa.encher(c, chao, emChamas.corpos(grade, chao), desenhada);
    (globalThis as { __mapaDoFogo?: unknown }).__mapaDoFogo = { mapa, desenhada }; // ENSAIO: para a bancada medir.
  }

  return {
    mudou: {
      janela: () => { chao = null; }, relevo: () => chao?.esquecer(),
      // As nuvens ficam em metros de mundo; o campo se refaz da grade do fogo.
      salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
    },
    tela({ modo }: Tela): void {
      if (ligada === (modo === 'natural')) return;
      ligada = !ligada;
      // O que ardia agora pode estar apagado na volta: nada fica guardado.
      campo = chao = null;
      nuvens.vivas.length = 0;
      vista.mostrar(null);
      facetada.mostrar(null, 0, 0, jogo.camera.rig.focus, jogo.chao.visivel);
    },
    /** Depois da câmera, do céu e do vento deste quadro. */
    passo({ dt, tempo }: Quadro): void {
      const { grade } = jogo.fogo, { rig } = jogo.camera, f = rig.focus;
      if (!ligada) {
        if (!grade.temQuentes && (!campo || campo.vazio)) { facetada.mostrar(null, tempo, dt, f, jogo.chao.visivel); return; }
        const c = daqui();
        sobra = Math.min(sobra + dt, 4 * PASSO_S);
        if (sobra >= PASSO_S) { andar(c, false); sobra = 0; }
        facetada.mostrar(c, tempo, dt, f, jogo.chao.visivel);
        return;
      }
      if (!grade.temQuentes && (!campo || campo.vazio) && !nuvens.vivas.length && !jogo.fogo.temFumaca()) {
        vista.mostrar(null);
        return;
      }
      const c = daqui();
      sobra = Math.min(sobra + dt, 4 * PASSO_S);
      if (sobra >= PASSO_S) {
        const v = jogo.vento.em(f.x, f.z), k = 1 - Math.exp(-sobra * 2);
        vento.x += (v.x * VENTO_MS - vento.x) * k;
        vento.y += (v.y * VENTO_MS - vento.y) * k;
        andar(c, true);
        nuvens.passo(c, chao!, ar, tempo, sobra);
        vista.calorMudou();
        sobra = 0;
      }
      if (c.vazio && !nuvens.vivas.length) {
        vista.mostrar(null);
        return;
      }
      const base = [Math.round(f.x), Math.round(f.y), Math.round(f.z)] as const, e = PV.multiplyMatrices(rig.camera.projectionMatrix, rig.camera.matrixWorldInverse).elements;
      const folga = Math.max(Math.hypot(e[0], e[4], e[8]), Math.hypot(e[1], e[5], e[9])) * MARGEM;
      const aVista = (x: number, y: number, z: number): boolean => {
        v4.set(x + base[0], y + base[1], z + base[2], 1).applyMatrix4(PV);
        return Math.max(Math.abs(v4.x), Math.abs(v4.y)) < v4.w + folga;
      };
      const noChao = listarChama(c, chao!, tempo, base, aVista, pedacos, vista.nivel() === INTEIRA), n = emChamas.listar(grade, chao!, base, aVista, pedacos, noChao);
      vista.mostrar({ volume: mapa, pedacos, nPedacos: n, noChao, nuvens: nuvens.vivas, campo: c, base, tempo, vento, luz: jogo.ceu.luzCena, sol: jogo.ceu.luminaresAgua.sol, nevoa: jogo.palco.fog });
    },
  } satisfies Sistema & Record<string, unknown>;
}
