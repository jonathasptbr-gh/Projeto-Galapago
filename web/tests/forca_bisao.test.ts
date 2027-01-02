/**
 * A FORÇA DO BISÃO: o que ele empurra, derruba e não move, a cabeçada e as patas firmes, no corpo e nos troncos de verdade, com
 * as árvores caídas que o mundo faz em várias sementes.
 */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { ANIMAIS, medidasDe } from '../src/sim/animal';
import { assentar } from '../src/sim/arvore_deitada';
import { eixoDaCaida } from '../src/sim/caidas';
import { troncosNoChao, type CaidaDoPlano } from '../src/sim/corte';
import type { ColisorMundo } from '../src/sim/contato';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { golpesDe, type GolpeDoToque } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { bateEm, itemEm, pesoDoTronco, temRaizes, troncoSolto, varaDasRaizes, varaDe } from '../src/sim/tronco_levado';
import { Dedos } from './apoio/dedos';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDaForca, type Arvore } from './apoio/forca';
import { janelaComVegetacao } from './apoio/janelas_flora';
import { DT, Mesa } from './apoio/mesa';

const SEMENTES = [1, 7, 23, 42];
let flora: ReturnType<typeof criarFloraDeTeste>;
let antigas: CaidaDoPlano[], recentes: CaidaDoPlano[];
beforeAll(() => {
  const asset = floraDoJogo(), todas = SEMENTES.flatMap((s) => {
    const { mapa, veg } = janelaComVegetacao(s, 0, 0);
    return troncosNoChao(planejarFlora(mapa, veg, resumoDaFlora(asset)).itens);
  });
  flora = criarFloraDeTeste(asset);
  antigas = todas.filter((t) => !temRaizes(t));
  recentes = todas.filter(temRaizes);
}, 120_000);

/** A caída deitada no plano, atravessada à frente dele, com o ponto `t` (0 a 1) dela em `(x, 20)`. */
function atravessada(de: CaidaDoPlano, x = 16, t = 0.5, giro = Math.PI / 2): CaidaDoPlano {
  const { dx, dz, L } = eixoDaCaida({ ...de, giro, x: 0, z: 0 });
  return { ...de, assenta: undefined, inclina: undefined, giro, y: 0, x: x - dx * L * t, z: 20 - dz * L * t };
}
const meio = (it: CaidaDoPlano): { x: number; z: number } => { const v = varaDe(it); return { x: v.x + (v.dx * v.L) / 2, z: v.z + (v.dz * v.L) / 2 }; };
const pedra = (x: number, z: number, raio: number, altura: number): ColisorMundo => ({ tipo: 'pedra', ax: x, az: z, bx: x, bz: z, raio, altura });
const { empurra, firma } = medidasDe('bisao'), rumo = { x: 0, y: 0 };

