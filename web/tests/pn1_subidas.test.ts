/** PN1: as subidas a pé dos paredões novos (`Plano.subidas`): o lobo segue um traço do pé ao patamar mais alto e volta. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { MONTANHA } from '../src/sim/mapa/montanha';
import type { Subida } from '../src/sim/mapa/paredoes';
import { planoDoRelevo } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

const PX = 32, DT = 1 / 60, LADO = 44, POR_SEMENTE = 12;

/** O caminho mais manso, na malha do jogo, do pé ao topo da subida: é o traço do dedo. */
function traco(m: Mundo, p: Subida, x0: number, z0: number): Vec2[] | null {
  const n = LADO * 2, h = (k: number): number => m.alturaEm(v2((k % n) * 0.5 * PX, Math.floor(k / n) * 0.5 * PX)), lugar = (k: number): Vec2 => v2(((k % n) * 0.5 + 0.25) * PX, (Math.floor(k / n) * 0.5 + 0.25) * PX);
  const alturas = Float64Array.from({ length: n * n }, (_, k) => h(k)), custo = new Float64Array(n * n).fill(Infinity), de = new Int32Array(n * n).fill(-1);

  const ao = (k: number): number => Math.abs((z0 + Math.floor(k / n) * 0.5 - p.z) * p.c - (x0 + (k % n) * 0.5 - p.x) * p.s);
  const g = (k: number): number => { const i = k % n, j = Math.floor(k / n); return i < 1 || j < 1 || i > n - 2 || j > n - 2 || ao(k) > 7 ? 9 : Math.max(Math.hypot(alturas[k + 1] - alturas[k], alturas[k + 1 + n] - alturas[k + 1]), Math.hypot(alturas[k + 1 + n] - alturas[k + n], alturas[k + n] - alturas[k])) / 0.5; };
  const mansa = Float64Array.from({ length: n * n }, (_, k) => g(k));
  const perto = ([x, z]: readonly [number, number]): number => { let k = 0, d = Infinity; for (let q = 0; q < n * n; q++) { const e = Math.hypot(x0 + (q % n) * 0.5 - x, z0 + Math.floor(q / n) * 0.5 - z); if (mansa[q] < 0.93 && e < d) { d = e; k = q; } } return k; };
  const comeco = perto(p.pe), fim = perto(p.topo), abertos = new Set([comeco]);
  custo[comeco] = 0;
  while (abertos.size) {
    let k = -1;
    for (const q of abertos) if (k < 0 || custo[q] < custo[k]) k = q;
    abertos.delete(k);
    if (k === fim) {
      const pts: Vec2[] = [];
      for (let q = k; q >= 0; q = de[q]) pts.push(lugar(q));
      return pts.reverse();
    }
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const q = k + a + b * n;
      if (mansa[q] > 0.93 || mansa[k + a] > 0.93 || mansa[k + b * n] > 0.93) continue;
      const c = custo[k] + Math.hypot(a, b) * (1 + 8 * mansa[q] ** 4);
      if (c < custo[q]) { custo[q] = c; de[q] = k; abertos.add(q); }
    }
  }
  return null;
}

/** O mesmo traço com a mão tremida: até 25 cm para cada lado, numa onda de uns 3 m. */
const tremido = (pts: Vec2[]): Vec2[] => pts.map((p, i) => {
  if (!i || i === pts.length - 1) return p;
  const a = pts[i - 1], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, q = 0.25 * PX * Math.sin(i);
  return v2(p.x - ((b.y - a.y) / l) * q, p.y + ((b.x - a.x) / l) * q);
});

/** Anda o traço todo: o tempo (s), a parada mais longa (s), os pulos e o que faltou (u) para o fim. */
function andar(m: Mundo, pts: Vec2[], semente: number): { s: number; parada: number; pulos: number; falta: number; u: number } {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c._autoEspera = 1e9;
  c.pos = { ...pts[0] };
  c.tracar(pts, m, true, []);
  c.finalizarRota([]);
  let s = 0, parada = 0, para = 0, pulos = 0, noAr = false;
  for (; s < 60 && c.emRota(); s += DT) {
    const a = { ...c.pos };
    c.passo(DT, m, []);
    para = Math.hypot(c.pos.x - a.x, c.pos.y - a.y) < 0.002 * PX ? para + DT : 0;
    if (s > 0.5) parada = Math.max(parada, para);
    if (c.noAr() && !noAr) pulos++;
    noAr = c.noAr();
  }
  const fim = pts[pts.length - 1];
  return { s, parada, pulos, falta: Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) / PX, u: pts.reduce((q, p, i) => q + (i ? Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) / PX : 0), 0) };
}

describe.each([42, 7, 2024])('semente %i', (s) => {
  beforeAll(() => { MONTANHA.ligada = true; PAREDOES_NOVOS.ligada = true; planoDoRelevo(s); }, 60_000);
  afterAll(() => { PAREDOES_NOVOS.ligada = false; MONTANHA.ligada = false; });

  it('o lobo sobe e desce as subidas pelo traço, sem parar nem pular', () => {
    const todas = planoDoRelevo(s).subidas, cada = Math.max(1, Math.floor(todas.length / POR_SEMENTE)), falhas: string[] = [];
    let andadas = 0;
    for (const p of todas.filter((_, i) => i % cada === 0)) {
      const x0 = Math.round(p.x) - LADO / 2, z0 = Math.round(p.z) - LADO / 2, h = (x: number, z: number): number => alturaJogoEm(x0 + x, z0 + z, s);
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: LADO }, () => ','.repeat(LADO)), relevo: criarCampoNiveis([0, 0], LADO, LADO, 2, h) }, terrenosJson as unknown as Terrenos);
      const pts = traco(m, p, x0, z0);
      if (!pts) { falhas.push(`${p.x},${p.z} sem traço`); continue; }
      for (const [nome, via] of [['sobe', pts], ['desce', [...pts].reverse()], ['sobe tremido', tremido(pts)], ['desce tremido', tremido(pts).reverse()]] as const) {
        const r = andar(m, via, s);
        andadas++;
        if (nome === 'sobe') expect(m.alturaEm(via[via.length - 1]) - m.alturaEm(via[0])).toBeGreaterThan(2);
        if (process.env.VER) console.log('A', s, p.x, p.z, nome, JSON.stringify(r, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v)), 'dy', (m.alturaEm(via[via.length - 1]) - m.alturaEm(via[0])).toFixed(1));
        if (r.falta > 0.6 || r.parada > 0.3 || r.pulos) falhas.push(`${p.x},${p.z} ${nome} ${JSON.stringify(r)}`);
      }
    }
    expect(falhas).toEqual([]);
    expect(andadas).toBeGreaterThan(POR_SEMENTE);
  }, 60_000);
});
