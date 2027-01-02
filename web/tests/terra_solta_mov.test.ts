/** LC5b: o que está solto na terra, sob quem passa: o cascalho se espalha, a pedra pequena rola e para, o graveto parte, e tudo fica onde parou. */
import { describe, expect, it } from 'vitest';
import { matrizDeitada } from '../src/sim/mapa/cartao_deitado';
import { DADOS_DA_PECA, GALHO_NO_CAPIM, GRAVETO, GRAVETO_PRESO, PEDRA_FIRME, PEDRA_SOLTA, presaAoChao, sobreOChao, terraDoChunkAosPoucos, type LoteTerra } from '../src/sim/mapa/terra_solta';
import { deUmaVez } from '../src/sim/aos_poucos';
import { PE_DA_PECA, malhaSolta } from '../src/sim/terra_solta_malha';
import { MAX_MOVENDO, TerraSolta, type QuemPisa } from '../src/sim/terra_solta_mov';
import type { VentoDoQuadro } from '../src/sim/vento_visivel';

const DT = 1 / 60, CHAO = { altura: (): number => 0, dentro: (): boolean => true, capim: (): number => 1 };
type Peca = [oque: number, x: number, z: number, giro: number, sx: number, sy: number, sz: number];
/** O lote do chunk (0, 0) com as peças pedidas, na ordem do jogo: presas, galhos do capim, pedras, gravetos, vagas. */
function lote(pecas: Peca[], altura: (x: number, z: number) => number = CHAO.altura): LoteTerra {
  const de = (o: number): Peca[] => pecas.filter((p) => p[0] === o), gravetos = de(GRAVETO), antes = [...pecas.filter((p) => presaAoChao(p[0]) || p[0] >= GALHO_NO_CAPIM), ...de(PEDRA_SOLTA)], m: number[] = [], d: number[] = [];
  for (const [oque, x, z, giro, sx, sy, sz] of [...antes, ...gravetos]) {
    const e = 0.15;
    matrizDeitada(m, x, altura(x, z) - PE_DA_PECA * sy + sobreOChao(oque), z, giro, sx, sy, sz, (altura(x + e, z) - altura(x - e, z)) / (2 * e), (altura(x, z + e) - altura(x, z - e)) / (2 * e));
    d.push(oque, 0.5, 0.5);
  }
  for (const g of gravetos) { m.push(...new Array<number>(16).fill(0)); d.push(g[0], 0.5, 0.5); }
  return { matrizes: Float32Array.from(m), dados: Float32Array.from(d), gravetos: [antes.length, gravetos.length], baixo: 0, alto: 0 };
}
const em = (l: LoteTerra, i: number) => ({ x: l.matrizes[i * 16 + 12], y: l.matrizes[i * 16 + 13], z: l.matrizes[i * 16 + 14] });
const tam = (l: LoteTerra, i: number): number[] => [0, 4, 8].map((k) => Math.hypot(...l.matrizes.subarray(i * 16 + k, i * 16 + k + 3)));
/** Uma fileira no rumo do passo, nos dois lados dele. */
const fileira = (oque: number, n: number, [sx, sy, sz]: [number, number, number], giro = 0.7): Peca[] =>
  Array.from({ length: n }, (_, i) => [oque, 4 + (i * 8) / n, 8 + ((i % 5) - 2) * 0.05, giro + i, sx, sy, sz]);

/** O corpo atravessa em x a `v` u/s, com as patas em `patas`; depois fica parado. */
function atravessa(l: LoteTerra, v: number, o: { s?: TerraSolta; patas?: (x: number) => QuemPisa['patas']; solta?: number; espera?: number; altura?: (x: number, z: number) => number; dt?: number; porte?: number } = {}) {
  const s = o.s ?? new TerraSolta(), antes = l.matrizes.slice(), dt = o.dt ?? DT, mundo = { ...CHAO, altura: o.altura ?? CHAO.altura }, estalos: { x: number; z: number }[] = [];
  let pico = 0, alto = 0;
  if (!o.s) s.entrar(l, 0, 0, () => {});
  const passo = (x: number, patas?: QuemPisa['patas']): void => {
    s.passo(dt, [{ id: 0, x, z: 8, noChao: true, patas, porte: o.porte }], o.solta ?? 1, null, mundo);
    estalos.push(...s.estalos.map((q) => ({ ...q })));
    pico = Math.max(pico, s.movendo);
    for (let k = 0; k < s.movendo; k++) alto = Math.max(alto, s.matrizes[k * 16 + 13] - mundo.altura(s.matrizes[k * 16 + 12], s.matrizes[k * 16 + 14]));
  };
  for (let x = 3; x < 13; x += v * dt) passo(x, o.patas?.(x));
  for (let t = 0; t < (o.espera ?? 4); t += dt) passo(13);
  const andou = Array.from({ length: l.matrizes.length / 16 }, (_, i) => ({ i, dx: em(l, i).x - antes[i * 16 + 12], dz: em(l, i).z - antes[i * 16 + 14] })).filter((d) => Math.hypot(d.dx, d.dz) > 0.005);
  return { s, antes, andou, estalos, pico, alto };
}
const MIUDA: [number, number, number] = [0.03, 0.02, 0.025], PEDRA: [number, number, number] = [0.085, 0.05, 0.07], FIRME: [number, number, number] = [0.25, 0.15, 0.2];
const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

