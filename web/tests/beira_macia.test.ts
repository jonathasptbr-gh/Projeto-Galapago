import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BOJO_DA_FOLHA, dividirBeira, type BeiraDividida } from '../src/sim/beira_macia';
import { criarFormaDePerto, geometriaNaTela, usarDePerto } from '../src/folha_perto';
import { ligarIndexadaNaTela } from '../src/sombra_indexada';
import { ligarSombraSoDaTela } from '../src/sombra_tela';
import { makeGeometry } from '../src/world';
import { floraDoJogo } from './apoio/flora';

/** A folha da oficina: base, esquerda, ponta, direita e o meio dobrado para cima, em quatro triângulos. */
const B = [0, 0, 0], E = [0.4, 0, 0.3], P = [1, 0, 0], D = [0.4, 0, -0.3], M = [0.46, 0.05, 0];
const FOLHA = [B, E, M, E, P, M, P, D, M, D, B, M].flat();

const posicoes = (p: ArrayLike<number>, c: BeiraDividida): number[][] =>
  Array.from(c.de, (a, v) => [0, 1, 2].map((e) => (p[a * 3 + e] + p[c.ate[v] * 3 + e]) / 2 + c.bojo[v * 3 + e]));
/** Quantas vezes cada aresta aparece, pelo lugar das pontas. */
function arestas(v: number[][]): Map<string, number> {
  const usos = new Map<string, number>(), nome = (p: number[]) => p.map((x) => x.toFixed(6)).join();
  for (let t = 0; t < v.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const k = [nome(v[t + a]), nome(v[t + b])].sort().join('|');
    usos.set(k, (usos.get(k) ?? 0) + 1);
  }
  return usos;
}
/** A malha do jogo com os triângulos na ordem em que a tela os tem. */
const naTela = (nome: string): ArrayLike<number> => {
  const { v, c } = floraDoJogo().meshes[nome];
  return makeGeometry({ v: v.slice(), n: [], c: c.slice(), i: [], tri: c.length / 3 }).getAttribute('position').array;
};
const soltas = (m: Map<string, number>): number => [...m.values()].filter((n) => n === 1).length;

