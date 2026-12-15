// Lote 9 (estudo GEO, itens 2 e 3): o que a câmera e o sol NUNCA veem do tronco.
//
// Para cada tronco com copa T3, desenha (raster por software, sem GPU) o tronco e
// a copa de todas as direções possíveis e marca os triângulos do tronco que
// ganham ao menos um pixel; os outros podem sair quando a copa está cheia.
//
// - Tela: pitch da câmera de 35° a 60° (`controls.ts`), giro livre (a árvore
//   gira à toa), e a razão largura/altura da instância (`flora_plano`: 0,67 a
//   1,57) muda a inclinação vista no espaço da malha. Só as faces da frente (a
//   casca é `FrontSide`). A copa é a T3 com o recorte do atlas no mip 0 (o mip
//   de longe só engrossa a folha) e os billboards virados para a câmera.
// - Sombra: a luz de 2° a 88° de elevação (`luz_elevacao_minima_graus` é 3), só
//   as faces de trás (o three desenha o `FrontSide` com `BackSide` no mapa), o
//   billboard virado para a luz; o material de profundidade não tem vento.
// - Folga: na tela a copa pode andar `folga` (u da malha) em qualquer rumo
//   horizontal em relação ao tronco (o tronco curva com o vento forte e a copa
//   translada com a brisa); a copa é "erodida" por essa elipse na tela e
//   empurrada para trás na profundidade. O tronco contra ele mesmo tem a folga
//   `folgaTronco`. Tudo mais `erosao` px pelo passo da amostragem.
// - Abaixo da base da copa (o `y0` do resumo) nada sai: é o fuste à vista, e é
//   ali que o jogo engrossa o pé (`sim/tronco_grosso`).
//
// O jogo só usa o corte quando a copa está cheia e parada o bastante (ver
// `web/src/flora_corte.ts`); fora disso desenha o tronco inteiro.

export const CORTE = Object.freeze({
  tela: { elevacoes: [35, 40, 45, 50, 55, 60], giros: 48, folga: 0.6, folgaTronco: 0.2, pxPorU: 64 },
  sombra: { elevacoes: Array.from({ length: 22 }, (_, i) => 2 + i * 4), giros: 48, folga: 0.15, folgaTronco: 0.05, pxPorU: 64 },
  razoes: [0.67, 1, 1.57],
  erosao: 2,
});

const INF = Infinity;

/** Projeção ortográfica: base da vista para elevação `el` e giro `az` (graus). */
export function vista(el, az) {
  const e = (el * Math.PI) / 180, a = (az * Math.PI) / 180;
  // Para onde a câmera está (a partir do alvo), unitário.
  const d = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
  const f = [-d[0], -d[1], -d[2]];
  // direita = f × cima; cima da vista = direita × f (como o lookAt do three com up = y).
  let r = [-f[2], 0, f[0]];
  const nr = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / nr, 0, r[2] / nr];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { d, f, r, u, sinEl: Math.sin(e), cosEl: Math.cos(e) };
}

/** Máximo móvel 1D (janela 2k+1, van Herk / Gil-Werman) em `buf` de `n` itens com passo `passo`. */
function maxMovel(src, dst, n, passo, base, k, g, h) {
  if (k <= 0) { for (let i = 0; i < n; i++) dst[base + i * passo] = src[base + i * passo]; return; }
  const w = 2 * k + 1;
  const m = Math.ceil((n + 2 * k) / w) * w;
  for (let i = 0; i < m; i++) {
    const j = i - k;
    const v = j >= 0 && j < n ? src[base + j * passo] : INF;
    g[i] = i % w === 0 ? v : Math.max(g[i - 1], v);
  }
  for (let i = m - 1; i >= 0; i--) {
    const j = i - k;
    const v = j >= 0 && j < n ? src[base + j * passo] : INF;
    h[i] = i % w === w - 1 || i === m - 1 ? v : Math.max(h[i + 1], v);
  }
  for (let i = 0; i < n; i++) dst[base + i * passo] = Math.max(h[i], g[i + 2 * k]);
}
/** Máximo num retângulo (2kx+1) × (2ky+1) em volta de cada pixel; fora da imagem conta como vazio (+∞). */
export function maxRetangulo(z, W, H, kx, ky) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  const g = new Float64Array(Math.max(W, H) + 4 * Math.max(kx, ky) + 8), h = new Float64Array(g.length);
  for (let y = 0; y < H; y++) maxMovel(z, tmp, W, 1, y * W, kx, g, h);
  for (let x = 0; x < W; x++) maxMovel(tmp, out, H, W, x, ky, g, h);
  return out;
}

/**
 * Raster de um triângulo (centros de pixel, arestas inclusivas): chama
 * `frag(indice, z, l0, l1, l2)` em cada pixel coberto; `frag` devolve `true` para parar.
 */
