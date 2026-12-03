import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../src/data/superficie.json';
import { criarChao } from '../src/chao_view';
import { alturaEm, indiceNivel } from '../src/sim/niveis';
import { elevacao, nivelDeJogo } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { hash2 } from '../src/sim/mapa/ruido';
import { alturaProcedural, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, regiaoDosPesos } from '../src/sim/mapa/relevo_chunk';
import {
  Y_MAR_JOGO,
  alturaChao,
  alturaJogoEm,
  baseNaPegada,
  campoDoJogo,
  chaoMedioDaCelula,
} from '../src/sim/mapa/altura_jogo';
import {
  chunkTemMar,
  comBiomasRelevo,
  corDoMar,
  geometriaMarChunk,
  geometriaTerrenoRelevo,
  texturaMarChunk,
} from '../src/terreno_relevo_view';
import { alturaDoPonto, campoAguaDaJanela } from '../src/mundo_chunks';

const SEMENTE = 20261130;
// Janela de costa (≈ 47% de mar na varredura de elevação, semente padrão).
const ORIGEM: [number, number] = [32, -144];

describe('T2/T4 — perfil `jogo` alinhado à regra', () => {
  const mapa = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);

  it('o centro de cada célula vale a elevação que a regra quantiza; costa visual = costa da regra', () => {
    const campo = mapa.relevo!;
    let terra = 0;
    let mar = 0;
    for (let z = 0; z < mapa.altura; z++) {
      for (let x = 0; x < mapa.largura; x++) {
        const wx = mapa.origem[0] + x;
        const wz = mapa.origem[1] + z;
        const h = elevacao(wx, wz, SEMENTE);
        const centro = alturaEm(campo, wx + 0.5, wz + 0.5);
        expect(centro).toBeCloseTo(Math.fround(alturaProcedural(wx + 0.5, wz + 0.5, SEMENTE, 'jogo')), 5);
        const nivel = mapa.alturas![z][x];
        if (nivel > 0) {
          terra++;
          expect(centro).toBeGreaterThan(Y_MAR_JOGO);
        } else if (h <= 0) {
          mar++;
          expect(centro).toBeLessThanOrEqual(Y_MAR_JOGO);
        } else {
          expect(aguaFixaEm(wx + 0.5, wz + 0.5, SEMENTE)).not.toBeNull();
        }
      }
    }
    expect(terra).toBeGreaterThan(100);
    expect(mar).toBeGreaterThan(100);
  });

  it('a janela traz o campo do jogo, e a consulta direta dá o MESMO valor', () => {
    const campo = mapa.relevo!;
    expect(campo.base).toEqual(campoDoJogo(ORIGEM[0], ORIGEM[1], 80, 80, SEMENTE).base);
    for (let i = 0; i < 400; i++) {
      const x = ORIGEM[0] + hash2(i, 1, 7) * 80;
      const z = ORIGEM[1] + hash2(i, 2, 7) * 80;
      expect(alturaJogoEm(x, z, SEMENTE)).toBe(alturaEm(campo, x, z));
      expect(alturaChao(campo, x, z, SEMENTE)).toBe(alturaEm(campo, x, z));
    }
    // Fora do campo, cai no cálculo direto (sem erro).
    expect(Number.isFinite(alturaChao(campo, ORIGEM[0] - 30.3, ORIGEM[1] + 2, SEMENTE))).toBe(true);
    expect(alturaDoPonto(mapa, ORIGEM[0] + 0.3, ORIGEM[1] + 0.7)).toBeGreaterThanOrEqual(Y_MAR_JOGO);
  });

  it('chunk copiado do campo da janela = chunk calculado sozinho; divisas idênticas', () => {
    const cx = ORIGEM[0] / 16 + 1;
    const cz = ORIGEM[1] / 16 + 2;
    const copiado = gerarChunkRelevo(cx, cz, SEMENTE, 'jogo', { fonte: mapa.relevo });
    const sozinho = gerarChunkRelevo(cx, cz, SEMENTE, 'jogo');
    expect(copiado.campo.base).toEqual(sozinho.campo.base);
    expect(copiado.pesos).toEqual(sozinho.pesos);
    expect(copiado.normais).toEqual(sozinho.normais);
    const leste = gerarChunkRelevo(cx + 1, cz, SEMENTE, 'jogo');
    const sul = gerarChunkRelevo(cx, cz + 1, SEMENTE, 'jogo');
    for (let t = 0; t <= 32; t++) {
      const a = t * 33 + 32;
      const b = t * 33;
      expect(copiado.campo.base[indiceNivel(copiado.campo, 32, t)]).toBe(leste.campo.base[indiceNivel(leste.campo, 0, t)]);
      expect(copiado.pesos.slice(a * 4, a * 4 + 4)).toEqual(leste.pesos.slice(b * 4, b * 4 + 4));
      expect(copiado.normais.slice(a * 3, a * 3 + 3)).toEqual(leste.normais.slice(b * 3, b * 3 + 3));
      const c = 32 * 33 + t;
      expect(copiado.pesos.slice(c * 4, c * 4 + 4)).toEqual(sul.pesos.slice(t * 4, t * 4 + 4));
    }
    expect(() => gerarChunkRelevo(ORIGEM[0] / 16 + 6, cz, SEMENTE, 'jogo', { fonte: mapa.relevo })).toThrow();
  });

  it('pesos do jogo: o vértice do centro da célula é o peso da célula (mar = areia)', () => {
    const cx = ORIGEM[0] / 16 + 2;
    const cz = ORIGEM[1] / 16 + 2;
    const c = gerarChunkRelevo(cx, cz, SEMENTE, 'jogo');
    const regiao = regiaoDosPesos(cx, cz, SEMENTE);
    const n = regiao.largura * regiao.altura;
    let mares = 0;
    for (let k = 0; k < 16; k++) {
      for (let j = 0; j < 16; j++) {
        const v = (2 * k + 1) * 33 + (2 * j + 1);
        const bytes = [...c.pesos.slice(v * 4, v * 4 + 4)];
        expect(bytes.reduce((a, b) => a + b)).toBe(255);
        const ri = (k + 1) * regiao.largura + (j + 1);
        if (regiao.biomas[k + 1][j + 1] === 'oceano') {
          mares++;
          expect(bytes).toEqual([255, 0, 0, 0]);
          continue;
        }
        for (let p = 0; p < 4; p++) {
          expect(bytes[p] / 255).toBeCloseTo(regiao.pesos[p * n + ri], 1);
        }
      }
    }
    expect(mares).toBeGreaterThanOrEqual(0);
  });

  it('T5: chão médio em toda a grade, mar com superfície no nível do mar', () => {
    const agua = campoAguaDaJanela(mapa);
    for (let i = 0; i < 200; i++) {
      const x = Math.floor(hash2(i, 3, 9) * 80);
      const z = Math.floor(hash2(i, 4, 9) * 80);
      const c = { x, y: z };
      const esperado = chaoMedioDaCelula(mapa.relevo!, ORIGEM[0] + x, ORIGEM[1] + z);
      expect(agua.chao[agua.indice(c)]).toBeCloseTo(esperado, 5);
      if (mapa.celulas[z][x] === '~') {
        expect(agua.rios.has(agua.indice(c))).toBe(true);
        const interior = aguaFixaEm(ORIGEM[0] + x + 0.5, ORIGEM[1] + z + 0.5, SEMENTE);
        expect(agua.campo(c).agua).toBeCloseTo(Math.max(0, (interior?.nivel ?? Y_MAR_JOGO) - esperado), 5);
      }
    }
  });

  it('base na pegada nunca fica acima do chão em volta', () => {
    const chao = (x: number, z: number): number => alturaJogoEm(x, z, SEMENTE);
    for (let i = 0; i < 50; i++) {
      const x = hash2(i, 5, 1) * 60;
      const z = hash2(i, 6, 1) * 60;
      const b = baseNaPegada(chao, x, z, 0.25);
      expect(b).toBeLessThanOrEqual(chao(x, z));
      expect(b).toBeLessThanOrEqual(chao(x + 0.25, z));
    }
  });
});

