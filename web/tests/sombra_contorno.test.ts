import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fechoConvexo } from '../src/sim/fecho_convexo';
import { cabeNoContorno, contornoDosPontos, cortarInstancias, fecharDepoisDaVista, foraDoContorno, levarContornoAoVertice, novoContorno, uContornoSombra, type Contorno } from '../src/sombra_contorno';
import { Rng } from '../src/sim/rng';

const criarRng = (semente: number): (() => number) => {
  const g = new Rng(semente);
  return () => g.next();
};

// DS19: o contorno do que a vista lê no mapa de sombra, e o corte das instâncias por ele.

/** Base da luz (ex, ey, direção) de um sol qualquer. */
function luz(r: () => number): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const d = new THREE.Vector3(r() - 0.5, -0.3 - r(), r() - 0.5).normalize();
  const ex = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  return [ex, new THREE.Vector3().crossVectors(d, ex).normalize(), d];
}
const nuvem = (r: () => number, n: number, lado = 20): number[] => Array.from({ length: n * 3 }, () => (r() - 0.5) * lado);

describe('fecho e planos', () => {
  it('fechoConvexo: quadrado com pontos dentro e alinhados fica com os 4 cantos', () => {
    const f = fechoConvexo([[0, 0], [2, 0], [4, 0], [4, 4], [0, 4], [2, 2], [0, 2], [4, 4]]);
    expect(f).toEqual([[0, 0], [4, 0], [4, 4], [0, 4]]);
  });

  it('sem polígono (menos de 3 lados ou ponto infinito), não há contorno', () => {
    const ex = new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3(0, 0, 1);
    expect(contornoDosPontos([0, 0, 0, 1, 0, 1, 2, 0, 2], 3, ex, ey, 0, 0, 0, novoContorno())).toBe(false);
    expect(contornoDosPontos([0, 0, 0, 1, 0, 0, Infinity, 0, 2], 3, ex, ey, 0, 0, 0, novoContorno())).toBe(false);
  });

  it('todo ponto lido, com a margem do filtro e até a folga, fica dentro; também com mais de 6 lados', () => {
    const r = criarRng(3);
    for (let caso = 0; caso < 60; caso++) {
      const [ex, ey] = luz(r), n = 4 + Math.floor(r() * 20), v = nuvem(r, n), c = novoContorno();
      expect(contornoDosPontos(v, n, ex, ey, 0.2, 0.1, 1, c)).toBe(true);
      expect(cabeNoContorno(c, v, n)).toBe(true);
      const q = new THREE.Vector3();
      for (let k = 0; k < 200; k++) {
        // Combinação convexa de dois pontos + a margem do filtro num canto: raio zero, e nunca fora.
        const i = Math.floor(r() * n) * 3, j = Math.floor(r() * n) * 3, t = r();
        q.set(v[i] + (v[j] - v[i]) * t, v[i + 1] + (v[j + 1] - v[i + 1]) * t, v[i + 2] + (v[j + 2] - v[i + 2]) * t);
        q.addScaledVector(ex, r() < 0.5 ? 0.2 : -0.2).addScaledVector(ey, r() < 0.5 ? 0.1 : -0.1);
        expect(foraDoContorno(c, q, 0)).toBe(false);
      }
      // A vista anda 0,9 u: ainda cabe. Muito além, não.
      const anda = (d: number): number[] => v.map((x, i) => x + [ex.x, ex.y, ex.z][i % 3] * d);
      expect(cabeNoContorno(c, anda(0.9), n)).toBe(true);
      expect(cabeNoContorno(c, anda(60), n)).toBe(false);
    }
  });

  it('andar no sentido da luz não muda a resposta; a esfera que encosta fica', () => {
    const r = criarRng(9), [ex, ey, d] = luz(r), c = novoContorno();
    contornoDosPontos([ex, ey, ex.clone().negate(), ey.clone().negate()].flatMap((p) => p.clone().multiplyScalar(5).toArray()), 4, ex, ey, 0, 0, 0, c);
    const q = new THREE.Vector3().addScaledVector(ex, 7);
    // O losango de meia diagonal 5: de 7, a borda fica a 2 / √2.
    for (const s of [0, 40, -40]) {
      const p = q.clone().addScaledVector(d, s);
      expect(foraDoContorno(c, p, Math.SQRT2 - 0.01)).toBe(true);
      expect(foraDoContorno(c, p, Math.SQRT2 + 0.01)).toBe(false);
    }
  });
});

