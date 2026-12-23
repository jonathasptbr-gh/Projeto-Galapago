import { afterEach, describe, expect, it } from 'vitest';
import { baciaEm } from '../src/sim/mapa/bacia';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { baciasDescritasNaArea, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { LINHA_ARVORE_MONTANHA, MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { indiceNivel } from '../src/sim/niveis';
import { subidaDaMontanha } from './apoio/subida_montanha';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';

/**
 * M0: a primeira montanha. Desligada, o mundo é o de sempre; ligada, ela se
 * sobe andando, o rio desce e nada muda fora do maciço. A regra em dez
 * sementes, não um lugar.
 */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

/** Chão e água (nível e distância) numa grade de `n` × `n` pontos em volta de `(cx, cz)`. */
function amostra(cx: number, cz: number, meia: number, passo: number, s: number, vale: (x: number, z: number) => boolean = () => true): number[] {
  const out: number[] = [];
  for (let z = cz - meia; z <= cz + meia; z += passo) for (let x = cx - meia; x <= cx + meia; x += passo) {
    if (!vale(x, z)) continue;
    const { agua, borda } = aguaComBordaEm(x, z, s);
    // Longe da água a borda é só um limite, que muda com qualquer rio da vizinhança.
    out.push(alturaProcedural(x, z, s), agua?.nivel ?? -1, Math.max(borda, -20));
  }
  return out;
}

/** O maior degrau para cima do nível, rio abaixo, nos rios que passam no maciço. */
function maiorSubidaDosRios(s: number): { rios: number; sobe: number } {
  const m = primeiraMontanha(s);
  const R = RAIO_MACICO;
  const rios = baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo).flatMap((b) => b.rios);
  let sobe = 0;
  for (const r of rios) for (let i = 1; i < r.niveis.length; i++) sobe = Math.max(sobe, r.niveis[i] - r.niveis[i - 1]);
  return { rios: rios.length, sobe };
}

const VOLTA = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const;

/**
 * A maior altura (u) da água sobre o chão seco vizinho (0,5 u) numa volta da
 * encosta. No rio que desce a 45° o chão a jusante já é mais baixo que a água
 * de cima: vale a água mais baixa das que o tocam. `quarto` (0 ou 1 em cada
 * eixo) varre só um quarto do quadrado.
 */
function aguaNoAr(s: number, raio = 150, quarto?: readonly [number, number]): { molhados: number; alto: number } {
  const m = primeiraMontanha(s);
  let molhados = 0, alto = 0;
  for (let z = Math.round(m.z) - raio; z < m.z + raio; z += 1.5) for (let x = Math.round(m.x) - raio; x < m.x + raio; x += 1.5) {
    if (quarto && (Number(x >= m.x) !== quarto[0] || Number(z >= m.z) !== quarto[1])) continue;
    const { agua, borda } = aguaComBordaEm(x, z, s);
    if (!agua) continue;
    molhados++;
    if (borda < -1) continue;
    for (const [dx, dz] of VOLTA) {
      const px = x + dx, pz = z + dz;
      if (aguaComBordaEm(px, pz, s).agua) continue;
      const nivel = Math.min(...VOLTA.map(([a, b]) => aguaComBordaEm(px + a, pz + b, s).agua?.nivel ?? Infinity));
      // Na cortina de uma cachoeira (MA2) a água desce ~2 u por u: meio passo dá o dobro.
      const queda = VOLTA.some(([a, b]) => (aguaComBordaEm(px + a, pz + b, s).agua?.queda ?? 0) > 0);
      alto = Math.max(alto, (nivel - alturaProcedural(px, pz, s)) * (queda ? 0.5 : 1));
    }
  }
  return { molhados, alto };
}

afterEach(() => {
  MONTANHA.ligada = false;
  RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = true;
  esquecerBacias();
});

describe('M0: a primeira montanha', () => {
  it.each(SEMENTES)('semente %i: desligada depois de ligada, o lugar dela volta a ser o de sempre', (s) => {
    MONTANHA.ligada = false;
    const m = primeiraMontanha(s);
    const antes = amostra(m.x, m.z, 300, 40, s);
    MONTANHA.ligada = true;
    expect(amostra(m.x, m.z, 300, 40, s)).not.toEqual(antes);
    MONTANHA.ligada = false;
    expect(amostra(m.x, m.z, 300, 40, s)).toEqual(antes);
  });

  // A 617871687 já entrou 6 u nelas, por uma quina entre dois pontos da borda. Uma semente por caso: juntas, quase estouravam o tempo.
  it.each([617871687, ...SEMENTES, ...Array.from({ length: 12 }, (_, i) => 1000 + i * 7919)])('semente %i: o disco fica fora das 3×3 bacias do início', (s) => {
    const m = primeiraMontanha(s), [ix, iz] = inicioDoMundo(s), casa = baciaEm(ix, iz, s);
    let dentro = 0;
    for (const r of [RAIO_MACICO, RAIO_MACICO * 0.7]) {
      for (let i = 0; i < 1440; i++) {
        const b = baciaEm(m.x + r * Math.cos((i / 720) * Math.PI), m.z + r * Math.sin((i / 720) * Math.PI), s);
        if (Math.abs(b.gx - casa.gx) <= 1 && Math.abs(b.gz - casa.gz) <= 1) dentro++;
      }
    }
    expect(dentro).toBe(0);
  });

  it.each(SEMENTES)('semente %i: a região do início e o que está longe da montanha não mudam', (s) => {
    // Só a montanha: o relevo novo, em volta dela, se ajusta ao chão que ela mexe.
    RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = false;
    const m = primeiraMontanha(s);
    const [ix, iz] = inicioDoMundo(s);
    const { gx, gz } = baciaEm(0, 0, s);
    // As 3 × 3 bacias do início, em volta da origem, e o lado oposto ao da montanha. Na
    // crista de fora delas o vale de um rio da bacia vizinha, que nasce mais alto, pode entrar.
    const doInicio = (x: number, z: number): boolean => {
      const b = baciaEm(x, z, s);
      return b.t < 0.85 && Math.max(Math.abs(b.gx - gx), Math.abs(b.gz - gz)) <= 1;
    };
    const medir = (): unknown => [amostra(ix, iz, 60, 10, s), amostra(0, 0, 420, 42, s, doInicio), amostra(-m.x, -m.z, 150, 50, s)];
    const antes = medir();
    MONTANHA.ligada = true;
    expect(medir()).toEqual(antes);
    for (let a = 0; a < 6.28; a += 0.1) {
      const b = baciaEm(m.x + RAIO_MACICO * Math.cos(a), m.z + RAIO_MACICO * Math.sin(a), s);
      expect(Math.max(Math.abs(b.gx - gx), Math.abs(b.gz - gz))).toBeGreaterThan(1);
    }
  });

  it.each(SEMENTES)('semente %i: o pico tem ~120 u e se chega a ele por um caminho sem falésia', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    let pico = 0;
    for (let z = -110; z <= 110; z += 2) for (let x = -110; x <= 110; x += 2) pico = Math.max(pico, alturaJogoEm(m.x + x, m.z + z, s));
    expect(pico).toBeGreaterThan(115);
    expect(pico).toBeLessThan(128);
    const u = subidaDaMontanha(s)!;
    expect(alturaJogoEm(u.cume.x, u.cume.z, s)).toBeGreaterThan(pico - 3);
    // O caminho inteiro, no passo da treliça: nada que a faça parar ou pular.
    let graus = 0;
    for (let k = 1; k < u.caminho.length; k++) for (let f = 0; f < 1; f += 0.2) {
      const [ax, az] = u.caminho[k - 1], [bx, bz] = u.caminho[k];
      graus = Math.max(graus, inclinacaoJogoEm(ax + (bx - ax) * f, az + (bz - az) * f, s));
    }
    expect(graus).toBeLessThan(45);
  });

  it.each(SEMENTES)('semente %i: nenhum rio da montanha sobe nem fica no ar', (s) => {
    MONTANHA.ligada = true;
    const { rios, sobe } = maiorSubidaDosRios(s);
    expect(rios).toBeGreaterThan(3);
    expect(sobe).toBeLessThan(1e-9);
    const { molhados, alto } = aguaNoAr(s);
    expect(molhados).toBeGreaterThan(20);
    // Meio passo da treliça a 45°, mais o lábio da margem.
    expect(alto).toBeLessThan(0.7);
  });

  // A 22 tinha uma lagoa solta a ~350 u do cume, no fim do sopé.
  it.each([22, 42].flatMap((s) => [[s, 0, 0], [s, 1, 0], [s, 0, 1], [s, 1, 1]] as const))('semente %i, quarto %i %i: nem no sopé inteiro a água fica no ar', (s, a, b) => {
    MONTANHA.ligada = true;
    expect(aguaNoAr(s, RAIO_MACICO, [a, b]).alto).toBeLessThan(0.7);
  });

  it.each(SEMENTES)('semente %i: os chunks da encosta, do sopé e do contorno emendam em altura, normal e material', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    let difere = 0;
    for (const [longe, lx, lz] of [[30, 1, 0], [250, 0, 1], [RAIO_MACICO, 1, 0]]) {
    const cx = Math.floor((m.x + longe * lx) / TAMANHO_CHUNK), cz = Math.floor((m.z + longe * lz) / TAMANHO_CHUNK);
    const a = gerarChunkRelevo(cx, cz, s), b = gerarChunkRelevo(cx + lx, cz + lz, s);
    const lado = Math.sqrt(a.pesos.length / 4), f = lado - 1;
    for (let i = 0; i < lado; i++) {
      const [ax, az, bx, bz] = lx ? [f, i, 0, i] : [i, f, i, 0];
      const p = az * lado + ax, q = bz * lado + bx;
      if (a.campo.base[indiceNivel(a.campo, ax, az)] !== b.campo.base[indiceNivel(b.campo, bx, bz)]) difere++;
      for (let k = 0; k < 4; k++) if (a.pesos[p * 4 + k] !== b.pesos[q * 4 + k]) difere++;
      for (let k = 0; k < 3; k++) if (a.normais[p * 3 + k] !== b.normais[q * 3 + k]) difere++;
    }
    }
    expect(difere).toBe(0);
  });

  it.each(SEMENTES)('semente %i: o alto é serra e nenhuma árvore passa da linha das árvores', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    expect(biomaDaCelula(Math.floor(m.x), Math.floor(m.z), s)).toBe('montanha');
    const canto = (v: number): number => Math.round((v - 40) / 16) * 16;
    let arvores = 0, altas = 0;
    // O cume e quatro lugares do sopé, onde a encosta cruza a linha das árvores.
    for (const [dx, dz] of [[0, 0], [230, 0], [0, 230], [-230, 0], [0, -230]]) {
      for (const a of gerarVegetacao(gerarJanela(canto(m.x + dx), canto(m.z + dz), s)).arvores) {
        arvores++;
        if (alturaJogoEm(a.x, a.z, s) > LINHA_ARVORE_MONTANHA + 1.5) altas++;
      }
    }
    expect(arvores).toBeGreaterThan(0);
    expect(altas).toBe(0);
  });
});
