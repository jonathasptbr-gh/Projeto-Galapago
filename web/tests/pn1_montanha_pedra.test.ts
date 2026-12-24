import { afterAll, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { contornoDoBloco, pedraDoChunk } from '../src/sim/mapa/malha_pedra';
import { primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, caminhosDaMontanha, pedraEm, rochasPerto, soltasDe, topoDoBloco } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, distanciaDaAguaDoRelevo, soloDaMontanha } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

const ligada = PAREDOES_NOVOS.ligada;
PAREDOES_NOVOS.ligada = true;
const N = 4;

/** Os triângulos (x, y, z do mundo) da rocha e do chão desenhado num quadrado de `N` chunks. */
function triangulos(cx0: number, cz0: number, semente: number): number[] {
  const t: number[] = [];
  for (let cz = cz0; cz < cz0 + N; cz++) for (let cx = cx0; cx < cx0 + N; cx++) {
    const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK, m = pedraDoChunk(cx, cz, semente, LONGE_DO_RELEVO);
    if (m) for (const i of [...m.grandes, ...m.ind]) t.push(m.pos[3 * i] + x0, m.pos[3 * i + 1], m.pos[3 * i + 2] + z0);
    const s = soloDaMontanha(x0, z0, TAMANHO_CHUNK, TAMANHO_CHUNK, 2, semente)!, n = 2 * TAMANHO_CHUNK + 1;
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i;
      for (const tri of [[a, a + n, a + n + 1], [a, a + n + 1, a + 1]]) if (tri.some((q) => s.vivo[q])) for (const q of tri) t.push(x0 + (q % n) / 2, s.alto[q], z0 + Math.floor(q / n) / 2);
    }
  }
  return t;
}

/** O raio (`o`, `d`) entra num vão: a primeira face que ele acha está de costas, ou não há nenhuma? */
function entraNoVao(t: readonly number[], o: readonly number[], d: readonly number[]): boolean {
  let perto = Infinity, costas = true;
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-9) continue;
    const sx = o[0] - t[i], sy = o[1] - t[i + 1], sz = o[2] - t[i + 2], u = (sx * px + sy * py + sz * pz) / det;
    if (u < -1e-6 || u > 1 + 1e-6) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < -1e-6 || u + v > 1 + 1e-6) continue;
    const w = (vx * qx + vy * qy + vz * qz) / det;
    if (w > 0 && (w < perto - 1e-4 || (w < perto + 1e-4 && det > 0))) { perto = w; costas = det < 0; }
  }
  return costas;
}

describe('PN1: a montanha de pedra', () => {
  it.each([42, 7])('semente %i: não há vão entre os blocos, de onde a câmera olha', (semente) => {
    const m = primeiraMontanha(semente);
    let raios = 0, vaos = 0;
    const onde: string[] = [];
    for (const [ax, az] of [[-75, 60], [20, 90]]) {
      const cx = Math.floor((m.x + ax) / TAMANHO_CHUNK), cz = Math.floor((m.z + az) / TAMANHO_CHUNK), t = triangulos(cx, cz, semente);
      for (let k = 0; k < 3600; k++) {
        const x = (cx + 1 + ((k % 60) + 0.37) / 30) * TAMANHO_CHUNK, z = (cz + 1 + (Math.floor(k / 60) + 0.61) / 30) * TAMANHO_CHUNK, rumo = Math.floor(k * 0.618 * 4) * (Math.PI / 2) + 0.3;
        // O raio desce a 50° e passa rente ao chão do ponto.
        const d = [Math.cos(rumo) * 0.64, -0.77, Math.sin(rumo) * 0.64], y = pedraEm(x, z, semente, LONGE_DO_RELEVO).alto + 0.02, o = [x - 14 * d[0], y - 14 * d[1], z - 14 * d[2]];
        // O que nasceria dentro da rocha não é vista de ninguém.
        if (o[1] < pedraEm(o[0], o[2], semente, LONGE_DO_RELEVO).alto + 0.6) continue;
        raios++;
        if (entraNoVao(t, o, d)) { vaos++; onde.push(`${x.toFixed(2)},${z.toFixed(2)}`); }
      }
    }
    if (process.env.VER) console.log('T', raios, vaos, onde);
    expect(vaos / raios, onde.join(' ')).toBeLessThan(0.002);
  }, 40_000);
});

