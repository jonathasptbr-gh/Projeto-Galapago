/**
 * A CHAMA E A FUMAÇA do Natural (VF1d): onde o fogo arde, o calor que o desenho mostra e as nuvens que ele solta (`sim/chama`), e o
 * quadro que os pinta (`chama_view`). Só lê o fogo; no Artístico, quem desenha é a chama facetada (`fogo_view`).
 */
import * as THREE from 'three';
import fogoJson from '../../../dados/fogo.json';
import { INTEIRA, criarChamaView } from '../chama_view';
import { type ArDaFumaca, CAMPOS, CampoDaChama, ChaoDaChama, NuvensDeFumaca, listarChama } from '../sim/chama';
import { Rng } from '../sim/rng';
import type { Jogo, Quadro, Sistema, Tela } from './tipos';

/** O calor anda a 20 por segundo; o movimento dos grumos, a cada quadro, na GPU. */
const PASSO_S = 1 / 20;
/** Pedaços que cabem na lista (o desenho corta pelo teto dele). */
const LISTA = 1800;
/** O que passa da borda da tela e ainda entra: a língua alta, o clarão e a luz no chão (m). */
const MARGEM = 4;
/** A língua cede a esta parte do vento do lugar (m/s por unidade de força); a fumaça vai com a da regra (`leva_ms`). */
const VENTO_MS = 1.6;
/** Na câmera próxima, a que distância dela para a frente fica o meio do chão que a rasteira cobre (m). */
const A_FRENTE = 13;
/** Ligado o Natural, por quanto tempo se procura a fumaça que ficou (s). */
const PROCURA_S = 1;

export function criarChama(jogo: Pick<Jogo, 'palco' | 'pipeline' | 'janela' | 'chao' | 'camera' | 'ceu' | 'vento' | 'fogo'>, vista = criarChamaView(jogo.pipeline)) {
  const nuvens = new NuvensDeFumaca(new Rng(0x51f0a9)), pedacos = new Float32Array(LISTA * CAMPOS);
  const PV = new THREE.Matrix4(), v4 = new THREE.Vector4(), vento = { x: 0, y: 0 };
  const foco = { x: 0, z: 0 }, ar: ArDaFumaca = {
    foco,
    leva: (x, z) => { const v = jogo.vento.em(x, z); return { x: v.x * fogoJson.fumaca.leva_ms, y: v.y * fogoJson.fumaca.leva_ms }; },
    regra: (x, z) => jogo.fogo.fumaca(x, z),
  };
  let campo: CampoDaChama | null = null, chao: ChaoDaChama | null = null, sobra = 0, ligada = true, procura = 0;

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

  return {
    mudou: {
      janela: () => { chao = null; }, relevo: () => chao?.esquecer(),
      // As nuvens ficam em metros de mundo; o campo se refaz da grade do fogo.
      salto: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta',
    },
    tela({ modo }: Tela): void {
      ligada = modo === 'natural';
      // Na volta, a fumaça da regra pode ainda estar no chão, sem fogo: dá tempo de ela aparecer.
      if (ligada) { procura = PROCURA_S; return; }
      // O que ardia agora pode estar apagado na volta: nada fica guardado.
      campo = chao = null;
      nuvens.vivas.length = 0;
      vista.mostrar(null);
    },
    /** Depois da câmera, do céu e do vento deste quadro. */
    passo({ dt, tempo }: Quadro): void {
      const { grade } = jogo.fogo, { rig } = jogo.camera, f = rig.focus;
      if (!ligada || (!grade.temQuentes && (!campo || campo.vazio) && !nuvens.vivas.length && procura <= 0)) {
        vista.mostrar(null);
        return;
      }
      const c = daqui();
      procura -= dt;
      sobra = Math.min(sobra + dt, 4 * PASSO_S);
      if (sobra >= PASSO_S) {
        const v = jogo.vento.em(f.x, f.z), k = 1 - Math.exp(-sobra * 2);
        vento.x += (v.x * VENTO_MS - vento.x) * k;
        vento.y += (v.y * VENTO_MS - vento.y) * k;
        // Na câmera próxima se vê longe só para a frente: a rasteira cobre o chão dali.
        const { elements: m } = rig.camera.matrixWorld, frente = (rig.camera as Partial<THREE.OrthographicCamera>).isOrthographicCamera ? 0 : -A_FRENTE / Math.max(0.1, Math.hypot(m[8], m[10]));
        foco.x = f.x + m[8] * frente;
        foco.z = f.z + m[10] * frente;
        c.passo(grade, sobra);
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
      const n = listarChama(c, chao!, tempo, base, (x, y, z) => {
        v4.set(x + base[0], y + base[1], z + base[2], 1).applyMatrix4(PV);
        return Math.max(Math.abs(v4.x), Math.abs(v4.y)) < v4.w + folga;
      }, pedacos, vista.nivel() === INTEIRA);
      vista.mostrar({ pedacos, nPedacos: n, nuvens: nuvens.vivas, campo: c, base, tempo, vento, luz: jogo.ceu.luzCena, sol: jogo.ceu.luminaresAgua.sol, nevoa: jogo.palco.fog });
    },
  } satisfies Sistema & Record<string, unknown>;
}