describe('a beira macia da folha', () => {
  it('cada borda se parte uma vez, com o meio para fora; a dobra do meio não se parte e nada se abre', () => {
    const c = dividirBeira(FOLHA)!, v = posicoes(FOLHA, c);
    expect(v.length / 3).toBe(8);
    const a = arestas(v);
    // Quatro bordas viram oito; toda aresta de dentro segue dividida por dois triângulos.
    expect(soltas(a)).toBe(8);
    expect([...a.values()].every((n) => n <= 2)).toBe(true);
    let meios = 0;
    for (let i = 0; i < v.length; i++) {
      const b = Math.hypot(...c.bojo.subarray(i * 3, i * 3 + 3));
      if (c.de[i] === c.ate[i]) { expect(b).toBe(0); continue; }
      meios++;
      const [x, y] = [c.de[i], c.ate[i]].map((k) => FOLHA.slice(k * 3, k * 3 + 3));
      expect(b).toBeCloseTo(BOJO_DA_FOLHA * Math.hypot(...x.map((q, e) => q - y[e])), 6);
      // Para fora: mais longe do eixo da folha que o meio reto da borda.
      expect(Math.abs(v[i][2])).toBeGreaterThan(Math.abs((x[2] + y[2]) / 2));
    }
    expect(meios).toBe(8);
  });

  it('a folha de um triângulo só curva os dois lados da ponta e guarda a base reta', () => {
    const t = [[0.8, 0, 0], [0, 0, 0], [0.5, 0, 1]].flat(), v = posicoes(t, dividirBeira(t)!), a = arestas(v);
    expect(v.length / 3).toBe(3);
    expect(a.get([t.slice(0, 3), t.slice(3, 6)].map((q) => q.map((x) => x.toFixed(6)).join()).sort().join('|'))).toBe(1);
    expect(soltas(a)).toBe(5);
    // Nas moitas do jogo a base é o lado menor, e no morango, de folha larga, o maior.
    for (const [nome, qual] of [['Morango', Math.max], ['Amora', Math.min], ['Azevinho', Math.min], ['Cenoura', Math.min], ['Framboesa', Math.min], ['Mirtilo', Math.min], ['Rosa_mosqueta', Math.min]] as const) {
      const p = naTela(`F2_${nome}_0`), c = dividirBeira(p)!, partida = new Set<string>();
      for (let i = 0; i < c.de.length; i++) if (c.de[i] !== c.ate[i]) partida.add(`${c.de[i]}|${c.ate[i]}`);
      let folhas = 0;
      for (let k = 0; k < p.length / 3; k += 3) {
        const bordas = [[k, k + 1], [k + 1, k + 2], [k + 2, k]], retas = bordas.filter(([x, y]) => !partida.has(`${x}|${y}`));
        if (retas.length !== 1) continue;
        const [reta, ...lados] = [retas[0], ...bordas].map(([x, y]) => Math.hypot(...[0, 1, 2].map((e) => p[x * 3 + e] - p[y * 3 + e])));
        expect(reta, nome).toBe(qual(...lados));
        folhas++;
      }
      expect(folhas, nome).toBeGreaterThan(5);
    }
  });

  it('haste e fita não são folha', () => {
    expect(dividirBeira([0, 0, 0, 0.02, 0, 0, 0, 1, 0, 0.02, 0, 0, 0.02, 1, 0, 0, 1, 0])).toBeNull();
  });

  it('nas moitas do jogo: a vara e a haste não mudam, e a folha fica com até três triângulos no lugar de um', () => {
    const { meshes } = floraDoJogo(), nomes = Object.keys(meshes).filter((n) => /^(Sub_bosque_|F2_)/.test(n));
    expect(nomes).toContain('F2_Zimbro_0');
    // A folha é verde; a vara e o pé, não. A ponta da vara da framboesa é curta e fina, e o pé do azevinho, grosso e comprido.
    for (const nome of ['F2_Framboesa_0', 'F2_Azevinho_0']) {
      const { v, c: cores } = meshes[nome], partida = dividirBeira(v)!, madeira = new Set(cores.flatMap((c, i) => (parseInt(c.slice(3, 5), 16) <= parseInt(c.slice(1, 3), 16) ? [i] : [])));
      expect(madeira.size, nome).toBeGreaterThan(0);
      expect([...partida.de].filter((a, i) => a !== partida.ate[i] && madeira.has(a)), nome).toEqual([]);
    }
    for (const nome of nomes) {
      const { v } = meshes[nome], c = dividirBeira(v)!, vezes = c.de.length / (v.length / 3);
      expect(vezes, nome).toBeGreaterThan(1.3);
      expect(vezes, nome).toBeLessThanOrEqual(3);
      // Todo vértice de antes continua lá.
      const ficou = new Set(posicoes(v, c).map((p) => p.join()));
      for (let i = 0; i < v.length; i += 3) if (!ficou.has(v.slice(i, i + 3).join())) expect.fail(`${nome}: vértice ${i / 3} sumiu`);
    }
  });
});

