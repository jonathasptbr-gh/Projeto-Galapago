import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aguaComBordaEm, baseJogo, decorDaMargemDoRelevo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { chaveDoPe } from '../src/sim/grama_borda';
import { crescerDaGramaNaArea, gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { comBiomasRelevo } from '../src/terreno_relevo_view';
import { criarMaterialRelevo } from '../src/relevo_view';
import { COR_TERRA_MOLHADA } from '../src/sim/cor_do_chao';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacaoDaJanela } from '../src/mundo_chunks';
import type { FloraAsset } from '../src/flora_detalhada';
import { planejarFlora } from '../src/sim/flora_plano';
import floraJson from '../public/data/flora.json';
import { compilar } from './apoio/shader';

/**
 * Chão da beira (2026-12-13, pedido do operador depois da N2): sem tufos na
 * água corrente, sem fios soltos sobre o solo nu (fios e tapete com o mesmo
 * limiar), sem verde pintado no chão da beira e a lama de uma cor só.
 */
const S = 42;

/** Os 3×3 chunks em volta de um ponto de mundo. */
function chunksEm(x: number, z: number): Array<[number, number]> {
  const cx = Math.floor(x / TAMANHO_CHUNK), cz = Math.floor(z / TAMANHO_CHUNK);
  const out: Array<[number, number]> = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) out.push([cx + dx, cz + dz]);
  return out;
}

/** Posições (x, z) das instâncias de uma camada. */
function posicoes(m: Float32Array, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(m[i * 16 + 12], m[i * 16 + 14]);
  return out;
}

/**
 * Os trechos: o do print do operador (141,203, rio ao lado do início do
 * lobo) e, procedural, um ponto de rio achado pela regra em outra semente (o
 * 131,190 do outro print mudou de rio na N6: o princípio é a regra, não o lugar).
 */
function pontoDeRio(semente: number, gx: number, gz: number, f: number): [number, number, number] {
  const r = descreverBacia(gx, gz, semente, baseJogo).rios[0];
  const i = Math.round((r.pontos.length / 2 - 1) * f);
  return [r.pontos[i * 2], r.pontos[i * 2 + 1], semente];
}
const TRECHOS: Array<[number, number, number]> = [[141, 203, S], pontoDeRio(7, 0, 0, 0.4)];