describe('a pedra na terra', () => {
  it('a pequena rola para a frente e para em menos de 2 u; a firme não sai do lugar', () => {
    const l = lote([...fileira(PEDRA_FIRME, 20, FIRME), ...fileira(PEDRA_SOLTA, 40, PEDRA)]), { s, andou, antes, alto } = atravessa(l, 5.5);
    expect(l.matrizes.subarray(0, 20 * 16)).toEqual(antes.subarray(0, 20 * 16));
    expect(andou.length).toBeGreaterThan(30);
    expect(media(andou.map((d) => d.dx))).toBeGreaterThan(0.15);
    expect(Math.max(...andou.map((d) => Math.hypot(d.dx, d.dz)))).toBeLessThan(2.5);
    expect(s.movendo).toBe(0);
    // Ela rola: não voa.
    expect(alto).toBeLessThan(0.25);
  });

  it('o cascalho se espalha para os lados, mais na corrida que no passo', () => {
    const conta = (v: number) => { const r = atravessa(lote(fileira(PEDRA_SOLTA, 100, MIUDA)), v); return { n: r.andou.length, longe: media(r.andou.map((d) => Math.hypot(d.dx, d.dz))) }; };
    const passo = conta(1.4), corrida = conta(5.5);
    expect(passo.n).toBeGreaterThan(10);
    expect(corrida.n).toBeGreaterThan(1.5 * passo.n);
    expect(corrida.longe).toBeGreaterThan(1.5 * passo.longe);
    expect(passo.longe).toBeGreaterThan(0.01);
  });

  it('para deitada na encosta, do mesmo tamanho e com o pé no chão, e não sai mais dali', () => {
    const altura = (x: number, z: number): number => 0.3 * x - 0.1 * z, l = lote([...fileira(PEDRA_SOLTA, 40, PEDRA), ...fileira(GRAVETO, 20, [0.2, 0.01, 0.01])], altura), { s, andou, antes } = atravessa(l, 5.5, { altura });
    expect(andou.length).toBeGreaterThan(25);
    for (const { i } of andou) {
      const q = em(l, i), t = tam(l, i), o = i * 16;
      expect(t[0]).toBeCloseTo(Math.hypot(...antes.subarray(o, o + 3)), 4);
      expect(t[1]).toBeCloseTo(Math.hypot(...antes.subarray(o + 4, o + 7)), 4);
      expect(q.y - altura(q.x, q.z)).toBeCloseTo(-PE_DA_PECA * t[1], 2);
      // O para cima dela é a normal da encosta.
      const n = Math.hypot(0.3, 1, 0.1);
      expect((l.matrizes[o + 4] * -0.3 + l.matrizes[o + 5] + l.matrizes[o + 6] * 0.1) / t[1] / n).toBeCloseTo(1, 3);
    }
    const parada = l.matrizes.slice();
    for (let i = 0; i < 120; i++) s.passo(DT, [{ id: 0, x: 13, z: 8, noChao: true }], 1, null, { ...CHAO, altura });
    expect(l.matrizes).toEqual(parada);
  });

  it('a pedra rola sem salto entre dois quadros, até voltar ao lote', () => {
    const l = lote([[PEDRA_SOLTA, 8, 8.03, 0.4, ...PEDRA]]), s = new TerraSolta();
    s.entrar(l, 0, 0, () => {});
    let ultima: number[] | null = null, pior = 0, quadros = 0;
    for (let k = 0, x = 7; k < 240; k++, x = Math.min(9, x + 4 * DT)) {
      s.passo(DT, [{ id: 0, x, z: 8, noChao: true }], 1, null, CHAO);
      const m = Array.from(s.movendo ? s.matrizes.subarray(0, 16) : l.matrizes.subarray(0, 16));
      if (ultima) for (const c of [0, 4, 8]) pior = Math.max(pior, Math.hypot(m[c] - ultima[c], m[c + 1] - ultima[c + 1], m[c + 2] - ultima[c + 2]) / PEDRA[c / 4]);
      if (s.movendo) quadros++;
      ultima = m;
    }
    expect(quadros).toBeGreaterThan(15);
    expect(pior).toBeLessThan(0.9);
  });

  it('no ar, na neve e no teleporte ninguém a toca; na terra encharcada ela anda menos', () => {
    const l = lote(fileira(PEDRA_SOLTA, 60, MIUDA)), parada = l.matrizes.slice(), s = new TerraSolta();
    s.entrar(l, 0, 0, () => {});
    for (let x = 3; x < 13; x += 5 * DT) s.passo(DT, [{ id: 0, x, z: 8, noChao: false }], 1, null, CHAO);
    for (let x = 3; x < 13; x += 5 * DT) s.passo(DT, [{ id: 1, x, z: 8, noChao: true }], 0, null, CHAO);
    for (const x of [3, 13, 3, 13]) s.passo(DT, [{ id: 2, x, z: 8, noChao: true }], 1, null, CHAO);
    expect(l.matrizes).toEqual(parada);
    const longe = (solta: number): number => media(atravessa(lote(fileira(PEDRA_SOLTA, 100, MIUDA)), 5.5, { solta }).andou.map((d) => Math.hypot(d.dx, d.dz)));
    expect(longe(0.2)).toBeLessThan(0.7 * longe(1));
  });

  it('a força é a do corpo, não a da tela: a 30, 60 e 120 quadros o cascalho vai parecido', () => {
    const longe = [1 / 30, 1 / 60, 1 / 120].map((dt) => media(atravessa(lote(fileira(PEDRA_SOLTA, 100, MIUDA)), 4, { dt }).andou.map((d) => Math.hypot(d.dx, d.dz))));
    expect(Math.max(...longe) / Math.min(...longe)).toBeLessThan(1.35);
  });

  it('a força é a do porte: o bisão joga mais e mais longe que o lobo, e a cobra e a bola, menos', () => {
    const [cobra, lobo, bisao] = [0.4, 1, 1.7].map((porte) => atravessa(lote(Array.from({ length: 300 }, (_, i): Peca => [PEDRA_SOLTA, 4 + i * 0.027, 8 + ((i * 7) % 13 - 6) * 0.08, i, ...MIUDA])), 4, { porte }).andou);
    const longe = (a: typeof lobo): number => media(a.map((d) => Math.hypot(d.dx, d.dz)));
    expect(cobra.length).toBeGreaterThan(5);
    expect(lobo.length).toBeGreaterThan(1.3 * cobra.length);
    expect(bisao.length).toBeGreaterThan(1.1 * lobo.length);
    expect(longe(lobo)).toBeGreaterThan(1.3 * longe(cobra));
    expect(longe(bisao)).toBeGreaterThan(1.15 * longe(lobo));
  });

  it('mexe nos dois lados da divisa de chunk, no mesmo passo', () => {
    for (const ao of ['x', 'z'] as const) {
      const borda = (de: number): Peca[] => Array.from({ length: 60 }, (_, i) => { const a = 1 + i * 0.23, b = de + 0.02 + (i % 5) * 0.03; return [PEDRA_SOLTA, ao === 'x' ? a : b, ao === 'x' ? b : a, i, ...MIUDA]; });
      const la = lote(borda(16)), ca = lote(borda(15.8)), antes = [la.matrizes.slice(), ca.matrizes.slice()], s = new TerraSolta();
      s.entrar(ca, 0, 0, () => {});
      s.entrar(la, ao === 'x' ? 0 : 16, ao === 'x' ? 16 : 0, () => {});
      for (let a = 0.5; a < 15.5; a += 5 * DT) s.passo(DT, [{ id: 0, x: ao === 'x' ? a : 15.98, z: ao === 'x' ? 15.98 : a, noChao: true }], 1, null, CHAO);
      for (let k = 0; k < 200; k++) s.passo(DT, [], 1, null, CHAO);
      for (const [k, l] of [la, ca].entries()) expect(Array.from({ length: 60 }, (_, i) => i).filter((i) => l.matrizes[i * 16 + 12] !== antes[k][i * 16 + 12]).length, `${ao} ${k}`).toBeGreaterThan(15);
    }
  });

  it('a parada é a que rola sem as faces de baixo: nada aparece nem some em volta dela quando ela anda e para', () => {
    const triangulos = (f: 'parada' | 'rola'): string[] => { const { pedra, graveto, parte } = malhaSolta(f); return parte.flatMap((p, v) => (v % 3 ? [] : [[p, ...pedra.slice(v * 3, v * 3 + 9), ...graveto.slice(v * 3, v * 3 + 9)].join()])); };
    const rola = new Set(triangulos('rola')), parada = triangulos('parada');
    expect(parada.filter((t) => !rola.has(t))).toEqual([]);
    expect(parada.length).toBeGreaterThan(0.6 * rola.size);
  });

  it('dois corpos mexem cada um no seu rastro', () => {
    const l = lote([...fileira(PEDRA_SOLTA, 30, MIUDA), ...fileira(PEDRA_SOLTA, 30, MIUDA).map((p): Peca => [p[0], p[1], p[2] + 4, p[3], p[4], p[5], p[6]])]), antes = l.matrizes.slice(), s = new TerraSolta();
    s.entrar(l, 0, 0, () => {});
    for (let x = 3; x < 13; x += 5 * DT) s.passo(DT, [{ id: 0, x, z: 8, noChao: true }, { id: 7, x: 16 - x, z: 12, noChao: true }], 1, null, CHAO);
    for (let k = 0; k < 200; k++) s.passo(DT, [], 1, null, CHAO);
    const n = (de: number): number => Array.from({ length: 30 }, (_, i) => de + i).filter((i) => Math.hypot(em(l, i).x - antes[i * 16 + 12], em(l, i).z - antes[i * 16 + 14]) > 0.005).length;
    expect(n(0)).toBeGreaterThan(8);
    expect(n(30)).toBeGreaterThan(8);
  });
});