afterAll(() => { PAREDOES_NOVOS.ligada = ligada; });

const PX = 32, DT = 1 / 60, JANELA = 60, TRECHO = 14;

/** Anda o traço todo: a parada mais longa (s), os pulos e o que faltou (u) para o fim. */
function andar(m: Mundo, pts: Vec2[], semente: number): { parada: number; pulos: number; falta: number } {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c._autoEspera = 1e9;
  c.pos = { ...pts[0] };
  c.tracar(pts, m, true, []);
  c.finalizarRota([]);
  let parada = 0, para = 0, pulos = 0, noAr = false;
  for (let s = 0; s < 40 && c.emRota(); s += DT) {
    const a = { ...c.pos };
    c.passo(DT, m, []);
    para = Math.hypot(c.pos.x - a.x, c.pos.y - a.y) < 0.002 * PX ? para + DT : 0;
    if (s > 0.5) parada = Math.max(parada, para);
    if (c.noAr() && !noAr) pulos++;
    noAr = c.noAr();
  }
  const fim = pts[pts.length - 1];
  return { parada, pulos, falta: Math.hypot(c.pos.x - fim.x, c.pos.y - fim.y) / PX };
}

describe('PN1: escala e variedade', () => {
  it.each([42, 7])('semente %i: gigantes no paredão, pequenas em volta, rocha pousada com apoio, e quase nenhuma forma repetida na mesma cena', (semente) => {
    const m = primeiraMontanha(semente), todas = rochasPerto(m.x, m.z, 200, semente, LONGE_DO_RELEVO).filter((c) => c.rocha);
    // A área do topo por porte: as duas maiores são quase todo o paredão, e as pequenas são a maioria em número.
    const area = [0, 0, 0, 0], quantas = [0, 0, 0, 0], ingreme = [0, 0], suave = [0, 0];
    const queda = (x: number, z: number): number => Math.hypot(LONGE_DO_RELEVO.chao(x + 6, z, semente) - LONGE_DO_RELEVO.chao(x - 6, z, semente), LONGE_DO_RELEVO.chao(x, z + 6, semente) - LONGE_DO_RELEVO.chao(x, z - 6, semente)) / 12;
    const formas: Array<{ x: number; z: number; r: number[]; y: number[] }> = [];
    let soltas = 0;
    for (const c of todas) {
      const p = contornoDoBloco(c, semente, LONGE_DO_RELEVO);
      let a = 0;
      p.forEach((q, i) => { const o = p[(i + 1) % p.length]; a += (q.x * o.z - o.x * q.z) / 2; });
      area[c.porte] += Math.abs(a);
      quantas[c.porte]++;
      const q = queda(c.x, c.z), onde = q > 0.8 ? ingreme : q < 0.45 ? suave : null;
      if (onde) onde[c.porte > 1 ? 1 : 0] += Math.abs(a);
      if (c.porte) formas.push({ x: c.x, z: c.z, y: Array.from({ length: 16 }, (_, k) => topoDoBloco(c, c.x + 0.8 * c.raio * Math.cos((k * Math.PI) / 8), c.z + 0.8 * c.raio * Math.sin((k * Math.PI) / 8)) - c.y), r: Array.from({ length: 16 }, (_, k) => {
        const u = Math.cos((k * Math.PI) / 8), v = Math.sin((k * Math.PI) / 8);
        // Até onde o raio sai do contorno.
        return Math.min(...p.map((q, i) => { const o = p[(i + 1) % p.length], nx = o.z - q.z, nz = q.x - o.x, d = nx * u + nz * v; return d > 1e-6 ? (nx * (q.x - c.x) + nz * (q.z - c.z)) / d : 99; }));
      }) });
      for (const s of soltasDe(c, semente, LONGE_DO_RELEVO)) { soltas++; expect(s.fundo).toBeLessThan(s.meio); expect(pedraEm(s.x, s.z, semente, LONGE_DO_RELEVO).alto).toBeGreaterThanOrEqual(s.y - 1e-6); }
    }
    const total = area[0] + area[1] + area[2] + area[3], grandes = (o: number[]): number => o[1] / (o[0] + o[1]);
    // Iguais são duas rochas a menos de 15 u em que nem o contorno nem o relevo do topo diferem, na média, mais que 8% do tamanho.
    let iguais = 0, pares = 0;
    formas.forEach((a, i) => formas.slice(i + 1).forEach((b) => {
      if (Math.hypot(a.x - b.x, a.z - b.z) > 15) return;
      pares++;
      const media = a.r.reduce((q, v) => q + v, 0) / 16, longe = (u: number[], v: number[]): number => u.reduce((q, n, k) => q + Math.abs(n - v[k]), 0) / 16 / media;
      if (longe(a.r, b.r) < 0.08 && longe(a.y, b.y) < 0.08) iguais++;
    }));
    if (process.env.VER) console.log('T formas', semente, quantas.join(), area.map((q) => (q / total).toFixed(2)).join(), 'íngreme', grandes(ingreme).toFixed(2), 'suave', grandes(suave).toFixed(2), 'soltas', soltas, 'pares', pares, 'iguais', iguais);
    expect(grandes(ingreme)).toBeGreaterThan(0.5);
    expect(grandes(ingreme)).toBeGreaterThan(grandes(suave) + 0.1);
    expect(quantas[0]).toBeGreaterThan(quantas[2] + quantas[3]);
    expect(Math.min(...quantas)).toBeGreaterThan(5);
    expect(soltas).toBeGreaterThan(30);
    expect(iguais / pares).toBeLessThan(0.001);
  }, 40_000);
});

