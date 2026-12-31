import { describe, expect, it } from 'vitest';
import {
  AnelDoPulo, FITAS_ANEL, MAX_ANEIS, MAX_FITAS_ANEL, PECAS_ANEL, PONTOS_VEU, anguloDoRolo, bordaDoAnel, caminhoDaPeca, prepararPeca, tempoDeQueda, type QuadroAnel,
} from '../src/sim/anel_pulo';
import type { LeChao } from '../src/sim/ar_vento';
import { chegadaDoSopro, foraDaLinha } from '../src/sim/sopro';
import { GLSL_CORPO_DA_NEVOA } from '../src/ar_vento_view';
import { GRAMADO } from './apoio/chao_do_vento';
import { Glsl } from './apoio/glsl';
import dados from '../../dados/vento_visivel.json';

const A = dados.anel_pulo;
const O = { x: 0, y: 0, z: 0 };
const PECA = { modo: 0, umido: 0, cor: [1, 0, 0] };
const CAMPO = GRAMADO;
type Ponto = { x: number; y: number; z: number };

/** Roda `s` segundos a 60 fps; `pulos` = [quando (s), linha do bote ax, az, bx, bz]. `ver` a cada quadro. */
function rodar(
  s: number, pulos: number[][], ver: (a: AnelDoPulo, t: number, fitas: Ponto[][], alfas: number[], pecas: Ponto[], alfa: number[][], largas: number[]) => void,
  o: { altura?: (x: number, z: number) => number | null; chao?: LeChao; semente?: number } = {},
): AnelDoPulo {
  const altura = o.altura ?? ((): number => 0);
  const a = new AnelDoPulo(o.semente);
  const nL = MAX_FITAS_ANEL * PONTOS_VEU, nP = MAX_ANEIS * PECAS_ANEL;
  const pos = new Float32Array(nL * 3), outro = pos.slice(), fita = new Float32Array(nL * 4);
  const pP = new Float32Array(nP * 3), cP = new Float32Array(nP * 4), fP = new Float32Array(nP * 3);
  for (let i = 0; i < s * 60; i++) {
    const t = i / 60;
    const p = [...pulos].reverse().find((q) => q[0] <= t);
    const sopro = p ? [p[1], p[2], p[3], p[4], t - p[0], 2.2, 5.5, 0] : new Array<number>(8).fill(0);
    const q: QuadroAnel = { dt: 1 / 60, sopro, peca: () => PECA };
    a.atualizar(q, o.chao ?? ((x, z) => ({ ...CAMPO, y: altura(x, z) ?? 0 })), altura);
    const n = a.preencherFitas(O, pos, outro, fita), m = a.preencherPecas(O, pP, cP, fP);
    expect([...pos.subarray(0, n * PONTOS_VEU * 3), ...fita.subarray(0, n * PONTOS_VEU * 4), ...pP.subarray(0, m * 3)].every(Number.isFinite)).toBe(true);
    const le = (b: Float32Array, k: number): Ponto => ({ x: b[k * 3], y: b[k * 3 + 1], z: b[k * 3 + 2] });
    ver(a, t,
      Array.from({ length: n }, (_v, l) => Array.from({ length: PONTOS_VEU }, (_w, j) => le(pos, l * PONTOS_VEU + j))),
      Array.from({ length: n }, (_v, l) => Math.max(...Array.from({ length: PONTOS_VEU }, (_w, j) => fita[(l * PONTOS_VEU + j) * 4 + 1]))),
      Array.from({ length: m }, (_v, k) => le(pP, k)),
      Array.from({ length: n }, (_v, l) => Array.from({ length: PONTOS_VEU }, (_w, j) => fita[(l * PONTOS_VEU + j) * 4 + 1])),
      Array.from({ length: n }, (_v, l) => fita[(l * PONTOS_VEU + PONTOS_VEU / 2) * 4]));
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

describe('as fitas do pulo saem num anel', () => {
  it('nascem afastadas do corpo, para todos os lados, e nunca se cruzam', () => {
    for (const semente of [1, 2, 3, 4]) for (const pulo of [PULO, [0, 0, 0, 0, 0], [0, 2, 1, -1, 3]]) {
      let vistas = 0;
      const rumos = new Set<number>();
      rodar(2, [pulo], (_a, _t, fitas) => {
        vistas = Math.max(vistas, fitas.length);
        fitas.forEach((l, i) => {
          for (const p of l) expect(longe(p, pulo)).toBeGreaterThan(A.nasce * 0.6);
          const d = l[0], r = Math.atan2(d.z - (pulo[2] + pulo[4]) / 2, d.x - (pulo[1] + pulo[3]) / 2);
          rumos.add(Math.floor(((r + Math.PI) / (2 * Math.PI)) * 7.999));
          for (let j = i + 1; j < fitas.length; j++) expect(cruza(l, fitas[j])).toBe(false);
        });
      }, { semente });
      expect(vistas).toBe(FITAS_ANEL);
      expect(rumos.size).toBeGreaterThanOrEqual(7);
    }
  });

  it('correm retas e rentes ao chão e se apagam antes da borda; nenhuma sobe nem volta', () => {
    for (const semente of [1, 2, 3, 4]) {
      // Pulo parado: a direção e a distância de cada ponto saem direto da origem.
      const PARADO = [0, 0, 0, 0, 0];
      let ultima = 0, pico = 0, antes: number[] = [], passo: number[] = [];
      rodar(3, [PARADO], (_a, t, fitas, _f, _p, alfa) => {
        if (fitas.length) ultima = t;
        const cabecas = fitas.map((l) => longe(l[0], PARADO));
        if (antes.length === cabecas.length) {
          // Para fora, e cada passo menor que o anterior: freiam sem parar.
          const agora = cabecas.map((r, i) => r - antes[i]);
          agora.forEach((d, i) => {
            expect(d).toBeGreaterThan(0);
            if (passo.length === agora.length) expect(d).toBeLessThan(passo[i] + 1e-5);
          });
          passo = agora;
        } else passo = [];
        antes = cabecas;
        fitas.forEach((l, i) => l.forEach((p, j) => {
          pico = Math.max(pico, alfa[i][j]);
          expect(p.y).toBeCloseTo(A.altura, 5);
          if (longe(p, PARADO) > bordaDoAnel(Math.atan2(p.z, p.x)) * A.some[1] + 1e-5) expect(alfa[i][j]).toBe(0);
        }));
      }, { semente });
      // Discretas, mas visíveis.
      expect(pico).toBeGreaterThan(0.2);
      expect(pico).toBeLessThan(0.5);
      expect(ultima).toBeGreaterThan(0.6);
      expect(ultima).toBeLessThan(chegadaDoSopro(A.borda * (1 + A.frente) * A.some[1]) + A.rabo_s + A.atraso_s + 0.05);
    }
    // O rolo, agora só das folhas, segue parando antes do topo.
    expect(anguloDoRolo(99, 5)).toBeLessThan(Math.PI);
  });

  it('toda fita é névoa larga e rala; nenhuma é um traço em linha', () => {
    for (const semente of [1, 2, 3, 4, 5, 6]) {
      let vistas = 0;
      rodar(1.5, [PULO], (_a, _t, _f, alfas, _p, _alfa, largas) => {
        // Meia largura (m) no meio da fita: o traço tinha 0,03, e a névoa de 0,14 ainda lia como risco.
        for (const m of largas) expect(m).toBeGreaterThan(0.19);
        for (const x of alfas) expect(x).toBeLessThan(0.36);
        vistas += largas.length;
      }, { semente });
      expect(vistas).toBeGreaterThan(100);
    }
  });

  it('a névoa do pulo é uma mancha só de lado a lado, sem riscos paralelos; a do vento segue desfiada', () => {
    const corpo = new Glsl(GLSL_CORPO_DA_NEVOA).funcao<number>('corpoDaNevoa');
    /** Cortes de través com mais de um risco: um vale que perde 10 % do pico entre duas partes claras. */
    const riscados = (sinal: number): { riscados: number; cortes: number; media: number; miolo: number } => {
      let quantos = 0, cortes = 0, soma = 0, miolo = 0;
      for (let fase = 0.37; fase < 100; fase += 3.1) for (let m = 0.8; m < 3.1; m += 0.45) {
        const l = Array.from({ length: 41 }, (_v, i) => corpo([0.3, 0.3, m, sinal < 0 ? -1 - fase : fase], -1 + i / 20));
        const pico = Math.max(...l);
        const vale = l.some((x, i) => Math.min(Math.max(...l.slice(0, i + 1)), Math.max(...l.slice(i))) - x > 0.1 * pico);
        if (vale) quantos++;
        cortes++;
        miolo += l.filter((x) => x > pico / 2).length * 0.05;
        soma += l.reduce((a, b) => a + b, 0) / l.length;
      }
      return { riscados: quantos, cortes, media: soma / cortes, miolo: miolo / cortes };
    };
    const pulo = riscados(-1), vento = riscados(1);
    expect(pulo.riscados).toBe(0);
    expect(vento.riscados / vento.cortes).toBeGreaterThan(0.3);
    // O miolo (a parte acima de meia força, em meias larguras) não afina até virar um risco só.
    expect(pulo.miolo).toBeGreaterThan(0.55);
    // À vista, e com força média parecida com a da desfiada.
    expect(pulo.media / vento.media).toBeGreaterThan(0.8);
    expect(pulo.media / vento.media).toBeLessThan(1.15);
    // E toda fita do anel vai ao desenho como névoa macia.
    let fitas = 0;
    rodar(1, [PULO], (a) => {
      const pos = new Float32Array(MAX_FITAS_ANEL * PONTOS_VEU * 3), fita = new Float32Array(MAX_FITAS_ANEL * PONTOS_VEU * 4);
      const n = a.preencherFitas(O, pos, pos.slice(), fita);
      for (let k = 0; k < n * PONTOS_VEU; k++) expect(fita[k * 4 + 3]).toBeLessThan(0);
      fitas += n;
    });
    expect(fitas).toBeGreaterThan(50);
  });

  it('entra e sai sem piscar, e é um pouco mais forte no rumo do pulo', () => {
    let antes: number[] = [];
    rodar(3, [PULO], (_a, _t, _l, alfas) => {
      if (alfas.length === antes.length) alfas.forEach((x, i) => expect(Math.abs(x - antes[i])).toBeLessThan(0.1));
      antes = alfas;
    });
    expect(bordaDoAnel(0)).toBeGreaterThan(bordaDoAnel(Math.PI) * 1.2);
  });

  it('no pulo seguinte as fitas velhas somem logo; os anéis não passam do teto', () => {
    const pulos = Array.from({ length: 12 }, (_v, i) => [i * 0.6, i, 0, i + 1, 0]);
    const a = rodar(8, pulos, (x, t, fitas) => {
      expect(x.vivos).toBeLessThanOrEqual(MAX_ANEIS);
      // Passado o esmaecer do velho, só o anel do último pulo tem fitas.
      if (t < 7 && (t % 0.6) > A.sucede_s + 0.02 && t > 0.6) expect(fitas.length).toBeLessThanOrEqual(FITAS_ANEL);
    });
    expect(a.vivos).toBeGreaterThan(0);
    rodar(14, [PULO], (x, t) => {
      if (t > 13) expect(x.vivos).toBe(0);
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

  it('no meio de um sopro velho não nasce anel; no novo, nasce com todas as peças', () => {
    const a = new AnelDoPulo(), quadro = (idade: number): QuadroAnel => ({ dt: 1 / 60, sopro: [0, 0, 1, 0, idade, 2, 5, 0], peca: () => PECA });
    a.atualizar(quadro(1), () => CAMPO, () => 0);
    expect(a.vivos).toBe(0);
    a.limpar();
    a.atualizar(quadro(0), () => CAMPO, () => 0);
    for (let i = 1; i < 80; i++) a.atualizar(quadro(i / 60), () => CAMPO, () => 0);
    expect(a.vivos).toBe(1);
    expect(a.pecas).toBe(PECAS_ANEL);
  });

  it('na ladeira segue o chão; o paredão a para; no barranco ela não mergulha', () => {
    for (const k of [-0.4, 0.4]) rodar(1.8, [PULO], (_a, _t, fitas, alfas) => fitas.forEach((l, i) => {
      if (alfas[i] > 0.02) for (const p of l) expect(Math.abs(p.y - k * p.x - A.altura)).toBeLessThan(0.15);
    }), { altura: (x) => k * x });
    // Muro de 6 m em x = 2,4: nada aparece depois dele.
    rodar(1.8, [PULO], (_a, _t, fitas, alfas) => fitas.forEach((l, i) => {
      if (l.some((p) => p.x > 3)) expect(alfas[i]).toBeLessThan(0.45);
      if (l[PONTOS_VEU / 2].x > 3) expect(alfas[i]).toBeLessThan(0.02);
    }), { altura: (x) => (x > 2.4 ? 6 : 0) });
    rodar(1.8, [PULO], (_a, _t, fitas) => fitas.forEach((l) => l.forEach((p) => expect(p.y).toBeGreaterThan(-3))), { altura: (x) => (x > 2 ? -20 : 0) });
    // Fora da janela não há chão a ler.
    rodar(1.8, [PULO], () => {}, { altura: (x) => (x > 1.5 ? null : 0) });
  });
});

describe('as folhas do pulo', () => {
  const F = A.pecas;
  const BASE = {
    a: 0, de: 1, cedo: false, borda: 2.6, rolo: 0.5, larga: 2, salto: 0.15, pega: 0.1, peso: 0.7, freia: 2.6,
    vira: 0.2, fase: 1, ritmo: 5, giro: 0, roda: 1, repouso: 1.5,
  };
  /** O caminho de cada peça, casada pelo giro inicial e o tamanho (fixos), num pulo parado. */
  const caminhos = (semente: number): Ponto[][] => {
    const l: Ponto[][] = [];
    rodar(4, [[0, 0, 0, 0, 0]], (_a, t, _l, _f, pecas) => {
      // Até a primeira sumir, a ordem é fixa.
      if (t > 0.5 && pecas.length === PECAS_ANEL) pecas.forEach((p, i) => (l[i] ??= []).push(p));
    }, { semente });
    return l;
  };

  it('umas ficam baixas pelo caminho, outras sobem só perto da borda', () => {
    let baixas = 0, altas = 0;
    for (const semente of [1, 2, 3, 4]) for (const l of caminhos(semente)) {
      const alto = l.reduce((a, b) => (b.y > a.y ? b : a));
      if (alto.y < 0.3) baixas++;
      else altas++;
      for (const p of l) if (Math.hypot(p.x, p.z) < bordaDoAnel(Math.atan2(p.z, p.x)) * F.fica[0]) expect(p.y).toBeLessThan(F.chao + F.salto[1] + 0.01);
    }
    expect(baixas).toBeGreaterThan(0.2 * 4 * PECAS_ANEL);
    expect(altas).toBeGreaterThan(0.45 * 4 * PECAS_ANEL);
  });

  it('caem dispersas: dentro e fora do anel, em punhados e falhas, e ainda em volta dele todo', () => {
    for (let semente = 1; semente <= 12; semente++) {
      const a = new AnelDoPulo(semente), fim = new Map<number, Ponto>();
      const pos = new Float32Array(PECAS_ANEL * 3), cor = new Float32Array(PECAS_ANEL * 4), forma = pos.slice();
      for (let i = 0; i < 540; i++) {
        a.atualizar({ dt: 1 / 60, sopro: [0, 0, 0, 0, i / 60, 2.2, 5.5, 0], peca: () => PECA }, () => CAMPO, () => 0);
        const n = a.preencherPecas(O, pos, cor, forma);
        // O tamanho é de cada peça: serve de nome.
        for (let k = 0; k < n; k++) fim.set(forma[k * 3], { x: pos[k * 3], y: pos[k * 3 + 1], z: pos[k * 3 + 2] });
      }
      expect(fim.size).toBe(PECAS_ANEL);
      const l = [...fim.values()], raios = l.map((p) => Math.hypot(p.x, p.z) / bordaDoAnel(Math.atan2(p.z, p.x)));
      const media = raios.reduce((x, y) => x + y) / raios.length;
      const desvio = Math.sqrt(raios.reduce((x, y) => x + (y - media) ** 2, 0) / raios.length);
      // Antes, 0,05: uma borda.
      expect(desvio).toBeGreaterThan(0.15);
      expect(desvio).toBeLessThan(0.35);
      expect(raios.filter((r) => r < 0.8).length).toBeGreaterThan(4);
      expect(raios.filter((r) => r > 1.15).length).toBeGreaterThan(4);
      const quartos = [0, 0, 0, 0], oitavas = new Array<number>(16).fill(0);
      for (const p of l) {
        const v = (Math.atan2(p.z, p.x) + Math.PI) / (2 * Math.PI);
        quartos[Math.min(3, Math.floor(v * 4))]++;
        oitavas[Math.min(15, Math.floor(v * 16))]++;
      }
      expect(Math.min(...quartos)).toBeGreaterThan(1);
      expect(Math.max(...oitavas)).toBeGreaterThan(2 * (PECAS_ANEL / 16));
      for (const p of l) expect(p.y).toBeLessThan(F.chao + 0.03);
    }
  });

  it('arrancam depressa e vão perdendo velocidade até encostar no chão, sem tranco', () => {
    for (const cedo of [true, false]) for (const pega of F.pega_s) for (const peso of F.peso) for (const larga of F.larga) {
      const p = prepararPeca({ ...BASE, cedo, pega, peso, larga, borda: cedo ? 1.8 : 2.6 });
      if (!cedo) p.queda = tempoDeQueda(p);
      const v: number[] = [];
      let antes = caminhoDaPeca(p, 0), pico = 0;
      for (let t = 1 / 60; t < 6; t += 1 / 60) {
        const c = caminhoDaPeca(p, t);
        v.push(Math.hypot(c.fora - antes.fora, c.alto - antes.alto, c.lado - antes.lado, c.fora * (c.a - antes.a)) * 60);
        antes = c;
      }
      const maior = Math.max(...v);
      pico = v.indexOf(maior) / 60;
      expect(maior).toBeGreaterThan(2);
      expect(pico).toBeLessThan(chegadaDoSopro(p.de) + 0.3);
      // Nenhum salto de velocidade, nem ao entrar no rolo, nem ao sair, nem ao pousar.
      for (let i = 1; i < v.length; i++) expect(Math.abs(v[i] - v[i - 1])).toBeLessThan(v[i] > v[i - 1] && i / 60 < pico + 0.02 ? 2.5 : 0.8);
      const media = (de: number, ate: number): number => v.slice(de * 60, ate * 60).reduce((x, y) => x + y, 0) / ((ate - de) * 60);
      expect(media(0, 0.6)).toBeGreaterThan(media(0.6, 1.4));
      expect(media(0.6, 1.4)).toBeGreaterThan(media(2.4, 3.4));
      expect(media(5, 6)).toBeLessThan(1e-2);
      expect(antes.alto).toBeCloseTo(F.chao, 2);
    }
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
          // Aos 3 s o rolo já largou todas e nenhuma mais é empurrada.
          if (q && t > 3) sobe = Math.max(sobe, p.y - q.y);
          if (q) expect(Math.abs(p.y - q.y)).toBeLessThan(0.2);
          // Nem de lado: o paredão vale igual em todas as direções por que ela passa.
          if (q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.15);
          expect(p.y).toBeGreaterThan(Math.min(altura(p.x - 0.7), altura(p.x), altura(p.x + 0.7)) - 0.25);
          antes.set(i, p);
        });
      }, { altura });
      expect(sobe).toBeLessThan(1e-3);
    }
  });

  it('junto do paredão nenhuma salta de lugar; além da beira nenhuma some no ar', () => {
    const pos = new Float32Array(PECAS_ANEL * 3), cor = new Float32Array(PECAS_ANEL * 4), forma = pos.slice();
    const alturas: ((x: number, z: number) => number)[] = [(x) => (x > 1.8 ? 4 : 0), (x, z) => (x + 0.6 * z > 2.2 ? 4 : 0), (x) => (x > 1.5 ? -4 : 0), (x) => (x > 1.5 ? -2 : 0)];
    for (const altura of alturas) for (let semente = 1; semente <= 15; semente++) {
      const a = new AnelDoPulo(semente), antes = new Map<number, Ponto>();
      for (let i = 0; i < 780; i++) {
        a.atualizar({ dt: 1 / 60, sopro: [-1, 0, 1, 0, i / 60, 2.2, 5.5, 0], peca: () => PECA }, (x, z) => ({ ...CAMPO, y: altura(x, z) }), altura);
        const n = a.preencherPecas(O, pos, cor, forma);
        for (let k = 0; k < n; k++) {
          const p = { x: pos[k * 3], y: pos[k * 3 + 1], z: pos[k * 3 + 2] }, q = antes.get(forma[k * 3]);
          if (q) {
            const passo = Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
            expect(passo).toBeLessThan(0.2);
            // Sumindo, já está quase parada (caindo, ela desce a 0,42 m/s ou mais).
            if (i > 120 && cor[k * 4 + 3] < 0.5) expect(passo * 60).toBeLessThan(0.35);
          }
          antes.set(forma[k * 3], p);
        }
      }
    }
  });

  it('o chão úmido segura parte das folhas do pulo', () => {
    let n = 0;
    for (let semente = 1; semente <= 6; semente++) {
      let mais = 0;
      rodar(2, [PULO], (a) => { mais = Math.max(mais, a.pecas); }, { semente, chao: () => ({ ...CAMPO, umidade: 0.85 }) });
      n += mais / 6;
    }
    // No meio da faixa de umidade da folha, metade.
    expect(n / PECAS_ANEL).toBeGreaterThan(0.35);
    expect(n / PECAS_ANEL).toBeLessThan(0.65);
  });

  it('na água, na neve e na terra nua não há o que levar', () => {
    for (const c of [{ ...CAMPO, agua: true }, { ...CAMPO, neve: 1 }, { ...CAMPO, campo: 0, terra: 1, grama: false }]) {
      rodar(2, [PULO], (a) => expect(a.pecas).toBe(0), { chao: () => c });
    }
  });
});