describe('depois da vista, no sentido da luz', () => {
  const YB = -2, YA = 18, LIDO = 0.2, FOLGA = 1;
  /** Uma câmera que olha para baixo, o contorno do que ela lê entre YB e YA e um sorteio de pontos lidos. */
  function caso(r: () => number, perspectiva: boolean) {
    const [ex, ey, d] = luz(r), centro = new THREE.Vector3((r() - 0.5) * 3000, 0, (r() - 0.5) * 3000);
    const cam = perspectiva ? new THREE.PerspectiveCamera(40, 0.5, 0.1, 400) : new THREE.OrthographicCamera(-7, 7, 14, -14, 0.1, 400);
    const giro = r() * 6.28, desce = 0.7 + r() * 0.5, longe = perspectiva ? 40 : 120;
    cam.position.set(Math.cos(giro) * Math.cos(desce), Math.sin(desce), Math.sin(giro) * Math.cos(desce)).multiplyScalar(longe).add(centro);
    cam.lookAt(centro);
    cam.updateMatrixWorld();
    const vista = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    /** O ponto da tela (sx, sy) na altura y. */
    const naTela = (sx: number, sy: number, y: number): THREE.Vector3 => {
      const a = new THREE.Vector3(sx, sy, -1).unproject(cam), b = new THREE.Vector3(sx, sy, 1).unproject(cam);
      return a.lerp(b, (a.y - y) / (a.y - b.y));
    };
    const cantos = [YB, YA].flatMap((y) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => naTela(x, z, y).toArray()));
    const c = novoContorno();
    expect(contornoDosPontos(cantos, 8, ex, ey, LIDO, LIDO, FOLGA, c)).toBe(true);
    const so = { planos: c.planos.slice(), margens: c.margens.slice() };
    fecharDepoisDaVista(c, vista.planes.slice(0, 4), YB, d, ex, ey, LIDO, LIDO, FOLGA);
    return { ex, ey, d, c, so, cantos, vista, lido: () => naTela(r() * 2 - 1, r() * 2 - 1, YB + r() * (YA - YB)) };
  }

  it('quem faz sombra num ponto lido, com a margem do filtro, nunca sai: na ortográfica e na câmera próxima', () => {
    const r = criarRng(77);
    for (let k = 0; k < 60; k++) {
      const { ex, ey, d, c, cantos, lido } = caso(r, k % 2 === 1);
      expect(cabeNoContorno(c, cantos, 8)).toBe(true);
      for (let i = 0; i < 100; i++) {
        const q = lido().addScaledVector(ex, r() < 0.5 ? LIDO : -LIDO).addScaledVector(ey, r() < 0.5 ? LIDO : -LIDO).addScaledVector(d, -r() * 60);
        expect(foraDoContorno(c, q, 0)).toBe(false);
      }
    }
  });

  it('sai quem o contorno deixava e cuja sombra cai para longe da tela; quem sai a mais nunca sombreia ponto lido', () => {
    const r = criarRng(5), p = new THREE.Vector3(), q = new THREE.Vector3();
    let deixava = 0, saiu = 0;
    for (let k = 0; k < 60; k++) {
      const { d, c, so, cantos, vista } = caso(r, k % 2 === 1), n = nuvem(r, 200, 70);
      for (let i = 0; i < 200; i++) {
        p.set(n[i * 3] + cantos[0], YB + Math.abs(n[i * 3 + 1]) / 4, n[i * 3 + 2] + cantos[2]);
        if (foraDoContorno(so, p, 0)) continue;
        deixava++;
        if (!foraDoContorno(c, p, 0)) continue;
        saiu++;
        for (let t = 0; t < 60; t++) {
          q.copy(p).addScaledVector(d, t);
          expect(q.y >= YB && vista.planes.slice(0, 4).every((l) => l.distanceToPoint(q) >= 0)).toBe(false);
        }
      }
    }
    expect(saiu).toBeGreaterThan(deixava * 0.2);
  });

  it('a vista que anda além da folga de um lado dela não cabe mais, e o contorno refeito esquece os lados de antes', () => {
    const r = criarRng(31), { c, so, cantos, ex, ey, vista, d } = caso(r, false);
    const lado = vista.planes.slice(0, 4).find((l) => l.normal.dot(d) < -0.05)!;
    const anda = (u: number): number[] => cantos.map((x, i) => x - lado.normal.getComponent(i % 3) * u);
    // Só os lados da vista: o contorno pediria redesenho antes, conforme o rumo.
    const daVista = { planos: c.planos.slice(24), margens: c.margens.slice(6) };
    const cabe = (v: number[]): boolean => {
      for (let i = 0; i < 5; i++) for (let k = 0; k < 24; k += 3) {
        if (daVista.planos[i * 4] * v[k] + daVista.planos[i * 4 + 1] * v[k + 1] + daVista.planos[i * 4 + 2] * v[k + 2] + daVista.planos[i * 4 + 3] < daVista.margens[i]) return false;
      }
      return true;
    };
    expect([cabe(anda(0.9 * FOLGA)), cabe(anda(1.1 * FOLGA)), cabeNoContorno(c, anda(1.1 * FOLGA), 8)]).toEqual([true, false, false]);
    contornoDosPontos(cantos, 8, ex, ey, LIDO, LIDO, FOLGA, c);
    expect(c.planos).toEqual(so.planos);
    // Nos lados do polígono a sobra pede e perdoa: os cantos de que ele saiu têm a folga, e só ela.
    expect([cabeNoContorno(c, cantos, 8, 0.99 * FOLGA), cabeNoContorno(c, cantos, 8, 1.01 * FOLGA)]).toEqual([true, false]);
  });

  it('corta logo além da margem do filtro e da folga: no lado por onde a luz sai e abaixo do chão visto, se ele é conhecido', () => {
    const d = new THREE.Vector3(0.6, -0.8, 0), ex = new THREE.Vector3(0.8, 0.6, 0), ey = new THREE.Vector3(0, 0, 1);
    // A vista vai de x = −10 a x = 10; a luz sai pelo lado de 10.
    const vista = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10), new THREE.Plane(new THREE.Vector3(1, 0, 0), 10)];
    const fora = (yBaixo: number, x: number, y: number): boolean => {
      const c = novoContorno();
      fecharDepoisDaVista(c, vista, yBaixo, d, ex, ey, 0.5, 0.2, 2);
      return foraDoContorno(c, new THREE.Vector3(x, y, 0), 0);
    };
    // Lado: 10 + 0,8 · 0,5 + 2. Chão: −3 − 0,6 · 0,5 − 4.
    expect([fora(-3, 12.39, 0), fora(-3, 12.41, 0), fora(-3, -500, 0)]).toEqual([false, true, false]);
    expect([fora(-3, 0, -7.29), fora(-3, 0, -7.31), fora(Number.NaN, 0, -500)]).toEqual([false, true, false]);
  });

  it('com menos de 6 lados, os que faltam não pedem nada: a vista parada na câmera próxima não refaz o mapa sem fim', () => {
    const quadrado = [-5, 0, -5, 5, 0, -5, 5, 0, 5, -5, 0, 5], c = novoContorno();
    expect(contornoDosPontos(quadrado, 4, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 0.1, 0.1, 2.5, c)).toBe(true);
    expect([cabeNoContorno(c, quadrado, 4, 1.25), cabeNoContorno(c, quadrado, 4, 2.6)]).toEqual([true, false]);
  });

  it('o lado da vista sozinho já pede redesenho à vista que passa da folga dele, e corta a instância além', () => {
    const d = new THREE.Vector3(0.6, -0.8, 0), ex = new THREE.Vector3(0.8, 0.6, 0), ey = new THREE.Vector3(0, 0, 1), c = novoContorno();
    // Sem os lados paralelos à luz: só os da vista decidem.
    fecharDepoisDaVista(c, [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 10)], Number.NaN, d, ex, ey, 0.5, 0.2, 2);
    expect([cabeNoContorno(c, [11.9, 0, 0], 1), cabeNoContorno(c, [12.1, 0, 0], 1)]).toEqual([true, false]);
    // Sobra negativa perdoa; a positiva não conta neste lado, que a vista encosta sempre.
    expect([cabeNoContorno(c, [12.9, 0, 0], 1, -1), cabeNoContorno(c, [13.1, 0, 0], 1, -1), cabeNoContorno(c, [11.9, 0, 0], 1, 1)]).toEqual([true, false, true]);
    const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 32), new THREE.MeshBasicMaterial(), 40);
    m.geometry.computeBoundingSphere();
    for (let i = 0; i < 40; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 0, 0));
    m.updateMatrixWorld();
    // 12,4 do corte + 1 do raio + 1 de folga da instância: ficam as de 0 a 14.
    expect(cortarInstancias(m, m.geometry, c)!.n).toBe(15);
  });
});

