/** RC1: as pedras soltas e as da água: nenhuma forma se repete por perto, e o que barra é o que se vê. */
import { afterEach, describe, expect, it } from 'vitest';
import { colisoresDaFlora } from '../src/sim/contato';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { decorDaMargemDoRelevo } from '../src/sim/mapa/relevo';
import { malhaPedra } from '../src/sim/pedra_malha';
import { COMPOSICOES, LARGO_UNICA, MIUDA_UNICA, TOPO_UNICA, malhaUnica, sementeDoLugar } from '../src/sim/pedra_unica';

afterEach(() => { MONTANHA.ligada = false; });

const RUMOS = 24, RAIOS = [0.25, 0.5, 0.75];
/** O relevo do alto da pedra em anéis, na medida da meia largura dela: girar a pedra só roda a lista, e a escala sai. */
function assinatura(v: readonly number[]): number[] {
  let R = 0;
  for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0) R = Math.max(R, Math.hypot(v[i], v[i + 2]));
  const out: number[] = [];
  for (let g = 0; g < RUMOS; g++) for (const r of RAIOS) {
    const x = R * r * Math.cos((g * Math.PI * 2) / RUMOS), z = R * r * Math.sin((g * Math.PI * 2) / RUMOS);
    let y = 0;
    for (let t = 0; t < v.length; t += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = v.slice(t, t + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const p = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, q = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (p >= 0 && q >= 0 && p + q <= 1) y = Math.max(y, p * ay + q * by + (1 - p - q) * cy);
    }
    out.push(y / R);
  }
  return out;
}
/** A maior semelhança em qualquer giro: 0, a mesma forma. */
function difere(a: readonly number[], b: readonly number[]): number {
  let menor = Infinity;
  for (let g = 0; g < RUMOS; g++) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[(i + g * RAIOS.length) % b.length]);
    menor = Math.min(menor, s / a.length);
  }
  return menor;
}

