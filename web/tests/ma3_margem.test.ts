/**
 * MA3: a margem da água na montanha — zona de pedras, entrada suave e margem
 * comum —, as rochas do meio da água e as travessias.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { obstaculosNaAgua } from '../src/sim/agua_fluidez';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { coberturaDaMontanha, type CoberturaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { ALCANCE_MARGEM, margemDaMontanha, pedrasNaMargem } from '../src/sim/mapa/margem_montanha';
import { MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha, type PedraDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { LONGE_DO_RELEVO, aguaFixaEm, baseJogo, beiraDoAltoDoRelevo } from '../src/sim/mapa/relevo';
import { caminhoEm, chaoDoMiolo, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { travessiasDaMontanha, travessiasNaArea, VAO_PASSO } from '../src/sim/mapa/travessias_montanha';

const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];
/** As dos casos que leem a montanha inteira: segundos cada um. */
const PESADAS = [42, 20261130, 99, 7, 1234];

afterEach(() => { MONTANHA.ligada = false; });

interface Ponto { x: number; z: number; c: CoberturaMontanha; forca: number }

/** Pontos a `longe` u da linha d'água dos rios e lagos do alto. */
function margens(s: number, longe: number): Ponto[] {
  const m = primeiraMontanha(s), out: Ponto[] = [], chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
  for (const b of baciasDescritasNaArea(m.x - 330, m.z - 330, m.x + 330, m.z + 330, s, baseJogo)) for (const r of b.rios) {
    if (!r.lago) continue;
    for (let i = 2; i < r.niveis.length - 2; i += 4) {
      const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1], dx = r.pontos[i * 2 + 2] - x, dz = r.pontos[i * 2 + 3] - z, l = Math.hypot(dx, dz) || 1;
      if (somaDaMontanha(x, z, s) < 6) continue;
      for (const e of [1, -1]) {
        let q = 0;
        while (q < 12 && aguaFixaEm(x - (dz / l) * e * q, z + (dx / l) * e * q, s)) q += 0.25;
        const px = x - (dz / l) * e * (q + longe), pz = z + (dx / l) * e * (q + longe), c = coberturaDaMontanha(px, pz, s, chao);
        if (!aguaFixaEm(px, pz, s)) out.push({ x: px, z: pz, c, forca: c.margem?.forca ?? 0 });
      }
    }
  }
  return out;
}

