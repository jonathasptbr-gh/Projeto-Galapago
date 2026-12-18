/**
 * B50e (operador, 2026-12-18, sobre a 0.1.172): "Novos pulos ou ventos
 * durante o processo de movimento fazem a animação da árvore cancelar. Ela
 * deve apenas balançar novamente pendulando. Não interrompa as animações."
 *
 * A causa: o `uSopro` tem uma vaga só — o pulo novo trocava o sopro antigo e a
 * curva dele (no meio) caía a zero num quadro; a batida na mesma árvore
 * reiniciava a idade, e a batida nova tomava a vaga da mais velha. Agora o
 * campo (`sim/vento_arvores`, `herdar`) segue a curva do que perdeu a vaga
 * até o fim e soma a nova por cima: posição e velocidade contínuas.
 */
import { describe, expect, it } from 'vitest';
import {
  CAMPO_SOPRO, CampoVentoArvores, HERDADOS_MAX, envelhecer, herdar, type EntradasCampo,
} from '../src/sim/vento_arvores';
import {
  SOPRO_VIDA_ARVORE, baterArvore, dadosDaBatida, dadosDoSopro, empurraoDasParcelas, parcelaDoSopro,
  passoDasBatidas, type Batida,
} from '../src/sim/sopro';
import { GLSL_PENDULO_FUNCOES, soproNaCortina } from '../src/sim/pendulo';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { BRISAS_MAX } from '../src/sim/brisas';

const QUADRO = 1 / 60;
const dir = { x: 1, z: 0 };
/** A árvore: a célula da base (10, 10); o centro dela é (11, 11). */
const ARV = { x: 10, z: 10 };
const LINHA = { a: { x: 9, y: 8 }, b: { x: 11, y: 8 } };

function entradas(sopro: Float32Array, batida: Float32Array | null = null, raj = 0): EntradasCampo {
  const rajadas = new Float32Array(RAJADAS_MAX * 4);
  if (raj > 0) rajadas.set([0, raj, 0, 0], 0);
  return {
    fundo: 0, dir, tempo: 0, rajadas, brisas: new Float32Array(BRISAS_MAX * 4),
    sopro, batida, centro: { x: 10, z: 10 },
  };
}

/** Saltos de posição e de velocidade (por quadro) de uma série. */
function saltos(v: number[]): { dx: number[]; dv: number[] } {
  const dx = v.slice(1).map((x, i) => Math.abs(x - v[i]));
  const vel = v.slice(1).map((x, i) => x - v[i]);
  const dv = vel.slice(1).map((x, i) => Math.abs(x - vel[i]));
  return { dx, dv };
}

/**
 * Um pulo em t = 0 e outros nos instantes `novos` (s), na mesma linha (o
 * "pular de novo no mesmo lugar"), como o `main` faz: o `soproBote` é
 * TROCADO (idade 0). A série do sopro no tronco e nas folhas da árvore.
 */
function pulos(novos: number[], fim = 7): { tronco: number[]; folhas: number[]; campo: CampoVentoArvores } {
  const c = new CampoVentoArvores();
  const sopro = new Float32Array(8);
  let inicio = 0;
  const out = { tronco: [] as number[], folhas: [] as number[], campo: c };
  for (let q = 0; q * QUADRO < fim; q++) {
    const t = q * QUADRO;
    for (const n of novos) if (Math.abs(t - n) < QUADRO / 2) inicio = t;
    dadosDoSopro(sopro, LINHA.a, LINHA.b, t - inicio, 2.2);
    c.passo(QUADRO, entradas(sopro));
    const s = c.amostra(ARV.x, ARV.z).sopro!;
    out.tronco.push(s.tronco.x + s.tronco.z);
    out.folhas.push(s.folhas.x + s.folhas.z);
  }
  return out;
}

