import { describe, expect, it } from 'vitest';
import { AVANCO_MAX, ONDA_PERIODOS, RECUO_MAX, beiraAnda, microRelevoEm, ondulacaoEm, type OndaBeira } from '../src/sim/beira_viva';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { CANAIS_VIVA, laminaDoCampo, margemDoCampo, tetoDoRecuo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R7: o gargalo da garganta da laje (semente 7, a saída do poço de cima,
 * perto de 229,−21) — com o recuo fixo de 0,2 u a maré baixa recuava as duas
 * beiras e partia o fio em parte do ciclo. Com o teto do recuo pela meia
 * largura (`tetoDoRecuo`) nenhum fio se parte: em cada instante, a água
 * coberta de cada corpo d'água da treliça continua numa peça só. A conta é a
 * do fragmento da lâmina (`agua_relevo_view`, BEIRA_VIVA) numa grade fina, com o
 * ruído largo da borda no pior caso (−0,06) e o recorte cheio a partir de 0,05.
 */
const S = 7;
const RUIDO = 0.06;
const CHEIO = 0.05;
/** Vizinhos na treliça da lâmina (os dois triângulos de cada célula: a diagonal a–d). */
const VIZ: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]];

/** Componentes (≥ `min` vértices) de `dentro` na treliça; devolve o rótulo por vértice. */
function componentes(dentro: Uint8Array, lado: number, linhas: number, min: number): Int32Array {
  const rot = new Int32Array(dentro.length).fill(-1);
  let n = 0;
  for (let i = 0; i < dentro.length; i++) {
    if (!dentro[i] || rot[i] >= 0) continue;
    const pilha = [i], peca: number[] = [];
    rot[i] = n;
    while (pilha.length) {
      const v = pilha.pop()!;
      peca.push(v);
      const x = v % lado, z = Math.floor(v / lado);
      for (const [dx, dz] of VIZ) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= lado || zz >= linhas) continue;
        const j = zz * lado + xx;
        if (dentro[j] && rot[j] < 0) { rot[j] = n; pilha.push(j); }
      }
    }
    if (peca.length < min) for (const v of peca) rot[v] = -2;
    else n++;
  }
  return rot;
}

/** Quantas vezes, no ciclo, algum corpo d'água coberto se parte (com e sem o teto). */
function partidos(comTeto: boolean): { cortes: number; corpos: number } {
  let cortes = 0, corpos = 0;
  const cx0 = Math.floor(229 / TAMANHO_CHUNK), cz0 = Math.floor(-21 / TAMANHO_CHUNK);
  for (let cz = cz0 - 1; cz <= cz0 + 1; cz++) for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) {
    const c = gerarChunkRelevo(cx, cz, S, 'jogo');
    const margem = margemDoCampo(c);
    const lamina = margem && laminaDoCampo(c);
    if (!margem || !lamina) continue;
    const viva = vivaDoCampo(c, margem)!;
    const total = lamina.comNivel.length, lado = lamina.lado, linhas = total / lado;
    const teto = comTeto ? tetoDoRecuo(margem, lado, total) : new Float32Array(total).fill(RECUO_MAX);
    const r = c.campo.resolucao, [ox, oz] = c.campo.origem;
    // Grade fina (F por célula), bilinear como o fragmento interpola.
    const F = 4, ladoF = (lado - 1) * F + 1, linhasF = (linhas - 1) * F + 1, totalF = ladoF * linhasF;
    const bil = (campo: ArrayLike<number>, passoC: number, off: number, fx: number, fz: number): number => {
      const ix = Math.min(lado - 2, Math.floor(fx)), iz = Math.min(linhas - 2, Math.floor(fz)), u = fx - ix, v = fz - iz;
      const at = (a: number, b: number): number => campo[(b * lado + a) * passoC + off];
      return (at(ix, iz) * (1 - u) + at(ix + 1, iz) * u) * (1 - v) + (at(ix, iz + 1) * (1 - u) + at(ix + 1, iz + 1) * u) * v;
    };
    const agua = new Uint8Array(totalF);
    const am = new Float32Array(totalF), at = new Float32Array(totalF), aa = new Float32Array(totalF);
    const ai = new Float32Array(totalF), af = new Float32Array(totalF), mi = new Float32Array(totalF);
    const ax = new Float32Array(totalF), az = new Float32Array(totalF);
    const ao: OndaBeira[] = new Array(totalF);
    for (let i = 0; i < totalF; i++) {
      const fx = (i % ladoF) / F, fz = Math.floor(i / ladoF) / F;
      am[i] = bil(margem, 1, 0, fx, fz);
      aa[i] = bil(lamina.anel, 1, 0, fx, fz);
      // A água em repouso (coberta sem a maré nem o micro-relevo, no pior ruído).
      if (!(am[i] - RUIDO > CHEIO && aa[i] > 0.99 && am[i] < 0.8)) continue;
      agua[i] = 1;
      at[i] = bil(teto, 1, 0, fx, fz);
      ai[i] = bil(viva, CANAIS_VIVA, 9, fx, fz);
      af[i] = bil(viva, CANAIS_VIVA, 10, fx, fz);
      ax[i] = (ox * r + fx) / r; az[i] = (oz * r + fz) / r;
      ao[i] = { c: bil(viva, CANAIS_VIVA, 13, fx, fz), s: bil(viva, CANAIS_VIVA, 14, fx, fz), ritmo: bil(viva, CANAIS_VIVA, 15, fx, fz) };
      mi[i] = microRelevoEm(ax[i], az[i], { amp: bil(viva, CANAIS_VIVA, 11, fx, fz), grao: bil(viva, CANAIS_VIVA, 12, fx, fz) });
    }
    const rotAgua = componentes(agua, ladoF, linhasF, 1);
    corpos += new Set(Array.from(rotAgua).filter((v) => v >= 0)).size;
    for (let t = 0; t < ONDA_PERIODOS[0] * 1.2; t += 0.5) {
      const coberta = new Uint8Array(totalF);
      for (let i = 0; i < totalF; i++) {
        if (!agua[i]) continue;
        const anda = beiraAnda(ondulacaoEm(ax[i], az[i], t, af[i], ao[i]) - mi[i], ai[i]);
        coberta[i] = am[i] - RUIDO + Math.min(Math.max(anda, -at[i]), AVANCO_MAX * aa[i]) > CHEIO ? 1 : 0;
      }
      // Peças de ≥ 6 amostras: a ponta que some inteira não é corte.
      const rot = componentes(coberta, ladoF, linhasF, 6);
      const pecas = new Map<number, Set<number>>();
      for (let i = 0; i < totalF; i++) if (rot[i] >= 0) {
        const s = pecas.get(rotAgua[i]) ?? pecas.set(rotAgua[i], new Set()).get(rotAgua[i])!;
        s.add(rot[i]);
      }
      for (const s of pecas.values()) cortes += s.size - 1;
    }
  }
  return { cortes, corpos };
}

describe('R7 — o gargalo da garganta não se parte', () => {
  it('semente 7: com o teto do recuo pela meia largura, nenhum fio se parte no ciclo', () => {
    const sem = partidos(false);
    const com = partidos(true);
    expect(sem.corpos, 'há água na garganta').toBeGreaterThan(0);
    // A prova do defeito: com o recuo fixo de 0,2 u o fio se partia.
    expect(sem.cortes).toBeGreaterThan(0);
    expect(com.cortes).toBe(0);
  });
});