describe('o que está solto', () => {
  it('há das duas, e a recente nunca é leve: nenhum outro animal a leva', () => {
    expect(antigas.length).toBeGreaterThan(8);
    expect(recentes.length).toBeGreaterThan(2);
    for (const t of recentes) expect(pesoDoTronco(t)).toBeGreaterThan(golpesDe('lobo').carrega!.maximo_kg);
  });

  it('toda caída sai da frente, andando e correndo; a mais pesada, mais devagar, e fica onde ele a deixou', () => {
    for (const [lista, n] of [[antigas, 6], [recentes, 4]] as const) for (const de of lista.slice(0, n)) {
      const foi: number[] = [];
      for (const corre of [false, true]) {
        const it0 = atravessada(de), p = criarPalcoDaForca(flora, { troncos: [it0] });
        p.andar(3, 0, corre);
        p.parar();
        p.andar(2, null);
        const a = p.cena.troncos()[0];
        expect(a, 'voltou às listas').toBeDefined();
        foi.push(meio(a).x - meio(it0).x);
        expect(p.eventos.filter((e) => /esbarrao/.test(e))).toEqual([]);
        // Ao se virar, ainda encosta; depois ela fica.
        const la = meio(a);
        p.andar(3, Math.PI);
        expect(Math.hypot(meio(p.cena.troncos()[0]).x - la.x, meio(p.cena.troncos()[0]).z - la.z)).toBeLessThan(0.15);
      }
      expect(foi[0]).toBeGreaterThan(0.8);
      expect(foi[1]).toBeGreaterThan(foi[0]);
    }
  });

  it('a maior pesa no passo, e empurrada pela ponta gira e pesa menos', () => {
    const pesadas = [...recentes].sort((a, b) => pesoDoTronco(b) - pesoDoTronco(a)), leve = [...antigas].sort((a, b) => pesoDoTronco(a) - pesoDoTronco(b))[0];
    const anda = (de: CaidaDoPlano, t: number): { x: number; giro: number } => {
      const it0 = atravessada(de, 13, t), p = criarPalcoDaForca(flora, { troncos: [it0] });
      p.andar(3, 0);
      const x = p.aqui().x;
      p.parar();
      p.andar(2, null);
      const a = varaDe(it0), b = varaDe(p.cena.troncos()[0]);
      return { x, giro: Math.abs(Math.asin(a.dx * b.dz - a.dz * b.dx)) };
    };
    const meioDela = anda(pesadas[0], 0.5), ponta = anda(pesadas[0], 0.08);
    expect(anda(leve, 0.5).x).toBeGreaterThan(meioDela.x + 0.8);
    expect(ponta.x).toBeGreaterThan(meioDela.x + 0.3);
    expect(meioDela.giro).toBeLessThan(0.15);
    expect(ponta.giro).toBeGreaterThan(0.4);
  });

  it.each(SEMENTES)('nada atravessa nada, nem sai da janela; semente %i', (s) => {
    const r = new Rng(s);
    let moveu = 0;
    for (let k = 0; k < 6; k++) {
      const de = [...antigas, ...recentes][r.int(0, antigas.length + recentes.length - 1)], it0 = atravessada(de, 16, r.range(0.1, 0.9), r.range(0.9, 2.2)), livre = (x: number, z: number): boolean => Math.hypot(x - 16, z - 20) > varaDe(it0).L && Math.hypot(x - 10, z - 20) > 2.5;
      const arvores: Arvore[] = [], pedras: ColisorMundo[] = [];
      for (let n = 0; n < 24; n++) {
        const x = r.range(8, 40), z = r.range(8, 32);
        if (!livre(x, z)) continue;
        if (r.next() < 0.6) arvores.push({ x, z, raio: r.range(0.15, 0.4), altura: 9 });
        else pedras.push(pedra(x, z, r.range(0.4, 1.2), r.range(0.7, 2)));
      }
      const p = criarPalcoDaForca(flora, { troncos: [it0], arvores, pedras }), { raio, raizes } = troncoSolto(it0);
      const rumo = r.range(-0.3, 0.3), corre = k % 2 === 0;
      let antes = p.aqui();
      const um = (): void => {
        const ela = p.aqui();
        expect(Math.hypot(ela.x - antes.x, ela.z - antes.z), 'o corpo saltou').toBeLessThan(0.3);
        antes = ela;
        for (const o of [...arvores, ...pedras.map((c) => ({ x: c.ax, z: c.az, raio: c.raio }))]) expect(Math.hypot(o.x - ela.x, o.z - ela.z), 'o corpo entrou').toBeGreaterThan(o.raio + 0.1);
      };
      p.andar(6, rumo, corre, um);
      p.parar();
      p.andar(2, null, false, um);
      const [a] = p.cena.troncos(), v = varaDe(a), b = meio(a);
      moveu += +(Math.hypot(b.x - meio(it0).x, b.z - meio(it0).z) > 0.3);
      for (const o of arvores) expect(bateEm(varaDe(it0), v, raio, [{ ax: o.x, az: o.z, bx: o.x, bz: o.z, raio: o.raio }]), 'numa árvore').toBe(false);
      for (const o of pedras) expect(bateEm(varaDe(it0), v, raio, [o]), 'numa pedra').toBe(false);
      if (raizes) for (const o of [...arvores.map((c) => ({ ax: c.x, az: c.z, bx: c.x, bz: c.z, raio: c.raio })), ...pedras]) expect(bateEm(varaDasRaizes(varaDe(it0), raizes), varaDasRaizes(v, raizes), raizes.raio, [o]), 'as raízes').toBe(false);
      for (const q of [v, { x: v.x + v.dx * v.L, z: v.z + v.dz * v.L }]) expect(q.x > 0.5 && q.x < 59.5 && q.z > 0.5 && q.z < 39.5, 'fora da janela').toBe(true);
    }
    expect(moveu).toBeGreaterThan(1);
  });

  it('a que não tem para onde ir prende uma vez só, e ele passa; longe dela, ela se solta', () => {
    let prenderam = 0, vezes = 0;
    for (const de of [...antigas.slice(0, 3), ...recentes.slice(0, 2)]) for (const corre of [false, true]) {
      const it0 = atravessada(de), { L } = varaDe(it0), c = meio(it0), p = criarPalcoDaForca(flora, { troncos: [it0], arvores: [-0.35, 0, 0.35].map((k) => ({ x: c.x + 1, z: c.z + k * L, raio: 0.3, altura: 12 })) });
      const rota = [{ ...p.corpo.pos }, { x: 17 * 32, y: 640 }, { x: 24 * 32, y: 640 }];
      let presa = 0;
      vezes++;
      p.m.comandos.tracar(rota, true);
      p.m.comandos.concluirTraco(rota, true);
      p.andar(12, null, corre, () => {
        const [t] = p.cena.troncos();
        presa += +(!!t && !p.troncos.solto(varaDe(t)));
      });
      // Correndo, a árvore de trás pode pará-lo antes de ela prender.
      if (!corre || !p.eventos.includes('esbarrao:arvore')) expect(presa, 'prendeu').toBeGreaterThan(10);
      prenderam += +(presa > 10);
      expect(p.trocas(), 'as listas da janela').toBeLessThanOrEqual(6);
      expect(p.corpo.emRota(), 'ficou parado nela').toBe(false);
      if (!corre) expect(p.aqui().x).toBeGreaterThan(22);
      p.corpo.pos = { x: 4 * 32, y: 640 };
      p.andar(0.5, null);
      expect(p.troncos.solto(varaDe(p.cena.troncos()[0]))).toBe(true);
    }
    expect(prenderam).toBeGreaterThan(vezes / 2);
  });

  it('na boca de outro, a que tem copa é pesada demais, também depois de empurrada', () => {
    const p = criarPalcoDaForca(flora, { troncos: [atravessada(recentes[0])] }), kg: number[] = [];
    const ver = (): void => { const { x, z } = meio(p.cena.troncos()[0]); p.troncos.alvos(x - 1.5, z, 3, (a) => void kg.push((a as unknown as { kg: number }).kg)); };
    ver();
    p.andar(3, 0);
    p.parar();
    p.andar(2, null);
    ver();
    expect(p.trocas()).toBeGreaterThan(1);
    expect(kg).toEqual([Infinity, Infinity]);
  });

  it('a copa segue apoiada nos galhos: a recente não desaba ao sair do lugar, nem onde fica', () => {
    for (const de of recentes.slice(0, 3)) for (const sobe of [0.1, 0.3]) {
      const deitada = atravessada(de), v = varaDe(deitada), it0 = itemEm(deitada, v, { y: 0, sobe }), p = criarPalcoDaForca(flora, { troncos: [it0] }), ponta = new Vector3(v.x + v.dx * v.L, sobe * v.L, v.z + v.dz * v.L);
      let antes: number | null = null, salto = 0;
      p.andar(3, 0, false, () => {
        const g = p.grupo();
        if (!g) return;
        const { y } = ponta.clone().applyMatrix4(g.matrix);
        if (antes !== null) salto = Math.max(salto, Math.abs(y - antes));
        antes = y;
      });
      p.parar();
      p.andar(2, null);
      const [fica] = p.cena.troncos()[0].inclina!;
      expect(salto).toBeLessThan(0.05);
      expect(-Math.tan(fica)).toBeCloseTo(sobe, 2);
    }
  });

  it('a que parou em cima de uma pedra baixa continua em cima dela quando o chão se relê', () => {
    const it0 = atravessada(antigas[0], 14), p = criarPalcoDaForca(flora, { troncos: [it0], pedras: [pedra(15.6, 20.4, 0.5, 0.3), pedra(15.6, 19.6, 0.5, 0.3), pedra(16.4, 20, 0.5, 0.3)] });
    let alto = 0;
    for (let k = 0; k < 40 && alto < 0.05; k++) {
      p.andar(0.2, 0);
      p.parar();
      p.andar(1.2, null);
      alto = p.cena.troncos()[0]?.y ?? 0;
    }
    expect(alto).toBeGreaterThan(0.05);
    p.troncos.mudou.lajes();
    expect(p.cena.troncos()[0].y).toBeCloseTo(alto, 2);
    // Empurrada de novo, passa por cima e desce do outro lado.
    for (let k = 0; k < 12; k++) {
      p.andar(0.4, 0);
      p.parar();
      p.andar(1.2, null);
      expect(p.troncos.solto(varaDe(p.cena.troncos()[0])), 'presa na pedra').toBe(true);
    }
    expect(meio(p.cena.troncos()[0]).x).toBeGreaterThan(17.5);
    expect(p.cena.troncos()[0].y).toBeLessThan(0.02);
  });

  it('na encosta, a recente do mapa sai do lugar sem desabar, com a ponta para cima, para baixo ou de lado', () => {
    for (const de of recentes.slice(0, 3)) for (const [gx, gz] of [[0, 0.2], [0, -0.2], [-0.2, 0], [0.12, 0.12]]) for (const giro of [Math.PI / 2, -Math.PI / 2]) {
      const chao = (x: number, z: number): number => 5 + gx * (x - 10) + gz * (z - 20), plano = atravessada(de, 16, 0.5, giro), v = varaDe(plano);
      const it0 = { ...plano, y: chao(plano.x, plano.z) - 0.02, assenta: assentar(plano.x, plano.z, giro, plano.escala[0], chao) ?? undefined }, p = criarPalcoDaForca(flora, { troncos: [it0], chao }), x = v.x + v.dx * v.L, z = v.z + v.dz * v.L;
      let pior = 0, viu = 0;
      p.andar(4, 0, false, () => {
        const g = p.grupo();
        if (!g) return;
        const ponta = new Vector3(x, chao(x, z), z).applyMatrix4(g.matrix);
        viu++;
        pior = Math.max(pior, Math.abs(ponta.y - chao(ponta.x, ponta.z)));
      });
      expect(viu).toBeGreaterThan(10);
      expect(pior, `a ponta saiu do chão (${gx}, ${gz})`).toBeLessThan(0.12);
    }
  });

  it('empurrada para a água, boia, e serve de ponte onde passa dela', () => {
    for (const de of [antigas[0], recentes[0]]) {
      const agua = (x: number): number => (x > 17 ? 0.25 : -9), chao = (x: number): number => (x > 17 ? -0.9 : 0);
      const p = criarPalcoDaForca(flora, { troncos: [atravessada(de, 15.5)], chao, agua });
      p.andar(5, 0, true);
      p.parar();
      p.andar(3, null);
      const a = p.cena.troncos()[0], { raio } = troncoSolto(a);
      if (meio(a).x < 18.5) continue;
      expect(a.y).toBeGreaterThan(-0.9 + raio);
    }
  });

  it('o corpo não entra nela enquanto a empurra, e as listas da janela só se refazem ao soltar e ao parar', () => {
    for (const de of [...antigas.slice(0, 4), ...recentes.slice(0, 3)]) for (const corre of [false, true]) {
      const p = criarPalcoDaForca(flora, { troncos: [atravessada(de, 16, 0.3)] });
      let [x, z] = [p.aqui().x, p.aqui().z];
      p.andar(3, 0, corre, () => {
        const a = p.aqui();
        expect(Math.hypot(a.x - x, a.z - z)).toBeLessThan(0.3);
        ({ x, z } = a);
      });
      p.parar();
      p.andar(2, null);
      expect(p.trocas()).toBeLessThanOrEqual(4);
    }
  });
});

