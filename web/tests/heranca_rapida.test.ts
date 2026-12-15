import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import terrenosJson from '../src/data/terrenos.json';
import aguaJson from '../src/data/agua.json';
import fogoJson from '../src/data/fogo.json';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import type { EstadoClima } from '../src/sim/clima';
import type { Superficie } from '../src/sim/superficie';
import { CAMADAS, type Fogo } from '../src/sim/fogo';
import { medianaPorSelecao, type Agua } from '../src/sim/agua';
import { Rng } from '../src/sim/rng';
import { chover } from '../src/sim/chuva_agua';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { herdarSobreposicao, type EstadoJanela } from '../src/sim/continuidade';
import { buffersDoEstatico, estaticoDaJanela, type EstaticoJanela } from '../src/sim/mapa/estatico_janela';
import type { VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import { OTIM } from '../src/otim';
import {
  campoAguaDaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  superficieDaJanela,
} from '../src/mundo_chunks';

// L4 (lote 4): a herança barata da troca de janela (`OTIM.herancaRapida`) e a
// `Superficie` com os arrays estáticos do Worker (`OTIM.superficieNoWorker`)
// dão o MESMO resultado das contas de antes, bit a bit, em janelas reais com
// estado não trivial (neve, pegadas, chuva, poça com movimento, fonte,
// escavações e fogo aceso).
const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;
const [OX, OZ] = origemDoSelo(SEMENTE);
const NEVANDO = {
  tipo: 'neve', rotulo: 'neve', nuvens: 0.9, precipitacao: 0.6, vento: 0.2, neblina: 0,
  temperatura: -6, chuva: 0, neve: 0.6,
} as EstadoClima;

type Janela = EstadoJanela & { fogo: Fogo };
type Privado = Record<string, unknown>;

/** Bytes de um array tipado (compara bit a bit, −0 e NaN incluídos). */
function bits(a: ArrayBufferView): Uint8Array {
  return new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
}

/** Primeiro byte diferente (−1: iguais), para a mensagem do teste. */
function diferenca(a: ArrayBufferView, b: ArrayBufferView): number {
  const x = bits(a), y = bits(b);
  if (x.length !== y.length) return -2;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return i;
  return -1;
}

function igual(nome: string, a: ArrayBufferView, b: ArrayBufferView): void {
  expect(diferenca(a, b), nome).toBe(-1);
}

function camposSuperficie(s: Superficie): Record<string, ArrayBufferView> {
  const p = s as unknown as Privado;
  return {
    textura: s.textura,
    neve: p.neve as Float32Array,
    umidade: p.umidade as Float32Array,
    serapilheira: p.serapilheira as Float32Array,
    pegada: p.pegada as Float32Array,
    exposicao: p.exposicao as Float32Array,
    lama: p.lama as Float32Array,
    piso: p.piso as Float32Array,
  };
}

function compararSuperficie(a: Superficie, b: Superficie): void {
  const ca = camposSuperficie(a), cb = camposSuperficie(b);
  for (const k of Object.keys(ca)) igual(`superficie.${k}`, ca[k], cb[k]);
}

/** A textura é sempre os bytes dos floats (a base do caminho barato). */
function texturaConfereComFloats(s: Superficie): void {
  const c = camposSuperficie(s);
  const canais = [c.neve, c.umidade, c.serapilheira, c.pegada] as Float32Array[];
  let erradas = 0;
  for (let k = 0; k < canais[0].length; k++) {
    for (let ch = 0; ch < 4; ch++) {
      const v = canais[ch][k];
      if (s.textura[k * 4 + ch] !== Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * 255)) erradas++;
    }
  }
  expect(erradas).toBe(0);
}

function vetorFluxo(g: Agua): Float64Array {
  const out = new Float64Array(g.fluxo.length * 2);
  g.fluxo.forEach((f, i) => { out[i * 2] = f.x; out[i * 2 + 1] = f.y; });
  return out;
}

