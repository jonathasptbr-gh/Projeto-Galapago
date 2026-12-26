/** DS23: o que o primeiro desenho do chunk faria já está feito quando ele entra na cena, e o resultado é o mesmo. */
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebGLObjects } from 'three/src/renderers/webgl/WebGLObjects.js';
import { cortarChunks, adiantarCaixa, estadoRecorte, restaurarChunks } from '../src/recorte_chunks';
import { congelarFixo } from '../src/matrizes_fixas';
import { adiantarRamo, dividirEmRamos, estadoPercurso, novoTipo, percorrerTipo } from '../src/percurso_cena';
import { adiantarRecorteFlora, cortarFloraNaTela, registrarRecorteFlora } from '../src/recorte_flora';
import { adiantarRecorteGrama, registrarRecorteGrama } from '../src/recorte_grama';
import { SelecaoInstancias, restaurarTrocas } from '../src/recorte_instancias';
import { SUBIDA_POR_QUADRO_BYTES, bytesDoEnvio, criarSubidaAdiantada, definirSubida, novoQuadroDaSubida, subidaCheia, subirDaFila, type Envio } from '../src/subida_adiantada';

const malhaDe = (nome: string): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  m.name = nome;
  return m;
};

/** O que a subida mexe em cada malha e tem de devolver. */
const inteira = (malha: THREE.Mesh): Envio => ({ malha, soInstancias: false });
const estado = (m: THREE.Mesh): unknown[] => [m.geometry, m.material, m.onBeforeRender, m.onAfterRender, m.frustumCulled, m.children, m.parent, m.geometry.drawRange.count, m.visible, m.layers.mask];

describe('DS23 — os buffers sobem antes', () => {
  function cena() {
    const a = malhaDe('a'), b = malhaDe('b'), filha = malhaDe('filha');
    const pai = new THREE.Group();
    a.geometry.setDrawRange(0, 12);
    a.onBeforeRender = () => { throw new Error('não é o desenho dela'); };
    // A gêmea do pré-passe divide a geometria com a dona.
    filha.geometry = a.geometry;
    a.add(filha);
    pai.add(a, b);
    return { malhas: [a, b, filha], pai };
  }
  const rendererDe = (render: (cena: THREE.Object3D) => void) => {
    const alvos: unknown[] = ['tela'];
    const r = { getRenderTarget: () => alvos.at(-1), setRenderTarget: (a: unknown) => alvos.push(a), render };
    return { r: r as unknown as THREE.WebGLRenderer, alvos };
  };

  it('cada malha passa uma vez, sem triângulo, sem filho e fora da tela; depois volta tudo como era', () => {
    const { malhas } = cena(), antes = malhas.map(estado);
    const visitas: THREE.Object3D[] = [];
    const { r, alvos } = rendererDe((c) => {
      expect(alvos.at(-1)).toBeInstanceOf(THREE.WebGLRenderTarget);
      c.traverse((o) => void (o !== c && visitas.push(o)));
      for (const m of c.children as THREE.Mesh[]) {
        expect(m.geometry.drawRange.count).toBe(0);
        expect(m.frustumCulled).toBe(false);
        expect((m.material as THREE.Material).colorWrite).toBe(false);
        m.onBeforeRender(r, c as THREE.Scene, new THREE.Camera(), m.geometry, m.material as THREE.Material, null as unknown as THREE.Group);
      }
    });
    const subir = criarSubidaAdiantada(r);
    // O programa compila no boot, com uma malha só dele.
    expect(visitas).toHaveLength(1);
    visitas.length = 0;
    subir(malhas.map(inteira));
    expect(visitas).toEqual(malhas);
    expect(malhas.map(estado)).toEqual(antes);
    expect(alvos.at(-1)).toBe('tela');
  });

  it('se o desenho falha, volta tudo do mesmo jeito', () => {
    const { malhas } = cena(), antes = malhas.map(estado);
    let cai = false;
    const { r, alvos } = rendererDe(() => { if (cai) throw new Error('contexto perdido'); });
    const subir = criarSubidaAdiantada(r);
    cai = true;
    expect(() => subir(malhas.map(inteira))).toThrow('contexto perdido');
    expect(malhas.map(estado)).toEqual(antes);
    expect(alvos.at(-1)).toBe('tela');
  });

  it('a que tem recorte manda só as instâncias, e a geometria dela volta', () => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    const antes = estado(m);
    let vista: THREE.BufferGeometry | null = null;
    const { r } = rendererDe((c) => { vista = (c.children[0] as THREE.Mesh).geometry; });
    criarSubidaAdiantada(r)([{ malha: m, soInstancias: true }]);
    expect(Object.keys(vista!.attributes)).toEqual(['position']);
    expect(vista!.attributes.position.count).toBe(3);
    expect(estado(m)).toEqual(antes);
  });

  it('o three manda a matriz da malha também quando a geometria desenhada já traz a sua', () => {
    const mandados: unknown[] = [];
    const objetos = new (WebGLObjects as unknown as new (...a: unknown[]) => { update(o: THREE.Object3D): void })(
      { ARRAY_BUFFER: 1 }, { get: (_: unknown, g: unknown) => g, update: () => {} }, { update: (a: unknown) => mandados.push(a) },
      { releaseStatesOfObject: () => {} }, { render: { frame: 1 } });
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    m.geometry.setAttribute('instanceMatrix', new THREE.InstancedBufferAttribute(new Float32Array(16), 16));
    objetos.update(m);
    expect(mandados).toContain(m.instanceMatrix);
  });

  it('conta atributos, índice, matriz e cor de instância', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(3), 1));
    expect(bytesDoEnvio(inteira(new THREE.Mesh(g)))).toBe(36 + 6);
    const i = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial(), 2);
    i.setColorAt(0, new THREE.Color(1, 0, 0));
    expect(bytesDoEnvio(inteira(i))).toBe(42 + 128 + 24);
    expect(bytesDoEnvio({ malha: i, soInstancias: true })).toBe(128 + 24);
  });
});