function rasterTri(ax, ay, az, bx, by, bz, cx, cy, cz, W, H, frag) {
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (area === 0) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  const inv = 1 / area;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-7 || w1 < -1e-7 || w2 < -1e-7) continue;
      if (frag(y * W + x, w0 * az + w1 * bz + w2 * cz, w0, w1, w2)) return;
    }
  }
}

/** Alfa do atlas por bilinear (ClampToEdge, v para baixo: `flipY` falso no jogo). */
function alfaAtlas(atlas, u, v) {
  const W = atlas.largura, H = atlas.altura, px = atlas.rgba;
  const fx = Math.min(W - 1, Math.max(0, u * W - 0.5)), fy = Math.min(H - 1, Math.max(0, v * H - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const a = (x, y) => px[(y * W + x) * 4 + 3] / 255;
  return (a(x0, y0) * (1 - tx) + a(x1, y0) * tx) * (1 - ty) + (a(x0, y1) * (1 - tx) + a(x1, y1) * tx) * ty;
}

/** O winding do `makeGeometry` (Godot horário → three anti-horário): troca os vértices 1 e 2. */
function trocaWinding(arr, tam) {
  const a = Float64Array.from(arr);
  for (let t = 0; t + 3 * tam - 1 < a.length; t += 3 * tam) for (let k = 0; k < tam; k++) {
    const x = a[t + tam + k]; a[t + tam + k] = a[t + 2 * tam + k]; a[t + 2 * tam + k] = x;
  }
  return a;
}

/**
 * Os triângulos do tronco que ganham pixel em alguma direção.
 * `tronco`: { v } da malha; `copa`: { v, uv, b } da T3; `atlas`: { largura, altura, rgba };
 * `y0`: base da copa (abaixo dela nada sai). Devolve { tela, sombra } (Uint8Array, 1 = fica).
 */
export function calcularCorte(tronco, copa, atlas, y0, cfg = CORTE, passes = ['tela', 'sombra']) {
  const tv = trocaWinding(tronco.v, 3);
  const nt = tv.length / 9;
  const cv = trocaWinding(copa.v, 3), cuv = trocaWinding(copa.uv, 2), cb = trocaWinding(copa.b, 4);
  const nc = cv.length / 9;
  const fixo = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) if (Math.min(tv[t * 9 + 1], tv[t * 9 + 4], tv[t * 9 + 7]) < y0) fixo[t] = 1;
  const saida = {};
  for (const passe of passes) {
    const p = cfg[passe];
    const fica = fixo.slice();
    for (const razao of cfg.razoes) for (const el of p.elevacoes) for (let gi = 0; gi < p.giros; gi++) {
      desenharVista(passe === 'sombra', vista(el, (360 * gi) / p.giros), razao, p, cfg.erosao, tv, nt, cv, cuv, cb, nc, atlas, fica);
    }
    saida[passe] = fica;
  }
  return saida;
}

function desenharVista(sombra, V, razao, p, erosao, tv, nt, cv, cuv, cb, nc, atlas, fica) {
  const P = p.pxPorU;
  const proj = (x, y, z) => {
    const wx = x * razao, wz = z * razao;
    return [
      (wx * V.r[0] + wz * V.r[2]) * P,
      (wx * V.u[0] + y * V.u[1] + wz * V.u[2]) * P,
      wx * V.f[0] + y * V.f[1] + wz * V.f[2],
    ];
  };
  // Limites da vista (tronco e copa, com o billboard aberto).
  let mx = INF, my = INF, Mx = -INF, My = -INF;
  const sc = new Float64Array(nc * 9);
  for (let i = 0; i < nc * 3; i++) {
    const q = proj(cv[i * 3], cv[i * 3 + 1], cv[i * 3 + 2]);
    const lado = cb[i * 4 + 2];
    if (lado > 0) { q[0] += cb[i * 4] * lado * razao * P; q[1] += cb[i * 4 + 1] * lado * razao * P; }
    sc[i * 3] = q[0]; sc[i * 3 + 1] = q[1]; sc[i * 3 + 2] = q[2];
  }
  const st = new Float64Array(nt * 9);
  for (let i = 0; i < nt * 3; i++) {
    const q = proj(tv[i * 3], tv[i * 3 + 1], tv[i * 3 + 2]);
    st[i * 3] = q[0]; st[i * 3 + 1] = q[1]; st[i * 3 + 2] = q[2];
  }
  for (const s of [sc, st]) for (let i = 0; i < s.length; i += 3) {
    mx = Math.min(mx, s[i]); Mx = Math.max(Mx, s[i]); my = Math.min(my, s[i + 1]); My = Math.max(My, s[i + 1]);
  }
  const pad = 4;
  const W = Math.ceil(Mx - mx) + 2 * pad, H = Math.ceil(My - my) + 2 * pad;
  const ox = -mx + pad, oy = -my + pad;
  for (const s of [sc, st]) for (let i = 0; i < s.length; i += 3) { s[i] += ox; s[i + 1] += oy; }

  // 1. Copa: profundidade mais perto, com o recorte do atlas.
  const zc = new Float32Array(W * H).fill(INF);
  for (let t = 0; t < nc; t++) {
    const o = t * 9, ou = t * 6;
    rasterTri(sc[o], sc[o + 1], sc[o + 2], sc[o + 3], sc[o + 4], sc[o + 5], sc[o + 6], sc[o + 7], sc[o + 8], W, H, (i, z, l0, l1, l2) => {
      if (z >= zc[i]) return false;
      const u = l0 * cuv[ou] + l1 * cuv[ou + 2] + l2 * cuv[ou + 4];
      const v = l0 * cuv[ou + 1] + l1 * cuv[ou + 3] + l2 * cuv[ou + 5];
      if (alfaAtlas(atlas, u, v) >= 0.5) zc[i] = z;
      return false;
    });
  }
  // 2. Copa erodida pela folga (elipse do deslocamento horizontal na tela) e empurrada para trás.
  const fol = p.folga * razao;
  const zce = maxRetangulo(zc, W, H, Math.ceil(fol * P) + erosao, Math.ceil(fol * P * V.sinEl) + erosao);
  const dzc = fol * V.cosEl + 1e-4;
  // 3. Tronco: as faces que o passe desenha e a profundidade mais perto.
  const desenha = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const o = t * 9;
    const e1 = [tv[o + 3] - tv[o], tv[o + 4] - tv[o + 1], tv[o + 5] - tv[o + 2]];
    const e2 = [tv[o + 6] - tv[o], tv[o + 7] - tv[o + 1], tv[o + 8] - tv[o + 2]];
    // Normal no mundo da instância (escala x, z = razão): n ∝ S⁻¹ (e1 × e2).
    const n = [(e1[1] * e2[2] - e1[2] * e2[1]) / razao, e1[2] * e2[0] - e1[0] * e2[2], (e1[0] * e2[1] - e1[1] * e2[0]) / razao];
    const dot = n[0] * V.d[0] + n[1] * V.d[1] + n[2] * V.d[2];
    desenha[t] = sombra ? (dot < 0 ? 1 : 0) : (dot > 0 ? 1 : 0);
  }
  const zt = new Float32Array(W * H).fill(INF);
  for (let t = 0; t < nt; t++) {
    if (!desenha[t]) continue;
    const o = t * 9;
    rasterTri(st[o], st[o + 1], st[o + 2], st[o + 3], st[o + 4], st[o + 5], st[o + 6], st[o + 7], st[o + 8], W, H, (i, z) => {
      if (z < zt[i]) zt[i] = z;
      return false;
    });
  }
  const ft = p.folgaTronco * razao;
  const zte = maxRetangulo(zt, W, H, Math.ceil(ft * P) + erosao, Math.ceil(ft * P * V.sinEl) + erosao);
  const dzt = ft * V.cosEl + 1e-4;
  // 4. Quem ganha pixel: na frente da copa erodida e do tronco erodido.
  for (let t = 0; t < nt; t++) {
    if (!desenha[t] || fica[t]) continue;
    const o = t * 9;
    rasterTri(st[o], st[o + 1], st[o + 2], st[o + 3], st[o + 4], st[o + 5], st[o + 6], st[o + 7], st[o + 8], W, H, (i, z) => {
      if (z <= zte[i] + dzt && z <= zce[i] + dzc) { fica[t] = 1; return true; }
      return false;
    });
  }
}

// --- empacotamento -----------------------------------------------------------

/** Bitset (1 = fica) em base64. */
export function paraBits(fica) {
  const b = new Uint8Array(Math.ceil(fica.length / 8));
  for (let i = 0; i < fica.length; i++) if (fica[i]) b[i >> 3] |= 1 << (i & 7);
  return Buffer.from(b).toString('base64');
}
export function deBits(txt, n) {
  const b = Buffer.from(txt, 'base64');
  const fica = new Uint8Array(n);
  for (let i = 0; i < n; i++) fica[i] = (b[i >> 3] >> (i & 7)) & 1;
  return fica;
}

/**
 * Assinatura do tronco que o jogo confere antes de usar o corte: as cores e os
 * y dos vértices (o `tronco_grosso` do jogo só mexe em x e z abaixo da copa).
 * FNV-1a de 32 bits sobre o texto; a mesma conta está em `web/src/flora_corte.ts`.
 */
export function assinaturaTronco(m) {
  let h = 0x811c9dc5;
  const somar = (s) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); };
  for (const c of m.c) somar(c);
  for (let i = 1; i < m.v.length; i += 3) somar(String(m.v[i]));
  return (h >>> 0).toString(16);
}
