import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { definirBlocosDaSombra, definirSombraSoDaTela, ligarSombraSoDaTela } from '../src/sombra_tela';
import { chaveDoBloco, criarBlocosDaSombra, triangulosDe, usarBloco, type GerenteBlocosSombra } from '../src/sombra_blocos';
import { ORCAMENTO } from '../src/sim/ritmo_quadros';
import { esferaRetaDe, registrarEsferaReta } from '../src/esfera_curvada';
import { OTIM } from '../src/otim';
import { criarEsmaecer, marcarEsmaecivel } from '../src/sombra_esmaecer';

/** L3.3: a sombra da flora por bloco de 2×2 chunks (malhas só de sombra). */

const CHUNK = 16;

function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** O que o passe desenharia (emula o `renderObject` do three): uma linha por instância. */
interface Desenho {
  chamadas: number;
  nomes: string[];
  instancias: string[];
}

/** Identidade estável de um objeto (atributo, índice) para a linha da instância. */
const ids = new WeakMap<object, number>();
let proximoId = 0;
function idDe(o: object | null): number {
  if (o === null) return -1;
  let n = ids.get(o);
  if (n === undefined) ids.set(o, (n = proximoId++));
  return n;
}

/**
 * Tudo o que entra na conta do vértice de profundidade de uma instância: o
 * material e o de profundidade, a presença da cor (variante do programa), os
 * atributos da forma (por identidade) e o índice, a matriz e a cor da
 * instância, o `aCurva` e a matriz de mundo da malha.
 */
function instanciasDe(o: THREE.InstancedMesh): string[] {
  const out: string[] = [];
  const geo = o.geometry;
  const forma = Object.keys(geo.attributes)
    .filter((n) => !(geo.attributes[n] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute)
    .sort()
    .map((n) => `${n}:${idDe(geo.attributes[n])}`)
    .join(',') + `|i${idDe(geo.index)}`;
  const mat = o.material as THREE.Material;
  const prof = o.customDepthMaterial?.uuid ?? 'interno';
  for (let i = 0; i < o.count; i++) {
    const m = Array.from(o.instanceMatrix.array.subarray(i * 16, i * 16 + 16)).join(',');
    const c = o.instanceColor ? Array.from(o.instanceColor.array.subarray(i * 3, i * 3 + 3)).join(',') : '-';
    const curva = geo.attributes.aCurva ? Array.from(geo.attributes.aCurva.array.subarray(i * 4, i * 4 + 4)).join(',') : '-';
    out.push(`${mat.uuid}|${prof}|${o.instanceColor ? 'cor' : 'semcor'}|${forma}|${m}|${c}|${curva}|${o.matrixWorld.elements.join(',')}`);
  }
  return out;
}

function renderer(desenho: Desenho): THREE.WebGLRenderer {
  const visitar = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const m = o as THREE.InstancedMesh;
    if (m.isMesh && m.castShadow) {
      desenho.chamadas++;
      desenho.nomes.push(m.name);
      if (m.isInstancedMesh) desenho.instancias.push(...instanciasDe(m));
    }
    for (const f of o.children) visitar(f);
  };
  return {
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      needsUpdate: false,
      render: (_l: THREE.Light[], cena: THREE.Scene) => {
        desenho.chamadas = 0;
        desenho.nomes.length = 0;
        desenho.instancias.length = 0;
        visitar(cena);
      },
    },
    state: { buffers: { color: { setMask: () => undefined } } },
    getContext: () => ({ FRAMEBUFFER: 0, invalidateFramebuffer: () => undefined }),
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
  } as unknown as THREE.WebGLRenderer;
}

interface Janela {
  cena: THREE.Scene;
  chunks: THREE.Group;
  gerente: GerenteBlocosSombra;
  sol: THREE.DirectionalLight;
  desenho: Desenho;
  r: THREE.WebGLRenderer;
  base: { planta: THREE.BufferGeometry; tronco: THREE.BufferGeometry };
  mats: { planta: THREE.Material; tronco: THREE.Material; sombraTronco: THREE.MeshDepthMaterial };
  chunk(cx: number, cz: number, semente: number, arvores?: number): THREE.Group;
  passe(cam: THREE.Camera): Desenho;
}

