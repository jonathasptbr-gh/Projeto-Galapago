/**
 * O raio do reflexo de lagos e rios (fora da cheia, que os cobre com a lâmina sem raio) em meia resolução (`agua_raio_passe.ts`) fica perto do raio andado em cada pixel. Não é
 * idêntico: a silhueta fina refletida engrossa. Os limites são travas pouco acima do medido (erro de 0,27 do que o
 * reflexo pinta e 1% dos blocos no lago); se a imagem é boa ao olho, só o print diz. No mesmo quadro, a água é
 * desenhada três vezes no mesmo alvo: a do jogo, a referência (a marcha do passe chamada em cada pixel da lâmina) e
 * só o céu, que prova que a conta enxerga o reflexo. Compara a média de cada bloco de `LADO` px.
 *
 * Os furos se contam à parte, com a câmera andando: o pixel do canto do bloco, de onde o raio partiu, que ficou com
 * o céu onde a referência reflete a cena. A média do bloco não os vê, e em cada quadro furam outros reflexos.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
const lago = estacoes.find((e) => e.id === 'lago');
const CENAS = [
  // O limite dos furos fica entre o medido (2%) e o de quando a distância se arredondava para trás (19%).
  { nome: 'lago', lugar: lago, passos: 6, furosMax: 0.05 },
  // Na perspectiva o reflexo fino dos juncos muda mais; com o passo da ortográfica passava de 18% dos blocos.
  { nome: 'lago na câmera próxima', lugar: lago, perto: true, ruinsMax: 0.12 },
  { nome: 'tempestade', lugar: { ...lago, cena: { clima: 'tempestade', mes: 1, hora: 13 } } },
  // Longe do zero a posição perde precisão. O pé da maior cachoeira, que o jogo acha por regra, espelha a encosta: onde
  // quase nada se reflete, só a fase da onda já levava a conta do reflexo ao limite.
  { nome: 'água no alto da montanha', lugar: lago, montanha: 'cachoeira', erroMax: 0.15 },
];

/** Ensina a lâmina a andar o raio inteiro (`uTudo` 1) ou a não achar nada (`uTudo` 2). */
const ensinarReferencia = () => {
  const P = WebGL2RenderingContext.prototype, original = P.shaderSource;
  const trocar = (fonte, antigo, novo) => {
    if (fonte.split(antigo).length !== 2) throw new Error(`agua_raio.spec: âncora do shader mudou: ${antigo}`);
    return fonte.replace(antigo, () => novo);
  };
  P.shaderSource = function (s, fonte) {
    if (fonte.includes('vec4 aguaReflexoTela(vec3 origem') && !fonte.includes('#define AGUA_SO_RAIO')) {
      const ini = fonte.indexOf('#ifdef AGUA_SO_RAIO'), meio = fonte.indexOf('#else\n', ini);
      if (ini < 0 || meio < 0) throw new Error('agua_raio.spec: a marcha não está sob AGUA_SO_RAIO');
      fonte = `${fonte.slice(0, ini)}uniform float uTudo;\n#if 1${fonte.slice(ini + '#ifdef AGUA_SO_RAIO'.length, meio)}#endif\n#if 1\n${fonte.slice(meio + 6)}`;
      fonte = trocar(fonte, 'vec4 cena = aguaReflexoTela(vAguaMundo, dirRef);', `vec4 cena = vec4(0.0);
        if (uTudo < 0.5) cena = aguaReflexoTela(vAguaMundo, dirRef);
        else if (uTudo < 1.5) {
          float andado = aguaRaioNaCena(vAguaMundo, dirRef);
          vec3 a0, a1;
          aguaRaioNaTela(vAguaMundo, dirRef, a0, a1);
          if (andado > 0.0) cena = aguaCorDoAcerto(vAguaMundo, a0, a1, andado, aguaProfCena(aguaNaTela(a0 + a1 * andado).xy * 0.5 + 0.5));
        }`);
    }
    return original.call(this, s, fonte);
  };
};

/**
 * Compara os desenhos da água de `passos` quadros, com a câmera andando de um a outro. Liga o desenho, deixa passar dois
 * quadros e o desliga no fim, tudo na página: enquanto a resposta viaja, o jogo enfileiraria quadros desenhados.
 */
