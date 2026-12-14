// T3 — folhagem E (decisão do operador, 2026-12-14): a copa vira
//  * cartões de RAMO: os 55% de cartões mais de fora da copa do E3, 1,75×
//    maiores, cada um com um ramo de 7–10 folhas pequenas desenhado no atlas
//    (alpha test; a conífera leva agulhas);
//  * BILLBOARDS de volume no miolo: as folhas de dentro, agrupadas (~1 por 18),
//    viram um quad voltado à câmera com um tufo de folhas desenhado;
//  * CAPA dos galhos: todo trecho de galho ou raminho acima da base da copa
//    que fica fora do volume de folhas ganha um billboard ali, então numa
//    árvore se veem as folhas e os galhos ficam no meio delas.
// Tudo na mesma malha (o billboard é marcado por um tamanho > 0 no atributo
// `b`), então nenhuma chamada de desenho a mais. O jogo abre o quad depois da
// curva e do vento (`web/src/copa_t3_view.ts`).
import zlib from 'node:zlib';

const V = (x = 0, y = 0, z = 0) => [x, y, z];
const add = (a, b) => V(a[0] + b[0], a[1] + b[1], a[2] + b[2]);
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mul = (a, s) => V(a[0] * s, a[1] * s, a[2] * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a); return l ? mul(a, 1 / l) : V(0, 1, 0); };
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const r3 = x => { const n = Math.round(x * 1000) / 1000; return n === 0 ? 0 : n; };
/** Sorteio estável por índice (sem RNG: não mexe no sorteio da árvore). */
const hash = i => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

export const T3 = Object.freeze({
  /** Fração de cartões mantida (os mais de fora) e quanto crescem. */
  fora: 0.55,
  escala: 1.75,
  /** Por espécie, se alguma pedir outro tamanho (hoje nenhuma). */
  escalaEspecie: {},
  /** Folhas de dentro por billboard e quanto o billboard recua para o centro. */
  porBillboard: 18,
  recuo: 0.3,
  /** Capa dos galhos: passo da amostra (u da malha) e tamanho mínimo do billboard. */
  passo: 0.1,
  capaMin: 0.55,
  /** Lado do billboard: × o raio do grupo de folhas; o da capa, × a mediana dos billboards. */
  tufo: 0.6,
  capa: 0.5,
  /** Volume de folhas: raio da esfera do cartão (× comprimento) e do billboard (× lado). */
  raioCartao: 0.45,
  raioBillboard: 0.42,
  /** A base da copa: este percentil da altura das folhas (as cortinas pendentes não contam). */
  percentilBase: 0.05,
});

// --- atlas ------------------------------------------------------------------

/** Células de 128 px: ramo de cada espécie (0–10), tufo (11–21), sólido (23). */
export const ATLAS = Object.freeze({ celula: 128, colunas: 6, linhas: 4, largura: 768, altura: 512, solido: 23, ganho: 1.6 });
export const ESPECIES_T3 = Object.freeze(['Mata', 'Tilia', 'Betula', 'Arvoreta', 'Salgueiro', 'Carvalho', 'Castanheiro', 'Macieira', 'Cerejeira', 'Pereira', 'Conifera']);
/** Forma da folha por espécie: contorno, folhas no ramo, comprimento e largura (fração da célula). */
export const FOLHA_T3 = Object.freeze({
  Mata: { forma: 'oval', n: 10, comp: 0.28, larg: 0.44 },
  Tilia: { forma: 'coracao', n: 7, comp: 0.24, larg: 0.8 },
  Betula: { forma: 'triangular', n: 10, comp: 0.25, larg: 0.66 },
  Arvoreta: { forma: 'oval', n: 10, comp: 0.27, larg: 0.5 },
  Salgueiro: { forma: 'lanca', n: 10, comp: 0.36, larg: 0.3 },
  Carvalho: { forma: 'lobada', n: 8, comp: 0.3, larg: 0.54 },
  Castanheiro: { forma: 'serrilhada', n: 9, comp: 0.34, larg: 0.36 },
  Macieira: { forma: 'oval', n: 8, comp: 0.27, larg: 0.55 },
  Cerejeira: { forma: 'ponta', n: 9, comp: 0.29, larg: 0.46 },
  Pereira: { forma: 'oval', n: 8, comp: 0.26, larg: 0.6 },
  Conifera: { forma: 'agulha', n: 26, comp: 0.26, larg: 0.07 },
});