describe('DS23 — o teto do quadro vale para todos que montam', () => {
  const de = (kb: number): Envio => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Uint8Array(kb * 1024), 1));
    return inteira(new THREE.Mesh(g));
  };
  const ligar = (): number[] => {
    const quadro: number[] = [];
    definirSubida((es) => void quadro.push(...es.map((x) => bytesDoEnvio(x) / 1024)));
    return quadro;
  };
  afterEach(() => definirSubida(null));

  it('duas filas no mesmo quadro dividem o teto; no quadro seguinte anda o resto', () => {
    const foi = ligar(), a = [de(200), de(200)], b = [de(200), de(100)];
    expect(SUBIDA_POR_QUADRO_BYTES).toBe(512 * 1024);
    subirDaFila(a);
    expect(subidaCheia()).toBe(false);
    subirDaFila(b);
    expect(foi).toEqual([200, 200, 100]);
    expect(b).toHaveLength(1);
    expect(subidaCheia()).toBe(true);
    novoQuadroDaSubida();
    expect(subidaCheia()).toBe(false);
    subirDaFila(b);
    expect(foi).toEqual([200, 200, 100, 200]);
  });

  it('a maior que o teto vai sozinha', () => {
    const foi = ligar(), fila = [de(10), de(900)];
    subirDaFila(fila);
    expect(foi).toEqual([900]);
    expect(fila).toHaveLength(1);
  });

  it('com o quadro cheio, quem não pode esperar solta o resto; no salto não há teto', () => {
    const foi = ligar(), fila = [de(400), de(400), de(400)];
    subirDaFila(fila);
    subirDaFila(fila);
    expect(foi).toEqual([400]);
    expect(fila).toHaveLength(0);
    novoQuadroDaSubida(true);
    subirDaFila([de(400), de(400), de(400)]);
    expect(foi).toHaveLength(4);
  });
});

/** Uma malha instanciada com 40 plantas espalhadas. */
function plantas(nome: string): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial(), 40);
  m.name = nome;
  m.userData = { tipo: 'arbusto' };
  for (let i = 0; i < 40; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i * 7) % 16, 0, (i * 11) % 16));
  return m;
}

