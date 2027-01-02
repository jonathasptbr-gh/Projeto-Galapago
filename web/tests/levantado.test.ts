import { describe, expect, it } from 'vitest';
import { MODO_PECA, type LeChao } from '../src/sim/ar_vento';
import { Levantado, MAX_FIOS, MAX_GRAOS, PONTOS_FIO, type QuadroLevantado } from '../src/sim/levantado';
import type { AmostraChao, VentoDoQuadro } from '../src/sim/vento_visivel';
import { GRAMADO, chaoDoVento } from './apoio/chao_do_vento';

const O = { x: 0, y: 0, z: 0 };
const vento = (forca: number, o: Partial<VentoDoQuadro> = {}): VentoDoQuadro =>
  ({ bandas: Float32Array.from([0, forca, 1e-9, 0, ...new Array(12).fill(0)]), base: 0.2, dirX: 1, dirZ: 0, sopro: new Float32Array(8), ...o });
const VENTANIA = vento(1.5);
const SECO = chaoDoVento({ terra: 1 }), ROCHA = chaoDoVento({ rocha: 1 }), AGUA = chaoDoVento({ agua: true });

interface Visto { fios: { x: number; y: number; z: number; alfa: number; meia: number }[][]; graos: { x: number; y: number; z: number; modo: number }[] }
/** Roda e devolve a soma dos vivos por quadro; `ver` recebe o desenho. */
function rodar(segundos: number, v: (t: number) => VentoDoQuadro, chao: AmostraChao | LeChao, o: { semente?: number; quadro?: Partial<QuadroLevantado>; ver?: (d: Visto, t: number) => void } = {}) {
  const l = new Levantado(o.semente), le: LeChao = typeof chao === 'function' ? chao : () => chao, soma = { fios: 0, gotas: 0, pedrinhas: 0 };
  const pos = new Float32Array(MAX_FIOS * PONTOS_FIO * 3), outro = pos.slice(), cor = pos.slice(), fita = new Float32Array(MAX_FIOS * PONTOS_FIO * 4);
  const gp = new Float32Array(MAX_GRAOS * 3), gc = new Float32Array(MAX_GRAOS * 4), gf = gp.slice();
  let leituras = 0;
  for (let i = 0; i < segundos * 60; i++) {
    l.atualizar({ dt: 1 / 60, foco: O, vento: v(i / 60), ...o.quadro }, (x, z) => (leituras++, le(x, z)));
    const q = l.quantos;
    for (const k of ['fios', 'gotas', 'pedrinhas'] as const) soma[k] += q[k];
    expect(q.fios).toBeLessThanOrEqual(MAX_FIOS);
    expect(q.gotas + q.pedrinhas).toBeLessThanOrEqual(MAX_GRAOS);
    if (!o.ver) continue;
    const n = l.preencherFios(O, pos, outro, fita, cor), m = l.preencherGraos(O, gp, gc, gf);
    expect([...pos, ...outro, ...fita, ...cor, ...gp, ...gc].every(Number.isFinite)).toBe(true);
    o.ver({
      fios: Array.from({ length: n }, (_v, f) => Array.from({ length: PONTOS_FIO }, (_w, j) => {
        const k = f * PONTOS_FIO + j;
        return { x: pos[k * 3], y: pos[k * 3 + 1], z: pos[k * 3 + 2], alfa: fita[k * 4 + 1], meia: fita[k * 4] };
      })),
      graos: Array.from({ length: m }, (_v, k) => ({ x: gp[k * 3], y: gp[k * 3 + 1], z: gp[k * 3 + 2], modo: gf[k * 3 + 2] })),
    }, i / 60);
  }
  return { ...soma, leituras, l };
}

