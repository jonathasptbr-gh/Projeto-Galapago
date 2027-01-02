/** B119: o pulo automático cai no pouso que escolheu ao sair: não recua no chão, e o tiro pedido no ar espera por ele. */
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { add, distance, dot, fromAngle, mul, sub, type Vec2, v2 } from '../src/sim/vec';
import { oLoboNaoSeDesvia } from './apoio/sem_desvio';
import { chaoDoLugar, PX } from './apoio/subida_barranco';

const DT = 1 / 60;

function corpo(p: Vec2, semente: number): Corpo {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c.pos = { ...p };
  return c;
}

/** O traço de `n` passos de 6 px que sai de `p` no rumo `a` e, do décimo em diante, vira `giro` por passo. */
function curva(p: Vec2, a: number, giro: number, n: number): Vec2[] {
  const t = [{ ...p }];
  for (let i = 0; i < n; i++) t.push(add(t[i], mul(fromAngle(a + giro * Math.max(0, i - 10)), 6)));
  return t;
}

function traca(c: Corpo, m: Mundo, pontos: Vec2[], correr: boolean): boolean {
  if (!c.tracar(pontos, m, true).startsWith('ok')) return false;
  c.dedoNoTraco = false;
  if (correr) c.comandar({ acao: 'segurar' }, m, []);
  return true;
}

/** O pulo automático visto de fora; distâncias em u, passos em px. `recuou` e `avancou` são do quadro do pouso. */
interface Pulo { tipo: string; de: Vec2; caiu: Vec2; voou: number; recuou: number; avancou: number; menor: number; maior: number }

/** Anda até `seg` s e devolve os pulos automáticos; `noVoo` recebe a fração do arco a cada quadro no ar. */
function pulos(c: Corpo, m: Mundo, seg: number, noVoo?: (u: number) => void, dt = (): number => DT): Pulo[] {
  const r: Pulo[] = [];
  let p: Pulo | null = null, rumo = v2(0, 0);
  for (let t = 0; t < seg && (c.emRota() || c.noAr()); t += DT) {
    const antes = { ...c.pos };
    c.passo(dt(), m, []);
    const ev = c.drenarEventos(), anda = sub(c.pos, antes), l = distance(c.pos, antes);
    if (p && ev.includes('pulo:off')) {
      r.push({ ...p, caiu: antes, voou: distance(antes, p.de) / PX, recuou: Math.max(0, -dot(anda, rumo)) / PX, avancou: dot(anda, rumo) / PX });
      p = null;
    }
    const novo = ev.find((e) => /^pulo:(degrau|obstaculo|encosta)/.test(e));
    if (novo) p = { tipo: novo.split(':')[1], de: antes, caiu: antes, voou: 0, recuou: 0, avancou: 0, menor: Infinity, maior: 0 };
    if (!p) continue;
    if (l > 0) { p.menor = Math.min(p.menor, l); p.maior = Math.max(p.maior, l); rumo = mul(anda, 1 / l); }
    noVoo?.(1 - c._puloT / c._puloDur);
  }
  return r;
}

describe('na montanha, correndo encosta acima com o traço virando', () => {
  it.each([5, 99, 3, 11])('semente %i: nenhum pulo recua no pouso nem muda de velocidade no ar', (s) => {
    const mt = primeiraMontanha(s), todos: Pulo[] = [];
    for (const [x, z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260]]) {
      const m = chaoDoLugar(x, z, 48, s), r = new Rng(s);
      for (let k = 0, feitos = 0; k < 4000 && feitos < 30; k++) {
        const p = v2(r.range(10, 38) * PX, r.range(10, 38) * PX), a = r.range(0, 6.283), giro = r.range(0.03, 0.12) * (k % 2 ? 1 : -1);
        if (m.apoioEm(add(p, mul(fromAngle(a), PX))) - m.apoioEm(p) < 1 || m.falesiaEm(p) || !m.andavel(m.celulaDe(p), SUPERFICIE)) continue;
        const c = corpo(p, k);
        if (!traca(c, m, curva(p, a, giro, 45), true)) continue;
        feitos++;
        todos.push(...pulos(c, m, 3));
      }
    }
    expect(todos.filter((q) => q.tipo === 'encosta').length).toBeGreaterThan(40);
    expect(todos.filter((q) => q.recuou > 0.1)).toEqual([]);
    expect(todos.filter((q) => q.maior > q.menor * 1.01 + 0.01)).toEqual([]);
  });
});

