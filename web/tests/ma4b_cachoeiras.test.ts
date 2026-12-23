/** MA4b: toda cachoeira da montanha tem a rocha que a justifica: soleira, ombros, blocos no poço e a rocha do chão em volta. */
import { afterEach, describe, expect, it } from 'vitest';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { COM_OMBROS, MEDIA, cachoeirasNaArea, pedrasDaCachoeira, rochaDaCachoeira, type Cachoeira } from '../src/sim/mapa/cachoeiras';
import { pedraDaCobertura, type CobrePedra } from '../src/sim/mapa/chao_pedras';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { FECHA } from '../src/sim/mapa/formacoes_montanha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { aguaFixaEm, rampaDoRelevo } from '../src/sim/mapa/relevo';
import { travessiasDaMontanha } from '../src/sim/mapa/travessias_montanha';
import { distAoSegmento } from '../src/sim/rng';

afterEach(() => { MONTANHA.ligada = false; });

function todas(s: number): Cachoeira[] {
  const m = primeiraMontanha(s), R = RAIO_MACICO;
  return cachoeirasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s);
}

/** O eixo da borda: o ponto, a normal e onde a água acaba de cada lado (onde ela abre em lago, a largura do rio). */
function borda(q: Cachoeira, s: number): { x: number; z: number; nx: number; nz: number; a: number; b: number } {
  const [x, z] = q.linha[0], [cx, cz] = q.linha[1], l = Math.hypot(cx - x, cz - z), nx = -(cz - z) / l, nz = (cx - x) / l;
  const lado = (e: number): number => { let d = 0; while (d < q.meia[0] * 1.35 + 0.5 && aguaFixaEm(x + nx * e * d, z + nz * e * d, s)) d += 0.1; return d; };
  return { x, z, nx, nz, a: lado(-1), b: lado(1) };
}

