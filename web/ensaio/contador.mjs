/** Conta as leituras de textura dos fragmentos da água e do espelho: cada leitura do shader soma 1, e o desenho extra é lido de volta. */
export const ensinarContador = () => {
  const P = WebGL2RenderingContext.prototype, original = P.shaderSource;
  const contada = (s) => {
    const re = /\b(texture2D|textureLod|texture|texelFetch)\s*\(/g;
    let saida = '', i = 0, m;
    while ((m = re.exec(s))) {
      const linha = s.lastIndexOf('\n', m.index) + 1;
      if (/^\s*#/.test(s.slice(linha, m.index)) || /^\s*\/\//.test(s.slice(linha, m.index))) continue;
      let k = re.lastIndex, fundo = 1;
      while (fundo) { const c = s[k++]; if (c === '(') fundo++; else if (c === ')') fundo--; }
      saida += `${s.slice(i, m.index)}(nLidas += 1.0, ${m[1]}(`;
      saida += `${contada(s.slice(re.lastIndex, k - 1))}))`;
      i = re.lastIndex = k;
    }
    return saida + s.slice(i);
  };
  P.shaderSource = function (sh, s) {
    const agua = s.includes('float aguaRaioNaCena(vec3 origem'), esp = s.includes('uniform vec3 uEspLuz;');
    if ((agua || esp) && this.getShaderParameter(sh, this.SHADER_TYPE) === this.FRAGMENT_SHADER) {
      let c = contada(s);
      if (esp) c = c.replace(/\bdiscard\b/g, '{ if (uContar < 0.5) discard; }');
      const f = c.lastIndexOf('}');
      c = `${c.slice(0, f)}  if (uContar > 0.5) gl_FragColor = vec4(nLidas / 255.0, 1.0 / 255.0, 0.0, 1.0);\n}`;
      const p = c.indexOf('precision highp float;');
      s = `${c.slice(0, p)}precision highp float;\nuniform float uContar;\nfloat nLidas = 0.0;\n${c.slice(p + 22)}`;
    }
    return original.call(this, sh, s);
  };
  /** Desenha um quadro e devolve { agua, raio, espelho }: leituras e fragmentos. */
  window.__contar = (quadro) => {
    const g = window.__GALAPAGO__.pipeline.renderer.getContext(), r = {};
    const reais = {};
    for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const d = reais[f] = P[f];
      P[f] = function (...a) {
        const pr = g.getParameter(g.CURRENT_PROGRAM), u = pr && g.getUniformLocation(pr, 'uContar');
        if (!u) return d.apply(this, a);
        const esp = !!g.getUniformLocation(pr, 'uEspLuz'), [x, y, w, h] = g.getParameter(g.VIEWPORT);
        // O alvo do jogo fica guardado: conta-se num alvo à parte, com a profundidade só na água (que a cena cobre).
        const fb = g.getParameter(g.FRAMEBUFFER_BINDING), mistura = g.isEnabled(g.BLEND), teste = g.isEnabled(g.DEPTH_TEST);
        const px = new Uint8Array(w * h * 4), fundo = g.getParameter(g.COLOR_CLEAR_VALUE), masc = g.getParameter(g.DEPTH_WRITEMASK);
        g.uniform1f(u, 1);
        g.depthMask(false);
        if (esp) {
          const t = g.createTexture(), nb = g.createFramebuffer(), at = g.getParameter(g.TEXTURE_BINDING_2D);
          g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
          g.bindTexture(g.TEXTURE_2D, at);
          g.bindFramebuffer(g.FRAMEBUFFER, nb); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
          g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
          const eq = [g.BLEND_SRC_RGB, g.BLEND_DST_RGB, g.BLEND_SRC_ALPHA, g.BLEND_DST_ALPHA].map((k) => g.getParameter(k));
          g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); g.disable(g.DEPTH_TEST);
          d.apply(this, a);
          g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
          g.blendFuncSeparate(...eq); g.bindFramebuffer(g.FRAMEBUFFER, fb); g.deleteFramebuffer(nb); g.deleteTexture(t);
        } else {
          g.disable(g.BLEND); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
          d.apply(this, a);
          g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
          if (w < window.__GALAPAGO__.pipeline.getSize().w) g.clear(g.COLOR_BUFFER_BIT);
        }
        g.clearColor(...fundo); (mistura ? g.enable : g.disable).call(g, g.BLEND); (teste ? g.enable : g.disable).call(g, g.DEPTH_TEST);
        g.depthMask(masc); g.uniform1f(u, 0);
        const k = esp ? 'espelho' : w < window.__GALAPAGO__.pipeline.getSize().w ? 'raio' : 'agua', s = r[k] ??= { lidas: 0, frag: 0, desenhos: 0 };
        for (let i = 0; i < px.length; i += 4) { s.lidas += px[i]; s.frag += px[i + 1]; }
        s.desenhos++;
        return d.apply(this, a);
      };
    }
    try { quadro(); } finally { Object.assign(P, reais); }
    return r;
  };
};