describe('o graveto', () => {
  const GROSSO: [number, number, number] = [0.3, 0.017, 0.017], FINO: [number, number, number] = [0.2, 0.0095, 0.0095];
  /** Uma pata cai bem no meio de cada um. */
  const noMeio = (x: number): QuemPisa['patas'] => (Math.abs(x - 8) < 0.05 ? [{ x: 8, z: 8 }] : []);

  it('o grosso parte em dois sob a pata, com um estalo só, e os pedaços ficam, somando o comprimento dele', () => {
    const l = lote([[GRAVETO, 8, 8, 1.2, ...GROSSO]]), { s, estalos } = atravessa(l, 1.5, { patas: noMeio });
    expect(estalos.length).toBe(1);
    expect(Math.hypot(estalos[0].x - 8, estalos[0].z - 8)).toBeLessThan(0.12);
    expect(s.movendo).toBe(0);
    const [a, b] = [tam(l, 0), tam(l, 1)];
    expect(a[0] + b[0]).toBeCloseTo(GROSSO[0], 4);
    expect(Math.min(a[0], b[0])).toBeGreaterThan(0.05);
    expect(b[2]).toBeCloseTo(GROSSO[2], 5);
    expect(Math.hypot(em(l, 0).x - em(l, 1).x, em(l, 0).z - em(l, 1).z)).toBeGreaterThan(0.2);
    // Os pedaços não partem de novo.
    expect(atravessa(l, 1.5, { s, patas: (x) => [{ x, z: 8 }, em(l, 0), em(l, 1)] }).estalos).toEqual([]);
  });

  it('sem a pata em cima ele fica inteiro e parado; o leve nunca parte, e a pata o empurra', () => {
    const l = lote([[GRAVETO, 8, 8, 1.2, ...GROSSO]]), { andou, estalos } = atravessa(l, 1.5, { patas: () => [{ x: 8, z: 8.4 }] });
    expect([andou, estalos]).toEqual([[], []]);
    const leve = atravessa(lote(fileira(GRAVETO, 40, FINO)), 4, { patas: (x) => [{ x, z: 8 }] });
    expect(leve.estalos).toEqual([]);
    expect(leve.andou.length).toBeGreaterThan(25);
  });

  it('o corpo leve não parte o graveto grosso; o lobo e o bisão partem', () => {
    expect([0.4, 1, 1.7].map((porte) => atravessa(lote([[GRAVETO, 8, 8, 1.2, ...GROSSO]]), 1.5, { patas: noMeio, porte }).estalos.length)).toEqual([0, 1, 1]);
  });

  it('a pata de trás do bisão parte o que pisa, longe do meio do corpo', () => {
    const atras = (x: number): { x: number; z: number }[] => (Math.abs(x - 8.85) < 0.03 ? [{ x: 8, z: 8 }] : []);
    expect(atravessa(lote([[GRAVETO, 8, 8, 1.2, ...GROSSO]]), 1.2, { patas: atras, porte: 1.7 }).estalos.length).toBe(1);
  });

  it('o bicho sem patas à vista também parte alguns', () => {
    const l = lote(fileira(GRAVETO, 40, GROSSO)), n = atravessa(l, 4).estalos.length;
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(40);
  });
});

