import { describe, expect, it } from 'vitest';
import { InclinacaoDoCorpo } from '../src/sim/inclina_corpo';
import { chaoDoLugar, lugares, travessias, PX } from './apoio/subida_barranco';

const DT = 1 / 60;
const graus = (r: number): number => (r * 180) / Math.PI;
/** Parada em (0, 0) sobre o chão dado, até assentar. */
function parada(chao: ((x: number, z: number) => number) | null, fx: number, fz: number, salto = 0): InclinacaoDoCorpo {
  const i = new InclinacaoDoCorpo();
  for (let t = 0; t < 1; t += DT) i.quadro(DT, chao, 0, 0, fx, fz, 1, salto);
  return i;
}

describe('BG2: o corpo se deita na encosta', () => {
  const rampa = (g: number) => (x: number): number => Math.tan((g * Math.PI) / 180) * x;

  it('sobe com a frente erguida, desce com ela baixa e de lado fica quase a prumo, com as patas no chão', () => {
    for (const g of [20, 45, 65]) {
      expect(graus(parada(rampa(g), 1, 0).frente)).toBeCloseTo(g, 1);
      expect(graus(parada(rampa(g), -1, 0).frente)).toBeCloseTo(-g, 1);
      // Olhando para -z a direita é +x, o lado alto.
      const l = parada(rampa(g), 0, -1);
      expect(graus(l.lado)).toBeGreaterThan(0);
      expect(graus(l.lado)).toBeLessThan(g <= 45 ? 10 : 20);
      expect(l.frente).toBeCloseTo(0, 6);
      expect(parada(rampa(g), 0, 1).lado).toBeCloseTo(-l.lado, 6);
      // As pernas recebem a rampa inteira, e ela agacha para a de baixo alcançar.
      expect(l.chao.x).toBeCloseTo(Math.tan((g * Math.PI) / 180), 3);
      expect(l.chao.z).toBeCloseTo(0, 6);
      expect(l.sobe).toBeLessThan(-0.02);
      expect(parada(rampa(g), 1, 0).sobe).toBeCloseTo(0, 6);
    }
  });

  it('na diagonal mistura os dois: girando na encosta, nem o corpo nem as patas saltam', () => {
    for (const g of [25, 45, 65]) {
      let antes: InclinacaoDoCorpo | null = null, maior = 0;
      for (let a = 0; a <= 360; a += 2) {
        const r = (a * Math.PI) / 180, i = parada(rampa(g), Math.cos(r), Math.sin(r));
        expect(i.chao.x).toBeCloseTo(Math.tan((g * Math.PI) / 180), 3);
        if (antes) maior = Math.max(maior, Math.abs(graus(i.frente - antes.frente)), Math.abs(graus(i.lado - antes.lado)), 100 * Math.abs(i.sobe - antes.sobe), 20 * Math.abs(i.chao.afasta - antes.chao.afasta));
        antes = i;
      }
      // Com 2° de rumo, a pose muda poucos graus (cm, no agachar).
      expect(maior).toBeLessThan(5);
      const d = parada(rampa(g), 1, -1), l = parada(rampa(g), 0, -1);
      expect(d.frente).toBeGreaterThan(0.2);
      expect(graus(d.frente)).toBeLessThan(g);
      expect(d.lado).toBeGreaterThan(0);
      expect(d.lado).toBeLessThan(l.lado);
    }
  });

  it('inclinada para a frente, a mesma rampa de lado pede menos das pernas: as patas se juntam menos', () => {
    const p = (frente: number) => { const i = new InclinacaoDoCorpo(); for (let k = 0; k < 60; k++) i.quadro(DT, (x, z) => frente * x + z, 0, 0, 1, 0, 1); return i.chao.afasta; };
    expect(p(0)).toBeLessThan(0.85);
    expect(p(0.5)).toBeGreaterThan(p(0) + 0.05);
  });

  it('nivelada em cima do que não é chão e no alto do salto', () => {
    expect(parada(null, 1, 0).frente).toBe(0);
    expect(parada(rampa(40), 1, 0, 2).frente).toBeCloseTo(0, 6);
  });

  it('na quina a barriga não entra no chão, e no côncavo o corpo sobe até as patas', () => {
    expect(parada((x) => -2 * Math.abs(x), 1, 0).sobe).toBeGreaterThanOrEqual(-0.13);
    expect(parada((x) => 2 * Math.abs(x), 1, 0).sobe).toBeGreaterThan(0.1);
  });

  it.each([42, 7, 1234])('semente %i: subindo e descendo barrancos e ravinas, as patas ficam no chão e o corpo não treme', (s) => {
    let pior = 0, soma = 0, n = 0, giro = 0;
    for (const forma of ['barranco', 'ravina'] as const) for (const [x, z] of lugares(forma, s, 3)) {
      const m = chaoDoLugar(x, z, 26, s), chao = (a: number, b: number): number => m.alturaEm({ x: a * PX, y: b * PX });
      for (const t of travessias(m, 6, 45, 70, () => false, 8)) {
        const i = new InclinacaoDoCorpo(), dx = (t.ate.x - t.de.x) / PX / 6, dz = (t.ate.y - t.de.y) / PX / 6;
        let antes = Number.NaN, vel = 0;
        // Na encosta ela anda a menos de 1,5 u/s no plano.
        for (let d = 0; d < 6; d += 1.5 * DT) {
          const px = t.de.x / PX + dx * d, pz = t.de.y / PX + dz * d;
          i.quadro(DT, chao, px, pz, dx, dz, 1);
          for (const a of [0.31, -0.18]) {
            const e = a * Math.cos(i.frente), erro = Math.abs(chao(px, pz) + i.sobe + i.chao.acima + a * Math.sin(i.frente) - chao(px + dx * e, pz + dz * e));
            pior = Math.max(pior, erro);
            soma += erro;
            n++;
          }
          if (!Number.isNaN(antes)) { const v = (i.frente - antes) / DT; if (d > 0.1) giro = Math.max(giro, Math.abs(v - vel)); vel = v; }
          antes = i.frente;
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
    // O médio de 1 cm e o pior, na quina, de 17 cm; o giro muda até ~45°/s de um quadro para o outro.
    expect(soma / n).toBeLessThan(0.02);
    expect(pior).toBeLessThan(0.22);
    expect(graus(giro)).toBeLessThan(70);
  });
});
