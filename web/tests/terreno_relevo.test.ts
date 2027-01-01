import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { alturaEm, indiceNivel } from '../src/sim/niveis';
import { elevacao, nivelDeJogo } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { serraEm } from '../src/sim/mapa/serra';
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
  comBiomasRelevo,
  geometriaTerrenoRelevo,
  geometriaAguaInterior,
  margemDoChunk,
} from '../src/terreno_relevo_view';
import { ALFA_CHAO, ALFA_LEITO } from '../src/agua_fundura';
import { MARGEM_MAX } from '../src/sim/agua_margem';
import { alturaDoPonto, campoAguaDaJanela } from '../src/mundo_chunks';
import { compilar } from './apoio/shader';

/** O código com os blocos `if (NO_QUADRADO(…) …) { … }` vazios, e quantos eram. */
function semOsCondicionais(codigo: string): { fora: string; blocos: number } {
  let fora = codigo, blocos = 0, daqui = 0;
  const desvio = /if \((?:NO_QUADRADO\((?!terraAqui)|haBeira\))/g;
  for (let i = fora.search(desvio); i >= 0; desvio.lastIndex = daqui, i = desvio.exec(fora)?.index ?? -1) {
    const abre = fora.indexOf('{', i);
    let fecha = abre;
    for (let fundo = 0; ; fecha++) {
      if (fora[fecha] === '{') fundo++;
      else if (fora[fecha] === '}' && --fundo === 0) break;
    }
    fora = fora.slice(0, abre + 1) + fora.slice(fecha);
    daqui = abre;
    blocos++;
  }
  return { fora, blocos };
}

const SEMENTE = 20261130;
// Janela com lago e rios próximos da origem.
const ORIGEM: [number, number] = [32, -144];

describe('perfil `jogo` alinhado à regra', () => {
  const mapa = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);

  it('o centro de cada célula usa o mesmo relevo que a regra; água fixa casa com a grade', () => {
    const campo = mapa.relevo!;
    let terra = 0;
    let agua = 0;
    for (let z = 0; z < mapa.altura; z++) {
      for (let x = 0; x < mapa.largura; x++) {
        const wx = mapa.origem[0] + x;
        const wz = mapa.origem[1] + z;
        const h = elevacao(wx, wz, SEMENTE);
        const centro = alturaEm(campo, wx + 0.5, wz + 0.5);
        expect(centro).toBeCloseTo(Math.fround(alturaProcedural(wx + 0.5, wz + 0.5, SEMENTE)), 5);
        const nivel = mapa.alturas![z][x];
        if (nivel > 0) {
          terra++;
          expect(centro).toBeGreaterThan(Y_MAR_JOGO);
        } else {
          agua++;
          expect(h).toBeGreaterThan(0);
          const fixa = aguaFixaEm(wx + 0.5, wz + 0.5, SEMENTE);
          expect(fixa).not.toBeNull();
          expect(centro).toBeLessThan(fixa!.nivel);
        }
      }
    }
    expect(terra).toBeGreaterThan(100);
    expect(agua).toBeGreaterThan(0);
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
    const copiado = gerarChunkRelevo(cx, cz, SEMENTE, { fonte: mapa.relevo });
    const sozinho = gerarChunkRelevo(cx, cz, SEMENTE);
    expect(copiado.campo.base).toEqual(sozinho.campo.base);
    expect(copiado.pesos).toEqual(sozinho.pesos);
    expect(copiado.normais).toEqual(sozinho.normais);
    const leste = gerarChunkRelevo(cx + 1, cz, SEMENTE);
    const sul = gerarChunkRelevo(cx, cz + 1, SEMENTE);
    for (let t = 0; t <= 32; t++) {
      const a = t * 33 + 32;
      const b = t * 33;
      expect(copiado.campo.base[indiceNivel(copiado.campo, 32, t)]).toBe(leste.campo.base[indiceNivel(leste.campo, 0, t)]);
      expect(copiado.pesos.slice(a * 4, a * 4 + 4)).toEqual(leste.pesos.slice(b * 4, b * 4 + 4));
      expect(copiado.normais.slice(a * 3, a * 3 + 3)).toEqual(leste.normais.slice(b * 3, b * 3 + 3));
      const c = 32 * 33 + t;
      expect(copiado.pesos.slice(c * 4, c * 4 + 4)).toEqual(sul.pesos.slice(t * 4, t * 4 + 4));
    }
    expect(() => gerarChunkRelevo(ORIGEM[0] / 16 + 6, cz, SEMENTE, { fonte: mapa.relevo })).toThrow();
  });

  it('pesos do jogo: o vértice do centro da célula é o peso da célula (água = fundo)', () => {
    // Pela regra, não por um chunk: varre uma faixa de chunks em volta da
    // origem (água e terra). A célula de água fixa é fundo (`pesosJogo`:
    // 0,75 do material 0 + 1/4 do bioma seco em volta) — o `[255, 0, 0, 0]`
    // de antes nunca era exercitado: até a N6 o chunk testado não tinha água.
    let mares = 0, terras = 0;
    for (let dc = 0; dc < 6; dc++) {
      const cx = ORIGEM[0] / 16 + 2 + dc;
      const cz = ORIGEM[1] / 16 + 2;
      const c = gerarChunkRelevo(cx, cz, SEMENTE);
      const regiao = regiaoDosPesos(cx, cz, SEMENTE);
      const n = regiao.largura * regiao.altura;
      for (let k = 0; k < 16; k++) {
        for (let j = 0; j < 16; j++) {
          const v = (2 * k + 1) * 33 + (2 * j + 1);
          const bytes = [...c.pesos.slice(v * 4, v * 4 + 4)];
          expect(bytes.reduce((a, b) => a + b)).toBe(255);
          const ri = (k + 1) * regiao.largura + (j + 1);
          if (regiao.biomas[k + 1][j + 1] === 'oceano') {
            mares++;
            // Água = fundo: o material 0 domina com pelo menos os 3/4 da regra.
            expect(bytes[0] / 255).toBeGreaterThanOrEqual(0.74);
            continue;
          }
          // Na serra o peso é o da cobertura dela.
          if (serraEm(cx * 16 + j + 0.5, cz * 16 + k + 0.5, SEMENTE) > 0) continue;
          terras++;
          for (let p = 0; p < 4; p++) {
            expect(bytes[p] / 255).toBeCloseTo(regiao.pesos[p * n + ri], 1);
          }
        }
      }
    }
    expect(terras).toBeGreaterThan(256);
    expect(mares).toBeGreaterThan(0);
  });

  it('chão médio em toda a grade, cada lago e rio com nível próprio', () => {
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
        expect(agua.campo(c).agua).toBeCloseTo(Math.max(0, (interior?.nivel ?? esperado) - esperado), 5);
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

describe('malha, material e água interior (sem WebGL)', () => {
  const mapa = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
  const chunk = gerarChunkRelevo(ORIGEM[0] / 16 + 1, ORIGEM[1] / 16 + 1, SEMENTE, { fonte: mapa.relevo });

  it('2.048 triângulos, sem parede, posição = consulta da sim; pesos por vértice', () => {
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
    // GRAM-09: a cor do chão nasce no fragmento, dos pesos de bioma.
    expect(geo.getAttribute('color')).toBeUndefined();
    expect(geo.getAttribute('pesosBioma').count).toBe(pos.count);
    geo.dispose();
  });

  it('o patch entra DEPOIS do chão e escreve a cor ANTES do código dele', () => {
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    const u = comBiomasRelevo(mat);
    const shader = compilar(mat);
    expect(shader.vertexShader).toContain('attribute vec4 pesosBioma;');
    expect(shader.vertexShader).toContain('vPesosBioma = pesosBioma;');
    expect(shader.vertexShader).toContain('vChaoXZ = chaoMundo.xz;');
    const f = shader.fragmentShader;
    expect(f.indexOf('corBioma')).toBeGreaterThan(0);
    expect(f.indexOf('corBioma')).toBeLessThan(f.indexOf('vec3 cor = diffuseColor.rgb;'));
    // GRAM-09: a pintura dos biomas vale sem cor por vértice (nenhum trecho preso a USE_COLOR).
    expect(mat.vertexColors).toBe(false);
    expect(f).not.toMatch(/USE_COLOR|vColor|vCorVertice/);
    expect(f).toContain('diffuseColor.rgb = corBioma;');
    expect(f.match(/#include <map_fragment>/g)).toHaveLength(1);
    expect(shader.uniforms.uBiomaA).toBe(u.uBiomaA);
    expect(shader.uniforms.tDetalhe).toBeDefined();
    expect((u.uBiomaA.value as THREE.Color[]).length).toBe(4);
    expect(mat.customProgramCacheKey()).toContain('biomas-relevo');
    // A2: o chão grava na cena o alfa do leito (a lâmina só desvia o que é leito).
    expect(f).toContain(`float leitoMarca = ${ALFA_CHAO};`);
    expect(f).toContain('gl_FragColor.a = leitoMarca;');
    expect(f.indexOf('gl_FragColor.a = leitoMarca;')).toBeGreaterThan(f.indexOf('#include <opaque_fragment>'));
    expect(f.match(/#include <opaque_fragment>/g)).toHaveLength(1);
    expect([ALFA_LEITO < 0.5, ALFA_CHAO > 0.5]).toEqual([true, true]);
  });

  it('água em lago/rios: não há plano do mar, a malha molhada é local', () => {
    expect(nivelDeJogo(0.1)).toBeGreaterThan(0);
    let molhados = 0;
    let secos = 0;
    for (let cz = 0; cz < 5; cz++) {
      for (let cx = 0; cx < 5; cx++) {
        const c = gerarChunkRelevo(ORIGEM[0] / 16 + cx, ORIGEM[1] / 16 + cz, SEMENTE, { fonte: mapa.relevo });
        const geo = geometriaAguaInterior(c);
        if (!geo) { secos++; continue; }
        molhados++;
        const pos = geo.getAttribute('position');
        const idx = geo.getIndex()!;
        expect(idx.count).toBeGreaterThan(0);
        for (let i = 0; i < pos.count; i++) {
          expect(Number.isFinite(pos.getY(i))).toBe(true);
        }
        geo.dispose();
      }
    }
    expect(molhados).toBeGreaterThan(0);
    expect(secos).toBeGreaterThan(0);
  });
});

describe('água — distância à margem nos chunks (semente 42, lago do início)', () => {
  // Chunks (9,-5) e (9,-6): o lago e o rio que chega nele (x 144..160).
  const a = gerarChunkRelevo(9, -5, 42);
  const b = gerarChunkRelevo(9, -6, 42);

  it('a lâmina e o chão recebem a margem; o sinal segue a água fixa', () => {
    // O tempo (< 400 ms) é medido sozinho em `bench/tempo.test.ts` (L16).
    const m = margemDoChunk(a);
    expect(m).not.toBeNull();
    const r = a.campo.resolucao, lado = a.campo.largura * r + 1;
    let dentro = 0, fora = 0;
    for (let z = 0; z < lado; z++) for (let x = 0; x < lado; x++) {
      const d = m![z * lado + x];
      expect(Math.abs(d)).toBeLessThanOrEqual(MARGEM_MAX);
      const wx = a.campo.origem[0] + x / r, wz = a.campo.origem[1] + z / r;
      const agua = aguaFixaEm(wx, wz, 42);
      const prof = agua ? agua.nivel - alturaChao(a.campo, wx, wz, 42) : -1;
      if (prof > 0.01) { expect(d).toBeGreaterThan(0); dentro++; }
      if (prof < -0.01) { expect(d).toBeLessThanOrEqual(0); fora++; }
    }
    expect(dentro).toBeGreaterThan(0);
    expect(fora).toBeGreaterThan(0);
    expect(geometriaAguaInterior(a)!.getAttribute('margemAgua').count).toBe(lado * lado);
    const beira = geometriaTerrenoRelevo(a).getAttribute('beiraAgua');
    expect(beira.count).toBe(lado * lado);
    // 1 na linha d'água, até 2 no leito (A2).
    expect(Math.max(...(beira.array as Float32Array))).toBe(2);
    expect(geometriaAguaInterior(a)!.getAttribute('profAgua').count).toBe(lado * lado);
  });

  it('o chão seco e longe da montanha não paga a beira, a rocha nem a parede de terra: quatro leituras de textura e uma mancha', () => {
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, superficieJson);
    comBiomasRelevo(mat);
    const { fragmentShader: f, vertexShader } = compilar(mat);
    expect(vertexShader).toContain('vFundoLago = fundoLago;');
    const cor = f.slice(f.indexOf('float leitoMarca'), f.indexOf('diffuseColor.rgb = corBioma;'));
    const { fora, blocos } = semOsCondicionais(cor);
    // O que a beira e o leito dividem, a parede de terra, a montanha, a beira e o leito.
    expect(blocos).toBe(5);
    // Os dois ruídos da borda, os dois tons do bioma, o splat e a máscara de grama (estes, lidos só aqui).
    expect(fora.match(/texture2D\(/g)).toHaveLength(6);
    for (const lido of ['tSplat', 'tMascaraGrama']) expect(f.split(`texture2D(${lido}`)).toHaveLength(2);
    // E a beira só conta onde o vértice tem água por perto.
    expect(cor).toContain('bool haBeira = NO_QUADRADO(vBeiraAgua) > 0.001;');
    // A mancha quente e fria e o ruído largo valem para o fragmento inteiro, uma conta de cada.
    expect(f.split('float estiloQuente(vec2 xz)')[1].match(/estiloQuente\(/g)).toHaveLength(1);
    expect(f).not.toContain('vChaoXZ * 0.045');
    // Cada desvio entra onde o peso com que o bloco se mistura não é zero.
    for (const peso of ['btOnde', 'ondePraia', 'laje', 'dentroAgua']) expect(cor).toContain(`if (NO_QUADRADO(${peso}) > 0.0) {`);
    for (const mistura of ['pesoFino.y), btOnde);', 'corPraia, ondePraia);', 'corLaje, laje * naLaje);', 'corLeito, dentroAgua);']) expect(cor).toContain(mistura);
    expect(fora).not.toContain('rochaDaMontanha(');
    expect(cor).toContain('rochaDaMontanha(');
  });

  it('os dois chunks concordam na divisa (sem degrau de espuma)', () => {
    const ma = margemDoChunk(a)!, mb = margemDoChunk(b)!;
    const lado = a.campo.largura * a.campo.resolucao + 1;
    // Linha z = 0 de `a` é a última linha de `b`.
    for (let x = 0; x < lado; x++) {
      expect(ma[x]).toBeCloseTo(mb[(lado - 1) * lado + x], 4);
    }
  });
});