describe('o que fica', () => {
  it('mexidas de novo entre uma ida e outra, o lote refeito as traz de onde estão agora, e não de onde estavam antes', () => {
    const pecas = fileira(PEDRA_SOLTA, 40, PEDRA), a = lote(pecas), { s } = atravessa(a, 5.5);
    s.sair(a, 0, 0);
    const b = lote(pecas);
    s.entrar(b, 0, 0, () => {});
    atravessa(b, 5.5, { s, espera: 0 });
    // A cratera refaz o chunk com peças ainda andando: o novo entra como o velho está, e espera por ele.
    const c = lote(pecas), perdido = lote(pecas);
    s.entrar(c, 0, 0, () => {});
    s.entrar(perdido, 0, 0, () => {});
    const paradas = Array.from({ length: 40 }, (_, i) => i).filter((i) => tam(b, i)[0] > 0);
    expect(s.movendo).toBeGreaterThan(0);
    for (const i of paradas) expect(em(c, i)).toEqual(em(b, i));
    // A que ainda anda espera à vista, onde estava.
    for (let i = 0; i < 40; i++) expect(tam(c, i)[0]).toBeGreaterThan(0);
    for (let x = 3; x < 13; x += 5.5 * DT) s.passo(DT, [{ id: 3, x, z: 8, noChao: true }], 1, null, CHAO);
    // Outra cratera antes da troca: o refeito que não chegou à tela se perde, e nada salta de volta nem aparece em dobro.
    const antes = b.matrizes.slice();
    s.sair(perdido, 0, 0);
    expect(b.matrizes).toEqual(antes);
    s.sair(b, 0, 0);
    expect(b.matrizes).not.toEqual(a.matrizes);
    expect(c.matrizes).toEqual(b.matrizes);
    s.sair(c, 0, 0);
    const d = lote(pecas);
    s.entrar(d, 0, 0, () => {});
    expect(d.matrizes).toEqual(b.matrizes);
  });

  it('se o chão mudou enquanto isso, as que tinham saído do lugar voltam ao chão de agora, deitadas nele', () => {
    const pecas: Peca[] = [...fileira(PEDRA_SOLTA, 40, PEDRA), [GRAVETO, 8, 8, 1.2, 0.3, 0.017, 0.017]], a = lote(pecas), { s } = atravessa(a, 5.5, { patas: (x) => (Math.abs(x - 8) < 0.06 ? [{ x: 8, z: 8 }] : []) });
    s.sair(a, 0, 0);
    const fundo = (x: number, z: number): number => -0.8 + 0.1 * x + 0.05 * z, b = lote(pecas, fundo), mudou = new Set<number>();
    s.entrar(b, 0, 0, (i) => mudou.add(i));
    // Fora da janela não se sabe do buraco: esperam.
    s.passo(DT, [], 1, null, { ...CHAO, altura: () => 99, dentro: () => false });
    for (let i = 0; i < 42; i++) expect(em(b, i).y).toBeLessThan(1);
    mudou.clear();
    s.passo(DT, [], 1, null, { ...CHAO, altura: fundo });
    expect(mudou.size).toBeGreaterThan(20);
    for (let i = 0; i < 42; i++) {
      const p = em(b, i), t = tam(b, i);
      expect(p.y).toBeCloseTo(fundo(p.x, p.z) - PE_DA_PECA * t[1], 4);
      expect(t[0]).toBeCloseTo(i < 40 ? PEDRA[0] : tam(a, i)[0], 4);
      expect(-b.matrizes[i * 16 + 4] / b.matrizes[i * 16 + 5]).toBeCloseTo(0.1, 3);
    }
    mudou.clear();
    s.passo(DT, [], 1, null, { ...CHAO, altura: fundo });
    expect(mudou.size).toBe(0);
  });

  it('o chunk que sai e volta traz as peças onde elas pararam, e o graveto partido segue partido', () => {
    const pecas: Peca[] = [...fileira(PEDRA_SOLTA, 40, PEDRA), [GRAVETO, 8, 8, 1.2, 0.3, 0.017, 0.017]], l = lote(pecas), { s } = atravessa(l, 5.5, { patas: (x) => (Math.abs(x - 8) < 0.06 ? [{ x: 8, z: 8 }] : []) });
    expect(tam(l, 41)[0]).toBeGreaterThan(0);
    s.sair(l, 0, 0);
    const novo = lote(pecas);
    s.entrar(novo, 0, 0, () => {});
    expect(novo.matrizes).toEqual(l.matrizes);
    // E de novo, sem que ninguém a toque entre uma ida e outra.
    s.sair(novo, 0, 0);
    const outro = lote(pecas);
    s.entrar(outro, 0, 0, () => {});
    expect(outro.matrizes).toEqual(l.matrizes);
  });

  it('o lote refeito assume como o velho ficou, mesmo com peça ainda andando', () => {
    const pecas = fileira(PEDRA_SOLTA, 40, PEDRA), l = lote(pecas), s = new TerraSolta(), refeito = lote(pecas);
    s.entrar(l, 0, 0, () => {});
    s.entrar(refeito, 0, 0, () => {});
    for (let x = 3; x < 10; x += 5.5 * DT) s.passo(DT, [{ id: 0, x, z: 8, noChao: true }], 1, null, CHAO);
    expect(s.movendo).toBeGreaterThan(0);
    s.sair(l, 0, 0);
    expect(s.movendo).toBe(0);
    expect(refeito.matrizes).toEqual(l.matrizes);
  });

  it('sem vaga, a peça espera no lote: nenhuma some', () => {
    const l = lote(Array.from({ length: 900 }, (_, i): Peca => [PEDRA_SOLTA, 7 + (i % 60) * 0.03, 7.9 + Math.floor(i / 60) * 0.013, i, ...MIUDA])), { pico } = atravessa(l, 6);
    expect(pico).toBe(MAX_MOVENDO);
    for (let i = 0; i < 900; i++) expect(tam(l, i)[0]).toBeCloseTo(MIUDA[0], 4);
  });
});