describe('RC1: cada pedra com a forma dela', () => {
  it('fechada na medida do que barra, com todas as composições, e mais leve que a pilha antiga', () => {
    const vistas = new Set<string>();
    let tris = 0;
    for (let s = 1; s <= 600; s++) {
      const m = malhaUnica(s * 7919, s % 6);
      vistas.add(m.comp);
      let topo = 0, longe = 0, fundo = 0;
      for (let i = 0; i < m.v.length; i += 3) { topo = Math.max(topo, m.v[i + 1]); fundo = Math.min(fundo, m.v[i + 1]); if (m.v[i + 1] > 0) longe = Math.max(longe, Math.hypot(m.v[i], m.v[i + 2])); }
      expect(m.v.every(Number.isFinite) && m.n.every(Number.isFinite)).toBe(true);
      expect(topo).toBeCloseTo(TOPO_UNICA, 5);
      expect(longe).toBeCloseTo(LARGO_UNICA, 5);
      expect(fundo).toBeLessThan(-0.3);
      tris += m.tri;
    }
    expect([...vistas].sort()).toEqual([...COMPOSICOES].sort());
    // As do rochedo antigo: 263 e 419.
    expect(tris / 600).toBeLessThan(200);
  });

  it('a mesma forma girada e noutra escala é reconhecida como repetida', () => {
    const { v } = malhaUnica(1234, 0), g = Math.PI / 3, w = v.map((_, i) => (i % 3 === 0 ? 1.7 * (v[i] * Math.cos(g) - v[i + 2] * Math.sin(g)) : i % 3 === 1 ? 1.7 * v[i] : 1.7 * (v[i - 2] * Math.sin(g) + v[i] * Math.cos(g))));
    expect(difere(assinatura(v), assinatura(w))).toBeLessThan(0.01);
  });

  it.each([42, 7, 99, 1234, 20261130])('semente %i: a até 24 u, nenhuma forma se repete', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s), lista: { x: number; z: number; a: number[] }[] = [];
    const ponha = (forma: 'solta' | 'quebrada' | 'lavada', variante: number, x: number, z: number): void => { lista.push({ x, z, a: assinatura(malhaPedra(forma, variante, sementeDoLugar(x, z)).v) }); };
    for (const [g, d] of [[0.4, 240], [2.2, 270], [4, 200]]) {
      const x = Math.round(m.x + d * Math.cos(g)), z = Math.round(m.z + d * Math.sin(g));
      for (const p of pedrasDaMontanha(x - 20, z - 20, x + 20, z + 20, s, chao)) {
        if (p.escala >= MIUDA_UNICA && (p.forma === 'solta' || p.forma === 'quebrada' || p.forma === 'lavada')) ponha(p.forma, p.forma === 'solta' ? p.rocha : 2 * p.desenho! + p.rocha, p.x, p.z);
      }
    }
    for (const d of decorDaMargemDoRelevo(-60, -60, 60, 60, s)) if (d.tipo === 'rocha' && d.escala >= MIUDA_UNICA) ponha('quebrada', 0, d.x, d.z);
    expect(lista.length).toBeGreaterThan(15);
    let pares = 0, menor = Infinity;
    for (const [i, p] of lista.entries()) for (const q of lista.slice(i + 1)) if (Math.hypot(p.x - q.x, p.z - q.z) < 24) { pares++; menor = Math.min(menor, difere(p.a, q.a)); }
    expect(pares).toBeGreaterThan(20);
    expect(menor).toBeGreaterThan(0.05);
  });

  it('B124: a pegada de cada pedra está num vetor só dela, sem campo que o V8 possa dividir com outra', () => {
    const pegadas = Array.from({ length: 24 }, (_, k) => malhaUnica(k, k % 6, true).pegada);
    for (const p of pegadas) expect(p).toBeInstanceOf(Float64Array);
    expect(new Set(pegadas.map((p) => p.buffer)).size).toBe(pegadas.length);
    expect(new Set(pegadas.map((p) => p.join())).size).toBe(pegadas.length);
  });

  it('o que barra segue a forma vista: comprida, uma cápsula no rumo dela', () => {
    let compridas = 0;
    for (let k = 0; k < 120; k++) {
      const x = 3.3 * k + 0.17, z = 5.1 * k + 0.4, giro = 0.7 * k, e = 1.2, variante = k % 6;
      const [c] = colisoresDaFlora([{ tipo: 'rocha', malha: `Soltas_${variante}`, x, z, giro, escala: [e, e, e] }]), { v } = malhaUnica(sementeDoLugar(x, z), variante), dx = c.bx - c.ax, dz = c.bz - c.az, l2 = dx * dx + dz * dz;
      if (l2 > 0.05) compridas++;
      expect(c.altura).toBeCloseTo(TOPO_UNICA * e, 6);
      // Não barra além da pedra vista.
      expect(Math.sqrt(l2) / 2 + c.raio).toBeLessThanOrEqual(LARGO_UNICA * e + 1e-6);
      let fora = 0, passa = 0;
      for (let i = 0; i < v.length; i += 3) if (v[i + 1] > 0.02) {
        const px = x + e * (v[i] * Math.cos(giro) + v[i + 2] * Math.sin(giro)), pz = z + e * (v[i + 2] * Math.cos(giro) - v[i] * Math.sin(giro));
        const t = l2 ? Math.max(0, Math.min(1, ((px - c.ax) * dx + (pz - c.az) * dz) / l2)) : 0, d = Math.hypot(px - c.ax - t * dx, pz - c.az - t * dz) - c.raio;
        fora = Math.max(fora, d); passa = Math.max(passa, -d);
      }
      expect(fora).toBeLessThan(0.35 * e);
      expect(passa).toBeGreaterThan(0);
    }
    expect(compridas).toBeGreaterThan(40);
  });
});
