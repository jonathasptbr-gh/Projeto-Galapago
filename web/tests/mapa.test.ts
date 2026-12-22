import { describe, expect, it } from 'vitest';
import {
  ALTURA_JANELA,
  CHUNKS_JANELA,
  LARGURA_JANELA,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
  declive,
  elevacao,
  materiaisDoBioma,
  nivelDeJogo,
  rotuloBioma,
} from '../src/sim/mapa/campo';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { pesosHabitat } from '../src/sim/mapa/habitat';
import { aguaFixaEm, baseJogo, hidroDoRelevo } from '../src/sim/mapa/relevo';
import { brejoDePassagem } from '../src/sim/mapa/hidrografia';
import type { Bioma } from '../src/sim/mapa/campo';
import { type ChunkMapa, gerarChunk, hashChunk, valorConteudo } from '../src/sim/mapa/chunk';
import { gerarJanela, gerarJanelaComChunks, indicePesoJanela } from '../src/sim/mapa/janela';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { fbm, hash2, ridged } from '../src/sim/mapa/ruido';
import { type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';

const TERRENOS: Terrenos = {
  '~': { altura: 0, andavel: false },
  '.': { altura: 1, andavel: true },
  ',': { altura: 1, andavel: true },
  '^': { altura: 3, andavel: true },
};

const CELULAS_POR_CHUNK = TAMANHO_CHUNK * TAMANHO_CHUNK;

function rngLocal(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

interface Contagem {
  comparacoes: number;
  divergencias: number;
}

/** A célula de mundo `(x, z)` pela regra pura, sem chunk: o que qualquer chunk tem de dar ali. */
function celulaPura(x: number, z: number, semente = SEMENTE_MUNDO): { nivel: number; bioma: Bioma; pesos: number[] } {
  if (aguaFixaEm(x + 0.5, z + 0.5, semente)) return { nivel: 0, bioma: 'oceano', pesos: [0, 0, 0, 0] };
  const h = Math.fround(elevacao(x, z, semente));
  const habitat = pesosHabitat(x, z, h, undefined, undefined, undefined, semente);
  return { nivel: nivelDeJogo(h), bioma: rotuloBioma(habitat), pesos: [...materiaisDoBioma(habitat)] };
}

/** As duas células de uma divisa (uma em cada chunk) contra a regra pura. */
function compararDivisa(
  a: ChunkMapa, ax: number, az: number, b: ChunkMapa, bx: number, bz: number, contagem: Contagem, puras: typeof celulaPura = celulaPura,
): void {
  contagem.comparacoes++;
  for (const [c, x, z] of [[a, ax, az], [b, bx, bz]] as const) {
    const v = valorConteudo(c, x, z), p = puras(x, z);
    const i = (z - c.cz * TAMANHO_CHUNK) * TAMANHO_CHUNK + x - c.cx * TAMANHO_CHUNK;
    if (v.nivel !== p.nivel || v.bioma !== p.bioma || p.pesos.some((w, k) => w !== c.pesos[k * CELULAS_POR_CHUNK + i])) {
      contagem.divergencias++;
      return;
    }
  }
}

function fnvBytes(hash: number, bytes: ArrayLike<number>): number {
  let h = hash;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h;
}

function fnvTexto(hash: number, texto: string): number {
  let h = hash;
  for (let i = 0; i < texto.length; i++) h = fnvBytes(h, [texto.charCodeAt(i)]);
  return h;
}

function hashJanela(janela: MapaGerado): string {
  let hash = 0x811c9dc5;
  const dv = new DataView(new ArrayBuffer(8));
  for (const linha of janela.celulas) hash = fnvTexto(hash, linha);
  for (const linha of janela.alturas ?? []) {
    for (const v of linha) {
      dv.setFloat64(0, v, true);
      hash = fnvBytes(hash, new Uint8Array(dv.buffer, 0, 8));
    }
  }
  for (const linha of janela.biomas) {
    for (const b of linha) hash = fnvTexto(hash, b);
  }
  hash = fnvBytes(hash, new Uint8Array(janela.pesos.buffer, janela.pesos.byteOffset, janela.pesos.byteLength));
  for (const v of [...janela.origem, ...janela.inicio, janela.largura, janela.altura, janela.semente]) {
    dv.setFloat64(0, v, true);
    hash = fnvBytes(hash, new Uint8Array(dv.buffer, 0, 8));
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

describe('ruído', () => {
  it('hash2 e fbm são determinísticos e ficam em 0..1 (inclusive com coordenadas negativas)', () => {
    const pontos: [number, number][] = [
      [0, 0],
      [-1, -1],
      [-1234, 5678],
      [1023, -1024],
      [999999, -999999],
      [-0.5, 3.25],
    ];
    for (const [x, z] of pontos) {
      const h = hash2(x, z, 1009);
      expect(h).toBe(hash2(x, z, 1009));
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);

      const f = fbm(x / 256, z / 256, 1009, 5);
      expect(f).toBe(fbm(x / 256, z / 256, 1009, 5));
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);

      const r = ridged(x / 64, z / 64, 5077, 4);
      expect(r).toBe(ridged(x / 64, z / 64, 5077, 4));
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(1);
    }
  });

  it('sais diferentes decorrelacionam o campo', () => {
    let diferentes = 0;
    for (let i = 0; i < 50; i++) {
      if (hash2(i * 7 - 100, -i * 3 + 40, 1009) !== hash2(i * 7 - 100, -i * 3 + 40, 7019)) diferentes++;
    }
    expect(diferentes).toBeGreaterThan(45);
  });
});

describe('emenda entre chunks', () => {
  it('10.000 pares de células vizinhas na divisa: cada chunk dá a regra pura da coordenada, 0 divergências', () => {
    const memo = new Map<string, ReturnType<typeof celulaPura>>();
    const pura = (x: number, z: number): ReturnType<typeof celulaPura> => {
      const chave = `${x},${z}`;
      let p = memo.get(chave);
      if (!p) memo.set(chave, (p = celulaPura(x, z)));
      return p;
    };
    const cache = new Map<string, ChunkMapa>();
    const chunk = (cx: number, cz: number): ChunkMapa => {
      const chave = `${cx},${cz}`;
      const achado = cache.get(chave);
      if (achado) return achado;
      const gerado = gerarChunk(cx, cz);
      cache.set(chave, gerado);
      return gerado;
    };
    // Aquece o cache com um bloco 8×8; os 10 mil pares escolhem fronteiras dele.
    for (let cz = 0; cz < 8; cz++) for (let cx = 0; cx < 8; cx++) chunk(cx, cz);

    const rnd = rngLocal(0x5eed);
    const contagem: Contagem = { comparacoes: 0, divergencias: 0 };
    for (let n = 0; n < 10_000; n++) {
      const t = Math.floor(rnd() * TAMANHO_CHUNK);
      if (rnd() < 0.5) {
        const bx = Math.floor(rnd() * 7);
        const bz = Math.floor(rnd() * 8);
        const x = (bx + 1) * TAMANHO_CHUNK, z = bz * TAMANHO_CHUNK + t;
        compararDivisa(chunk(bx, bz), x - 1, z, chunk(bx + 1, bz), x, z, contagem, pura);
      } else {
        const bx = Math.floor(rnd() * 8);
        const bz = Math.floor(rnd() * 7);
        const x = bx * TAMANHO_CHUNK + t, z = (bz + 1) * TAMANHO_CHUNK;
        compararDivisa(chunk(bx, bz), x, z - 1, chunk(bx, bz + 1), x, z, contagem, pura);
      }
    }
    expect(contagem.comparacoes).toBe(10_000);
    expect(contagem.divergencias).toBe(0);
  });

  it('exaustivo 4×4: todas as fronteiras, dos dois lados, 0 divergências', () => {
    const cache = new Map<string, ChunkMapa>();
    const chunk = (cx: number, cz: number): ChunkMapa => {
      const chave = `${cx},${cz}`;
      const achado = cache.get(chave);
      if (achado) return achado;
      const gerado = gerarChunk(cx, cz);
      cache.set(chave, gerado);
      return gerado;
    };
    const contagem: Contagem = { comparacoes: 0, divergencias: 0 };
    for (let bz = 0; bz < 4; bz++) {
      for (let bx = 0; bx < 4; bx++) {
        const a = chunk(bx, bz);
        if (bx < 3) {
          const b = chunk(bx + 1, bz);
          const x = (bx + 1) * TAMANHO_CHUNK;
          for (let t = 0; t < TAMANHO_CHUNK; t++) {
            const z = bz * TAMANHO_CHUNK + t;
            compararDivisa(a, x - 1, z, b, x, z, contagem);
          }
        }
        if (bz < 3) {
          const b = chunk(bx, bz + 1);
          const z = (bz + 1) * TAMANHO_CHUNK;
          for (let t = 0; t < TAMANHO_CHUNK; t++) {
            const x = bx * TAMANHO_CHUNK + t;
            compararDivisa(a, x, z - 1, b, x, z, contagem);
          }
        }
      }
    }
    expect(contagem.comparacoes).toBe(384);
    expect(contagem.divergencias).toBe(0);
  });

  it('controle negativo: semente por chunk diverge em pelo menos uma comparação', () => {
    const contagem: Contagem = { comparacoes: 0, divergencias: 0 };
    // Duas divisas bastam: cada semente nova refaz a hidrografia, e divergir em
    // uma delas já é divergir.
    for (let bcx = 1; bcx <= 2; bcx++) {
      const normal = gerarChunk(bcx - 1, 0);
      // Erro proposital: a semente passa a depender do chunk.
      const errado = gerarChunk(bcx, 0, SEMENTE_MUNDO + bcx * 1000);
      for (let t = 0; t < 10; t++) {
        const x = bcx * TAMANHO_CHUNK;
        compararDivisa(normal, x - 1, t, errado, x, t, contagem);
      }
    }
    expect(contagem.comparacoes).toBe(20);
    expect(contagem.divergencias).toBeGreaterThan(0);
  });
});

describe('chunk isolado × janela', () => {
  it('3 chunks gerados dentro da janela batem com o chunk isolado (hash e arrays copiados)', () => {
    const origemX = 32;
    const origemZ = -48;
    const { mapa, chunks } = gerarJanelaComChunks(origemX, origemZ);
    const alvos: [number, number][] = [
      [2, 1],
      [0, 4],
      [4, 0],
    ];
    let erros = 0;
    for (const [gx, gz] of alvos) {
      const daJanela = chunks[gz * CHUNKS_JANELA + gx];
      const isolado = gerarChunk(origemX / TAMANHO_CHUNK + gx, origemZ / TAMANHO_CHUNK + gz);
      if (hashChunk(daJanela) !== hashChunk(isolado)) erros++;

      for (let iz = 0; iz < TAMANHO_CHUNK; iz++) {
        const lz = gz * TAMANHO_CHUNK + iz;
        for (let ix = 0; ix < TAMANHO_CHUNK; ix++) {
          const lx = gx * TAMANHO_CHUNK + ix;
          const i = iz * TAMANHO_CHUNK + ix;
          if (mapa.alturas?.[lz][lx] !== isolado.nivel[i]) erros++;
          if (mapa.biomas[lz][lx] !== valorConteudo(isolado, origemX + lx, origemZ + lz).bioma) erros++;
          for (let k = 0; k < 4; k++) {
            if (mapa.pesos[indicePesoJanela(lx, lz, k)] !== isolado.pesos[k * CELULAS_POR_CHUNK + i]) erros++;
          }
        }
      }
    }
    expect(erros).toBe(0);
  });
});

describe('janela 5×5', () => {
  it('80×80, origem e Mundo válidos, alturas 0..8, início andável', () => {
    const janela = gerarJanela(0, 0);
    expect(janela.largura).toBe(LARGURA_JANELA);
    expect(janela.altura).toBe(ALTURA_JANELA);
    expect(janela.origem).toEqual([0, 0]);
    expect(janela.celula_px).toBe(32);
    expect(janela.objetos).toEqual([]);
    expect(janela.celulas).toHaveLength(ALTURA_JANELA);
    expect(janela.biomas).toHaveLength(ALTURA_JANELA);
    expect(janela.alturas).toHaveLength(ALTURA_JANELA);
    expect(janela.celulas.every((linha) => linha.length === LARGURA_JANELA)).toBe(true);
    expect(janela.biomas.every((linha) => linha.length === LARGURA_JANELA)).toBe(true);
    expect(janela.pesos).toHaveLength(4 * LARGURA_JANELA * ALTURA_JANELA);

    let alturasOk = true;
    for (const linha of janela.alturas ?? []) {
      for (const v of linha) {
        if (!Number.isFinite(v) || v < 0 || v > 8) alturasOk = false;
      }
    }
    expect(alturasOk).toBe(true);

    const mundo = Mundo.criar(janela, TERRENOS);
    expect(mundo.validar()).toEqual([]);
    expect(mundo.origem).toEqual({ x: 0, y: 0 });
    expect(mundo.largura).toBe(LARGURA_JANELA);
    expect(mundo.alturaGrade).toBe(ALTURA_JANELA);
    const inicio = janela.inicio;
    expect(inicio[0]).toBeGreaterThanOrEqual(0);
    expect(inicio[0]).toBeLessThan(LARGURA_JANELA);
    expect(inicio[1]).toBeGreaterThanOrEqual(0);
    expect(inicio[1]).toBeLessThan(ALTURA_JANELA);
    expect(mundo.andavel({ x: inicio[0], y: inicio[1] }, SUPERFICIE)).toBe(true);
    const nivelInicio = janela.alturas?.[inicio[1]][inicio[0]] ?? -1;
    expect(nivelInicio).toBeGreaterThanOrEqual(1);
    expect(nivelInicio).toBeLessThanOrEqual(2);
  });

  it('é determinística e a ordem de geração dos chunks não muda o hash', () => {
    const a = gerarJanela(-64, 32);
    const b = gerarJanela(-64, 32);
    expect(hashJanela(a)).toBe(hashJanela(b));
    expect(a.celulas).toEqual(b.celulas);
    expect(a.alturas).toEqual(b.alturas);
    expect(a.inicio).toEqual(b.inicio);

    const coords: [number, number][] = [
      [-1, 2],
      [3, 0],
      [0, 4],
      [2, -2],
      [5, 5],
    ];
    const hashes = new Map<string, string>();
    for (const [cx, cz] of coords) hashes.set(`${cx},${cz}`, hashChunk(gerarChunk(cx, cz)));
    for (let i = 0; i < 3; i++) gerarChunk(100 + i, -100);
    for (const [cx, cz] of [...coords].reverse()) {
      expect(hashChunk(gerarChunk(cx, cz))).toBe(hashes.get(`${cx},${cz}`));
    }
  });
});

describe('mundo sem mar e sem borda (G1)', () => {
  it('a elevação é positiva e finita em qualquer coordenada, inclusive longe da antiga borda', () => {
    const pontos: [number, number][] = [
      [1024, 0],
      [-1025, 0],
      [0, 1024],
      [1524, -1524],
      [50_000, -73_000],
      [-400_000, 300_000],
    ];
    for (const [x, z] of pontos) {
      const h = elevacao(x, z);
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeGreaterThan(0.029);
      expect(nivelDeJogo(h)).toBeGreaterThanOrEqual(1);
      expect(rotuloBioma(pesosHabitat(x, z, h))).not.toBe('oceano');
    }
    let menor = Infinity;
    for (let z = -2048; z < 2048; z += 7) {
      for (let x = -2048; x < 2048; x += 7) menor = Math.min(menor, elevacao(x, z));
    }
    expect(menor).toBeGreaterThanOrEqual(0.03);
  });

  it('chunk muito além da antiga borda é terra, com emenda exata ao vizinho', () => {
    for (const [cx, cz] of [
      [64, 0],
      [-65, 0],
      [3000, -2000],
    ]) {
      const a = gerarChunk(cx, cz);
      const b = gerarChunk(cx + 1, cz);
      let terra = 0;
      for (let i = 0; i < CELULAS_POR_CHUNK; i++) {
        expect(elevacao(cx * TAMANHO_CHUNK + (i % TAMANHO_CHUNK), cz * TAMANHO_CHUNK + Math.floor(i / TAMANHO_CHUNK))).toBeGreaterThan(0);
        if (a.bioma[i] === 4) continue;
        terra++;
      }
      expect(terra).toBeGreaterThan(CELULAS_POR_CHUNK / 2);
      const contagem: Contagem = { comparacoes: 0, divergencias: 0 };
      const x = (cx + 1) * TAMANHO_CHUNK;
      for (let j = 0; j < TAMANHO_CHUNK; j++) {
        const z = cz * TAMANHO_CHUNK + j;
        compararDivisa(a, x - 1, z, b, x, z, contagem);
      }
      expect(contagem).toEqual({ comparacoes: TAMANHO_CHUNK, divergencias: 0 });
    }
  });
});

describe('calibração dos biomas', () => {
  it('grade 192×192 (passo 2): biomas de terra com frações plausíveis e margem junto à água', () => {
    const contagem = new Map<Bioma, number>();
    let terra = 0;
    let amostras = 0;
    for (let z = -192; z < 192; z += 2) {
      for (let x = -192; x < 192; x += 2) {
        amostras++;
        const h = elevacao(x, z);
        const bioma = rotuloBioma(pesosHabitat(x, z, h));
        if (bioma === 'oceano') continue;
        terra++;
        contagem.set(bioma, (contagem.get(bioma) ?? 0) + 1);
      }
    }
    expect(amostras).toBe(192 * 192);
    expect(terra).toBeGreaterThan(0);
    const fracao = (bioma: Bioma): number => (contagem.get(bioma) ?? 0) / terra;
    const porcento = (v: number): string => `${(v * 100).toFixed(1)}%`;
    console.log(
      `[calibração] terra=${porcento(terra / amostras)} · ` +
        `margem=${porcento(fracao('margem'))} · pântano=${porcento(fracao('pantano'))} · ` +
        `serra=${porcento(fracao('montanha'))} · ` +
        `floresta=${porcento(fracao('floresta'))} · campo=${porcento(fracao('planicie'))}`,
    );

    // O rótulo não olha a água fixa (a célula seca): toda amostra é terra.
    expect(terra).toBe(amostras);
    for (const bioma of ['montanha', 'floresta', 'planicie', 'margem'] as const) {
      expect(fracao(bioma)).toBeGreaterThan(0.02);
    }
    expect(fracao('montanha')).toBeLessThanOrEqual(0.25);
    expect(fracao('floresta')).toBeGreaterThanOrEqual(0.1);
    expect(fracao('floresta')).toBeLessThanOrEqual(0.55);
    expect(fracao('planicie')).toBeGreaterThanOrEqual(0.15);
    // Recorte local (a bacia da origem é aberta e campestre): a cota global fica abaixo.
    expect(fracao('planicie')).toBeLessThanOrEqual(0.8);
    expect(fracao('margem')).toBeLessThanOrEqual(0.12);
  });
});

describe('início do mundo', () => {
  it('acha uma célula baixa e plana na margem do lago da bacia da origem, determinística', () => {
    const [x, z] = inicioDoMundo();
    expect(Math.abs(x)).toBeLessThanOrEqual(512);
    expect(Math.abs(z)).toBeLessThanOrEqual(512);
    const h = elevacao(x, z);
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThanOrEqual(0.32);
    expect(nivelDeJogo(h)).toBeGreaterThanOrEqual(1);
    expect(nivelDeJogo(h)).toBeLessThanOrEqual(4);
    expect(declive(x, z)).toBeLessThanOrEqual(0.5);
    const bioma = rotuloBioma(pesosHabitat(x, z, h));
    // R4: o banhado do lago comum (bioma pântano) também serve de início.
    expect(['planicie', 'floresta', 'margem', 'pantano']).toContain(bioma);
    let menor = Infinity;
    let maior = -Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const n = nivelDeJogo(elevacao(x + dx, z + dz));
        menor = Math.min(menor, n);
        maior = Math.max(maior, n);
      }
    }
    expect(maior - menor).toBeLessThanOrEqual(0.5);
    const hidro = hidroDoRelevo(x + 0.5, z + 0.5);
    expect(['lago', 'pantano']).toContain(hidro.tipoAgua);
    expect(hidro.distAgua).toBeLessThanOrEqual(30);
    expect(hidro.distRio).toBeGreaterThanOrEqual(6);
    expect(inicioDoMundo()).toEqual([x, z]);
  });
});

