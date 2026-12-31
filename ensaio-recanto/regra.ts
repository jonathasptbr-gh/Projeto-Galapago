// Ensaio E6h: a regra que acha um recanto no mundo de hoje. Só leitura da geração; nada daqui vai ao `main`.
import { baciasDoRelevo, aguaFixaEm, alturaProcedural, baseJogo } from '../web/src/sim/mapa/relevo';
import { AGUA_NO_RAIO, lagoasDaVarzea, lagoasDoBanhado } from '../web/src/sim/mapa/hidrografia';
import { somaDaMontanha } from '../web/src/sim/mapa/montanha';
import { florestaLonga } from '../web/src/sim/mapa/campo';
import { zonaEm } from '../web/src/sim/mapa/mata_zonas';
import { biomaDaCelula } from '../web/src/sim/mapa/habitat';
import { serraEm } from '../web/src/sim/mapa/serra';

export interface Recanto { tipo: 'vale' | 'clareira'; x: number; z: number; nota: number; fechado: number; porta: number; dados: Record<string, number | string> }
const RAIOS = 16;
const alt = alturaProcedural;

/** Seco e manso num círculo de `r` u: ali ela deita. */
function pousoManso(x: number, z: number, r: number, s: number, desnivel: number): boolean {
  let a = Infinity, b = -Infinity;
  for (let k = 0; k <= 8; k++) {
    const t = (k * Math.PI) / 4, q = k === 8 ? 0 : r, px = x + q * Math.cos(t), pz = z + q * Math.sin(t);
    if (aguaFixaEm(px, pz, s)) return false;
    const h = alt(px, pz, s);
    a = Math.min(a, h); b = Math.max(b, h);
    if (b - a > desnivel) return false;
  }
  return true;
}

/** Quantos dos 16 rumos se fecham com chão `alto` u acima, entre `de` e `ate` u. */
function cercaDeChao(x: number, z: number, s: number, de: number, ate: number, alto: number): { fechado: number; perfil: number[] } {
  const h = alt(x, z, s), perfil: number[] = [];
  let n = 0;
  for (let k = 0; k < RAIOS; k++) {
    const t = (k * 2 * Math.PI) / RAIOS;
    let m = 0;
    for (let d = de; d <= ate; d += 1.5) m = Math.max(m, alt(x + d * Math.cos(t), z + d * Math.sin(t), s) - h);
    perfil.push(m);
    if (m >= alto) n++;
  }
  return { fechado: n / RAIOS, perfil };
}

/** O maior vão de rumos abertos, em graus. */
function maiorVao(aberto: boolean[]): number {
  let m = 0, c = 0;
  for (let i = 0; i < aberto.length * 2; i++) { c = aberto[i % aberto.length] ? c + 1 : 0; m = Math.max(m, Math.min(c, aberto.length)); }
  return (m * 360) / aberto.length;
}

export const VALE = { meia: [0.45, 1.9] as const, fora: [2.2, 3.4, 4.8], pouso: 1.4, desnivel: 0.7, de: 3, ate: 13, alto: 1.6, fechado: 0.6 };
export function vales(x0: number, z0: number, x1: number, z1: number, s: number): Recanto[] {
  const out: Recanto[] = [];
  for (const b of baciasDoRelevo(x0, z0, x1, z1, s)) for (const r of b.rios) {
    const n = r.niveis.length;
    for (let i = 3; i < n - 3; i += 2) {
      const x = r.pontos[2 * i], z = r.pontos[2 * i + 1];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const meia = AGUA_NO_RAIO * r.raios[i];
      if (meia < VALE.meia[0] || meia > VALE.meia[1] || somaDaMontanha(x, z, s) > 0) continue;
      const dx = r.pontos[2 * i + 2] - r.pontos[2 * i - 2], dz = r.pontos[2 * i + 3] - r.pontos[2 * i - 1], l = Math.hypot(dx, dz) || 1;
      for (const lado of [1, -1]) for (const f of VALE.fora) {
        const px = x - (dz / l) * lado * (meia + f), pz = z + (dx / l) * lado * (meia + f);
        if (!pousoManso(px, pz, VALE.pouso, s, VALE.desnivel)) continue;
        const { fechado, perfil } = cercaDeChao(px, pz, s, VALE.de, VALE.ate, VALE.alto);
        if (fechado < VALE.fechado) continue;
        const media = perfil.reduce((a, q) => a + Math.min(q, 5), 0) / RAIOS;
        out.push({ tipo: 'vale', x: px, z: pz, fechado, porta: maiorVao(perfil.map((q) => q < VALE.alto)), nota: fechado + media / 8,
          dados: { meia: +meia.toFixed(2), media: +media.toFixed(2), bioma: biomaDaCelula(Math.floor(px), Math.floor(pz), s), serra: +serraEm(px, pz, s).toFixed(2), longa: +florestaLonga(px, pz, s).toFixed(2) } });
      }
    }
  }
  return out;
}

