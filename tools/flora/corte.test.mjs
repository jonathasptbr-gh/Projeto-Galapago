// node --test tools/flora/corte.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularCorte, maxRetangulo, paraBits, deBits, vista, assinaturaTronco } from './corte.mjs';

test('máximo no retângulo = o ingênuo (fora da imagem conta como vazio)', () => {
  const W = 23, H = 17;
  const z = new Float32Array(W * H).map((_, i) => ((i * 7919) % 101) / 10);
  for (let i = 0; i < z.length; i += 13) z[i] = Infinity;
  for (const [kx, ky] of [[0, 0], [1, 2], [3, 1], [6, 5]]) {
    const r = maxRetangulo(z, W, H, kx, ky);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let m = -Infinity;
      for (let dy = -ky; dy <= ky; dy++) for (let dx = -kx; dx <= kx; dx++) {
        const xx = x + dx, yy = y + dy;
        m = Math.max(m, xx < 0 || yy < 0 || xx >= W || yy >= H ? Infinity : z[yy * W + xx]);
      }
      assert.equal(r[y * W + x], m);
    }
  }
});

test('bits ida e volta', () => {
  const f = Uint8Array.from({ length: 37 }, (_, i) => (i % 3 === 0 ? 1 : 0));
  assert.deepEqual(deBits(paraBits(f), 37), f);
});

test('vista: base ortonormal, câmera acima olhando para baixo', () => {
  const V = vista(45, 30);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  assert.ok(Math.abs(dot(V.r, V.u)) < 1e-12 && Math.abs(dot(V.r, V.f)) < 1e-12 && Math.abs(dot(V.u, V.f)) < 1e-12);
  assert.ok(V.f[1] < 0 && V.u[1] > 0);
});

// Um quadrado (2 triângulos, winding do Godot: horário visto da frente) de lado `l` em z = `z0`, virado para +z ou -z.
function quadrado(cx, cy, z0, l, frente) {
  const a = [cx - l, cy - l, z0], b = [cx + l, cy - l, z0], c = [cx + l, cy + l, z0], d = [cx - l, cy + l, z0];
  // Godot: horário; o jogo troca 1 ↔ 2. Para +z (anti-horário no three) o Godot grava a, c, b.
  const tris = frente > 0 ? [[a, c, b], [a, d, c]] : [[a, b, c], [a, c, d]];
  return tris.flat(2);
}
// Uma "copa" opaca: caixa fechada de cartões em volta do ponto, com uv no canto opaco do atlas.
function caixa(c, l) {
  const v = [];
  for (const s of [-1, 1]) {
    v.push(...quadrado(c[0], c[1], c[2] + s * l, l, s));
    // faces x: gira o quadrado
    const q = quadrado(0, c[1], 0, l, s);
    for (let i = 0; i < q.length; i += 3) v.push(c[0] + s * l, q[i + 1], c[2] + q[i]);
    const p = quadrado(c[0], 0, 0, l, s);
    for (let i = 0; i < p.length; i += 3) v.push(p[i], c[1] + s * l, c[2] + p[i + 1]);
  }
  const n = v.length / 3;
  return { v, uv: new Array(n * 2).fill(0.25), b: new Array(n * 4).fill(0) };
}
const ATLAS = { largura: 2, altura: 2, rgba: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255]) };
const VAZADO = { largura: 2, altura: 2, rgba: new Uint8Array(16) };
const CFG = {
  tela: { elevacoes: [35, 60], giros: 12, folga: 0.1, folgaTronco: 0, pxPorU: 32 },
  sombra: { elevacoes: [10, 50, 88], giros: 12, folga: 0, folgaTronco: 0, pxPorU: 32 },
  razoes: [1], erosao: 1,
};

test('galho dentro da copa opaca sai; fora dela e abaixo da base, fica', () => {
  // 0-1: dentro da caixa de lado 2 em y = 5; 2-3: fora dela (y = 9); 4-5: abaixo da base da copa (y = 1).
  const tronco = { v: [...quadrado(0, 5, 0, 0.3, 1), ...quadrado(0, 9, 0, 0.3, 1), ...quadrado(0, 1, 0, 0.3, 1)] };
  const r = calcularCorte(tronco, caixa([0, 5, 0], 1), ATLAS, 3, CFG);
  assert.deepEqual([...r.tela], [0, 0, 1, 1, 1, 1]);
  assert.deepEqual([...r.sombra], [0, 0, 1, 1, 1, 1]);
});

test('copa recortada (alfa 0) não esconde nada', () => {
  const tronco = { v: quadrado(0, 5, 0, 0.3, 1) };
  const r = calcularCorte(tronco, caixa([0, 5, 0], 1), VAZADO, 3, CFG);
  assert.deepEqual([...r.tela], [1, 1]);
});

test('face voltada para baixo: a câmera (acima) nunca a vê; a sombra (faces de trás) sim', () => {
  // Quadrado horizontal em y = 6 com a frente para baixo, longe da copa.
  const q = quadrado(0, 0, 0, 0.3, 1);
  const v = [];
  for (let i = 0; i < q.length; i += 3) v.push(q[i], 6, q[i + 1]);
  const r = calcularCorte({ v }, caixa([0, 20, 0], 0.5), ATLAS, 3, CFG);
  // Gira +z para -y: a frente (+z) vira -y (para baixo).
  assert.deepEqual([...r.tela], [0, 0]);
  assert.deepEqual([...r.sombra], [1, 1]);
});

test('assinatura do tronco: muda com y e cor, não com x/z', () => {
  const m = { v: [0, 1, 2, 3, 4, 5], c: ['#102030', '#405060'] };
  const a = assinaturaTronco(m);
  assert.equal(assinaturaTronco({ ...m, v: [9, 1, 9, 9, 4, 9] }), a);
  assert.notEqual(assinaturaTronco({ ...m, v: [0, 1.5, 2, 3, 4, 5] }), a);
});