describe('T2 — malha, material e mar (sem WebGL)', () => {
  const mapa = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
  const chunk = gerarChunkRelevo(ORIGEM[0] / 16 + 1, ORIGEM[1] / 16 + 1, SEMENTE, 'jogo', { fonte: mapa.relevo });

  it('2.048 triângulos, sem parede, posição = consulta da sim; pesos e cor por vértice', () => {
    const geo = geometriaTerrenoRelevo(chunk);
    const pos = geo.getAttribute('position');
    const idx = geo.getIndex()!;
    expect(pos.count).toBe(33 * 33);
    expect(idx.count / 3).toBe(2048);
    expect(geo.getAttribute('pesosBioma').itemSize).toBe(4);
    expect((geo.getAttribute('pesosBioma') as THREE.BufferAttribute).normalized).toBe(true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const n = new THREE.Vector3();
    let menorNy = 1;
    for (let t = 0; t < idx.count; t += 3) {
      a.fromBufferAttribute(pos, idx.getX(t));
      b.fromBufferAttribute(pos, idx.getX(t + 1));
      c.fromBufferAttribute(pos, idx.getX(t + 2));
      n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
      menorNy = Math.min(menorNy, n.y);
      const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
      expect(alturaEm(chunk.campo, cx, cz)).toBeCloseTo((a.y + b.y + c.y) / 3, 5);
    }
    // Nenhuma parede vertical (o modo em blocos tinha normal.y = 0).
    expect(menorNy).toBeGreaterThan(0.5);
    const cor = geo.getAttribute('color');
    for (let i = 0; i < cor.count; i++) expect(cor.getX(i) + cor.getY(i) + cor.getZ(i)).toBeGreaterThan(0);
    geo.dispose();
  });

  it('o patch entra DEPOIS do chão e escreve a cor ANTES do código dele', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    criarChao(mat, superficieJson);
    const u = comBiomasRelevo(mat);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    };
    mat.onBeforeCompile(shader as never, {} as never);
    expect(shader.vertexShader).toContain('attribute vec4 pesosBioma;');
    expect(shader.vertexShader).toContain('vPesosBioma = pesosBioma;');
    expect(shader.vertexShader).toContain('vChaoXZ = chaoMundo.xz;');
    const f = shader.fragmentShader;
    expect(f.indexOf('corBioma')).toBeGreaterThan(0);
    expect(f.indexOf('corBioma')).toBeLessThan(f.indexOf('vec3 cor = diffuseColor.rgb * vCorVertice;'));
    expect(f.match(/#include <map_fragment>/g)).toHaveLength(1);
    expect(shader.uniforms.uBiomaA).toBe(u.uBiomaA);
    expect(shader.uniforms.tDetalhe).toBeDefined();
    expect((u.uBiomaA.value as THREE.Color[]).length).toBe(4);
    expect(mat.customProgramCacheKey()).toContain('biomas-relevo');
  });

  it('mar por chunk: profundidade → cor/alfa; terra transparente; texel = vértice, norte na linha 0', () => {
    expect(corDoMar(-0.1)[3]).toBe(0);
    expect(corDoMar(0.02)[0]).toBeGreaterThan(corDoMar(1)[0]); // espuma clara junto à costa
    expect(corDoMar(2)[3]).toBeGreaterThan(corDoMar(0.3)[3]); // fundo mais opaco que o raso
    // Um chunk de costa da janela.
    let costa = null;
    for (let cz = 0; cz < 5 && !costa; cz++) {
      for (let cx = 0; cx < 5 && !costa; cx++) {
        const c = gerarChunkRelevo(ORIGEM[0] / 16 + cx, ORIGEM[1] / 16 + cz, SEMENTE, 'jogo', { fonte: mapa.relevo });
        let terra = false;
        for (let i = 0; i < c.campo.base.length; i++) if (c.campo.base[i] > Y_MAR_JOGO) terra = true;
        if (chunkTemMar(c) && terra) costa = c;
      }
    }
    expect(costa).not.toBeNull();
    const tex = texturaMarChunk(costa!);
    expect(tex.image.width).toBe(33);
    expect(tex.flipY).toBe(false);
    const dados = tex.image.data as Uint8Array;
    for (const [x, z] of [[0, 0], [32, 0], [0, 32], [17, 9]]) {
      const d = Y_MAR_JOGO - costa!.campo.base[indiceNivel(costa!.campo, x, z)];
      expect([...dados.slice((z * 33 + x) * 4, (z * 33 + x) * 4 + 4)]).toEqual(corDoMar(d));
    }
    tex.dispose();
    // UV: o canto NW (x e z mínimos) cai no centro do texel (0,0).
    const geo = geometriaMarChunk(16, 33);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeCloseTo(0, 9);
      expect(uv.getX(i)).toBeCloseTo((0.5 + ((pos.getX(i) + 8) / 16) * 32) / 33, 6);
      expect(uv.getY(i)).toBeCloseTo((0.5 + ((pos.getZ(i) + 8) / 16) * 32) / 33, 6);
    }
    geo.dispose();
  });

  it('chunk só de terra alta não ganha mar', () => {
    const campo = { ...chunk.campo, base: new Float32Array(chunk.campo.base.length).fill(2) };
    expect(chunkTemMar({ ...chunk, campo })).toBe(false);
    expect(nivelDeJogo(0.1)).toBeGreaterThan(0);
  });
});
