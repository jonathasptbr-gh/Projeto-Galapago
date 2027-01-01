// DS44 — quanto cada material custa no fragmento, contado no quadro de verdade das estações do ensaio.
//
//   node bench/custo_fragmento.mjs [--estacoes lago,campo] [--saida arq.json] [--programas pasta]
//        [--pesos pesos.json] [--largura 412 --altura 826] [--busca modo=artistico] [--antes "código da página"]
//     em `web/`, depois de `pnpm build`. O tamanho padrão é o do segundo aparelho: alvo de 720 × 1444.
//
// Cada fragmento compilado leva um contador próprio: ele soma as leituras de textura que FEZ (laço e desvio contam pelo
// que rodou) e as escreve no lugar da cor, num alvo de números com vírgula que divide a profundidade com o alvo de verdade.
// Cada chamada do quadro é desenhada três vezes, com o estado de GL dela:
//   - `rodou`: contra a profundidade de antes dela, sem `discard` (o fragmento que se descarta também roda);
//   - `pintou`: com `discard` e gravando a profundidade (o que o quadro seguinte da fila encontra);
//   - `cobriu`: sem teste de profundidade: o que rodaria sem rejeição nenhuma.
// A placa de vídeo real fica entre `rodou` e `cobriu`. Sem GPU: contagem vale, tempo não. Fora do CI.
//
// `--programas` guarda o vértice e o fragmento de cada programa usado; `pesos_fragmento.mjs` faz deles o arquivo de
// `--pesos`, com que o terceiro número deixa de ser a leitura de sombra e passa a ser o peso das contas, e o vértice
// também se conta. Depois de um `discard` as leituras param de contar, mas o peso não. `--antes` roda antes de contar, com o jogo em `g`, e pode devolver a função que desfaz.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { desenhar } from '../e2e/sem_desenho.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };

/** A chave de um programa: o resumo do texto dele. */
export const resumo = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };

/** Na página, antes do jogo: o contador em todo fragmento e o registro do que foi criado. */
function instalar({ pesos, chave }) {
  const resumo = new Function(`return ${chave}`)();
  const P = WebGL2RenderingContext.prototype, G = WebGL2RenderingContext, real = {};
  const C = (window.__custo = { ligado: false, grupos: new Map(), programas: new Map(), alvo: () => 'outro', dono: () => ['?', '?'], vertices: () => Infinity });
  const fontes = new WeakMap(), partes = new WeakMap(), texturas = new WeakMap(), tamanhos = new WeakMap();
  const trocar = (f, novo) => { real[f] = P[f]; P[f] = novo; };

  /** Envolve cada leitura em `(contador++, leitura)`, com o parêntese que fecha. */
  const LEITURAS = /\b(texture|texture2D|textureLod|texture2DLodEXT|textureGrad|texture2DGradEXT|textureProj|texelFetch|textureCube|textureOffset)\s*\(/g;
  const contado = (src, conta) => {
    const sombras = new Set([...src.matchAll(/sampler2DShadow\s+(\w+)/g)].map((m) => m[1]));
    const abre = [], fecha = [];
    for (const m of src.matchAll(LEITURAS)) {
      let i = m.index + m[0].length, n = 1;
      for (; i < src.length && n; i++) n += src[i] === '(' ? 1 : src[i] === ')' ? -1 : 0;
      const primeiro = /^\s*(\w+)/.exec(src.slice(m.index + m[0].length))?.[1];
      abre.push([m.index, sombras.has(primeiro) ? '(_cSombra += _cVivo, ' : '(_cTex += _cVivo, ']);
      fecha.push([i, ')']);
    }
    let s = '', de = 0;
    // No mesmo índice, fecha antes de abrir.
    for (const [i, t] of [...fecha.map((f) => [...f, 0]), ...abre.map((a) => [...a, 1])].sort((a, b) => a[0] - b[0] || a[2] - b[2])) { s += src.slice(de, i) + t; de = i; }
    s += src.slice(de);
    s = s.replace(/\bdiscard\s*;/g, '{ _cVivo = 0; if (_cModo < 2) discard; }').replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/, 'void _cMain()');
    const saida = /^\s*(?:layout\s*\(\s*location\s*=\s*0\s*\)\s*)?out\s+(?:highp |mediump |lowp )?\s*vec4\s+(\w+)\s*;/m.exec(s)?.[1];
    const topo = [], linhas = s.split('\n');
    while (linhas.length && /^\s*(#(version|extension).*|\/\/.*)?$/.test(linhas[0])) topo.push(linhas.shift());
    const nome = saida ?? '_cSaida';
    return `${topo.join('\n')}\nprecision highp float;\nprecision highp int;\nuniform highp int _cModo;\nhighp int _cAlu = 0;\nin highp float _cvAlu;\nhighp int _cTex = 0;\nhighp int _cSombra = 0;\nhighp int _cVivo = 1;\n${saida ? '' : 'layout(location = 0) out highp vec4 _cSaida;\n'}${linhas.join('\n')}
void main() { if (_cModo == 4) { ${nome} = vec4(1.0, _cvAlu, 0.0, 0.0); return; } _cMain(); if (_cModo > 0) ${nome} = vec4(1.0, float(_cTex), float(${conta ? '_cAlu' : '_cSombra'}), float(1 - _cVivo)); }`;
  };
  /** O vértice leva a conta dele ao fragmento; no modo 4 cada vértice é um ponto, espalhado para a soma não perder casas. */
  const verticeContado = (src) => {
    const topo = [], linhas = src.replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/, 'void _cMain()').split('\n');
    while (linhas.length && /^\s*(#(version|extension).*|\/\/.*)?$/.test(linhas[0])) topo.push(linhas.shift());
    return `${topo.join('\n')}\nprecision highp float;\nprecision highp int;\nuniform highp int _cModo;\nhighp int _cAlu = 0;\nout highp float _cvAlu;\n${linhas.join('\n')}
void main() { _cMain(); _cvAlu = float(_cAlu); if (_cModo == 4) { gl_Position = vec4((vec2(gl_VertexID & 31, gl_InstanceID & 31) + 0.5) / 128.0, 0.0, 1.0); gl_PointSize = 1.0; } }`;
  };
  trocar('shaderSource', function (sh, src) {
    fontes.set(sh, src);
    const frag = this.getShaderParameter(sh, G.SHADER_TYPE) === G.FRAGMENT_SHADER;
    if (!src.includes('#version 300 es')) return real.shaderSource.call(this, sh, src);
    const q = pesos?.[frag ? 'frag' : 'vert'][resumo(src)];
    return real.shaderSource.call(this, sh, frag ? contado(q ?? src, !!q) : verticeContado(q ?? src));
  });
  trocar('attachShader', function (p, sh) {
    const e = partes.get(p) ?? {};
    e[this.getShaderParameter(sh, G.SHADER_TYPE) === G.FRAGMENT_SHADER ? 'frag' : 'vert'] = fontes.get(sh);
    partes.set(p, e);
    real.attachShader.call(this, p, sh);
  });

  // O que cada textura é: formato, tamanho e níveis.
  const ligada = (gl, alvo) => gl.getParameter(alvo === G.TEXTURE_2D ? G.TEXTURE_BINDING_2D : alvo === G.TEXTURE_2D_ARRAY ? G.TEXTURE_BINDING_2D_ARRAY : alvo === G.TEXTURE_3D ? G.TEXTURE_BINDING_3D : G.TEXTURE_BINDING_CUBE_MAP);
  const nomeDe = new Map(Object.getOwnPropertyNames(G).filter((k) => /^(RGBA?|RG|R|SRGB|DEPTH)[\dA-Z_]*\d/.test(k)).map((k) => [G[k], k]));
  trocar('texStorage2D', function (alvo, niveis, formato, w, h) { const t = ligada(this, alvo); if (t) texturas.set(t, { formato: nomeDe.get(formato) ?? formato, w, h, niveis }); real.texStorage2D.call(this, alvo, niveis, formato, w, h); });
  trocar('texImage2D', function (...a) {
    const t = ligada(this, a[0]);
    if (t && a[1] === 0 && a.length >= 9) texturas.set(t, { formato: nomeDe.get(a[2]) ?? a[2], w: a[3], h: a[4], niveis: 1 });
    real.texImage2D.apply(this, a);
  });
  trocar('renderbufferStorage', function (alvo, f, w, h) { const r = this.getParameter(G.RENDERBUFFER_BINDING); if (r) tamanhos.set(r, { w, h }); real.renderbufferStorage.call(this, alvo, f, w, h); });

  /** Os alvos de contagem de um alvo do jogo: três cores de números, a mesma profundidade. */
  const alvos = new Map();
  const alvosDe = (gl, fb) => {
    let a = alvos.get(fb);
    if (a) return a;
    let prof = null, tipo = null, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, ponto = 0;
    if (fb) {
      for (const p of [G.DEPTH_ATTACHMENT, G.COLOR_ATTACHMENT0]) {
        const t = gl.getFramebufferAttachmentParameter(G.DRAW_FRAMEBUFFER, p, G.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE);
        if (!t) continue;
        const o = gl.getFramebufferAttachmentParameter(G.DRAW_FRAMEBUFFER, p, G.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME);
        const q = texturas.get(o) ?? tamanhos.get(o);
        if (q) ({ w, h } = q);
        if (p !== G.COLOR_ATTACHMENT0 && !prof) [prof, tipo, ponto] = [o, t, p];
      }
    }
    const lerFb = gl.getParameter(G.READ_FRAMEBUFFER_BINDING), tex = gl.getParameter(G.TEXTURE_BINDING_2D), grande = w * h > 4e6;
    a = { w, h, prof: !!prof, fbs: [], tex: [] };
    for (let k = 0; k < 3; k++) {
      const t = gl.createTexture(), f = gl.createFramebuffer();
      gl.bindTexture(G.TEXTURE_2D, t);
      real.texStorage2D.call(gl, G.TEXTURE_2D, 1, grande ? G.RGBA16F : G.RGBA32F, w, h);
      gl.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.NEAREST);
      gl.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, G.NEAREST);
      gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, f);
      gl.framebufferTexture2D(G.DRAW_FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, t, 0);
      if (prof) {
        if (tipo === G.TEXTURE) gl.framebufferTexture2D(G.DRAW_FRAMEBUFFER, ponto, G.TEXTURE_2D, prof, 0);
        else gl.framebufferRenderbuffer(G.DRAW_FRAMEBUFFER, ponto, G.RENDERBUFFER, prof);
      }
      if (gl.checkFramebufferStatus(G.DRAW_FRAMEBUFFER) !== G.FRAMEBUFFER_COMPLETE) throw new Error(`alvo de contagem incompleto: ${w}x${h}`);
      a.fbs.push(f);
      a.tex.push(t);
    }
    gl.bindTexture(G.TEXTURE_2D, tex);
    gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, fb);
    gl.bindFramebuffer(G.READ_FRAMEBUFFER, lerFb);
    alvos.set(fb, a);
    return a;
  };

  /** Soma o alvo inteiro: blocos de 32 × 32 num alvo pequeno, lido de volta. */
  let soma = null;
  const LADO = 32;
  const somar = (gl, t, w, h) => {
    if (!soma) {
      const p = gl.createProgram();
      for (const [tipo, src] of [[G.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }'],
        [G.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nuniform highp sampler2D t;\nout vec4 s;\nvoid main() { ivec2 o = ivec2(gl_FragCoord.xy) * ${LADO}, m = textureSize(t, 0); s = vec4(0.0);\nfor (int j = 0; j < ${LADO}; j++) for (int i = 0; i < ${LADO}; i++) { ivec2 q = o + ivec2(i, j); if (q.x < m.x && q.y < m.y) s += texelFetch(t, q, 0); } }`]]) {
        const s = gl.createShader(tipo);
        real.shaderSource.call(gl, s, src);
        gl.compileShader(s);
        real.attachShader.call(gl, p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, G.LINK_STATUS)) throw new Error('soma não compilou');
      soma = { p, vao: gl.createVertexArray(), alvos: new Map() };
    }
    const W = Math.ceil(w / LADO), H = Math.ceil(h / LADO), k = `${W}x${H}`;
    let a = soma.alvos.get(k);
    if (!a) {
      a = { t: gl.createTexture(), f: gl.createFramebuffer(), px: new Float32Array(W * H * 4) };
      gl.bindTexture(G.TEXTURE_2D, a.t);
      real.texStorage2D.call(gl, G.TEXTURE_2D, 1, G.RGBA32F, W, H);
      gl.bindFramebuffer(G.FRAMEBUFFER, a.f);
      gl.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, a.t, 0);
      soma.alvos.set(k, a);
    }
    gl.bindFramebuffer(G.FRAMEBUFFER, a.f);
    gl.useProgram(soma.p);
    gl.activeTexture(G.TEXTURE0);
    gl.bindVertexArray(soma.vao);
    gl.bindTexture(G.TEXTURE_2D, t);
    gl.viewport(0, 0, W, H);
    real.drawArrays.call(gl, G.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, W, H, G.RGBA, G.FLOAT, a.px);
    const r = [0, 0, 0, 0];
    for (let i = 0; i < a.px.length; i++) r[i & 3] += a.px[i];
    return r;
  };

  let pontos = null;
  const verticesDe = (gl) => {
    if (pontos) return pontos;
    pontos = { t: gl.createTexture(), f: gl.createFramebuffer() };
    gl.activeTexture(G.TEXTURE0);
    gl.bindTexture(G.TEXTURE_2D, pontos.t);
    real.texStorage2D.call(gl, G.TEXTURE_2D, 1, G.RGBA32F, 128, 128);
    gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, pontos.f);
    gl.framebufferTexture2D(G.DRAW_FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, pontos.t, 0);
    return pontos;
  };

  const ESTADOS = ['BLEND', 'DEPTH_TEST', 'SCISSOR_TEST', 'CULL_FACE', 'STENCIL_TEST', 'POLYGON_OFFSET_FILL'];
  /** O estado de GL que a contagem mexe, e a volta dele. */
  const guardar = (gl) => {
    const unidade = gl.getParameter(G.ACTIVE_TEXTURE);
    gl.activeTexture(G.TEXTURE0);
    const g = (k) => gl.getParameter(G[k]), on = ESTADOS.map((e) => gl.isEnabled(G[e]));
    const s = { fd: g('DRAW_FRAMEBUFFER_BINDING'), fr: g('READ_FRAMEBUFFER_BINDING'), p: g('CURRENT_PROGRAM'), vao: g('VERTEX_ARRAY_BINDING'), vp: g('VIEWPORT'),
      cm: g('COLOR_WRITEMASK'), dm: g('DEPTH_WRITEMASK'), df: g('DEPTH_FUNC'), eq: [g('BLEND_EQUATION_RGB'), g('BLEND_EQUATION_ALPHA')], pk: g('PIXEL_PACK_BUFFER_BINDING'), cor: g('COLOR_CLEAR_VALUE'),
      bf: [g('BLEND_SRC_RGB'), g('BLEND_DST_RGB'), g('BLEND_SRC_ALPHA'), g('BLEND_DST_ALPHA')], tex: g('TEXTURE_BINDING_2D') };
    s.on = on;
    s.voltar = () => {
      ESTADOS.forEach((e, i) => (on[i] ? gl.enable(G[e]) : gl.disable(G[e])));
      gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, s.fd);
      gl.bindFramebuffer(G.READ_FRAMEBUFFER, s.fr);
      gl.useProgram(s.p);
      gl.bindVertexArray(s.vao);
      gl.activeTexture(G.TEXTURE0);
      gl.bindTexture(G.TEXTURE_2D, s.tex);
      gl.activeTexture(unidade);
      gl.viewport(...s.vp);
      gl.colorMask(...s.cm);
      gl.depthMask(s.dm);
      gl.depthFunc(s.df);
      gl.blendEquationSeparate(...s.eq);
      gl.blendFuncSeparate(...s.bf);
      gl.clearColor(...s.cor);
      gl.bindBuffer(G.PIXEL_PACK_BUFFER, s.pk);
    };
    return s;
  };

  const ids = new Map();
  const programaDe = (p) => {
    let id = ids.get(p);
    if (id === undefined) {
      const { vert = '', frag = '' } = partes.get(p) ?? {};
      ids.set(p, (id = resumo(frag + vert)));
      C.programas.set(id, { vert, frag });
    }
    return id;
  };
  const samplersDe = (gl, p) => {
    const r = {};
    for (let i = 0, n = gl.getProgramParameter(p, G.ACTIVE_UNIFORMS); i < n; i++) {
      const u = gl.getActiveUniform(p, i), alvo = { [G.SAMPLER_2D]: 'TEXTURE_BINDING_2D', [G.SAMPLER_2D_SHADOW]: 'TEXTURE_BINDING_2D', [G.SAMPLER_2D_ARRAY]: 'TEXTURE_BINDING_2D_ARRAY' }[u.type];
      if (!alvo) continue;
      gl.activeTexture(G.TEXTURE0 + gl.getUniform(p, gl.getUniformLocation(p, u.name)));
      const t = gl.getParameter(G[alvo]), q = t && texturas.get(t);
      if (q) r[u.name] = `${q.formato} ${q.w}x${q.h} n${q.niveis}`;
    }
    return r;
  };

  let aberto = null;
  /** Fecha o grupo em curso: soma os alvos dele. */
  C.fechar = (gl) => {
    if (!aberto) return;
    const { g, a } = aberto, s = guardar(gl);
    aberto = null;
    for (const e of ESTADOS) gl.disable(G[e]);
    gl.colorMask(true, true, true, true);
    gl.bindBuffer(G.PIXEL_PACK_BUFFER, null);
    a.tex.forEach((t, k) => somar(gl, t, a.w, a.h).forEach((v, i) => { g[['rodou', 'pintou', 'cobriu'][k]][i] += v; }));
    s.voltar();
  };

  for (const [f, conta] of [['drawArrays', (a) => [a[2], 1]], ['drawElements', (a) => [a[1], 1]], ['drawArraysInstanced', (a) => [a[2], a[3]]], ['drawElementsInstanced', (a) => [a[1], a[4]]], ['drawRangeElements', (a) => [a[3], 1]]]) {
    trocar(f, function (...a) {
      const gl = this;
      if (!C.ligado) return real[f].apply(gl, a);
      const s = guardar(gl), passe = C.alvo(), [cat, nome] = C.dono(), prog = programaDe(s.p), alvo = alvosDe(gl, s.fd);
      const estado = `${s.on[1] ? s.df : 'sem'}${s.dm ? '+grava' : ''}${s.on[0] ? '+mistura' : ''}${s.cm[0] ? '' : '+semcor'}`, chave = [passe, cat, nome, prog, estado].join('|');
      if (aberto && (aberto.chave !== chave || aberto.a !== alvo)) C.fechar(gl);
      let g = C.grupos.get(chave);
      if (!g) {
        C.grupos.set(chave, (g = { passe, cat, nome, prog, estado, alvo: [alvo.w, alvo.h], ordem: C.grupos.size, chamadas: 0, vertices: 0, triangulos: 0, rodou: [0, 0, 0, 0], pintou: [0, 0, 0, 0], cobriu: [0, 0, 0, 0], vertice: [0, 0], texturas: samplersDe(gl, s.p) }));
        gl.activeTexture(G.TEXTURE0);
      }
      const [n, inst] = conta(a);
      g.chamadas++;
      g.vertices += n * inst;
      if (a[0] === G.TRIANGLES) g.triangulos += (n * inst) / 3;
      const onde = gl.getUniformLocation(s.p, '_cModo'), novo = !aberto;
      aberto = { chave, g, a: alvo };
      gl.enable(G.BLEND);
      gl.blendEquation(G.FUNC_ADD);
      gl.blendFunc(G.ONE, G.ONE);
      gl.colorMask(true, true, true, true);
      gl.clearColor(0, 0, 0, 0);
      if (novo) for (const fb of alvo.fbs) {
        gl.disable(G.SCISSOR_TEST);
        gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, fb);
        gl.clear(G.COLOR_BUFFER_BIT);
        if (s.on[2]) gl.enable(G.SCISSOR_TEST);
      }
      // cobriu (sem teste), rodou (contra o que já está), pintou (o desenho de verdade, que deixa a profundidade).
      for (const [k, modo] of [[2, 3], [0, 2], [1, 1]]) {
        gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, alvo.fbs[k]);
        gl.uniform1i(onde, modo);
        gl.depthMask(k === 1 && s.dm);
        if (k === 2) gl.disable(G.DEPTH_TEST);
        else if (s.on[1]) gl.enable(G.DEPTH_TEST);
        real[f].apply(gl, a);
      }
      // O vértice: a mesma chamada em pontos, no alvo da soma pequena; a média por vértice vale para os vértices dela.
      if (pesos && a[0] === G.TRIANGLES) {
        const v = verticesDe(gl);
        gl.bindFramebuffer(G.DRAW_FRAMEBUFFER, v.f);
        for (const e of ESTADOS) gl.disable(G[e]);
        gl.enable(G.BLEND);
        gl.viewport(0, 0, 128, 128);
        gl.clearBufferfv(G.COLOR, 0, [0, 0, 0, 0]);
        gl.uniform1i(onde, 4);
        real[f].call(gl, G.POINTS, ...a.slice(1));
        gl.uniform1i(onde, 0);
        gl.disable(G.BLEND);
        const [nv, alu] = somar(gl, v.t, 128, 128), unicos = Math.min(n, C.vertices()) * inst;
        g.vertice[0] += unicos;
        g.vertice[1] += (unicos * alu) / Math.max(1, nv);
      }
      gl.useProgram(s.p);
      gl.uniform1i(onde, 0);
      s.voltar();
      // A cor de verdade só entra nos alvos menores: a lâmina lê no da água as distâncias que decidem a conta do traço.
      // No resto, o contador já gravou a profundidade, e nenhuma conta depende da cor.
      if (passe.startsWith('alvo ')) real[f].apply(gl, a);
    });
  }
}

/** Na página: um quadro parado inteiro (sombra refeita), contado. */
function contarQuadro(antes) {
  const g = window.__GALAPAGO__, C = window.__custo, r = g.pipeline.renderer, gl = r.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) throw new Error('sem alvo de números com mistura');
  const desfazer = antes ? new Function('g', antes)(g) : null;
  const original = r.renderBufferDirect;
  let dono = ['tela', 'passe'], vertices = Infinity;
  r.renderBufferDirect = function (cam, cena, geo, mat, obj, grupo) {
    const nomes = [obj.name, obj.parent?.name ?? ''];
    dono = [mat.name || mat.type, (nomes[0] || nomes[1] || obj.type).replace(/-?\d+/g, '#')];
    vertices = geo.getAttribute('position')?.count ?? Infinity;
    original.call(this, cam, cena, geo, mat, obj, grupo);
  };
  C.vertices = () => vertices;
  C.dono = () => dono;
  C.alvo = () => {
    const t = r.getRenderTarget(), p = g.pipeline;
    return !t ? 'tela' : t === p.target ? 'cena' : t === p.meioTarget ? 'meio' : Math.max(t.width, t.height) > 1500 ? 'sombra' : `alvo ${t.width}x${t.height}`;
  };
  // Um quadro sem contar põe no lugar o que o de antes deixou (a cópia do fundo).
  g.testeGpu.desenharParado();
  C.grupos.clear();
  C.programas.clear();
  const copias = [], P = WebGL2RenderingContext.prototype, reais = {};
  for (const f of ['copyTexSubImage2D', 'copyTexImage2D', 'blitFramebuffer', 'clear']) {
    reais[f] = P[f];
    P[f] = function (...a) { if (C.ligado && f !== 'clear') { C.fechar(this); copias.push(`${f} em ${C.alvo()}`); } return reais[f].apply(this, a); };
  }
  C.ligado = true;
  try {
    // O censo das instâncias manda refazer o mapa de sombra e desenha um quadro.
    g.visibilidade.instancias();
    C.fechar(gl);
  } finally {
    C.ligado = false;
    Object.assign(P, reais);
    r.renderBufferDirect = original;
    desfazer?.();
  }
  const erro = gl.getError();
  return { tamanho: g.pipeline.getSize(), mapa: g.world.sun.shadow.mapSize.toArray(), erro, copias, grupos: [...C.grupos.values()], programas: Object.fromEntries(C.programas) };
}

if (process.argv[1].endsWith('custo_fragmento.mjs')) {
  const base = await abrirPreview(), b = await abrirChromium(), saida = {}, pasta = arg('programas', null);
  const p = await b.newPage({ viewport: { width: Number(arg('largura', 412)), height: Number(arg('altura', 826)) }, hasTouch: true, isMobile: true });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error(m.text().slice(0, 600)); });
  await p.addInitScript(instalar, { pesos: arg('pesos', null) ? JSON.parse(readFileSync(arg('pesos', null), 'utf8')) : null, chave: String(resumo) });
  await p.goto(`${base}?ensaio=1${arg('busca', '') && `&${arg('busca', '')}`}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  const todas = await p.evaluate(() => window.__GALAPAGO__.mapaTestes().cfg.estacoes.map((e) => e.id));
  for (const id of arg('estacoes', todas.join(',')).split(',')) {
    const t0 = Date.now();
    await desenhar(p, false);
    const v = await p.evaluate((id) => { const m = window.__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find((e) => e.id === id)); }, id);
    await desenhar(p, true);
    const { programas, ...r } = await p.evaluate(contarQuadro, arg('antes', null));
    saida[id] = { ...r, visita: v };
    if (pasta) {
      mkdirSync(pasta, { recursive: true });
      for (const [k, q] of Object.entries(programas)) for (const l of ['vert', 'frag']) writeFileSync(join(pasta, `${k}.${l}`), q[l]);
    }
    console.error(`${id}: ${Math.round((Date.now() - t0) / 1000)} s${v.pronto ? '' : ' NÃO FICOU PRONTO'}${r.erro ? ` erro de GL ${r.erro}` : ''}`);
    if (arg('saida', null)) writeFileSync(arg('saida', null), JSON.stringify(saida));
  }
  await b.close();
  if (!arg('saida', null)) console.log(JSON.stringify(saida, null, 1));
  process.exit(0);
}
