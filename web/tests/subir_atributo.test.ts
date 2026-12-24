import * as THREE from 'three';
// O módulo interno do three que decide o envio.
import { WebGLAttributes } from 'three/src/renderers/webgl/WebGLAttributes.js';
import { describe, expect, it } from 'vitest';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { criarCamadasFruto } from '../src/frutos_view';
import { criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { subirAte } from '../src/subir_atributo';
import { ESPECIES_FRUTO, pontosDoFruto } from '../src/sim/frutos';

/** Uma GPU de mentira por trás do `WebGLAttributes` do three: guarda os bytes de cada buffer e conta os enviados. */
function novaGpu() {
  type Buf = { b: Uint8Array };
  let ligado: Buf = { b: new Uint8Array(0) };
  const conta = { bytes: 0 };
  const bytesDe = (a: Float32Array, ini = 0, n = a.length - ini): Uint8Array => new Uint8Array(a.buffer, a.byteOffset + ini * a.BYTES_PER_ELEMENT, n * a.BYTES_PER_ELEMENT);
  const gl = {
    ARRAY_BUFFER: 1, FLOAT: 1, UNSIGNED_SHORT: 2, UNSIGNED_INT: 3, UNSIGNED_BYTE: 4,
    createBuffer: (): Buf => ({ b: new Uint8Array(0) }),
    bindBuffer: (_t: number, b: Buf) => { ligado = b; },
    bufferData: (_t: number, a: Float32Array) => { ligado.b = bytesDe(a).slice(); conta.bytes += a.byteLength; },
    bufferSubData: (_t: number, em: number, a: Float32Array, ini?: number, n?: number) => {
      const u = bytesDe(a, ini, n);
      ligado.b.set(u, em);
      conta.bytes += u.length;
    },
  };
  const at = (WebGLAttributes as unknown as (gl: unknown) => unknown)(gl) as { update(a: THREE.BufferAttribute, t: number): void; get(a: THREE.BufferAttribute): { buffer: Buf } };
  return {
    conta,
    subir: (a: THREE.BufferAttribute): void => at.update(a, 1),
    /** Os `n` primeiros itens na GPU, em float. */
    ler: (a: THREE.BufferAttribute, n: number): number[] => [...new Float32Array(at.get(a).buffer.b.slice(0, n * a.itemSize * 4).buffer)],
  };
}
const local = (a: THREE.BufferAttribute, n: number): number[] => [...(a.array as Float32Array).subarray(0, n * a.itemSize)];

describe('subirAte — só o começo usado do buffer', () => {
  it('a faixa é a contagem; crescendo, encolhendo e pulando desenhos, a GPU tem o que se desenha', () => {
    const gpu = novaGpu();
    const a = new THREE.InstancedBufferAttribute(new Float32Array(100 * 3), 3);
    let valor = 1;
    const quadro = (n: number, desenha = true): number => {
      for (let i = 0; i < n * 3; i++) (a.array as Float32Array)[i] = valor++;
      subirAte(a, n);
      const antes = gpu.conta.bytes;
      if (desenha && n > 0) {
        gpu.subir(a);
        expect(gpu.ler(a, n)).toEqual(local(a, n));
      }
      return gpu.conta.bytes - antes;
    };
    // O primeiro envio cria o buffer: inteiro.
    expect(quadro(4)).toBe(1200);
    expect(quadro(4)).toBe(48);
    expect(quadro(20)).toBe(240);
    // Dois quadros sem desenho no meio, com contagens diferentes.
    quadro(30, false);
    quadro(7, false);
    expect(quadro(9)).toBe(108);
    // Nada a desenhar: nada sobe (sem faixa, o three mandaria o buffer inteiro).
    quadro(0);
    gpu.subir(a);
    expect(gpu.conta.bytes).toBe(1200 + 48 + 240 + 108);
    expect(quadro(100)).toBe(1200);
  });
});

describe('subirAte — o que não mudou não sobe de novo', () => {
  const novo = () => {
    const gpu = novaGpu(), a = new THREE.InstancedBufferAttribute(new Float32Array(30), 3), d = a.array as Float32Array;
    /** Um quadro: escreve, manda e (se desenha) confere a GPU; devolve os bytes. */
    const quadro = (valores: number[], desenha = true): number => {
      d.set(valores);
      const n = valores.length / 3, antes = gpu.conta.bytes;
      subirAte(a, n);
      if (desenha) {
        gpu.subir(a);
        expect(gpu.ler(a, n)).toEqual(local(a, n));
      }
      return gpu.conta.bytes - antes;
    };
    quadro([1, 2, 3, 4, 5, 6]);
    quadro([1, 2, 3, 4, 5, 6]);
    return { gpu, a, d, quadro };
  };

  it('igual não sobe; um número diferente sobe; voltar a uma contagem menor ou já mandada também não', () => {
    const { quadro } = novo();
    expect(quadro([1, 2, 3, 4, 5, 6])).toBe(0);
    expect(quadro([1, 2, 3, 4, 5, 7])).toBe(24);
    expect(quadro([1, 2, 3])).toBe(0);
    expect(quadro([1, 2, 3, 4, 5, 7])).toBe(0);
    expect(quadro([1, 2, 3, 4, 5, 7, 8, 9, 9])).toBe(36);
  });

  it('o que mudou enquanto o objeto estava escondido sobe quando ele volta', () => {
    const { quadro } = novo();
    quadro([9, 9, 9, 4, 5, 6], false);
    // De volta ao que a GPU tinha antes, com menos itens, e depois com todos.
    quadro([1, 2, 3], false);
    expect(quadro([1, 2, 3])).toBe(12);
    expect(quadro([1, 2, 3, 7, 7, 7])).toBe(24);
  });

  it('o envio de outro código e o contexto refeito não deixam a cópia velha valendo', () => {
    const { gpu, a, d, quadro } = novo();
    d.set([5, 5, 5, 5, 5, 5]);
    a.needsUpdate = true;
    gpu.subir(a);
    expect(quadro([1, 2, 3, 4, 5, 6])).toBe(24);
    const outra = novaGpu();
    subirAte(a, 2);
    outra.subir(a);
    expect(outra.ler(a, 2)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

/** Sobe o que o three subiria num desenho; devolve os bytes enviados e os que a contagem pede. */
function desenhar(cena: THREE.Object3D, gpu: ReturnType<typeof novaGpu>): { enviados: number; pedidos: number } {
  let pedidos = 0;
  const antes = gpu.conta.bytes;
  cena.traverseVisible((o) => {
    const inst = o instanceof THREE.InstancedMesh, pts = o instanceof THREE.Points;
    if (!inst && !pts) return;
    const n = inst ? o.count : (o.geometry as THREE.BufferGeometry).drawRange.count;
    const todos = Object.values((o.geometry as THREE.BufferGeometry).attributes) as THREE.BufferAttribute[];
    const porItem = inst ? [...todos.filter((a) => a instanceof THREE.InstancedBufferAttribute), o.instanceMatrix, ...(o.instanceColor ? [o.instanceColor] : [])] : todos;
    for (const a of new Set([...todos, ...porItem])) gpu.subir(a);
    for (const a of porItem) {
      expect(gpu.ler(a, n)).toEqual(local(a, n));
      pedidos += n * a.itemSize * 4;
    }
  });
  return { enviados: gpu.conta.bytes - antes, pedidos };
}

describe('as vistas sobem só o que desenham', () => {
  it('microfauna e cenário vivo: por quadro, no máximo as contagens (nunca o teto do buffer)', () => {
    const base = {
      prof: (x: number) => (x < 20 ? 0 : 0.25), borda: (x: number) => (x < 15 ? -Infinity : x - 21), bioma: () => 'planicie', junco: () => null,
      lama: (x: number, z: number) => (x >= 17 && x < 20 && z >= 0 ? 0.9 : 0), tronco: () => ({ x: 14, z: 0 }), altura: () => 0,
    };
    const m = base as unknown as MundoMicroView & MundoCenaView;
    const cena = new THREE.Scene(), gpu = novaGpu();
    const micro = criarMicrofaunaView(cena, 42), vivo = criarCenarioVivoView(cena, 7, undefined, { orcamentoMs: Infinity });
    let quadros = 0;
    for (let k = 0; k < 240; k++) {
      const j = { x: 10 + k * 0.05, z: 0, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false };
      const noite = k >= 120;
      if (k === 0) { micro.chamar(j.x, j.z, m); vivo.chamar(j.x, j.z, m, false); }
      if (k === 120) vivo.chamar(j.x, j.z, m, true);
      micro.quadro(1 / 30, j, { estacao: 0, noite, dias: 0, come: () => false, comFome: false }, m, null);
      vivo.quadro(1 / 30, j, { posicao: 0, noite }, m, []);
      if (k % 7 === 3) continue; // um quadro sem desenho
      const r = desenhar(cena, gpu);
      // Objeto que aparece pela primeira vez cria o buffer inteiro: os primeiros quadros de cada fase não contam.
      if (k % 120 < 60) continue;
      expect(r.enviados).toBeLessThanOrEqual(r.pedidos);
      expect(r.enviados).toBeGreaterThan(0);
      quadros++;
    }
    expect(quadros).toBeGreaterThan(80);
  });

  it('frutos: a troca da contagem sobe só os visíveis', () => {
    const saida: number[] = [];
    for (let i = 0; i < 16; i++) pontosDoFruto({ especie: ESPECIES_FRUTO[0], ancoras: [[0, 3, 0], [1, 3.2, 0.5], [-1, 2.8, -0.5]], x: i * 4, y: 0, z: 0, giro: i, escala: [1, 1, 1] }, () => 0, null, saida);
    const [camada] = criarCamadasFruto(Float32Array.from(saida), new THREE.MeshLambertMaterial(), null);
    const cena = new THREE.Scene(), gpu = novaGpu();
    cena.add(camada.malha);
    const contagens = new Set<number>();
    let primeiro = true;
    for (let f = 0; f < 1; f += 0.02) {
      (camada as unknown as { atualizar(f: number): void }).atualizar(f);
      const r = desenhar(cena, gpu);
      if (r.pedidos === 0) continue;
      // O que não mudou de uma contagem para a outra não sobe (`desenhar` confere a GPU).
      if (!primeiro) expect(r.enviados).toBeLessThanOrEqual(r.pedidos);
      primeiro = false;
      contagens.add(camada.malha.count);
    }
    expect(contagens.size).toBeGreaterThan(3);
    camada.descartar();
  });
});