describe('B50e — o pulo novo soma ao movimento, não o cancela', () => {
  const so = pulos([], 9);
  const base = { tronco: saltos(so.tronco), folhas: saltos(so.folhas) };
  const maxDx = Math.max(...base.tronco.dx), maxDv = Math.max(...base.tronco.dv);
  const maxDxF = Math.max(...base.folhas.dx), maxDvF = Math.max(...base.folhas.dv);

  it('um sopro sozinho dá a mesma curva de antes (empurraoDasParcelas × CAMPO_SOPRO)', () => {
    const c = new CampoVentoArvores();
    const sopro = new Float32Array(8);
    for (let q = 0; q < 200; q++) {
      dadosDoSopro(sopro, LINHA.a, LINHA.b, q * QUADRO, 2.2);
      c.passo(QUADRO, entradas(sopro));
      const p = parcelaDoSopro(sopro, 11, 11);
      const e = empurraoDasParcelas(p ? [p] : []);
      const s = c.amostra(ARV.x, ARV.z).sopro!;
      expect(s.tronco.x).toBeCloseTo(e.tronco.x * CAMPO_SOPRO, 5);
      expect(s.folhas.z).toBeCloseTo((e.pontas.z - e.tronco.z) * CAMPO_SOPRO, 5);
    }
    expect(c.herdados).toBe(0);
  });

  it('onde estava: trocar o sopro no meio derrubava a árvore num quadro', () => {
    // Sem herança, o quadro da troca vale o sopro novo (idade 0: zero).
    const q = Math.round(1.6 / QUADRO);
    expect(so.tronco[q - 1]).toBeGreaterThan(10 * maxDx);
  });

  it('dois pulos em sequência: a curva é contínua (sem degrau de posição nem de velocidade)', () => {
    for (const t2 of [1.2, 1.6, 2.2, 3.0]) {
      const r = pulos([t2], 9);
      const s = saltos(r.tronco), f = saltos(r.folhas);
      expect(Math.max(...s.dx)).toBeLessThan(1.3 * maxDx);
      expect(Math.max(...s.dv)).toBeLessThan(1.3 * maxDv + 1e-6);
      expect(Math.max(...f.dx)).toBeLessThan(1.3 * maxDxF);
      expect(Math.max(...f.dv)).toBeLessThan(1.3 * maxDvF + 1e-6);
      // E o segundo empurrão SOMA ao que já havia (balança de novo), e depois assenta.
      const amais = Math.max(...r.tronco.map((x, i) => x - so.tronco[i]));
      expect(amais).toBeGreaterThan(0.3 * Math.max(...so.tronco));
      expect(Math.abs(r.tronco[r.tronco.length - 1])).toBeLessThan(1e-6);
      expect(r.campo.herdados).toBe(0);
    }
  });

  it('pulos seguidos (4 em 2 s): continua contínuo e não passa do teto', () => {
    const r = pulos([0.5, 1.0, 1.5, 2.0], 9);
    const s = saltos(r.tronco);
    expect(Math.max(...s.dx)).toBeLessThan(1.3 * maxDx);
    expect(Math.max(...s.dv)).toBeLessThan(1.6 * maxDv);
    expect(Math.max(...r.tronco)).toBeLessThan(0.8 * CAMPO_SOPRO + 1e-6);
  });

  it('o sopro que perde a vaga vai para as cortinas do salgueiro (uSoproAntes)', () => {
    const c = new CampoVentoArvores();
    const sopro = new Float32Array(8);
    dadosDoSopro(sopro, LINHA.a, LINHA.b, 0.8, 2.2);
    c.passo(QUADRO, entradas(sopro));
    expect(c.soproAntes[5]).toBe(0);
    dadosDoSopro(sopro, LINHA.a, LINHA.b, 0, 2.2);
    c.passo(QUADRO, entradas(sopro));
    expect(c.soproAntes[5]).toBeCloseTo(2.2, 5);
    expect(c.soproAntes[4]).toBeCloseTo(0.8 + QUADRO, 5);
  });
});

describe('B50e — as cortinas do salgueiro: a onda antiga não some', () => {
  it('a ponta da mecha é contínua quando o pulo novo chega', () => {
    const c = new CampoVentoArvores();
    const sopro = new Float32Array(8);
    const serie = (troca: number | null): number[] => {
      const cc = troca === null ? new CampoVentoArvores() : c;
      const v: number[] = [];
      let inicio = 0;
      for (let q = 0; q * QUADRO < 3; q++) {
        const t = q * QUADRO;
        if (troca !== null && Math.abs(t - troca) < QUADRO / 2) inicio = t;
        dadosDoSopro(sopro, LINHA.a, LINHA.b, t - inicio, 2.2);
        cc.passo(QUADRO, entradas(sopro));
        const s = soproNaCortina(sopro, 11, 9.5, 3, 0.4, cc.soproAntes);
        v.push(s.z);
      }
      return v;
    };
    const so = saltos(serie(null));
    const r = saltos(serie(0.7));
    expect(Math.max(...r.dx)).toBeLessThan(1.3 * Math.max(...so.dx));
  });

  it('o shader soma os sopros antigos, cada um só quando vivo', () => {
    expect(GLSL_PENDULO_FUNCOES).toContain('uniform vec4 uSoproAntes[4];');
    expect(GLSL_PENDULO_FUNCOES).toContain('if (uSoproAntes[1].y > 0.0) s += pendSoproDe(uSoproAntes[0], uSoproAntes[1], p, atraso);');
    expect(GLSL_PENDULO_FUNCOES).toContain('if (uSoproAntes[3].y > 0.0) s += pendSoproDe(uSoproAntes[2], uSoproAntes[3], p, atraso);');
  });
});

