import { afterEach, describe, expect, it } from 'vitest';
import { caidaSeriaPonte, planejarFlora, resumoDaFlora, type ItemFlora } from '../src/sim/flora_plano';
import { eixoDaCaida } from '../src/sim/caidas';
import { CenarioVivo, type MundoCena } from '../src/sim/cenario_vivo';
import { quenteNoLugar } from '../src/sim/mapa/estilo_no_lugar';
import { lugarDaMata } from './apoio/lugares_mata_zonas';
import { distAoSegmento } from '../src/sim/rng';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { TAMANHO_CHUNK, florestaLonga } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugarEm } from '../src/sim/mapa/lugar_planta';
import { MATA_ZONAS, SEM_FIO, marcosNaArea, motivosNaArea, terraDaTrilha, tomNaMata, trilhaLimpa, zonaEm } from '../src/sim/mapa/mata_zonas';
import { moitasDaMataDoRelevo } from '../src/sim/mapa/moitas_mata';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { arbustosDoChunk } from '../src/sim/mapa/mancha_contato';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { tufoNaTerra } from '../src/sim/mapa/terra_nua';
import { comBiomasRelevo, geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { floraDoJogo } from './apoio/flora';
import { compilar } from './apoio/shader';

/** LC5: a regra das zonas no plano pronto da flora e da grama: o que o jogo desenha, e não só a conta. */
const SEMENTES = [42, 7, 3, 20261130];
const RES = resumoDaFlora(floraDoJogo());

/** As `n` janelas de 80 u mais perto da origem que são quase só mata: fora da floresta longa, ou toda nela. */
function janelasDeMata(s: number, n: number, longa = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 1; r < 24 && out.length < n; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r || out.length >= n) continue;
    const x = i * 80, z = j * 80;
    if ([5, 25, 55, 75].every((a) => [5, 25, 55, 75].every((b) => climaEm(x + a, z + b, s).mata > 0.75 && florestaLonga(x + a, z + b, s) === longa && pesoDaMontanha(x + a, z + b, s) === 0))) out.push([x, z]);
  }
  return out;
}
function planoDe(x: number, z: number, s: number, ligada: boolean) {
  MATA_ZONAS.ligada = ligada;
  const mapa = gerarJanela(x, z, s), veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO });
  return { mapa, veg, plano: planejarFlora(mapa, veg, RES, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (a, b) => alturaJogoEm(a, b, s) }) };
}

