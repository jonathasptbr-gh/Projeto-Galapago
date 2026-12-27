import * as THREE from 'three';

/*
 * CONFERÊNCIA DO MAPA DE SOMBRA GUARDADO (AC6b, 2026-12-16; só prova e captura).
 *
 * Lê a profundidade do mapa de sombra do sol: `copiar` guarda o mapa de agora
 * (cópia de profundidade, como a reserva do remendo) e `comparar` lê duas
 * cópias texel a texel num retângulo (um passe que escreve as duas
 * profundidades num alvo de ponto flutuante, lido de volta). A prova do teto
 * (`e2e/sombra_teto.spec.mjs`) compara o mapa guardado depois de N remendos
 * com o redesenho completo do mesmo instante, na mesma pose.
 *
 * Nada aqui roda no jogo: só quem chama (`__GALAPAGO__.conferenciaSombra`).
 */

export interface CopiaMapa {
  alvo: THREE.WebGLRenderTarget;
  largura: number;
  altura: number;
}

export interface Comparacao {
  /** Texels comparados, quantos têm algo desenhado (profundidade entre 0 e 1 nos dois) e quantos diferem (qualquer bit). */
  texels: number;
  desenhados: number;
  diferentes: number;
  /** Os que diferem só porque falta num deles quem está depois da vista, na luz: não contam em `diferentes`. */
  depoisDaVista: number;
  /** Maior diferença de profundidade e um texel diferente (mapa), ou `null`. */
  maiorDif: number;
  exemplo: [number, number] | null;
}

const VERTICE = `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAGMENTO = `uniform highp sampler2D tA;
uniform highp sampler2D tB;
uniform ivec2 origem;
layout(location = 0) out highp vec4 saida;
void main() {
  ivec2 t = ivec2(gl_FragCoord.xy) + origem;
  saida = vec4(texelFetch(tA, t, 0).r, texelFetch(tB, t, 0).r, 0.0, 1.0);
}`;

export function criarConferenciaSombra(renderer: THREE.WebGLRenderer): {
  /** Sem `mapa`, o do sol (na mistura, o novo). */
  copiar(sol: THREE.DirectionalLight, mapa?: THREE.RenderTarget): CopiaMapa | null;
  /** `contorno`: trios (a, b, c); só conta o texel (u, v) com `a·u + b·v + c ≥ 0` em todos. `depois`: quartetos (a, b, c, d); a diferença não conta quando o mais perto da luz dos dois, na profundidade p, tem `a·u + b·v + c·p + d < 0` nalgum. */
  comparar(a: CopiaMapa, b: CopiaMapa, regiao: readonly [number, number, number, number], contorno?: readonly number[] | null, depois?: readonly number[]): Comparacao;
  soltar(c: CopiaMapa): void;
} {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTICE,
    fragmentShader: FRAGMENTO,
    uniforms: { tA: { value: null }, tB: { value: null }, origem: { value: [0, 0] } },
    depthTest: false,
    depthWrite: false,
  });
  // `ivec2` no GLSL: o three manda a lista com `uniform2iv`.
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const cena = new THREE.Scene();
  cena.add(quad);
  const camera = new THREE.OrthographicCamera();

  const fb = (alvo: THREE.RenderTarget): WebGLFramebuffer => {
    const f = (renderer.properties.get(alvo) as { __webglFramebuffer?: WebGLFramebuffer }).__webglFramebuffer;
    if (!f) throw new Error('conferência: alvo sem framebuffer');
    return f;
  };

  return {
    copiar(sol, dado) {
      const mapa = dado ?? sol.shadow.map;
      const dt = mapa?.depthTexture;
      if (!mapa || !dt) return null;
      const prof = new THREE.DepthTexture(mapa.width, mapa.height, dt.type);
      prof.format = dt.format;
      const alvo = new THREE.WebGLRenderTarget(mapa.width, mapa.height, { depthTexture: prof });
      renderer.initRenderTarget(alvo);
      const st = renderer.state;
      st.setScissorTest(false);
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(mapa));
      st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb(alvo));
      gl.blitFramebuffer(0, 0, mapa.width, mapa.height, 0, 0, mapa.width, mapa.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      return { alvo, largura: mapa.width, altura: mapa.height };
    },

    comparar(a, b, regiao, contorno = null, depois = []) {
      const alem = (u: number, v: number, p: number): boolean => {
        for (let i = 0; i < depois.length; i += 4) if (depois[i] * u + depois[i + 1] * v + depois[i + 2] * p + depois[i + 3] < 0) return true;
        return false;
      };
      const dentro = (u: number, v: number): boolean => {
        for (let i = 0; contorno !== null && i < contorno.length; i += 3) if (contorno[i] * u + contorno[i + 1] * v + contorno[i + 2] < 0) return false;
        return true;
      };
      const x0 = Math.max(0, regiao[0]), y0 = Math.max(0, regiao[1]);
      const x1 = Math.min(a.largura, b.largura, regiao[2]), y1 = Math.min(a.altura, b.altura, regiao[3]);
      const w = x1 - x0, h = y1 - y0;
      const r: Comparacao = { texels: 0, desenhados: 0, diferentes: 0, depoisDaVista: 0, maiorDif: 0, exemplo: null };
      if (w <= 0 || h <= 0) return r;
      const saida = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false });
      material.uniforms.tA.value = a.alvo.depthTexture;
      material.uniforms.tB.value = b.alvo.depthTexture;
      material.uniforms.origem.value = [x0, y0];
      const antes = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.setRenderTarget(saida);
        renderer.render(cena, camera);
        const px = new Float32Array(w * h * 4);
        renderer.readRenderTargetPixels(saida, 0, 0, w, h, px);
        for (let i = 0; i < w * h; i++) {
          if (contorno !== null && !dentro(x0 + (i % w) + 0.5, y0 + Math.floor(i / w) + 0.5)) continue;
          r.texels++;
          const da = px[i * 4], db = px[i * 4 + 1];
          if (da > 0 && da < 1 && db > 0 && db < 1) r.desenhados++;
          if (da === db) continue;
          if (alem(x0 + (i % w) + 0.5, y0 + Math.floor(i / w) + 0.5, Math.min(da, db))) {
            r.depoisDaVista++;
            continue;
          }
          r.diferentes++;
          const d = Math.abs(da - db);
          if (d > r.maiorDif || r.exemplo === null) {
            r.maiorDif = Math.max(r.maiorDif, d);
            r.exemplo = [x0 + (i % w), y0 + Math.floor(i / w)];
          }
        }
      } finally {
        renderer.setRenderTarget(antes);
        renderer.autoClear = autoClear;
        saida.dispose();
      }
      return r;
    },

    soltar(c) {
      c.alvo.depthTexture?.dispose();
      c.alvo.dispose();
    },
  };
}
