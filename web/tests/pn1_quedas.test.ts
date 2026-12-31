import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { altoDoBloco, dentroDoBloco, facesDoBloco } from '../src/sim/mapa/blocos_pedra';
import { LAJE_ATE } from '../src/sim/mapa/blocos_queda';
import { type Cachoeira, cachoeirasNaArea } from '../src/sim/mapa/cachoeiras';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { type Bloco, blocosPerto, chaoDoMiolo, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { naQueda, pontoDaQueda } from './apoio/quedas';

const antes = MONTANHA.ligada;
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = antes; });

const quedas = (semente: number): Cachoeira[] => {
  const m = primeiraMontanha(semente);
  return cachoeirasNaArea(m.x - 90, m.z - 90, m.x + 90, m.z + 90, semente);
};
/** Os pontos da boca da queda (o 1 u antes da borda) em que há água, com o nível dela. */
function boca(q: Cachoeira, semente: number): Array<{ x: number; z: number; nivel: number; ao: number }> {
  const [ax, az] = q.linha[0], [bx, bz] = q.linha[1], l = Math.hypot(bx - ax, bz - az), c = (bx - ax) / l, d = (bz - az) / l, out = [];
  for (let a = -1; a < 0; a += 0.25) for (let v = -q.meia[0]; v <= q.meia[0]; v += 0.25) {
    const x = ax + c * a - d * v, z = az + d * a + c * v, w = aguaFixaEm(x, z, semente);
    if (w) out.push({ x, z, nivel: w.nivel, ao: a });
  }
  return out;
}

describe.each([42, 7, 1])('MONTANHA DE PEDRA: as cachoeiras (semente %i)', (semente) => {
  it('a boca de cada queda tem mais da metade livre para a água, com a soleira logo abaixo dela', () => {
    const lista = quedas(semente);
    expect(lista.length).toBeGreaterThan(12);
    let rasas = 0, lajes = 0, pontos = 0, naBorda = 0;
    for (const q of lista) {
      const b = boca(q, semente), livres = b.filter((p) => pedraEm(p.x, p.z, semente, LONGE_DO_RELEVO).alto <= p.nivel);
      if (!b.length) continue;
      expect(livres.length / b.length, `queda em ${q.linha[0]}`).toBeGreaterThan(0.55);
      pontos += livres.length;
      const ali = livres.map((p) => ({ p, o: pedraEm(p.x, p.z, semente, LONGE_DO_RELEVO) }));
      rasas += ali.filter(({ p, o }) => p.nivel - o.alto < 0.5).length;
      const rente = ali.filter(({ p }) => p.ao > -LAJE_ATE);
      naBorda += rente.length;
      lajes += rente.filter(({ o }) => o.bloco?.lugar === 'queda').length;
    }
    // Antes de cair, a água é rasa em toda a largura; e, rente à borda, a maior parte do que está debaixo dela é laje, o resto leito.
    expect(rasas / pontos).toBeGreaterThan(0.95);
    expect(lajes / naBorda).toBeGreaterThan(0.6);
  });

  it('a laje da soleira acaba rente à borda: rio acima, onde a folha é clara, nenhuma aresta dela aparece no leito', () => {
    let lajes = 0, cortadas = 0;
    for (const q of quedas(semente)) for (const c of blocosPerto(...q.linha[0], 3, semente, LONGE_DO_RELEVO)) {
      const { ao, lado } = naQueda(q, c.x, c.z);
      // A laje está a prumo e olha para onde a água vai; o que é de outra queda não está na borda desta.
      if (c.lugar !== 'queda' || c.familia !== 'bloco' || c.pose.deita !== 0 || Math.abs(ao) > 0.5 || Math.abs(lado) > q.meia[0] + 0.3) continue;
      lajes++;
      const alto = (a: number): number => altoDoBloco(c.planos, ...pontoDaQueda(q, a, lado));
      expect(alto(-LAJE_ATE - 0.02), `laje em ${c.x}, ${c.z}`).toBe(-Infinity);
      expect(alto(0.2), `a frente da laje em ${c.x}, ${c.z}`).toBeGreaterThan(-Infinity);
      if (alto(-LAJE_ATE + 0.05) > -Infinity) cortadas++;
    }
    expect(lajes).toBeGreaterThan(30);
    // Quase todas chegavam mais longe: a que não chega nem ao corte é rara.
    expect(cortadas / lajes).toBeGreaterThan(0.6);
  });

  it('as pedras dela apoiam no chão e são da família da encosta', () => {
    let vistas = 0;
    for (const q of quedas(semente)) {
      const [x, z] = q.linha[0], dela = blocosPerto(x, z, 5, semente, LONGE_DO_RELEVO).filter((c: Bloco) => c.lugar === 'queda');
      vistas += dela.length;
      for (const c of dela) {
        const p = c.pose, pe = p.y - p.desce * Math.cos(p.deita);
        let fundo = Infinity;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) fundo = Math.min(fundo, chaoDoMiolo(c.x + a * c.raio, c.z + b * c.raio, semente, LONGE_DO_RELEVO));
        expect(pe, `bloco em ${c.x}, ${c.z}`).toBeLessThan(Math.max(fundo, chaoDoMiolo(c.x, c.z, semente, LONGE_DO_RELEVO)) + 0.3);
      }
    }
    expect(vistas).toBeGreaterThan(60);
  });

  it('nenhum bloco tem o fundo no ar: ele entra no chão ou noutro bloco', () => {
    const m = primeiraMontanha(semente), blocos = blocosPerto(m.x, m.z, 60, semente, LONGE_DO_RELEVO);
    expect(blocos.length).toBeGreaterThan(2000);
    const noAr = blocos.filter((c) => {
      const p = c.pose, faces = facesDoBloco(c.planos, [p.x, p.y - p.desce / 2, p.z], 24);
      return faces[faces.length - 1].some(({ p: v }) => v[1] > chaoDoMiolo(v[0], v[2], semente, LONGE_DO_RELEVO) + 0.3
        && !blocosPerto(v[0], v[2], 10, semente, LONGE_DO_RELEVO).some((o) => o !== c && dentroDoBloco(o.planos, v) > -0.1));
    });
    expect(noAr.length / blocos.length, noAr.slice(0, 5).map((c) => `${c.lugar} ${c.x}, ${c.z}`).join('; ')).toBeLessThan(0.001);
  });

  it('o alcance do bloco cobre o bloco inteiro, e o corpo pisa no que se vê', () => {
    const m = primeiraMontanha(semente);
    for (const c of blocosPerto(m.x + 60, m.z, 24, semente, LONGE_DO_RELEVO)) {
      expect(c.alcance).toBeLessThan(10);
      for (let a = 0; a < 12; a++) {
        const [u, v] = [Math.cos((a * Math.PI) / 6), Math.sin((a * Math.PI) / 6)];
        expect(altoDoBloco(c.planos, c.x + 1.02 * c.alcance * u, c.z + 1.02 * c.alcance * v)).toBe(-Infinity);
        const x = c.x + 0.5 * c.raio * u, z = c.z + 0.5 * c.raio * v;
        expect(alturaProcedural(x, z, semente)).toBeGreaterThan(altoDoBloco(c.planos, x, z) - 0.01);
      }
    }
  });
});
