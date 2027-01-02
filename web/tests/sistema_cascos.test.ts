/** OS CASCOS no jogo (`sistemas/cascos`): cada pata que pousa deixa o buraco do jeito que ele vinha, e só a que avisa que desliza risca. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { criarSistemaGrama } from '../src/grama_view';
import { medidasDe, type Animal } from '../src/sim/animal';
import { fundoDoLago, fundosEm, type Fundo } from '../src/sim/mapa/fundo_lago';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { aguaFixaEm, baciasDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { Rng } from '../src/sim/rng';
import { criarCascos } from '../src/sistemas/cascos';
import { fundoNoPonto } from '../src/pegadas_lama';
import { geometriaTerrenoRelevo } from '../src/terreno_relevo_view';
import { PX_CELULA as PX } from '../src/streaming_comum';
import type { Jogo, Quadro, VistaDela } from '../src/sistemas/tipos';

const SEMENTES = [1, 7, 42, 314], DT = 1 / 60;
const v = (...n: number[]): { toArray(): number[] } => ({ toArray: () => n });
/** A água de um pedaço do mundo: as malhas do chão, o leito e a fundura (m). */
interface Agua { readonly chunks: readonly unknown[]; leito(x: number, z: number): number; fundura(x: number, z: number): number }
/** A terra até `divisaX` (m) e a laje dali em diante; com a `grama` do jogo, o chão é gramado; `agua`: a de verdade dali. */
function jogoCom(semente: number, divisaX = Infinity, grama?: object, agua?: Agua) {
  let animal: Animal = 'bisao', corre = false, empurra = false;
  const chao = { y: 0 }, tempo = { s: 0 }, leito = agua?.leito ?? (() => chao.y), fundura = agua?.fundura ?? (() => 0), atras = { x: 0, z: 0 };
  const uniforms = Object.fromEntries(Object.entries({
    uGramaA: v(0.55, 0.64, 0.2), uGramaB: v(0.64, 0.71, 0.24), uGramaVariacao: 0.05, uGramaMatiz: 1, uGramaBaseTom: 0.56, uGramaBaseCor: v(0.43, 1.22, 0.45), uGramaPontaTom: 0.83,
    uGramaMolhado: 0.25, uChaoFrio: v(0.48, 1.17, 0.91), uChaoQuente: v(1.45, 0.94, 0.28), uChaoMancha: 0.7,
  }).map(([k, value]) => [k, { value }]));
  /** As células que os cascos pediram: cada uma é o ponto que a pediu. */
  const aqui: [number, number][] = [], clima = { chuva: 0 };
  const jogo = {
    chao: {
      materia: (x: number, z: number) => ({ terra: 1, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, agua: fundura(x, z) > 0, y: leito(x, z) + Math.max(0, fundura(x, z)), copa: 0 }), lajes: { topo: (x: number) => (x > divisaX ? 1 : -99) }, apoioAlto: () => null, leito,
      celulaDaAgua: (x: number, z: number) => aqui.push([x, z]) - 1,
      dentro: () => true, fundura, px: (x: number, z: number) => ({ x, y: z }), cena: (p: { x: number; y: number }, em = { x: 0, z: 0 }) => Object.assign(em, { x: p.x, z: p.y }),
    },
    janela: { agua: { agua: new Proxy([], { get: (_, i) => fundura(...aqui[Number(i)]) }) }, mapa: { semente, celulas: [], origem: [0, 0], pesos: [] }, superficie: { amostrar: () => ({ umidade: 0, serapilheira: 0 }) }, mundo: { celulaDe: (p: unknown) => p, dentro: () => true, caminhoLivre: () => true } },
    cena: { conteudoAtual: { chunks: agua?.chunks ?? [] }, grama: { ...grama, coberto: () => !!grama, quenteEm: () => 0.5, uniforms } },
    criatura: { medidas: () => medidasDe(animal) }, clima, corte: { rocado: () => false }, fogo: { miuda: () => 1 }, tempo: { estado: () => ({ posicaoEstacao: 1 }) },
  };
  const s = criarCascos(jogo as unknown as Jogo);
  const passo = (...pousos: { x: number; z: number }[]): void => s.passo({ dt: DT, calendario: tempo.s } as Quadro, {
    ponto: { x: atras.x * PX, y: atras.z * PX }, corpo: { pos: { x: 0, y: 0 }, correndo: () => corre, forca: { postura: () => (empurra ? { qual: 'empurra', quanto: 1 } : null) }, peso: { freia: 0 } }, pousos: pousos.map((p) => ({ ...p, rumo: 0 })),
  } as unknown as VistaDela);
  return { s, passo, chunks: agua?.chunks, chao, clima, tempo, atras, marcas: () => s.testes.vivas(), ser: (a: Animal) => { animal = a; }, vir: (jeito: 'anda' | 'corre' | 'empurra') => { corre = jeito === 'corre'; empurra = jeito === 'empurra'; } };
}