function compararAgua(a: Agua, b: Agua): void {
  igual('agua.agua', a.agua, b.agua);
  igual('agua.umidade', a.umidade, b.umidade);
  igual('agua.canos', a.canos, b.canos);
  igual('agua.fluxo', vetorFluxo(a), vetorFluxo(b));
  expect(a.ativos()).toEqual(b.ativos());
  expect([...a.fontes]).toEqual([...b.fontes]);
  expect([...a.rios]).toEqual([...b.rios]);
  expect(Object.is(a.retido, b.retido)).toBe(true);
  expect([a.encharque, a.cheia, a.versao]).toEqual([b.encharque, b.cheia, b.versao]);
  const pa = a as unknown as Privado, pb = b as unknown as Privado;
  expect(pa._novos).toEqual(pb._novos);
  const da = pa._destinoGota as Int32Array | null, db = pb._destinoGota as Int32Array | null;
  expect(da === null).toBe(db === null);
  if (da && db) igual('agua._destinoGota', da, db);
}

function compararFogo(a: Fogo, b: Fogo): void {
  for (const k of CAMADAS) igual(`fogo.resta.${k}`, a.resta[k], b.resta[k]);
  igual('fogo.calor', a.calor, b.calor);
  igual('fogo.acesas', a.acesas, b.acesas);
  igual('fogo.aquecimento', a.aquecimento, b.aquecimento);
  igual('fogo.queimado', a.queimado, b.queimado);
  igual('fogo.foco', a.foco, b.foco);
  const pa = a as unknown as Privado, pb = b as unknown as Privado;
  expect([...(pa._ativos as Set<number>)]).toEqual([...(pb._ativos as Set<number>)]);
  expect([...(pa._focos as Map<number, unknown>)]).toEqual([...(pb._focos as Map<number, unknown>)]);
  expect([pa._proxFoco, a.versao]).toEqual([pb._proxFoco, b.versao]);
}

interface Base {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
}

const bases = new Map<string, Base>();
function base(ox: number, oz: number): Base {
  const chave = `${ox},${oz}`;
  let b = bases.get(chave);
  if (!b) {
    const mapa = gerarJanela(ox, oz, SEMENTE);
    b = { mapa, vegetacao: gerarVegetacaoDaJanela(mapa) };
    bases.set(chave, b);
  }
  return b;
}

function janela(ox: number, oz: number): Janela {
  const { mapa, vegetacao } = base(ox, oz);
  return {
    origem: { x: mapa.origem[0], y: mapa.origem[1] },
    mundo: mundoDaJanela(mapa, TERRENOS, vegetacao),
    superficie: superficieDaJanela(mapa, vegetacao),
    agua: campoAguaDaJanela(mapa, aguaJson),
    fogo: fogoDaJanela(mapa, vegetacao, [], fogoJson),
  };
}

/** Célula de terra seca no centro, longe dos rios (poça, fonte e fogo). */
function terraNoCentro(a: Janela, salto: number): { x: number; y: number }[] {
  const celulas = base(a.origem.x, a.origem.y).mapa.celulas;
  const out: { x: number; y: number }[] = [];
  for (let z = 20; z < 60; z += salto) {
    for (let x = 20; x < 60; x += salto) {
      let seco = true;
      for (let dz = -3; dz <= 3 && seco; dz++) for (let dx = -3; dx <= 3; dx++) {
        if (celulas[z + dz][x + dx] === '~') seco = false;
      }
      if (seco) out.push({ x, y: z });
    }
  }
  return out;
}

