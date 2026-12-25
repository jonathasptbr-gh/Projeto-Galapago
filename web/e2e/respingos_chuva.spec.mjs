/**
 * Os respingos da chuva, com o shader do próprio jogo: cada gota sai onde a regra (`sim/agua_respingos_chuva.ts`)
 * manda, a imagem muda com o tempo e só sobre a água, e sem chuva não há desenho. O programa é religado para
 * devolver a posição das gotas (transform feedback) em vários instantes do mesmo quadro.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { desenhar, semDesenho } from './sem_desenho.mjs';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../../dados/${nome}.json`, import.meta.url), 'utf8'));
const CFG = ler('agua').respingos_chuva;
const lago = ler('mapa_testes').estacoes.find((e) => e.id === 'lago');
const INSTANTES = [0, 0.05, 0.13, 0.31, 1.7];
const LADO = 4;

/** Olha os desenhos do próximo quadro: a água e os respingos. */
const olhar = (instantes) => new Promise((pronto) => {
  const g = window.__GALAPAGO__.pipeline.renderer.getContext(), P = WebGL2RenderingContext.prototype;
  const visto = { desenhos: 0, agua: 0 }, guardadas = {};
  // Uma máscara da água por tamanho de tela: o passe do raio desenha a mesma lâmina em meia resolução.
  const molhados = {};
  const lerBuffer = (pr, nome) => {
    const l = g.getAttribLocation(pr, nome), b = g.getVertexAttrib(l, g.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING), antes = g.getParameter(g.ARRAY_BUFFER_BINDING);
    g.bindBuffer(g.ARRAY_BUFFER, b);
    const d = new Float32Array(g.getBufferParameter(g.ARRAY_BUFFER, g.BUFFER_SIZE) / 4);
    g.getBufferSubData(g.ARRAY_BUFFER, 0, d);
    g.bindBuffer(g.ARRAY_BUFFER, antes);
    return { l, d };
  };
  const uniforme = (pr, nome) => { const v = g.getUniform(pr, g.getUniformLocation(pr, nome)); return v.length ? Array.from(v) : v; };
  const lerTextura = (pr) => {
    g.activeTexture(g.TEXTURE0 + uniforme(pr, 'tLamina'));
    const t = g.getParameter(g.TEXTURE_BINDING_2D), alvo = g.getParameter(g.READ_FRAMEBUFFER_BINDING), fb = g.createFramebuffer(), n = 161;
    g.bindFramebuffer(g.READ_FRAMEBUFFER, fb);
    g.framebufferTexture2D(g.READ_FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    const d = new Float32Array(n * n * 4);
    g.readPixels(0, 0, n, n, g.RGBA, g.FLOAT, d);
    g.bindFramebuffer(g.READ_FRAMEBUFFER, alvo);
    g.deleteFramebuffer(fb);
    return Array.from(d).filter((_, i) => i % 4 < 2);
  };
  /** As gotas de cada instante: `[x, y, z, w, tamanho, alfa]` por gota, com o vértice do jogo. */
  const gotas = (pr, total, n, ladrilhos, atributos) => {
    const novo = g.createProgram();
    for (const s of g.getAttachedShaders(pr)) {
      const c = g.createShader(g.getShaderParameter(s, g.SHADER_TYPE));
      g.shaderSource(c, g.getShaderSource(s));
      g.compileShader(c);
      g.attachShader(novo, c);
    }
    for (const [nome, { l }] of Object.entries(atributos)) g.bindAttribLocation(novo, l, nome);
    g.transformFeedbackVaryings(novo, ['gl_Position', 'gl_PointSize', 'vAlfa'], g.INTERLEAVED_ATTRIBS);
    g.linkProgram(novo);
    if (!g.getProgramParameter(novo, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(novo));
    const valores = [];
    for (let i = 0; i < g.getProgramParameter(pr, g.ACTIVE_UNIFORMS); i++) {
      const { name, type } = g.getActiveUniform(pr, i);
      valores.push([name, type, g.getUniform(pr, g.getUniformLocation(pr, name))]);
    }
    g.useProgram(novo);
    for (const [nome, tipo, v] of valores) {
      const l = g.getUniformLocation(novo, nome);
      if (tipo === g.FLOAT_MAT4) g.uniformMatrix4fv(l, false, v);
      else if (tipo === g.FLOAT_MAT3) g.uniformMatrix3fv(l, false, v);
      else if (tipo === g.SAMPLER_2D) g.uniform1i(l, v);
      else if (tipo === g.FLOAT) g.uniform1f(l, v);
      else if (tipo === g.FLOAT_VEC3) g.uniform3fv(l, v);
      else if (tipo === g.FLOAT_VEC4) g.uniform4fv(l, v);
      else throw new Error(`uniform ${nome} de tipo ${tipo}`);
    }
    const saida = g.createBuffer(), tempo = uniforme(pr, 'uTempo');
    g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER, 0, saida);
    g.bufferData(g.TRANSFORM_FEEDBACK_BUFFER, total * 24, g.STREAM_READ);
    g.enable(g.RASTERIZER_DISCARD);
    const quadros = instantes.map((dt) => {
      g.uniform1f(g.getUniformLocation(novo, 'uTempo'), tempo + dt);
      g.beginTransformFeedback(g.POINTS);
      guardadas.drawArraysInstanced.call(g, g.POINTS, 0, n, ladrilhos);
      g.endTransformFeedback();
      const d = new Float32Array(total * 6);
      g.getBufferSubData(g.TRANSFORM_FEEDBACK_BUFFER, 0, d);
      return { tempo: Math.fround(tempo + dt), gotas: Array.from(d) };
    });
    g.disable(g.RASTERIZER_DISCARD);
    g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    g.useProgram(pr);
    return quadros;
  };
  const gravar = () => { for (const nome of ['drawElements', 'drawArrays', 'drawArraysInstanced']) {
    const d = guardadas[nome] = P[nome];
    P[nome] = function (...a) {
      const pr = g.getParameter(g.CURRENT_PROGRAM), agua = pr && g.getUniformLocation(pr, 'uAguaRasa'), chuva = pr && g.getUniformLocation(pr, 'tLamina');
      if (!agua && !chuva) return d.apply(this, a);
      const [x, y, w, h] = g.getParameter(g.VIEWPORT), fundo = g.getParameter(g.COLOR_CLEAR_VALUE), mistura = g.isEnabled(g.BLEND);
      /** O alfa do que só este desenho pinta. */
      const foto = () => { const t=performance.now(); try { return foto_(); } finally { console.log('T foto', agua?'agua':'chuva', w, h, a[1]??a[0], Math.round(performance.now()-t)); } }; const foto_ = () => {
        const px = new Uint8Array(w * h * 4);
        g.clearColor(0, 0, 0, 0);
        g.clear(g.COLOR_BUFFER_BIT);
        d.apply(this, a);
        g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
        return Uint8Array.from({ length: w * h }, (_, i) => px[i * 4 + 3]);
      };
      g.disable(g.BLEND);
      if (agua) {
        const f = foto();
        const molhado = molhados[w + 'x' + h] ??= new Uint8Array(w * h);
        visto.agua++;
        for (let i = 0; i < f.length; i++) if (f[i]) molhado[i] = 1;
      } else {
        const [, , n, ladrilhos] = a, uT = g.getUniformLocation(pr, 'uTempo'), t = g.getUniform(pr, uT), molhado = molhados[w + 'x' + h];
        const antes = foto();
        g.uniform1f(uT, t + 0.15);
        const depois = foto();
        g.uniform1f(uT, t);
        // A gota salta por cima da beira: vale a água até 0,4 u em volta.
        const projecao = uniforme(pr, 'projectionMatrix'), r = Math.ceil(0.4 * projecao[5] * h / 2), perto = (i) => {
          const cx = i % w, cy = (i - cx) / w;
          for (let v = Math.max(0, cy - r); v <= Math.min(h - 1, cy + r); v += 2) for (let u = Math.max(0, cx - r); u <= Math.min(w - 1, cx + r); u += 2) if (molhado?.[v * w + u]) return true;
          return false;
        };
        const px = { pintados: 0, mudaram: 0, fora: 0 };
        for (let i = 0; i < antes.length; i++) {
          if (antes[i]) px.pintados++;
          if (!antes[i] !== !depois[i]) px.mudaram++;
          if ((antes[i] || depois[i]) && !perto(i)) px.fora++;
        }
        const pingo = lerBuffer(pr, 'pingo'), ladrilho = lerBuffer(pr, 'ladrilho');
        Object.assign(visto, {
          desenhos: visto.desenhos + 1, n, ladrilhos, px, projecao, vista: uniforme(pr, 'viewMatrix'), caixa: uniforme(pr, 'uCaixa'), lamina: lerTextura(pr),
          pingo: Array.from(pingo.d.slice(0, n * 4)), ladrilho: Array.from(ladrilho.d.slice(0, ladrilhos * 4)),
          quadros: gotas(pr, n * ladrilhos, n, ladrilhos, { pingo, ladrilho }),
        });
      }
      g.clearColor(...fundo);
      if (mistura) g.enable(g.BLEND);
    };
  } };
  // O nosso pedido entra na fila depois do quadro do jogo já pedido: entre os dois corre um quadro só.
  requestAnimationFrame(() => {
    gravar();
    requestAnimationFrame(() => {
      Object.assign(P, guardadas);
      pronto(visto);
    });
  });
});

const mix = (a, b, t) => a + (b - a) * t;
const fract = (v) => v - Math.floor(v);
const vezes = (m, [x, y, z, w]) => [0, 1, 2, 3].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] * w);

