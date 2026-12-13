import { describe, expect, it } from 'vitest';
import {
  aguaEm, descreverBacia, lagoasDaVarzea, lagoasDoBanhado, margemVivaEm, type LagoaArco,
} from '../src/sim/mapa/hidrografia';
import { baseJogo } from '../src/sim/mapa/relevo';
import { PROF_NADO } from '../src/sim/agua';

/**
 * N5 — planície: dique e lagoas. Junto ao rio lento da várzea, um dique
 * marginal um pouco mais alto e a baixada encharcada atrás; no lugar dos
 * dedos perpendiculares da R3, lagoas alongadas e em crescente, paralelas
 * ao rio e ligadas a ele em poucos pontos. O banhado do lago (R4) segue a
 * mesma lógica.
 */
const BACIAS = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const SEMENTES = [42, 7];

interface Lado { x: number; z: number; nx: number; nz: number; beira: number; nivel: number }

function lados(s: number): Lado[] {
  const out: Lado[] = [];
  for (const [gx, gz] of BACIAS) {
    for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 4; i < nf - 2; i += 2) {
        const px = r.fino[i * 2], pz = r.fino[i * 2 + 1];
        const sx = r.fino[i * 2 + 2] - r.fino[i * 2 - 2], sz = r.fino[i * 2 + 3] - r.fino[i * 2 - 1];
        const l = Math.hypot(sx, sz);
        const a = aguaEm(px, pz, s, baseJogo).agua;
        if (!a) continue;
        const beira = r.raios[Math.min(r.raios.length - 1, Math.round(i / 4))] * 0.7;
        for (const lado of [-1, 1]) out.push({ x: px, z: pz, nx: (-sz / l) * lado, nz: (sx / l) * lado, beira, nivel: a.nivel });
      }
    }
  }
  return out;
}

/** Comprimento da corda (u) entre as pontas e a largura no meio. */
const corda = (l: LagoaArco): number => 2 * l.raio * Math.sin(l.meioAngulo) + 2 * 1.35;
const ponta = (l: LagoaArco, lado: number): [number, number] => {
  const a = l.rumo + lado * l.meioAngulo;
  return [l.cx + l.raio * Math.cos(a), l.cz + l.raio * Math.sin(a)];
};
const apice = (l: LagoaArco): [number, number] => [l.cx + l.raio * Math.cos(l.rumo), l.cz + l.raio * Math.sin(l.rumo)];