describe('o vento e o pulo', () => {
  const vento = (o: Partial<VentoDoQuadro>): VentoDoQuadro => ({ bandas: new Float32Array(64), base: 0, dirX: 1, dirZ: 0, sopro: new Float32Array(8), ...o } as VentoDoQuadro);

  it('a onda do pulo joga o miúdo perto dela para fora; a pedra pequena e a longe ficam', () => {
    const roda = (r: number, t: [number, number, number]): Peca[] => Array.from({ length: 40 }, (_, i) => [PEDRA_SOLTA, 8 + r * Math.cos(i * 0.157), 8 + r * Math.sin(i * 0.157), i, ...t]);
    const l = lote([...roda(0.5, MIUDA), ...roda(3, MIUDA), ...roda(0.6, PEDRA)]), antes = l.matrizes.slice(), s = new TerraSolta();
    s.entrar(l, 0, 0, () => {});
    for (let k = 0; k < 240; k++) s.passo(DT, [], 1, vento({ sopro: Float32Array.of(8, 8, 8, 8, k * DT, k < 60 ? 1 : 0, 5.5, 0) }), CHAO);
    const fora = (i: number): number => Math.hypot(em(l, i).x - 8, em(l, i).z - 8) - Math.hypot(antes[i * 16 + 12] - 8, antes[i * 16 + 14] - 8), de = (a: number): number[] => Array.from({ length: 40 }, (_, i) => fora(a + i));
    expect(de(0).filter((d) => d > 0.02).length).toBeGreaterThan(10);
    expect(Math.min(...de(0))).toBeGreaterThan(-0.01);
    expect(de(40).concat(de(80)).every((d) => Math.abs(d) < 1e-4)).toBe(true);
  });

  const FINO: [number, number, number] = [0.25, 0.011, 0.011], GROSSO: [number, number, number] = [0.35, 0.02, 0.02], CAPIM = GALHO_NO_CAPIM + 0.1;
  const roda = (oque: number, r: number, t: [number, number, number]): Peca[] => Array.from({ length: 40 }, (_, i) => [oque, 8 + r * Math.cos(i * 0.157), 8 + r * Math.sin(i * 0.157), i, ...t]);
  /** Quanto cada peça andou num sopro no meio da roda, ou numa rajada sem trégua em volta de quem está parado no meio. */
  const andam = (l: LoteTerra, como: 'sopro' | 'rajada'): number[] => {
    const antes = l.matrizes.slice(), s = new TerraSolta();
    s.entrar(l, 0, 0, () => {});
    const quem = como === 'rajada' ? [{ id: 0, x: 8, z: 8, noChao: true }] : [];
    for (let k = 0; k < 360; k++) s.passo(DT, quem, 1, vento(como === 'sopro' ? { sopro: Float32Array.of(8, 8, 8, 8, k * DT, k < 60 ? 1 : 0, 5.5, 0) } : k < 240 ? { bandas: RAJADA } : {}), CHAO);
    expect(s.movendo).toBe(0);
    return Array.from({ length: l.matrizes.length / 16 }, (_, i) => Math.hypot(em(l, i).x - antes[i * 16 + 12], em(l, i).z - antes[i * 16 + 14]));
  };
  /** Uma faixa de vento cheia por cima do lugar. */
  const RAJADA = new Float32Array(64);
  RAJADA.set([0, 1, 1e-6, 0]);

  it('a presa não sai do lugar com passo, sopro nem rajada, nem parte sob a pata', () => {
    const pecas = (): LoteTerra => lote([...roda(PEDRA_FIRME, 0.5, MIUDA), ...roda(GRAVETO_PRESO, 0.5, FINO), ...roda(GRAVETO_PRESO, 0.7, GROSSO)]);
    expect(Math.max(...andam(pecas(), 'sopro'), ...andam(pecas(), 'rajada'))).toBe(0);
    const { andou, estalos } = atravessa(pecas(), 6, { patas: (x) => [{ x, z: 8 }, { x, z: 8.1 }] });
    expect([andou.length, estalos.length]).toEqual([0, 0]);
  });

  it('o passo não empurra nem parte o galho do capim; o sopro o leva, e ele para à mesma altura sobre o chão', () => {
    const pecas = (): LoteTerra => lote([...roda(CAPIM, 0.6, FINO), ...roda(CAPIM, 0.6, GROSSO)]);
    const { andou, estalos } = atravessa(pecas(), 6, { patas: (x) => [{ x, z: 8 }] });
    expect([andou.length, estalos.length]).toEqual([0, 0]);
    const l = pecas(), longe = andam(l, 'sopro');
    expect(longe.filter((d) => d > 0.02).length).toBeGreaterThan(25);
    for (let i = 0; i < 80; i++) expect(em(l, i).y).toBeCloseTo(0.1 - PE_DA_PECA * tam(l, i)[1], 3);
  });

  it('o galho do capim que o sopro leva para a terra nua para pousado nela, e fica assim quando o chunk volta', () => {
    // A terra nua começa meio metro adiante do sopro.
    const mundo = { ...CHAO, capim: (x: number): number => Math.min(1, Math.max(0, (8.8 - x) / 0.2)) }, pecas = roda(CAPIM, 0.6, FINO), a = lote(pecas), b = lote(pecas), s = new TerraSolta();
    s.entrar(a, 0, 0, () => {});
    for (let k = 0; k < 360; k++) s.passo(DT, [], 1, vento({ sopro: Float32Array.of(8, 8, 8, 8, k * DT, k < 60 ? 1 : 0, 5.5, 0) }), mundo);
    const confere = (l: LoteTerra): number => {
      let naTerra = 0;
      for (let i = 0; i < 40; i++) {
        const { x, y } = em(l, i), sobre = 0.1 * mundo.capim(x);
        expect(y).toBeCloseTo(sobre - PE_DA_PECA * tam(l, i)[1], 2);
        // O desenho desce o galho pelo número dele: na terra, nada a descer. O passo segue sem empurrá-lo.
        expect(sobreOChao(l.dados[i * DADOS_DA_PECA])).toBeCloseTo(sobre, 2);
        expect(l.dados[i * DADOS_DA_PECA]).toBeGreaterThanOrEqual(GALHO_NO_CAPIM);
        if (sobre === 0) naTerra++;
      }
      return naTerra;
    };
    const naTerra = confere(a);
    expect(naTerra).toBeGreaterThan(4);
    s.sair(a, 0, 0);
    const mudadas = new Set<number>();
    s.entrar(b, 0, 0, (i) => mudadas.add(i));
    s.passo(DT, [], 1, null, mundo);
    expect(confere(b)).toBe(naTerra);
    for (let i = 0; i < 40; i++) if (em(b, i).x > 8.8) expect(mudadas.has(i)).toBe(true);
  });

  /** Os galhos levados pelo sopro para onde o capim é `ralo`, e o sistema que os levou. */
  const noRalo = (ralo: number) => {
    const pecas = roda(CAPIM, 0.6, FINO), l = lote(pecas), s = new TerraSolta(), mundo = { ...CHAO, capim: () => ralo }, lotes = () => lote(pecas);
    s.entrar(l, 0, 0, () => {});
    return { l, s, mundo, lotes };
  };
  const sopro = (k: number): VentoDoQuadro => vento({ sopro: Float32Array.of(8, 8, 8, 8, k * DT, k < 60 ? 1 : 0, 5.5, 0) });
  const alturas = (l: LoteTerra): number[] => Array.from({ length: 40 }, (_, i) => sobreOChao(l.dados[i * DADOS_DA_PECA]));

  it('no voo o número do galho já diz a altura dali: senão o desenho o afundaria na terra molhada', () => {
    const { s, mundo } = noRalo(0);
    let voaram = 0;
    for (let k = 0; k < 360; k++) {
      s.passo(DT, [], 1, sopro(k), mundo);
      for (let j = 0; j < s.movendo; j++, voaram++) expect(sobreOChao(s.dados[j * DADOS_DA_PECA])).toBeCloseTo(0, 5);
    }
    expect(voaram).toBeGreaterThan(20);
  });

  it('o capim ralo rebaixa o galho uma vez só: o chunk refeito, que espera e assume, o põe na mesma altura, e no capim cheio ele volta à de nascença', () => {
    const { l, s, mundo, lotes } = noRalo(0.5), espera = lotes();
    for (let k = 0; k < 360; k++) s.passo(DT, [], 1, sopro(k), mundo);
    const ficou = alturas(l), mexidos = ficou.flatMap((h, i) => (h < 0.09 ? [i] : []));
    expect(mexidos.length).toBeGreaterThan(15);
    for (const i of mexidos) expect(ficou[i]).toBeCloseTo(0.05, 4);
    const avisou = new Set<number>();
    s.entrar(espera, 0, 0, (i) => avisou.add(i));
    avisou.clear();
    s.passo(DT, [], 1, null, mundo);
    for (const i of mexidos) expect(avisou.has(i)).toBe(true);
    expect(alturas(espera)).toEqual(ficou);
    s.sair(l, 0, 0);
    s.passo(DT, [], 1, null, mundo);
    expect(alturas(espera)).toEqual(ficou);
    for (const i of mexidos) expect(em(espera, i).y).toBeCloseTo(0.05 - PE_DA_PECA * tam(espera, i)[1], 3);
    for (let n = 0; n < 6; n++) for (let k = 0; k < 360; k++) s.passo(DT, [], 1, sopro(k), CHAO);
    const cheio = alturas(espera).filter((h) => Math.abs(h - 0.1) < 1e-4).length;
    expect(cheio).toBeGreaterThan(40 - mexidos.length + 5);
  });

  it('no sopro cada uma vai pelo peso: o graveto fino mais longe, o galho grosso perto, a pedrinha pouco e só junto dele', () => {
    const quanto = (oque: number, r: number, t: [number, number, number]): number => media(andam(lote(roda(oque, r, t)), 'sopro').slice(0, 40));
    for (const oque of [GRAVETO, CAPIM]) {
      expect(quanto(oque, 0.6, FINO)).toBeGreaterThan(1.3 * quanto(oque, 0.6, GROSSO));
      expect(quanto(oque, 1.6, GROSSO)).toBeGreaterThan(0.005);
    }
    expect(quanto(GRAVETO, 0.6, GROSSO)).toBeGreaterThan(1.3 * quanto(PEDRA_SOLTA, 0.6, MIUDA));
    expect(quanto(PEDRA_SOLTA, 0.3, MIUDA)).toBeGreaterThan(0.01);
    expect(quanto(PEDRA_SOLTA, 1.6, MIUDA)).toBe(0);
  });

  it('a rajada do clima só mexe o graveto fino, e mal: o galho grosso e a pedra ficam', () => {
    const fino = andam(lote([1, 2, 3, 4, 5].flatMap((r) => [...roda(GRAVETO, r, FINO), ...roda(CAPIM, r + 0.5, FINO)])), 'rajada');
    expect(fino.filter((d) => d > 0.005).length).toBeGreaterThan(5);
    expect(media(fino.filter((d) => d > 0.005))).toBeLessThan(0.1);
    expect(Math.max(...fino)).toBeLessThan(0.2);
    expect(Math.max(...andam(lote([1, 2, 3, 4, 5].flatMap((r) => [...roda(GRAVETO, r, GROSSO), ...roda(CAPIM, r + 0.5, GROSSO), ...roda(PEDRA_SOLTA, r, MIUDA)])), 'rajada'))).toBe(0);
  });

  it('o galho do capim que já saiu do lugar volta ao chão de agora na altura dele', () => {
    const pecas = roda(CAPIM, 0.6, FINO), a = lote(pecas), s = new TerraSolta(), b = lote(pecas);
    s.entrar(a, 0, 0, () => {});
    for (let k = 0; k < 360; k++) s.passo(DT, [], 1, vento({ sopro: Float32Array.of(8, 8, 8, 8, k * DT, k < 60 ? 1 : 0, 5.5, 0) }), CHAO);
    s.sair(a, 0, 0);
    s.entrar(b, 0, 0, () => {});
    s.passo(DT, [], 1, null, { ...CHAO, altura: () => -0.5 });
    const mexidos = Array.from({ length: 40 }, (_, i) => i).filter((i) => em(b, i).y < 0);
    expect(mexidos.length).toBeGreaterThan(15);
    for (const i of mexidos) expect(em(b, i).y).toBeCloseTo(-0.5 + 0.1 - PE_DA_PECA * tam(b, i)[1], 4);
  });
});

