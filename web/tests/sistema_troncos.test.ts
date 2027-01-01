/** OS TRONCOS LEVADOS no jogo (`sistemas/troncos`): saem do mapa, vão na boca, ficam onde ela os solta e voltam às listas ali, com a flora de verdade. */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { eixoDaCaida, formasDeCaidas, ponteDeCaidas } from '../src/sim/caidas';
import { colisoresDaFlora } from '../src/sim/contato';
import { chaveDe, type CaidaDoPlano } from '../src/sim/corte';
import { floraTipada, type ItemFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { Golpes, golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { FICAM } from '../src/sim/tronco_levado';
import type { Levados } from '../src/mundo_chunks';
import { criarTroncos } from '../src/sistemas/troncos';
import type { Jogo, Quadro } from '../src/sistemas/tipos';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';

const SEMENTES = [1, 7, 23, 42, 99, 314], DT = 1 / 60, q = { dt: DT } as Quadro, MAXIMO = golpesDe('lobo').carrega!.maximo_kg;
let flora: ReturnType<typeof criarFloraDeTeste>;
beforeAll(() => { flora = criarFloraDeTeste(floraDoJogo()); });

function jogoCom(itens: CaidaDoPlano[], arvores: { x: number; z: number; porte: number }[] = []) {
  const palco = new THREE.Scene(), olhar = { x: 1, y: 0 }, terra = { em: (_x: number, _z: number): number => 0, agua: (_x: number, _z: number): number => -9, laje: -Infinity }, janela = { aqui: true };
  let l: Levados = { fora: new Set(), itens: [], formas: [], colisores: [], naAgua: [] };
  const cena = {
    troncos: () => [...itens.filter((i) => FICAM.itens(i, l.fora)), ...l.itens],
    colisoresCorpo: () => [...colisoresDaFlora(itens).filter((c) => FICAM.colisores(c, l.fora)), ...l.colisores],
    caidas: () => [...formasDeCaidas(itens).filter((f) => FICAM.formas(f, l.fora)), ...l.formas],
    vegetacao: { arvores }, porLevados: (n: Levados) => { l = n; },
    montarFlora: (lista: readonly ItemFlora[]) => flora.montarPreparada(floraTipada({ itens: [...lista], arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas: [...new Set(lista.map((i) => i.malha))].sort(), triangulos: 0, frutos: [] })),
  };
  const chao = { leito: (x: number, z: number) => terra.em(x, z), visivel: (x: number, z: number) => Math.max(terra.em(x, z), terra.agua(x, z)), comLaje: (x: number, z: number) => Math.max(terra.em(x, z), terra.laje), lajes: { topo: () => terra.laje }, aguaDoMapa: () => null, dentro: () => janela.aqui, cena: () => ({ x: 900, z: 900 }) };
  const troncos = criarTroncos({ palco, cena, chao, janela: {}, corte: { dePe: (a: unknown) => a }, criatura: { corpo: { pos: {}, olhar, animal: 'lobo' } }, fauna: {} } as unknown as Jogo);
  const alvo = (x: number, z: number, raio = 2): AlvoDeGolpe | null => {
    let m: AlvoDeGolpe | null = null;
    troncos.alvos(x, z, raio, (a) => { m ??= a; });
    return m;
  };
  /** Ela anda com ele na boca; devolve se ele ainda está nela. */
  const puxar = (a: AlvoDeGolpe, de: { x: number; z: number }, rumo: number, metros: number): boolean => {
    olhar.x = Math.cos(rumo);
    olhar.y = Math.sin(rumo);
    for (let d = 0; d < metros; d += 0.02) {
      de.x += olhar.x * 0.02;
      de.z += olhar.y * 0.02;
      troncos.passo(q);
      if (!a.levar(de, 0.5, 1)) return false;
    }
    return true;
  };
  return { troncos, cena, olhar, palco, terra, janela, alvo, puxar, grupo: () => palco.getObjectByName('tronco-levado') };
}
const tronco = (r: Rng, escala = 0.8): CaidaDoPlano => ({ tipo: 'tronco_caido', malha: 'Troncos_caidos_2', x: r.range(-20, 20), y: 0, z: r.range(-20, 20), giro: r.range(0, 6.28), escala: [escala, escala, escala], cor: 0.9 });
const meio = (it: CaidaDoPlano) => { const e = eixoDaCaida(it); return { x: (it.x + e.x1) / 2, z: (it.z + e.z1) / 2 }; };

describe('o tronco levado', () => {
  it.each(SEMENTES)('sai do mapa na boca e volta às listas onde fica; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), outro = { ...tronco(r), x: 60 }, j = jogoCom([it0, outro]), boca = { x: it0.x, z: it0.z };
    const a = j.alvo(it0.x, it0.z)!;
    expect(a.kg).toBeLessThan(MAXIMO);
    a.prender();
    expect(j.cena.troncos()).toEqual([outro]);
    expect(j.cena.caidas()).toHaveLength(1);
    expect([...j.troncos.levados().celulas]).toEqual([[chaveDe(it0.x, it0.z), true]]);
    const antes = j.troncos.levados().versao, naBoca = j.cena.porLevados;
    let trocas = 0;
    j.cena.porLevados = (n) => { trocas++; naBoca(n); };
    expect(j.puxar(a, boca, r.range(0, 6.28), 8)).toBe(true);
    // Arrastando, nenhuma lista muda: nada se refaz por quadro.
    expect([trocas, j.troncos.levados().versao]).toEqual([0, antes]);
    a.soltar(boca);
    const [, novo] = j.cena.troncos(), e = eixoDaCaida(novo);
    expect(Math.hypot(novo.x - boca.x, novo.z - boca.z)).toBeLessThan(1e-6);
    expect(e.L).toBeCloseTo(eixoDaCaida(it0).L, 9);
    expect(j.cena.caidas()).toHaveLength(2);
    expect(j.cena.colisoresCorpo().some((c) => c.tipo === 'tronco' && Math.hypot(c.ax - novo.x, c.az - novo.z) < 1e-6)).toBe(true);
    // O desenho foi junto: o que estava na ponta do tronco está na ponta do novo.
    const g = j.grupo()!, e0 = eixoDaCaida(it0), ponta = new THREE.Vector3(e0.x1, 0, e0.z1).applyMatrix4(g.matrixWorld);
    expect(Math.hypot(ponta.x - e.x1, ponta.z - e.z1)).toBeLessThan(0.02);
    expect(g.children.every((o) => o.userData.sombraDinamica === false)).toBe(true);
    // E se pega de novo, dali.
    const m = meio(novo), b = j.alvo(m.x, m.z)!;
    expect(b.id).not.toBe(a.id);
    b.prender();
    expect(j.cena.troncos()).toEqual([outro]);
    b.soltar(m);
    expect(j.palco.children).toHaveLength(1);
  });

  it.each(SEMENTES)('ela vai longe e volta: ele segue onde ficou; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), j = jogoCom([it0]), boca = { x: it0.x, z: it0.z }, a = j.alvo(it0.x, it0.z)!;
    a.prender();
    j.puxar(a, boca, r.range(0, 6.28), 5);
    a.soltar(boca);
    const ficou = j.cena.troncos();
    j.janela.aqui = false;
    j.troncos.mudou.janela();
    expect([j.cena.troncos().length, j.grupo()!.visible]).toEqual([0, false]);
    j.janela.aqui = true;
    j.troncos.mudou.janela();
    expect([j.cena.troncos(), j.grupo()!.visible]).toEqual([ficou, true]);
  });

  it.each(SEMENTES)('a árvore no caminho o trava, e ele escapa da boca; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), rumo = r.range(0, 6.28), boca = { x: it0.x, z: it0.z }, arv = { x: it0.x + Math.cos(rumo) * 5, z: it0.z + Math.sin(rumo) * 5, porte: 1 };
    const j = jogoCom([it0], [arv]), a = j.alvo(it0.x, it0.z)!;
    // Pelos golpes dela, como no jogo: é a regra que o solta.
    const eventos: string[] = [], golpes = new Golpes((e) => void eventos.push(e)), ela = { x: boca.x, z: boca.z, rx: Math.cos(rumo), rz: Math.sin(rumo), adiante: 0.6, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { ...boca, alto: 0.5 }, alcanca: () => true };
    const quadro = (): void => { j.troncos.passo(q); golpes.passo(DT, 'lobo', ela, (x, z, raio, _tipos, visita) => j.troncos.alvos(x, z, raio, visita)); };
    golpes.pedir('lobo', null, true);
    for (let k = 0; k < 12; k++) quadro();
    expect(golpes.preso?.id).toBe(a.id);
    Object.assign(j.olhar, { x: ela.rx, y: ela.rz });
    for (let d = 0; d < 12 && golpes.preso; d += 0.02) {
      ela.x += ela.rx * 0.02;
      ela.z += ela.rz * 0.02;
      Object.assign(ela.boca, { x: ela.x, z: ela.z });
      quadro();
    }
    expect([golpes.preso, eventos.at(-1)]).toEqual([null, 'golpe:solta']);
    // Solto de verdade: no chão, nas listas, e se morde de novo.
    expect([j.cena.troncos().length, j.cena.colisoresCorpo().length > 0, j.grupo()!.children.every((o) => o.userData.sombraDinamica === false)]).toEqual([1, true, true]);
    const n = meio(j.cena.troncos()[0]);
    expect(j.alvo(n.x, n.z)).not.toBeNull();
    const [f] = j.cena.caidas(), t = Math.max(0, Math.min(1, ((arv.x - f.x0) * (f.x1 - f.x0) + (arv.z - f.z0) * (f.z1 - f.z0)) / ((f.x1 - f.x0) ** 2 + (f.z1 - f.z0) ** 2)));
    expect(Math.hypot(f.x0 + (f.x1 - f.x0) * t - arv.x, f.z0 + (f.z1 - f.z0) * t - arv.z)).toBeGreaterThan(f.raio + 0.1);
  });

  it.each(SEMENTES)('solto por cima do riacho, é ponte, e na água funda boia; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), j = jogoCom([it0]), boca = { x: it0.x, z: it0.z }, a = j.alvo(it0.x, it0.z)!, rumo = r.range(0, 6.28), cs = Math.cos(rumo), sn = Math.sin(rumo), x0 = it0.x, z0 = it0.z;
    const ao = (x: number, z: number): number => (x - x0) * cs + (z - z0) * sn;
    // Um riacho de 1,6 m, a 20 m, atravessado no rumo dela.
    j.terra.em = (x, z) => (Math.abs(ao(x, z) - 20) < 0.8 ? -0.9 : 0);
    j.terra.agua = (x, z) => (Math.abs(ao(x, z) - 20) < 0.8 ? -0.2 : -9);
    a.prender();
    expect(j.puxar(a, boca, rumo, 21.6)).toBe(true);
    a.soltar(boca);
    const [f] = j.cena.caidas(), k = (20 - ao(f.x0, f.z0)) / (ao(f.x1, f.z1) - ao(f.x0, f.z0)), topo = ponteDeCaidas([f], f.x0 + (f.x1 - f.x0) * k, f.z0 + (f.z1 - f.z0) * k, j.terra.em, () => 0.7);
    expect(topo).not.toBeNull();
    expect(topo!).toBeGreaterThan(-0.05);
    // O lago inteiro: o topo passa da água, e o meio dele fica dentro.
    j.terra.em = () => -3;
    j.terra.agua = () => 0;
    j.troncos.mudou.relevo();
    const [b] = j.cena.caidas();
    expect(b.y0 + b.raio).toBeGreaterThan(0.01);
    expect(b.y0 - b.raio).toBeLessThan(-0.01);
  });

  it.each(SEMENTES)('deita por cima da laje, e desce quando ela sai; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), j = jogoCom([it0]), boca = { x: it0.x, z: it0.z }, a = j.alvo(it0.x, it0.z)!;
    a.prender();
    j.puxar(a, boca, r.range(0, 6.28), 4);
    j.terra.laje = 0.6;
    a.soltar(boca);
    expect(j.cena.troncos()[0].y).toBeCloseTo(0.58, 6);
    j.terra.laje = -Infinity;
    j.troncos.mudou.lajes();
    expect(j.cena.troncos()[0].y).toBeCloseTo(-0.02, 6);
  });

  it.each(SEMENTES)('o que nasceu cruzado com outro ainda sai dali; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r), m = meio(it0), cruz = { ...tronco(r, 1.15), giro: it0.giro + Math.PI / 2 }, mc = meio(cruz);
    cruz.x += m.x - mc.x;
    cruz.z += m.z - mc.z;
    const j = jogoCom([it0, cruz]), a = j.alvo(it0.x, it0.z)!, boca = { x: it0.x, z: it0.z }, rumo = Math.atan2(it0.z - m.z, it0.x - m.x);
    a.prender();
    expect(j.puxar(a, boca, rumo, 6)).toBe(true);
    expect(Math.hypot(boca.x - it0.x, boca.z - it0.z)).toBeGreaterThan(5);
  });

  it.each(SEMENTES)('o pesado cede e volta, e nada muda no mapa; semente %i', (s) => {
    const r = new Rng(s), it0 = tronco(r, 1.15), j = jogoCom([it0]), a = j.alvo(it0.x, it0.z)!;
    expect(a.kg).toBeGreaterThan(MAXIMO);
    a.ceder!({ x: 1, y: 0 });
    // Só cede: o que dá na casca dele fica.
    expect([...j.troncos.levados().celulas.values()]).toEqual([false]);
    let longe = 0;
    for (let k = 0; k < 60; k++) {
      j.troncos.passo(q);
      const g = j.grupo();
      if (g) longe = Math.max(longe, new THREE.Vector3(it0.x, 0, it0.z).applyMatrix4(g.matrixWorld).x - it0.x);
    }
    expect(longe).toBeGreaterThan(0.04);
    expect([j.cena.troncos(), j.grupo(), j.troncos.levados().celulas.size]).toEqual([[it0], undefined, 0]);
  });
});