describe('a forma de perto na tela', () => {
  const moita = (): THREE.InstancedMesh => {
    const g = new THREE.BufferGeometry(), n = FOLHA.length / 3;
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(FOLHA), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => FOLHA[Math.floor(i / 2) * 3 + (i % 2) * 2]), 2));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => ((i % 9) + 1) / 10), 3));
    g.computeBoundingSphere();
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial(), 2);
    m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(50, 0, 0));
    m.setMatrixAt(1, new THREE.Matrix4());
    m.name = 'flora:Sub_bosque_9';
    return m;
  };
  const dePerto = (m: THREE.Mesh): THREE.BufferGeometry => {
    const f = criarFormaDePerto(m.geometry)!;
    usarDePerto(m.geometry, f);
    return f;
  };
  /** De cima, com `altura` u na tela. */
  const reta = (altura: number): THREE.OrthographicCamera => {
    const c = new THREE.OrthographicCamera(-altura / 4, altura / 4, altura / 2, -altura / 2, 1, 200);
    c.position.set(0, 60, 0);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    return c;
  };

  it('os outros atributos vão ao meio da borda, e a esfera é a de sempre', () => {
    const m = moita(), f = criarFormaDePerto(m.geometry)!, c = dividirBeira(FOLHA)!, uv = m.geometry.getAttribute('uv');
    expect(f.getAttribute('position').count).toBe(24);
    for (let v = 0; v < 24; v++) expect(f.getAttribute('uv').getX(v)).toBeCloseTo((uv.getX(c.de[v]) + uv.getX(c.ate[v])) / 2, 6);
    const n = m.geometry.getAttribute('normal').array, fn = f.getAttribute('normal').array;
    for (let v = 0; v < 24; v++) for (let e = 0; e < 3; e++) expect(fn[v * 3 + e]).toBeCloseTo((n[c.de[v] * 3 + e] + n[c.ate[v] * 3 + e]) / 2, 6);
    expect(f.boundingSphere).toBe(m.geometry.boundingSphere);
  });

  it('vale só com a planta grande na tela, sem piscar na divisa', () => {
    const m = moita(), longe = m.geometry, f = dePerto(m), na = (h: number) => geometriaNaTela(m, reta(h)) === f;
    // A altura de sempre (18,75 u) não muda nada; a pinça para perto, sim.
    expect([18.75, 15, 13.5, 15, 16.5, 15].map(na)).toEqual([false, false, true, true, false, false]);
    expect(m.geometry).toBe(longe);
    usarDePerto(longe, null);
    expect(na(6)).toBe(false);
  });

  it('na perspectiva conta a distância de cada planta, e a de trás da câmera não vale', () => {
    const m = moita(), f = dePerto(m), c = new THREE.PerspectiveCamera(50, 0.5, 0.1, 200);
    const de = (z: number, olha: number): boolean => { c.position.set(0, 0, z); c.lookAt(0, 0, olha); c.updateMatrixWorld(); return geometriaNaTela(m, c) === f; };
    expect([de(40, 0), de(8, 0), de(40, 0), de(8, 20)]).toEqual([false, true, false, false]);
  });

  it('entra no desenho da tela, sai no passe da sombra e no fim do quadro, e vale mesmo sem gêmea', () => {
    const m = moita(), longe = m.geometry, cena = new THREE.Scene(), perto = reta(6);
    dePerto(m);
    let camera: THREE.Camera = perto;
    let lidos: Record<string, number> = { position: 0, uv: 1 };
    const naSombra: THREE.BufferGeometry[] = [];
    const renderer = {
      shadowMap: { enabled: false, render: () => naSombra.push(m.geometry) },
      state: { buffers: { color: { setMask: () => {} } } }, setRenderTarget: () => {}, getRenderTarget: () => null, getContext: () => ({}),
      properties: { get: () => ({ programs: new Map([[1, { getAttributes: () => lidos }]]) }) },
    } as unknown as THREE.WebGLRenderer;
    ligarSombraSoDaTela(renderer);
    cena.add(m);
    ligarIndexadaNaTela(renderer, cena, () => camera, () => true);
    const desenhada = (): number => {
      cena.onBeforeRender(renderer, cena, camera, null as never, null as never, null as never);
      const n = (m.geometry.index ?? m.geometry.getAttribute('position')).count / 3;
      cena.onAfterRender(renderer, cena, camera, null as never, null as never, null as never);
      expect(m.geometry).toBe(longe);
      return n;
    };
    expect(desenhada()).toBe(8);
    // O three pede a sombra depois de montar a lista da tela: o passe vê a malha de sempre.
    cena.onBeforeRender(renderer, cena, camera, null as never, null as never, null as never);
    expect(m.geometry).not.toBe(longe);
    renderer.shadowMap.render([], cena, camera);
    expect(naSombra).toEqual([longe]);
    // Um atributo que a malha não tem: não há gêmea, e a de perto entra direto.
    lidos = { position: 0, uv: 1, aOutro: 2 };
    expect(desenhada()).toBe(8);
    lidos = { position: 0, uv: 1 };
    camera = reta(18.75);
    expect(desenhada()).toBe(4);
  });
});