describe('o que está de pé', () => {
  const PEQUENA: Arvore = { x: 16, z: 20.05, raio: empurra!.derruba.raio_m - 0.02, altura: empurra!.derruba.alto_m - 0.5 };
  it('correndo derruba a pequena, no rumo em que vai, e segue; andando, não', () => {
    for (const s of SEMENTES) {
      const r = new Rng(s), p = criarPalcoDaForca(flora, { arvores: [{ ...PEQUENA, z: 20 + r.range(-0.2, 0.2), raio: r.range(0.03, 0.12), altura: r.range(1.5, 5) }] });
      p.andar(3, 0, true);
      expect(p.caidas).toHaveLength(1);
      expect(p.caidas[0].rumo.x).toBeGreaterThan(0.95);
      expect(p.eventos.filter((e) => e === 'derruba:arvore')).toHaveLength(1);
      expect(p.eventos).not.toContain('esbarrao:arvore');
      expect(p.aqui().x).toBeGreaterThan(22);
      const a = criarPalcoDaForca(flora, { arvores: [PEQUENA] });
      a.andar(3, 0);
      expect(a.caidas).toEqual([]);
    }
  });
  it('correu, parou e andou: andando, a pequena não cai e na grande ele não bate', () => {
    for (const raio of [0.1, 0.3]) {
      const p = criarPalcoDaForca(flora, { arvores: [{ x: 26, z: 20.05, raio, altura: raio < 0.2 ? 4 : 12 }] });
      p.andar(1, 0, true);
      // Só o dedo solta: ele ainda anda no embalo, e é dele que a corrida não pode sobrar.
      p.m.comandos.dirigir({ x: 0, y: 0 }, 'trote');
      p.andar(3, null);
      expect(p.corpo._inerciaCorrendo, 'parou no embalo da corrida').toBe(true);
      expect(p.aqui().x).toBeLessThan(24);
      expect(p.corpo.correndo()).toBe(false);
      p.andar(5, 0);
      expect(p.aqui().x).toBeGreaterThan(24.5);
      expect(p.caidas).toEqual([]);
      expect(p.eventos.filter((e) => /esbarrao|derruba/.test(e))).toEqual([]);
    }
  });
  it.each([['grossa', { raio: 0.3, altura: 12 }], ['fina e alta', { raio: 0.1, altura: 9 }], ['baixa e grossa', { raio: 0.2, altura: 4 }]])('na grande demais (%s) ele bate e para', (_n, a) => {
    const p = criarPalcoDaForca(flora, { arvores: [{ x: 16, z: 20.05, ...a }] });
    p.andar(1.6, 0, true);
    expect(p.caidas).toEqual([]);
    expect(p.eventos.filter((e) => e === 'esbarrao:arvore')).toHaveLength(1);
    expect(p.aqui().x).toBeLessThan(16 - a.raio);
  });
  it('na rocha alta também; a mais baixa que as pernas ele passa por cima, e sobe nela', () => {
    const alta = criarPalcoDaForca(flora, { pedras: [pedra(16, 20, 0.8, 1.2)] });
    alta.andar(1.6, 0, true);
    expect(alta.eventos).toContain('esbarrao:pedra');
    expect(alta.aqui().x).toBeLessThan(15.2);
    const baixa = criarPalcoDaForca(flora, { pedras: [pedra(16, 20, 0.6, 0.4)] });
    let alto = 0, antes = 0, salto = 0;
    baixa.andar(3, 0, false, () => {
      const y = baixa.corpo.sobreOBaixo(baixa.corpo.pos, baixa.mundo);
      salto = Math.max(salto, Math.abs(y - antes));
      alto = Math.max(alto, (antes = y));
    });
    expect(baixa.aqui().x).toBeGreaterThan(17);
    expect(alto).toBeCloseTo(0.4, 1);
    expect(salto).toBeLessThan(0.12);
    expect(baixa.eventos.filter((e) => /esbarrao/.test(e))).toEqual([]);
  });
  it('o caminho traçado chega ao fim no meio de tudo, andando e correndo', () => {
    for (const s of SEMENTES) for (const corre of [false, true]) {
      const r = new Rng(s), arvores: Arvore[] = [], pedras: ColisorMundo[] = [];
      for (let k = 0; k < 40; k++) {
        const x = r.range(13, 42), z = r.range(12, 28);
        if (Math.hypot(x - 44, z - 20) < 3) continue;
        if (r.next() < 0.6) arvores.push({ x, z, raio: r.range(0.13, 0.4), altura: 9 });
        else pedras.push(pedra(x, z, r.range(0.3, 1.4), r.range(0.3, 2)));
      }
      const p = criarPalcoDaForca(flora, { arvores, pedras }), fim = { x: 44 * 32, y: 640 };
      const tracar = (): void => { const a = p.corpo.pos, rota = [{ ...a }, { x: (a.x + fim.x) / 2, y: 640 }, fim]; p.m.comandos.tracar(rota, true); p.m.comandos.concluirTraco(rota, true); };
      tracar();
      let t = 0;
      for (; t < 40 && Math.hypot(p.aqui().x - 44, p.aqui().z - 20) > 1; t += 0.25) {
        p.andar(0.25, null, corre);
        if (!p.corpo.emRota()) tracar();
      }
      expect(t, `semente ${s}, ${corre ? 'correndo' : 'andando'}`).toBeLessThan(40);
    }
  });
});