describe('o que o vento levanta de cada chão', () => {
  it('na brisa nada sai, e o chão nem é lido', () => {
    expect(rodar(10, () => vento(0.6), SECO)).toMatchObject({ fios: 0, gotas: 0, pedrinhas: 0, leituras: 0 });
  });

  it('terra nua, só poeira; rocha, poeira e pedrinhas; água, só respingos; grama e neve, nada', () => {
    const r = (c: AmostraChao) => rodar(8, () => VENTANIA, c);
    expect(r(SECO)).toMatchObject({ gotas: 0, pedrinhas: 0 });
    expect(r(SECO).fios).toBeGreaterThan(1000);
    expect(r(ROCHA).fios).toBeGreaterThan(500);
    expect(r(ROCHA).pedrinhas).toBeGreaterThan(500);
    expect(r(AGUA)).toMatchObject({ fios: 0, pedrinhas: 0 });
    expect(r(AGUA).gotas).toBeGreaterThan(500);
    for (const c of [GRAMADO, chaoDoVento({ terra: 1, neve: 1 })]) expect(r(c)).toMatchObject({ fios: 0, gotas: 0, pedrinhas: 0 });
  });

  it('na onda do pulo o chão em manchas responde mais, a 60 e a 30 quadros', () => {
    // Uma faixa de 1 m em cada 3: num chão assim, sem a pressa da onda saíam uns 23 fios no pico.
    const faixas: LeChao = (x) => (Math.abs(x + 90) % 3 < 1 ? SECO : GRAMADO);
    const pico = (qps: number): number => {
      let soma = 0;
      for (let semente = 1; semente <= 16; semente++) {
        const l = new Levantado(semente);
        let p = 0;
        for (let i = 0; i < qps; i++) {
          l.atualizar({ dt: 1 / qps, foco: O, vento: vento(0, { sopro: Float32Array.from([-1, 0, 1, 0, i / qps, 2.2, 5.5, 0]) }) }, faixas);
          p = Math.max(p, l.quantos.fios);
        }
        soma += p / 16;
      }
      return soma;
    };
    expect(pico(60)).toBeGreaterThan(29);
    expect(pico(30)).toBeGreaterThan(0.85 * pico(60));
  });

  it('mais força, mais poeira; mais umidade, menos', () => {
    const fios = (f: number, umidade: number, base = 0.2): number => rodar(12, () => vento(f, { base }), { ...SECO, umidade }).fios;
    const normal = fios(1.2, 0);
    expect(normal).toBeGreaterThan(1.4 * fios(0.9, 0));
    expect(fios(1.2, 0.4)).toBeLessThan(0.7 * normal);
    expect(fios(1.2, 0.4)).toBeGreaterThan(0);
    expect(fios(2.2, 0.6)).toBe(0);
    // O teto acompanha a força: também com o chão todo nu, o vento mais forte levanta mais, e a rajada sozinha tira pouco da água.
    expect(fios(1.2, 0, 2)).toBeGreaterThan(1.3 * normal);
    const gotas = (base: number): number => rodar(12, () => vento(1.2, { base }), AGUA).gotas;
    expect(gotas(0.2)).toBeLessThan(0.5 * gotas(2));
    expect(gotas(0.2)).toBeGreaterThan(0);
  });

  it('o pulo levanta pela mesma conta, na crista, para fora, e perde o embalo', () => {
    const vistos: number[] = [];
    const sopro = (t: number): VentoDoQuadro => vento(0, { base: 0, sopro: Float32Array.from(t < 1.6 ? [0, 0, 0, 0, t, 2.2, 5.5, 0] : new Array<number>(8).fill(0)) });
    const q = rodar(3, sopro, SECO, { ver: ({ fios }) => { for (const f of fios) vistos.push(Math.hypot(f[0].x, f[0].z) - Math.hypot(f[PONTOS_FIO - 1].x, f[PONTOS_FIO - 1].z)); } });
    expect(q.fios).toBeGreaterThan(300);
    expect(vistos.filter((d) => d > 0).length / vistos.length).toBeGreaterThan(0.9);
    expect(q.l.quantos).toMatchObject({ fios: 0 });
  });
});