/** Meia-largura relativa do contorno em u ∈ [0, 1] (base → ponta). */
function contorno(forma, u) {
  const s = Math.sin(Math.PI * u);
  switch (forma) {
    case 'coracao': return Math.pow(Math.sin(Math.PI * (0.22 + 0.78 * u)), 0.7) * Math.min(1, u / 0.06);
    case 'triangular': return Math.pow(u < 0.35 ? u / 0.35 : (1 - u) / 0.65, 0.8);
    case 'lanca': return Math.pow(s, 1.3);
    case 'lobada': return Math.pow(s, 0.8) * (0.72 + 0.28 * Math.abs(Math.sin(u * Math.PI * 4.5)));
    case 'serrilhada': return Math.pow(s, 1.1) * (0.88 + 0.12 * Math.abs(Math.sin(u * Math.PI * 13)));
    case 'ponta': return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.9);
    case 'agulha': return u < 0.85 ? 1 : (1 - u) / 0.15;
    default: return Math.pow(s, 0.8);
  }
}

/** Uma folha (ou agulha) na célula: raster com supersample 4×4, por cima do que já está. */
function pintarFolha(img, cx, cy, origem, dir, comp, larg, forma, brilho) {
  const { celula: C, largura: W } = ATLAS;
  const [ox, oy] = origem, [dx, dy] = dir;
  const meia = larg * 0.5;
  const xs = [ox, ox + dx * comp], ys = [oy, oy + dy * comp];
  const x0 = Math.max(0, Math.floor((Math.min(...xs) - meia) * C) - 1), x1 = Math.min(C - 1, Math.ceil((Math.max(...xs) + meia) * C) + 1);
  const y0 = Math.max(0, Math.floor((Math.min(...ys) - meia) * C) - 1), y1 = Math.min(C - 1, Math.ceil((Math.max(...ys) + meia) * C) + 1);
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      let dentro = 0, lum = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const x = (px + (sx + 0.5) / 4) / C - ox, y = (py + (sy + 0.5) / 4) / C - oy;
        const u = (x * dx + y * dy) / comp, v = -x * dy + y * dx;
        if (u < 0 || u > 1) continue;
        const w = contorno(forma, u) * meia;
        if (w <= 0 || Math.abs(v) > w) continue;
        dentro++;
        const borda = Math.abs(v) / w;
        lum += brilho * (1 - 0.2 * borda * borda) + (borda < 0.12 && forma !== 'agulha' ? 0.1 : 0) + (v > 0 ? 0.04 : -0.02);
      }
      if (!dentro) continue;
      const a = dentro / 16, i = ((cy * C + py) * W + cx * C + px) * 2;
      img[i] = img[i] * (1 - a) + (lum / dentro) * a;
      img[i + 1] = img[i + 1] + (1 - img[i + 1]) * a;
    }
  }
}

function pintarHaste(img, cx, cy, a, b, larg, brilho) {
  const passos = 160;
  for (let k = 0; k <= passos; k++) {
    const t = k / passos, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    pintarFolha(img, cx, cy, [p[0], p[1] - 0.004], [0, 1], 0.008, larg * (1 - 0.6 * t), 'agulha', brilho);
  }
}

