import { afterAll, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { Corpo, type Defs } from '../src/sim/corpo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { altoDoBloco } from '../src/sim/mapa/blocos_pedra';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { pedraDoChunk } from '../src/sim/mapa/malha_pedra';
import { primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { INGREME, blocosPerto, caminhoEm, caminhosDaMontanha, chaoDoMiolo, pedraEm, quedaDoMiolo } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { PAREDOES_NOVOS } from '../src/sim/mapa/relevo_opcao';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { criarCampoNiveis } from '../src/sim/niveis';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';

const ligada = PAREDOES_NOVOS.ligada;
PAREDOES_NOVOS.ligada = true;
afterAll(() => { PAREDOES_NOVOS.ligada = ligada; });

const L = LONGE_DO_RELEVO;

describe('PN1: os blocos', () => {
  it.each([42, 7])('semente %i: enterrados, de vários tamanhos, uns nos outros, e a malha é o chão do jogo', (semente) => {
    const m = primeiraMontanha(semente), todos = blocosPerto(m.x + 60, m.z, 90, semente, L), quantos = [0, 0, 0, 0];
    let soltos = 0, juntos = 0;
    for (const c of todos) {
      quantos[c.porte]++;
      const { x, y, z, dx, dz, deita, desce } = c.pose, s = Math.sin(deita) * desce, px = x + s * dx, pz = z + s * dz;
      // O pé está abaixo do que há ali: chão, ou o bloco em que pousa.
      if (y - desce * Math.cos(deita) > pedraEm(px, pz, semente, L).alto) soltos++;
      if (blocosPerto(x, z, 5, semente, L).some((v) => v !== c && altoDoBloco(v.planos, x + 0.7 * c.raio * dx, z + 0.7 * c.raio * dz) > -Infinity)) juntos++;
    }
    if (process.env.VER) console.log('T blocos', semente, todos.length, quantos.join(), 'soltos', soltos, 'juntos', (juntos / todos.length).toFixed(2));
    expect(soltos / todos.length).toBeLessThan(0.005);
    expect(juntos / todos.length).toBeGreaterThan(0.4);
    // Muitos pequenos para cada grande.
    expect(quantos[0] + quantos[1]).toBeGreaterThan(5 * quantos[3]);
    expect(Math.min(...quantos)).toBeGreaterThan(5);
    // Cada canto da malha fica no chão do jogo ou por baixo dele: nada passa do que o lobo pisa. O capim, sim.
    const cx = Math.floor((m.x + 60) / 16), cz = Math.floor(m.z / 16), k = pedraDoChunk(cx, cz, semente, L)!;
    const passa = k.grandes.filter((i) => {
      const x = k.pos[3 * i] + cx * 16, z = k.pos[3 * i + 2] + cz * 16;
      return k.pos[3 * i + 1] > 0.1 + Math.max(...[[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]].map(([a, b]) => pedraEm(x + a, z + b, semente, L).alto));
    });
    if (process.env.VER) console.log('T acima', passa.length, k.grandes.length);
    expect(passa.length / k.grandes.length).toBeLessThan(0.02);
  }, 40_000);

  it('a mesma semente dá os mesmos blocos, e a parede quase não tem chão nu', () => {
    const m = primeiraMontanha(42), a = pedraDoChunk(-48, 6, 42, L)!, b = pedraDoChunk(-48, 6, 42, L)!;
    expect(a.pos).toEqual(b.pos);
    let parede = 0, nua = 0;
    for (let z = m.z - 150; z < m.z + 150; z += 2.3) for (let x = m.x - 150; x < m.x + 150; x += 2.3) if (quedaDoMiolo(x, z, 42, L) > INGREME && caminhoEm(x, z, 42, L).beira > 2) { parede++; if (!pedraEm(x, z, 42, L).bloco) nua++; }
    if (process.env.VER) console.log('T parede nua', (nua / parede).toFixed(3));
    expect(nua / parede).toBeLessThan(0.2);
  }, 40_000);
});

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

describe('PN1: os caminhos', () => {
  const SEMENTES = [42, 7, 2024], PARTES = 4, trechos = new Map<number, number>();
  // Um trecho a cada quatro em cada caso: a caminhada inteira já passou de 40 s no CI.
  it.each(SEMENTES.flatMap((s) => Array.from({ length: PARTES }, (_, k) => [s, k])))('semente %i: o lobo vai do pé ao cume e volta pelo meio deles, sem parar e com no máximo um pulo por trecho (parte %i)', (semente, parte) => {
    const falhas: string[] = [];
    let n = 0;
    for (const [q, c] of caminhosDaMontanha(semente, LONGE_DO_RELEVO).entries()) for (let i = 0; i + 1 < c.x.length; i += TRECHO) {
      if (n++ % PARTES !== parte) continue;
      const ate = Math.min(c.x.length - 1, i + TRECHO), x0 = Math.round((c.x[i] + c.x[ate]) / 2 - JANELA / 2), z0 = Math.round((c.z[i] + c.z[ate]) / 2 - JANELA / 2);
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: JANELA }, () => ','.repeat(JANELA)), relevo: criarCampoNiveis([0, 0], JANELA, JANELA, 2, (x, z) => alturaJogoEm(x0 + x, z0 + z, semente)) }, terrenosJson as unknown as Terrenos);
      const pts = Array.from({ length: ate - i + 1 }, (_, k) => v2((c.x[i + k] - x0) * PX, (c.z[i + k] - z0) * PX));
      for (const via of [pts, [...pts].reverse()]) {
        const r = andar(m, via, semente);
        trechos.set(semente, (trechos.get(semente) ?? 0) + 1);
        if (r.falta > 0.6 || r.parada > 0.3 || r.pulos > 1) falhas.push(`caminho ${q}, passo ${i} (${c.x[i].toFixed(0)}, ${c.z[i].toFixed(0)}): ${JSON.stringify(r)}`);
      }
    }
    expect(falhas).toEqual([]);
    expect(n).toBeGreaterThan(PARTES);
  }, 40_000);

  it('as partes somam os caminhos inteiros, na ida e na volta', () => {
    for (const s of SEMENTES) {
      const inteiros = caminhosDaMontanha(s, LONGE_DO_RELEVO).reduce((n, c) => n + Math.ceil((c.x.length - 1) / TRECHO), 0);
      expect(trechos.get(s)).toBe(2 * inteiros);
      expect(trechos.get(s)).toBeGreaterThan(60);
    }
  });
});

