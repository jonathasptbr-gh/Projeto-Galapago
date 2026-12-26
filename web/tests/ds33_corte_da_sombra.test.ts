import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { simplificarCopaDaSombra } from '../src/copa_sombra_simples';
import { maiorBillboard } from '../src/copa_t3_view';
import { FOLGA_ESFERA_CURVADA, esferaDaArvore, registrarEsferaReta } from '../src/esfera_curvada';
import { limiarDoNivel, nivelDaQueda, registrarQueda, semCaidos, tirarFolhaCaida } from '../src/folha_caida';
import { curvarPonto } from '../src/sim/curva_arvore';
import { Rng } from '../src/sim/rng';
import { FOLGA_ARVORE, contornoDosPontos, cortarInstancias, fecharDepoisDaVista, novoContorno, type Contorno } from '../src/sombra_contorno';
import { criarEsmaecer, marcarEsmaecivel } from '../src/sombra_esmaecer';
import { cortarPorDentro, fatiar } from '../src/sombra_faixa';
import { lerT3 } from './apoio/flora';

// DS33: o que sai do passe de sombra (e da tela) sem mudar a imagem.

describe('a folha caída fora do índice', () => {
  const N = 200;
  /** Uma copa indexada de `N` cartões, cada um com o seu sorteio, em árvores com estas escalas. */
  function copa(escalas: number[], curva = true): { gemea: THREE.BufferGeometry; malha: THREE.InstancedMesh; w: number[] } {
    const g = new Rng(5), w = Array.from({ length: N }, () => g.next()), aT3 = new Float32Array(N * 12);
    w.forEach((x, c) => { for (let k = 0; k < 3; k++) aT3[(c * 3 + k) * 4 + 3] = x; });
    const gemea = new THREE.BufferGeometry();
    gemea.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 9), 3));
    gemea.setAttribute('aT3', new THREE.BufferAttribute(aT3, 4));
    if (curva) gemea.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array(escalas.length * 4), 4));
    gemea.setIndex(new THREE.BufferAttribute(Uint16Array.from({ length: N * 3 }, (_, i) => i), 1));
    const malha = new THREE.InstancedMesh(gemea, new THREE.MeshBasicMaterial(), escalas.length);
    escalas.forEach((s, i) => malha.setMatrixAt(i, new THREE.Matrix4().makeScale(s, s, s)));
    return { gemea, malha, w };
  }
  const material = (queda: number, retem = 0): { mat: THREE.Material; u: { uQuedaT3: { value: number }; uRetem: { value: THREE.Vector2 } } } => {
    const mat = new THREE.MeshDepthMaterial(), u = { uQuedaT3: { value: queda }, uRetem: { value: new THREE.Vector2(retem, 1) } };
    registrarQueda(mat, u);
    return { mat, u };
  };
  const cartoes = (g: THREE.BufferGeometry): number[] => Array.from(g.index!.array).filter((_, i) => i % 3 === 0).map((v) => v / 3);

  it('só sai o cartão que caiu com qualquer hash da árvore, e quase todo ele sai', () => {
    for (const queda of [0, 0.2, 0.25, 0.3, 0.55, 0.83, 1]) {
      const limiar = limiarDoNivel(nivelDaQueda(queda));
      // O sorteio do shader: mix(w, hash, 0,25) < queda, com o pior hash.
      expect(limiar * 0.75 + 0.25).toBeLessThan(Math.max(queda, 0.25));
      if (queda > 0.25) expect(limiar).toBeGreaterThan((queda - 0.25) / 0.75 - 0.02);
    }
    // Um vértice que fica segura o triângulo; a ordem é a de antes.
    const w = [0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0.9, 0.9, 0.9];
    expect(Array.from(semCaidos(Uint16Array.from([9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8]), (v) => w[v], 0.4))).toEqual([9, 10, 11, 3, 4, 5]);
  });

  it('a gêmea fica com os que não caíram, na ordem; sem queda volta o índice inteiro', () => {
    const { gemea, malha, w } = copa([1, 1.2]), inteiro = gemea.index, { mat, u } = material(0.83);
    expect(tirarFolhaCaida(gemea, malha, mat)).toBe(true);
    const ficam = cartoes(gemea), certo = (0.83 - 0.25) / 0.75;
    expect(ficam).toEqual([...ficam].sort((a, b) => a - b));
    w.forEach((x, c) => {
      if (x >= certo) expect(ficam).toContain(c);
      if (x < certo - 0.02) expect(ficam).not.toContain(c);
    });
    const cortado = gemea.index;
    tirarFolhaCaida(gemea, malha, mat);
    expect(gemea.index).toBe(cortado);
    u.uQuedaT3.value = 0.2;
    expect(tirarFolhaCaida(gemea, malha, mat)).toBe(true);
    expect(gemea.index).toBe(inteiro);
  });

  it('a árvore nova da malha segura a folha dela, e a geometria dividida conta a retenção inteira', () => {
    const { mat } = material(0.9, 0.5), conta = (escalas: number[], curva = true): number => {
      const { gemea, malha } = copa(escalas, curva);
      tirarFolhaCaida(gemea, malha, mat);
      return cartoes(gemea).length;
    };
    const adulta = conta([1.5]), nova = conta([1.5, 0.05]);
    expect(nova).toBeGreaterThan(adulta);
    // A que mais segura: 0,9 × 0,5.
    const { gemea, malha, w } = copa([1.5, 0.05]);
    tirarFolhaCaida(gemea, malha, mat);
    const ficam = cartoes(gemea);
    w.forEach((x, c) => { if (x >= (0.45 - 0.25) / 0.75) expect(ficam).toContain(c); });
    expect(conta([1.5], false)).toBe(nova);
    // A matriz que muda (o fogo, a janela nova) refaz a conta.
    malha.setMatrixAt(1, new THREE.Matrix4().makeScale(1.5, 1.5, 1.5));
    malha.instanceMatrix.needsUpdate = true;
    tirarFolhaCaida(gemea, malha, mat);
    expect(cartoes(gemea)).toHaveLength(adulta);
  });

  it('copa toda caída: falso; material sem queda ou malha solta: nada muda', () => {
    const { gemea, malha, w } = copa([1]), inteiro = gemea.index;
    expect(tirarFolhaCaida(gemea, malha, new THREE.MeshDepthMaterial())).toBe(true);
    expect(tirarFolhaCaida(gemea, new THREE.Mesh(gemea), material(1).mat)).toBe(true);
    expect(gemea.index).toBe(inteiro);
    const a = gemea.attributes.aT3 as THREE.BufferAttribute;
    w.forEach((x, c) => { for (let k = 0; k < 3; k++) a.setW(c * 3 + k, x * 0.9); });
    expect(tirarFolhaCaida(gemea, malha, material(1).mat)).toBe(false);
  });

  it('na sombra que esmaece, a mesma queda; sem queda registrada, o índice inteiro', () => {
    const { gemea, malha } = copa([1]), inteiro = gemea.index, { mat, u } = material(0.83);
    const prof = new THREE.MeshDepthMaterial(), raiz = new THREE.Group(), esmaecer = criarEsmaecer();
    registrarQueda(prof, u);
    malha.customDepthMaterial = prof;
    malha.castShadow = true;
    marcarEsmaecivel(malha);
    raiz.add(malha);
    tirarFolhaCaida(gemea, malha, mat);
    const outono = cartoes(gemea);
    esmaecer.entrar([raiz], 0);
    const variante = malha.customDepthMaterial!;
    expect(variante).not.toBe(prof);
    tirarFolhaCaida(gemea, malha, variante);
    expect(cartoes(gemea)).toEqual(outono);
    // A folha voltou com o chunk guardado.
    u.uQuedaT3.value = 0;
    tirarFolhaCaida(gemea, malha, variante);
    expect(gemea.index).toBe(inteiro);
    esmaecer.concluir();
    u.uQuedaT3.value = 0.83;
    tirarFolhaCaida(gemea, malha, mat);
    expect(gemea.index).not.toBe(inteiro);
    tirarFolhaCaida(gemea, malha, new THREE.MeshDepthMaterial());
    expect(gemea.index).toBe(inteiro);
  });

  it('na tela, a copa nua some do desenho com os filhos e volta no fim', async () => {
    const { ligarIndexadaNaTela } = await import('../src/sombra_indexada');
    const { mat } = material(1), solta = new THREE.BoxGeometry().toNonIndexed(), n = solta.attributes.position.count;
    solta.setAttribute('aT3', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    solta.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
    const nua = new THREE.InstancedMesh(solta, mat, 1), cena = new THREE.Scene(), cam = new THREE.OrthographicCamera();
    nua.setMatrixAt(0, new THREE.Matrix4());
    nua.name = 'flora:Folhas_Teste_0';
    cena.add(nua);
    const programa = { getAttributes: () => ({ position: 0, aT3: 1 }) };
    const renderer = { properties: { get: () => ({ programs: new Map([[1, programa]]) }) } } as unknown as THREE.WebGLRenderer;
    ligarIndexadaNaTela(renderer, cena, () => cam, () => true);
    cena.onBeforeRender(renderer, cena, cam, null as never, null as never, null as never);
    expect(nua.visible).toBe(false);
    cena.onAfterRender(renderer, cena, cam, null as never, null as never, null as never);
    expect(nua.visible).toBe(true);
    expect(nua.geometry).toBe(solta);
  });
});