/** Envolta da árvore (como `flora_detalhada.envolver`): os atributos da base e o `aCurva` por instância. */
function envolta(base: THREE.BufferGeometry, n: number, r: () => number): THREE.BufferGeometry {
  const e = new THREE.BufferGeometry();
  for (const nome of Object.keys(base.attributes)) e.setAttribute(nome, base.attributes[nome]);
  e.setIndex(base.index);
  const curvas = new Float32Array(n * 4);
  for (let i = 0; i < curvas.length; i++) curvas[i] = r();
  e.setAttribute('aCurva', new THREE.InstancedBufferAttribute(curvas, 4));
  return e;
}

interface OpcoesJanela {
  lado?: number;
  trisPorChamada?: number;
  /** Sem valor: sem limite (tudo montado no passe). */
  orcamentoMs?: number;
  agora?: () => number;
}

function janela(opcoes: OpcoesJanela = {}): Janela {
  const lado = opcoes.lado ?? 4;
  const cena = new THREE.Scene();
  const chunks = new THREE.Group();
  cena.add(chunks);
  const gerente = criarBlocosDaSombra({
    orcamentoMs: opcoes.orcamentoMs ?? Infinity,
    ...(opcoes.trisPorChamada !== undefined ? { trisPorChamada: opcoes.trisPorChamada } : {}),
    ...(opcoes.agora !== undefined ? { agora: opcoes.agora } : {}),
  });
  cena.add(gerente.grupo);
  definirBlocosDaSombra(gerente);
  const base = {
    planta: new THREE.BoxGeometry(1, 1, 1),
    tronco: new THREE.CylinderGeometry(0.3, 0.3, 6).translate(0, 3, 0),
  };
  base.planta.computeBoundingSphere();
  base.tronco.computeBoundingSphere();
  const mats = {
    planta: new THREE.MeshLambertMaterial(),
    tronco: new THREE.MeshLambertMaterial(),
    sombraTronco: new THREE.MeshDepthMaterial(),
  };
  const m = new THREE.Matrix4();
  const cor = new THREE.Color();
  const chunk = (cx: number, cz: number, semente: number, arvores = 2): THREE.Group => {
    const r = sorteio(semente);
    const g = new THREE.Group();
    g.name = `chunk:${cx},${cz}`;
    g.userData.blocoSombra = chaveDoBloco(cx, cz);
    const flora = new THREE.Group();
    flora.name = 'flora_detalhada';
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const planta = new THREE.InstancedMesh(base.planta, mats.planta, 3);
    planta.name = 'flora:Samambaia';
    planta.userData = { malha: 'Samambaia', tipo: 'samambaia' };
    const tronco = new THREE.InstancedMesh(envolta(base.tronco, arvores, r), mats.tronco, arvores);
    tronco.name = 'flora:Tronco';
    tronco.userData = { malha: 'Tronco', tipo: 'tronco' };
    tronco.customDepthMaterial = mats.sombraTronco;
    for (const inst of [planta, tronco]) {
      for (let i = 0; i < inst.count; i++) {
        inst.setMatrixAt(i, m.makeTranslation(x0 + r() * CHUNK, r(), z0 + r() * CHUNK).scale(new THREE.Vector3(1 + r(), 1 + r(), 1 + r())));
        inst.setColorAt(i, cor.setRGB(r(), r(), r()));
      }
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      flora.add(inst);
    }
    g.add(flora);
    // Fora da flora (não entra em bloco): uma malha instanciada que projeta sombra.
    const poi = new THREE.InstancedMesh(base.planta, mats.planta, 1);
    poi.name = 'solta';
    poi.setMatrixAt(0, m.makeTranslation(x0 + 8, 0, z0 + 8));
    poi.castShadow = true;
    poi.computeBoundingSphere();
    g.add(poi);
    return g;
  };
  for (let i = 0; i < lado; i++) for (let j = 0; j < lado; j++) chunks.add(chunk(i, j, 100 + i * 10 + j));
  cena.updateMatrixWorld(true);
  const desenho: Desenho = { chamadas: 0, nomes: [], instancias: [] };
  const r = renderer(desenho);
  ligarSombraSoDaTela(r, { leitorDoMapa: () => true });
  const sol = new THREE.DirectionalLight(0xffffff, 1);
  sol.castShadow = true;
  sol.shadow.camera.near = 1;
  sol.shadow.camera.far = 180;
  sol.target.position.set(32, 0, 32);
  sol.position.set(32, 0, 32).addScaledVector(new THREE.Vector3(-34, 58, 26).normalize(), 70);
  sol.updateMatrixWorld();
  sol.target.updateMatrixWorld();
  const passe = (cam: THREE.Camera): Desenho => {
    cena.updateMatrixWorld();
    r.shadowMap.render([sol], cena, cam);
    return { chamadas: desenho.chamadas, nomes: [...desenho.nomes], instancias: [...desenho.instancias].sort() };
  };
  return { cena, chunks, gerente, sol, desenho, r, base, mats, chunk, passe };
}

