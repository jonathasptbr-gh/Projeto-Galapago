// Protótipo da água em resolução menor (docs/estudos/agua-meia/README.md). Fora do jogo: troca os programas na página.
//
//   node bench/agua_meia.mjs [--estacoes lago,margem] [--fatores 1.5,2,3] [--folga 1] [--saida pasta]
//        [--na-agua 1]     põe a criatura na água rasa mais perto antes de comparar
//        [--ir corredeira]  em vez das estações, um lugar do TELEPORTE no mundo da semente 42
//        [--cheia 0.08] [--perto perspectiva|ortografica]     meia cheia; o zoom mais perto
//        [--passos 4]      anda com a câmera 1 pixel por quadro e mede a cintilação
//   node bench/agua_meia.mjs --codigo 2 [--folga 1]     o texto para `custo_fragmento.mjs --antes`
//     em `web/`, depois de `pnpm build`.
//
// A cor da água é `A + K × fundo`: nada nela depende do fundo a não ser essa conta, no fim. Então:
//   1. `agua_prof`: a profundidade da cena vai ao alvo menor, sempre a mais longe de cada bloco;
//   2. `agua_baixa`: o programa inteiro da água roda no alvo menor e grava A, K e (desvio da refração, distância à margem);
//   3. `agua_compor`: a mesma malha, em 720p e com o teste de profundidade da cena, lê os três com filtro, lê o fundo
//      em 720p e recorta a margem pela distância. Pedra, planta e bicho cortam a água no pixel cheio.
// As funções de texto são as que uma etapa do jogo deve levar.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { desenhar } from '../e2e/sem_desenho.mjs';

/**
 * Na página: monta o protótipo. `ligar()` troca a água de agora e devolve a função que desfaz a troca; `soltar()` apaga
 * alvo e programas. Um teste em blocos liga e desliga muitas vezes, e só solta no fim: refazê-los mediria a compilação.
 * `fator`: pixels da tela por pixel da água, em cada lado.
 */