/** Ramo da espécie: haste da base (baixo, centro) ao ápice, folhas alternadas; dentro do triângulo do cartão. */
function pintarRamo(img, k, especie) {
  const f = FOLHA_T3[especie], cx = k % ATLAS.colunas, cy = Math.floor(k / ATLAS.colunas);
  const base = [0.5, 0.97], apice = [0.52, 0.1];
  pintarHaste(img, cx, cy, base, apice, 0.014, 0.6);
  for (let i = 0; i < f.n; i++) {
    const t = 0.1 + 0.88 * i / (f.n - 1);
    const p = [base[0] + (apice[0] - base[0]) * t, base[1] + (apice[1] - base[1]) * t];
    const ultima = i === f.n - 1;
    const lado = f.forma === 'agulha' ? (i % 2 ? 1 : -1) : (i % 2 ? 1 : -1);
    const ang = ultima ? -Math.PI / 2 : -Math.PI / 2 + lado * (0.95 + 0.3 * hash(i + k * 31));
    // Cabe no triângulo: perto do ápice, folha menor.
    const espaco = Math.max(0.3, p[1]);
    const comp = f.comp * (0.6 + 1.05 * espaco) * (ultima ? 0.8 : 1);
    pintarFolha(img, cx, cy, p, [Math.cos(ang), Math.sin(ang)], comp, comp * f.larg, f.forma, 0.88 + 0.22 * hash(i * 7 + k));
    if (f.forma === 'agulha' && !ultima) {
      const ang2 = -Math.PI / 2 - lado * (0.8 + 0.2 * hash(i + 99));
      pintarFolha(img, cx, cy, p, [Math.cos(ang2), Math.sin(ang2)], comp * 0.9, comp * f.larg, f.forma, 0.82 + 0.2 * hash(i * 3 + 5));
    }
  }
  // Fora do triângulo do cartão (ápice no alto, base embaixo) nada aparece.
  const C = ATLAS.celula;
  for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) {
    const x = (px + 0.5) / C, y = (py + 0.5) / C;
    if (Math.abs(x - 0.5) > 0.5 * y + 0.01) img[((cy * C + py) * ATLAS.largura + cx * C + px) * 2 + 1] = 0;
  }
}

/** Tufo do miolo: folhas pequenas num disco, as de trás mais escuras (volume). */
function pintarTufo(img, k, especie) {
  const f = FOLHA_T3[especie], cx = k % ATLAS.colunas, cy = Math.floor(k / ATLAS.colunas);
  const n = f.forma === 'agulha' ? 120 : 60;
  for (let i = 0; i < n; i++) {
    const t = i / n, ang = hash(i * 13.37 + k * 0.71) * Math.PI * 2, r = 0.34 * Math.sqrt(hash(i * 7.91 + k * 3.3 + 0.5));
    const p = [0.5 + Math.cos(ang) * r, 0.5 + Math.sin(ang) * r];
    const a2 = ang + (hash(i * 5 + 2) - 0.5) * 1.6;
    const comp = f.comp * (f.forma === 'agulha' ? 0.9 : 0.75) * (0.8 + 0.4 * hash(i * 23.1));
    pintarFolha(img, cx, cy, [p[0] - Math.cos(a2) * comp * 0.3, p[1] - Math.sin(a2) * comp * 0.3], [Math.cos(a2), Math.sin(a2)], comp, comp * Math.max(f.larg, 0.1), f.forma, 0.66 + 0.32 * t);
  }
}

/** O atlas em escala de cinza + alfa (brilho × `ganho` no shader); `rgba` para o PNG. */
export function gerarAtlas() {
  const { largura: W, altura: H, celula: C } = ATLAS;
  const img = new Float32Array(W * H * 2);
  for (let i = 0; i < W * H; i++) img[i * 2] = 0.9; // cor de fundo sem halo escuro no mip
  ESPECIES_T3.forEach((e, k) => { pintarRamo(img, k, e); pintarTufo(img, k + ESPECIES_T3.length, e); });
  const sx = ATLAS.solido % ATLAS.colunas, sy = Math.floor(ATLAS.solido / ATLAS.colunas);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const i = ((sy * C + y) * W + sx * C + x) * 2; img[i] = 1; img[i + 1] = 1; }
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const l = Math.max(0, Math.min(255, Math.round(img[i * 2] / ATLAS.ganho * 255)));
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = l;
    rgba[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, img[i * 2 + 1])) * 255);
  }
  return { largura: W, altura: H, rgba };
}

