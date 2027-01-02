/**
 * A FORÇA DO BISÃO: o que ele empurra, derruba e não move, a cabeçada e as patas firmes, no corpo e nos troncos de verdade, com
 * as árvores caídas que o mundo faz em várias sementes.
 */
import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANIMAIS, medidasDe } from '../src/sim/animal';
import { eixoDaCaida } from '../src/sim/caidas';
import { troncosNoChao, type CaidaDoPlano } from '../src/sim/corte';
import type { ColisorMundo } from '../src/sim/contato';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { bateEm, itemEm, pesoDoTronco, temCopa, troncoSolto, varaDasRaizes, varaDe } from '../src/sim/tronco_levado';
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
  antigas = todas.filter((t) => !temCopa(t));
  recentes = todas.filter(temCopa);
}, 120_000);

/** A caída deitada no plano, atravessada à frente dele, com o ponto `t` (0 a 1) dela em `(x, 20)`. */
function atravessada(de: CaidaDoPlano, x = 16, t = 0.5, giro = Math.PI / 2): CaidaDoPlano {
  const { dx, dz, L } = eixoDaCaida({ ...de, giro, x: 0, z: 0 });
  return { ...de, assenta: undefined, inclina: undefined, giro, y: 0, x: x - dx * L * t, z: 20 - dz * L * t };
}
const meio = (it: CaidaDoPlano): { x: number; z: number } => { const v = varaDe(it); return { x: v.x + (v.dx * v.L) / 2, z: v.z + (v.dz * v.L) / 2 }; };
const pedra = (x: number, z: number, raio: number, altura: number): ColisorMundo => ({ tipo: 'pedra', ax: x, az: z, bx: x, bz: z, raio, altura });
const { empurra, firma } = medidasDe('bisao');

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
    for (const de of [...antigas.slice(0, 3), ...recentes.slice(0, 2)]) for (const corre of [false, true]) {
      const it0 = atravessada(de), { L } = varaDe(it0), c = meio(it0), p = criarPalcoDaForca(flora, { troncos: [it0], arvores: [-0.35, 0, 0.35].map((k) => ({ x: c.x + 0.6, z: c.z + k * L, raio: 0.3, altura: 12 })) });
      const rota = [{ ...p.corpo.pos }, { x: 17 * 32, y: 640 }, { x: 24 * 32, y: 640 }];
      let presa = 0;
      p.m.comandos.tracar(rota, true);
      p.m.comandos.concluirTraco(rota, true);
      p.andar(12, null, corre, () => {
        const [t] = p.cena.troncos();
        presa += +(!!t && !p.troncos.solto(varaDe(t)));
      });
      expect(presa, 'prendeu').toBeGreaterThan(10);
      expect(p.trocas(), 'as listas da janela').toBeLessThanOrEqual(6);
      expect(p.corpo.emRota(), 'ficou parado nela').toBe(false);
      if (!corre) expect(p.aqui().x).toBeGreaterThan(22);
      p.corpo.pos = { x: 4 * 32, y: 640 };
      p.andar(0.5, null);
      expect(p.troncos.solto(varaDe(p.cena.troncos()[0]))).toBe(true);
    }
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
      p.parar();
      p.andar(3, null);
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
  const toque = golpesDe('bisao').toque!;
  it('tem preparo que se lê, e joga a caída à frente, a leve mais longe', () => {
    expect(toque.preparo_s).toBeGreaterThanOrEqual(0.25);
    const jogou = (de: CaidaDoPlano): number => {
      const it0 = atravessada(de, 11.3), p = criarPalcoDaForca(flora, { troncos: [it0] }), ela = { x: 10, z: 20, rx: 1, rz: 0, adiante: 0.8, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: 11, z: 20, alto: 0.5 }, alcanca: () => true };
      p.m.comandos.golpear(null);
      p.andar(3, null, false, () => p.corpo.golpes.passo(DT, 'bisao', ela, (x, z, r, _a, v) => p.troncos.alvos(x, z, r, v)));
      expect(p.eventos.filter((e) => e.startsWith('golpe:acerto'))).toHaveLength(1);
      expect(p.aqui()).toEqual({ x: 10, z: 20 });
      return meio(p.cena.troncos()[0]).x - meio(it0).x;
    };
    const leve = [...antigas].sort((a, b) => pesoDoTronco(a) - pesoDoTronco(b))[0], pesada = [...recentes].sort((a, b) => pesoDoTronco(b) - pesoDoTronco(a))[0];
    const a = jogou(leve), b = jogou(pesada);
    expect(a).toBeGreaterThan(0.6);
    expect(b).toBeGreaterThan(0.02);
    expect(a).toBeGreaterThan(b + 0.3);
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