describe('no fundo da água', () => {
  const ESPERA = { lodo: 'lama', folhas: 'lama', plantas: 'terra', areia: 'terra', pedra: 'cascalho', rio: 'cascalho' } as const;
  const vistos = new Map<string, number>();
  it.each([42, 7, 1234])('onde ela pisa, cada pata abre o material do fundo, na altura dele; semente %i', (semente) => {
    const r = new Rng(semente), bacias = baciasDoRelevo(-200, -200, 200, 200, semente), porFundo = new Map(bacias.map((b) => [fundoDoLago(b, semente), b])), funduras = new Map<string, number>();
    expect(porFundo.size).toBeGreaterThan(1);
    for (const b of porFundo.values()) {
      const cx = Math.floor(b.lagoX / 16), cz = Math.floor(b.lagoZ / 16), malhas = [[0, 0], [1, 0], [0, 1]].map(([i, k]) => geometriaTerrenoRelevo(gerarChunkRelevo(cx + i, cz + k, semente)));
      for (const g of malhas) g.computeBoundingBox();
      const nivel = (x: number, z: number): number => aguaFixaEm(x, z, semente)?.nivel ?? -Infinity, leito = (x: number, z: number): number => alturaJogoEm(x, z, semente), fundura = (x: number, z: number): number => Math.max(0, nivel(x, z) - leito(x, z));
      const j = jogoCom(semente, Infinity, undefined, { chunks: malhas.map((geometry) => ({ relevo: { mesh: { geometry } } })), leito, fundura });
      for (let n = 0; n < 400; n++) {
        const g = malhas[n % malhas.length].boundingBox!, x = r.range(g.min.x + 0.5, g.max.x - 0.5), z = r.range(g.min.z + 0.5, g.max.z - 0.5), agua = aguaFixaEm(x, z, semente), fundo = fundura(x, z);
        // Onde o fundo é um só, e ela dá pé.
        if (!agua || fundo < 0.2 || fundo > 0.7) continue;
        const pesos = fundosEm(x, z, agua, semente), qual = (Object.keys(pesos) as Fundo[]).find((f) => pesos[f] > 0.97) ?? (agua.tipo === 'rio' && Object.values(pesos).every((p) => p < 0.01) ? 'rio' : null), antes = j.marcas().at(-1);
        j.passo({ x, z });
        const m = j.marcas().at(-1);
        if (!m || m === antes) continue;
        const chao = j.s.testes.chao(x, z)!;
        expect(m.y, `${x},${z}`).toBeCloseTo(leito(x, z), 6);
        funduras.set(chao, m.fundo);
        const sob = fundoNoPonto(j.chunks as never, x, z);
        if (!qual || sob.quanto < 1 || (sob.lama > 0.02 && qual !== 'lodo') || (qual === 'lodo' && sob.lama < 0.9)) continue;
        expect(chao, `${qual} em ${x},${z}`).toBe(ESPERA[qual]);
        vistos.set(qual, (vistos.get(qual) ?? 0) + 1);
      }
    }
    if (funduras.has('lama') && funduras.has('terra')) expect(funduras.get('lama')!).toBeGreaterThan(funduras.get('terra')!);
    if (funduras.has('terra') && funduras.has('cascalho')) expect(funduras.get('terra')!).toBeGreaterThan(funduras.get('cascalho')!);
  });
  it('as três sementes passaram por todos os materiais', () => {
    for (const f of ['lodo', 'plantas', 'rio']) expect(vistos.get(f), f).toBeGreaterThan(3);
  });
  it('a marca fica quando a água baixa, e a chuva só a apressa fora dela', () => {
    let fundo = 0.4;
    const j = jogoCom(7, Infinity, undefined, { chunks: [], leito: () => -0.4, fundura: (x) => (x < 0 ? fundo : 0) });
    j.passo({ x: -3, z: 0 }, { x: 3, z: 0 });
    j.clima.chuva = 1;
    j.tempo.s = 3600;
    j.passo();
    const [dentro, fora] = j.marcas();
    expect(dentro.forca).toBeGreaterThan(fora.forca * 1.3);
    fundo = 0;
    j.clima.chuva = 0;
    j.tempo.s = 0;
    j.passo();
    expect(j.marcas()[0]).toBe(dentro);
    expect(dentro.y).toBeCloseTo(-0.4, 6);
  });
});