describe('MA4b: as cachoeiras com rocha', () => {
  it.each([42, 7, 99, 1234, 6, 20261130])('semente %i: a laje vai de lado a lado, a grande tem ombros, e o que barra deixa passar', (s) => {
    MONTANHA.ligada = true;
    const quedas = todas(s), passos = travessiasDaMontanha(s);
    expect(quedas.length).toBeGreaterThan(40);
    let comOmbro = 0, altas = 0, comBloco = 0, vizinhas = 0, iguais = 0;
    for (const q of quedas) {
      const pedras = pedrasDaCachoeira(q, s), { x, z, nx, nz, a, b } = borda(q, s);
      const soleira = pedras.filter((p) => p.forma === 'soleira'), perto = passos.some((t) => distAoSegmento(x, z, ...t.margens[0], ...t.margens[1]) < 6);
      // De lado a lado: todo ponto da borda está sob uma laje.
      if (!perto) for (let d = -a + 0.1; d < b - 0.1; d += 0.2) {
        expect(soleira.some((p) => Math.abs((p.x - x) * nx + (p.z - z) * nz - d) < 0.95 * p.escala + 0.12)).toBe(true);
      }
      for (const p of soleira) {
        // A água passa por cima: a laje não barra, e só a ponta dela sai.
        expect(p.barra).toBe(false);
        expect(p.topo - (aguaFixaEm(x, z, s)?.nivel ?? p.topo)).toBeLessThan(0.5);
      }
      const ombros = pedras.filter((p) => p.forma === 'ombro'), blocos = pedras.filter((p) => p.forma === 'lavada' && p.barra);
      // PT1b: a do poço é a rocha da água, e a vizinha mais próxima tem outro desenho.
      for (const p of blocos) {
        const [v] = blocos.filter((o) => o !== p).sort((i, j) => Math.hypot(i.x - p.x, i.z - p.z) - Math.hypot(j.x - p.x, j.z - p.z));
        if (v && Math.hypot(v.x - p.x, v.z - p.z) < 3) { vizinhas++; if (v.desenho === p.desenho) iguais++; }
      }
      if (blocos.length) comBloco++;
      if (q.alto >= COM_OMBROS) { altas++; if (ombros.length) comOmbro++; } else {
        expect(ombros).toEqual([]);
        expect(blocos.length).toBeLessThanOrEqual(4);
      }
      if (q.alto >= MEDIA) {
        expect(ombros.length).toBeGreaterThanOrEqual(2);
        expect(blocos.length).toBeGreaterThanOrEqual(1);
      }
      const barram = pedras.filter((p) => p.barra);
      for (const p of barram) {
        expect(rampaDoRelevo(p.x, p.z, s)).toBe(0);
        for (const o of barram) if (o !== p) expect(Math.hypot(o.x - p.x, o.z - p.z) - FECHA * (o.escala + p.escala)).toBeGreaterThan(1.25);
        for (const t of passos) expect(distAoSegmento(p.x, p.z, ...t.margens[0], ...t.margens[1])).toBeGreaterThan(1.9);
      }
      expect(rochaDaCachoeira(x + nx * (b + 0.3), z + nz * (b + 0.3), s)).toBeGreaterThan(0.5);
    }
    expect(iguais / vizinhas).toBeLessThan(0.05);
    expect(comOmbro / altas).toBeGreaterThan(0.85);
    expect(comBloco / quedas.length).toBeGreaterThan(0.6);
  }, 60_000);

  it.each([42, 99])('semente %i: a mesma pedra em qualquer janela, nenhuma outra em cima da queda, e a rocha toma o lugar da grama', (s) => {
    MONTANHA.ligada = true;
    const q = todas(s).sort((a, b) => b.alto - a.alto)[0], [x, z] = q.linha[0], chao = (a: number, b: number): number => alturaJogoEm(a, b, s);
    const x0 = Math.floor(x) - 12, z0 = Math.floor(z) - 12, janela = (dx: number, dz: number): PedraDaMontanha[] => pedrasDaMontanha(x0 + dx, z0 + dz, x0 + dx + 24, z0 + dz + 24, s, chao);
    const miolo = (l: PedraDaMontanha[]): string[] => l.filter((p) => Math.abs(p.x - x) < 5 && Math.abs(p.z - z) < 5).map((p) => JSON.stringify(p)).sort();
    const lista = janela(0, 0);
    expect(miolo(janela(5, -4))).toEqual(miolo(lista));
    expect(lista.filter((p) => p.zona === 'queda').length).toBeGreaterThan(8);
    const minhas = lista.filter((p) => p.zona === 'queda' && p.barra);
    for (const p of lista) if (p.barra && p.zona !== 'queda' && p.zona !== 'formacao' && p.forma !== 'passo') {
      for (const o of minhas) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(FECHA * (o.escala + p.escala) + 1.25);
    }
    // Junto da queda a cobertura é rocha; além do alcance, a rocha dela acaba.
    const { nx, nz, b } = borda(q, s), c = coberturaDaMontanha(x + nx * (b + 0.4), z + nz * (b + 0.4), s, chao);
    expect(c.queda).toBeGreaterThan(0.6);
    expect(c.rocha).toBeGreaterThanOrEqual(c.queda);
    expect(c.grama).toBeLessThan(0.4);
    expect(c.grama + c.rocha + c.terra + c.pedra).toBeCloseTo(1, 9);
    // A água lava a pedra miúda dali, e o chão rachado aparece.
    const lavada: CobrePedra = { solo: 0, seixo: 0, feitas: 0 }, seca: CobrePedra = { ...lavada };
    pedraDaCobertura({ ...c, queda: 0 }, seca);
    expect(pedraDaCobertura(c, lavada).solo).toBeLessThan(0.55 * seca.solo);
    MONTANHA.ligada = false;
    expect(rochaDaCachoeira(x, z, s)).toBe(0);
    expect(cachoeirasNaArea(x - 20, z - 20, x + 20, z + 20, s)).toEqual([]);
  }, 60_000);
});