const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function bloco(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii'), out = Buffer.alloc(12 + dados.length);
  out.writeUInt32BE(dados.length, 0); t.copy(out, 4); dados.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([t, dados])), 8 + dados.length);
  return out;
}
/** PNG RGBA 8 bits, sem dependência (zlib do node, nível fixo: saída reproduzível). */
export function png({ largura, altura, rgba }) {
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(largura, 0); cab.writeUInt32BE(altura, 4); cab[8] = 8; cab[9] = 6;
  const cru = Buffer.alloc((largura * 4 + 1) * altura);
  for (let y = 0; y < altura; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * largura * 4, largura * 4).copy(cru, y * (largura * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cab), bloco('IDAT', zlib.deflateSync(cru, { level: 9 })), bloco('IEND', Buffer.alloc(0))]);
}

function uvCelula(k, x, y) {
  const { celula: C, colunas, largura: W, altura: H } = ATLAS;
  const pad = 1.5 / C;
  const cx = k % colunas, cy = Math.floor(k / colunas);
  const px = pad + x * (1 - 2 * pad), py = pad + y * (1 - 2 * pad);
  return [(cx + px) * C / W, (cy + py) * C / H];
}

// --- a copa -----------------------------------------------------------------

/** A espécie T3 pelo nome da malha (`Folhas_<Especie>_<i>`). */
export function especieDaCopa(nome) {
  const m = /^Folhas_([A-Za-z]+)_\d+$/.exec(nome);
  return m && ESPECIES_T3.includes(m[1]) ? m[1] : null;
}

/**
 * Monta a copa T3 a partir de uma malha feita com `emRamos` (o `t3` guardado
 * pela `Oficina`). Devolve a malha do jogo — `v`, `c`, `n`, `uv`, `b` (canto
 * x, canto y, lado do billboard, sorteio da queda) e `p` (pêndulo) — e, fora
 * do JSON, os `elementos` do volume de folhas e o `esqueleto` para os testes.
 */