describe('as zonas no que o jogo desenha', () => {
  afterEach(() => { MATA_ZONAS.ligada = true; });

  it.each(SEMENTES)('cada planta está na sua zona, o marco nasce e a moita não fecha a trilha (semente %i)', (s) => {
    const area = { bosque: 0, relva: 0 }, n = { samambaia: [0, 0], sub_bosque: [0, 0], galho: [0, 0] };
    let marcos = 0, nascidos = 0, naTrilha = 0, moitas = 0;
    for (const [x, z] of janelasDeMata(s, 1)) {
      const { mapa, plano } = planoDe(x, z, s, true);
      for (let b = 0; b < mapa.altura; b++) for (let a = 0; a < mapa.largura; a++) { const q = zonaEm(x + a + 0.5, z + b + 0.5, s); if (q.luz < 0.1) area.bosque++; else if (q.clareira > 0.5) area.relva++; }
      const conta = (i: ItemFlora): void => {
        const c = n[i.tipo as keyof typeof n], q = zonaEm(Math.floor(i.x) + 0.5, Math.floor(i.z) + 0.5, s);
        if (c && q.luz < 0.1) c[0]++; else if (c && q.clareira > 0.5) c[1]++;
      };
      plano.itens.forEach(conta);
      for (const m of marcosNaArea(x + 4, z + 4, x + 76, z + 76, s)) { marcos++; if (plano.itens.some((i) => (i.tipo === 'tronco_caido' || i.tipo === 'rocha') && i.x === m.x && i.z === m.z)) nascidos++; }
      for (const m of moitasDaMataDoRelevo(x, z, x + 80, z + 80, s)) { moitas++; const q = zonaEm(m.x, m.z, s); if (q.peso > 0.9 && (q.trilha > 0.6 || q.clareira > 0.95)) naTrilha++; }
    }
    expect(marcos).toBeGreaterThan(1);
    // Medido: de 5 em 8 para cima; o que falta caiu em cima de árvore, pedra ou água.
    expect(nascidos / marcos).toBeGreaterThan(0.6);
    for (const [bosque, relva] of Object.values(n)) expect(bosque / area.bosque).toBeGreaterThan(3 * (relva / area.relva));
    expect(moitas).toBeGreaterThan(50);
    expect(naTrilha / moitas).toBeLessThan(0.01);
  }, 60_000);

  const conjunto = [0, 1].map(() => ({ hoje: 0, zonas: 0, sementes: 0 }));
  it.each(SEMENTES.flatMap((s) => [[s, 0], [s, 1]]))('fruto e abrigo não diminuem no total da mata, nem somem de um trecho (semente %i, floresta longa %i)', (s, longa) => {
    const total = { hoje: [0, 0], zonas: [0, 0] };
    for (const [x, z] of janelasDeMata(s, 3, longa)) {
      const [hoje, zonas] = [false, true].map((on) => {
        MATA_ZONAS.ligada = on;
        const f = prepararJanela(x, z, s, undefined, [], RES, { semGrama: true }).floras!;
        return [f.reduce((t, q) => t + q.flora.frutos.length, 0), f.reduce((t, q) => t + q.abrigos!.length, 0)];
      });
      expect(zonas[0]).toBeGreaterThan((longa ? 0.7 : 0.6) * hoje[0]);
      expect(zonas[1]).toBeGreaterThan(0.95 * hoje[1]);
      [0, 1].forEach((k) => { total.hoje[k] += hoje[k]; total.zonas[k] += zonas[k]; });
    }
    // São três janelas: fora da longa a fruteira vem em manchas (medido: de 0,86 a 1,03), e nela o que há depende das matas (`floresta_longa_matas` conta por mata).
    expect(total.zonas[0]).toBeGreaterThan((longa ? 0.9 : 0.8) * total.hoje[0]);
    expect(total.zonas[1]).toBeGreaterThan(total.hoje[1]);
    conjunto[longa].hoje += total.hoje[0];
    conjunto[longa].zonas += total.zonas[0];
    conjunto[longa].sementes++;
  }, 60_000);

  it('no conjunto das sementes não falta fruto, fora da floresta longa nem nela', () => {
    conjunto.forEach(({ hoje, zonas, sementes }, longa) => {
      expect(sementes, 'depende dos casos acima').toBe(SEMENTES.length);
      expect(zonas / hoje, `floresta longa ${longa}`).toBeGreaterThan(longa ? 1 : 0.95);
    });
  });

  it.each([42, 20261130])('fora da floresta longa, margem e pântano ficam com as árvores deles (semente %i)', (s) => {
    let vistas = 0;
    for (const [x, z] of [[96, 144], [144, 176], [32, 144], [160, -96]]) {
      const longe = (t: { x: number; z: number }): boolean => [-8, 0, 8].every((a) => [-8, 0, 8].every((b) => florestaLonga(t.x + a, t.z + b, s) === 0));
      const [a, b] = [false, true].map((on) => {
        const { mapa, veg } = planoDe(x, z, s, on);
        return veg.arvores.filter((t) => longe(t) && ['margem', 'pantano'].includes(mapa.biomas![Math.floor(t.z) - z]?.[Math.floor(t.x) - x] ?? '')).map((t) => JSON.stringify(t));
      });
      vistas += a.length;
      // A mais, só a árvore velha de uma clareira que chega à margem.
      expect(b).toEqual(expect.arrayContaining(a));
      expect(b.filter((t) => !a.includes(t)).every((t) => (JSON.parse(t) as { faixaPorte: number }).faixaPorte === 4)).toBe(true);
    }
    expect(vistas).toBeGreaterThan(5);
  }, 60_000);

  it('a grama da clareira tem mais flor, a da sombra é mais baixa, a terra da trilha só tem fio solto e a luz da clareira chega à planta', () => {
    const s = 42, [x, z] = janelasDeMata(s, 1)[0], ns = motivosNaArea(x + 16, z + 16, x + 64, z + 64, s).slice(0, 3), n = ns[0];
    const chunks = ns.map((q): [number, number] => [Math.floor(q.x / TAMANHO_CHUNK), Math.floor(q.z / TAMANHO_CHUNK)]);
    expect(ns.length).toBeGreaterThan(1);
    const [hoje, zonas] = [false, true].map((on) => {
      MATA_ZONAS.ligada = on;
      const lotes = prepararJanela(x, z, s, chunks, [], undefined, {}).gramaChunks!.map((d) => d.lote);
      MATA_ZONAS.ligada = true;
      let sombra = 0, qt = 0, naTerra = 0, foraDaTerra = 0, carpete = 0, foraDaMoitinha = 0, altoNaTerra = 0;
      for (const l of lotes) for (let i = 0; i < l.cartoes; i++) if (terraDaTrilha(l.matrizesCartoes[16 * i + 12], l.matrizesCartoes[16 * i + 14], s) > SEM_FIO[1]) carpete++;
      for (const l of lotes) for (let i = 0; i < l.tufos; i++) {
        const m = l.matrizesTufos, a = m[16 * i + 12], b = m[16 * i + 14], terra = terraDaTrilha(a, b, s);
        const alto = Math.hypot(m[16 * i + 4], m[16 * i + 5], m[16 * i + 6]);
        if (terra > SEM_FIO[1]) { naTerra++; altoNaTerra += alto; if (!tufoNaTerra(a, b, s)) foraDaMoitinha++; } else if (terra < 0.2) foraDaTerra++;
        if (zonaEm(a, b, s).luz < 0.05) { sombra += alto; qt++; }
      }
      return { flores: lotes.reduce((t, l) => t + l.flores, 0), naTerra, foraDaTerra, carpete, foraDaMoitinha, altoNaTerra: altoNaTerra / naTerra, alto: sombra / qt };
    });
    expect(hoje.naTerra).toBeGreaterThan(50);
    // Na terra da trilha o carpete acaba: só fio solto, em moitinhas, mais baixo que o do gramado.
    expect(hoje.carpete).toBeGreaterThan(50);
    expect(zonas.carpete).toBeLessThan(0.02 * hoje.carpete);
    expect(zonas.foraDaMoitinha).toBe(0);
    expect(zonas.altoNaTerra).toBeLessThan(0.7 * hoje.altoNaTerra);
    expect(Math.abs(zonas.foraDaTerra - hoje.foraDaTerra)).toBeLessThan(0.01 * hoje.foraDaTerra);
    expect(zonas.flores).toBeGreaterThan(1.3 * hoje.flores);
    expect(zonas.alto).toBeLessThan(0.9 * hoje.alto);
    expect(lugarEm(n.x, n.z, 'floresta', s).sombra).toBeLessThan(0.2);
  }, 30_000);

  it.each([[7, 300, -300], [77, 150, 100], [2024, -200, -150]])('a parada da clareira tem o marco nascido no plano, também perto de paredão e de água (semente %i)', (s, x, z) => {
    const p = lugarDaMata('clareira', s, { x, z })!, mx = p.x + 3.4 * p.olhar[0], mz = p.z + 3.4 * p.olhar[1];
    const { plano } = planoDe((Math.floor(mx / 16) - 1) * 16, (Math.floor(mz / 16) - 1) * 16, s, true);
    expect(plano.itens.some((i) => (i.tipo === 'tronco_caido' || i.tipo === 'rocha') && Math.hypot(i.x - mx, i.z - mz) < 0.5)).toBe(true);
  }, 30_000);

  it('o tronco do marco não faz ponte nem atravessa árvore quando há outro rumo, e a pedra só é escura no pé', () => {
    let troncos = 0, virados = 0, cruzam = 0, pedras = 0;
    for (const s of SEMENTES) for (const [x, z] of janelasDeMata(s, 2)) {
      const { veg, plano } = planoDe(x, z, s, true);
      for (const m of marcosNaArea(x + 4, z + 4, x + 76, z + 76, s)) for (const i of plano.itens) {
        if (i.x !== m.x || i.z !== m.z) continue;
        if (i.tipo === 'rocha' && i.tinta) { pedras++; expect(i.tinta[1] - alturaJogoEm(i.x, i.z, s)).toBeLessThan(0.2 * i.escala[0]); }
        if (i.tipo !== 'tronco_caido') continue;
        troncos++;
        if (i.giro !== m.giro) virados++;
        expect(caidaSeriaPonte(i.malha, i.x, i.z, i.giro, i.escala[0], s, (a, b) => alturaJogoEm(a, b, s))).toBe(false);
        const e = eixoDaCaida(i);
        if (veg.arvores.some((a) => distAoSegmento(a.x, a.z, i.x, i.z, e.x1, e.z1) < e.raio + 0.15)) cruzam++;
      }
    }
    expect(troncos).toBeGreaterThan(5);
    expect(pedras).toBeGreaterThan(5);
    expect(virados).toBeGreaterThan(0);
    expect(cruzam).toBe(0);
  }, 60_000);

  it('o chão da zona chega ao tom da grama, e trocar de semente não deixa o capim da outra', () => {
    const [x, z] = janelasDeMata(42, 1)[0];
    let escuro = 0;
    const tom = quenteNoLugar(42);
    for (let b = 0.5; b < 80; b++) for (let a = 0.5; a < 80; a++) { const t = tom(0.5, x + a, z + b); if (t < -0.5) escuro++; expect(t).toBeLessThan(1.5); }
    expect(escuro).toBeGreaterThan(300);
    let difere = 0;
    for (let k = 0; k < 40; k++) {
      const px = x + 2 * k + 0.3, a = tomNaMata(px, z + 40, 42), b = tomNaMata(px, z + 40, 7);
      expect(tomNaMata(px, z + 40, 42)).toBe(a);
      if (a !== b) difere++;
    }
    expect(difere).toBeGreaterThan(20);
  });

  it('no miolo da trilha não há moita: nem folha, nem abrigo, nem sombra, na beira da água e longe dela', () => {
    let beira = 0, tirada = 0;
    for (const s of [42, 7]) for (let a = -10; a < 10; a++) for (let b = -10; b < 10; b++) {
      for (const p of arbustosDoChunk(a, b, s)) { beira++; expect(trilhaLimpa(p.x, p.z, s)).toBe(false); }
      MATA_ZONAS.ligada = false;
      const todas = arbustosDoChunk(a, b, s).filter((p) => !p.mata);
      MATA_ZONAS.ligada = true;
      tirada += todas.filter((p) => trilhaLimpa(p.x, p.z, s)).length;
    }
    expect(beira).toBeGreaterThan(500);
    // A regra tem o que tirar.
    expect(tirada).toBeGreaterThan(0);
  }, 40_000);

  it('a terra da trilha chega ao chão desenhado: o vértice e o material', () => {
    const p = lugarDaMata('trilha', 42, { x: 0, z: 0 })!, L = TAMANHO_CHUNK;
    const geo = geometriaTerrenoRelevo(gerarChunkRelevo(Math.floor(p.x / L), Math.floor(p.z / L), 42)), atr = geo.getAttribute('trilhaChao');
    expect(atr.count).toBe(geo.getAttribute('position').count);
    let perto = 0;
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - p.x, pos.getZ(i) - p.z) < 0.4) perto = Math.max(perto, atr.getX(i));
    expect(perto).toBeGreaterThan(0.6);
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    comBiomasRelevo(mat);
    const { vertexShader: v, fragmentShader: f } = compilar(mat);
    expect(v).toContain('vTrilhaChao = trilhaChao;');
    expect(f).toContain('float terraChao = max(terraTrilha,');
    expect(f).toContain('float batida = max(0.4 * terraTrilha,');
  });

  it('na clareira a mancha tem mais flor', () => {
    const base = { prof: () => 0, borda: () => -Infinity, junco: () => null, lama: () => 0, altura: () => 0, leito: () => 0, lamina: () => null, bioma: () => 'floresta', tronco: () => null, sombra: () => 0.1 } as unknown as MundoCena;
    const flores = (clareira: boolean): number => [1, 2, 3, 4, 5].reduce((t, s) => {
      const cv = new CenarioVivo(s);
      cv.refazer(0, 0, { ...base, clareira: () => clareira }, { posicao: 0, noite: false });
      return t + cv.plantas.filter((p) => p.flor && Math.hypot(p.x, p.z) < 12).length;
    }, 0);
    expect(flores(true)).toBeGreaterThan(1.3 * flores(false));
  });

  it('a árvore velha da clareira passa das outras anciãs', () => {
    const s = 42, [x, z] = janelasDeMata(s, 1)[0], alturas = { velha: [] as number[], outra: [] as number[] };
    for (const [a, b] of janelasDeMata(s, 4)) {
      const { veg } = planoDe(a, b, s, true), velhas = motivosNaArea(a, b, a + 80, b + 80, s).filter((n) => n.motivo === 'velha');
      for (const t of veg.arvores) if (t.faixaPorte === 4 && t.especieF1 === 'carvalho') alturas[velhas.some((n) => Math.floor(n.x) === Math.floor(t.x) && Math.floor(n.z) === Math.floor(t.z)) ? 'velha' : 'outra'].push(t.porte!);
    }
    expect([x, z]).toBeTruthy();
    const media = (v: number[]): number => v.reduce((p, q) => p + q, 0) / v.length;
    expect(alturas.velha.length).toBeGreaterThan(1);
    expect(media(alturas.velha)).toBeGreaterThan(1.1 * media(alturas.outra));
  }, 30_000);
});