/** `[altura, margem]` da lâmina copiada num ponto, a conta de `CampoDaLamina.em`. */
function laminaEm({ lamina, caixa }, x, z) {
  const u = (x - caixa[0]) * caixa[2], v = (z - caixa[1]) * caixa[2], i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= 160 || j >= 160) return [0, -2];
  let y = 0, peso = 0, margem = 0;
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const n = ((j + b) * 161 + i + a) * 2, w = (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j);
    margem += w * lamina[n + 1];
    if (lamina[n + 1] > 0) { y += w * lamina[n]; peso += w; }
  }
  return peso > 0 ? [y / peso, margem] : [0, -2];
}

/** Compara as gotas do shader com a regra: quantas à vista, e a pior distância (em NDC). */
function conferir(v) {
  const r = { gotas: 0, naAgua: 0, trocadas: 0, pior: 0, piorTamanho: 0, piorAlfa: 0, noAlto: 0 };
  for (const { tempo, gotas } of v.quadros) for (let l = 0; l < v.ladrilhos; l++) for (let k = 0; k < v.n; k++) {
    const [px, pz, fase, w] = v.pingo.slice(k * 4, k * 4 + 4), [lx, lz, sx, sz] = v.ladrilho.slice(l * 4, l * 4 + 4);
    const [x, y, , cw, tamanho, alfa] = gotas.slice((l * v.n + k) * 6, (l * v.n + k + 1) * 6);
    const relogio = tempo / mix(...CFG.dura_s, fract(fase * 7.31)) + fract(fase + sx + sz), queda = Math.floor(relogio), vida = relogio - queda;
    // Na virada da queda ou na linha da margem o float da placa pode cair do outro lado.
    if (vida < 0.01 || vida > 0.99) continue;
    const q = queda % 1024, cai = [lx + LADO * fract(px + sx + q * 0.7548777), lz + LADO * fract(pz + sz + q * 0.5698403)];
    const [altura, margem] = laminaEm(v, ...cai);
    if (Math.abs(margem - CFG.margem[0]) < 0.01) continue;
    r.gotas++;
    const molhada = margem >= CFG.margem[0];
    if (molhada !== alfa > 0) r.trocadas++;
    if (!molhada || !(alfa > 0)) continue;
    r.naAgua++;
    const sorte = fract(w), t = Math.min(1, Math.max(0, (margem - CFG.margem[0]) / (CFG.margem[1] - CFG.margem[0])));
    const cabe = 0.35 + 0.65 * t * t * (3 - 2 * t), rumo = 6.2831853 * (Math.floor(w) / CFG.gotas + px + 0.25 * sorte), anda = CFG.espalha * (0.4 + 0.6 * sorte) * cabe * vida;
    const sobe = mix(...CFG.salto, sorte * sorte) * cabe * 4 * vida * (1 - vida);
    const c = vezes(v.projecao, vezes(v.vista, [cai[0] + Math.cos(rumo) * anda, altura + 0.01 + sobe, cai[1] + Math.sin(rumo) * anda, 1]));
    if (sobe > 0.1) r.noAlto++;
    r.pior = Math.max(r.pior, Math.abs(x / cw - c[0] / c[3]), Math.abs(y / cw - c[1] / c[3]));
    r.piorAlfa = Math.max(r.piorAlfa, Math.abs(alfa - CFG.opacidade * (1 - 0.6 * vida * vida)));
    r.piorTamanho = Math.max(r.piorTamanho, 1 - tamanho);
  }
  return r;
}