const comparar = async (passos) => {
  const LADO = 8, G = window.__GALAPAGO__, foco = G.rig.focus.clone();
  const g = window.__GALAPAGO__.pipeline.renderer.getContext(), P = WebGL2RenderingContext.prototype;
  const soma = { desenhos: 0, pintados: 0, blocos: 0, contraInteiro: 0, contraCeu: 0, blocosRuins: 0, cantos: 0, furos: 0 };
  const parados = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
  Object.assign(P, window.__glReal);
  for (let k = 0; k < 2; k++) await new Promise((r) => { requestAnimationFrame(r); });
  for (const f of ['drawElements', 'drawArrays']) {
    const d = P[f];
    P[f] = function (...a) {
      const pr = g.getParameter(g.CURRENT_PROGRAM), u = pr && g.getUniformLocation(pr, 'uTudo');
      if (!u) return d.apply(this, a);
      const [x, y, w, h] = g.getParameter(g.VIEWPORT), fundo = g.getParameter(g.COLOR_CLEAR_VALUE), mistura = g.isEnabled(g.BLEND);
      const foto = (tudo) => {
        const px = new Uint8Array(w * h * 4);
        g.uniform1f(u, tudo);
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        d.apply(this, a);
        g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
        return px;
      };
      g.disable(g.BLEND);
      const inteiro = foto(1), ceu = foto(2), jogo = foto(0);
      g.clearColor(...fundo);
      if (mistura) g.enable(g.BLEND);
      soma.desenhos++;
      const muda = (a, i) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[i + c] - ceu[i + c]))) > 4;
      for (let py = 0; py < h; py += 2) for (let px = 0; px < w; px += 2) {
        const i = (py * w + px) * 4;
        if (!jogo[i + 3] || !muda(inteiro, i)) continue;
        soma.cantos++;
        if (!muda(jogo, i)) soma.furos++;
      }
      for (let by = 0; by < h; by += LADO) for (let bx = 0; bx < w; bx += LADO) {
        const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
        let n = 0;
        for (let py = by; py < Math.min(h, by + LADO); py++) for (let px = bx; px < Math.min(w, bx + LADO); px++) {
          const i = (py * w + px) * 4, alfa = jogo[i + 3] / 255;
          if (!alfa) continue;
          n++;
          for (let c = 0; c < 3; c++) { m[c] += jogo[i + c] * alfa; m[3 + c] += inteiro[i + c] * alfa; m[6 + c] += ceu[i + c] * alfa; }
        }
        if (!n) continue;
        soma.pintados += n;
        if (n < LADO * LADO / 2) continue;
        const longe = (k) => Math.max(...[0, 1, 2].map((c) => Math.abs(m[c] - m[k + c]))) / n;
        soma.blocos++;
        soma.contraInteiro += longe(3);
        soma.contraCeu += longe(6);
        if (longe(3) > 6) soma.blocosRuins++;
      }
    };
  }
  // Sem esperar quadro: a água não anda entre os passos, só a câmera.
  for (let k = 0; k < passos; k++) {
    G.rig.focusOn(foco.x + k * 0.03, foco.y, foco.z + k * 0.017);
    G.testeGpu.desenharParado();
  }
  G.rig.focusOn(foco.x, foco.y, foco.z);
  Object.assign(P, parados);
  if (!soma.desenhos) throw new Error('nenhuma água desenhada no quadro');
  return soma;
};

test('ÁGUA: o reflexo em meia resolução fica perto do raio inteiro', async ({ page }) => {
  await page.addInitScript(ensinarReferencia);
  await semDesenho(page);
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  for (const { nome, lugar, passos = 1, erroMax = 0.35, ruinsMax = 0.02, furosMax, perto, montanha } of CENAS) await test.step(nome, async () => {
    await page.evaluate(([l, parada]) => {
      const G = window.__GALAPAGO__, m = parada && G.lugarDaMontanha(parada);
      if (parada && !m) throw new Error(`a montanha não tem ${parada}`);
      return G.mapaTestes().visitar(m ? { ...l, x: m.x, z: m.z, yaw: Math.atan2(-m.olhar[0], -m.olhar[1]) } : l);
    }, [lugar, montanha]);
    const altura = await page.evaluate((p) => {
      const { rig } = window.__GALAPAGO__, antes = rig.height;
      if (p) rig.setHeight(1);
      return antes;
    }, perto);
    const r = await page.evaluate(comparar, passos);
    await page.evaluate((a) => window.__GALAPAGO__.rig.setHeight(a), altura);
    console.log(`água, ${nome}`, JSON.stringify(r));
    expect(r.pintados, 'há água na tela').toBeGreaterThan(5000);
    expect(r.contraCeu / r.blocos, 'sem o reflexo a imagem mudaria').toBeGreaterThan(0.02);
    expect(r.contraInteiro / r.contraCeu, 'erro diante do que o reflexo pinta').toBeLessThan(erroMax);
    // Só onde há reflexo bastante para contar.
    if (furosMax) {
      expect(r.cantos, 'cantos com reflexo').toBeGreaterThan(5000);
      expect(r.furos / r.cantos, 'furos de 2 em 2 px no reflexo').toBeLessThan(furosMax);
    }
    expect(r.blocosRuins / r.blocos, 'blocos que mudam mais de 6 níveis').toBeLessThan(ruinsMax);
  });
});