export function copaT3(malha, especie) {
  const t3 = malha.t3;
  if (!t3) throw new Error('copaT3: malha sem registro de ramos (gere com emRamos)');
  const k = ESPECIES_T3.indexOf(especie);
  if (k < 0) throw new Error(`copaT3: espécie sem atlas: ${especie}`);
  const { regs, vertices, cores, normais, pend } = t3;
  const folhas = regs.filter(r => r.k === 'folha');
  // Elipsoide da copa pelas folhas.
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const f of folhas) for (const p of [f.base, f.topo]) { min = min.map((x, i) => Math.min(x, p[i])); max = max.map((x, i) => Math.max(x, p[i])); }
  const centro = mul(add(min, max), 0.5), meia = sub(max, min).map(x => Math.max(0.15, x * 0.5));
  const dNorm = p => len(sub(p, centro).map((x, i) => x / meia[i]));
  const foraCopa = p => norm(add(norm(sub(p, centro).map((x, i) => x / meia[i])), V(0, 0.15, 0)));

  const ordem = folhas.map((f, i) => ({ f, i, d: dNorm(lerp(f.base, f.topo, 0.5)) })).sort((a, b) => b.d - a.d || a.i - b.i);
  const nFora = Math.round(folhas.length * T3.fora);
  const mantidas = ordem.slice(0, nFora).sort((a, b) => a.i - b.i);
  const dentro = ordem.slice(nFora).sort((a, b) => a.i - b.i);

  const out = { v: [], c: [], n: [], uv: [], b: [], p: [] };
  const elementos = [];
  const temPend = pend.some(Boolean);
  const emitir = (pos, cor, nrm, uv, b, pd) => {
    out.v.push(...pos.map(r3)); out.c.push(cor); out.n.push(...nrm.map(r3)); out.uv.push(...uv.map(r3)); out.b.push(...b.map(r3));
    out.p.push(...(pd ?? [0, 0, 0]).map(r3));
  };

  // 1. Cartões de ramo (os de fora), crescidos pela base.
  for (const { f, i } of mantidas) {
    const eixo = sub(f.topo, f.base);
    const esc = T3.escalaEspecie[especie] ?? T3.escala;
    const l = mul(f.lado, esc);
    const pts = [add(f.base, l), sub(f.base, l), add(f.base, mul(eixo, esc))];
    const flip = hash(i * 3 + 1) < 0.5;
    const uvs = [uvCelula(k, flip ? 1 : 0, 1), uvCelula(k, flip ? 0 : 1, 1), uvCelula(k, 0.5, 0)];
    const q0 = pend[f.i0];
    const topoP = q0 && q0[0] > 0 ? q0[0] + vertices[f.i0][1] : null;
    const rnd = 0.15 + 0.85 * hash(i);
    for (let j = 0; j < 3; j++) {
      const nrm = normais ? normais[f.i0 + j] : V(0, 1, 0);
      const pd = q0 ? [topoP === null ? 0 : Math.max(0, topoP - pts[j][1]), q0[1], q0[2]] : null;
      emitir(pts[j], f.cor, nrm, uvs[j], [0, 0, 0, rnd], pd);
    }
    elementos.push({ c: mul(add(add(pts[0], pts[1]), pts[2]), 1 / 3), r: T3.raioCartao * len(mul(eixo, esc)) });
  }
  // 2. Triângulos soltos (a saia da conífera: com o ramo; as fitas do salgueiro: sólidas).
  for (const r of regs) {
    if (r.k === 'folha') continue;
    const uvs = r.k === 'fita'
      ? [0, 1, 2].map(() => uvCelula(ATLAS.solido, 0.5, 0.5))
      : [uvCelula(k, 0, 1), uvCelula(k, 1, 1), uvCelula(k, 0.5, 0)];
    for (let j = 0; j < 3; j++) emitir(vertices[r.i0 + j], cores[r.i0 + j], normais ? normais[r.i0 + j] : V(0, 1, 0), uvs[j], [0, 0, 0, r.k === 'fita' ? 1 : 0.15 + 0.85 * hash(r.i0)], pend[r.i0 + j]);
  }
  // 3. Billboards do miolo: k-médias determinístico das folhas de dentro.
  const corMedia = lista => {
    const s = [0, 0, 0];
    for (const f of lista) [1, 3, 5].forEach((o, j) => { s[j] += parseInt(f.cor.slice(o, o + 2), 16); });
    return '#' + s.map(x => Math.round(x / lista.length * 0.9).toString(16).padStart(2, '0')).join('');
  };
  const billboard = (c, lado, cor, rnd) => {
    const nrm = foraCopa(c);
    const cantos = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [x, y] of cantos) emitir(c, cor, nrm, uvCelula(k + ESPECIES_T3.length, x + 0.5, 0.5 - y), [x, y, lado, rnd], null);
    elementos.push({ c, r: T3.raioBillboard * lado, billboard: true });
  };
  const nB = dentro.length ? Math.max(3, Math.round(dentro.length / T3.porBillboard)) : 0;
  const mids = dentro.map(({ f }) => lerp(f.base, f.topo, 0.5));
  let centros = Array.from({ length: nB }, (_, j) => mids[Math.floor((j + 0.5) * mids.length / nB)]);
  let dono = [];
  for (let it = 0; it < 8; it++) {
    dono = mids.map(p => { let best = 0, bd = Infinity; centros.forEach((c, j) => { const d = len(sub(p, c)); if (d < bd) { bd = d; best = j; } }); return best; });
    centros = centros.map((c, j) => { const m = mids.filter((_, i) => dono[i] === j); return m.length ? mul(m.reduce(add, V()), 1 / m.length) : c; });
  }
  const tamFolha = folhas.reduce((s, f) => s + len(sub(f.topo, f.base)), 0) / Math.max(1, folhas.length);
  const lados = [];
  centros.forEach((c, j) => {
    const membros = dentro.filter((_, i) => dono[i] === j);
    if (!membros.length) return;
    const raio = Math.max(...membros.map((_, n) => len(sub(mids[dentro.indexOf(membros[n])], c))));
    const lado = 2 * (Math.min(raio, 1.4) * T3.tufo + tamFolha * 0.5);
    lados.push(lado);
    billboard(lerp(c, centro, T3.recuo), lado, corMedia(membros.map(m => m.f)), 0.6 * hash(j * 7 + 3));
  });
  // 4. Capa dos galhos: o que fica fora do volume (acima da base da copa) ganha um tufo.
  const alturas = folhas.filter(f => !pend[f.i0]).map(f => f.base[1]).sort((a, b) => a - b);
  const baseCopa = alturas.length ? alturas[Math.floor(alturas.length * T3.percentilBase)] : -Infinity;
  const ladoCapa = Math.max(T3.capaMin, lados.length ? lados.sort((a, b) => a - b)[Math.floor(lados.length / 2)] * T3.capa : T3.capaMin);
  const corCapa = corMedia(folhas);
  let nCapa = 0;
  for (const p of amostrar(t3.galhos, T3.passo, baseCopa)) {
    if (coberto(p, elementos)) continue;
    billboard(p, ladoCapa, corCapa, 0.2 + 0.6 * hash(nCapa++ * 11 + 5));
  }
  const m = { v: out.v, c: out.c, n: out.n, uv: out.uv, b: out.b, tri: out.c.length / 3 };
  if (temPend) m.p = out.p;
  Object.defineProperty(m, 'volume', { enumerable: false, value: { elementos, galhos: t3.galhos, baseCopa, capa: nCapa, billboards: lados.length + nCapa, cartoes: mantidas.length, folhas: folhas.length } });
  return m;
}