describe('cotas globais do mundo', () => {
  it('2048² passo 24: biomas da G2 nas faixas, sem mar, e um cume de 6+ níveis', () => {
    const c = { oceano: 0, margem: 0, montanha: 0, floresta: 0, planicie: 0, pantano: 0 };
    let amostras = 0, brejos = 0;
    let maiorNivel = 0;
    let menorNivel = Infinity;
    for (let z = -1024; z < 1024; z += 24) {
      for (let x = -1024; x < 1024; x += 24) {
        const h = elevacao(x, z);
        const bioma = rotuloBioma(pesosHabitat(x, z, h));
        c[bioma]++;
        if (bioma === 'pantano' && brejoDePassagem(x, z, SEMENTE_MUNDO, baseJogo) > 0.05) brejos++;
        amostras++;
        const nivel = nivelDeJogo(h);
        maiorNivel = Math.max(maiorNivel, nivel);
        menorNivel = Math.min(menorNivel, nivel);
      }
    }
    const fracao = (bioma: keyof typeof c): number => c[bioma] / amostras;
    console.log(
      `[global] serra=${(fracao('montanha') * 100).toFixed(1)}% · ` +
        `floresta=${(fracao('floresta') * 100).toFixed(1)}% · campo=${(fracao('planicie') * 100).toFixed(1)}% · ` +
        `margem=${(fracao('margem') * 100).toFixed(1)}% · pântano=${(fracao('pantano') * 100).toFixed(2)}% · ` +
        `níveis ${menorNivel}..${maiorNivel}`,
    );
    expect(c.oceano).toBe(0);
    expect(fracao('montanha')).toBeGreaterThanOrEqual(0.1);
    expect(fracao('montanha')).toBeLessThanOrEqual(0.28);
    expect(fracao('floresta')).toBeGreaterThanOrEqual(0.28);
    expect(fracao('floresta')).toBeLessThanOrEqual(0.48);
    expect(fracao('planicie')).toBeGreaterThanOrEqual(0.3);
    expect(fracao('planicie')).toBeLessThanOrEqual(0.52);
    // Margem: faixa estreita junto a rios e lagos; pântano: anel do terminal.
    expect(fracao('margem')).toBeGreaterThanOrEqual(0.01);
    expect(fracao('margem')).toBeLessThanOrEqual(0.08);
    expect(fracao('pantano')).toBeGreaterThan(0);
    // O pântano do terminal continua um anel (≤ 3%). Desde a N6 o brejo das
    // baixadas de passagem e da planície aluvial (decisão do operador,
    // 2026-12-13: mais lagoas e brejos) também é bioma pântano: medido 5,7%
    // do mundo (pântano total 6,6%). Limite próprio para ele, sem afrouxar o
    // do anel: o brejo de passagem fica abaixo de 8%.
    expect((c.pantano - brejos) / amostras).toBeLessThanOrEqual(0.03);
    expect(brejos / amostras).toBeLessThanOrEqual(0.08);
    expect(menorNivel).toBeGreaterThanOrEqual(1);
    expect(maiorNivel).toBeGreaterThanOrEqual(6);
    expect(maiorNivel - menorNivel).toBeGreaterThanOrEqual(4);
  });
});

