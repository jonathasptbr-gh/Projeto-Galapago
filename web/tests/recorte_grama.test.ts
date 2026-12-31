import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { criarSistemaGrama, FOLGA_DINAMICA, SOBE_BEIRA, type CamadasGrama } from '../src/grama_view';
import { cortarFloraNaTela } from '../src/recorte_flora';
import { cortarGramaNaTela, estadoRecorteGrama, MARGEM_RECORTE_GRAMA, registrarRecorteGrama } from '../src/recorte_grama';
import { esquecerTrocas, restaurarTrocas } from '../src/recorte_instancias';
import { esbeltezDaBeira, pontosCartao, pontosCerdas, pontosDaBeira, pontosFlor } from '../src/sim/grama_caixas';
import { PASSO_ESTILO } from '../src/sim/grama_estilo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { SOPRO_PONTA_TETO, alturaDoSopro } from '../src/sim/sopro';
import { lerGrama } from '../src/sim/vegetacao';

const CAMADAS = ['cartoes', 'tufos', 'flores', 'beira'] as const;
const lotes = gramaDosChunks([[7, 10], [8, 10], [7, 11], [8, 11], [8, 12], [9, 12]], 42);

function aleatorio(semente: number): () => number {
  let s = semente;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Os chunks do lote numa cena, como o jogo os põe: a grama num grupo por chunk. */
function cenaDeGrama(sementes = lotes) {
  const sis = criarSistemaGrama({}, superficieJson);
  const cena = new THREE.Scene();
  const mundo = new THREE.Group();
  cena.add(mundo);
  const camadas: CamadasGrama = { cartoes: [], tufos: [], flores: [], beira: [] };
  const montados = sementes.map(({ cx, cz, lote }) => {
    const m = sis.malhas(lote, [cx * 16, cz * 16]);
    mundo.add(m.grupo);
    for (const c of CAMADAS) camadas[c].push(...m.camadas[c]);
    return m;
  });
  cena.updateMatrixWorld(true);
  return { sis, cena, mundo, camadas, soltar: () => { esquecerTrocas(); for (const m of montados) m.dispose(); } };
}

/** A câmera do jogo de perto (perspectiva) ou a ortográfica, olhando o ponto do chão. */
function camera(x: number, z: number, perto: boolean, giro = 0, sobe = 0): THREE.Camera {
  const c = perto ? new THREE.PerspectiveCamera(40, 0.45, 0.5, 60) : new THREE.OrthographicCamera(-3.4, 3.4, 7.5, -7.5, 0.1, 200);
  const d = perto ? 11 : 60;
  c.position.set(x + Math.sin(giro) * d * 0.6, d * 0.8 + sobe, z + Math.cos(giro) * d * 0.6);
  c.lookAt(x, 0, z);
  c.updateMatrixWorld();
  return c;
}

const vistaDe = (c: THREE.Camera): THREE.Frustum =>
  new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));

const larg = lerGrama(superficieJson).largura;
const FORMAS = { cartoes: pontosCartao(), tufos: pontosCerdas(larg), flores: pontosFlor() };

/** Os vértices em repouso da instância `i`, no mundo. */
function vertices(nome: (typeof CAMADAS)[number], m: THREE.InstancedMesh, i: number, alto: number, largo: number): THREE.Vector3[] {
  const out = new Float64Array(64 * 3);
  let p: ArrayLike<number> = out, n: number;
  if (nome === 'beira') n = pontosDaBeira(m.instanceColor!.getX(i), m.instanceColor!.getZ(i), esbeltezDaBeira(m.instanceMatrix.array, i), out);
  else { p = FORMAS[nome]; n = p.length / 3; }
  const sx = nome === 'tufos' ? largo : 1, sy = nome === 'cartoes' || nome === 'tufos' ? alto : 1;
  const mat = new THREE.Matrix4().fromArray(m.instanceMatrix.array, i * 16).premultiply(m.matrixWorld);
  return Array.from({ length: n }, (_, k) => new THREE.Vector3(p[k * 3] * sx, p[k * 3 + 1] * sy, p[k * 3 + 2] * sx).applyMatrix4(mat));
}