describe('no degrau da falésia', () => {
  it.each([5, 99, 3, 11])('semente %i: com pedra alta ou árvore onde cairia, ela cai noutro lugar ou não pula', (s) => {
    const mt = primeiraMontanha(s), r = new Rng(s);
    let n = 0;
    for (const [x, z] of [[mt.x - 200, mt.z + 120], [mt.x + 60, mt.z - 260]]) {
      const m = chaoDoLugar(x, z, 48, s), degrau = (c: Corpo): Pulo | undefined => pulos(c, m, 3).find((q) => q.tipo === 'degrau');
      for (let k = 0, feitos = 0; k < 1500 && feitos < 6; k++) {
        const p = v2(r.range(8, 40) * PX, r.range(8, 40) * PX), a = r.range(0, 6.283), t = curva(p, a, 0, 30);
        if (m.falesiaEm(p) || !m.andavel(m.celulaDe(p), SUPERFICIE) || !t.slice(0, 12).some((q) => m.falesiaEm(q))) continue;
        colisoresDe(m).definir('flora', []);
        const c = corpo(p, k), correr = k % 2 === 0;
        if (!traca(c, m, t, correr)) continue;
        const sem = degrau(c);
        if (!sem) continue;
        const la = c._puloDecolagem, alvo = sem.caiu, cheia: Colisor = { tipo: k % 4 < 2 ? 'arvore' : 'pedra', a: alvo, b: { ...alvo }, raio: 0.35 * PX, altura: 2 };
        if (distance(la, alvo) < PX * 0.7) continue;
        colisoresDe(m).definir('flora', [cheia]);
        const d = corpo(p, k);
        if (!traca(d, m, t, correr)) continue;
        n++;
        feitos++;
        const com = degrau(d);
        if (com) expect(distanciaAoEixo(com.caiu, cheia), `k ${k}`).toBeGreaterThan(cheia.raio);
      }
    }
    expect(n).toBeGreaterThan(5);
  });
});