function camera(x: number, z: number, meia: number): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-meia, meia, meia, -meia, 1, 200);
  c.position.set(x, 60, z + 35);
  c.lookAt(x, 0, z);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  return c;
}

/** O mesmo quadro com a chave ligada e desligada. */
function ab(j: Janela, cam: THREE.Camera): { on: Desenho; off: Desenho } {
  OTIM.blocosSombra = true;
  const on = j.passe(cam);
  OTIM.blocosSombra = false;
  const off = j.passe(cam);
  OTIM.blocosSombra = true;
  return { on, off };
}

/** `a` contém `b` (multiconjuntos ordenados). */
function contem(a: string[], b: string[]): boolean {
  const conta = new Map<string, number>();
  for (const x of a) conta.set(x, (conta.get(x) ?? 0) + 1);
  for (const x of b) {
    const n = conta.get(x) ?? 0;
    if (n === 0) return false;
    conta.set(x, n - 1);
  }
  return true;
}

afterEach(() => {
  OTIM.blocosSombra = true;
  definirBlocosDaSombra(null);
  definirSombraSoDaTela(true);
});

describe('blocos de sombra da flora (L3.3)', () => {
  it('regra da troca e chave do bloco', () => {
    expect(usarBloco(1, 0)).toBe(false);
    expect(usarBloco(2, 0)).toBe(true);
    expect(usarBloco(2, 2000, 2000)).toBe(true);
    expect(usarBloco(2, 2001, 2000)).toBe(false);
    expect(usarBloco(4, 6000, 2000)).toBe(true);
    expect(chaveDoBloco(0, 1)).toBe('0,0');
    expect(chaveDoBloco(2, 3)).toBe('1,1');
    expect(chaveDoBloco(-1, -2)).toBe('-1,-1');
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 5);
    expect(triangulosDe(m)).toBe(12 * 5);
  });

  it('sem o corte: as mesmas instâncias, com os mesmos dados e materiais, em menos chamadas', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    j.passe(cam); // 1º passe: monta os blocos (depois do passe)
    const { on, off } = ab(j, cam);
    expect(on.instancias).toEqual(off.instancias);
    expect(on.instancias.length).toBe(16 * (3 + 2) + 16);
    // Blocos de 2×2: 16 chunks × 2 espécies + 16 POIs, contra 4 blocos × 2 + 16 POIs.
    expect(off.chamadas).toBe(48);
    expect(on.chamadas).toBe(24);
    expect(on.nomes.filter((n) => n.startsWith('sombra-bloco:1:')).length).toBe(8);
    expect(j.gerente.estado.trocados).toBe(32);
    // Depois do passe tudo volta: os originais projetam, os blocos não, o grupo some.
    for (const g of j.chunks.children) g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) expect(o.castShadow).toBe(true);
    });
    expect(j.gerente.grupo.visible).toBe(false);
    expect(j.gerente.grupo.children.every((b) => !b.castShadow)).toBe(true);
  });

  it('com o corte: o bloco só desenha a mais o que o corte tirou (o de antes do corte)', () => {
    const j = janela();
    const cam = camera(20, 20, 6);
    j.passe(cam);
    const { on, off } = ab(j, cam);
    definirSombraSoDaTela(false);
    const tudo = j.passe(cam).instancias;
    definirSombraSoDaTela(true);
    expect(off.instancias.length).toBeLessThan(tudo.length);
    expect(contem(on.instancias, off.instancias)).toBe(true);
    expect(contem(tudo, on.instancias)).toBe(true);
    expect(on.chamadas).toBeLessThan(off.chamadas);
  });

  it('com o corte e sem pagar triângulo a mais (peso 0): exatamente as instâncias de antes', () => {
    const j = janela({ trisPorChamada: 0 });
    const cam = camera(20, 20, 6);
    j.passe(cam);
    const { on, off } = ab(j, cam);
    expect(on.instancias).toEqual(off.instancias);
    expect(j.gerente.estado.trisAMais).toBe(0);
  });

  it('com o corte por instância (DS19), o bloco não custa triângulo a mais, e a esfera dele cobre a de cada original', () => {
    const j = janela({ trisPorChamada: 0 }), cam = camera(20, 20, 9);
    j.passe(cam);
    j.passe(cam);
    const sem = j.gerente.estado.ligados;
    const ativar = j.gerente.ativar;
    j.gerente.ativar = (desligados) => ativar(desligados, true);
    // A árvore curvada tem esfera maior que a da forma.
    const maior = new THREE.Sphere(new THREE.Vector3(1, 3, 0), 9);
    const troncos: THREE.InstancedMesh[] = [];
    j.chunks.traverse((o) => { if (o.name === 'flora:Tronco') troncos.push(o as THREE.InstancedMesh); });
    for (const t of troncos) t.geometry.boundingSphere = maior.clone();
    const reta = new THREE.Sphere(new THREE.Vector3(1, 3, 0), 5);
    for (const t of troncos) registrarEsferaReta(t.geometry.boundingSphere!, reta);
    j.passe(cam);
    expect(j.gerente.estado.ligados).toBeGreaterThan(sem);
    expect(j.gerente.estado.trisAMais).toBe(0);
    const proprios = j.gerente.grupo.children.filter((o) => (o as THREE.InstancedMesh).geometry.attributes.aCurva !== undefined && o.castShadow !== undefined) as THREE.InstancedMesh[];
    expect(proprios.length).toBeGreaterThan(0);
    expect(proprios.some((b) => {
      const e = b.geometry.boundingSphere!;
      return e.center.distanceTo(maior.center) + maior.radius <= e.radius + 1e-6;
    })).toBe(true);
    // DS33: e a da malha reta, se todos os originais a têm.
    const retasDos = (): (THREE.Sphere | undefined)[] => proprios.map((b) => esferaRetaDe(b.geometry.boundingSphere!));
    expect(retasDos().some((e) => e?.equals(reta))).toBe(true);
    // Um original sem ela, dos 2×2 do bloco, basta para o bloco não a ter.
    expect(troncos).toHaveLength(16);
    for (const t of troncos.filter((_, i) => i % 2 === 0 && (i >> 2) % 2 === 0)) registrarEsferaReta(t.geometry.boundingSphere!, null);
    j.passe(cam);
    expect(retasDos().every((e) => !e?.equals(reta))).toBe(true);
  });

  it('cada instância em um bloco só; os bytes são só os dos blocos', () => {
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    const um = janela();
    for (let i = 0; i < 3; i++) um.passe(cam);
    // 16 chunks × (3 + 2) instâncias: cada uma em um bloco só.
    expect(um.gerente.estado.instancias).toBe(80);
    // Bytes só dos blocos: matriz (16) + cor (3) por instância e o aCurva (4) dos troncos.
    expect(um.gerente.estado.bytes).toBe((80 * 19 + 32 * 4) * 4);
    expect(um.gerente.estado.pendentes).toBe(0);
  });

  it('malha de bloco: matriz congelada, sem recorte do three, mesma cor por instância e mesmo material de profundidade', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    j.passe(camera(32, 32, 10));
    const blocos = j.gerente.grupo.children as THREE.InstancedMesh[];
    // 4 de 2×2 por espécie.
    expect(blocos.length).toBe(8);
    for (const b of blocos) {
      expect(b.matrixAutoUpdate).toBe(false);
      expect(b.frustumCulled).toBe(false);
      expect(b.instanceColor).not.toBeNull();
      expect(b.matrixWorld.equals(new THREE.Matrix4())).toBe(true);
    }
    const troncos = blocos.filter((b) => b.name.endsWith('|Tronco'));
    expect(troncos.length).toBe(4);
    for (const b of troncos) {
      // Geometria própria só com o aCurva concatenado; a forma é a da base.
      expect(b.geometry).not.toBe(j.base.tronco);
      expect(b.geometry.attributes.position).toBe(j.base.tronco.attributes.position);
      expect(b.geometry.index).toBe(j.base.tronco.index);
      expect(b.geometry.attributes.aCurva.count).toBe(8);
    }
    for (const b of blocos.filter((x) => x.name.endsWith('|Samambaia'))) expect(b.geometry).toBe(j.base.planta);
    // No passe, o material e o de profundidade são os do original.
    j.passe(camera(32, 32, 10));
    const desenhado = troncos[0];
    expect(desenhado.customDepthMaterial).toBe(j.mats.sombraTronco);
    expect(desenhado.material).toBe(j.mats.tronco);
  });

  it('fogo (instância mexida) e copa nova (atributo trocado) passam para o bloco no mesmo passe', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    j.passe(cam);
    const refeitos = j.gerente.estado.refeitos;
    const tronco = (j.chunks.children[5].children[0].children[1]) as THREE.InstancedMesh;
    expect(tronco.name).toBe('flora:Tronco');
    // Fogo: escala da instância.
    tronco.setMatrixAt(1, new THREE.Matrix4().makeScale(0.2, 0.2, 0.2).setPosition(30, 0, 30));
    tronco.setColorAt(1, new THREE.Color(0.1, 0.1, 0.1));
    tronco.instanceMatrix.needsUpdate = true;
    tronco.instanceColor!.needsUpdate = true;
    // Copa nova: a posição da forma trocada em TODAS as envoltas da malha.
    const nova = new THREE.BufferAttribute(new Float32Array(j.base.tronco.attributes.position.array), 3);
    j.cena.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh && m.name === 'flora:Tronco') m.geometry.setAttribute('position', nova);
    });
    const { on, off } = ab(j, cam);
    expect(on.instancias).toEqual(off.instancias);
    expect(j.gerente.estado.refeitos).toBe(refeitos);
    expect(j.gerente.estado.sincronias).toBeGreaterThan(0);
    const bloco = j.gerente.grupo.children.find((b) => b.name === 'sombra-bloco:1:0,0|Tronco') as THREE.InstancedMesh;
    expect(bloco.geometry.attributes.position).toBe(nova);
  });

  it('chunk que sai, entra ou é refeito por cratera: o passe usa os originais e o bloco é refeito depois', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    j.passe(cam);
    // Cratera no chunk (1,1): o chunk refeito troca o velho (uma árvore a menos).
    const velho = j.chunks.children.find((g) => g.name === 'chunk:1,1')!;
    const novo = j.chunk(1, 1, 999, 1);
    j.chunks.add(novo);
    velho.removeFromParent();
    // E o chunk (3,3) sai da janela.
    j.chunks.children.find((g) => g.name === 'chunk:3,3')!.removeFromParent();
    j.cena.updateMatrixWorld(true);
    const primeiro = ab(j, cam);
    expect(primeiro.on.instancias).toEqual(primeiro.off.instancias);
    // Os blocos dos dois chunks (0,0 e 1,1) não conferem neste passe: os
    // originais vão; os dos outros dois blocos, sim.
    expect(primeiro.on.nomes.filter((n) => n.startsWith('sombra-bloco:')).length).toBe(4);
    // A árvore da cratera não aparece em nenhum dos dois.
    const segundo = ab(j, cam);
    expect(segundo.on.instancias).toEqual(segundo.off.instancias);
    expect(segundo.on.nomes.filter((n) => n.startsWith('sombra-bloco:')).length).toBe(8);
    expect(segundo.on.instancias.length).toBe(15 * 5 - 1 + 15);
  });

  it('esmaecer (AC13): o bloco com um chunk entrando é montado uma vez, espera a transição e volta ao passe', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    for (const g of j.chunks.children) marcarEsmaecivel(g.children[0]);
    // A janela anda: o chunk (0,0) entra ao lado dos três do bloco dele.
    const novo = j.chunks.children.find((g) => g.name === 'chunk:0,0')!;
    novo.removeFromParent();
    j.passe(cam);
    j.chunks.add(novo);
    j.cena.updateMatrixWorld(true);
    const e = criarEsmaecer();
    e.entrar([novo], 0);
    const antes = { refeitos: j.gerente.estado.refeitos, passos: j.gerente.estado.passos };
    const doBloco = (d: Desenho): string[] => d.nomes.filter((n) => n.startsWith('sombra-bloco:1:0,0|'));
    for (let ms = 0; ms < 1000; ms += 100) {
      e.quadro(ms);
      const { on, off } = ab(j, cam);
      expect(on.instancias).toEqual(off.instancias);
      // DS23: no nível 0 o que entra ainda não vai ao passe, e o bloco dos três vizinhos continua valendo.
      expect(doBloco(on)).toHaveLength(ms === 0 ? 2 : 0);
    }
    // Uma montagem por malha (Samambaia e Tronco), feita no 1º passe com ele; nada depois.
    expect(j.gerente.estado.refeitos - antes.refeitos).toBe(2);
    expect(j.gerente.estado.pendentes).toBe(0);
    const passos = j.gerente.estado.passos;
    // Fogo num original durante a espera: chega ao bloco quando ele volta.
    const tronco = novo.children[0].children[1] as THREE.InstancedMesh;
    tronco.setMatrixAt(0, new THREE.Matrix4().makeScale(0.2, 0.2, 0.2).setPosition(4, 0, 4));
    tronco.instanceMatrix.needsUpdate = true;
    e.quadro(1000);
    expect(e.ativas).toBe(0);
    const { on, off } = ab(j, cam);
    expect(on.instancias).toEqual(off.instancias);
    expect(doBloco(on).sort()).toEqual(['sombra-bloco:1:0,0|Samambaia', 'sombra-bloco:1:0,0|Tronco']);
    expect(j.gerente.estado.passos).toBe(passos);
  });

  it('bloco que some da cena é solto sem soltar a forma compartilhada', () => {
    const j = janela();
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    j.passe(cam);
    expect(j.gerente.estado.blocos).toBe(8);
    let soltas = 0;
    j.base.tronco.addEventListener('dispose', () => soltas++);
    j.base.planta.addEventListener('dispose', () => soltas++);
    for (const nome of ['chunk:2,2', 'chunk:2,3', 'chunk:3,2', 'chunk:3,3']) j.chunks.children.find((g) => g.name === nome)!.removeFromParent();
    j.passe(cam);
    expect(j.gerente.estado.blocos).toBe(6);
    expect(j.gerente.grupo.children.length).toBe(6);
    expect(soltas).toBe(0);
    expect(j.base.tronco.attributes.position).toBeDefined();
    // As envoltas dos outros chunks continuam com a forma.
    j.cena.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.name === 'flora:Tronco') expect(m.geometry.attributes.position).toBe(j.base.tronco.attributes.position);
    });
  });

  it('original escondido (medidor) ou espécie sozinha no bloco: sem bloco, como antes', () => {
    const j = janela({ lado: 1 });
    definirSombraSoDaTela(false);
    const cam = camera(8, 8, 10);
    j.passe(cam);
    const { on, off } = ab(j, cam);
    expect(on.instancias).toEqual(off.instancias);
    expect(on.chamadas).toBe(off.chamadas);
    expect(j.gerente.estado.blocos).toBe(0);
    const k = janela();
    k.passe(cam);
    k.cena.traverse((o) => {
      if (o.name === 'flora:Samambaia') o.visible = false;
    });
    const x = ab(k, cam);
    expect(x.on.instancias).toEqual(x.off.instancias);
    expect(x.on.nomes.some((n) => n.endsWith('|Samambaia'))).toBe(false);
  });

  it('custo (relógio injetado): nenhum quadro passa do orçamento por mais que a cópia de um chunk de uma malha', () => {
    // Relógio: copiar uma instância custa 4 µs (~1100 instâncias, ~4,5 ms,
    // como o pico de um bloco grande medido no desktop).
    const US = 0.004;
    const medir = (): { picoMs: number; maiorChunkMs: number; maiorBlocoMs: number; quadros: number; refeitos: number } => {
      let g: GerenteBlocosSombra | null = null;
      const agora = (): number => (g?.estado.copiadas ?? 0) * US;
      g = criarBlocosDaSombra({ orcamentoMs: 1, agora });
      const r = sorteio(7);
      const geo = new THREE.BoxGeometry();
      const mat = new THREE.MeshLambertMaterial();
      const cena = new THREE.Scene();
      cena.add(g.grupo);
      // 8×8 chunks, 2 malhas, de 40 a 100 instâncias por chunk.
      const malhas: Array<{ m: THREE.InstancedMesh; bloco: string }> = [];
      let maiorChunk = 0;
      const porBloco = new Map<string, number>();
      for (let cx = 0; cx < 8; cx++) for (let cz = 0; cz < 8; cz++) for (const nome of ['A', 'B']) {
        const n = 40 + Math.floor(r() * 61);
        const m = new THREE.InstancedMesh(geo, mat, n);
        m.name = `flora:${nome}`;
        m.userData = { malha: nome };
        m.castShadow = true;
        cena.add(m);
        const bloco = chaveDoBloco(cx, cz);
        malhas.push({ m, bloco });
        maiorChunk = Math.max(maiorChunk, n);
        const k = `${bloco}|${nome}`;
        porBloco.set(k, (porBloco.get(k) ?? 0) + n);
      }
      cena.updateMatrixWorld(true);
      let pico = 0;
      let quadros = 0;
      for (; quadros < 500; quadros++) {
        const antes = g.estado.passos;
        g.comecar();
        for (const { m, bloco } of malhas) g.candidata(m, bloco);
        g.ativar([]);
        g.terminar();
        if (g.estado.passos > antes) pico = Math.max(pico, g.estado.msRefazer);
        if (g.estado.pendentes === 0) break;
      }
      return { picoMs: pico, maiorChunkMs: maiorChunk * US, maiorBlocoMs: Math.max(...porBloco.values()) * US, quadros, refeitos: g.estado.refeitos };
    };
    const x = medir();
    // Montar um bloco inteiro (o de antes, num quadro só) passaria do orçamento.
    expect(x.maiorBlocoMs).toBeGreaterThan(1);
    expect(x.picoMs).toBeLessThanOrEqual(1 + x.maiorChunkMs + 1e-9);
    expect(x.quadros).toBeLessThan(500);
    // 16 blocos de 2×2 × 2 malhas.
    expect(x.refeitos).toBe(32);
  });

  it('montagem aos pedaços: originais até o bloco ficar completo; mudança no meio recopia ou recomeça', () => {
    // Um passo por quadro (o relógio anda 1 ms a cada leitura, orçamento 1 ms).
    let t = 0;
    const j = janela({ orcamentoMs: 1, agora: () => (t += 1) });
    definirSombraSoDaTela(false);
    const cam = camera(32, 32, 10);
    const orig = (cx: number, cz: number, nome: string): THREE.InstancedMesh =>
      j.chunks.children.find((g) => g.name === `chunk:${cx},${cz}`)!.getObjectByName(nome) as THREE.InstancedMesh;
    const blocosNoPasse = (d: Desenho): string[] => d.nomes.filter((n) => n.startsWith('sombra-bloco:'));
    // Quadro 1: começa a Samambaia do bloco 0,0 (sem copiar); 2-4: copia três dos quatro chunks.
    for (let q = 1; q <= 4; q++) {
      const { on, off } = ab(j, cam);
      expect(on.instancias).toEqual(off.instancias);
      expect(blocosNoPasse(on)).toEqual([]);
      expect(j.gerente.estado.montando).toBe(1);
      expect(j.gerente.estado.passos).toBe(q);
    }
    // Fogo num chunk já copiado (versão) e matriz trocada (referência) noutro.
    const a = orig(0, 0, 'flora:Samambaia');
    a.setMatrixAt(0, new THREE.Matrix4().makeScale(0.1, 0.1, 0.1).setPosition(1, 0, 1));
    a.instanceMatrix.needsUpdate = true;
    const b = orig(0, 1, 'flora:Samambaia');
    const nova = new THREE.InstancedBufferAttribute(new Float32Array(b.instanceMatrix.array), 16);
    nova.array[12] += 0.5;
    b.instanceMatrix = nova;
    // Quadros 5-7: recopia os dois e copia o último; o bloco fica pronto no fim do 7.
    for (let q = 5; q <= 7; q++) {
      const { on, off } = ab(j, cam);
      expect(on.instancias).toEqual(off.instancias);
      expect(blocosNoPasse(on)).toEqual([]);
    }
    expect(j.gerente.estado.refeitos).toBe(1);
    // Quadro 8: o bloco vai ao passe (com os dados novos) e começa o Tronco do bloco 0,0.
    let x = ab(j, cam);
    expect(x.on.instancias).toEqual(x.off.instancias);
    expect(blocosNoPasse(x.on)).toEqual(['sombra-bloco:1:0,0|Samambaia']);
    expect(j.gerente.estado.sincronias).toBe(0);
    // Quadros 9-10: copia dois chunks do Tronco; o chunk 1,1 sai no meio: recomeça com três.
    ab(j, cam);
    ab(j, cam);
    j.chunks.children.find((g) => g.name === 'chunk:1,1')!.removeFromParent();
    j.cena.updateMatrixWorld(true);
    const refeitos = j.gerente.estado.refeitos;
    // Quadro 11: recomeça (passo de começar) e o Tronco vai para o fim da fila
    // (um conjunto que muda não prende os outros); depois copia os três.
    x = ab(j, cam);
    expect(x.on.instancias).toEqual(x.off.instancias);
    expect(blocosNoPasse(x.on).some((n) => n.endsWith('0,0|Tronco'))).toBe(false);
    expect(j.gerente.estado.refeitos).toBe(refeitos);
    let q = 0;
    for (; q < 60 && !blocosNoPasse(x.on).includes('sombra-bloco:1:0,0|Tronco'); q++) {
      x = ab(j, cam);
      expect(x.on.instancias).toEqual(x.off.instancias);
    }
    expect(blocosNoPasse(x.on)).toContain('sombra-bloco:1:0,0|Tronco');
    // O resto, até a fila esvaziar: sempre as mesmas instâncias e uma montagem por vez.
    for (let q = 0; q < 60 && j.gerente.estado.pendentes > 0; q++) {
      x = ab(j, cam);
      expect(x.on.instancias).toEqual(x.off.instancias);
      expect(j.gerente.estado.montando).toBeLessThanOrEqual(1);
    }
    expect(j.gerente.estado.pendentes).toBe(0);
    x = ab(j, cam);
    expect(x.on.instancias).toEqual(x.off.instancias);
    expect(blocosNoPasse(x.on).length).toBe(8);
  });
});