/** Pontos ao longo dos galhos a cada `passo`, só acima de `base`. */
export function* amostrar(galhos, passo, base) {
  for (const [a, b] of galhos) {
    const n = Math.max(1, Math.ceil(len(sub(b, a)) / passo));
    for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); if (p[1] >= base) yield p; }
  }
}
export function coberto(p, elementos) {
  for (const e of elementos) { const d = sub(p, e.c); if (dot(d, d) < e.r * e.r) return true; }
  return false;
}

/**
 * A prova do pedido "galhos cobertos": fração do comprimento de galho (acima
 * da base da copa) fora do volume de folhas — a união das esferas de cada
 * cartão e billboard. Passo mais fino que o da construção.
 */
export function galhoForaDaFolhagem(malhaT3, passo = 0.04) {
  const { elementos, galhos, baseCopa } = malhaT3.volume;
  let total = 0, fora = 0;
  for (const [a, b] of galhos) {
    const n = Math.max(1, Math.ceil(len(sub(b, a)) / passo)), dl = len(sub(b, a)) / n;
    for (let i = 0; i < n; i++) {
      const p = lerp(a, b, (i + 0.5) / n);
      if (p[1] < baseCopa) continue;
      total += dl;
      if (!coberto(p, elementos)) fora += dl;
    }
  }
  return { total, fora, fracao: total ? fora / total : 0 };
}

/** Fração opaca do triângulo do ramo e do disco do tufo de uma espécie (para o teste e o ajuste). */
export function cobertura(atlas, especie) {
  const k = ESPECIES_T3.indexOf(especie), C = ATLAS.celula;
  const medir = (cel, dentro) => {
    const cx = cel % ATLAS.colunas, cy = Math.floor(cel / ATLAS.colunas);
    let n = 0, a = 0, l = 0;
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      if (!dentro((x + 0.5) / C, (y + 0.5) / C)) continue;
      const i = ((cy * C + y) * ATLAS.largura + cx * C + x) * 4;
      n++; if (atlas.rgba[i + 3] >= 128) { a++; l += atlas.rgba[i] / 255 * ATLAS.ganho; }
    }
    return { opaco: a / n, brilho: a ? l / a : 0 };
  };
  return {
    ramo: medir(k, (x, y) => Math.abs(x - 0.5) <= 0.5 * y),
    tufo: medir(k + ESPECIES_T3.length, (x, y) => Math.hypot(x - 0.5, y - 0.5) <= 0.42),
  };
}