/** As instâncias que `m` desenha agora (cortada ou não), achadas pela matriz, na ordem. */
function desenhadas(m: THREE.InstancedMesh): number[] {
  const src = m.instanceMatrix.array, n = m.instanceMatrix.count;
  const a = (m.geometry.getAttribute('instanceMatrix') as THREE.InstancedBufferAttribute | undefined)?.array;
  if (!a) return Array.from({ length: m.count }, (_, i) => i);
  const r: number[] = [];
  let i = 0;
  for (let j = 0; j < m.count; j++) {
    const igual = (): boolean => { for (let q = 0; q < 16; q++) if (src[i * 16 + q] !== a[j * 16 + q]) return false; return true; };
    while (i < n && !igual()) i++;
    if (i >= n) expect.fail('a cópia não segue a ordem da original');
    r.push(i++);
  }
  return r;
}

afterEach(() => { (criarSistemaGrama({}, superficieJson).uniforms.uSoproBaixo.value as Float32Array).fill(0); });

describe('recorte da grama por instância na tela', () => {
  it.each([[false, 1, 1], [true, 1, 1], [false, 1.5, 3]])(
    'andando, nenhuma instância com um vértice deslocado na vista some (sopro: %s, altura %s, largura %s)',
    (sopro, alto, largo) => {
      const { sis, cena, camadas, soltar } = cenaDeGrama();
      sis.uniforms.uGramaAltura.value = alto;
      sis.uniforms.uGramaLargura.value = largo;
      if (sopro) (sis.uniforms.uSoproBaixo.value as Float32Array).set([0, 0, 1, 0, 0.2, 2.2, 5.5, 0]);
      const r = aleatorio(7);
      const vistos = { cartoes: 0, tufos: 0, flores: 0, beira: 0 };
      let fora = 0, total = 0;
      for (const perto of [false, true]) {
        for (let q = 0; q < 14; q++) {
          // Passos curtos em laço (a escolha anterior vale), com giro e altura para os dois lados.
          const a = (q / 14) * 2 * Math.PI;
          const cam = camera(126 + Math.sin(a) * 1.3, 174 + Math.cos(a) * 1.3, perto, Math.sin(a * 2) * 0.06, Math.cos(a * 3) * 0.5);
          cortarFloraNaTela(cena, cam);
          const f = vistaDe(cam);
          for (const nome of CAMADAS) {
            for (const m of camadas[nome]) {
              if (!m.intersectsFrustum(f)) continue;
              const fica = new Set(desenhadas(m));
              total += m.instanceMatrix.count;
              fora += m.instanceMatrix.count - fica.size;
              for (let i = 0; i < m.instanceMatrix.count; i++) {
                if (fica.has(i)) continue;
                const a = m.instanceMatrix.array, h = Math.hypot(a[i * 16 + 4], a[i * 16 + 5], a[i * 16 + 6]);
                const d = FOLGA_DINAMICA[nome] + (sopro ? SOPRO_PONTA_TETO * alturaDoSopro(h * (nome === 'flores' ? 1.5 : nome === 'beira' ? 1 : alto)) : 0);
                for (const v of vertices(nome, m, i, alto, largo)) {
                  const s = [r() < 0.5 ? -d : d, r() < 0.5 ? -d : d + (nome === 'beira' ? SOBE_BEIRA : 0), r() < 0.5 ? -d : d];
                  if (f.containsPoint(v.clone().add(new THREE.Vector3(...s)))) expect.fail(`${nome} ${m.name} ${i} sumiu na vista`);
                }
                vistos[nome]++;
              }
            }
          }
        }
      }
      // A prova conferiu instâncias cortadas de verdade, e o corte tira muito.
      expect(vistos.cartoes).toBeGreaterThan(1000);
      expect(vistos.tufos).toBeGreaterThan(100);
      expect(vistos.beira).toBeGreaterThan(0);
      expect(fora / total).toBeGreaterThan(sopro ? 0.15 : 0.25);
      soltar();
    },
  );

  it.each([[1, 1], [6, 1], [1, 12]])(
    'cada camada entrega ao recorte a forma, o estilo e o que sobe: um plano que avança devagar não perde vértice (altura %s, largura %s)',
    (alto, largo) => {
      // O último chunk tem beira de esfera justa: nela, esquecer o que a água sobe aparece.
      const { sis, cena, camadas, soltar } = cenaDeGrama([lotes[0], lotes[5]]);
      sis.uniforms.uGramaAltura.value = alto;
      sis.uniforms.uGramaLargura.value = largo;
      const planos = new Float64Array(24);
      const conferidas = { cartoes: 0, tufos: 0, flores: 0, beira: 0 };
      for (const [nx, ny, nz] of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, -1]]) {
        // Até onde cada instância alcança no sentido do plano, com a folga e o que sobe.
        const alcance = CAMADAS.flatMap((nome) => camadas[nome].map((m) => ({
          nome, m, ate: Array.from({ length: m.instanceMatrix.count }, (_, i) =>
            Math.max(...vertices(nome, m, i, alto, largo).map((v) => nx * v.x + ny * v.y + nz * v.z))
            + FOLGA_DINAMICA[nome] + (nome === 'beira' ? SOBE_BEIRA * Math.max(0, ny) : 0)),
        })));
        const tudo = alcance.flatMap((a) => a.ate);
        const fim = tudo.reduce((a, b) => Math.min(a, b)), ini = tudo.reduce((a, b) => Math.max(a, b));
        // Os outros cinco planos ficam longe. Passo curto: a escolha guardada vale até o fim da margem.
        for (let i = 0; i < 6; i++) planos.set([nx, ny, nz, 1e4], i * 4);
        const passo = Math.max(0.05, (ini - fim) / 160);
        for (let c = ini; c > fim; c -= passo) {
          planos[3] = -c;
          restaurarTrocas();
          cortarGramaNaTela(cena, planos);
          for (const { nome, m, ate } of alcance) {
            if (m.geometry.getAttribute('instanceMatrix') === undefined) continue;
            const fica = new Set(desenhadas(m));
            for (let i = 0; i < ate.length; i++) {
              if (ate[i] < c || fica.has(i)) continue;
              expect.fail(`${nome} ${m.name} ${i} sumiu (plano ${nx},${ny},${nz})`);
            }
            conferidas[nome] += ate.length - fica.size;
          }
        }
      }
      for (const nome of CAMADAS) if (camadas[nome].length > 0) expect(conferidas[nome], nome).toBeGreaterThan(0);
      expect(conferidas.beira).toBeGreaterThan(0);
      soltar();
    },
  );

  it('o pré-passe e a cor desenham a MESMA geometria e contagem; estilo e tom seguem a instância; tudo volta', () => {
    const { cena, camadas, soltar } = cenaDeGrama();
    const antes = new Map([...camadas.cartoes, ...camadas.beira].map((m) => [m, [m.geometry, m.count] as const]));
    cortarFloraNaTela(cena, camera(124, 172, false));
    let cortadas = 0;
    for (const m of camadas.cartoes) {
      const gemea = m.parent!.getObjectByName(`${m.name}:pre`) as THREE.InstancedMesh;
      expect(gemea.geometry).toBe(m.geometry);
      expect(gemea.count).toBe(m.count);
      const [geo0] = antes.get(m)!;
      if (m.geometry === geo0) continue;
      cortadas++;
      expect(m.geometry.getAttribute('position')).toBe(geo0.getAttribute('position'));
      const e0 = geo0.getAttribute('aEstilo').array, e = m.geometry.getAttribute('aEstilo').array;
      desenhadas(m).forEach((i, j) => expect(e.slice(j * PASSO_ESTILO, (j + 1) * PASSO_ESTILO)).toEqual(e0.slice(i * PASSO_ESTILO, (i + 1) * PASSO_ESTILO)));
    }
    expect(cortadas).toBeGreaterThan(2);
    for (const m of camadas.beira) {
      if (m.geometry === antes.get(m)![0]) continue;
      const c = m.geometry.getAttribute('instanceColor').array;
      desenhadas(m).forEach((i, j) => expect(c[j * 3]).toBe(m.instanceColor!.array[i * 3]));
    }
    restaurarTrocas();
    for (const [m, [geo, n]] of antes) {
      expect(m.geometry).toBe(geo);
      expect(m.count).toBe(n);
    }
    for (const m of camadas.cartoes) {
      const gemea = m.parent!.getObjectByName(`${m.name}:pre`) as THREE.InstancedMesh;
      expect(gemea.geometry).toBe(m.geometry);
      expect(gemea.count).toBe(m.count);
    }
    soltar();
  });

  it('a escolha vale até a vista comer a margem: parada, com passo curto e com a origem que pula, nada se refaz', () => {
    const { cena, mundo, camadas, soltar } = cenaDeGrama();
    cortarFloraNaTela(cena, camera(124, 172, false));
    expect(estadoRecorteGrama.testadas).toBeGreaterThan(3);
    const todas = CAMADAS.flatMap((c) => camadas[c]).filter((m) => m.intersectsFrustum(vistaDe(camera(124, 172, false))) && (m.material as THREE.Material).visible);
    expect(estadoRecorteGrama.instancias).toBe(todas.reduce((s, m) => s + m.instanceMatrix.count, 0));
    expect(estadoRecorteGrama.desenhadas).toBe(todas.reduce((s, m) => s + m.count, 0));
    const contagens = camadas.cartoes.map((m) => m.count);
    cortarFloraNaTela(cena, camera(124, 172, false));
    expect([estadoRecorteGrama.testadas, estadoRecorteGrama.subidas]).toEqual([0, 0]);
    cortarFloraNaTela(cena, camera(124 + MARGEM_RECORTE_GRAMA * 0.4, 172, false));
    expect(estadoRecorteGrama.testadas).toBeLessThan(3);
    // O rebase: chunks e câmera pulam juntos.
    cortarFloraNaTela(cena, camera(124, 172, false));
    mundo.position.set(-512, 0, 256);
    cena.updateMatrixWorld(true);
    cortarFloraNaTela(cena, camera(124 - 512, 172 + 256, false));
    expect(estadoRecorteGrama.testadas).toBe(0);
    expect(camadas.cartoes.map((m) => m.count)).toEqual(contagens);
    cortarFloraNaTela(cena, camera(124 - 512 + MARGEM_RECORTE_GRAMA * 3, 172 + 256, false));
    expect(estadoRecorteGrama.testadas).toBeGreaterThan(3);
    soltar();
  });

  it('com zoom, giro e passo para todo lado, a escolha contém a exata e não sobra além da margem; a altura do estilo e o que sobe contam', () => {
    // Uma grade de hastes verticais de 1 u (largura 0): a conta exata cabe em duas pontas.
    // A grade fica a 30 u de altura: na cota 0, um erro no termo de altura dos planos não aparece.
    // O que sobe passa da maior margem (1,4): sem ele, até a escolha recém-feita perderia instância.
    const lado = 40, folga = 0.3, sobe = 1.8, chao = 30, n = lado * lado;
    // A margem sai do `id`, que conta os objetos dos testes de antes: aqui, sempre a média.
    while (new THREE.Object3D().id % 11 !== 4);
    const malha = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), n);
    for (let i = 0; i < n; i++) malha.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i % lado) * 0.5, chao, Math.floor(i / lado) * 0.5));
    let alto = 1;
    const caixa = new THREE.Box3();
    registrarRecorteGrama(malha, {
      gemea: null,
      caixa: () => { caixa.min.set(-folga, chao - folga, -folga); caixa.max.set(20 + folga, chao + alto + folga + sobe, 20 + folga); return caixa; },
      folga: () => folga, sobe, alto: () => alto, largo: () => 1,
      pontos: (_i, out) => { out.set([0, 0, 0, 0, 1, 0]); return 2; },
    });
    const cena = new THREE.Scene();
    cena.add(malha);
    cena.updateMatrixWorld(true);
    let x = 10, z = 10, giro = 0, zoom = 4, refeitas = 0, faltou = 0, sobrou = 0, cortes = 0;
    for (let q = 0; q < 960; q++) {
      // Trechos de 30 quadros, cada um mexendo numa coisa só, para os dois lados.
      const fase = Math.floor(q / 30) % 4, s = Math.floor(q / 120) % 2 ? 1 : -1;
      // No fim, só o zoom anda, com a câmera parada e alta: abrindo, falta para todo lado; fechando, sobra.
      const soZoom = q >= 900;
      if (soZoom) zoom = 2 + (q < 930 ? q - 899 : 959 - q) * (5 / 30);
      else if (fase === 0) zoom = Math.min(7, Math.max(2, zoom + s * 0.1));
      else if (fase === 1) giro += s * 0.03;
      else if (fase === 2) x = Math.min(16, Math.max(4, x + s * 0.12));
      else z = Math.min(16, Math.max(4, z + s * 0.12));
      if (q % 150 === 149) alto = alto === 1 ? 2.5 : 1;
      const cam = new THREE.OrthographicCamera(-zoom * 0.5, zoom * 0.5, zoom, -zoom, 0.1, 100);
      // A inclinação muda o tempo todo, devagar.
      cam.position.set(x + Math.sin(giro) * 20, chao + 22 + 16 * (soZoom ? 1 : Math.sin(q / 25)), z + Math.cos(giro) * 20);
      cam.lookAt(x, chao, z);
      cam.updateMatrixWorld();
      cortarFloraNaTela(cena, cam);
      refeitas += estadoRecorteGrama.testadas;
      const fica = new Set(desenhadas(malha));
      if (fica.size < n) cortes++;
      const planos = vistaDe(cam).planes;
      for (let i = 0; i < n; i++) {
        const px = (i % lado) * 0.5, pz = Math.floor(i / lado) * 0.5;
        // O quanto a haste, com a folga por eixo e o que sobe, passa para dentro do pior plano.
        let pior = Infinity;
        for (const p of planos) {
          const { x: a, y: b, z: c } = p.normal;
          pior = Math.min(pior, a * px + b * chao + c * pz + p.constant + Math.max(0, b * alto) + folga * (Math.abs(a) + Math.abs(b) + Math.abs(c)) + sobe * Math.max(0, b));
        }
        if (pior >= 0 && !fica.has(i)) faltou++;
        // A esfera da haste alcança até `alto` a mais que ela; a margem, no máximo o dobro de 1,4.
        if (pior < -(alto + 2 * 1.4 * MARGEM_RECORTE_GRAMA) && fica.has(i)) sobrou++;
      }
    }
    expect(cortes).toBe(960);
    expect(faltou).toBe(0);
    expect(sobrou).toBe(0);
    // Escolhe de novo de vez em quando, não a cada quadro.
    expect(refeitas).toBeGreaterThan(20);
    expect(refeitas).toBeLessThan(380);
    malha.dispose();
  });

  it('câmera parada, nenhuma malha se compara de novo; o que muda sem ela andar é percebido', () => {
    const { sis, cena, mundo, camadas, soltar } = cenaDeGrama();
    const cam = camera(124, 172, false), todas = CAMADAS.flatMap((c) => camadas[c]);
    const foto = (): string => todas.map((m) => (m.geometry.getAttribute('instanceMatrix') ? desenhadas(m).join() : 'inteira')).join('|');
    const quadro = (): { foto: string; comparadas: number } => { cortarFloraNaTela(cena, cam); return { foto: foto(), comparadas: estadoRecorteGrama.comparadas }; };
    const antes = quadro();
    expect(antes.comparadas).toBeGreaterThan(10);
    expect(antes.foto).toMatch(/\d,\d/);
    expect(quadro()).toEqual({ foto: antes.foto, comparadas: 0 });
    const u = sis.uniforms, alto = u.uGramaAltura.value as number, m = todas.find((x) => x.geometry.getAttribute('instanceMatrix') && x.count > 2)!;
    restaurarTrocas();
    // O chunk anda e a câmera não; a altura do estilo muda a caixa; uma instância vai para longe.
    const mudancas: [string, () => void, () => void][] = [
      ['chunk', () => { mundo.position.x = 3; cena.updateMatrixWorld(true); }, () => { mundo.position.x = 0; cena.updateMatrixWorld(true); }],
      ['chunk em z', () => { mundo.position.z = 3; cena.updateMatrixWorld(true); }, () => { mundo.position.z = 0; cena.updateMatrixWorld(true); }],
      ['chunk em y', () => { mundo.position.y = 0.5; cena.updateMatrixWorld(true); }, () => { mundo.position.y = 0; cena.updateMatrixWorld(true); }],
      // O sopro do pulo só muda a caixa e a folga: nem a malha nem a forma dizem que algo mudou.
      ['sopro', () => { (u.uSoproBaixo.value as Float32Array).set([0, 0, 1, 0, 0.2, 2.2, 5.5, 0]); }, () => { (u.uSoproBaixo.value as Float32Array).fill(0); }],
      ['altura', () => { u.uGramaAltura.value = alto * 3; }, () => { u.uGramaAltura.value = alto; }],
    ];
    for (const [nome, faz, desfaz] of mudancas) {
      faz();
      expect(quadro().comparadas, nome).toBeGreaterThan(10);
      expect(quadro().comparadas, nome).toBe(0);
      restaurarTrocas();
      desfaz();
      expect(quadro().comparadas, nome).toBeGreaterThan(10);
      expect(quadro().comparadas, nome).toBe(0);
      restaurarTrocas();
    }
    cortarFloraNaTela(cena, cam);
    const fica = desenhadas(m)[0], n = m.count;
    restaurarTrocas();
    m.instanceMatrix.array[fica * 16 + 12] += 1e4;
    m.instanceMatrix.needsUpdate = true;
    expect(quadro().comparadas).toBe(1);
    expect(m.count).toBe(n - 1);
    expect(desenhadas(m)).not.toContain(fica);
    soltar();
  });

  it('trocar o buffer da malha (as variantes do estudo) refaz a escolha; o descarte tira a malha do registro', () => {
    const { cena, camadas, soltar } = cenaDeGrama();
    const cam = camera(124, 172, false);
    cortarFloraNaTela(cena, cam);
    const m = camadas.cartoes.find((c) => c.geometry.name.endsWith('recorte-tela') && c.count > 0)!;
    restaurarTrocas();
    const original = m.instanceMatrix;
    // Todas as instâncias no lugar da primeira que ficou: ou ficam todas, ou nenhuma.
    const novo = original.clone() as THREE.InstancedBufferAttribute;
    for (let i = 1; i < novo.count; i++) (novo.array as Float32Array).copyWithin(i * 16, 0, 16);
    m.instanceMatrix = novo;
    cortarFloraNaTela(cena, cam);
    expect([0, novo.count]).toContain(m.count);
    restaurarTrocas();
    m.instanceMatrix = original;
    const n = estadoRecorteGrama.malhas;
    m.dispose();
    cortarFloraNaTela(cena, cam);
    expect(estadoRecorteGrama.malhas).toBe(n - 1);
    expect(m.geometry.name.endsWith('recorte-tela')).toBe(false);
    soltar();
  });
});
