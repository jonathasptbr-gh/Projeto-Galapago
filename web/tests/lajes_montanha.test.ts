import { describe, expect, it } from 'vitest';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { gramaDoChunk, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { floraDoJogo } from './apoio/flora';
import { janelaComVegetacao } from './apoio/janelas_flora';
import { alturaJogoEm, campoDoJogo, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunksDoSelo } from '../src/sim/mapa/edicao_relevo';
import { buffersDasPedras, chunksDasLajes, lajesDoChunk, pedrasDoChunk } from '../src/sim/mapa/chao_pedras';
import { coberturaDaMontanha } from '../src/sim/mapa/cobertura_montanha';
import { noPeDaFormacao } from '../src/sim/mapa/formacoes_montanha';
import { alturaDaLajeEm, entregarLajes, lajeSob, lajesNaArea, sobreALaje, versaoDasLajes, type Laje } from '../src/sim/mapa/lajes_montanha';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { pedrasDaMontanha } from '../src/sim/mapa/pedras_montanha';
import { alturaEm } from '../src/sim/niveis';
import { distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { malhaDasLajes } from '../src/sim/mapa/laje_malha';

const SEMENTES = [42, 7, 2024];
const chaoDe = (s: number) => (x: number, z: number): number => alturaJogoEm(x, z, s);
/** A régua dos testes: o ponto está dentro do contorno desenhado? (pela soma dos ângulos, sem usar `sobreALaje`) */
const noContorno = (l: Laje, x: number, z: number): boolean => {
  let volta = 0;
  for (let i = 0; i < l.borda.length; i += 2) {
    const j = (i + 2) % l.borda.length, ax = l.borda[i] - x, az = l.borda[i + 1] - z, bx = l.borda[j] - x, bz = l.borda[j + 1] - z;
    volta += Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  }
  return Math.abs(volta) > Math.PI;
};
const area = (p: readonly number[]): number => {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
  return a / 2;
};

/** A fração do chão manso e sem grama, em volta de `(X, Z)`, que é só cascalho: fora de laje e de rocha grande; e a da maior tela sem laje. */
function soCascalho(X: number, Z: number, s: number, lajes: readonly Laje[], R = 24): number {
  const chao = chaoDe(s), rochas = pedrasDaMontanha(X - R - 4, Z - R - 4, X + R + 4, Z + R + 4, s, chao).filter((p) => p.barra);
  let n = 0, so = 0;
  for (let z = Z - R; z < Z + R; z += 1.3) for (let x = X - R; x < X + R; x += 1.3) {
    if (inclinacaoJogoEm(x, z, s) > 45 || noPeDaFormacao(x, z, s, 0) || coberturaDaMontanha(x, z, s, chao).grama > 0.4) continue;
    n++;
    if (!lajes.some((l) => sobreALaje(l, x, z)) && !rochas.some((p) => Math.hypot(p.x - x, p.z - z) < 0.8 * p.escala)) so++;
  }
  return n > 60 ? so / n : 0;
}

describe('as lajes grandes da montanha', () => {
  it.each(SEMENTES)('semente %i: no cume, menos de um terço do chão é só cascalho', (s) => {
    const m = primeiraMontanha(s), cume = soCascalho(m.x, m.z, s, lajesNaArea(m.x - 26, m.z - 26, m.x + 26, m.z + 26, s));
    process.stdout.write(`LAJES ${s}: cume só cascalho ${cume.toFixed(2)}\n`);
    expect(cume).toBeLessThan(1 / 3);
  });

  it.each(SEMENTES.flatMap((s) => [55, 95].map((d) => [s, d])))('semente %i, a %i u do cume: na encosta de rocha, nenhuma tela inteira de cascalho', (s, d) => {
    const m = primeiraMontanha(s), encosta = [0.4, 1.9, 3.3, 4.8].map((a) => [m.x + Math.cos(a) * d, m.z + Math.sin(a) * d] as const)
      .filter(([x, z]) => alturaJogoEm(x, z, s) > 45).map(([x, z]) => soCascalho(x, z, s, lajesNaArea(x - 14, z - 14, x + 14, z + 14, s), 12));
    process.stdout.write(`LAJES ${s}: encosta a ${d} u ${encosta.map((q) => q.toFixed(2)).join(' ')}\n`);
    for (const q of encosta) expect(q).toBeLessThan(0.92);
  });

  it.each(SEMENTES)('semente %i: maciças, de 1,2 a 14 u, inclinadas com o chão, sem furo por baixo nem degrau alto, longe da água', (s) => {
    const m = primeiraMontanha(s), chao = chaoDe(s), lajes = lajesNaArea(m.x - 60, m.z - 20, m.x + 60, m.z + 20, s);
    const lados = lajes.map((l) => 2 * l.raio).sort((a, b) => a - b);
    expect(lajes.length).toBeGreaterThan(200);
    expect(lados[lajes.length >> 1]).toBeGreaterThan(3);
    expect(lados.at(-1)).toBeLessThanOrEqual(14);
    expect(lados[Math.floor(lajes.length * 0.95)]).toBeLessThan(9);
    for (const l of lajes) {
      expect(area(l.borda)).toBeGreaterThan(0);
      const cos = 1 / Math.hypot(1, l.a, l.b);
      l.fundo.forEach((f, i) => {
        const x = l.borda[2 * i], z = l.borda[2 * i + 1], y = l.a * x + l.b * z + l.c, pe = y - f / cos;
        // O pé entra no chão (a de cima, na de baixo) e o topo passa pouco dele.
        const baixo = lajes.find((q) => q !== l && q.borda.length === l.borda.length && q.a === l.a && q.b === l.b && q.c < l.c);
        expect(pe).toBeLessThan(baixo ? baixo.a * x + baixo.b * z + baixo.c : chao(x, z) + 0.001);
        expect((y - chao(x, z)) * cos).toBeLessThan(baixo ? 1.2 : 0.96);
      });
      expect(distanciaDaAguaDoRelevo(l.x, l.z, l.raio, s)).toBeGreaterThanOrEqual(l.raio);
    }
  });

  it.each(SEMENTES)('semente %i: o chão desenhado não fura laje nenhuma, nem junto da beira', (s) => {
    const m = primeiraMontanha(s), x0 = Math.floor(m.x) - 48, z0 = Math.floor(m.z) - 28, campo = campoDoJogo(x0, z0, 96, 56, s), passo = 0.2;
    let pontos = 0, maior = 0;
    for (const l of lajesNaArea(x0 + 12, z0 + 12, x0 + 84, z0 + 44, s)) for (let x = l.x - l.raio; x < l.x + l.raio; x += passo) for (let z = l.z - l.raio; z < l.z + l.raio; z += passo) {
      if (!noContorno(l, x, z)) continue;
      pontos++;
      maior = Math.max(maior, alturaEm(campo, x, z) - l.a * x - l.b * z - l.c);
    }
    expect(pontos).toBeGreaterThan(20_000);
    expect(maior).toBeLessThanOrEqual(0);
  });

  it('duas lajes não se atravessam, e nenhuma é cópia de outra', () => {
    const m = primeiraMontanha(42), lajes = lajesNaArea(m.x - 24, m.z - 24, m.x + 24, m.z + 24, 42), deBaixo = lajes.filter((l) => !lajes.some((q) => q !== l && q.a === l.a && q.b === l.b && q.c < l.c));
    let dentro = 0;
    for (const l of deBaixo) for (const q of deBaixo) if (q !== l) for (let i = 0; i < l.borda.length; i += 2) if (sobreALaje(q, l.borda[i], l.borda[i + 1], -0.02)) dentro++;
    expect(dentro).toBe(0);
    expect(new Set(lajes.map((l) => `${area(l.borda).toFixed(3)}|${l.a.toFixed(3)}`)).size).toBe(lajes.length);
  });

  it.each(SEMENTES)('semente %i: quem pisa em qualquer ponto do desenho da laje está sobre ela, e fora dele não', (s) => {
    const m = primeiraMontanha(s), lajes = lajesNaArea(m.x - 14, m.z - 14, m.x + 14, m.z + 14, s);
    let em = 0;
    for (const l of lajes) for (let k = 0; k < 120; k++) {
      const a = k * 2.399963, r = l.raio * Math.sqrt((k + 0.5) / 120) * 1.05, x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r, dentro = noContorno(l, x, z);
      if (dentro) em++;
      expect(sobreALaje(l, x, z)).toBe(dentro);
      if (sobreALaje(l, x, z, -0.1)) expect(dentro).toBe(true);
      if (dentro) expect(sobreALaje(l, x, z, 0.1)).toBe(true);
    }
    expect(em).toBeGreaterThan(2000);
  });

  it('nenhuma laje que a cratera tira fica num chunk que não se refaz', () => {
    const m = primeiraMontanha(42);
    let alem = 0;
    for (let k = 0; k < 60; k++) {
      const e = { x: m.x + 24 * Math.cos(k * 2.4) * Math.sqrt(k / 60), z: m.z + 24 * Math.sin(k * 2.4) * Math.sqrt(k / 60), raio: 3, altura: -1 };
      const doSelo = new Set(chunksDoSelo(e).map(String)), refeitos = new Set([...doSelo, ...chunksDasLajes(e, 42).map(String)]);
      const cx = Math.floor(e.x / TAMANHO_CHUNK), cz = Math.floor(e.z / TAMANHO_CHUNK);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const c: [number, number] = [cx + i, cz + j];
        if (lajesDoChunk(...c, 42).length === lajesDoChunk(...c, 42, [e]).length) continue;
        expect(refeitos.has(String(c)), String(c)).toBe(true);
        if (!doSelo.has(String(c))) alem++;
      }
    }
    expect(alem).toBeGreaterThan(5);
  });

  it('são as mesmas em qualquer chunk e ordem; a que uma cratera alcança sai; sem a montanha só há as da serra', () => {
    const m = primeiraMontanha(42), cx = Math.floor(m.x / TAMANHO_CHUNK), cz = Math.floor(m.z / TAMANHO_CHUNK), daqui = lajesDoChunk(cx, cz, 42), ali = lajesDoChunk(cx + 1, cz, 42);
    const comuns = daqui.filter((l) => l.x + l.raio > (cx + 1) * TAMANHO_CHUNK);
    expect(comuns.length).toBeGreaterThan(0);
    for (const l of comuns) expect(ali).toContainEqual(l);
    const cratera = { x: daqui[0].x, z: daqui[0].z, raio: 3, altura: -1 };
    const depois = lajesDoChunk(cx, cz, 42, [cratera]);
    expect(depois.length).toBeLessThan(daqui.length);
    expect(depois.some((l) => sobreALaje(l, cratera.x, cratera.z))).toBe(false);
    MONTANHA.ligada = false;
    try { expect(lajesDoChunk(cx, cz, 42).filter((l) => !l.serra)).toEqual([]); } finally { MONTANHA.ligada = true; }
  });

  it('o cascalho fica nas frestas: nenhum cartão no meio de uma laje, e o lote leva a malha sem cópia', () => {
    const m = primeiraMontanha(42), cx = Math.floor(m.x / TAMANHO_CHUNK), cz = Math.floor(m.z / TAMANHO_CHUNK), x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
    const campo = campoDoJogo(x0 - 8, z0 - 8, 32, 32, 42), lajes = lajesDoChunk(cx, cz, 42);
    const com = pedrasDoChunk(cx, cz, 42, campo, [], undefined, lajes)!, sem = pedrasDoChunk(cx, cz, 42, campo)!;
    expect(com.tonsCartoes.length).toBeLessThan(0.75 * sem.tonsCartoes.length);
    expect(com.tonsCartoes.length).toBeGreaterThan(300);
    for (let i = 0; i < com.matrizesCartoes.length; i += 16) expect(lajes.some((l) => sobreALaje(l, com.matrizesCartoes[i + 12], com.matrizesCartoes[i + 14], -0.11))).toBe(false);
    expect(buffersDasPedras(com)).toContain(com.lajes!.posicoes.buffer);
    expect(com.lajes!.lajes.every((l) => Math.floor(l.x / TAMANHO_CHUNK) === cx && Math.floor(l.z / TAMANHO_CHUNK) === cz)).toBe(true);
  });

  it('nenhuma planta, tronco nem tufo de grama nasce no meio de uma laje', () => {
    const s = 7, m = primeiraMontanha(s), ox = Math.round((m.x + 110) / 16) * 16, oz = Math.round((m.z - 40) / 16) * 16;
    const { mapa, veg } = janelaComVegetacao(s, ox, oz, DENSIDADE_ARVORES_JOGO), lajes = lajesNaArea(ox, oz, ox + 80, oz + 80, s);
    expect(lajes.length).toBeGreaterThan(60);
    const plantas = planejarFlora(mapa, veg, resumoDaFlora(floraDoJogo()), { alturaChao: chaoDe(s) }).itens
      .filter((i) => ['arbusto', 'urze', 'samambaia', 'sub_bosque', 'tronco_caido', 'galho'].includes(i.tipo));
    expect(plantas.length).toBeGreaterThan(20);
    expect(plantas.filter((i) => lajes.some((l) => sobreALaje(l, i.x, i.z))).map((i) => i.malha)).toEqual([]);
    const lote = gramaDoChunk(ox / 16 + 2, oz / 16 + 2, s);
    for (let i = 0; i < lote.cartoes; i++) expect(lajes.some((l) => sobreALaje(l, lote.matrizesCartoes[i * 16 + 12], lote.matrizesCartoes[i * 16 + 14], -0.01))).toBe(false);
  });

  it('nenhuma folha solta nasce por dentro de uma laje', () => {
    const s = 7, m = primeiraMontanha(s), flora = { vegetacao: { arvores: [], pois: [] }, densidadeSub: 0, densidadeArvores: DENSIDADE_ARVORES_JOGO };
    let folhas = 0;
    for (let k = 0; k < 40 && folhas < 40; k++) {
      const a = k * 2.4, d = 150 + 4 * k, cx = Math.floor((m.x + d * Math.cos(a)) / TAMANHO_CHUNK), cz = Math.floor((m.z + d * Math.sin(a)) / TAMANHO_CHUNK), lajes = lajesDoChunk(cx, cz, s);
      if (lajes.length < 4) continue;
      const lote = gramaDosChunks([[cx, cz]], s, undefined, undefined, undefined, flora)[0].lote.folhas;
      for (let i = 0; lote && i < lote.matrizes.length; i += 16, folhas++) expect(lajes.some((l) => sobreALaje(l, lote.matrizes[i + 12], lote.matrizes[i + 14], -0.02))).toBe(false);
    }
    expect(folhas).toBeGreaterThanOrEqual(40);
  });

  it('a malha é fechada para fora: toda face olha para longe do miolo da laje', () => {
    const m = primeiraMontanha(7), lajes = lajesNaArea(m.x - 12, m.z - 12, m.x + 12, m.z + 12, 7);
    let tri = 0;
    for (const l of lajes) {
      const g = malhaDasLajes([l], 0, 0), P = (i: number): number[] => [...g.posicoes.subarray(i * 3, i * 3 + 3)];
      const f = Math.hypot(1, l.a, l.b), miolo = [l.x + (0.15 * l.a) / f, l.a * l.x + l.b * l.z + l.c - 0.15 / f, l.z + (0.15 * l.b) / f];
      for (let k = 0; k < g.indices.length; k += 3) {
        const [a, b, c] = [P(g.indices[k]), P(g.indices[k + 1]), P(g.indices[k + 2])];
        const u = b.map((q, i) => q - a[i]), v = c.map((q, i) => q - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const area2 = Math.hypot(...n);
        if (area2 < 1e-3) continue;
        const nv = [...g.normais.subarray(g.indices[k] * 4, g.indices[k] * 4 + 3)];
        expect((n[0] * nv[0] + n[1] * nv[1] + n[2] * nv[2]) / area2 / 127).toBeGreaterThan(0.2);
        // Na lasca que falta, a face olha de viés para o miolo: basta a maioria.
        if (n[0] * (a[0] - miolo[0]) + n[1] * (a[1] - miolo[1]) + n[2] * (a[2] - miolo[2]) > 0) tri++;
      }
    }
    expect(tri / lajes.length).toBeGreaterThan(30);
  });

  it('ela anda por cima: o corpo fica no topo, e a troca de laje não salta nem atrasa a subida', () => {
    const m = primeiraMontanha(42), cx = Math.floor(m.x / TAMANHO_CHUNK), cz = Math.floor(m.z / TAMANHO_CHUNK), l = lajesDoChunk(cx, cz, 42)[0];
    expect(alturaDaLajeEm(l.x, l.z)).toBe(-Infinity);
    const versao = versaoDasLajes(), tirar = entregarLajes(cx, cz, [l]), outra = entregarLajes(cx, cz, [l]);
    expect(versaoDasLajes()).toBeGreaterThan(versao);
    expect(alturaDaLajeEm(l.x, l.z)).toBeCloseTo(l.a * l.x + l.b * l.z + l.c, 9);
    // A malha refeita entra antes de a velha sair: a velha não leva a nova.
    tirar();
    expect(lajeSob(l.x, l.z)).toBe(l);
    // E a refeita que é descartada antes da troca devolve a velha.
    const refeita = entregarLajes(cx, cz, []);
    expect(lajeSob(l.x, l.z)).toBeNull();
    refeita();
    expect(lajeSob(l.x, l.z)).toBe(l);
    outra();
    expect(lajeSob(l.x, l.z)).toBeNull();
    const corpo = new AlturaDoCorpo(), ingreme = { ...l, a: 1.5, b: 0 };
    corpo.quadro(1 / 60, 'chao', 0, 0, 0);
    const y = corpo.quadro(1 / 60, ingreme, 0.4, 0.1, 0);
    expect(y).toBeLessThan(0.1);
    let fim = y;
    for (let i = 2; i < 60; i++) fim = corpo.quadro(1 / 60, ingreme, 0.4 + (i - 1) * 0.15, i * 0.1, 0);
    expect(fim).toBeCloseTo(0.4 + 58 * 0.15, 2);
  });
});