describe('a poeira é rala, fina e rente ao chão', () => {
  it('fios estreitos e baixos, na ladeira também, no rumo do vento', () => {
    const ladeira: LeChao = (x) => ({ ...SECO, y: 0.4 * x });
    for (let semente = 1; semente <= 4; semente++) rodar(5, () => VENTANIA, ladeira, { semente, ver: ({ fios }) => {
      for (const f of fios) {
        expect(f[0].x - f[PONTOS_FIO - 1].x).toBeGreaterThan(0.7);
        for (const p of f) {
          expect(p.meia).toBeLessThan(0.21);
          expect(p.y - 0.4 * p.x).toBeGreaterThan(-0.05);
          expect(p.y - 0.4 * p.x).toBeLessThan(0.26);
        }
      }
    } });
  });

  it('apaga antes de sair do chão nu: nada sobre a grama, a água ou o úmido', () => {
    // Uma faixa nua de 4 m, com cada vizinho num teste.
    for (const fora of [GRAMADO, AGUA, { ...SECO, umidade: 0.6 }]) {
      let vistos = 0;
      rodar(10, () => VENTANIA, (x) => (Math.abs(x) < 2 ? SECO : fora), { ver: ({ fios }) => {
        for (const p of fios.flat()) if (p.alfa > 0.02) {
          vistos++;
          expect(Math.abs(p.x)).toBeLessThan(2.05);
        }
      } });
      expect(vistos).toBeGreaterThan(100);
    }
  });

  it('entra e sai sem piscar', () => {
    let antes = 0;
    rodar(8, () => VENTANIA, SECO, { ver: ({ fios }) => {
      const agora = fios.flat().reduce((s, p) => s + p.alfa, 0);
      // Um fio inteiro soma ~2,6: nenhum salto do tamanho de dois.
      expect(Math.abs(agora - antes)).toBeLessThan(5);
      antes = agora;
    } });
  });
});

describe('os grãos', () => {
  it('a gota sobe da lâmina, vai com o vento e cai; a pedrinha salta baixo e não fura o chão', () => {
    let alta = 0, longe = 0;
    rodar(6, () => VENTANIA, AGUA, { ver: ({ graos }) => { for (const g of graos) alta = Math.max(alta, g.y); } });
    expect(alta).toBeGreaterThan(0.12);
    expect(alta).toBeLessThan(0.6);
    alta = 0;
    const degrau: LeChao = (x) => ({ ...ROCHA, y: x > 1 ? 0.3 : 0 });
    rodar(6, () => VENTANIA, degrau, { ver: ({ graos }) => { for (const g of graos) { alta = Math.max(alta, g.y); longe = Math.max(longe, g.x); expect(g.y).toBeGreaterThanOrEqual(0); } } });
    expect(alta).toBeLessThan(0.45);
    expect(longe).toBeGreaterThan(5);
  });

  it('a pedrinha some na água e para no paredão, e o fio não o sobe', () => {
    const beira: LeChao = (x) => (x > 1 ? AGUA : ROCHA), muro: LeChao = (x) => ({ ...ROCHA, y: x > 1 ? 4 : 0 });
    // Relido a cada `reler_chao`: ela passa no máximo um passo.
    rodar(8, () => VENTANIA, beira, { ver: ({ graos }) => { for (const g of graos) if (g.modo === MODO_PECA.pedrinha) expect(g.x).toBeLessThan(1.7); } });
    const altos = new Set<boolean>();
    rodar(8, () => VENTANIA, muro, { ver: ({ graos, fios }) => {
      for (const y of [...graos.map((g) => g.y), ...fios.flat().filter((p) => p.alfa > 0.02).map((p) => p.y)]) {
        expect(y < 0.6 || y > 3.9).toBe(true);
        altos.add(y > 3.9);
      }
    } });
    expect(altos.size).toBe(2);
  });

  it('fora da janela não há chão, e o teleporte não leva nada junto', () => {
    expect(rodar(4, () => VENTANIA, () => null)).toMatchObject({ fios: 0, gotas: 0, pedrinhas: 0 });
    const { l } = rodar(3, () => VENTANIA, ROCHA);
    expect(l.quantos.fios).toBeGreaterThan(0);
    l.atualizar({ dt: 1 / 60, foco: { x: 500, z: 0 }, vento: vento(0) }, () => ROCHA);
    expect(l.quantos).toEqual({ fios: 0, gotas: 0, doCorpo: 0, pedrinhas: 0, gravetos: 0 });
  });

  it('no modo simples sai metade, sem pedrinhas; e a mesma semente dá o mesmo ar', () => {
    const cheio = rodar(12, () => VENTANIA, ROCHA), simples = rodar(12, () => VENTANIA, ROCHA, { quadro: { simples: true } });
    expect(simples.pedrinhas).toBe(0);
    expect(simples.fios).toBeLessThan(0.7 * cheio.fios);
    expect(rodar(12, () => VENTANIA, ROCHA)).toMatchObject({ fios: cheio.fios, pedrinhas: cheio.pedrinhas });
  });
});