test('RESPINGOS DA CHUVA: cada gota onde a regra manda, só na água, e nada sem chuva', async ({ page }) => {
  page.on('console', m=>m.text().startsWith('T ')&&console.log(m.text()));
  await semDesenho(page);
  await page.addInitScript(() => {
    const P = WebGL2RenderingContext.prototype;
    for (const n of Object.getOwnPropertyNames(P)) {
      const d = Object.getOwnPropertyDescriptor(P, n);
      if (typeof d.value !== 'function' || n.startsWith('draw')) continue;
      P[n] = function (...a) { const t = performance.now(), r = d.value.apply(this, a), ms = performance.now() - t; if (ms > 300) console.log('T gl', n, Math.round(ms), a.filter((v) => typeof v !== 'object').join(','), new Error().stack.split('\n').slice(2, 6).map((l) => l.trim().slice(0, 90)).join(' | ')); return r; };
    }
    window.__fila = () => { const g = window.__GALAPAGO__.pipeline.renderer.getContext(), t = performance.now(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); return Math.round(performance.now() - t); };
    let u = 0, q = 0; const f = (t) => { q++; if (t - u > 300) console.log('T quadro longo', q, Math.round(t - u)); u = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
  });
  await page.goto('/?ensaio=1&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  let t0=Date.now(); const T=(n)=>{console.log('T',n,Date.now()-t0);t0=Date.now();};
  const quadro = async (clima) => {
 T('antes');
    // A cópia da água leva alguns quadros: 60 sobram.
    await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l, 60), { ...lago, cena: { clima, mes: 1, hora: 14 } });
    T('visitar'); await desenhar(page, true); T('ligar');
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
    T('2 rAF'); const v = await page.evaluate(olhar, INSTANTES);
    T('olhar'); await desenhar(page, false); T('desligar'); if (process.env.FILA) console.log('T fila', await page.evaluate(() => window.__fila())); T('fila lida');
    return v;
  };
  const chovendo = await quadro('tempestade'), r = conferir(chovendo);
  console.log('respingos', JSON.stringify({ n: chovendo.n, ladrilhos: chovendo.ladrilhos, agua: chovendo.agua, ...chovendo.px, ...r }));
  expect(chovendo.desenhos, 'uma chamada só').toBe(1);
  expect(chovendo.agua, 'há água na tela').toBeGreaterThan(0);
  expect(r.naAgua).toBeGreaterThan(500);
  expect(r.noAlto, 'gotas no alto do salto').toBeGreaterThan(50);
  expect(r.trocadas, 'gota fora da água, ou água sem a gota dela').toBe(0);
  expect(r.pior, 'distância da regra, em meia tela').toBeLessThan(0.002);
  expect(r.piorAlfa).toBeLessThan(0.02);
  expect(r.piorTamanho, 'nenhuma gota menor que 1 px').toBeLessThanOrEqual(0);
  expect(chovendo.px.pintados, 'gotas na imagem').toBeGreaterThan(300);
  expect(chovendo.px.mudaram, 'a imagem muda com o tempo').toBeGreaterThan(chovendo.px.pintados / 2);
  expect(chovendo.px.fora, 'pixels longe da água').toBe(0);
  const garoa = await quadro('garoa');
  expect(garoa.desenhos).toBe(1);
  expect(garoa.n, 'a garoa tem poucos').toBeLessThan(chovendo.n / 3);
  const limpo = await quadro('limpo');
  expect(limpo.agua, 'a água segue na tela').toBeGreaterThan(0);
  expect(limpo.desenhos, 'sem chuva, nenhum desenho').toBe(0);
});