/** Leva o animal ao meio da poça mais larga perto dele. */
const naPoca = () => {
  const G = window.__GALAPAGO__, a = G.agua, L = a.largura, cx = Math.round(G.corpo.pos.x / 32), cz = Math.round(G.corpo.pos.y / 32);
  let onde = null, melhor = 0;
  for (let z = Math.max(3, cz - 25); z < Math.min(a.altura - 4, cz + 25); z++) for (let x = Math.max(3, cx - 25); x < Math.min(L - 3, cx + 25); x++) {
    let n = 0;
    for (let dz = -1; dz <= 3; dz++) for (let dx = -2; dx <= 2; dx++) if (a.agua[(z + dz) * L + x + dx] > 0.02) n++;
    if (n - Math.hypot(x - cx, z - cz) * 0.01 > melhor) { melhor = n - Math.hypot(x - cx, z - cz) * 0.01; onde = [x, z]; }
  }
  if (onde) [G.corpo.pos.x, G.corpo.pos.y] = onde.map((v) => (v + 0.5) * 32);
  G.corpo.olhar.x = 1;
  G.corpo.olhar.y = 0;
  return melhor;
};

/** O mesmo quadro com e sem o reflexo do animal: quantos pixels mudam, em que retângulo, e o do reflexo (px da tela). Só desenha enquanto lê. */
const reflexoDoAnimal = () => {
  const G = window.__GALAPAGO__, r = G.pipeline.renderer, g = r.getContext(), P = WebGL2RenderingContext.prototype;
  const parados = Object.fromEntries(Object.keys(window.__glReal).map((f) => [f, P[f]]));
  Object.assign(P, window.__glReal);
  let lamina;
  G.world.wolf.root.parent.traverse((o) => { if (o.name === 'pocas_relevo') lamina = o; });
  const w = g.drawingBufferWidth, h = g.drawingBufferHeight;
  const foto = () => {
    G.testeGpu.desenharParado();
    const px = new Uint8Array(w * h * 4);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
    return px;
  };
  const com = foto(), c = r.properties.get(lamina.material).uniforms.uAguaCorpoCaixa.value, [x, y, mx, my] = [c.x, c.y, -1 / c.z, 1 / c.w];
  c.set = () => { c.x = c.y = c.z = c.w = 0; return c; };
  const sem = foto();
  delete c.set;
  Object.assign(P, parados);
  let n = 0;
  const m = [w, h, 0, 0];
  for (let i = 0; i < com.length; i += 4) {
    if (Math.max(...[0, 1, 2].map((k) => Math.abs(com[i + k] - sem[i + k]))) <= 6) continue;
    const px = (i / 4) % w, py = Math.floor(i / 4 / w);
    n++;
    m[0] = Math.min(m[0], px); m[1] = Math.min(m[1], py); m[2] = Math.max(m[2], px); m[3] = Math.max(m[3], py);
  }
  return { n, mudou: m, caixa: [(x - mx + 1) * w / 2, (y - my + 1) * h / 2, (x + mx + 1) * w / 2, (y + my + 1) * h / 2], tela: w * h };
};

test('ÁGUA: o animal do jogador aparece inteiro na poça, parado e depois de andar', async ({ page }) => {
  await semDesenho(page);
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const campo = estacoes.find((e) => e.id === 'campo');
  await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), { ...campo, yaw: 0, cena: { clima: 'tempestade', mes: 1, hora: 13, poca: true } });
  expect(await page.evaluate(naPoca), 'células de água em volta dele').toBeGreaterThan(12);
  for (const anda of [0, 0.7]) {
    await page.evaluate((d) => { window.__GALAPAGO__.corpo.pos.x -= d * 32; }, anda);
    // A malha das poças acompanha a câmera nova em pedaços.
    await page.evaluate(() => new Promise((r) => { let n = 40; const f = () => (n-- ? requestAnimationFrame(f) : r()); f(); }));
    const r = await page.evaluate(reflexoDoAnimal);
    console.log(`animal na poça, andou ${anda} u`, JSON.stringify(r));
    expect(r.n, 'pixels do reflexo').toBeGreaterThan(300);
    // Sem corte na borda e sem rastro: o que muda cabe, com folga, no retângulo do lugar de agora.
    for (const k of [0, 1]) {
      expect(r.mudou[k]).toBeGreaterThan(r.caixa[k] + 2);
      expect(r.mudou[k + 2]).toBeLessThan(r.caixa[k + 2] - 2);
    }
    // Deitado na tela, o corpo ocupa a maior parte da largura do retângulo.
    expect((r.mudou[2] - r.mudou[0]) / (r.caixa[2] - r.caixa[0])).toBeGreaterThan(0.45);
    // O custo: uma leitura por pixel, só ali.
    expect((r.caixa[2] - r.caixa[0]) * (r.caixa[3] - r.caixa[1]) / r.tela, 'parte da tela').toBeLessThan(0.06);
  }
});