describe('o lote do mundo', () => {
  // Semente, chunk com trilha larga ou clareira.
  it.each([[42, -8, -3], [42, 3, -1], [7, -1, 1], [7, -2, 3]] as const)('semente %i, chunk (%i, %i): a corrida mexe em parte das peças, nenhuma some e nenhuma presa anda', (semente, cx, cz) => {
    const l = deUmaVez(terraDoChunkAosPoucos(cx, cz, semente, undefined, () => true))!, antes = l.matrizes.slice(), s = new TerraSolta(), x0 = cx * 16, z0 = cz * 16, n = l.dados.length / DADOS_DA_PECA;
    expect(n).toBeGreaterThan(20);
    s.entrar(l, x0, z0, () => {});
    for (let z = 1; z < 16; z += 2) for (let x = 0; x < 16; x += 5 * DT) s.passo(DT, [{ id: z, x: x0 + x, z: z0 + z, noChao: true }], 1, null, CHAO);
    for (let k = 0; k < 200; k++) s.passo(DT, [], 1, null, CHAO);
    let andou = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 16, mudou = Math.hypot(l.matrizes[o + 12] - antes[o + 12], l.matrizes[o + 14] - antes[o + 14]) > 0.005;
      if (presaAoChao(l.dados[i * DADOS_DA_PECA])) expect(mudou).toBe(false);
      if (antes[o] || antes[o + 2]) expect(tam(l, i)[0]).toBeGreaterThan(0);
      if (mudou) andou++;
    }
    expect(s.movendo).toBe(0);
    expect(andou).toBeGreaterThan(1);
    expect(andou).toBeLessThan(0.3 * n);
  });
});
