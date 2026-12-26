// DS44 — a água enxuta: a receita do teste no aparelho e a conferência dela (docs/estudos/s20fe-30/README.md).
//
//   node bench/agua_enxuta.mjs [--estacoes vagalumes,lago,alto] [--programas pasta]     em `web/`, depois de `pnpm build`
//
// No mesmo quadro parado, troca o programa da água e conta os pixels que mudam. As três versões têm os pontos de contato
// zerados (`uAguaObstN`, `uAguaEpicentrosN`), como a etapa `agua-contato` do TESTE DE GPU:
//   - `inteira`: o programa de sempre;
//   - `enxuta`: o que está zerado ou fixo naquele instante vira constante, e o compilador larga o resto;
//   - `lastro`: a enxuta com blocos que nunca rodam espalhados nela, até passar do tamanho da inteira.
// As funções de texto são as que a etapa do jogo deve levar; `--programas` guarda os textos, para medir o tamanho.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { desenhar } from '../e2e/sem_desenho.mjs';

/** O número do uniform vira constante. `valor` é texto de GLSL. */
const fixar = (f, nome, valor) => {
  const novo = f.replace(new RegExp(`uniform (?:\\w+ )?(float|vec3) ${nome};`), `const $1 ${nome} = ${valor};`);
  if (novo === f) throw new Error(`água enxuta: não achei ${nome}`);
  return novo;
};

/** A chave de cache da versão: o que foi fixado. O material é o mesmo em todo lugar, e o three guarda o programa pela chave. */
export function chaveDaAgua(nome, u) {
  const v = (n) => { const x = u[n].value; return typeof x === 'number' ? x : x.r + x.g + x.b; };
  const zerados = ['uAguaChuva', 'uAguaEpicentrosN', 'uAguaOlho', 'uAguaBrilhoSol', 'uAguaBrilhoLua', 'uAguaObstN'].map((n) => (v(n) === 0 ? 0 : 1));
  return `agua-${nome}|${zerados.join('')}|${['uAguaRefracao', 'uAguaMarolas', 'uAguaEspelhoLigado'].map(v).join('-')}`;
}

/** O fragmento da água só com o que está ligado; `u` são os uniforms do material agora. */
export function aguaEnxuta(fragmento, u) {
  let f = fragmento;
  // Estes só valem 0 ou outro número: zerados, somem; ligados, ficam como estão.
  for (const n of ['uAguaChuva', 'uAguaEpicentrosN', 'uAguaOlho']) if (u[n].value === 0) f = fixar(f, n, '0.0');
  for (const n of ['uAguaBrilhoSol', 'uAguaBrilhoLua']) if (u[n].value.r + u[n].value.g + u[n].value.b === 0) f = fixar(f, n, 'vec3(0.0)');
  // Estes são chaves do perfil: 0 ou 1.
  for (const n of ['uAguaRefracao', 'uAguaMarolas', 'uAguaEspelhoLigado']) f = fixar(f, n, u[n].value.toFixed(1));
  if (u.uAguaObstN.value === 0) {
    const novo = f.replace(/flat (?:varying|in) (?:highp )?ivec2 vPedrasAgua;/, 'const ivec2 vPedrasAgua = ivec2(0);');
    if (novo === f) throw new Error('água enxuta: não achei vPedrasAgua');
    f = novo;
  }
  return f;
}