export function preparar(g, { fator, folga }) {
  const r = g.pipeline.renderer, p = g.pipeline, Malha = p.quad.constructor, Alvo = p.target.constructor, Sombreador = p.material.constructor;
  const trocar = (f, de, por) => {
    const novo = f.replace(de, () => por);
    if (novo === f) throw new Error(`água em meia resolução: não achei ${de}`);
    return novo;
  };
  const w = Math.round(p.target.width / fator), h = Math.round(p.target.height / fator);
  const alvo = new Alvo(w, h, { count: 3, stencilBuffer: false, colorSpace: 'srgb', minFilter: 1006, magFilter: 1006, generateMipmaps: false });
  alvo.textures[2].colorSpace = '';
  const us = { tAguaA: { value: alvo.textures[0] }, tAguaK: { value: alvo.textures[1] }, tAguaD: { value: alvo.textures[2] } };

  /** O programa inteiro, sem ler o fundo nem recortar a margem. */
  const fragmentoBaixa = (f) => {
    f = trocar(f, 'void main() {', `layout(location = 1) out highp vec4 saiK;
layout(location = 2) out highp vec4 saiD;
void main() {
  vec3 kFundo = vec3(0.0); vec2 desvioB = vec2(0.0); float dMargemB = 1.0;`);
    f = trocar(f, 'recorte = smoothstep(-0.02, 0.05, dMargem);', 'dMargemB = dMargem;');
    // Dois pixels do alvo para fora da linha d'água: o filtro da composição precisa de vizinho.
    f = trocar(f, 'if (NO_QUADRADO(aguaCobertura) <= 0.0) discard;', 'if (NO_QUADRADO(max(dMargemB + 0.04 + 2.0 * fwidth(vMargemAgua), 0.0)) <= 0.0) discard;');
    f = trocar(f, /vec2 desvio = normalAgua\.xz[\s\S]*?outgoingLight = fundo \* transm \+ corpoAgua \* \(1\.0 - transm\);/, `desvioB = normalAgua.xz * clamp(profAgua * 5.0, 0.0, 1.0);
      kFundo = transm * (1.0 + caustica * 0.65);
      outgoingLight = corpoAgua * (1.0 - transm);`);
    const risco = /corEspuma = mix\(corEspuma, outgoingLight, ([\d.]+) \* soRisco \* soRisco\);/.exec(f);
    f = trocar(f, risco[0], `${risco[0]}\n    kFundo *= mix(1.0, ${risco[1]} * soRisco * soRisco, aguaEspumaLinha);`);
    f = trocar(f, 'diffuseColor.a = alfaTotal * aguaCobertura;', 'diffuseColor.a = alfaTotal * aguaCobertura;\n    kFundo *= (1.0 - forcaRef) * alfaCorpo / max(alfaTotal, 1e-4);');
    return trocar(f, '#include <dithering_fragment>', `#include <dithering_fragment>
#ifdef USE_FOG
  kFundo *= 1.0 - fogFactor;
#endif
  saiK = vec4(kFundo / 1.7, gl_FragColor.a);
  saiD = vec4(desvioB / 1.6 + 0.5, (dMargemB + 0.1) * 2.0, gl_FragColor.a);`);
  };
  /** Só a composição. Sem \`discard\`: o early-Z da chamada fica. */
  const fragmentoCompor = (f) => `${f.slice(0, f.indexOf('void main() {'))}
uniform sampler2D tAguaA, tAguaK, tAguaD;
void main() {
  vec2 uv = gl_FragCoord.xy / uAguaTela;
  // As três cores estão multiplicadas pela cobertura: o pixel vazio do alvo menor não pesa.
  vec4 d = texture2D(tAguaD, uv);
  float inv = 1.0 / max(d.a, 0.004);
  vec2 desvio = (d.rg * inv - 0.5) * 1.6 * uAguaRefracaoForca;
  vec4 fundoAqui = texture2D(tAguaFundo, uv), fundoDesv = texture2D(tAguaFundo, uv + desvio);
  vec3 fundo = mix(fundoAqui.rgb, fundoDesv.rgb, step(fundoAqui.a, 0.5) * step(fundoDesv.a, 0.5));
  gl_FragColor = vec4((texture2D(tAguaA, uv).rgb + texture2D(tAguaK, uv).rgb * 1.7 * fundo) * inv,
    vColor.a * opacity * smoothstep(-0.02, 0.05, d.b * inv * 0.5 - 0.1) * step(0.004, d.a));
}`;

  const pares = new Map();
  const variantes = (orig) => {
    let v = pares.get(orig);
    if (v) return v;
    const fazer = (nome, mudar) => {
      const m = new orig.constructor().copy(orig);
      m.name = nome;
      m.defines = { ...orig.defines }; // O `copy` do three não os leva, e sem eles somem a beira viva e o espelho.
      m.onBeforeCompile = (s, rr) => { orig.onBeforeCompile(s, rr); Object.assign(s.uniforms, us); mudar(s); };
      m.customProgramCacheKey = () => `${nome}|${orig.customProgramCacheKey()}`;
      return m;
    };
    v = {
      baixa: fazer('agua_baixa', (s) => { s.fragmentShader = fragmentoBaixa(s.fragmentShader); }),
      compor: fazer('agua_compor', (s) => {
        s.fragmentShader = fragmentoCompor(s.fragmentShader);
        s.vertexShader = trocar(s.vertexShader, 'vPedrasAgua = pedrasDoVertice(vAguaXZ);', 'vPedrasAgua = ivec2(0);');
      }),
    };
    // A cheia e as poças mudam estes dois no material do jogo, a qualquer hora.
    for (const m of [v.baixa, v.compor]) for (const k of ['opacity', 'visible']) Object.defineProperty(m, k, { get: () => orig[k] });
    pares.set(orig, v);
    return v;
  };

  // A mais longe do bloco: pedra na frente só apaga o pixel da água onde o bloco inteiro é pedra. O filtro da
  // composição pode achar vizinho vazio, que não pesa. Com `folga` 1 o bloco pega um pixel em volta: mais água, mesma imagem.
  const prof = new Sombreador({
    name: 'agua_prof', depthFunc: 1, depthTest: true, depthWrite: true, colorWrite: false, uniforms: { tProf: { value: null }, uFator: { value: fator }, uFolga: { value: folga } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform highp sampler2D tProf;
uniform highp float uFator;
uniform highp int uFolga;
void main() {
  ivec2 fim = textureSize(tProf, 0) - 1, de = ivec2(floor((gl_FragCoord.xy - 0.5) * uFator + 0.001)) - uFolga, ate = ivec2(ceil((gl_FragCoord.xy + 0.5) * uFator - 0.001)) - 1 + uFolga;
  float d = 0.0;
  for (int y = de.y; y <= ate.y; y++) { for (int x = de.x; x <= ate.x; x++) { d = max(d, texelFetch(tProf, clamp(ivec2(x, y), ivec2(0), fim), 0).x); } }
  gl_FragDepth = min(1.0, d + 0.0005);
}`,
  });
  const quad = new Malha(p.quad.geometry, prof), cor = p.corBruma.clone();

  const desenharBaixa = (cena, camera) => {
    const cenaAlvo = r.getRenderTarget(), alfa = r.getClearAlpha();
    prof.uniforms.tProf.value = cenaAlvo.depthTexture;
    r.setRenderTarget(alvo);
    r.getClearColor(cor);
    r.setClearColor(0, 0);
    r.clear(true, true, false);
    r.setClearColor(cor, alfa);
    r.renderBufferDirect(p.quadCamera, null, quad.geometry, prof, quad, null);
    for (const { object: o, geometry, group } of r.renderLists.get(cena, 0).transparent) {
      if (!antes.has(o)) continue;
      const { baixa } = variantes(antes.get(o).orig);
      o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
      o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
      r.renderBufferDirect(camera, cena, geometry, baixa, o, group);
    }
    r.setRenderTarget(cenaAlvo);
  };

  const antes = new Map();
  let quadroFeito = -1;
  const ligar = () => {
    let raiz = g.world.sun;
    while (raiz.parent) raiz = raiz.parent;
    raiz.traverse((o) => {
      if (o.name !== 'lago_rio' && o.name !== 'pocas_relevo') return;
      const orig = o.material, gancho = o.onBeforeRender;
      antes.set(o, { orig, gancho });
      o.material = variantes(orig).compor;
      o.onBeforeRender = (rr, cena, camera, ...resto) => {
        gancho(rr, cena, camera, ...resto);
        // Uma vez por quadro, na primeira água trocada: outra, ainda sem troca, pode ter sido desenhada antes.
        if (quadroFeito === r.info.render.frame) return;
        quadroFeito = r.info.render.frame;
        desenharBaixa(cena, camera);
      };
    });
    return () => {
      for (const [o, { orig, gancho }] of antes) { o.material = orig; o.onBeforeRender = gancho; }
      antes.clear();
    };
  };
  const soltar = () => {
    for (const v of pares.values()) { v.baixa.dispose(); v.compor.dispose(); }
    prof.dispose();
    alvo.dispose();
  };
  return { ligar, soltar };
}

/** Na página: a criatura vai à água rasa mais perto dela (px da simulação = célula × 32), e o jogo corre uns quadros. */
async function porNaAgua() {
  const g = window.__GALAPAGO__, a = g.agua, x0 = g.corpo.pos.x / 32, z0 = g.corpo.pos.y / 32;
  let melhor = null, perto = Infinity;
  for (let z = 2; z < a.altura - 2; z++) for (let x = 2; x < a.largura - 2; x++) {
    const d = Math.hypot(x + 0.5 - x0, z + 0.5 - z0);
    if (d >= perto || Math.abs(a.agua[z * a.largura + x] - 0.3) > 0.06) continue;
    [perto, melhor] = [d, [x, z]];
  }
  if (melhor) { g.corpo.pos.x = (melhor[0] + 0.5) * 32; g.corpo.pos.y = (melhor[1] + 0.5) * 32; }
  for (let i = 0; i < 40; i++) await new Promise((ok) => requestAnimationFrame(ok));
  return { melhor, perto, agora: [g.corpo.pos.x / 32, g.corpo.pos.y / 32] };
}

/** Na página: a cheia começa em `f` (0..1); a meia altura, a lâmina do rio e a da grade se misturam. */
async function encher(f) {
  const { agua } = window.__GALAPAGO__;
  agua.cheia = f;
  agua.aplicarCheia(f * 0.15);
  for (let i = 0; i < 40; i++) await new Promise((ok) => requestAnimationFrame(ok));
  return agua.cheia;
}

/** Na página: o mesmo quadro parado sem e com o protótipo, em PNG, e o quanto muda. */
function comparar({ texto, fatores, folga, passos }) {
  const preparar = new Function(`return ${texto}`)(), g = window.__GALAPAGO__, r = g.pipeline.renderer, gl = r.getContext(), tela = r.domElement;
  const quadro = () => {
    g.testeGpu.desenharParado();
    const c = document.createElement('canvas');
    [c.width, c.height] = [tela.width, tela.height];
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(tela, 0, 0);
    return { px: x.getImageData(0, 0, c.width, c.height).data, png: c.toDataURL('image/png') };
  };
  const dif = (a, b) => {
    const n = [0, 0, 0];
    let soma = 0;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      soma += d;
      [0, 8, 24].forEach((t, k) => { if (d > t) n[k]++; });
    }
    return { mudou: n[0], mais_de_8: n[1], mais_de_24: n[2], media: +(soma / (a.length / 4)).toFixed(3) };
  };
  // Andando: a câmera vai 1 pixel para o lado por quadro. Realinhado, o que ainda muda é cintilação.
  const andar = () => {
    const c = g.testeGpu.ctx.camera(), casa = c.position.clone(), e = c.matrixWorld.elements, px = (c.right - c.left) / c.zoom / tela.width, r = [0, 0, 0];
    let a = quadro().px;
    for (let k = 1; k <= passos; k++) {
      c.position.set(casa.x + e[0] * px * k, casa.y + e[1] * px * k, casa.z + e[2] * px * k);
      const b = quadro().px, L = tela.width;
      for (let y = 0; y < tela.height; y++) for (let x = 1; x < L; x++) {
        const i = (y * L + x) * 4, j = i - 4, d = Math.max(Math.abs(a[i] - b[j]), Math.abs(a[i + 1] - b[j + 1]), Math.abs(a[i + 2] - b[j + 2]));
        r[0] += d / passos / (L * tela.height);
        if (d > 8) r[1] += 1 / passos;
        if (d > 24) r[2] += 1 / passos;
      }
      a = b;
    }
    c.position.copy(casa);
    c.updateMatrixWorld();
    return { media: +r[0].toFixed(3), mais_de_8: Math.round(r[1]), mais_de_24: Math.round(r[2]) };
  };
  // Dois quadros à toa: o primeiro ainda compila e refaz o espelho.
  quadro();
  quadro();
  const base = quadro(), fotos = { antes: base.png }, v = { tela: [tela.width, tela.height], repetida: dif(base.px, quadro().px) };
  if (passos) v.andando = andar();
  for (const f of fatores) {
    const prototipo = preparar(g, { fator: f, folga }), desfazer = prototipo.ligar();
    quadro();
    const q = quadro();
    v[f] = dif(base.px, q.px);
    fotos[`fator${f}`] = q.png;
    if (passos) v[f].andando = andar();
    desfazer();
    quadro();
    // Em blocos, liga e desliga sem soltar: religado, o quadro tem de ser o mesmo.
    const deNovo = prototipo.ligar();
    v[f].religado = dif(q.px, quadro().px).mudou;
    deNovo();
    prototipo.soltar();
  }
  v.desfeito = dif(base.px, quadro().px);
  v.erro = gl.getError();
  v.quebrados = r.info.programs.filter((q) => q.diagnostics?.runnable === false).map((q) => `${q.name}: ${q.diagnostics.fragmentShader.log}`);
  return { v, fotos };
}

if (process.argv[1].endsWith('agua_meia.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
  const folga = Number(arg('folga', '0')), codigo = arg('codigo', null);
  if (codigo) {
    console.log(`const p = (${preparar})(g, { fator: ${Number(codigo)}, folga: ${folga} }), d = p.ligar(); return () => { d(); p.soltar(); };`);
    process.exit(0);
  }
  const base = await abrirPreview(), b = await abrirChromium(), pasta = arg('saida', null);
  const p = await b.newPage({ viewport: { width: 412, height: 826 }, hasTouch: true, isMobile: true });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 1500)); });
  const ir = arg('ir', null);
  // Nem todo lugar que o jogo sabe achar tem botão em ⚙: o do RIO faz as vezes.
  if (ir && ir !== 'rio') await p.route((u) => u.searchParams.has('semente'), async (rota) => {
    const resposta = await rota.fetch(), texto = await resposta.text();
    await rota.fulfill({ response: resposta, body: texto.includes(`id="ir_${ir}"`) ? texto : texto.replace('id="ir_rio"', `id="ir_${ir}"`) });
  });
  await p.goto(`${base}?${ir ? 'semente=42' : 'ensaio=1'}&debug=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction((ir) => (ir ? window.__GALAPAGO__?.testeGpu : window.__GALAPAGO__?.mapaTestes?.()), ir, { timeout: 300_000 });
  for (const id of ir ? [ir] : arg('estacoes', 'lago').split(',')) {
    await desenhar(p, false);
    if (!ir) await p.evaluate((id) => { const m = window.__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find((e) => e.id === id)); }, id);
    if (ir) {
      const botao = `ir_${ir}`;
      await p.evaluate((b) => document.getElementById(b).click(), botao);
      const disse = await p.waitForFunction((b) => /.*(TOQUE DE NOVO|: N[AO] ).*/.exec(document.getElementById(b).textContent)?.[0], botao, { timeout: 240_000 });
      if (/NÃO ACHEI/.test(await disse.jsonValue())) throw new Error(`o teleporte não achou ${ir}`);
      await p.waitForTimeout(4000);
    }
    if (arg('na-agua', null)) console.log(id, 'na água:', JSON.stringify(await p.evaluate(porNaAgua)));
    if (arg('cheia', null)) console.log(id, 'cheia:', JSON.stringify(await p.evaluate(encher, Number(arg('cheia', '0')))));
    if (arg('perto', null)) await p.evaluate((sim) => { window.__GALAPAGO__.testeGpu.ctx.chegarPerto(sim); }, arg('perto', null) === 'perspectiva');
    await desenhar(p, true);
    const { v, fotos } = await p.evaluate(comparar, { texto: String(preparar), fatores: arg('fatores', '1.5,2').split(',').map(Number), folga, passos: Number(arg('passos', '0')) });
    console.log(id, JSON.stringify(v));
    if (pasta) {
      mkdirSync(pasta, { recursive: true });
      for (const [n, u] of Object.entries(fotos)) writeFileSync(join(pasta, `${id}_${n}.png`), Buffer.from(u.split(',')[1], 'base64'));
    }
  }
  await b.close();
  process.exit(0);
}
