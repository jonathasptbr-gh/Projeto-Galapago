import { describe, expect, it } from 'vitest';
import {
  AnelDoPulo, LINHAS_ANEL, MAX_ANEIS, MAX_LINHAS_ANEL, PECAS_ANEL, anguloDoRolo, bordaDoAnel, caminhoDaPeca, type QuadroAnel,
} from '../src/sim/anel_pulo';
import { PONTOS_VEU, type LeChao } from '../src/sim/ar_vento';
import { SOPRO_VELOCIDADE, foraDaLinha } from '../src/sim/sopro';
import dados from '../../dados/vento_visivel.json';

const A = dados.anel_pulo;
const O = { x: 0, y: 0, z: 0 };
const CAMPO = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0 };
type Ponto = { x: number; y: number; z: number };

/** Roda `s` segundos a 60 fps; `pulos` = [quando (s), linha do bote ax, az, bx, bz]. `ver` a cada quadro. */
function rodar(
  s: number, pulos: number[][], ver: (a: AnelDoPulo, t: number, linhas: Ponto[][], alfas: number[], pecas: Ponto[], alfa: number[][]) => void,
  o: { altura?: (x: number, z: number) => number | null; chao?: LeChao; semente?: number } = {},
): AnelDoPulo {
  const altura = o.altura ?? ((): number => 0);
  const a = new AnelDoPulo(o.semente);
  const nL = MAX_LINHAS_ANEL * PONTOS_VEU, nP = MAX_ANEIS * PECAS_ANEL;
  const pos = new Float32Array(nL * 3), outro = pos.slice(), fita = new Float32Array(nL * 4);
  const pP = new Float32Array(nP * 3), cP = new Float32Array(nP * 4), fP = new Float32Array(nP * 3);
  for (let i = 0; i < s * 60; i++) {
    const t = i / 60;
    const p = [...pulos].reverse().find((q) => q[0] <= t);
    const sopro = p ? [p[1], p[2], p[3], p[4], t - p[0], 2.2, 5.5, 0] : new Array<number>(8).fill(0);
    const q: QuadroAnel = { dt: 1 / 60, sopro, peca: () => ({ grama: false, cor: [1, 0, 0] }) };
    a.atualizar(q, o.chao ?? ((x, z) => ({ ...CAMPO, y: altura(x, z) ?? 0 })), altura);
    const n = a.preencherLinhas(O, pos, outro, fita), m = a.preencherPecas(O, pP, cP, fP);
    expect([...pos.subarray(0, n * PONTOS_VEU * 3), ...fita.subarray(0, n * PONTOS_VEU * 4), ...pP.subarray(0, m * 3)].every(Number.isFinite)).toBe(true);
    const le = (b: Float32Array, k: number): Ponto => ({ x: b[k * 3], y: b[k * 3 + 1], z: b[k * 3 + 2] });
    ver(a, t,
      Array.from({ length: n }, (_v, l) => Array.from({ length: PONTOS_VEU }, (_w, j) => le(pos, l * PONTOS_VEU + j))),
      Array.from({ length: n }, (_v, l) => Math.max(...Array.from({ length: PONTOS_VEU }, (_w, j) => fita[(l * PONTOS_VEU + j) * 4 + 1]))),
      Array.from({ length: m }, (_v, k) => le(pP, k)),
      Array.from({ length: n }, (_v, l) => Array.from({ length: PONTOS_VEU }, (_w, j) => fita[(l * PONTOS_VEU + j) * 4 + 1])));
  }
  return a;
}
const PULO = [0, -1, 0, 1, 0];
/** Distância (m) à linha do bote. */
const longe = (p: Ponto, s: number[]): number => foraDaLinha([s[1], s[2], s[3], s[4]], 0, p.x, p.z).r;
const cruza = (a: Ponto[], b: Ponto[]): boolean => {
  const l = (p: Ponto, q: Ponto, r: Ponto): number => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    if (l(a[i - 1], a[i], b[j - 1]) * l(a[i - 1], a[i], b[j]) < -1e-12 && l(b[j - 1], b[j], a[i - 1]) * l(b[j - 1], b[j], a[i]) < -1e-12) return true;
  }
  return false;
};