/** A janela de origem com um pouco de tudo acontecendo. */
function janelaComEstado(): Janela {
  const a = janela(OX, OZ);
  for (let h = 0; h < 6; h++) a.superficie.passo(600, NEVANDO, 3);
  const terra = terraNoCentro(a, 3);
  expect(terra.length).toBeGreaterThan(20);
  for (const c of terra.slice(0, 30)) {
    a.superficie.pisar(a.origem.x + c.x + 0.3, a.origem.y + c.y + 0.6);
    a.mundo.escavar(c, SUPERFICIE);
  }
  a.agua.adicionarAgua(terra[3], 0.6, 2.5);
  a.agua.fonte(terra[8], 0.05);
  for (let k = 0; k < 600; k++) {
    chover(a.agua, 1, 1 / 30, k);
    a.agua.passo(1 / 30);
  }
  a.superficie.passo(600, { ...NEVANDO, temperatura: 8, chuva: 0.8, neve: 0 } as EstadoClima, 3);
  let acesas = 0;
  for (const c of terra) if (acesas < 12 && a.fogo.acender(c)) acesas++;
  expect(acesas).toBeGreaterThan(3);
  for (let k = 0; k < 45; k++) a.fogo.passo(1 / 30, undefined, a.agua);
  expect(a.fogo.nAtivos).toBeGreaterThan(0);
  expect(a.agua.retido).toBeGreaterThan(0);
  expect(a.agua.ativos().length).toBeGreaterThan(50);
  return a;
}

describe('L4 — herança rápida da troca de janela (OTIM.herancaRapida)', () => {
  let a: Janela;
  beforeAll(() => {
    a = janelaComEstado();
  });

  it.each([
    ['leste', 16, 0],
    ['oeste', -16, 0],
    ['sul', 0, 16],
    ['diagonal', 16, 16],
    ['diagonal oposta', -16, -16],
    ['sem sobreposição', 96, 0],
  ])('%s: as duas chaves dão o mesmo estado, bit a bit, e o passo seguinte também', (_n, dx, dz) => {
    const lenta = janela(OX + dx, OZ + dz);
    const rapida = janela(OX + dx, OZ + dz);
    const h1 = herdarSobreposicao(a, lenta, false);
    const h2 = herdarSobreposicao(a, rapida, true);
    expect(h2).toEqual(h1);
    expect(lenta.mundo.totalEscavadas).toBe(rapida.mundo.totalEscavadas);
    compararSuperficie(lenta.superficie, rapida.superficie);
    expect(rapida.superficie.consumirSujo()).toBe(lenta.superficie.consumirSujo());
    texturaConfereComFloats(rapida.superficie);
    compararAgua(lenta.agua, rapida.agua);
    expect(lenta.fogo.copiarSobreposicaoDe(a.fogo, dx, dz, false)).toBe(rapida.fogo.copiarSobreposicaoDe(a.fogo, dx, dz, true));
    compararFogo(lenta.fogo, rapida.fogo);
    if (dx === 16 && dz === 0) {
      // A chuva guardada passa à faixa nova pelo destino da gota.
      expect((rapida.agua as unknown as Privado)._destinoGota).not.toBeNull();
    }

    // A ordem do conjunto ativo e do fogo decide as somas dos próximos passos.
    for (const j of [lenta, rapida]) {
      for (let k = 0; k < 20; k++) {
        chover(j.agua, 1, 1 / 30, k);
        j.agua.passo(1 / 30);
        j.fogo.passo(1 / 30, undefined, j.agua);
      }
      j.superficie.passo(300, NEVANDO, 3);
    }
    compararAgua(lenta.agua, rapida.agua);
    compararFogo(lenta.fogo, rapida.fogo);
    compararSuperficie(lenta.superficie, rapida.superficie);
  });

  it('a textura da janela de origem continua sendo os bytes dos floats', () => {
    texturaConfereComFloats(a.superficie);
  });
});