describe('corte das instâncias', () => {
  const N = 300;
  function malha(r: () => number): THREE.InstancedMesh {
    const geo = new THREE.BoxGeometry(1, 2, 1);
    geo.computeBoundingSphere();
    geo.setAttribute('aCor', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N }, (_, i) => i), 1));
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), N);
    for (let i = 0; i < N; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation((r() - 0.5) * 80, 0, (r() - 0.5) * 80));
    m.position.set(3, 0, -2);
    m.updateMatrixWorld();
    return m;
  }
  function contorno(r: () => number): Contorno {
    const [ex, ey] = luz(r), c = novoContorno();
    contornoDosPontos(nuvem(r, 8, 24), 8, ex, ey, 0.1, 0.1, 1, c);
    return c;
  }
  const alcanca = (m: THREE.InstancedMesh, c: Contorno, raio: number): Set<number> => {
    const s = new Set<number>(), mm = new THREE.Matrix4(), p = new THREE.Vector3();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, mm);
      p.setFromMatrixPosition(mm.premultiply(m.matrixWorld));
      if (!foraDoContorno(c, p, raio)) s.add(i);
    }
    return s;
  };

  it('vai toda instância que alcança o contorno, com a matriz e os atributos dela, e quase nenhuma a mais', () => {
    for (const semente of [1, 7, 42]) {
      const r = criarRng(semente), m = malha(r), c = contorno(r), raio = m.geometry.boundingSphere!.radius;
      const antes = m.count, x = cortarInstancias(m, m.geometry, c)!;
      expect(x.n).toBeGreaterThan(0);
      expect(x.n).toBeLessThan(N);
      expect(m.count).toBe(antes);
      const indices = Array.from((x.geo.getAttribute('aCor') as THREE.BufferAttribute).array.slice(0, x.n), Number);
      const vao = new Set(indices);
      expect(vao.size).toBe(x.n);
      for (const i of alcanca(m, c, raio)) expect(vao.has(i)).toBe(true);
      const comFolga = alcanca(m, c, raio + 1.001);
      for (const i of vao) expect(comFolga.has(i)).toBe(true);
    }
  });

  it('a fonte que muda (matriz nova, malha que anda) refaz a escolha; a mesma escolha não sobe de novo', () => {
    const r = criarRng(5), m = malha(r), c = contorno(r);
    const a = cortarInstancias(m, m.geometry, c)!;
    const copia = a.geo.getAttribute('instanceMatrix') as THREE.BufferAttribute, versao = copia.version;
    expect(versao).toBeGreaterThan(0);
    cortarInstancias(m, m.geometry, c);
    expect(copia.version).toBe(versao);
    m.position.x += 500;
    m.updateMatrixWorld();
    expect(cortarInstancias(m, m.geometry, c)!.n).toBe(0);
    m.position.x -= 500;
    m.updateMatrixWorld();
    expect(cortarInstancias(m, m.geometry, c)!.n).toBe(a.n);
    for (let i = 0; i < N; i++) m.setMatrixAt(i, new THREE.Matrix4());
    m.instanceMatrix.needsUpdate = true;
    // Todas no meio da vista ou nenhuma: em qualquer dos casos a escolha antiga não fica.
    const depois = cortarInstancias(m, m.geometry, c);
    expect(depois === null || depois.n === 0).toBe(true);
  });

  it('a instância a menos de 1 u além da própria esfera ainda vai (a moita cresce na profundidade)', () => {
    const c = novoContorno(), ex = new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3(0, 0, 1);
    contornoDosPontos([-5, 0, -5, 5, 0, -5, 5, 0, 5, -5, 0, 5], 4, ex, ey, 0, 0, 0, c);
    const m = malha(criarRng(1)), raio = m.geometry.boundingSphere!.radius;
    m.position.set(0, 0, 0);
    m.updateMatrixWorld();
    for (let i = 0; i < N; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(5 + raio + (i < 100 ? 0.9 : 1.1), 0, 0));
    expect(cortarInstancias(m, m.geometry, c)!.n).toBe(100);
  });

  it('a malha descartada solta a cópia dela', () => {
    const r = criarRng(5), m = malha(r), geo = cortarInstancias(m, m.geometry, contorno(r))!.geo;
    let solta = 0;
    geo.addEventListener('dispose', () => solta++);
    m.dispose();
    expect(solta).toBe(1);
  });

  it('malha pequena, sem esfera ou com atributo de outro tamanho vai inteira', () => {
    const r = criarRng(2), c = contorno(r), m = malha(r);
    m.count = 1;
    expect(cortarInstancias(m, m.geometry, c)).toBeNull();
    m.count = N;
    const sem = m.geometry.clone();
    sem.boundingSphere = null;
    expect(cortarInstancias(m, sem, c)).toBeNull();
    const outra = m.geometry.clone();
    outra.setAttribute('aCurta', new THREE.InstancedBufferAttribute(new Float32Array(3), 1));
    expect(cortarInstancias(m, outra, c)).toBeNull();
  });
});