describe('a esfera de cada árvore curvada', () => {
  it('cobre todo ponto da malha na árvore curvada, e é menor que a do chunk', () => {
    const g = new Rng(8), reta = new THREE.Sphere(new THREE.Vector3(0.3, 4, -0.2), 3), esfera = reta.clone();
    esfera.radius *= FOLGA_ESFERA_CURVADA;
    registrarEsferaReta(esfera, reta);
    const n = 40, curvas = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = g.next() * 7;
      curvas.set([Math.cos(a), Math.sin(a), i % 4 === 0 ? 0 : g.next() * 0.22, (i % 2 === 0 ? 1 : -1) * (2 + g.next() * 4)], i * 4);
    }
    const geo = new THREE.BufferGeometry(), e = new THREE.Sphere(), p = new THREE.Vector3();
    geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(curvas, 4));
    for (let i = 0; i < n; i++) {
      expect(esferaDaArvore(geo, esfera, i, e)).toBe(true);
      expect(e.radius).toBeLessThan(esfera.radius);
      const [dx, dz, angulo, comprimento] = curvas.subarray(i * 4, i * 4 + 4);
      if (angulo === 0) expect(e.equals(reta)).toBe(true);
      for (let k = 0; k < 300; k++) {
        p.set(g.next() - 0.5, g.next() - 0.5, g.next() - 0.5).setLength(reta.radius).add(reta.center);
        p.fromArray(curvarPonto([p.x, p.y, p.z], { dx, dz, angulo, comprimento }));
        expect(p.distanceTo(e.center)).toBeLessThan(e.radius + 1e-4);
      }
    }
    // Sem a reta registrada: a da geometria.
    const outra = new THREE.Sphere(new THREE.Vector3(1, 2, 3), 4);
    expect(esferaDaArvore(geo, outra, 0, e)).toBe(false);
    expect(e.equals(outra)).toBe(true);
    registrarEsferaReta(esfera, null);
    expect(esferaDaArvore(geo, esfera, 1, e)).toBe(false);
  });

  it('a copa simples da sombra cabe na esfera da copa, com a folga da árvore', () => {
    const { meshes, contornos } = lerT3();
    for (const [nome, m] of Object.entries(meshes)) {
      const s = simplificarCopaDaSombra(m, contornos);
      if (s === null) continue;
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(m.v, 3));
      geo.computeBoundingSphere();
      const e = geo.boundingSphere!, raio = e.radius + maiorBillboard(m) * 0.75;
      let longe = 0;
      for (let i = 0; i < s.c.length; i++) {
        const canto = Math.hypot(s.b[i * 4], s.b[i * 4 + 1]) * s.b[i * 4 + 2];
        longe = Math.max(longe, Math.hypot(s.v[i * 3] - e.center.x, s.v[i * 3 + 1] - e.center.y, s.v[i * 3 + 2] - e.center.z) + canto);
      }
      expect(longe, nome).toBeLessThan(raio + FOLGA_ARVORE);
    }
  });

  it('o contorno corta a árvore pela esfera dela, sem a folga da moita', () => {
    const c = quadrado(5), geo = new THREE.SphereGeometry(1, 16, 16);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.8);
    geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array(12), 4));
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3);
    [0, 5.9, 6.2].forEach((x, i) => m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0)));
    expect(cortarInstancias(m, geo, c)).toBeNull();
    const outra = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), 3);
    outra.instanceMatrix.copy(m.instanceMatrix);
    registrarEsferaReta(geo.boundingSphere, new THREE.Sphere(new THREE.Vector3(), 1));
    expect(cortarInstancias(outra, geo, c)!.n).toBe(2);
  });
});

