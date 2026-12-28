import { describe, expect, it } from 'vitest';
import { floraDoJogo } from './apoio/flora';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { CenarioVivo, meiaLarguraNaCasca, pontoNaCasca, type ContextoCena, type MundoCena, type Ser, type TroncoCena } from '../src/sim/cenario_vivo';
import { raioDoTroncoEmPe } from '../src/sim/contato';
import { curvarPonto } from '../src/sim/curva_arvore';
import { cascaDaArvore, galhoDaArvore, planejarFlora, type ItemFlora } from '../src/sim/flora_plano';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import type { JogadorMicro } from '../src/sim/microfauna';

/**
 * B62: o esquilo sobe na casca que se vê. A prova compara os pés dele com a
 * malha do tronco posta pelo plano da flora (giro, porte, pé enterrado e curva
 * da beira), nas árvores de quatro sementes, da muda à anciã.
 */

const DT = 1 / 30;
const asset = floraDoJogo();
const dia: ContextoCena = { posicao: 0, noite: false };
const jog = (o: Partial<JogadorMicro>): JogadorMicro => ({ x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o });

function cena(semente: number, x: number, z: number) {
  const { mapa, veg } = janelaComVegetacao(semente, x, z);
  const chao = (a: number, b: number): number => alturaChao(mapa.relevo!, a, b, semente);
  const itens = planejarFlora(mapa, veg, asset, { alturaChao: chao }).itens.filter((i) => i.tipo === 'tronco');
  return { mapa, chao, troncos: itens.map((item) => ({ item, arvore: veg.arvores[item.arvore!] })) };
}

/** Os vértices do tronco desenhado: x e z a partir do pé, y acima do chão da árvore. */
function noMundo(item: ItemFlora, chao: number): number[] {
  const v = asset.meshes[item.malha].v;
  const c = Math.cos(item.giro), s = Math.sin(item.giro);
  const out: number[] = [];
  for (let i = 0; i < v.length; i += 3) {
    let p: [number, number, number] = [v[i], v[i + 1], v[i + 2]];
    if (item.curva) p = curvarPonto(p, { dx: item.curva[0], dz: item.curva[1], angulo: item.curva[2], comprimento: item.curva[3] });
    const X = p[0] * item.escala[0], Z = p[2] * item.escala[2];
    out.push(c * X + s * Z, p[1] * item.escala[1] + item.y - chao, c * Z - s * X);
  }
  return out;
}

/** A distância (m) do ponto à superfície do tronco: a menor entre os cortes logo acima e abaixo (a raiz é quase deitada). */
function ateACasca(tri: readonly number[], h: number, px: number, pz: number): number {
  let d = Infinity;
  for (let dh = -0.06; dh < 0.061; dh += 0.02) d = Math.min(d, Math.hypot(dh, ateOCorte(tri, h + dh, px, pz)));
  return d;
}

/** A distância (m) do ponto ao corte do tronco na altura `h`; infinita sem tronco ali. */
function ateOCorte(tri: readonly number[], h: number, px: number, pz: number): number {
  let d = Infinity;
  for (let t = 0; t < tri.length; t += 9) {
    const p: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3, b = t + ((e + 1) % 3) * 3;
      const ya = tri[a + 1] - h, yb = tri[b + 1] - h;
      if (ya > 0 === yb > 0) continue;
      const f = ya / (ya - yb);
      p.push(tri[a] + (tri[b] - tri[a]) * f, tri[a + 2] + (tri[b + 2] - tri[a + 2]) * f);
    }
    if (p.length < 4) continue;
    const vx = p[2] - p[0], vz = p[3] - p[1];
    const k = Math.min(1, Math.max(0, ((px - p[0]) * vx + (pz - p[1]) * vz) / (vx * vx + vz * vz || 1)));
    d = Math.min(d, Math.hypot(p[0] + vx * k - px, p[1] + vz * k - pz));
  }
  return d;
}

function troncoDe(a: ArvoreMapa, semente: number, chao: (x: number, z: number) => number): TroncoCena {
  return { x: a.x, z: a.z, raio: raioDoTroncoEmPe(a.porte), galho: galhoDaArvore(asset, a) ?? undefined, casca: cascaDaArvore(asset, a, semente, chao) };
}
const mundoDe = (tronco: MundoCena['tronco']): MundoCena => ({ prof: () => 0, bioma: () => 'floresta', junco: () => null, tronco });

