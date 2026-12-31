import { describe, expect, it } from 'vitest';
import {
  AnelDoPulo, MAX_ANEIS, MAX_TUFOS, PECAS_ANEL, PONTOS_TUFO, TUFOS, anguloDoRolo, bordaDoAnel, caminhoDaPeca, prepararPeca, tempoDeQueda, type QuadroAnel,
} from '../src/sim/anel_pulo';
import type { LeChao } from '../src/sim/ar_vento';
import { chegadaDoSopro, foraDaLinha, frenteDoSopro } from '../src/sim/sopro';
import { GLSL_CORPO_DO_AR } from '../src/ar_vento_view';
import { GRAMADO } from './apoio/chao_do_vento';
import { Glsl } from './apoio/glsl';
import dados from '../../dados/vento_visivel.json';

const A = dados.anel_pulo, V = A.vapor;
const O = { x: 0, y: 0, z: 0 };
const PECA = { modo: 0, umido: 0, cor: [1, 0, 0] };
const CAMPO = GRAMADO;
type Ponto = { x: number; y: number; z: number };
/** Um tufo de vapor: o meio, a meia largura, o meio comprimento e a semente. */
type Tufo = Ponto & { meia: number; comp: number; alfa: number; fase: number; /** A altura das duas pontas sobre a ladeira `k` (m por m, em x). */ folga: (k: number) => number[] };

/** Roda `s` segundos a 60 fps; `pulos` = [quando (s), linha do bote ax, az, bx, bz]. `ver` a cada quadro. */
function rodar(
  s: number, pulos: number[][], ver: (a: AnelDoPulo, t: number, tufos: Tufo[], pecas: Ponto[]) => void,
  o: { altura?: (x: number, z: number) => number | null; chao?: LeChao; semente?: number } = {},
): AnelDoPulo {
  const altura = o.altura ?? ((): number => 0);
  const a = new AnelDoPulo(o.semente);
  const nL = MAX_TUFOS * PONTOS_TUFO, nP = MAX_ANEIS * PECAS_ANEL;
  const pos = new Float32Array(nL * 3), outro = pos.slice(), fita = new Float32Array(nL * 4);
  const pP = new Float32Array(nP * 3), cP = new Float32Array(nP * 4), fP = new Float32Array(nP * 3);
  for (let i = 0; i < s * 60; i++) {
    const t = i / 60;
    const p = [...pulos].reverse().find((q) => q[0] <= t);
    const sopro = p ? [p[1], p[2], p[3], p[4], t - p[0], 2.2, 5.5, 0] : new Array<number>(8).fill(0);
    const q: QuadroAnel = { dt: 1 / 60, sopro, peca: () => PECA };
    a.atualizar(q, o.chao ?? ((x, z) => ({ ...CAMPO, y: altura(x, z) ?? 0 })), altura);
    const n = a.preencherVapor(O, pos, outro, fita), m = a.preencherPecas(O, pP, cP, fP);
    expect([...pos.subarray(0, n * PONTOS_TUFO * 3), ...fita.subarray(0, n * PONTOS_TUFO * 4), ...pP.subarray(0, m * 3)].every(Number.isFinite)).toBe(true);
    const le = (b: Float32Array, k: number): Ponto => ({ x: b[k * 3], y: b[k * 3 + 1], z: b[k * 3 + 2] });
    ver(a, t,
      Array.from({ length: n }, (_v, l) => {
        const p = le(pos, l * 2), q = le(pos, l * 2 + 1), f = fita.subarray(l * 8, l * 8 + 4);
        return { folga: (k: number) => [p.y - k * p.x, q.y - k * q.x], x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2, comp: Math.hypot(q.x - p.x, q.z - p.z) / 2, meia: f[0], alfa: f[1], fase: Math.floor(-f[3]) };
      }),
      Array.from({ length: m }, (_v, k) => le(pP, k)));
  }
  return a;
}
const PULO = [0, -1, 0, 1, 0];
/** Distância (m) à linha do bote. */
const longe = (p: Ponto, s: number[]): number => foraDaLinha([s[1], s[2], s[3], s[4]], 0, p.x, p.z).r;