describe('PN1: os caminhos', () => {
  it.each([42, 7, 2024])('semente %i: o lobo vai do pé ao cume e volta pelo meio deles, sem parar e com no máximo um pulo por trecho', (semente) => {
    const falhas: string[] = [];
    let trechos = 0;
    for (const [q, c] of caminhosDaMontanha(semente, LONGE_DO_RELEVO).entries()) for (let i = 0; i + 1 < c.x.length; i += TRECHO) {
      const ate = Math.min(c.x.length - 1, i + TRECHO), x0 = Math.round((c.x[i] + c.x[ate]) / 2 - JANELA / 2), z0 = Math.round((c.z[i] + c.z[ate]) / 2 - JANELA / 2);
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: JANELA }, () => ','.repeat(JANELA)), relevo: criarCampoNiveis([0, 0], JANELA, JANELA, 2, (x, z) => alturaJogoEm(x0 + x, z0 + z, semente)) }, terrenosJson as unknown as Terrenos);
      const pts = Array.from({ length: ate - i + 1 }, (_, k) => v2((c.x[i + k] - x0) * PX, (c.z[i + k] - z0) * PX));
      for (const via of [pts, [...pts].reverse()]) {
        const r = andar(m, via, semente);
        trechos++;
        if (r.falta > 0.6 || r.parada > 0.3 || r.pulos > 1) falhas.push(`caminho ${q}, passo ${i} (${c.x[i].toFixed(0)}, ${c.z[i].toFixed(0)}): ${JSON.stringify(r)}`);
      }
    }
    expect(falhas).toEqual([]);
    expect(trechos).toBeGreaterThan(60);
  }, 40_000);
});

describe('PN1: a regra de ouro', () => {
  it.each([42, 7, 2024, 1234])('semente %i: na montanha o chão é rocha ou gramado; o liso é só a beira da água e a trilha', (semente) => {
    const m = primeiraMontanha(semente);
    let area = 0, liso = 0, rocha = 0;
    for (let z = m.z - 260; z < m.z + 260; z += 4.3) for (let x = m.x - 260; x < m.x + 260; x += 4.3) {
      if (somaDaMontanha(x, z, semente) < 18 || distanciaDaAguaDoRelevo(x, z, 6, semente) < 6) continue;
      area++;
      if (pedraEm(x, z, semente, LONGE_DO_RELEVO).bloco) rocha++;
      else if (coberturaDaMontanha(x, z, semente, (a, b) => alturaJogoEm(a, b, semente)).grama < 0.5 && caminhoEm(x, z, semente, LONGE_DO_RELEVO).meio > 1.5) liso++;
    }
    if (process.env.VER) console.log('T ouro', semente, 'rocha', (rocha / area).toFixed(3), 'liso', (liso / area).toFixed(4));
    expect(liso / area).toBeLessThan(0.01);
    expect(rocha / area).toBeGreaterThan(0.8);
  }, 40_000);
});