describe('Mundo com origem', () => {
  it('duas janelas sobrepostas leem a mesma célula de mundo', () => {
    const a = gerarJanela(-32, -32);
    const b = gerarJanela(0, 0);
    const ma = Mundo.criar(a, TERRENOS);
    const mb = Mundo.criar(b, TERRENOS);
    expect(ma.origem).toEqual({ x: -32, y: -32 });
    expect(mb.origem).toEqual({ x: 0, y: 0 });

    let diferentes = 0;
    let comparadas = 0;
    for (let z = 0; z < 48; z += 3) {
      for (let x = 0; x < 48; x += 3) {
        const la = { x: x + 32, y: z + 32 };
        const lb = { x, y: z };
        comparadas++;
        if (ma.altura(la) !== mb.altura(lb)) diferentes++;
        if (ma.celulas[la.y][la.x] !== mb.celulas[lb.y][lb.x]) diferentes++;
      }
    }
    expect(comparadas).toBe(256);
    expect(diferentes).toBe(0);
    expect(ma.altura({ x: 32, y: 32 })).toBe(mb.altura({ x: 0, y: 0 }));
  });

  it('mapa antigo sem origem/alturas continua igual', () => {
    const m = Mundo.criar({ celulas: ['.,'] }, TERRENOS);
    expect(m.origem).toEqual({ x: 0, y: 0 });
    expect(m.alturas).toBeUndefined();
    expect(m.altura({ x: 0, y: 0 })).toBe(1);
    expect(m.validar()).toEqual([]);
  });
});

// O tempo de gerarChunk e gerarJanela é medido sozinho em `bench/tempo.test.ts` (L16).