/** O contorno de um quadrado de meio lado `r` visto de cima. */
function quadrado(r: number): Contorno {
  const c = novoContorno();
  contornoDosPontos([-r, 0, -r, r, 0, -r, r, 0, r, -r, 0, r], 4, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 0, 0, 0, c);
  return c;
}

describe('a malha junta cortada por dentro', () => {
  const N = 400;
  function moitas(semente: number, nome = 'sombra-moita-beira'): THREE.Mesh {
    const g = new Rng(semente), pos = new Float32Array(N * 12), indice = new Uint16Array(N * 6);
    for (let q = 0; q < N; q++) {
      const x = g.next() * 40 - 20, z = g.next() * 40 - 20;
      pos.set([x - 0.5, 0, z, x + 0.5, 0, z, x + 0.5, 1, z, x - 0.5, 1, z], q * 12);
      indice.set([0, 1, 2, 0, 2, 3].map((v) => v + q * 4), q * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(indice, 1));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    m.name = nome;
    m.updateMatrixWorld();
    return m;
  }
  const tris = (g: THREE.BufferGeometry, inicio = 0, n = g.index!.count): string[] =>
    Array.from({ length: n / 3 }, (_, t) => Array.from(g.index!.array.slice(inicio + t * 3, inicio + t * 3 + 3)).join());
  /** Os triângulos com algum canto dentro do quadrado `r` (no mundo). */
  const dentro = (m: THREE.Mesh, r: number): string[] => tris(m.geometry).filter((t) => t.split(',').some((v) => {
    const p = new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, Number(v)).applyMatrix4(m.matrixWorld);
    return Math.abs(p.x) <= r && Math.abs(p.z) <= r;
  }));

  it('as fatias têm os mesmos triângulos, em ordem do eixo', () => {
    const { geometry: g } = moitas(1), pos = g.attributes.position.array;
    for (const eixo of [0, 2] as const) {
      const { indice, inicios } = fatiar(g.index!.array, pos, eixo);
      const nova = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(indice, 1));
      expect(tris(nova).sort()).toEqual(tris(g).sort());
      expect([inicios[0], inicios.at(-1)]).toEqual([0, N * 6]);
      const meio = (f: number): number[] => Array.from({ length: (inicios[f + 1] - inicios[f]) / 3 }, (_, t) =>
        [0, 1, 2].reduce((s, k) => s + pos[indice[inicios[f] + t * 3 + k] * 3 + eixo], 0));
      for (let f = 1; f < inicios.length - 1; f++) expect(Math.max(...meio(f - 1))).toBeLessThanOrEqual(Math.min(...meio(f)));
    }
    // Todos no mesmo lugar: uma fatia só, sem perder nenhum.
    expect(fatiar([0, 1, 2, 0, 1, 2], new Float32Array(9), 0).indice).toHaveLength(6);
  });

  it('vai todo triângulo que alcança o contorno, com menos dos outros, também com a malha fora da origem', () => {
    for (const nome of ['sombra-moita-beira', 'sombra-junta:0,0|sombra-moita-beira', 'flora:Pedras_da_agua']) {
      const m = moitas(3, nome), c = quadrado(6);
      for (const x of [0, 9]) {
        m.position.set(x, 2, -x);
        m.updateMatrixWorld();
        const r = cortarPorDentro(m, c)!, vao = new Set(tris(r.geo, r.geo.drawRange.start, r.n));
        expect(r.geo.drawRange.count).toBe(r.n);
        for (const t of dentro(m, 6)) expect(vao.has(t)).toBe(true);
        expect(r.n).toBeLessThan(N * 6 * 0.5);
        expect(r.geo.attributes.position).toBe(m.geometry.attributes.position);
      }
      m.position.set(300, 0, 0);
      m.updateMatrixWorld();
      expect(cortarPorDentro(m, c)!.n).toBe(0);
    }
  });

  it('sai também a fatia depois da vista, na luz', () => {
    const m = moitas(4), c = quadrado(60), d = new THREE.Vector3(0.6, -0.8, 0);
    fecharDepoisDaVista(c, [new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2)], Number.NaN, d, new THREE.Vector3(0.8, 0.6, 0), new THREE.Vector3(0, 0, 1), 0, 0, 0);
    const r = cortarPorDentro(m, c)!, vao = new Set(tris(r.geo, r.geo.drawRange.start, r.n)), pos = m.geometry.attributes.position;
    for (const t of tris(m.geometry)) if (t.split(',').some((v) => pos.getX(Number(v)) <= 3)) expect(vao.has(t)).toBe(true);
    expect(r.n).toBeLessThan(N * 6 * 0.75);
  });

  it('tudo dentro, outra malha ou sem índice: a geometria dela', () => {
    expect(cortarPorDentro(moitas(4), quadrado(60))).toBeNull();
    expect(cortarPorDentro(moitas(4, 'terreno_gerado'), quadrado(6))).toBeNull();
    const solta = moitas(4);
    solta.geometry = solta.geometry.toNonIndexed();
    expect(cortarPorDentro(solta, quadrado(6))).toBeNull();
    // O trecho pedido numa malha solta (a etapa de medição que tira a moita da mata) vai como pediu.
    const curta = moitas(4);
    curta.geometry.setDrawRange(0, (N - 1) * 6);
    expect(cortarPorDentro(curta, quadrado(6))).toBeNull();
    curta.geometry.setDrawRange(0, Infinity);
    expect(cortarPorDentro(curta, quadrado(6))).not.toBeNull();
    // Na junta, com um chunk a menos, as fatias ainda cortam; o trecho por chunk menor que o delas fica.
    const junta = moitas(4, 'sombra-junta:0,0|sombra-moita-beira');
    junta.geometry.setDrawRange(0, (N - 1) * 6);
    expect(cortarPorDentro(junta, quadrado(6))).not.toBeNull();
    junta.geometry.setDrawRange(0, 6);
    expect(cortarPorDentro(junta, quadrado(6))).toBeNull();
  });

  it('a posição que muda no lugar muda a caixa; o índice novo refaz; o dispose solta sem apagar os atributos divididos', () => {
    const m = moitas(6), c = quadrado(6), pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const a = cortarPorDentro(m, c)!;
    expect(cortarPorDentro(m, c)!.geo).toBe(a.geo);
    // Um quad de longe vem para o meio: a fatia dele passa a contar.
    const longe = Array.from({ length: N }, (_, q) => q).find((q) => Math.abs(pos.getX(q * 4)) > 15 && Math.abs(pos.getZ(q * 4)) > 15)!;
    for (let k = 0; k < 4; k++) pos.setXYZ(longe * 4 + k, k % 2, 0, k >> 1);
    pos.needsUpdate = true;
    const b = cortarPorDentro(m, c);
    const vao = b === null ? tris(m.geometry) : tris(b.geo, b.geo.drawRange.start, b.n);
    expect(vao).toContain([0, 1, 2].map((v) => v + longe * 4).join());

    m.geometry.setIndex(new THREE.BufferAttribute(m.geometry.index!.array.slice(0, N * 3), 1));
    const d = cortarPorDentro(m, c)!;
    expect(d.geo.index!.count).toBe(N * 3);
    const morreu = vi.fn();
    d.geo.addEventListener('dispose', morreu);
    m.geometry.dispose();
    expect(morreu).toHaveBeenCalledTimes(1);
    expect(d.geo.attributes.position).toBeUndefined();
  });
});