describe('por cima da pedra baixa e larga', () => {
  // O lobo correndo a contorna quando sai mais barato: o pulo é o de quem vai reto.
  oLoboNaoSeDesvia();
  const pedra = (p: Vec2, raio: number, altura = 0.35): Colisor => ({ tipo: 'pedra', a: p, b: { ...p }, raio: raio * PX, altura });
  const centro = v2(20 * PX, 20 * PX);
  /** Um campo raso com a pedra do sorteio `s` no meio, e ela a 3,5 u, com o traço por cima da pedra. */
  function cena(s: number, correr: boolean, outras: (a: number) => Colisor[] = () => [], giro = 0): { m: Mundo; c: Corpo; pedras: Colisor[]; a: number } {
    const r = new Rng(s), a = r.range(0, 6.283), m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(40)) }, terrenosJson as unknown as Terrenos);
    const pedras = [pedra(centro, r.range(0.4, 0.7)), ...outras(a)];
    colisoresDe(m).definir('flora', pedras);
    const p = sub(centro, mul(fromAngle(a), 3.5 * PX)), c = corpo(p, s);
    expect(traca(c, m, curva(p, a, giro, 60), correr)).toBe(true);
    return { m, c, pedras, a };
  }
  const dentro = (p: Vec2, pedras: Colisor[]): boolean => pedras.some((k) => distanciaAoEixo(p, k) < k.raio);
  const SEMENTES = [1, 2, 3, 4, 5, 6, 7, 8];

  it('correndo ela voa mais longe que no trote, na velocidade da corrida', () => {
    for (const s of SEMENTES) {
      const [trote, corre] = [false, true].map((q) => { const { m, c } = cena(s, q); return pulos(c, m, 3).find((p) => p.tipo === 'obstaculo')!; });
      const vel = corpo(centro, s).velocidade * acoesJson.sprint.fator * acoesJson.pular.sprint_fator;
      expect(corre.voou, `semente ${s}`).toBeGreaterThan(trote.voou * 1.3);
      expect(corre.maior / DT / vel, `semente ${s}`).toBeCloseTo(1, 1);
    }
  });

  it('com outra pedra onde a corrida cairia, ela pousa antes ou depois, nunca dentro', () => {
    let n = 0;
    for (const s of SEMENTES) for (const longe of [2.2, 2.6, 3]) {
      const { m, c, pedras } = cena(s, true, (a) => [pedra(add(centro, mul(fromAngle(a), longe * PX)), 0.45)]);
      const vel = c.velocidade * acoesJson.sprint.fator * acoesJson.pular.sprint_fator, primeiro = pulos(c, m, 3)[0];
      n++;
      expect(dentro(primeiro.caiu, pedras), `semente ${s}, a ${longe} u`).toBe(false);
      // caindo antes, o arco é que encurta: no ar ela não freia
      expect(primeiro.maior / DT / vel, `semente ${s}, a ${longe} u`).toBeCloseTo(1, 1);
    }
    expect(n).toBeGreaterThan(20);
  });

  it('o tiro sem carga sai na hora, no ar, e também não muda o pouso', () => {
    for (const s of SEMENTES) for (const correr of [false, true]) {
      const livre = cena(s, correr), sem = pulos(livre.c, livre.m, 3)[0], { m, c } = cena(s, correr);
      c.cargaTiroS = 0;
      let pediu = false;
      const com = pulos(c, m, 3, (u) => { if (!pediu && u > 0.4) { pediu = true; expect(c.comandar({ acao: 'tiro', destino: c.destinoDoTraco()! }, m, [])).toBe('ok: tiro'); } })[0];
      expect(pediu).toBe(true);
      expect(distance(com.caiu, sem.caiu), `semente ${s}`).toBeLessThan(0.01);
    }
  });

  it('com uma árvore depois da pedra, correndo, ela não voa por dentro do tronco', () => {
    for (const s of SEMENTES) for (const longe of [1.7, 2, 2.4]) {
      let arvore: Colisor | null = null;
      const { m, c } = cena(s, true, (a) => { arvore = { tipo: 'arvore', a: add(centro, mul(fromAngle(a + 0.1), longe * PX)), b: v2(0, 0), raio: 0.3 * PX, altura: 99 }; arvore.b = { ...arvore.a }; return [arvore]; });
      let perto = Infinity, voou = 0;
      pulos(c, m, 3, () => { voou++; perto = Math.min(perto, distanciaAoEixo(c.pos, arvore!)); });
      expect(voou).toBeGreaterThan(0);
      expect(perto, `semente ${s}, a ${longe} u`).toBeGreaterThan(0.3 * PX);
    }
  });

  it('posta noutro lugar no meio do pulo, ela não volta ao pouso que mirava', () => {
    for (const s of SEMENTES) {
      const { m, c } = cena(s, true), la = v2(5 * PX, 5 * PX);
      let foi = false;
      for (let t = 0; t < 3 && !foi; t += DT) { c.passo(DT, m, []); if (c._puloAte && c._puloT < c._puloDur * 0.6) { c.porEm(la); foi = true; } }
      expect(foi).toBe(true);
      for (let i = 0; i < 40; i++) c.passo(DT, m, []);
      expect(distance(c.pos, la), `semente ${s}`).toBeLessThan(0.01);
    }
  });

  it.each([false, true])('o tiro pedido no ar (correndo: %s) não muda o pouso, e sai depois dele', (correr) => {
    for (const s of SEMENTES) for (const quando of [0.1, 0.45, 0.8]) {
      const livre = cena(s, correr), sem = pulos(livre.c, livre.m, 3)[0];
      const { m, c, pedras } = cena(s, correr);
      const saidas: string[] = [], atira = c._dispararCarga.bind(c);
      c._dispararCarga = () => { saidas.push(c.noAr() ? 'no ar' : 'no chão'); atira(); };
      let pediu = false;
      const com = pulos(c, m, 5, (u) => {
        if (!pediu && u >= quando) { pediu = true; expect(c.comandar({ acao: 'tiro', destino: c.destinoDoTraco()! }, m, [])).toMatch(/^ok/); }
      })[0];
      expect(distance(com.caiu, sem.caiu), `semente ${s}, ${quando}`).toBeLessThan(0.01);
      expect(dentro(com.caiu, pedras)).toBe(false);
      // o toque não se perde
      expect(saidas, `semente ${s}, ${quando}`).toEqual(['no chão']);
    }
  });

  it('o traço novo no meio do pulo espera o chão', () => {
    for (const s of SEMENTES) {
      const livre = cena(s, false), sem = pulos(livre.c, livre.m, 3)[0];
      const { m, c, a } = cena(s, false);
      let feito = false;
      const com = pulos(c, m, 3, (u) => { if (!feito && u > 0.4) { feito = true; traca(c, m, curva(c.pos, a + 1.6, 0, 30), false); } })[0];
      expect(distance(com.caiu, sem.caiu), `semente ${s}`).toBeLessThan(0.01);
      expect(distance(c.pos, com.caiu)).toBeGreaterThan(2 * PX);
    }
  });

  it('o golpe levado no ar a segura ali: no pouso ela não salta para o ponto que mirava', () => {
    for (const s of SEMENTES) {
      const { m, c, a } = cena(s, true);
      let levou = false;
      const [p] = pulos(c, m, 3, (u) => { if (!levou && u > 0.3) { levou = true; expect(c.levarGolpe(fromAngle(a + 1.6), 20, 0.3)).toBe(true); expect(c._puloAte).toBeNull(); } });
      expect(levou).toBe(true);
      expect(distance(p.caiu, c._puloDecolagem) / PX, `semente ${s}`).toBeLessThan(3);
      expect(p.avancou, `semente ${s}`).toBeLessThan(0.2);
    }
  });

  it('no ar o avanço no traço acompanha o corpo, e no chão ela segue dali', () => {
    for (const s of SEMENTES) for (const correr of [false, true]) {
      const { m, c } = cena(s, correr), atras: number[] = [];
      pulos(c, m, 3, () => { if (c.emRota()) atras.push(distance(c._pontoEmRota(c.rotaT), c.pos)); });
      expect(Math.max(...atras), `semente ${s}`).toBeLessThan(0.3 * PX);
    }
  });

  it('com quadros de duração desigual, ela cai no mesmo lugar', () => {
    for (const s of SEMENTES) {
      const { m, c, pedras } = cena(s, true), r = new Rng(s), confere = c._validarPouso.bind(c), sobras: number[] = [];
      let ate = v2(0, 0);
      c._validarPouso = (mundo) => { sobras.push(distance(c.pos, ate)); expect(dentro(c.pos, pedras)).toBe(false); confere(mundo); };
      pulos(c, m, 3, () => { ate = c._puloAte ?? ate; }, () => r.range(0.008, 0.05));
      expect(sobras.length, `semente ${s}`).toBeGreaterThan(0);
      expect(Math.max(...sobras), `semente ${s}`).toBeLessThan(0.01);
    }
  });
});
