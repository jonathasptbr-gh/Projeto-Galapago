/**
 * FL1: os lugares de mata e de margem do TELEPORTE (LEVAR AO MEIO DA MATA, À
 * BEIRA DE RIO NA MATA e, sem reflexo, À BEIRA DO LAGO COM ÁRVORES). Puro:
 * procura na janela, pelas células, o ponto mais perto de onde ela está. B54:
 * só serve o ponto com árvore na tela.
 */
import { aFrente, aVista } from './lugar_a_vista';
import type { MapaGerado } from '../../src/sim/mapa/janela';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { mataEm } from '../../src/sim/mapa/beira_plantas';
import { FORMAS_ALTAS, manchaDaCelula, type ManchaAlta } from '../../src/sim/mapa/grama_alta';

/** R27: o monte de grama alta (o centro na grama) mais perto de `(x, z)` na janela, ou `null`. */
export function monteMaisPerto(mapa: MapaGerado, x: number, z: number): ManchaAlta | null {
  const G = FORMAS_ALTAS.monte.grade, [ox, oz] = mapa.origem;
  let melhor: ManchaAlta | null = null, dist = Infinity;
  for (let i = Math.floor(ox / G); i * G < ox + mapa.largura; i++) {
    for (let k = Math.floor(oz / G); k * G < oz + mapa.altura; k++) {
      const m = manchaDaCelula('monte', i, k, mapa.semente);
      const d = m ? Math.hypot(m.x - x, m.z - z) : Infinity;
      if (!m || d >= dist || mapa.celulas[Math.floor(m.z) - oz]?.[Math.floor(m.x) - ox] !== ',') continue;
      melhor = m;
      dist = d;
    }
  }
  return melhor;
}

export type LugarMata = 'meio' | 'beira' | 'lago';

/** Meio da mata: floresta, clima de mata, a esta distância (u) da água no mínimo. */
export const MEIO_LONGE_AGUA = 8;
/** Beira de rio na mata: em terra, entre estas distâncias (u) da linha d'água. */
export const BEIRA_FAIXA: readonly [number, number] = [1.2, 2.6];
/** Clima de mata mínimo (`mataEm`) nos dois. */
export const MATA_LUGAR = 0.6;
/** Árvores na tela, no mínimo. */
export const ARVORES_A_VISTA: Readonly<Record<LugarMata, number>> = { meio: 3, beira: 1, lago: 1 };

/**
 * O ponto de mata mais perto de `(x, z)` na janela (mundo), ou `null`. `meio`:
 * célula de floresta longe da água; `beira`: terra rente a um rio (não lago)
 * com a mata chegando nele; `lago`: terra rente a um lago, em qualquer bioma.
 * Nos três, `ARVORES_A_VISTA` das `arvores` aparecem na tela com a câmera no
 * giro `yaw`, uma delas ao menos à frente (a que fica entre ela e a câmera pode
 * sumir no cone). `livre`: ela cabe ali, fora de árvore, pedra e tronco.
 */
export function lugarNaMata(
  mapa: MapaGerado, qual: LugarMata, x: number, z: number, arvores: readonly { x: number; z: number }[], yaw: number,
  livre: (x: number, z: number) => boolean,
): { x: number; z: number } | null {
  const sem = mapa.semente;
  const cand: Array<[number, number, number]> = [];
  for (let lz = 2; lz < mapa.altura - 2; lz++) {
    for (let lx = 2; lx < mapa.largura - 2; lx++) {
      const bioma = mapa.biomas?.[lz]?.[lx];
      if (qual === 'meio' ? bioma !== 'floresta' : qual === 'beira' && bioma !== 'floresta' && bioma !== 'margem') continue;
      const px = mapa.origem[0] + lx + 0.5, pz = mapa.origem[1] + lz + 0.5;
      cand.push([(px - x) ** 2 + (pz - z) ** 2, px, pz]);
    }
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, px, pz] of cand) {
    const naTela = arvores.filter((a) => aVista(a, px, pz, yaw));
    if (naTela.length < ARVORES_A_VISTA[qual] || !naTela.some((a) => aFrente(a, px, pz, yaw)) || !livre(px, pz)) continue;
    if (qual !== 'lago' && mataEm(px, pz, sem) < MATA_LUGAR) continue;
    const { borda } = aguaComBordaEm(px, pz, sem);
    if (qual === 'meio') {
      if (borda <= -MEIO_LONGE_AGUA) return { x: px, z: pz };
      continue;
    }
    if (-borda < BEIRA_FAIXA[0] || -borda > BEIRA_FAIXA[1]) continue;
    // A água ao lado é da que o nome diz (rio ou lago): procura em 8 direções.
    const d = -borda + 0.6;
    let achou = false;
    for (let j = 0; j < 8 && !achou; j++) {
      const a = (j / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), tipo = qual === 'lago' ? 'lago' : 'rio';
      achou = aguaComBordaEm(px + c * d, pz + s * d, sem).agua?.tipo === tipo;
      // o lago aberto, não a boca do riacho que chega nele: 4 m adiante ainda é lago
      if (achou && qual === 'lago') achou = aguaComBordaEm(px + c * (d + 4), pz + s * (d + 4), sem).agua?.tipo === tipo;
    }
    if (achou) return { x: px, z: pz };
  }
  return null;
}