describe('dois toques, parado: as patas firmes', () => {
  const golpe = { x: -1, y: 0 };
  it('nada o move enquanto duram, e depois sim; andar as solta', () => {
    const p = criarPalcoDaForca(flora, {});
    expect(p.m.comandos.pular()).toBe('ok: firmou');
    p.andar(0.3, null);
    const de = p.aqui();
    expect(p.corpo.forca.postura()).toMatchObject({ qual: 'firma', quanto: 1 });
    p.corpo.levarGolpe(golpe, 400, 1);
    p.andar(0.4, null);
    expect(p.aqui()).toEqual(de);
    expect(p.eventos).toContain('firma:aguenta');
    p.andar(firma!.dura_s, null);
    expect(p.corpo.firme()).toBe(false);
    p.corpo.levarGolpe(golpe, 400, 1);
    p.andar(0.4, null);
    expect(p.aqui().x).toBeLessThan(de.x - 0.2);
    const q = criarPalcoDaForca(flora, {});
    q.m.comandos.pular();
    q.andar(0.3, 0);
    expect(q.corpo.firme()).toBe(false);
    expect(q.aqui().x).toBeGreaterThan(10.1);
  });
  it('toques metralhados não golpeiam nem emendam, com ele parado ou andando', () => {
    for (const anda of [false, true]) for (const cada of [5, 7, 9, 12]) {
      const m = new Dedos(), pedidos: string[] = [];
      m.corpo.vestir('bisao');
      const golpear = m.corpo.golpear.bind(m.corpo);
      m.corpo.golpear = (p) => { const r = golpear(p); pedidos.push(r); return r; };
      for (let k = 0; k * DT < 5; k++) {
        if (anda) m.comandos.dirigir({ x: 1, y: 0 }, 'trote');
        if (k % cada === 0) m.descer({ x: 600, y: 300 });
        else if (k % cada === 2) m.soltar();
        m.quadro();
      }
      expect(pedidos.filter((r) => r.startsWith('ok')), `a cada ${cada} quadros, ${anda ? 'andando' : 'parado'}`).toEqual([]);
    }
  });
});

