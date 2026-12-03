import { describe, expect, it } from 'vitest';
import { inicioDoMundo, SEMENTE_MUNDO } from '../src/sim/mapa/campo';
import { chunkDeCelula, gerarChunk } from '../src/sim/mapa/chunk';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaFixaEm, alturaDoPerfil, alturaProcedural, elevacaoRelevo } from '../src/sim/mapa/relevo';
import { seloDaRegiao, seloDoInicio, seloPodeTocarArea } from '../src/sim/mapa/agua_selo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { campoAguaDaJanela } from '../src/mundo_chunks';

const base = (x: number, z: number, s: number): number =>
  alturaDoPerfil(elevacaoRelevo(x, z, s, 'jogo'), 'jogo');

describe('T5 — lago e afluente procedurais de mundo', () => {
  it('sempre coloca lago perto do início; corta a mesma bacia no jogo, malha e água', () => {
    const [sx, sz] = inicioDoMundo();
    const selo = seloDoInicio(SEMENTE_MUNDO, base)!;
    expect(selo).not.toBeNull();
    expect(Math.hypot(selo.x - sx, selo.z - sz)).toBeLessThan(20);
    const lago = aguaFixaEm(selo.x, selo.z)!;
    expect(lago?.tipo).toBe('lago');
    expect(lago.nivel).toBeCloseTo(selo.nivel, 5);
    expect(alturaProcedural(selo.x, selo.z, SEMENTE_MUNDO, 'jogo')).toBeLessThan(lago.nivel);
    const x = Math.floor(selo.x), z = Math.floor(selo.z);
    const mapa = gerarJanela(Math.floor((sx - 40) / 16) * 16, Math.floor((sz - 40) / 16) * 16);
    const lx = x - mapa.origem[0], lz = z - mapa.origem[1];
    expect(mapa.celulas[lz][lx]).toBe('~');
    const g = campoAguaDaJanela(mapa);
    const c = { x: lx, y: lz };
    expect(g.rios.has(g.indice(c))).toBe(true);
    expect(g.campo(c).agua).toBeGreaterThan(0);
    expect(g.chao[g.indice(c)] + g.campo(c).agua).toBeCloseTo(aguaFixaEm(x + 0.5, z + 0.5)!.nivel, 5);
    const { cx, cz } = chunkDeCelula(x, z);
    const chunk = gerarChunkRelevo(cx, cz, SEMENTE_MUNDO, 'jogo');
    const geo = geometriaAguaInterior(chunk);
    expect(geo).not.toBeNull();
    expect(geo!.getIndex()!.count).toBeGreaterThan(0);
    // Margem sem rampa: todo vértice desenhado fica no nível do lago (nenhum
    // mergulha sob o chão) e a cobertura vai a zero onde o chão passa da água.
    const p = geo!.getAttribute('position'), cor = geo!.getAttribute('color'), idx = geo!.getIndex()!;
    const usados = new Set<number>();
    for (let k = 0; k < idx.count; k++) usados.add(idx.getX(k));
    let seca = 0;
    for (const i of usados) {
      expect(p.getY(i)).toBeCloseTo(lago.nivel + 0.008, 4);
      const chao = alturaProcedural(p.getX(i), p.getZ(i), SEMENTE_MUNDO, 'jogo');
      if (chao >= lago.nivel) {
        expect(cor.getW(i)).toBe(0);
        seca++;
      }
    }
    expect(seca).toBeGreaterThan(0);
    geo!.dispose();
  });

  it('sela uma bacia perto do início em sementes distintas', () => {
    for (const seed of [...Array.from({ length: 50 }, (_, i) => i), 777, 314159, SEMENTE_MUNDO]) {
      const [sx, sz] = inicioDoMundo(seed);
      const selo = seloDoInicio(seed, base);
      expect(selo, `semente ${seed}`).not.toBeNull();
      expect(Math.hypot(selo!.x - sx, selo!.z - sz)).toBeLessThan(20);
      expect(aguaFixaEm(selo!.x, selo!.z, seed)?.tipo).toBe('lago');
      // O jogador não nasce dentro do lago nem do afluente.
      expect(aguaFixaEm(sx + 0.5, sz + 0.5, seed), `início seco, semente ${seed}`).toBeNull();
    }
  });

  it('afluentes surgem junto às bacias e são iguais nas bordas dos chunks', () => {
    const s = seloDoInicio(SEMENTE_MUNDO, base)!;
    let encontrados = 0;
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const x = s.fonteX * (1 - t) + s.x * t;
      const z = s.fonteZ * (1 - t) + s.z * t;
      if (aguaFixaEm(x, z)?.tipo === 'rio') encontrados++;
    }
    expect(encontrados).toBeGreaterThan(2);
    const z = Math.floor(s.z);
    const { cx, cz } = chunkDeCelula(Math.floor(s.x), z);
    const a = gerarChunkRelevo(cx, cz, SEMENTE_MUNDO, 'jogo');
    const b = gerarChunkRelevo(cx + 1, cz, SEMENTE_MUNDO, 'jogo');
    for (let j = 0; j <= 32; j++) {
      const wz = cz * 16 + j / 2;
      expect(alturaProcedural((cx + 1) * 16, wz, SEMENTE_MUNDO, 'jogo'))
        .toBeCloseTo(a.campo.base[(j + 1) * 35 + 33], 5);
      expect(a.campo.base[(j + 1) * 35 + 33]).toBe(b.campo.base[(j + 1) * 35 + 1]);
    }
    const ca = gerarChunk(cx, cz), cb = gerarChunk(cx + 1, cz);
    for (let j = 0; j < 16; j++) {
      expect(ca.haloNivel[(j + 1) * 18 + 17]).toBe(cb.nivel[j * 16]);
    }
  });

  it('não depende da janela nem da ordem de geração, com ocorrência distribuída', () => {
    const pontos: Array<[number, number]> = [];
    for (let gz = -4; gz <= 4; gz++) for (let gx = -4; gx <= 4; gx++) {
      const selo = seloDaRegiao(gx, gz, SEMENTE_MUNDO, base);
      if (selo && aguaFixaEm(selo.x, selo.z)) pontos.push([selo.x, selo.z]);
    }
    expect(pontos.length).toBeGreaterThan(3);
    for (const [x, z] of pontos) {
      expect(seloPodeTocarArea(Math.floor(x / 16) * 16, Math.floor(z / 16) * 16, 16, 16, SEMENTE_MUNDO)).toBe(true);
    }
    const antes = pontos.map(([x, z]) => [aguaFixaEm(x, z), alturaProcedural(x, z, SEMENTE_MUNDO, 'jogo')]);
    pontos.reverse();
    for (let i = 0; i < pontos.length; i++) {
      const [x, z] = pontos[i];
      expect([aguaFixaEm(x, z), alturaProcedural(x, z, SEMENTE_MUNDO, 'jogo')]).toEqual(antes[antes.length - 1 - i]);
    }
  });
});