describe('o vapor do pulo é esparso', () => {
  const SEMENTES = Array.from({ length: 24 }, (_v, i) => i + 1);
  const SOPROS = [[0, 0, 0, 0, 0], PULO, [0, -2.25, 0, 2.25, 0]];

  it('nasce rente ao chão quando a onda passa, abre-se para fora, sobe um pouco e some', () => {
    for (const semente of SEMENTES.slice(0, 6)) for (const pulo of SOPROS) {
      const antes = new Map<number, Tufo & { t: number; r: number }>();
      let vistos = 0, sumiram = 0;
      rodar(3.5, [pulo], (_a, t, tufos) => {
        const agora = new Set(tufos.map((v) => v.fase));
        for (const [f, v] of antes) if (!agora.has(f)) {
          // Some aos poucos, sem corte.
          expect(v.alfa).toBeLessThan(0.03);
          antes.delete(f);
          sumiram++;
        }
        for (const v of tufos) {
          const r = longe(v, pulo), a = antes.get(v.fase);
          expect(v.y).toBeLessThan(V.sobe[1] + V.abre[1] * V.assenta + 1e-6);
          // Anda com a onda, na linha do pulo: nunca adiante da frente.
          expect(r).toBeLessThan(frenteDoSopro(t) + 0.05);
          if (a) {
            expect(r).toBeGreaterThanOrEqual(a.r - 1e-5);
            expect(v.meia).toBeGreaterThan(a.meia);
            expect(v.y).toBeGreaterThan(a.y);
            expect(Math.abs(v.alfa - a.alfa)).toBeLessThan(0.15);
          } else {
            vistos++;
            expect(v.y).toBeLessThan(0.25);
            expect(v.alfa).toBeLessThan(0.15);
          }
          antes.set(v.fase, { ...v, t, r });
        }
      }, { semente });
      expect(vistos).toBeGreaterThan(TUFOS / 2);
      expect(sumiram).toBe(vistos);
    }
  });

  it('não lê como aro: distâncias espalhadas, vãos grandes, tamanhos e alturas diferentes', () => {
    for (const semente of SEMENTES) {
      let cheio: Tufo[] = [];
      rodar(1, [PULO], (_a, _t, tufos) => {
        if (tufos.length >= cheio.length) cheio = tufos;
      }, { semente });
      const largura = (f: (v: Tufo) => number): number => Math.max(...cheio.map(f)) - Math.min(...cheio.map(f));
      expect(largura((v) => longe(v, PULO))).toBeGreaterThan(0.7);
      expect(largura((v) => v.meia)).toBeGreaterThan(0.04);
      expect(largura((v) => v.y)).toBeGreaterThan(0.1);
      // Em volta, mais de um terço das direções não tem vapor nenhum.
      let livres = 0;
      for (let g = 0; g < 72; g++) {
        const a = (g / 72) * 2 * Math.PI;
        if (!cheio.some((v) => Math.abs(Math.atan2(Math.sin(Math.atan2(v.z, v.x) - a), Math.cos(Math.atan2(v.z, v.x) - a))) < v.meia / Math.hypot(v.x, v.z))) livres++;
      }
      expect(livres / 72).toBeGreaterThan(0.35);
    }
  });

  it('não pinta mais que o anel de antes (2 m²·s parado, 2,4 com 2 m de linha, 3 com 4,5 m)', () => {
    for (const [k, pulo] of SOPROS.entries()) {
      let soma = 0;
      const picos: number[] = [];
      for (const semente of SEMENTES) {
        let pico = 0;
        rodar(2.5, [pulo], (_a, _t, tufos) => {
          const area = tufos.reduce((s, v) => s + 4 * v.meia * v.comp, 0);
          soma += area / 60 / SEMENTES.length;
          pico = Math.max(pico, area);
        }, { semente });
        picos.push(pico);
      }
      expect(soma).toBeLessThan([2.01, 2.4, 3][k]);
      expect(Math.max(...picos)).toBeLessThan(6);
    }
  });

  it('é macio, de contorno irregular, e se desfaz com a idade', () => {
    const corpo = new Glsl(GLSL_CORPO_DO_AR).funcao<number>('corpoDoAr');
    const L = 48, soma = [0, 0];
    for (let fase = 1; fase < 100; fase += 7) [0.05, 0.95].forEach((velho, v) => {
      for (let i = 0; i <= L; i++) for (let j = 0; j <= L; j++) {
        const x = (i / L) * 2 - 1, y = (j / L) * 2 - 1, c = corpo([0.3, 0.3, x, -fase - velho], y);
        soma[v] += c;
        // Nada chega à borda do retalho, e nenhum degrau dentro dele.
        if (Math.hypot(x, y) >= 1) expect(c).toBeCloseTo(0, 6);
        if (i) expect(Math.abs(c - corpo([0.3, 0.3, x - 2 / L, -fase - velho], y))).toBeLessThan(0.35);
      }
    });
    expect(soma[0]).toBeGreaterThan(0);
    expect(soma[1]).toBeLessThan(soma[0] * 0.9);
  });

  it('no pulo seguinte o vapor velho some logo; os anéis não passam do teto', () => {
    const pulos = Array.from({ length: 12 }, (_v, i) => [i * 0.6, i, 0, i + 1, 0]);
    let juntas = 0;
    const a = rodar(8, pulos, (x, t, tufos) => {
      expect(x.vivos).toBeLessThanOrEqual(MAX_ANEIS);
      juntas = Math.max(juntas, tufos.length);
      if (t < 7 && (t % 0.6) > A.sucede_s + 0.02 && t > 0.6) expect(tufos.length).toBeLessThanOrEqual(TUFOS);
    });
    // Os dois convivem um instante: o velho esmaece, não é cortado.
    expect(juntas).toBeGreaterThan(TUFOS);
    expect(a.vivos).toBeGreaterThan(0);
    rodar(14, [PULO], (x, t) => {
      if (t > 13) expect(x.vivos).toBe(0);
    });
  });

  it('pulando sem parar, nenhuma peça some no ar de um quadro para outro', () => {
    let antes = 0;
    rodar(9, Array.from({ length: 15 }, (_v, i) => [i * 0.6, i, 0, i + 1, 0]), (_a, _t, _l, pecas) => {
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

  it('na ladeira segue o chão; o paredão o para; no barranco ele não mergulha', () => {
    for (const k of [-0.4, 0.4]) rodar(1.8, [PULO], (_a, _t, tufos) => tufos.forEach((p) => {
      expect(p.y - k * p.x).toBeGreaterThan(-0.05);
      // As duas pontas acompanham a ladeira: nenhuma entra nela.
      expect(Math.min(...p.folga(k))).toBeGreaterThan(-0.08);
      expect(p.y - k * p.x).toBeLessThan(V.sobe[1] + V.abre[1] * V.assenta + 0.15);
    }), { altura: (x) => k * x });
    // Muro de 6 m em x = 2,4: nada aparece depois dele, e o resto segue.
    let vistos = 0;
    for (let semente = 1; semente <= 12; semente++) rodar(1.8, [PULO], (_a, _t, tufos) => tufos.forEach((p) => {
      expect(p.x).toBeLessThan(2.4);
      if (p.x < -2.4) vistos++;
    }), { altura: (x) => (x > 2.4 ? 6 : 0), semente });
    expect(vistos).toBeGreaterThan(5);
    rodar(1.8, [PULO], (_a, _t, tufos) => tufos.forEach((p) => expect(p.y).toBeGreaterThan(-3)), { altura: (x) => (x > 2 ? -20 : 0) });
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
    rodar(4, [[0, 0, 0, 0, 0]], (_a, t, _l, pecas) => {
      // Até a primeira sumir, a ordem é fixa.
      if (t > 0.5 && pecas.length === PECAS_ANEL) pecas.forEach((p, i) => (l[i] ??= []).push(p));
    }, { semente });
    return l;
  };

  it('o rolo para antes do topo, e elas vão um pouco mais longe no rumo do pulo', () => {
    expect(anguloDoRolo(99, 5)).toBeLessThan(Math.PI);
    expect(bordaDoAnel(0)).toBeGreaterThan(bordaDoAnel(Math.PI) * 1.2);
  });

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
      expect(Math.max(...oitavas)).toBeGreaterThanOrEqual(2 * (PECAS_ANEL / 16));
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
      rodar(9, [PULO], (_a, t, _l, pecas) => {
        if (pecas.length !== quantas) antes.clear();
        quantas = pecas.length;
        pecas.forEach((p, i) => {
          const q = antes.get(i);
          // Aos 3 s o rolo já largou todas e nenhuma mais é empurrada.
          if (q && t > 3) sobe = Math.max(sobe, p.y - q.y);
          if (q) expect(Math.abs(p.y - q.y)).toBeLessThan(0.2);
          // Nem de lado: o paredão vale igual em todas as direções por que ela passa.
          if (q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.15);
          // A beira é lida em poucas direções: num barranco a prumo ela fura o chão (B134): até 0,66 m em 40 sorteios.
          expect(p.y).toBeGreaterThan(Math.min(altura(p.x - 0.7), altura(p.x), altura(p.x + 0.7)) - 0.7);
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