export const CLAREIRA = { perto: 10, mata: 0.6, fechado: 0.75, de: 9, ate: 15, pouso: 3, desnivel: 0.9, seco: 0.6 };
export interface Lagoa { x: number; z: number; meia: number; comp: number }
export function lagoas(x0: number, z0: number, x1: number, z1: number, s: number): Lagoa[] {
  const out: Lagoa[] = [];
  for (const b of baciasDoRelevo(x0, z0, x1, z1, s)) {
    const todas = [...(b.pantano ? [] : lagoasDoBanhado(b, s, baseJogo)), ...b.rios.flatMap((r) => (r.terminal?.pantano ? [] : lagoasDaVarzea(r, s, baseJogo))),
      // As lagoas da planície (N6) têm a mesma forma, guardada crua: [cx, cz, raio, rumo, meio ângulo, meia, …].
      ...b.rios.flatMap((r) => r.passagens.flatMap((p) => p.lagoas.map((l) => ({ cx: l[0], cz: l[1], raio: l[2], rumo: l[3], meioAngulo: l[4], meia: l[5], ligada: l[10] }))))];
    for (const l of todas) {
      const x = l.cx + l.raio * Math.cos(l.rumo), z = l.cz + l.raio * Math.sin(l.rumo);
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) out.push({ x, z, meia: l.meia, comp: l.raio * l.meioAngulo });
    }
  }
  return out;
}
/** Quanto do círculo de `r` u é chão seco. */
function quantoSeco(x: number, z: number, r: number, s: number): number {
  let n = 0;
  for (let k = 0; k < 24; k++) { const d = r * Math.sqrt((k + 0.5) / 24); if (!aguaFixaEm(x + d * Math.cos(k * 2.4), z + d * Math.sin(k * 2.4), s)) n++; }
  return n / 24;
}
/** Um gramado seco e manso na mata, com lagoinha a até 10 u, e mata em volta em quase todos os rumos. */
export function clareiras(x0: number, z0: number, x1: number, z1: number, s: number): Recanto[] {
  const out: Recanto[] = [], ls = lagoas(x0, z0, x1, z1, s);
  for (const l of ls) {
    if (somaDaMontanha(l.x, l.z, s) > 0) continue;
    for (let k = 0; k < 12; k++) for (const d of [5, 6.5, 8]) {
      const x = l.x + d * Math.cos((k * Math.PI) / 6), z = l.z + d * Math.sin((k * Math.PI) / 6);
      if (!pousoManso(x, z, CLAREIRA.pouso, s, CLAREIRA.desnivel)) continue;
      const seco = quantoSeco(x, z, 7, s);
      if (seco < CLAREIRA.seco) continue;
      const mata: boolean[] = [];
      for (let q = 0; q < RAIOS; q++) {
        const t = (q * 2 * Math.PI) / RAIOS;
        let tem = false;
        for (let r = CLAREIRA.de; r <= CLAREIRA.ate && !tem; r += 2) {
          const a = x + r * Math.cos(t), c = z + r * Math.sin(t);
          tem = !aguaFixaEm(a, c, s) && zonaEm(a, c, s).peso > CLAREIRA.mata;
        }
        mata.push(tem);
      }
      const fechado = mata.filter(Boolean).length / RAIOS;
      if (fechado < CLAREIRA.fechado) continue;
      const quantas = ls.filter((o) => Math.hypot(o.x - x, o.z - z) < CLAREIRA.perto).length;
      out.push({ tipo: 'clareira', x, z, fechado, porta: maiorVao(mata.map((q) => !q)), nota: fechado + 0.35 * Math.min(quantas, 3) + 0.4 * seco,
        dados: { lagoas: quantas, seco: +seco.toFixed(2), meia: +l.meia.toFixed(2), bioma: biomaDaCelula(Math.floor(x), Math.floor(z), s), longa: +florestaLonga(x, z, s).toFixed(2) } });
    }
  }
  return out;
}

/** Dos candidatos, os melhores com `passo` u entre si: um por lugar. */
export function umPorLugar(rs: Recanto[], passo: number): Recanto[] {
  const out: Recanto[] = [];
  for (const r of [...rs].sort((a, b) => b.nota - a.nota || a.x - b.x || a.z - b.z)) if (out.every((o) => Math.hypot(o.x - r.x, o.z - r.z) >= passo)) out.push(r);
  return out;
}