/** Um chunk montado e solto, como a montagem o deixa. */
function chunk(x: number): { grupo: THREE.Group; flora: THREE.InstancedMesh; grama: THREE.InstancedMesh } {
  const grupo = new THREE.Group(), flora = plantas('flora:Teste'), grama = plantas('grama');
  grupo.position.x = x;
  registrarRecorteFlora(flora);
  registrarRecorteGrama(grama, {
    gemea: null, caixa: () => new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(17, 3, 17)), folga: () => 0.1, sobe: 0,
    alto: () => 1, largo: () => 1, pontos: (_i, out) => { out.set([0, 0, 0, 0, 1, 0]); return 2; },
  });
  grupo.add(flora, grama);
  grupo.traverse(congelarFixo);
  grupo.updateMatrixWorld(true);
  return { grupo, flora, grama };
}

function camera(x: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(20, 1, 0.5, 100);
  c.position.set(x, 6, 30);
  c.lookAt(x, 0, 4);
  c.updateMatrixWorld();
  return c;
}

describe('DS23 — as contas do primeiro desenho saem antes', () => {
  it('listas, caixas e esferas adiantadas não se refazem na entrada, e cortam as mesmas malhas e plantas', () => {
    const tipo = novoTipo((o) => ((o as THREE.InstancedMesh).isInstancedMesh ? o.name : null));
    const rodar = (adianta: boolean) => {
      const cena = new THREE.Scene(), chunks = new THREE.Group();
      for (const o of [cena, chunks]) congelarFixo(o);
      dividirEmRamos(chunks);
      cena.add(chunks);
      const novos = [0, 16, 200].map(chunk);
      if (adianta) for (const c of novos) {
        for (const m of [c.flora, c.grama]) {
          m.computeBoundingSphere();
          m.geometry.computeBoundingSphere();
          adiantarRecorteFlora(m);
          adiantarRecorteGrama(m);
        }
        adiantarRamo(c.grupo);
        adiantarCaixa(c.grupo);
      }
      for (const c of novos) chunks.add(c.grupo);
      const refeitas = estadoPercurso.refeitas, caixas = estadoRecorte.refeitas;
      const esferas = vi.spyOn(SelecaoInstancias.prototype, 'agrupar');
      const cam = camera(8), vistos: string[] = [];
      cena.updateMatrixWorld(true);
      // O primeiro desenho do three calcula a esfera das malhas dele.
      for (const c of novos) for (const m of [c.flora, c.grama]) { if (!m.boundingSphere) m.computeBoundingSphere(); if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); }
      percorrerTipo(cena, tipo, (n) => vistos.push(n));
      const cortados = cortarChunks(chunks, cam);
      const escondidos = novos.map((c) => c.grupo.visible);
      restaurarChunks();
      // A flora e, na mesma volta, a grama.
      cortarFloraNaTela(cena, cam);
      const plantasVistas = novos.flatMap((c) => [c.flora, c.grama]).map((m) => {
        const im = (m.geometry.getAttribute('instanceMatrix') ?? m.instanceMatrix) as THREE.InstancedBufferAttribute;
        return Array.from(im.array.slice(0, m.count * 16));
      });
      const r = { vistos, cortados, escondidos, plantasVistas };
      const custo = { listas: estadoPercurso.refeitas - refeitas, caixas: estadoRecorte.refeitas - caixas, esferas: esferas.mock.calls.length };
      esferas.mockRestore();
      restaurarTrocas();
      for (const c of novos) { c.flora.dispose(); c.grama.dispose(); }
      return { r, custo };
    };
    const antes = rodar(false), depois = rodar(true);
    expect(depois.r).toEqual(antes.r);
    expect(depois.r.cortados).toBe(1);
    // Alguma planta fica fora da vista: o corte tem o que decidir.
    expect(depois.r.plantasVistas[0].length).toBeLessThan(40 * 16);
    expect(antes.custo.caixas).toBe(3);
    expect(antes.custo.esferas).toBeGreaterThan(0);
    expect(depois.custo.caixas).toBe(0);
    expect(depois.custo.esferas).toBe(0);
    expect(antes.custo.listas - depois.custo.listas).toBe(3);
  });
});