describe('MA3: a margem da água na montanha', () => {
  it.each(PESADAS)('semente %i: os três casos existem, a pedra é o normal e o gramado não chega à água dela', (s) => {
    MONTANHA.ligada = true;
    const lista = margens(s, 0.5).filter((p) => p.c.margem);
    expect(lista.length).toBeGreaterThan(100);
    const soma = { pedra: 0, suave: 0, comum: 0 };
    for (const { x, z, c } of lista) {
      const g = c.margem!;
      expect(g.pedra + g.suave + g.comum).toBeCloseTo(1, 9);
      expect(Math.min(g.pedra, g.suave, g.comum)).toBeGreaterThanOrEqual(0);
      for (const k of ['pedra', 'suave', 'comum'] as const) soma[k] += g[k];
      // O caminho gramado chega à água onde a cruza.
      if (g.pedra > 0.9 && g.zona > 0.95 && caminhoEm(x, z, s, LONGE_DO_RELEVO).beira > 1.5) expect(c.grama).toBeLessThan(0.1);
    }
    expect(soma.pedra).toBeGreaterThan(soma.comum * 2);
    // Em todo rio há por onde beber: entradas suaves não faltam.
    expect(soma.suave / lista.length).toBeGreaterThan(0.2);
    for (const k of ['pedra', 'suave', 'comum'] as const) expect(lista.some(({ c }) => c.margem![k] > 0.7)).toBe(true);
  }, 60_000);

  it.each([42, 7, 1])('semente %i: a pedra da margem é uma zona de vários tamanhos, maior na corrente, e nunca fecha a água', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s), todas: PedraDaMontanha[] = [];
    for (let a = 0; a < 8; a++) {
      const x = Math.floor(m.x + 150 * Math.cos(a)), z = Math.floor(m.z + 150 * Math.sin(a));
      todas.push(...pedrasDaMontanha(x - 32, z - 32, x + 32, z + 32, s, chao).filter((p) => p.zona === 'margem' || p.zona === 'agua'));
    }
    const beira = todas.filter((p) => p.zona === 'margem');
    expect(beira.length).toBeGreaterThan(150);
    const longe = beira.map((p) => coberturaDaMontanha(p.x, p.z, s, chao).margem!.dist);
    expect(longe.filter((d) => d > 1.5).length / longe.length).toBeGreaterThan(0.2);
    for (const [de, ate] of [[0.2, 0.27], [0.27, 0.35], [0.5, 2]]) expect(beira.some((p) => p.escala >= de && p.escala <= ate)).toBe(true);
    // A miúda é o seixo do chão de pedras (MA3b).
    expect(beira.every((p) => p.escala >= 0.2)).toBe(true);
    // Entre duas que barram passa o corpo: a menor folga é maior que ele.
    const barram = todas.filter((p) => p.barra);
    for (const [i, p] of barram.entries()) for (const q of barram.slice(i + 1)) {
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d > 0.01 && !(p.zona === 'agua' && q.zona === 'agua')) expect(d - 0.85 * (p.escala + q.escala)).toBeGreaterThan(1);
    }
    for (const p of todas) if (p.zona === 'agua') {
      const agua = aguaFixaEm(p.x, p.z, s)!;
      expect(chao(p.x, p.z) - p.afunda + 1.08 * p.escala * p.alto).toBeGreaterThan(agua.nivel + 0.2);
    }
  }, 60_000);

  it('a mesma pedra sai de qualquer janela que a peça', () => {
    MONTANHA.ligada = true;
    const chao = (x: number, z: number): number => alturaJogoEm(x, z, 42), [p] = travessiasDaMontanha(42)[3].pedras, x = Math.floor(p.x) - 30, z = Math.floor(p.z) - 33;
    const chave = (l: PedraDaMontanha[]): string[] => l.map((p) => [p.zona, p.forma, p.x, p.z, p.escala, p.alto, p.giro, p.desenho].map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join()).sort();
    const inteira = pedrasDaMontanha(x, z, x + 64, z + 64, 42, chao), partes = [0, 32].flatMap((a) => [0, 32].flatMap((b) => pedrasDaMontanha(x + a, z + b, x + a + 32, z + b + 32, 42, chao)));
    expect(inteira.some((p) => p.zona === 'margem')).toBe(true);
    expect(chave(partes)).toEqual(chave(inteira));
  });

  it.each(SEMENTES)('semente %i: há travessias, de 2 a 5 pedras, com vão que qualquer fase pula, e as pedras estão lá', (s) => {
    MONTANHA.ligada = true;
    const lista = travessiasDaMontanha(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    expect(lista.length).toBeGreaterThanOrEqual(2);
    for (const t of lista) {
      expect(t.pedras.length).toBeGreaterThanOrEqual(2);
      expect(t.pedras.length).toBeLessThanOrEqual(5);
      const passos = [{ x: t.margens[0][0], z: t.margens[0][1], raio: 0.35 }, ...t.pedras, { x: t.margens[1][0], z: t.margens[1][1], raio: 0.35 }];
      for (let i = 1; i < passos.length; i++) {
        const a = passos[i - 1], b = passos[i];
        expect(Math.hypot(a.x - b.x, a.z - b.z) - a.raio - b.raio).toBeLessThanOrEqual(VAO_PASSO + 0.01);
      }
      for (const [x, z] of t.margens) expect(aguaFixaEm(x, z, s)).toBeNull();
      // Chega-se a ela a pé: atrás de cada margem não há barranco nem bloco.
      const [a, b] = t.margens, l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      for (let d = 0.3; d < 2; d += 0.3) for (const [x, z] of [[a[0] - ux * d, a[1] - uz * d], [b[0] + ux * d, b[1] + uz * d]]) {
        expect(inclinacaoJogoEm(x, z, s)).toBeLessThan(47);
        expect(pedraEm(x, z, s, LONGE_DO_RELEVO).bloco).toBeNull();
      }
      for (const p of t.pedras) expect(p.topo).toBeGreaterThan(aguaFixaEm(p.x, p.z, s)!.nivel);
    }
    // Onde dois rios se juntam, uma travessia não cai sobre a outra.
    for (const [i, t] of lista.entries()) for (const v of lista.slice(i + 1)) for (const p of t.pedras) for (const q of v.pedras) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(4);
    const t = lista[0], [p] = t.pedras, x = Math.floor(p.x), z = Math.floor(p.z);
    const perto = pedrasDaMontanha(x - 6, z - 6, x + 6, z + 6, s, chao);
    for (const q of t.pedras) if (Math.hypot(q.x - p.x, q.z - p.z) < 4) expect(perto.some((o) => o.zona === 'agua' && Math.hypot(o.x - q.x, o.z - q.z) < 0.01)).toBe(true);
  });

  it.each([42, 7])('semente %i: nenhuma moita da beira nasce entre as pedras, e no alto elas são poucas e baixas', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    const moitas = plantasDaBeiraDoRelevo(Math.floor(m.x) - 160, Math.floor(m.z) - 160, Math.floor(m.x) + 160, Math.floor(m.z) + 160, s).filter((p) => p.tipo === 'arbusto' && somaDaMontanha(p.x, p.z, s) > 6);
    expect(moitas.length).toBeGreaterThan(20);
    const naPedra = moitas.filter((p) => { const g = coberturaDaMontanha(p.x, p.z, s, chao).margem; return g && g.zona * g.pedra > 0.8; });
    expect(naPedra.length / moitas.length).toBeLessThan(0.1);
    for (const p of moitas) if (somaDaMontanha(p.x, p.z, s) > 90) expect(p.escala).toBeLessThan(1);
    // Nem na encosta forte nem em cima de bloco; ao pé dele, pode.
    const terra = (x: number, z: number): number => chaoDoMiolo(x, z, s, LONGE_DO_RELEVO);
    for (const p of moitas) {
      expect(pedraEm(p.x, p.z, s, LONGE_DO_RELEVO).bloco).toBeNull();
      expect(Math.hypot(terra(p.x + 0.5, p.z) - terra(p.x - 0.5, p.z), terra(p.x, p.z + 0.5) - terra(p.x, p.z - 0.5))).toBeLessThan(0.8);
    }
  });

  it('trocar de semente no meio não traz a beira da outra', () => {
    MONTANHA.ligada = true;
    const vazia = { zona: 0, dist: 0, forca: 0, pedra: 0, suave: 0, comum: 0 }, m = primeiraMontanha(42);
    let mudou = 0;
    for (let q = 0; q < 40; q++) {
      const x = Math.floor(m.x) + q * 7, z = Math.floor(m.z) - q * 5;
      for (const s of [42, 7]) {
        const dist = margemDaMontanha(x, z, s, 20, 5, 1, { ...vazia }).dist;
        expect(dist).toBeCloseTo(beiraDoAltoDoRelevo(x, z, ALCANCE_MARGEM + 2, s).dist, 9);
        if (s === 7 && dist !== beiraDoAltoDoRelevo(x, z, ALCANCE_MARGEM + 2, 42).dist) mudou++;
      }
    }
    expect(mudou).toBeGreaterThan(3);
  });

  it('a corrente forte tem mais pedra grande; a entrada suave não tem nenhuma', () => {
    const m = { zona: 1, dist: 1, forca: 0.2, pedra: 1, suave: 0, comum: 0 }, calma = pedrasNaMargem(m), forte = pedrasNaMargem({ ...m, forca: 1 });
    expect(forte.grande).toBeGreaterThan(calma.grande * 1.5);
    expect(forte.grande).toBeLessThan(0.6);
    const suave = pedrasNaMargem({ ...m, pedra: 0, suave: 1 });
    expect(suave.grande).toBe(0);
    expect(suave.media).toBeLessThan(calma.media / 2);
  });

  it('a travessia é a mesma em qualquer janela que a toque, e só nelas', () => {
    MONTANHA.ligada = true;
    const todas = travessiasDaMontanha(42);
    for (const t of todas) {
      const { x, z } = t.pedras[0], i = Math.floor(x), k = Math.floor(z);
      for (const [a, b] of [[0, 0], [5, 0], [0, 5], [-5, 0], [0, -5]]) expect(travessiasNaArea(i + a, k + b, i + a + 1, k + b + 1, 42)).toContainEqual(t);
      for (const [a, b] of [[14, 0], [0, 14], [-14, 0], [0, -14]]) expect(travessiasNaArea(i + a, k + b, i + a + 1, k + b + 1, 42)).not.toContainEqual(t);
    }
  });

  it('o seixo solto não toma a vaga da pedra na espuma', () => {
    const pedra = { tipo: 'rocha', x: 0, z: 0, escala: [0.2, 0.2, 0.2] }, agua = (): unknown => ({ nivel: 0 });
    expect(obstaculosNaAgua([pedra], agua)).toHaveLength(1);
    expect(obstaculosNaAgua([{ ...pedra, solta: true }], agua)).toHaveLength(0);
  });

  it('desligada, não há margem de pedra nem travessia', () => {
    const m = primeiraMontanha(42);
    expect(travessiasDaMontanha(42)).toEqual([]);
    expect(pedrasDaMontanha(Math.floor(m.x), Math.floor(m.z), Math.floor(m.x) + 32, Math.floor(m.z) + 32, 42, () => 0)).toEqual([]);
  });
});