describe('o contorno no vértice da copa', () => {
  /** A conta do `CORTE_NO_VERTICE`: o centro nos eixos da câmera da sombra. */
  const foraNoVertice = (x: number, y: number, raio: number): boolean => {
    const u = uContornoSombra.value;
    for (let i = 0; i < 6; i++) if (u[i * 3] * x + u[i * 3 + 1] * y + u[i * 3 + 2] + raio < 0) return true;
    return false;
  };

  it('responde como foraDoContorno, também longe da origem do mundo', () => {
    const r = criarRng(21);
    let fora = 0, dentro = 0;
    for (let caso = 0; caso < 40; caso++) {
      const [ex, ey] = luz(r), c = novoContorno(), longe = new THREE.Vector3((r() - 0.5) * 4000, 0, (r() - 0.5) * 4000);
      const v = nuvem(r, 8, 24).map((x, i) => x + longe.getComponent(i % 3)), pos = longe.clone().add(new THREE.Vector3(3, 40, -7));
      contornoDosPontos(v, 8, ex, ey, 0.1, 0.1, 1, c);
      levarContornoAoVertice(c, ex, ey, pos);
      for (let k = 0; k < 100; k++) {
        const q = new THREE.Vector3(...(nuvem(r, 1, 60) as [number, number, number])).add(longe), raio = r() * 2, d = q.clone().sub(pos);
        const x = d.dot(ex), y = d.dot(ey), espera = foraDoContorno(c, q, raio);
        // A menos de um milésimo da borda o f32 pode decidir diferente: a folga do corte cobre.
        if (foraDoContorno(c, q, raio + 1e-3) !== foraDoContorno(c, q, raio - 1e-3)) continue;
        expect(foraNoVertice(x, y, raio)).toBe(espera);
        if (espera) fora++; else dentro++;
      }
    }
    expect(Math.min(fora, dentro)).toBeGreaterThan(200);
  });

  it('sem contorno, nada sai, mesmo depois de um passe com ele', () => {
    const [ex, ey] = luz(criarRng(4)), c = novoContorno();
    contornoDosPontos(nuvem(criarRng(5), 8), 8, ex, ey, 0, 0, 0, c);
    levarContornoAoVertice(c, ex, ey, new THREE.Vector3());
    expect(foraNoVertice(1e4, 1e4, 1)).toBe(true);
    levarContornoAoVertice(null, ex, ey, new THREE.Vector3());
    for (const q of [[1e4, 1e4], [-1e4, 0], [0, -1e4]]) expect(foraNoVertice(q[0], q[1], 0)).toBe(false);
  });
});