describe('N5 — planície: dique e lagoas', () => {
  it('a várzea tem lagoas em várias sementes, poucas ligadas e algum crescente', () => {
    // Pela regra: 5 sementes, 9 bacias cada. Medido depois da N6: 3, 9, 5,
    // 10 e 3 lagoas (42, 7, 3, 11, 99); antes da N6, 7 na 42 e 7 na 7.
    let total = 0, ligadas = 0, crescentes = 0, comLagoa = 0;
    for (const s of [42, 7, 3, 11, 99]) {
      let aqui = 0;
      for (const [gx, gz] of BACIAS) {
        for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
          for (const l of lagoasDaVarzea(r, s, baseJogo)) {
            aqui++;
            if (l.ligada) ligadas++;
            if (l.meioAngulo > 0.5) crescentes++;
          }
        }
      }
      total += aqui;
      if (aqui > 0) comLagoa++;
    }
    expect(comLagoa).toBe(5);
    expect(total).toBeGreaterThan(20);
    expect(ligadas / total).toBeLessThan(0.6);
    expect(crescentes).toBeGreaterThan(0);
  });

  for (const s of SEMENTES) {
    const todos = lados(s);
    const comVarzea = todos.filter((l) =>
      margemVivaEm(l.x + l.nx * (l.beira + 0.6), l.z + l.nz * (l.beira + 0.6), s, baseJogo).varzea > 0.6);

    it(`semente ${s}: o dique rente ao rio é mais alto que a baixada encharcada atrás dele`, () => {
      const dique: number[] = [], baixada: number[] = [];
      for (const l of comVarzea) {
        const alto = (e: number): number | null => {
          const a = aguaEm(l.x + l.nx * (l.beira + e), l.z + l.nz * (l.beira + e), s, baseJogo);
          return a.agua ? null : a.chao - l.nivel;
        };
        let topo = -Infinity;
        for (let e = 0.6; e <= 2.2; e += 0.2) topo = Math.max(topo, alto(e) ?? -Infinity);
        const atras = alto(4.2);
        if (topo > -Infinity && atras !== null) {
          dique.push(topo);
          baixada.push(atras);
        }
      }
      const med = (a: number[]): number => [...a].sort((x, y) => x - y)[a.length >> 1];
      expect(dique.length).toBeGreaterThan(20);
      // Medido (semente 42): crista ~0,12 u e baixada ~0,02 u acima da água.
      expect(med(dique)).toBeGreaterThan(med(baixada) + 0.05);
      expect(med(baixada)).toBeLessThan(0.05);
      expect(med(baixada)).toBeGreaterThan(0);
    });

    it(`semente ${s}: sem dedos d'água rente ao rio; as lagoas ficam atrás do dique`, () => {
      // Os dedos da R3 punham água em ~55% da faixa a 0,6–1,6 u da beira.
      let n = 0, molhado = 0;
      for (const l of comVarzea) {
        for (let e = 0.8; e <= 1.6; e += 0.4) {
          n++;
          if (aguaEm(l.x + l.nx * (l.beira + e), l.z + l.nz * (l.beira + e), s, baseJogo).agua) molhado++;
        }
      }
      expect(n).toBeGreaterThan(60);
      expect(molhado / n).toBeLessThan(0.15);
    });

    it(`semente ${s}: lagoas da várzea alongadas, paralelas ao rio, paradas e ligadas em poucos pontos`, () => {
      let total = 0, ligadas = 0, crescentes = 0;
      for (const [gx, gz] of BACIAS) {
        for (const r of descreverBacia(gx, gz, s, baseJogo).rios) {
          for (const l of lagoasDaVarzea(r, s, baseJogo)) {
            total++;
            if (l.ligada) ligadas++;
            if (l.meioAngulo > 0.5) crescentes++;
            // Alongada: a corda entre as pontas é mais que o dobro da largura.
            expect(corda(l)).toBeGreaterThan(2 * 2 * l.meia);
            // Paralela: a corda segue o rio (a normal do ápice aponta para ele).
            const [ax, az] = apice(l);
            const [p0x, p0z] = ponta(l, -1), [p1x, p1z] = ponta(l, 1);
            const cx = p1x - p0x, cz = p1z - p0z;
            const tx = -Math.sin(l.rumo), tz = Math.cos(l.rumo);
            expect(Math.abs(cx * tx + cz * tz) / Math.hypot(cx, cz)).toBeGreaterThan(0.95);
            // Água parada no miolo; o miolo é espelho aberto (além do raso
            // do junco), sem nado.
            const a = aguaEm(ax, az, s, baseJogo);
            expect(a.agua, `lagoa ${ax.toFixed(1)},${az.toFixed(1)}`).not.toBeNull();
            expect(a.agua!.declive).toBe(0);
            const fundo = a.agua!.nivel - a.chao;
            expect(fundo).toBeGreaterThan(0.2);
            expect(fundo).toBeLessThan(PROF_NADO);
            // Entre o ápice e o rio, o dique: terra na metade do caminho até a ponta mais perto (solta).
            if (!l.ligada) {
              const mx = (ax + (p0x + p1x) / 2) / 2, mz = (az + (p0z + p1z) / 2) / 2;
              const v = Math.hypot(mx - l.cx, mz - l.cz);
              if (v < l.raio - l.meia - 0.5) expect(aguaEm(mx, mz, s, baseJogo).agua).toBeNull();
            }
          }
        }
      }
      // A contagem (quantas, ligadas, crescentes) é medida em várias
      // sementes no teste abaixo: com o rio no vale (N6) o traçado muda e a
      // várzea de uma semente pode ter poucas (medido: 3 na 42, 9 na 7).
      expect(total).toBeGreaterThan(0);
      expect(ligadas).toBeLessThanOrEqual(total);
      expect(crescentes).toBeLessThanOrEqual(total);
    });

    it(`semente ${s}: o banhado dos lagos tem lagoas deitadas ao longo da beira, não dedos rumo ao centro`, () => {
      let total = 0;
      for (const [gx, gz] of BACIAS) {
        const b = descreverBacia(gx, gz, s, baseJogo);
        for (const l of lagoasDoBanhado(b, s, baseJogo)) {
          total++;
          const [p0x, p0z] = ponta(l, -1), [p1x, p1z] = ponta(l, 1);
          const cx = p1x - p0x, cz = p1z - p0z;
          // A corda é quase perpendicular ao rumo do centro do lago.
          const [ax, az] = apice(l);
          const rx = ax - b.lagoX, rz = az - b.lagoZ;
          expect(Math.abs(cx * rx + cz * rz) / (Math.hypot(cx, cz) * Math.hypot(rx, rz))).toBeLessThan(0.6);
          expect(corda(l)).toBeGreaterThan(2 * 2 * l.meia);
          const a = aguaEm(ax, az, s, baseJogo).agua;
          expect(a?.tipo).toBe('lago');
          expect(a!.nivel).toBeCloseTo(b.nivelLago, 9);
        }
      }
      // Medido: 3 (semente 42) e 1 (semente 7): o banhado largo e baixo o
      // bastante para uma lagoa atrás da faixa de terra é raro.
      expect(total).toBeGreaterThanOrEqual(1);
    });
  }
});