/** Montagem com um passo só por quadro (CPU lenta): nenhuma trava. */
describe('montagem com um passo por quadro', () => {
  function quatroChunks(chave: (cx: number, cz: number) => string) {
    const geo = new THREE.BoxGeometry();
    const mat = new THREE.MeshLambertMaterial();
    const malhas: Array<{ m: THREE.InstancedMesh; bloco: string }> = [];
    for (let cx = 0; cx < 2; cx++) {
      for (let cz = 0; cz < 2; cz++) {
        const m = new THREE.InstancedMesh(geo, mat, 5);
        m.name = 'flora:A';
        m.userData = { malha: 'A' };
        m.castShadow = true;
        m.updateMatrixWorld(true);
        malhas.push({ m, bloco: chave(cx, cz) });
      }
    }
    return malhas;
  }

  it('um original que muda todo quadro (fogo) não prende a cópia nele', () => {
    let t = 0;
    const g = criarBlocosDaSombra({ orcamentoMs: 1, agora: () => (t += 1) });
    const malhas = quatroChunks(chaveDoBloco);
    let q = 0;
    for (; q < 40 && g.estado.refeitos === 0; q++) {
      g.comecar();
      for (const { m, bloco } of malhas) g.candidata(m, bloco);
      g.ativar([]);
      g.terminar();
      malhas[0].m.instanceMatrix.needsUpdate = true;
    }
    expect(g.estado.refeitos).toBe(1);
    expect(q).toBeLessThanOrEqual(8);
  });

  it('no limite de 30 quadros, o bloco se monta em menos quadros', () => {
    const quadros = (vezes: number): number => {
      let t = 0, q = 0;
      // Três leituras do relógio por passo: um passo por orçamento.
      const g = criarBlocosDaSombra({ orcamentoMs: 1, agora: () => (t += 0.34) }), malhas = quatroChunks(chaveDoBloco);
      ORCAMENTO.vezes = vezes;
      for (; q < 40 && g.estado.refeitos === 0; q++) {
        g.comecar();
        for (const { m, bloco } of malhas) g.candidata(m, bloco);
        g.ativar([]);
        g.terminar();
      }
      ORCAMENTO.vezes = 1;
      return q;
    };
    expect(quadros(2)).toBeLessThan(quadros(1));
  });

  it('um grupo cujo conjunto pisca não prende a fila dos outros', () => {
    let t = 0;
    const g = criarBlocosDaSombra({ orcamentoMs: 1, agora: () => (t += 1) });
    const pisca = quatroChunks(chaveDoBloco);
    const estavel = quatroChunks(() => '5,5');
    for (let q = 0; q < 40; q++) {
      g.comecar();
      pisca.forEach(({ m, bloco }, i) => {
        if (i < 3 || q % 2 === 0) g.candidata(m, bloco);
      });
      for (const { m, bloco } of estavel) g.candidata(m, bloco);
      g.ativar([]);
      g.terminar();
    }
    expect(g.estado.blocos).toBeGreaterThanOrEqual(1);
  });
});