describe('os cascos no jogo', () => {
  it.each(SEMENTES)('um buraco por pata, do tamanho do casco, mais fundo correndo e mais ainda empurrando; semente %i', (semente) => {
    const r = new Rng(semente), j = jogoCom(semente), { casco } = medidasDe('bisao');
    for (const jeito of ['anda', 'corre', 'empurra'] as const) { j.vir(jeito); j.passo({ x: r.range(-40, 40), z: r.range(-40, 40) }); }
    const [anda, corre, empurra] = j.marcas();
    expect(j.marcas()).toHaveLength(3);
    for (const m of j.marcas()) expect([m.longo, m.sulco]).toEqual([casco!.longo_m, undefined]);
    expect(anda.fundo).toBeLessThan(corre.fundo);
    expect(corre.fundo).toBeLessThan(empurra.fundo);
  });
  it.each(SEMENTES)('no gramado, a grama fica inteira: nos buracos, entre eles e em volta, andando, correndo, empurrando e deslizando; semente %i', (semente) => {
    const grama = criarSistemaGrama({}, superficieJson), { lote } = gramaDosChunks([[0, 0]], semente)[0], malhas: THREE.InstancedMesh[] = [], j = jogoCom(semente, Infinity, grama);
    const plantar = (): unknown => grama.malhas(structuredClone(lote), [0, 0]).grupo.traverse((o) => { if (o instanceof THREE.InstancedMesh) malhas.push(o); });
    plantar();
    const eram = malhas.map((m) => Float32Array.from(m.instanceMatrix.array));
    ['anda', 'corre', 'empurra'].forEach((jeito, k) => {
      j.vir(jeito as 'anda');
      for (let x = 1; x < 15; x += 0.3) j.passo({ x, z: 3 + k * 3 }, { x: x + 0.1, z: 3.4 + k * 3 });
    });
    for (let k = 0; k < 40; k++) { j.s.deslizar({ pata: 0, x: 2 + k * 0.1, z: 13, forca: 1 }); j.passo(); }
    const pes = eram.flatMap((a) => Array.from({ length: a.length / 16 }, (_, i) => [a[i * 16 + 12], a[i * 16 + 14]])), perto = pes.filter(([x, z]) => j.marcas().some((m) => Math.hypot(m.x - x, m.z - z) < 0.5));
    expect(perto.length).toBeGreaterThan(100);
    expect(j.marcas().filter((m) => j.s.testes.chao(m.x, m.z) === 'grama').length).toBeGreaterThan(100);
    // O pedaço de mundo que chega depois das pisadas também vem inteiro.
    plantar();
    expect(malhas).toHaveLength(2 * eram.length);
    malhas.forEach((m, i) => { expect(m.instanceMatrix.array).toEqual(eram[i % eram.length]); expect(m.instanceMatrix.updateRanges).toEqual([]); });
  });
  it.each(SEMENTES)('na pedra, nenhum, nem deslizando; quem não tem casco não marca; semente %i', (semente) => {
    const x = new Rng(semente).range(-40, 40), j = jogoCom(semente, x);
    j.passo({ x: x + 1, z: 0 });
    for (let k = 0; k < 60; k++) { j.s.deslizar({ pata: 0, x: x - 1 + k * 0.05, z: 0, forca: 1 }); j.passo(); }
    expect(j.marcas().length).toBeGreaterThan(0);
    for (const m of j.marcas()) expect(m.x + m.longo / 2).toBeLessThanOrEqual(x);
    const n = j.marcas().length;
    j.ser('lobo');
    j.passo({ x: x - 5, z: 0 });
    expect(j.marcas()).toHaveLength(n);
  });
  it('freando: as quatro patas que avisam riscam até onde param, os pousos da marcha calam, e sem aviso elas se fecham', () => {
    const j = jogoCom(7), patas = [[0.6, 0.2], [0.6, -0.2], [-0.6, 0.2], [-0.6, -0.2]];
    j.vir('corre');
    for (let k = 0; k <= 30; k++) {
      patas.forEach(([x, z], pata) => j.s.deslizar({ pata, x: x + k * 0.03, z, forca: 1 }));
      j.passo({ x: k, z: 3 });
      // Um quadro sem aviso não parte o sulco.
      if (k === 12) j.passo();
    }
    expect(j.marcas()).toHaveLength(4);
    for (const m of j.marcas()) { expect(m.longo).toBeGreaterThan(0.8); expect(m.sulco!.fim).toBeLessThan(1); }
    for (let k = 0; k < 10; k++) j.passo();
    j.passo({ x: 9, z: 0 });
    expect(j.marcas()).toHaveLength(5);
    expect(j.marcas().at(-1)!.sulco).toBeUndefined();
  });
  it('o buraco fica onde a pata se vê, e não no passo que o desenho ainda não mostrou', () => {
    const j = jogoCom(7);
    Object.assign(j.atras, { x: -0.1, z: 0.04 });
    j.passo({ x: 3, z: 2 });
    expect(j.marcas()[0].x).toBeCloseTo(2.9, 6);
    expect(j.marcas()[0].z).toBeCloseTo(2.04, 6);
  });
  it('a cratera leva as marcas até a beira dela, e só elas', () => {
    const j = jogoCom(7);
    for (const x of [0, 2.5, 2.9, 3.4]) j.passo({ x, z: 0 });
    (j.s.mudou.relevo as (a: unknown) => void)({ selo: { x: 0, z: 0, raio: 3, altura: -0.8 } });
    expect(j.marcas().map((m) => m.x)).toEqual([3.4]);
  });
  it('a laje que muda leva as marcas cujo chão mudou de altura, e só elas', () => {
    const j = jogoCom(7), avisar = j.s.mudou.lajes as () => void;
    j.passo({ x: 0, z: 0 });
    avisar();
    expect(j.marcas()).toHaveLength(1);
    j.chao.y = -1.2;
    avisar();
    j.passo();
    expect(j.marcas()).toHaveLength(0);
  });
  it.each(['salto', 'troca de animal'])('no meio do sulco, %s o encerra: o que vem depois é outro', (qual) => {
    const j = jogoCom(7), risca = (de: number): void => { for (let k = 0; k < 8; k++) { j.s.deslizar({ pata: 0, x: de + k * 0.06, z: 0, forca: 1 }); j.passo(); } };
    risca(0);
    if (qual === 'salto') (j.s.mudou.salto as () => void)(); else { j.ser('lobo'); j.passo(); j.ser('bisao'); }
    risca(0.8);
    expect(j.marcas()).toHaveLength(2);
    for (const m of j.marcas()) expect(m.longo).toBeLessThan(0.5);
  });
  it('derrapando no lugar, as patas não empilham marcas', () => {
    const j = jogoCom(7);
    j.vir('empurra');
    for (let k = 0; k < 1200; k++) {
      const pata = Math.floor(k / 20) % 4, vai = (k % 20) / 20;
      j.s.deslizar({ pata, x: (pata < 2 ? 0.6 : -0.6) - 0.4 * vai, z: pata % 2 ? 0.2 : -0.2, forca: 1 });
      j.passo();
    }
    expect(j.marcas()).toHaveLength(4);
  });
});
