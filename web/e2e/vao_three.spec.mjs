import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

/**
 * O remendo do three (`web/patches/`) no WebGL de verdade: o mesmo roteiro de desenhar, trocar a geometria,
 * descartar fora de ordem e perder o contexto corre com o three do jogo e com o original (`three/src`, sem
 * remendo). Passo a passo, a imagem é a mesma, e nenhum VAO sobra nem some.
 */
const TRES = fileURLToPath(new URL('../node_modules/three/', import.meta.url));

/** O roteiro inteiro, dentro da página. Devolve, por passo, os VAOs vivos e os pixels. */
async function roteiro(modulo) {
  const THREE = await import(modulo);
  const P = WebGL2RenderingContext.prototype, vivos = new Set();
  const criar = P.createVertexArray, apagar = P.deleteVertexArray;
  P.createVertexArray = function () { const v = criar.call(this); vivos.add(v); return v; };
  P.deleteVertexArray = function (v) { vivos.delete(v); apagar.call(this, v); };
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(96, 96, false);
  renderer.shadowMap.enabled = true;
  const gl = renderer.getContext(), cena = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 6, 12);
  camera.lookAt(0, 0, 0);
  const sol = new THREE.DirectionalLight(0xffffff, 3);
  sol.position.set(4, 8, 3);
  sol.castShadow = true;
  cena.add(sol, new THREE.AmbientLight(0xffffff, 0.5));
  const passos = [];
  const desenhar = (nome) => {
    renderer.render(cena, camera);
    const px = new Uint8Array(96 * 96 * 4);
    gl.readPixels(0, 0, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let h = 2166136261, cheios = 0;
    for (let i = 0; i < px.length; i++) h = Math.imul(h ^ px[i], 16777619);
    for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2]) cheios++;
    passos.push({ nome, vaos: vivos.size, imagem: h >>> 0, cheios, erro: gl.getError() });
  };
  const material = new THREE.MeshLambertMaterial({ color: 0x88cc66 }), arame = new THREE.MeshBasicMaterial({ color: 0xffaa00, wireframe: true });
  const caixa = new THREE.BoxGeometry(), bola = new THREE.SphereGeometry(0.6, 8, 6);
  const por = (objeto, x, z) => { objeto.position.set(x, 0, z); objeto.castShadow = objeto.receiveShadow = true; cena.add(objeto); return objeto; };
  const lote = (geometria, mat, x, z) => {
    const m = new THREE.InstancedMesh(geometria, mat, 3), pose = new THREE.Matrix4();
    for (let i = 0; i < 3; i++) m.setMatrixAt(i, pose.makeTranslation(i * 1.3, i * 0.4, 0));
    return por(m, x, z);
  };
  const chao = por(new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 14), material), 0, 0);
  chao.position.y = -1;
  // A mesma geometria em duas malhas comuns e em três de instâncias, e uma segunda geometria.
  const soltas = [por(new THREE.Mesh(caixa, material), -4, 3), por(new THREE.Mesh(caixa, arame), -4, 0)];
  const lotes = [lote(caixa, material, -2, 3), lote(caixa, material, -2, 0), lote(caixa, arame, 1, -3), lote(bola, material, 1, 3)];
  desenhar('tudo');
  // Como o recorte pela vista: a mesma malha, outra geometria.
  lotes[0].geometry = bola;
  desenhar('troca a geometria');
  lotes[0].geometry = caixa;
  cena.remove(lotes[1]);
  lotes[1].dispose();
  desenhar('descarta um lote da geometria dividida');
  cena.remove(lotes[0], lotes[3]);
  bola.dispose();
  desenhar('a geometria sai antes das malhas dela');
  lotes[0].dispose();
  lotes[3].dispose();
  desenhar('as malhas saem depois');
  cena.add(lotes[1]);
  desenhar('o lote descartado volta');
  // O contexto se perde com tudo vivo; um lote sai enquanto ele está perdido.
  const perda = gl.getExtension('WEBGL_lose_context');
  const aviso = (tipo) => new Promise((ok) => renderer.domElement.addEventListener(tipo, () => setTimeout(ok), { once: true }));
  const perdeu = aviso('webglcontextlost');
  perda.loseContext();
  await perdeu;
  vivos.clear();
  cena.remove(lotes[2]);
  lotes[2].dispose();
  const voltou = aviso('webglcontextrestored');
  perda.restoreContext();
  await voltou;
  desenhar('o contexto voltou');
  cena.remove(lotes[1], ...soltas);
  lotes[1].dispose();
  desenhar('sai o que era de antes da perda');
  caixa.dispose();
  chao.geometry.dispose();
  const sobra = vivos.size;
  P.createVertexArray = criar;
  P.deleteVertexArray = apagar;
  return { passos, sobra };
}

test('o remendo do three: imagem igual e nenhum VAO sobra nem some', async ({ page }) => {
  await page.route('**/tres/**', (rota) => {
    const arquivo = TRES + new URL(rota.request().url()).pathname.split('/tres/')[1];
    return existsSync(arquivo) ? rota.fulfill({ contentType: 'text/javascript', body: readFileSync(arquivo) }) : rota.fulfill({ status: 404 });
  });
  await page.route('**/vazia.html', (rota) => rota.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  const correr = async (modulo) => {
    await page.goto('/vazia.html');
    return page.evaluate(roteiro, modulo);
  };
  const jogo = await correr('/tres/build/three.module.js'), original = await correr('/tres/src/Three.js');
  expect(jogo.passos).toHaveLength(8);
  expect(jogo).toEqual(original);
  expect(jogo.sobra).toBe(0);
  const vaos = jogo.passos.map((p) => p.vaos);
  for (const p of jogo.passos) expect(p.cheios, p.nome).toBeGreaterThan(500);
  // No último passo, os dois três também pedem para apagar os VAOs de antes da perda, e o WebGL recusa sem dano.
  expect(jogo.passos.slice(0, -1).map((p) => p.erro)).toEqual(jogo.passos.slice(0, -1).map(() => 0));
  // O roteiro mexe mesmo nos VAOs e na imagem: nasce com a troca, cai com cada descarte.
  expect(vaos[1]).toBeGreaterThan(vaos[0]);
  for (const i of [2, 3, 7]) expect(vaos[i], jogo.passos[i].nome).toBeLessThan(vaos[i - 1]);
  expect(new Set(jogo.passos.map((p) => p.imagem)).size).toBeGreaterThanOrEqual(6);
});