describe('L4 — a Superficie com o estático do Worker (OTIM.superficieNoWorker)', () => {
  const antes = OTIM.superficieNoWorker;
  afterEach(() => {
    OTIM.superficieNoWorker = antes;
  });

  /** O estático como chega do Worker: clonado com os buffers transferidos. */
  function doWorker(b: Base): EstaticoJanela {
    const est = estaticoDaJanela(b.mapa, {}, b.vegetacao);
    const buffers = buffersDoEstatico(est);
    expect(new Set(buffers).size).toBe(buffers.length);
    const s = est.superficie!;
    for (const arr of [s.exposicao, s.lama, s.piso]) expect(buffers).toContain(arr.buffer);
    return structuredClone(est, { transfer: buffers });
  }

  it.each([
    ['origem', 0, 0],
    ['leste', 16, 0],
    ['norte', 0, -32],
  ])('%s: o construtor com o estático dá a mesma superfície, bit a bit, sem copiar os arrays', (_n, dx, dz) => {
    const b = base(OX + dx, OZ + dz);
    OTIM.superficieNoWorker = true;
    const est = doWorker(b);
    const sozinha = superficieDaJanela(b.mapa, b.vegetacao);
    const pronta = superficieDaJanela(b.mapa, b.vegetacao, est);
    compararSuperficie(sozinha, pronta);
    const p = pronta as unknown as Privado;
    expect(p.exposicao).toBe(est.superficie!.exposicao);
    expect(p.piso).toBe(est.superficie!.piso);
    expect(p.umidade).not.toBe(est.superficie!.piso);
    // Há banhado (lama/piso) e copa (exposição parcial) nestas janelas.
    expect((p.lama as Float32Array).some((v) => v > 0) || dx !== 0).toBe(true);
    // E a simulação segue igual.
    for (const s of [sozinha, pronta]) {
      s.passo(900, NEVANDO, 3);
      s.pisar(b.mapa.origem[0] + 40.2, b.mapa.origem[1] + 40.7);
      s.passo(600, { ...NEVANDO, temperatura: 9, chuva: 0.5, neve: 0 } as EstadoClima, 1);
    }
    compararSuperficie(sozinha, pronta);
    texturaConfereComFloats(pronta);
  });

  it('chave desligada ou selo novo depois do pedido: o construtor de antes', () => {
    const b = base(OX, OZ);
    const est = doWorker(b);
    OTIM.superficieNoWorker = false;
    const desligada = superficieDaJanela(b.mapa, b.vegetacao, est) as unknown as Privado;
    expect(desligada.exposicao).not.toBe(est.superficie!.exposicao);
    OTIM.superficieNoWorker = true;
    const velho = { ...est, superficie: { ...est.superficie!, selos: est.superficie!.selos - 1 } };
    const comSelo = superficieDaJanela(b.mapa, b.vegetacao, velho) as unknown as Privado;
    expect(comSelo.exposicao).not.toBe(est.superficie!.exposicao);
    const outraChave = { ...est, superficie: { ...est.superficie!, chave: 'outra' } };
    expect((superficieDaJanela(b.mapa, b.vegetacao, outraChave) as unknown as Privado).exposicao)
      .not.toBe(est.superficie!.exposicao);
    compararSuperficie(superficieDaJanela(b.mapa, b.vegetacao), desligada as unknown as Superficie);
  });
});

describe('L4 — mediana por seleção (película típica da faixa nova)', () => {
  it('o mesmo valor de ordenar e pegar o meio, com repetidos e zeros', () => {
    const rng = new Rng(7);
    for (let caso = 0; caso < 300; caso++) {
      const m = 1 + Math.floor(rng.next() * 400);
      const v = new Float64Array(m + 5);
      const niveis = 1 + Math.floor(rng.next() * 12);
      for (let i = 0; i < m; i++) {
        // Poucos níveis (muitos empates) ou contínuo; zeros frequentes, como a água.
        const r = rng.next();
        v[i] = r < 0.3 ? 0 : caso % 2 ? Math.floor(r * niveis) / niveis : Math.fround(r * 0.03);
      }
      const ordenado = Array.from(v.subarray(0, m)).sort((p, q) => p - q);
      const k = m >> 1;
      const esperado = m % 2 ? ordenado[k] : (ordenado[k - 1] + ordenado[k]) / 2;
      expect(medianaPorSelecao(v, m)).toBe(esperado);
    }
  });
});