/** O mesmo fragmento com `blocos` trechos de `linhas` contas que nunca rodam (`uLastro` é 0), espalhados pelo `main`. */
export function comLastro(fragmento, blocos = 60, linhas = 8) {
  const inicio = fragmento.search(/void main\s*\(\s*\)\s*\{/);
  if (inicio < 0) throw new Error('lastro: sem main');
  const pontos = [];
  let chave = 0, parentese = 0;
  for (let i = fragmento.indexOf('{', inicio); i < fragmento.length; i++) {
    const c = fragmento[i];
    if (c === '/' && fragmento[i + 1] === '/') { i = fragmento.indexOf('\n', i); continue; }
    if (c === '#') { i = fragmento.indexOf('\n', i); continue; }
    if (c === '{') chave++;
    else if (c === '}' && --chave === 0) break;
    else if (c === '(') parentese++;
    else if (c === ')') parentese--;
    // Só depois de uma declaração: nunca entre um `if` sem chaves e o `else` dele.
    else if (c === ';' && parentese === 0 && /[{};]\s*(?:\/\/[^\n]*\n\s*)*(?:mediump |highp )?(?:float|vec[234]) \w+ = [^;{}]*$/.test(fragmento.slice(Math.max(0, i - 400), i))) pontos.push(i + 1);
  }
  const passo = Math.max(1, pontos.length / blocos), escolhidos = pontos.filter((_, k) => Math.floor(k / passo) !== Math.floor((k - 1) / passo));
  const extra = Math.ceil((blocos * linhas) / escolhidos.length);
  let s = fragmento, n = 0;
  for (const p of escolhidos.reverse()) {
    n++;
    const contas = Array.from({ length: extra }, (_, k) => `gLastro = fract(gLastro.yzwx * ${(1.1 + n * 0.013 + k * 0.17).toFixed(3)} + gLastro * ${(0.3 + n * 0.007 + k * 0.05).toFixed(3)});`).join(' ');
    s = `${s.slice(0, p)} if (uLastro > ${n}.0) { ${contas} }${s.slice(p)}`;
  }
  // O resultado entra na cor, e a conta não parte de zero, senão o compilador larga tudo; com `uLastro` 0, soma zero.
  const fim = s.lastIndexOf('}');
  return `${s.slice(0, inicio)}uniform float uLastro;\nvec4 gLastro;\n${s.slice(inicio, fim).replace('{', '{ gLastro = gl_FragCoord;')}  gl_FragColor.rgb += gLastro.rgb * uLastro;\n}${s.slice(fim + 1)}`;
}

/** Na página: as versões no mesmo quadro parado, comparadas com a inteira. */
function comparar({ enxuta, lastro, chave: textoDaChave }) {
  const aguaEnxuta = new Function(`return ${enxuta}`)(), comLastro = new Function(`return ${lastro}`)(), chaveDaAgua = new Function(`return ${textoDaChave}`)();
  const g = window.__GALAPAGO__, r = g.pipeline.renderer, gl = r.getContext();
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  const mats = new Set();
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') for (const m of [o.material].flat()) mats.add(m); });
  const { width: w, height: h } = r.domElement, textos = {}, us = [], contatos = [];
  const quadro = (zerar = true) => {
    if (zerar) for (const u of us) { u.uAguaObstN.value = 0; u.uAguaEpicentrosN.value = 0; }
    g.testeGpu.desenharParado();
    r.setRenderTarget(null);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  g.testeGpu.desenharParado();
  for (const m of mats) { const u = r.properties.get(m).uniforms; if (u?.uAguaObstN) { us.push(u); contatos.push([u.uAguaObstN.value, u.uAguaEpicentrosN.value]); } }
  const usar = (nome) => {
    const volta = [...mats].map((m) => {
      const compilar = m.onBeforeCompile, chave = m.customProgramCacheKey;
      m.onBeforeCompile = (s, rr) => {
        compilar.call(m, s, rr);
        s.uniforms.uLastro = { value: 0 };
        if (nome !== 'inteira') s.fragmentShader = aguaEnxuta(s.fragmentShader, s.uniforms);
        if (nome === 'lastro') s.fragmentShader = comLastro(s.fragmentShader);
      };
      m.customProgramCacheKey = () => `${chave.call(m)}|${chaveDaAgua(nome, us[0])}`;
      m.needsUpdate = true;
      return () => { m.onBeforeCompile = compilar; m.customProgramCacheKey = chave; m.needsUpdate = true; };
    });
    const px = quadro();
    for (const m of mats) {
      const p = r.properties.get(m).currentProgram?.program;
      if (p) for (const sh of gl.getAttachedShaders(p)) textos[`${nome}_${m.name || 'agua'}_${m.id}.${gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER ? 'frag' : 'vert'}`] = gl.getShaderSource(sh);
    }
    volta.forEach((f) => f());
    return px;
  };
  const com = quadro(false);
  quadro();
  const base = quadro(), v = { contatos }, dif = (a, b) => { let n = 0, max = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d) n++; if (d > max) max = d; } return { pixels: n, max }; };
  // O que zerar os contatos muda: é o que o e2e das etapas pede para ver.
  v.contato = dif(base, com);
  v.repetida = dif(base, quadro());
  for (const nome of ['inteira', 'enxuta', 'lastro']) v[nome] = dif(base, usar(nome));
  // O controle: a água escondida tem de mudar o quadro, senão a comparação não vê nada.
  const vis = [];
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') { vis.push([o, o.visible]); o.visible = false; } });
  v.sem_agua = dif(base, quadro());
  vis.forEach(([o, x]) => { o.visible = x; });
  const valor = (x) => (typeof x === 'number' ? x : [x.r, x.g, x.b]);
  v.valores = us[0] && Object.fromEntries(['uAguaChuva', 'uAguaOlho', 'uAguaBrilhoSol', 'uAguaBrilhoLua', 'uAguaRefracao', 'uAguaMarolas', 'uAguaEspelhoLigado'].map((n) => [n, valor(us[0][n].value)]));
  v.erro = gl.getError();
  v.quebrados = r.info.programs.filter((p) => p.diagnostics?.runnable === false).map((p) => p.name);
  return { v, textos, tela: [w, h] };
}

if (process.argv[1].endsWith('agua_enxuta.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
  const base = await abrirPreview(), b = await abrirChromium(), pasta = arg('programas', null);
  const p = await b.newPage({ viewport: { width: 412, height: 826 }, hasTouch: true, isMobile: true });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); });
  await p.goto(`${base}?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  for (const id of arg('estacoes', 'vagalumes,lago,alto').split(',')) {
    await desenhar(p, false);
    await p.evaluate((id) => { const m = window.__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find((e) => e.id === id)); }, id);
    await desenhar(p, true);
    const funcao = `(() => { const fixar = ${fixar}; return ${aguaEnxuta}; })()`;
    const { v, textos, tela } = await p.evaluate(comparar, { enxuta: funcao, lastro: String(comLastro), chave: String(chaveDaAgua) });
    console.log(id, tela.join('x'), JSON.stringify(v));
    if (pasta) {
      mkdirSync(join(pasta, id), { recursive: true });
      for (const [n, t] of Object.entries(textos)) writeFileSync(join(pasta, id, n), t);
    }
  }
  await b.close();
  process.exit(0);
}