describe('R22 — as linhas do pulo saem num anel', () => {
  it('nascem afastadas do corpo, para todos os lados, e nunca se cruzam', () => {
    for (const semente of [1, 2, 3, 4]) for (const pulo of [PULO, [0, 0, 0, 0, 0], [0, 2, 1, -1, 3]]) {
      let vistas = 0;
      const rumos = new Set<number>();
      rodar(2, [pulo], (_a, _t, linhas) => {
        vistas = Math.max(vistas, linhas.length);
        linhas.forEach((l, i) => {
          for (const p of l) expect(longe(p, pulo)).toBeGreaterThan(A.nasce * 0.6);
          const d = l[0], r = Math.atan2(d.z - (pulo[2] + pulo[4]) / 2, d.x - (pulo[1] + pulo[3]) / 2);
          rumos.add(Math.floor(((r + Math.PI) / (2 * Math.PI)) * 7.999));
          for (let j = i + 1; j < linhas.length; j++) expect(cruza(l, linhas[j])).toBe(false);
        });
      }, { semente });
      expect(vistas).toBe(LINHAS_ANEL);
      expect(rumos.size).toBeGreaterThanOrEqual(7);
    }
  });

  it('correm retas e rentes ao chão e se apagam antes da borda; nenhuma sobe nem volta', () => {
    for (const semente of [1, 2, 3, 4]) {
      // Pulo parado: a direção e a distância de cada ponto saem direto da origem.
      const PARADO = [0, 0, 0, 0, 0];
      let ultima = 0, pico = 0, antes: number[] = [];
      rodar(3, [PARADO], (_a, t, linhas, _f, _p, alfa) => {
        if (linhas.length) ultima = t;
        const cabecas = linhas.map((l) => longe(l[0], PARADO));
        if (antes.length === cabecas.length) cabecas.forEach((r, i) => expect(r).toBeGreaterThanOrEqual(antes[i] - 1e-5));
        antes = cabecas;
        linhas.forEach((l, i) => l.forEach((p, j) => {
          pico = Math.max(pico, alfa[i][j]);
          expect(p.y).toBeCloseTo(A.altura, 5);
          if (longe(p, PARADO) > bordaDoAnel(Math.atan2(p.z, p.x)) * A.some[1] + 1e-5) expect(alfa[i][j]).toBe(0);
        }));
      }, { semente });
      // Discretas, mas visíveis.
      expect(pico).toBeGreaterThan(0.2);
      expect(pico).toBeLessThan(0.5);
      expect(ultima).toBeGreaterThan(0.6);
      expect(ultima).toBeLessThan((A.borda * (1 + A.frente) * A.some[1]) / SOPRO_VELOCIDADE + A.rabo_s + A.atraso_s + 0.05);
    }
    // O rolo, agora só das folhas, segue parando antes do topo.
    expect(anguloDoRolo(99)).toBeLessThan(Math.PI);
  });

  it('entra e sai sem piscar, e é um pouco mais forte no rumo do pulo', () => {
    let antes: number[] = [];
    rodar(3, [PULO], (_a, _t, _l, alfas) => {
      if (alfas.length === antes.length) alfas.forEach((x, i) => expect(Math.abs(x - antes[i])).toBeLessThan(0.1));
      antes = alfas;
    });
    expect(bordaDoAnel(0)).toBeGreaterThan(bordaDoAnel(Math.PI) * 1.2);
  });

  it('no pulo seguinte as linhas velhas somem logo; os anéis não passam do teto', () => {
    const pulos = Array.from({ length: 12 }, (_v, i) => [i * 0.6, i, 0, i + 1, 0]);
    const a = rodar(8, pulos, (x, t, linhas) => {
      expect(x.vivos).toBeLessThanOrEqual(MAX_ANEIS);
      // Passado o esmaecer do velho, só o anel do último pulo tem linhas.
      if (t < 7 && (t % 0.6) > A.sucede_s + 0.02 && t > 0.6) expect(linhas.length).toBeLessThanOrEqual(LINHAS_ANEL);
    });
    expect(a.vivos).toBeGreaterThan(0);
    rodar(14, [PULO], (x, t) => {
      if (t > 11) expect(x.vivos).toBe(0);
    });
  });

  it('pulando sem parar, nenhuma peça some no ar de um quadro para outro', () => {
    let antes = 0;
    rodar(9, Array.from({ length: 15 }, (_v, i) => [i * 0.6, i, 0, i + 1, 0]), (_a, _t, _l, _f, pecas) => {
      expect(antes - pecas.length).toBeLessThan(8);
      antes = pecas.length;
    });
    expect(antes).toBeGreaterThan(PECAS_ANEL);
  });

  it('no meio de um sopro velho não nasce anel; o orçamento corta as peças', () => {
    const a = new AnelDoPulo(), quadro = (idade: number, orcamento: number): QuadroAnel => ({ dt: 1 / 60, sopro: [0, 0, 1, 0, idade, 2, 5, 0], orcamento, peca: () => ({ grama: true, cor: [1, 1, 1] }) });
    a.atualizar(quadro(1, 1), () => CAMPO, () => 0);
    expect(a.vivos).toBe(0);
    a.limpar();
    a.atualizar(quadro(0, 0.5), () => CAMPO, () => 0);
    for (let i = 1; i < 80; i++) a.atualizar(quadro(i / 60, 0.5), () => CAMPO, () => 0);
    expect(a.vivos).toBe(1);
    expect(a.pecas).toBe(PECAS_ANEL / 2);
  });

  it('na ladeira segue o chão; o paredão a para; no barranco ela não mergulha', () => {
    for (const k of [-0.4, 0.4]) rodar(1.8, [PULO], (_a, _t, linhas, alfas) => linhas.forEach((l, i) => {
      if (alfas[i] > 0.02) for (const p of l) expect(Math.abs(p.y - k * p.x - A.altura)).toBeLessThan(0.15);
    }), { altura: (x) => k * x });
    // Muro de 6 m em x = 2,4: nada aparece depois dele.
    rodar(1.8, [PULO], (_a, _t, linhas, alfas) => linhas.forEach((l, i) => {
      if (l.some((p) => p.x > 3)) expect(alfas[i]).toBeLessThan(0.45);
      if (l[PONTOS_VEU / 2].x > 3) expect(alfas[i]).toBeLessThan(0.02);
    }), { altura: (x) => (x > 2.4 ? 6 : 0) });
    rodar(1.8, [PULO], (_a, _t, linhas) => linhas.forEach((l) => l.forEach((p) => expect(p.y).toBeGreaterThan(-3))), { altura: (x) => (x > 2 ? -20 : 0) });
    // Fora da janela não há chão a ler.
    rodar(1.8, [PULO], () => {}, { altura: (x) => (x > 1.5 ? null : 0) });
  });
});