describe('a cabeçada', () => {
  const toque = golpesDe('bisao').toque as GolpeDoToque;
  /** Um toque diante da caída, com a regra lendo o corpo a cada `quadros` passos dele: o vão da testa à casca no golpe (m), o que ela andou até ali e no passo seguinte, e os passos dele. */
  function cabecear(p: ReturnType<typeof criarPalcoDaForca>, quadros = 1) {
    const meioX = (): number => { const g = p.grupo(), it = p.cena.troncos()[0]; return g ? new Vector3(...emRepouso).applyMatrix4(g.matrix).x : meio(it).x; };
    const ini = meio(p.cena.troncos()[0]), emRepouso = [ini.x, 0, ini.z] as const, raio = troncoSolto(p.cena.troncos()[0]).raio, passos: number[] = [];
    let vao = NaN, antes = NaN, depois = NaN, n = 0, x = p.aqui().x;
    p.m.comandos.golpear(null);
    p.andar(3, null, false, () => {
      const ela = p.aqui();
      passos.push(Math.abs(ela.x - x));
      x = ela.x;
      if (!Number.isNaN(antes) && Number.isNaN(depois)) depois = meioX() - ini.x;
      if (++n % quadros) return;
      const ja = p.corpo.drenarEventos().length, la = meioX();
      p.corpo.golpes.passo(DT * quadros, 'bisao', { ...ela, rx: p.corpo.olhar.x, rz: p.corpo.olhar.y, adiante: 0.8, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: ela.x + 1, z: ela.z, alto: 0.5 }, alcanca: () => true }, (cx, cz, r, _a, v) => p.troncos.alvos(cx, cz, r, v));
      const novos = p.corpo.drenarEventos();
      p.eventos.push(...novos);
      if (ja || !novos.some((e) => e.startsWith('golpe:acerto'))) return;
      vao = la - raio - ela.x - toque.testa_m!;
      antes = Math.abs(la - ini.x);
    });
    return { acertos: p.eventos.filter((e) => e.startsWith('golpe:acerto')), vao, antes, depois, passos, it0: ini.x, fim: meio(p.cena.troncos()[0]).x };
  }
  it('tem preparo que se lê, e joga a caída à frente, a leve mais longe', () => {
    expect(toque.preparo_s).toBeGreaterThanOrEqual(0.25);
    const jogou = (de: CaidaDoPlano): number => {
      const p = criarPalcoDaForca(flora, { troncos: [atravessada(de, 11.3)] }), { it0, acertos, fim } = cabecear(p);
      expect(acertos).toHaveLength(1);
      return fim - it0;
    };
    const leve = [...antigas].sort((a, b) => pesoDoTronco(a) - pesoDoTronco(b))[0], pesada = [...recentes].sort((a, b) => pesoDoTronco(b) - pesoDoTronco(a))[0];
    const a = jogou(leve), b = jogou(pesada);
    expect(a).toBeGreaterThan(0.6);
    expect(b).toBeGreaterThan(0.02);
    expect(a).toBeGreaterThan(b + 0.3);
  });

  it('a testa encosta na casca no quadro do golpe, de longe e de perto, e é nele que a caída começa a andar', () => {
    for (const de of [...antigas.slice(0, 4), ...recentes.slice(0, 2)]) for (const longe of [0.8, 1.1, 1.45]) for (const quadros of [1, 2, 4]) {
      const x = 10 + longe + troncoSolto(de).raio, p = criarPalcoDaForca(flora, { troncos: [atravessada(de, x)] }), { acertos, vao, antes, depois, passos } = cabecear(p, quadros);
      expect(acertos, `a ${x}`).toHaveLength(1);
      expect(Math.abs(vao), `o vão, a ${x}`).toBeLessThan(0.05);
      expect(antes, 'andou sozinha').toBeLessThan(1e-6);
      expect(depois).toBeGreaterThan(0.001);
      expect(Math.max(...passos), 'o corpo saltou').toBeLessThanOrEqual(toque.chega_m_s / 60 + 1e-6);
    }
  });

  it('de lado ou de costas para ele, primeiro se vira, e então bate; depois segue para onde está virado', () => {
    for (const graus of [35, 80, 135, 180]) for (const jeito of ['parado', 'andando', 'no embalo'] as const) {
      const p = criarPalcoDaForca(flora, {}), a = (graus * Math.PI) / 180;
      if (jeito !== 'parado') p.andar(0.6, 0, jeito === 'no embalo');
      if (jeito === 'no embalo') p.m.comandos.dirigir({ x: 0, y: 0 }, 'trote');
      const ini = p.aqui(), bicho = { tipo: 'bicho', id: 'b', pos: { x: ini.x + 1.3 * Math.cos(a), y: ini.z + 1.3 * Math.sin(a) }, alto: 0, raio: 0.16, kg: 1, segura: false, miudo: false, caido: false, empurrar: () => {} } as unknown as AlvoDeGolpe;
      // Andando, só o que está no leque; e o que ficou fora dele, não.
      if (jeito !== 'parado' && graus > 50) continue;
      p.corpo.golpear({ x: bicho.pos.x, z: bicho.pos.y });
      let antes = ini, olhar = { ...p.corpo.olhar }, giro = 0, depois = 0, bateu = false;
      p.andar(3, null, false, () => {
        const ela = p.aqui(), v = Math.hypot(ela.x - antes.x, ela.z - antes.z) / DT, { x, y } = p.corpo.olhar;
        giro = Math.max(giro, Math.acos(Math.min(1, x * olhar.x + y * olhar.y)));
        if (bateu) depois = Math.max(depois, v);
        [antes, olhar] = [ela, { x, y }];
        p.corpo.drenarEventos();
        p.corpo.golpes.passo(DT, 'bisao', { ...ela, rx: x, rz: y, adiante: 0.8, alto: 0, parado: !p.corpo.emDeslocamento(), corre: false, bote: false, pousou: false, boca: { x: ela.x, z: ela.z, alto: 0.5 }, alcanca: () => true }, (_x, _z, _r, _a, ver) => ver(bicho));
        const novos = p.corpo.drenarEventos();
        p.eventos.push(...novos);
        bateu ||= novos.some((e) => e.startsWith('golpe:acerto'));
        if (p.corpo.golpes.encara(rumo)) p.corpo.encarar(rumo, DT);
      });
      expect(bateu, `${graus}°, ${jeito}`).toBe(true);
      expect(giro, `virou de um quadro para outro, ${graus}°, ${jeito}`).toBeLessThan(0.2);
      if (jeito !== 'andando') expect(depois, `o embalo voltou, ${graus}°`).toBeLessThan(0.3);
    }
  });

  it('com o alvo quase debaixo dele, não há para onde se virar: ele não fica preso', () => {
    for (const graus of [0, 90, 180]) for (const longe of [0.1, 0.2, 0.29]) {
      const p = criarPalcoDaForca(flora, {}), a = (graus * Math.PI) / 180, { x, z } = p.aqui();
      const bicho = { tipo: 'bicho', id: 'b', pos: { x: x + longe * Math.cos(a), y: z + longe * Math.sin(a) }, alto: 0, raio: 0.16, kg: 1, segura: false, miudo: false, caido: false, empurrar: () => {} } as unknown as AlvoDeGolpe;
      p.corpo.golpear(null);
      let s = 0;
      p.andar(2, null, false, () => {
        const ela = p.aqui();
        p.corpo.golpes.passo(DT, 'bisao', { ...ela, rx: p.corpo.olhar.x, rz: p.corpo.olhar.y, adiante: 0.8, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: ela.x, z: ela.z, alto: 0.5 }, alcanca: () => true }, (_x, _z, _r, _a, ver) => ver(bicho));
        if (p.corpo.golpes.encara(rumo)) p.corpo.encarar(rumo, DT);
        s += +p.corpo.golpes.ocupa * DT;
      });
      expect(s, `a ${longe} m, ${graus}°`).toBeLessThan(toque.preparo_s + toque.volta_s + 0.4);
    }
  });

  it('correndo, com alvo na frente, a corrida não acaba nem para', () => {
    const p = criarPalcoDaForca(flora, {});
    p.andar(0.6, 0, true);
    const bicho = { tipo: 'bicho', id: 'b', pos: { x: p.aqui().x + 1.4, y: 20 }, alto: 0, raio: 0.16, kg: 1, segura: false, miudo: false, caido: false, empurrar: () => {} } as unknown as AlvoDeGolpe;
    p.m.comandos.golpear(null);
    let antes = p.aqui().x;
    p.andar(0.5, 0, false, () => {
      const ela = p.aqui();
      expect(ela.x - antes).toBeGreaterThan(0.05);
      antes = ela.x;
      p.corpo.golpes.passo(DT, 'bisao', { ...ela, rx: 1, rz: 0, adiante: 0.8, alto: 0, parado: false, corre: true, bote: false, pousou: false, boca: { x: ela.x, z: ela.z, alto: 0.5 }, alcanca: () => true }, (_x, _z, _r, _a, ver) => ver(bicho));
    });
    expect(p.corpo.correndo()).toBe(true);
  });

  it('o que ela não alcança não se move: longe demais, atrás dele, ou com uma pedra na frente da investida', () => {
    const de = [...antigas].sort((a, b) => pesoDoTronco(a) - pesoDoTronco(b))[0];
    for (const [x, pedras] of [[12.2, []], [8.9, []], [11.6, [pedra(10.75, 20, 0.35, 0.55)]]] as const) {
      const { acertos, it0, fim } = cabecear(criarPalcoDaForca(flora, { troncos: [atravessada(de, x)], pedras: [...pedras] }));
      expect(acertos, `a ${x}`).toEqual([]);
      expect(fim - it0).toBeCloseTo(0, 6);
    }
  });
});

describe('os outros', () => {
  it('sem força nos dados, o corpo anda igual com e sem o mundo que cede', () => {
    for (const animal of ANIMAIS.filter((a) => !medidasDe(a).empurra)) for (const s of SEMENTES) {
      const anda = (cede: boolean): unknown => {
        const r = new Rng(s), arvores = Array.from({ length: 30 }, () => ({ x: r.range(13, 40), z: r.range(12, 28), raio: r.range(0.05, 0.3), altura: r.range(2, 9) }));
        const p = criarPalcoDaForca(flora, { animal, arvores, troncos: [atravessada(antigas[s % antigas.length])] });
        if (!cede) p.corpo.forca.mundo = null;
        p.andar(2, 0.1);
        p.andar(2, 0, true);
        return [p.aqui(), p.eventos, p.caidas, p.trocas()];
      };
      expect(anda(true), animal).toEqual(anda(false));
    }
    expect(new Mesa().corpo.forca.postura()).toBeNull();
  });
});