describe('B62: o esquilo sobe na casca desenhada', () => {
  it.each(JANELAS_4_SEMENTES)('semente %i (%i, %i): da corrida ao buraco, os pés ficam na casca', (semente, x, z) => {
    const { chao, troncos } = cena(semente, x, z);
    expect(troncos.length).toBeGreaterThan(100);
    // Uma amostra que cobre todas as malhas, os portes e as curvadas da janela.
    const porMalha = new Map<string, number>();
    const amostra = troncos.filter(({ item }) => {
      const k = `${item.malha}${item.curva ? '*' : ''}`;
      const n = porMalha.get(k) ?? 0;
      porMalha.set(k, n + 1);
      return n % 12 === 0;
    });
    const erros: string[] = [];
    const piores: number[] = [];
    for (const { item, arvore } of amostra) {
      const tri = noMundo(item, chao(arvore.x, arvore.z));
      const t = troncoDe(arvore, semente, chao);
      const cv = new CenarioVivo(semente);
      cv.chamar(arvore.x, arvore.z, mundoDe(() => t), false);
      const s = cv.seres.get('teste:esquilo')!;
      // Um lado diferente em cada árvore.
      s.x = arvore.x + 1.5 * Math.cos(arvore.giro * 7);
      s.z = arvore.z + 1.5 * Math.sin(arvore.giro * 7);
      const m = mundoDe(() => null);
      cv.passo(DT, jog({ x: s.x, z: s.z, movendo: true }), dia, m);
      expect(s.estado).toBe('fugindo');
      let pior = 0;
      for (let k = 0; k < 30 * 20 && s.toca < 1; k++) {
        cv.passo(DT, jog({ x: arvore.x + 5, z: arvore.z }), dia, m);
        if (s.estado !== 'no_tronco' || (s.sobe > 0.4 && k % 12)) continue;
        const p = pontoNaCasca(s, s.sobe, 0);
        pior = Math.max(pior, ateACasca(tri, s.sobe, p.x - arvore.x, p.z - arvore.z));
      }
      expect(s.toca).toBe(1);
      piores.push(pior);
      // O buraco cabe no tronco.
      expect(meiaLarguraNaCasca(s, s.trG)).toBeGreaterThan(0.015);
      if (!(pior < 0.1)) erros.push(`${item.malha}${item.curva ? ' curvada' : ''} porte ${arvore.porte?.toFixed(2)}: ${pior.toFixed(3)} m`);
    }
    // Medido: até 3% da amostra (4 em 144), no carvalho de forquilha baixa, até 0,18 m.
    expect(erros.length, erros.join('\n')).toBeLessThanOrEqual(Math.max(2, 0.035 * amostra.length));
    expect(Math.max(...piores)).toBeLessThan(0.2);
    // O pior é o degrau de uma raiz fina ou de uma forquilha; na árvore comum, nem isso.
    piores.sort((a, b) => a - b);
    expect(piores[Math.floor(piores.length * 0.8)]).toBeLessThan(0.03);
  });

  it('a cratera que tira a árvore tira o esquilo dela, e nenhum outro nasce ali', () => {
    for (const semente of [5, 42, 1234]) {
      let arvores = Array.from({ length: 169 }, (_, i) => ({ x: ((i % 13) - 6) * 8, z: (Math.floor(i / 13) - 6) * 8 }));
      const m = mundoDe((x, z, raio) => arvores.find((a) => Math.hypot(a.x - x, a.z - z) <= raio) ?? null);
      const cv = new CenarioVivo(semente);
      const longe = jog({ x: 0, z: 0 });
      cv.passo(DT, longe, dia, m);
      const esquilos = (): Ser[] => [...cv.seres.values()].filter((s) => s.esp === 'esquilo');
      const s = esquilos().find((e) => Math.hypot(e.x, e.z) > 8)!;
      const sobraram = esquilos().filter((e) => e.trX !== s.trX || e.trZ !== s.trZ).length;
      arvores = arvores.filter((a) => a.x !== s.trX || a.z !== s.trZ);
      cv.troncosMudaram();
      for (let k = 0; k < 90; k++) cv.passo(DT, longe, dia, m);
      expect(esquilos().length).toBeGreaterThanOrEqual(sobraram);
      for (const e of esquilos()) expect(arvores.some((a) => a.x === e.trX && a.z === e.trZ)).toBe(true);
    }
  });
});