describe('PN1: a encosta em andares', () => {
  it.each([42, 7, 2024])('semente %i: não se serrilha: em 6 u em linha reta, no máximo um sobe e desce de mais de 3 u', (semente) => {
    const m = primeiraMontanha(semente);
    let linhas = 0, serra = 0;
    for (let z = m.z - 200; z < m.z + 200; z += 9.7) for (let x = m.x - 200; x < m.x + 200; x += 9.7) for (const [a, b] of [[0.5, 0], [0, 0.5]]) {
      if (somaDaMontanha(x, z, semente) < 18 || distanciaDaAguaDoRelevo(x, z, 9, semente) < 9 || caminhoEm(x, z, semente, L).beira < 12) continue;
      linhas++;
      let vira = 0, extremo = chaoDoMiolo(x, z, semente, L), rumo = 0;
      for (let u = 1; u <= 12; u++) {
        const y = chaoDoMiolo(x + a * u, z + b * u, semente, L), d = y - extremo;
        if (Math.sign(d) === rumo || rumo === 0 ? Math.abs(d) > 0 : Math.abs(d) > 3) {
          if (rumo && Math.sign(d) !== rumo) vira++;
          rumo = Math.sign(d);
          extremo = y;
        }
      }
      if (vira > 1) serra++;
    }
    if (process.env.VER) console.log('T serra', semente, linhas, serra);
    expect(linhas).toBeGreaterThan(300);
    expect(serra / linhas).toBeLessThan(0.002);
  }, 40_000);
});

describe('PN1: a regra de ouro', () => {
  // Uma linha a cada três em cada caso, e a conta da montanha inteira no fim de cada semente.
  const PARTES = 3, contas = new Map<number, { area: number; liso: number; rocha: number }[]>();
  it.each([42, 7, 2024, 1234].flatMap((s) => Array.from({ length: PARTES }, (_, k) => [s, k])))('semente %i: na montanha o chão é rocha ou gramado; o cascalho é detalhe (parte %i)', (semente, parte) => {
    const m = primeiraMontanha(semente);
    let area = 0, liso = 0, rocha = 0, linha = 0;
    for (let z = m.z - 260; z < m.z + 260; z += 4.3) if (linha++ % PARTES === parte) for (let x = m.x - 260; x < m.x + 260; x += 4.3) {
      if (somaDaMontanha(x, z, semente) < 18 || distanciaDaAguaDoRelevo(x, z, 6, semente) < 6) continue;
      area++;
      const c = coberturaDaMontanha(x, z, semente, (a, b) => alturaJogoEm(a, b, semente));
      if (pedraEm(x, z, semente, L).bloco) rocha++;
      else if (c.grama + c.rocha < 0.5 && caminhoEm(x, z, semente, L).meio > 1.5) liso++;
    }
    contas.set(semente, [...contas.get(semente) ?? [], { area, liso, rocha }]);
    expect(area).toBeGreaterThan(0);
    if (parte < PARTES - 1) return;
    const partes = contas.get(semente)!;
    expect(partes).toHaveLength(PARTES);
    [area, liso, rocha] = (['area', 'liso', 'rocha'] as const).map((k) => partes.reduce((n, c) => n + c[k], 0));
    if (process.env.VER) console.log('T ouro', semente, 'rocha', (rocha / area).toFixed(3), 'liso', (liso / area).toFixed(4));
    expect(liso / area).toBeLessThan(0.02);
    expect(rocha / area).toBeGreaterThan(0.35);
    expect(chaoDoMiolo(m.x, m.z, semente, L)).toBeGreaterThan(60);
  }, 40_000);
});