describe('R22 — as folhas do pulo', () => {
  const P = { de: 1, borda: 2.6, rolo: 0.5, solta: 0.6, peso: 0.7, fase: 1, queda: 1.5, giro: 0 };

  it('são empurradas baixas para fora, sobem só na borda, são soltas perto do topo e caem sozinhas perto dela', () => {
    const porPeca = new Map<number, Ponto[]>();
    rodar(5, [PULO], (_a, _t, _l, _f, pecas) => {
      if (pecas.length === PECAS_ANEL) pecas.forEach((p, i) => porPeca.set(i, [...(porPeca.get(i) ?? []), p]));
    });
    expect(porPeca.size).toBe(PECAS_ANEL);
    for (const l of porPeca.values()) {
      const alto = l.reduce((a, b) => (b.y > a.y ? b : a)), fim = l[l.length - 1], r = longe(alto, PULO);
      expect(alto.y).toBeGreaterThan(0.45);
      // Alta, só na borda; antes dela, rente ao chão.
      for (const p of l) if (longe(p, PULO) < A.borda * (1 - A.frente) * 0.8) expect(p.y).toBeLessThan(0.2);
      expect(r).toBeGreaterThan(A.borda * (1 - A.frente) * 0.85);
      // Pousa perto da borda, nunca de volta onde estava.
      expect(fim.y).toBeLessThan(0.35);
      expect(Math.abs(longe(fim, PULO) - r)).toBeLessThan(0.6);
      expect(Math.hypot(fim.x - l[0].x, fim.z - l[0].z)).toBeGreaterThan(0.25);
    }
  });

  it('solta, cai devagar no próprio peso, sem empurrão nem salto', () => {
    let antes = caminhoDaPeca(P, 0);
    for (let t = 0; t < 4; t += 1 / 60) {
      const c = caminhoDaPeca(P, t);
      expect(Math.hypot(c.fora - antes.fora, c.alto - antes.alto, c.lado - antes.lado)).toBeLessThan(0.08);
      if (antes.solta && t > 2.3) expect(c.alto).toBeLessThanOrEqual(antes.alto + 1e-9);
      if (antes.solta) expect((antes.alto - c.alto) * 60).toBeLessThan(P.peso + 0.01);
      antes = c;
    }
    expect(antes.solta).toBe(true);
  });

  it('no barranco, no muro e na ladeira: solta, ela só desce, nunca entra no chão e pousa nele', () => {
    for (const altura of [(x: number): number => (x > 2.6 ? -3 : 0), (x: number): number => (x > 2.4 ? 3 : 0), (x: number): number => 0.5 * x, (x: number): number => -0.5 * x]) {
      const antes = new Map<number, Ponto>();
      let sobe = 0, quantas = -1;
      rodar(9, [PULO], (_a, t, _l, _f, pecas) => {
        if (pecas.length !== quantas) antes.clear();
        quantas = pecas.length;
        pecas.forEach((p, i) => {
          const q = antes.get(i);
          // Aos 2,6 s o rolo já largou todas.
          if (q && t > 2.6) sobe = Math.max(sobe, p.y - q.y);
          if (q) expect(Math.abs(p.y - q.y)).toBeLessThan(0.2);
          expect(p.y).toBeGreaterThan(Math.min(altura(p.x - 0.7), altura(p.x), altura(p.x + 0.7)) - 0.25);
          antes.set(i, p);
        });
      }, { altura });
      expect(sobe).toBeLessThan(1e-3);
    }
  });

  it('na água, na neve e na terra nua não há o que levar', () => {
    for (const c of [{ ...CAMPO, agua: true }, { ...CAMPO, neve: 1 }, { ...CAMPO, campo: 0, terra: 1 }]) {
      rodar(2, [PULO], (a) => expect(a.pecas).toBe(0), { chao: () => c });
    }
  });
});