describe('chão da beira — grama, lama e tufos', () => {
  for (const [px, pz, S] of TRECHOS) {
    it(`em ${px.toFixed(0)},${pz.toFixed(0)} (semente ${S}): nenhum fio nem cartão na água, e sem tapete em volta só o fio solto, na lama e perto do gramado`, () => {
      let fios = 0, cartoesBeira = 0, naAgua = 0, isolados = 0, soltos = 0, naTerra = 0;
      const miolo = chunksEm(px, pz), [[cx, cz]] = miolo, lotes = gramaDosChunks(miolo, S);
      const naBeira = crescerDaGramaNaArea(cx * TAMANHO_CHUNK, cz * TAMANHO_CHUNK, 3 * TAMANHO_CHUNK, 3 * TAMANHO_CHUNK, S);
      // O tapete de um fio pode estar do outro lado da divisa: a grade é de todos os chunks, e a volta deles também entra.
      const volta: Array<[number, number]> = [];
      for (let z = cz - 1; z <= cz + 3; z++) for (let x = cx - 1; x <= cx + 3; x++) if (!miolo.some(([a, b]) => a === x && b === z)) volta.push([x, z]);
      const grade = new Map<string, number[]>();
      for (const [n, { lote }] of [...lotes, ...gramaDosChunks(volta, S)].entries()) {
        const cartoes = posicoes(lote.matrizesCartoes, lote.cartoes);
        for (let i = 0; i < cartoes.length; i += 2) {
          const k = `${Math.floor(cartoes[i])},${Math.floor(cartoes[i + 1])}`;
          (grade.get(k) ?? grade.set(k, []).get(k)!).push(cartoes[i], cartoes[i + 1]);
          if (n >= lotes.length) continue;
          const b = aguaComBordaEm(cartoes[i], cartoes[i + 1], S).borda;
          if (b > 0) naAgua++;
          if (b > -2.5) cartoesBeira++;
        }
      }
      for (const { lote } of lotes) {
        const tufos = posicoes(lote.matrizesTufos, lote.tufos);
        for (let i = 0; i < tufos.length; i += 2) {
          const x = tufos[i], z = tufos[i + 1];
          const b = aguaComBordaEm(x, z, S).borda;
          if (b > 0) naAgua++;
          if (b < -2.5) continue;
          fios++;
          // Fio da beira: tem de haver cartão do tapete a até 0,6 u (o cartão
          // tem ~1 u de largura). Antes, ~16% dos fios da beira ficavam soltos
          // sobre o solo nu (o cartão sumia em 0,8 e o fio só em 0,3).
          let tapete = Infinity;
          for (let dx = -2; dx <= 2 && tapete >= 0.6; dx++) for (let dz = -2; dz <= 2 && tapete >= 0.6; dz++) {
            const l = grade.get(`${Math.floor(x) + dx},${Math.floor(z) + dz}`) ?? [];
            for (let j = 0; j < l.length; j += 2) tapete = Math.min(tapete, Math.hypot(l[j] - x, l[j + 1] - z));
          }
          if (tapete < 0.6) continue;
          // A exceção é desenho (operador): na lama, onde a margem não deixa grama, o gramado se desfaz em fios soltos
          // (o pé deles é 0,8 da cor da terra): o centro da touceira a até 1 u do pé de um painel (`grama_borda`), o fio a
          // até 0,09 u do centro, e a borda ainda recua o painel um pouco. 1,2 u do painel desenhado. Na terra nua (LC5b), o
          // tufo que avança por ela também é solto.
          const solto = Math.abs((lote.peNaLama?.get(chaveDoPe(x, z)) ?? 0) - 0.8) < 1e-6;
          if (solto && tapete < 1.2 && margemVivaDoRelevo(x, z, S).lama > 0.1 && !naBeira.temGrama(x, z)) soltos++; else if (terraNua(x, z, S) > 0.4 && tapete < 1.65) naTerra++; else isolados++;
        }
      }
      // Há beira com grama (a água está nesses chunks)...
      expect(fios).toBeGreaterThan(2000);
      expect(cartoesBeira).toBeGreaterThan(2000);
      // ...e nada dela dentro d'água (antes: 390–550 fios por janela 5×5).
      expect(naAgua).toBe(0);
      expect(isolados).toBe(0);
      expect(naTerra, 'na terra são poucos').toBeLessThan(soltos);
      expect(soltos, 'o gramado se desfaz na lama').toBeGreaterThan(10);
    });
  }

  it('nenhuma moita do sub-bosque nasce dentro d\'água (a célula seca com a posição na água)', () => {
    // A janela do --lobo 131,190: antes, uma moita aparecia no meio do rio.
    const mapa = gerarJanela(96, 144, S);
    const plano = planejarFlora(mapa, gerarVegetacaoDaJanela(mapa), floraJson as unknown as FloraAsset);
    let sub = 0;
    for (const it of plano.itens) {
      if (it.tipo !== 'sub_bosque' && it.tipo !== 'samambaia') continue;
      sub++;
      expect(aguaComBordaEm(it.x, it.z, S).borda, `${it.tipo} ${it.x},${it.z}`).toBeLessThan(0);
    }
    expect(sub).toBeGreaterThan(100);
  });

  it("as plantas do olho d'água ficam na borda, em terra (não dentro dele)", () => {
    const plantas = decorDaMargemDoRelevo(-160, -160, 320, 320, S).filter((d) => d.tipo === 'planta');
    expect(plantas.length).toBeGreaterThan(5);
    for (const p of plantas) {
      const b = aguaComBordaEm(p.x, p.z, S).borda;
      expect(b, `${p.x},${p.z}`).toBeLessThan(-0.1);
      expect(b, `${p.x},${p.z}`).toBeGreaterThan(-1.5);
    }
  });

  it('o chão da beira não pinta verde e a lama é de uma cor (fonte do shader)', () => {
    // Sem WebGL: o patch do material sobre um shader mínimo devolve o GLSL.
    const mat = new THREE.MeshLambertMaterial();
    comBiomasRelevo(mat);
    const shader = compilar(mat, {
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <map_fragment>\n#include <opaque_fragment>',
    });
    const f = shader.fragmentShader;
    const linha = (nome: string): string => f.split('\n').find((l) => l.includes(`vec3 ${nome} =`)) ?? '';
    // A lama: só a terra molhada (e a luz larga do bioma), sem o tom em
    // manchas (`tomBioma`) — o mais escuro rente à água é um fator só.
    expect(linha('corMolhada')).toMatch(/uTerraMolhada \* luzBioma;/);
    expect(linha('corUmida')).toMatch(/uTerraMolhada \* 1\.18 \* luzBioma;/);
    // O musgo pintado sobra só rente às pedras da nascente (uma mistura) e
    // o limo só no leito sob a água.
    expect(f.match(/uMusgo \*/g)?.length).toBe(1);
    expect(f).not.toMatch(/limoChao|musgoBrejo/);
    // Os castanhos do barranco só no corte inclinado.
    expect(f).toMatch(/naBarranco \* corte/);
    // O laranja da terra fofa (plano do leito) não vaza para a beira seca.
    expect(f).toMatch(/mix\(corBioma, corUmida, pesoFino\.x \* naBeira\)/);
    // A cor da lama do chão é a da casca na beira.
    expect(shader.uniforms.uTerraMolhada.value.getHexString()).toBe(COR_TERRA_MOLHADA.slice(1));
    const sh = compilar(criarMaterialRelevo({}, {}), {
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <clipping_planes_fragment>\n#include <normal_fragment_begin>\n#include <color_fragment>',
    });
    expect(sh.uniforms.uRelevoCorLamaBeira.value.getHexString()).toBe(COR_TERRA_MOLHADA.slice(1));
    expect(sh.fragmentShader).toMatch(/mix\(uRelevoCorLama, relevoCorBeira/);
  });
});
