import { describe, expect, it } from 'vitest';
import { SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { baciaEm } from '../src/sim/mapa/bacia';
import { chunkDeCelula, gerarChunk } from '../src/sim/mapa/chunk';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaFixaEm, aguaPodeTocarArea, alturaProcedural, baseJogo, hidroDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { campoAguaDaJanela } from '../src/mundo_chunks';

const S = SEMENTE_MUNDO;

/** Bacia da origem: o jogo começa perto do seu lago. */
function baciaInicial() {
  const { gx, gz } = baciaEm(0, 0, S);
  return descreverBacia(gx, gz, S, baseJogo);
}

describe('G1 — bacias fechadas, rio e lago no mesmo mundo', () => {
  it('coloca início seco na margem do lago; jogo, malha e água de grade concordam', () => {
    const [sx, sz] = inicioDoMundo();
    const b = baciaInicial();
    expect(Math.hypot(b.lagoX - sx, b.lagoZ - sz)).toBeLessThan(b.raioLago + 30);
    const lago = aguaFixaEm(b.lagoX, b.lagoZ)!;
    expect(lago?.tipo).toBe('lago');
    expect(lago.nivel).toBeCloseTo(b.nivelLago, 5);
    expect(alturaProcedural(b.lagoX, b.lagoZ, S, 'jogo')).toBeLessThan(lago.nivel);
    expect(aguaFixaEm(sx + 0.5, sz + 0.5)).toBeNull();
    const x = Math.floor(b.lagoX), z = Math.floor(b.lagoZ);
    const mapa = gerarJanela(Math.floor((sx - 40) / 16) * 16, Math.floor((sz - 40) / 16) * 16);
    const lx = x - mapa.origem[0], lz = z - mapa.origem[1];
    expect(mapa.celulas[lz][lx]).toBe('~');
    const g = campoAguaDaJanela(mapa);
    const c = { x: lx, y: lz };
    expect(g.rios.has(g.indice(c))).toBe(true);
    expect(g.campo(c).agua).toBeGreaterThan(0);
    expect(g.chao[g.indice(c)] + g.campo(c).agua).toBeCloseTo(aguaFixaEm(x + 0.5, z + 0.5)!.nivel, 5);
    const { cx, cz } = chunkDeCelula(x, z);
    const geo = geometriaAguaInterior(gerarChunkRelevo(cx, cz, S, 'jogo'));
    expect(geo).not.toBeNull();
    expect(geo!.getIndex()!.count).toBeGreaterThan(0);
    const pos = geo!.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getY(i))).toBe(true);
    }
    geo!.dispose();
  });

  it('sementes diferentes têm lago terminal e início seco, sem mar nem limite de 1024', () => {
    for (const seed of [...Array.from({ length: 50 }, (_, i) => i), 777, 314159, S]) {
      const [sx, sz] = inicioDoMundo(seed);
      const { gx, gz } = baciaEm(0, 0, seed);
      const b = descreverBacia(gx, gz, seed, baseJogo);
      expect(aguaFixaEm(b.lagoX, b.lagoZ, seed)?.tipo, `lago ${seed}`).toBe('lago');
      expect(aguaFixaEm(sx + 0.5, sz + 0.5, seed), `início seco ${seed}`).toBeNull();
    }
    const remoto = descreverBacia(20, -17, S, baseJogo);
    expect(aguaFixaEm(remoto.lagoX, remoto.lagoZ)?.tipo).toBe('lago');
  });

  it('cada rio começa na nascente, desce sem subir, mantém água até o lago e não atravessa divisor', () => {
    let rios = 0;
    for (let gz = -3; gz <= 3; gz++) for (let gx = -3; gx <= 3; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      expect(b.rios.length).toBeGreaterThan(0);
      for (const r of b.rios) {
        rios++;
        expect(r.comprimento).toBeGreaterThan(24);
        for (let i = 0; i < r.niveis.length; i++) {
          const x = r.pontos[2 * i], z = r.pontos[2 * i + 1];
          const pos = baciaEm(x, z, S);
          expect([pos.gx, pos.gz], `rio ${gx},${gz} ponto ${i}`).toEqual([gx, gz]);
          if (i) expect(r.niveis[i], `nível no ponto ${i}`).toBeLessThanOrEqual(r.niveis[i - 1] + 1e-8);
          const agua = aguaFixaEm(x, z);
          expect(agua, `trecho molhado ${gx},${gz}:${i}`).not.toBeNull();
          expect(alturaProcedural(x, z, S, 'jogo')).toBeLessThan(agua!.nivel);
        }
        if (!r.afluente) {
          expect(r.niveis.at(-1)).toBe(b.nivelLago);
          continue;
        }
        // Afluente: a foz é um ponto do rio principal, com o nível dele ali.
        const principal = b.rios[0];
        expect(principal.afluente).toBe(false);
        const n = r.niveis.length - 1;
        const fx = r.pontos[2 * n], fz = r.pontos[2 * n + 1];
        let achou = false;
        for (let i = 0; i < principal.niveis.length; i++) {
          if (principal.pontos[2 * i] === fx && principal.pontos[2 * i + 1] === fz) {
            expect(r.niveis[n]).toBe(principal.niveis[i]);
            achou = true;
          }
        }
        expect(achou, `foz do afluente ${gx},${gz}`).toBe(true);
      }
    }
    expect(rios).toBeGreaterThan(49);
  });

  it('rio principal longo e sinuoso atravessa muitos chunks até o lago; afluentes formam rede', () => {
    let principais = 0, caminho = 0, sinuosidade = 0, afluentes = 0, raioLago = 0, lagos = 0;
    for (let gz = -3; gz <= 3; gz++) for (let gx = -3; gx <= 3; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      const p = b.rios[0];
      expect(p.afluente).toBe(false);
      const n = p.niveis.length - 1;
      const chunks = new Set<string>();
      for (let i = 0; i <= n; i++) chunks.add(`${Math.floor(p.pontos[2 * i] / 16)},${Math.floor(p.pontos[2 * i + 1] / 16)}`);
      // Um caminho a seguir, não um traço num chunk só.
      expect(p.comprimento, `principal ${gx},${gz}`).toBeGreaterThan(90);
      expect(chunks.size, `chunks do principal ${gx},${gz}`).toBeGreaterThanOrEqual(6);
      principais++;
      caminho += p.comprimento;
      sinuosidade += p.comprimento / Math.hypot(p.pontos[2 * n] - p.pontos[0], p.pontos[2 * n + 1] - p.pontos[1]);
      afluentes += b.rios.filter((r) => r.afluente).length;
      if (!b.pantano) {
        lagos++;
        raioLago += b.raioLago;
      }
    }
    expect(caminho / principais).toBeGreaterThan(150);
    expect(sinuosidade / principais).toBeGreaterThan(1.1);
    expect(afluentes / principais).toBeGreaterThan(1);
    // Lago modesto: o caminho a seguir é o rio (operador, 2026-12-04).
    expect(raioLago / lagos).toBeGreaterThan(7);
    expect(raioLago / lagos).toBeLessThan(12.5);
    // Achar rio vagando: ~metade do mundo fica a 32 células de um rio (antes 23%).
    let perto = 0, total = 0;
    for (let z = -1024; z < 1024; z += 64) for (let x = -1024; x < 1024; x += 64) {
      total++;
      if (hidroDoRelevo(x, z).distRio < 32) perto++;
    }
    expect(perto / total).toBeGreaterThan(0.4);
  });

  it('borda entre chunks e regiões, 10.000 pares de mundo, não depende da ordem', () => {
    const b = baciaInicial();
    const { cx, cz } = chunkDeCelula(Math.floor(b.lagoX), Math.floor(b.lagoZ));
    const a = gerarChunkRelevo(cx, cz, S, 'jogo');
    const vizinho = gerarChunkRelevo(cx + 1, cz, S, 'jogo');
    for (let j = 0; j <= 32; j++) {
      const wz = cz * 16 + j / 2;
      expect(alturaProcedural((cx + 1) * 16, wz, S, 'jogo')).toBeCloseTo(a.campo.base[(j + 1) * 35 + 33], 5);
      expect(a.campo.base[(j + 1) * 35 + 33]).toBe(vizinho.campo.base[(j + 1) * 35 + 1]);
    }
    const ca = gerarChunk(cx, cz), cb = gerarChunk(cx + 1, cz);
    for (let j = 0; j < 16; j++) expect(ca.haloNivel[(j + 1) * 18 + 17]).toBe(cb.nivel[j * 16]);
    const pontos: Array<[number, number]> = [];
    for (let i = 0; i < 10_000; i++) {
      const x = (i % 100) * 16 - 800;
      const z = Math.floor(i / 100) * 16 - 800;
      pontos.push([x, z]);
    }
    const antes = pontos.map(([x, z]) => [aguaFixaEm(x, z), alturaProcedural(x, z, S, 'jogo')]);
    pontos.reverse();
    for (let i = 0; i < pontos.length; i++) {
      const [x, z] = pontos[i];
      expect([aguaFixaEm(x, z), alturaProcedural(x, z, S, 'jogo')]).toEqual(antes[antes.length - 1 - i]);
      // 10 mil pares ladeando bordas de chunk, inclusive divisores de bacia:
      // o leito escavado não pode criar degrau na malha compartilhada.
      const zz = z + (i * 0.6180339887 % 16);
      const left = alturaProcedural(x - 0.001, zz, S, 'jogo');
      const right = alturaProcedural(x + 0.001, zz, S, 'jogo');
      expect(Math.abs(left - right), `degrau na emenda ${x},${zz}`).toBeLessThan(0.04);
    }
    expect(aguaPodeTocarArea(Math.floor(b.lagoX / 16) * 16, Math.floor(b.lagoZ / 16) * 16, 16, 16, S)).toBe(true);
  });

  it('exibe distância, tipo e umidade hídrica local, com banhados e fundo seco', () => {
    let pantano = 0;
    for (let gz = -4; gz <= 4; gz++) for (let gx = -4; gx <= 4; gx++) {
      const b = descreverBacia(gx, gz, S, baseJogo);
      const h = hidroDoRelevo(b.lagoX, b.lagoZ);
      expect(h.distAgua).toBe(0);
      expect(h.umidadeHidro).toBe(1);
      expect(['lago', 'pantano', 'rio']).toContain(h.tipoAgua);
      if (b.pantano) {
        pantano++;
        const borda = hidroDoRelevo(b.lagoX + 11, b.lagoZ + 2);
        expect(borda.umidadeHidro).toBeGreaterThan(0);
      }
    }
    expect(pantano).toBeGreaterThan(0);
    expect(hidroDoRelevo(500_000, -300_000).distAgua).toBeLessThanOrEqual(32);
  });
});