describe('B50e — a batida: bater de novo soma, a vaga tomada não corta', () => {
  /** Batidas como o `main`: `baterArvore` nos instantes dados, `passoDasBatidas`, `dadosDaBatida`. */
  function batidas(eventos: { t: number; x: number; z: number }[], olhar: { x: number; z: number }): number[] {
    const c = new CampoVentoArvores();
    const lista: Batida[] = [];
    const d = new Float32Array(16);
    const v: number[] = [];
    for (let q = 0; q * QUADRO < 7; q++) {
      const t = q * QUADRO;
      passoDasBatidas(lista, QUADRO);
      for (const e of eventos) if (Math.abs(t - e.t) < QUADRO / 2) baterArvore(lista, { x: e.x - 1, z: e.z }, { x: e.x, z: e.z });
      dadosDaBatida(d, lista);
      c.passo(QUADRO, entradas(new Float32Array(8), d));
      v.push(c.amostra(olhar.x, olhar.z).tronco.x);
    }
    return v;
  }
  const A = { x: 11, z: 11 };

  it('a mesma árvore batida de novo no meio do balanço', () => {
    const so = saltos(batidas([{ t: 0.1, ...A }], A));
    for (const t2 of [1.0, 1.8, 2.6]) {
      const r = saltos(batidas([{ t: 0.1, ...A }, { t: t2, ...A }], A));
      expect(Math.max(...r.dx)).toBeLessThan(1.3 * Math.max(...so.dx));
      expect(Math.max(...r.dv)).toBeLessThan(1.3 * Math.max(...so.dv) + 1e-6);
    }
  });

  it('a 3ª árvore batida toma a vaga da 1ª: a 1ª segue balançando até assentar', () => {
    const so = saltos(batidas([{ t: 0.1, ...A }], A));
    const r = saltos(batidas([{ t: 0.1, ...A }, { t: 0.5, x: 21, z: 11 }, { t: 0.9, x: 31, z: 11 }], A));
    expect(Math.max(...r.dx)).toBeLessThan(1.01 * Math.max(...so.dx));
  });
});

describe('B50e — a rajada nova no meio do movimento (o acúmulo e a mola)', () => {
  it('a rajada que reforça ou some no meio: o tronco segue contínuo', () => {
    const c = new CampoVentoArvores();
    const v: number[] = [];
    for (let q = 0; q * QUADRO < 8; q++) {
      const t = q * QUADRO;
      const raj = t < 1 ? 0.6 : t < 2.2 ? 1.4 : t < 3 ? 0 : 1.2;
      c.passo(QUADRO, entradas(new Float32Array(8), null, raj));
      v.push(c.amostra(ARV.x, ARV.z).tronco.x);
    }
    const s = saltos(v);
    const top = Math.max(...v.map(Math.abs));
    expect(Math.max(...s.dx)).toBeLessThan(0.05 * top);
    expect(Math.max(...s.dv)).toBeLessThan(0.005 * top);
  });
});

describe('B50e — herdar e envelhecer (as contas soltas)', () => {
  it('o bloco que continua não é herdado; o que recomeça ou some antes de assentar é', () => {
    const a = new Float32Array([1, 2, 3, 4, 1.0, 2, 5.5, 0]);
    const segue = new Float32Array([1, 2, 3, 4, 1.0 + QUADRO, 2, 5.5, 0]);
    expect(herdar(a, segue, QUADRO, [])).toHaveLength(0);
    const novo = new Float32Array([1, 2, 3, 4, 0, 2, 5.5, 0]);
    const h = herdar(a, novo, QUADRO, []);
    expect(h).toHaveLength(1);
    expect(h[0][4]).toBeCloseTo(1 + QUADRO, 6);
    expect(herdar(a, new Float32Array(8), QUADRO, [])).toHaveLength(1);
    // Assentou: nada a herdar.
    const velho = new Float32Array([1, 2, 3, 4, SOPRO_VIDA_ARVORE - 0.001, 2, 5.5, 0]);
    expect(herdar(velho, new Float32Array(8), QUADRO, [])).toHaveLength(0);
  });

  it('no máximo HERDADOS_MAX: sai o mais velho; envelhecer solta os que assentaram', () => {
    const l: Float32Array[] = [];
    for (let k = 0; k < HERDADOS_MAX + 2; k++) herdar(new Float32Array([k, 0, 0, 0, 1 + k * 0.1, 1, 5, 0]), [], 0, l);
    expect(l).toHaveLength(HERDADOS_MAX);
    expect(Math.min(...l.map((b) => b[0]))).toBe(0);
    envelhecer(l, SOPRO_VIDA_ARVORE);
    expect(l).toHaveLength(0);
  });
});
