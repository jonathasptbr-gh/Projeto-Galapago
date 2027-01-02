/** Os mapas do ensaio: `mapa.ts <pasta> <semente>` escreve o HTML do mapa (hoje em cima, regra nova embaixo) e o dos dois recortes. */
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { descreverBacia } from '../../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { primeiraMontanha, somaDaMontanha } from '../../src/sim/mapa/montanha';
import { baseJogo } from '../../src/sim/mapa/relevo';
import { PASSO_BACIA } from '../../src/sim/mapa/bacia';
import { fbm, hash2, smoothstep } from '../../src/sim/mapa/ruido';
import { NA_MONTANHA, baseNova, monteEm, regioesNaArea, type Lago, type Regiao } from './regra';

const [pasta, sementeTexto] = process.argv.slice(2), semente = Number(sementeTexto), MEIO = 2000, W = 1080;
type Altura = (x: number, z: number) => number;
type Cor = [number, number, number];

function png(w: number, h: number, rgb: Uint8Array): string {
  const linhas = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(linhas, y * (w * 3 + 1) + 1);
  const bloco = (t: string, d: Buffer): Buffer => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas)), bloco('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const TONS: Array<[number, Cor]> = [[0, [206, 219, 176]], [3, [219, 224, 182]], [7, [228, 217, 176]], [14, [214, 192, 150]], [35, [184, 156, 124]], [70, [160, 142, 128]], [105, [238, 236, 232]]];
function tom(h: number): Cor {
  let i = 0;
  while (i < TONS.length - 2 && h > TONS[i + 1][0]) i++;
  const [a, A] = TONS[i], [b, B] = TONS[i + 1], t = Math.min(1, Math.max(0, (h - a) / (b - a)));
  return [0, 1, 2].map((k) => A[k] + (B[k] - A[k]) * t) as Cor;
}
/** Luz do noroeste, mais forte no chão baixo, que quase não tem desnível. */
const luz = (dx: number, dz: number, ganho: number): number => { const s = -(dx + dz) * ganho; return 1 + 0.38 * (s / Math.sqrt(1 + s * s)); };

function relevo(alt: Altura, n: number): string {
  const h = new Float32Array((n + 1) * (n + 1)), p = (2 * MEIO) / n, rgb = new Uint8Array(n * n * 3);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) h[j * (n + 1) + i] = alt(-MEIO + i * p, -MEIO + j * p);
  // Alisado: no mapa contam o morro e o vale, não o grão do chão.
  for (let v = 0; v < 3; v++) for (const d of [1, n + 1]) {
    const a = h.slice(), R = 3;
    for (let k = R * d; k < h.length - R * d; k++) { let s = 0; for (let q = -R; q <= R; q++) s += a[k + q * d]; h[k] = s / (2 * R + 1); }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = h[j * (n + 1) + i], c = tom(a), l = luz((h[j * (n + 1) + i + 1] - a) / p, (h[(j + 1) * (n + 1) + i] - a) / p, a > 14 ? 2.4 : 6);
    for (let k = 0; k < 3; k++) rgb[(j * n + i) * 3 + k] = Math.min(255, c[k] * l);
  }
  return png(n, n, rgb);
}

const AZUL = '#0b46c4', LARANJA = '#e2480a', LAGO = '#3f9be8', PANTANO = '#5d7434';
const X = (v: number): string => (((v + MEIO) / (2 * MEIO)) * W).toFixed(1);
/** Quantos px por u de lâmina: a largura certa entre si, ampliada 3 vezes para se ver. */
const GROSSO = (3 * W) / (2 * MEIO);
function fio(x: ArrayLike<number>, z: ArrayLike<number>, raio: (k: number) => number, cor: string): string {
  let fundo = '', s = '';
  for (let k = 0; k < x.length - 1; k += 3) {
    const pts: string[] = [];
    for (let q = k; q <= Math.min(x.length - 1, k + 3); q++) pts.push(`${X(x[q])},${X(z[q])}`);
    const w = Math.max(1.6, 1.4 * raio(k) * GROSSO);
    fundo += `<polyline points="${pts.join(' ')}" stroke="#fff" stroke-opacity=".55" stroke-width="${(w + 2).toFixed(1)}"/>`;
    s += `<polyline points="${pts.join(' ')}" stroke="${cor}" stroke-width="${w.toFixed(1)}"/>`;
  }
  return `${fundo}${s}`;
}
const poca = (x: number, z: number, raio: number, pantano: boolean): string => {
  const r = Math.max(4, raio * (W / (2 * MEIO)) * 1.6);
  return pantano ? `<circle cx="${X(x)}" cy="${X(z)}" r="${(r + 2.5).toFixed(1)}" fill="${PANTANO}" stroke="#2f3d18" stroke-width="1.5" stroke-dasharray="3 2.4"/>`
    : `<circle cx="${X(x)}" cy="${X(z)}" r="${r.toFixed(1)}" fill="${LAGO}" stroke="#14508c" stroke-width="1.5"/>`;
};
const monte = (x: number, z: number): string => (Math.abs(x) > MEIO || Math.abs(z) > MEIO ? '' : `<path transform="translate(${X(x)} ${X(z)})" d="M-25 17L-5 -19L4 -5L10 -13L27 17Z" fill="#2b2320" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke"/>`);
const inicio = (x: number, z: number): string => `<g transform="translate(${X(x)} ${X(z)})"><circle r="12" fill="#fff"/><circle r="8.5" fill="#d5126b"/><text x="26" y="11" class="rot">INÍCIO</text></g>`;
const quadro = (img: string, dentro: string): string => `<svg viewBox="0 0 ${W} ${W}" width="${W}" height="${W}"><image href="${img}" width="${W}" height="${W}" preserveAspectRatio="none"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${dentro}</g>
  <g transform="translate(28 ${W - 34})"><path d="M0 -10V0H135V-10" stroke="#111" stroke-width="5" fill="none"/><text x="148" y="6" class="rot" style="font-size:28px">500 u</text></g></svg>`;

const m0 = primeiraMontanha(semente), [ix, iz] = inicioDoMundo(semente);
function hoje(): { svg: string; n: number; m: number } {
  let rios = '', lagos = '', n = 0, m = 0;
  const g = Math.ceil(MEIO / PASSO_BACIA) + 1;
  for (let gz = -g; gz < g; gz++) for (let gx = -g; gx < g; gx++) {
    const b = descreverBacia(gx, gz, semente, baseJogo);
    for (const r of b.rios) {
      const xs: number[] = [], zs: number[] = [];
      for (let k = 0; k < r.pontos.length; k += 2) { xs.push(r.pontos[k]); zs.push(r.pontos[k + 1]); }
      const alta = somaDaMontanha(xs[0], zs[0], semente) >= NA_MONTANHA;
      if (Math.abs(xs[0]) < MEIO && Math.abs(zs[0]) < MEIO) { n++; if (alta) m++; }
      rios += fio(xs, zs, (k) => r.raios[k], alta ? AZUL : LARANJA);
    }
    lagos += poca(b.lagoX, b.lagoZ, b.raioLago, b.pantano);
  }
  return { svg: quadro(relevo((x, z) => baseJogo(x, z, semente), 900), rios + lagos + monte(m0.x, m0.z) + inicio(ix, iz)), n, m };
}
const regioes = regioesNaArea(MEIO, semente);
function nova(): { svg: string; n: number; m: number; nq: number; mq: number } {
  let finos = '', grossos = '', lagos = '', montes = '', n = 0, m = 0, nq = 0, mq = 0;
  for (const g of regioes) {
    for (const r of g.rios) {
      n++; if (r.soma >= NA_MONTANHA) m++;
      if (Math.abs(r.x[0]) < MEIO && Math.abs(r.z[0]) < MEIO) { nq++; if (r.soma >= NA_MONTANHA) mq++; }
      const s = fio(r.x, r.z, (k) => r.raio[k], r.deMontanha ? AZUL : LARANJA);
      if (r.deMontanha) grossos = s + grossos; else finos += s;
    }
    for (const l of [...g.lagos, g.fim]) lagos += poca(l.x, l.z, l.raio, l.pantano);
  }
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const k = monteEm(i, j, semente); montes += monte(k.x, k.z); }
  return { svg: quadro(relevo((x, z) => baseNova(x, z, semente), 900), finos + grossos + lagos + montes + inicio(ix, iz)), n, m, nq, mq };
}

const ESTILO = `<meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}body{width:${W}px;background:#fbfaf6;color:#1c1a17;font-family:"DejaVu Sans",Arial,sans-serif}svg{display:block}
h2{font-size:46px;padding:26px 30px 4px}p{font-size:31px;line-height:1.35;padding:0 30px 20px}.rot{font-size:32px;font-weight:700;fill:#111;stroke:#fff;stroke-width:7px;paint-order:stroke;stroke-linejoin:round}
.leg{display:grid;grid-template-columns:1fr 1fr;gap:16px 24px;padding:26px 30px;font-size:30px;line-height:1.2}.leg div{display:flex;gap:16px;align-items:center}.leg svg{flex:none}</style>`;
const sinal = (s: string): string => `<svg width="62" height="40" viewBox="0 0 62 40">${s}</svg>`;
const legenda = `<div class="leg"><div>${sinal(`<path d="M2 28Q18 6 32 20T60 14" stroke="${AZUL}" stroke-width="9" fill="none" stroke-linecap="round"/>`)}rio que nasce na montanha</div>
<div>${sinal(`<path d="M2 28Q18 6 32 20T60 14" stroke="${LARANJA}" stroke-width="5" fill="none" stroke-linecap="round"/>`)}riacho que nasce fora</div>
<div>${sinal('<path d="M5 34L25 4L34 16L40 9L57 34Z" fill="#2b2320"/>')}montanha</div><div>${sinal('<circle cx="30" cy="20" r="12" fill="#d5126b"/>')}início do jogo</div>
<div>${sinal(`<circle cx="30" cy="20" r="14" fill="${LAGO}" stroke="#14508c" stroke-width="2"/>`)}lago</div><div>${sinal(`<circle cx="30" cy="20" r="14" fill="${PANTANO}" stroke="#2f3d18" stroke-width="2.5" stroke-dasharray="4 3"/>`)}pântano</div></div>`;
const H = hoje(), N = nova(), pct = (m: number, n: number): number => Math.round((100 * m) / n);
writeFileSync(`${pasta}/mapa_${semente}.html`, `${ESTILO}<h2>Hoje · semente ${semente}</h2><p>${pct(H.m, H.n)}% das nascentes ficam na montanha.</p>${H.svg}${legenda}<h2>Regra nova · mesma semente</h2><p>${pct(N.m, N.n)}% das nascentes ficam na montanha (neste quadro, ${pct(N.mq, N.nq)}%). Subindo sempre pelo rio mais largo, chega-se a uma; só o riacho laranja acaba antes.</p>${N.svg}<p style="padding-top:18px;font-size:26px">4000 × 4000 u. A largura dos rios está certa entre eles, ampliada 3 vezes para se ver.</p>`);

/** Um pedaço do mundo novo de perto, em largura certa, com o vale aberto no chão. */
function recorte(cx: number, cz: number, lado: number, alto: number): string {
  const w = W, h = Math.round((W * alto) / lado), u = lado / w, x0 = cx - lado / 2, z0 = cz - alto / 2, P = 2, gw = Math.ceil(lado / P) + 3, gh = Math.ceil(alto / P) + 3, base = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) base[j * gw + i] = baseNova(x0 + (i - 1) * P, z0 + (j - 1) * P, semente);
  for (let v = 0; v < 3; v++) for (const d of [1, gw]) { const a = base.slice(); for (let k = 2 * d; k < base.length - 2 * d; k++) base[k] = (a[k - 2 * d] + a[k - d] + a[k] + a[k + d] + a[k + 2 * d]) / 5; }
  const chao = (x: number, z: number): number => { const a = (x - x0) / P + 1, b = (z - z0) / P + 1, i = Math.min(gw - 2, Math.max(0, Math.floor(a))), j = Math.min(gh - 2, Math.max(0, Math.floor(b))), s = a - i, t = b - j, k = j * gw + i; return (1 - t) * ((1 - s) * base[k] + s * base[k + 1]) + t * ((1 - s) * base[k + gw] + s * base[k + gw + 1]); };
  const segs: Array<{ a: number[]; r0: number; r1: number; n0: number; n1: number; monte: boolean }> = [], lagos: Lago[] = [], F = 60;
  for (const g of regioes) {
    for (const r of g.rios) for (let k = 1; k < r.x.length; k++) {
      if (Math.max(r.x[k], r.x[k - 1]) < x0 - F || Math.min(r.x[k], r.x[k - 1]) > x0 + lado + F || Math.max(r.z[k], r.z[k - 1]) < z0 - F || Math.min(r.z[k], r.z[k - 1]) > z0 + alto + F) continue;
      segs.push({ a: [r.x[k - 1], r.z[k - 1], r.x[k], r.z[k]], r0: r.raio[k - 1], r1: r.raio[k], n0: r.nivel[k - 1], n1: r.nivel[k], monte: r.deMontanha });
    }
    for (const l of [...g.lagos, g.fim]) if (Math.hypot(l.x - cx, l.z - cz) < lado) lagos.push(l);
  }
  const alturas = new Float32Array(w * h), tipo = new Uint8Array(w * h), rgb = new Uint8Array(w * h * 3), fundo = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * u, z = z0 + j * u, c = j * w + i;
    let d = Infinity, n = 0, pn = 0, dM = Infinity, dF = Infinity;
    for (const s of segs) {
      const [ax, az, bx, bz] = s.a, vx = bx - ax, vz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)));
      const e = Math.hypot(x - ax - t * vx, z - az - t * vz) - 0.7 * (s.r0 + (s.r1 - s.r0) * t);
      if (e < d) d = e;
      // O nível do vale é a média dos trechos perto, com mais peso ao mais perto: sem quina de um para o outro.
      const p = 1 / (1 + Math.max(0, e)) ** 4; pn += p; n += p * (s.n0 + (s.n1 - s.n0) * t);
      if (s.monte) dM = Math.min(dM, e); else dF = Math.min(dF, e);
    }
    n /= pn || 1;
    let lago = Infinity, pant = false;
    for (const l of lagos) { const e = Math.hypot(x - l.x, z - l.z) - l.raio * (0.82 + 0.36 * fbm(x / 14, z / 14, semente + 3, 2)); if (e < lago) { lago = e; pant = l.pantano; } if (l.molhado && e < d) { const t = smoothstep(0, 25, e); d = e; n = l.nivel + (n - l.nivel) * t; } }
    const q = chao(x, z), ond = 0.5 * (fbm(x / 3, z / 3, semente + 9, 2) - 0.5), longe = Math.max(0, d), alvo = n + 0.12 + 0.05 * longe + 0.0016 * longe * longe;
    const k = 0.6, m = Math.min(q, alvo) - 0.25 * Math.max(0, k - Math.abs(q - alvo)) ** 2 / k;
    alturas[c] = d < 70 ? Math.max(m, n + 0.1 * Math.min(1, longe) - 0.02 * Math.max(0, longe - 30)) : q;
    if (lago < 0) { tipo[c] = pant ? 4 : 1; fundo[c] = -lago; }
    else if (dM + ond < 0) { tipo[c] = 2; fundo[c] = -dM; }
    else if (dF + ond < 0) { tipo[c] = 3; fundo[c] = -dF; }
    else if (dM < 1.6 + 5 * ond) tipo[c] = 5;
  }
  const mistura = (a: Cor, b: Cor, t: number): Cor => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t) as Cor;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = j * w + i, x = x0 + i * u, z = z0 + j * u, e = i + 1 < w ? c + 1 : c, s = j + 1 < h ? c + w : c, seixo = hash2(Math.floor(x / 0.55), Math.floor(z / 0.55), semente + 21);
    let cor: Cor;
    if (tipo[c] === 0) { const l = luz((alturas[e] - alturas[c]) / u, (alturas[s] - alturas[c]) / u, 2.6), t = tom(alturas[c] * 1.5), g = 0.94 + 0.12 * fbm(x / 2, z / 2, semente + 5, 2); cor = t.map((v) => v * l * g) as Cor; }
    else if (tipo[c] === 5) cor = seixo < 0.5 ? [176, 168, 154] : seixo < 0.8 ? [204, 197, 182] : [142, 136, 126];
    else if (tipo[c] === 2) cor = mistura(seixo < 0.35 ? [150, 186, 196] : [118, 190, 222], [34, 120, 196], smoothstep(0, 3.2, fundo[c]));
    else if (tipo[c] === 3) cor = mistura([164, 148, 92], [120, 110, 62], smoothstep(0, 0.8, fundo[c]));
    else if (tipo[c] === 4) cor = mistura([122, 134, 74], [78, 92, 46], smoothstep(0, 6, fundo[c] + 3 * fbm(x / 5, z / 5, semente + 8, 2)));
    else cor = mistura([120, 190, 226], [36, 104, 176], smoothstep(0, 9, fundo[c]));
    for (let k = 0; k < 3; k++) rgb[c * 3 + k] = Math.min(255, Math.max(0, cor[k]));
  }
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><image href="${png(w, h, rgb)}" width="${w}" height="${h}"/><g transform="translate(28 ${h - 34})"><path d="M0 -10V0H${20 / u}V-10" stroke="#111" stroke-width="5" fill="none"/><text x="${20 / u + 14}" y="6" class="rot" style="font-size:28px">20 u</text></g>@@</svg>`;
}
const seta = (cx: number, cz: number, x: number, z: number, lado: number, alto: number, t: string, ancora = 'middle'): string => `<text text-anchor="${ancora}" x="${((x - cx + lado / 2) * W) / lado}" y="${((z - cz + alto / 2) * W) / lado}" class="rot">${t}</text>`;
let junta: { x: number; z: number; g: Regiao; r: number; nota: number } | null = null, lago: { l: Lago; g: Regiao; nota: number; sai: number[] } | null = null;
for (const g of regioes) g.rios.forEach((r, k) => {
  if (!r.deMontanha && r.em >= 0) {
    const o = g.rios[r.em], x = o.x[r.no], z = o.z[r.no], nota = -Math.abs(o.raio[r.no] - 2.6) - 0.0005 * Math.hypot(x, z);
    if (Math.abs(x) < MEIO && Math.abs(z) < MEIO && (!junta || nota > junta.nota)) junta = { x, z, g, r: k, nota };
  }
  for (const c of r.lagos) for (const l of g.lagos) {
    if (l.pantano || Math.hypot(r.x[c] - l.x, r.z[c] - l.z) > 0.5 || Math.abs(l.x) > MEIO || Math.abs(l.z) > MEIO) continue;
    const a = Math.max(0, c - 4), b = Math.min(r.x.length - 1, c + 4), ent = [r.x[a] - l.x, r.z[a] - l.z], sai = [r.x[b] - l.x, r.z[b] - l.z];
    const nota = -(ent[0] * sai[0] + ent[1] * sai[1]) / (Math.hypot(...ent) * Math.hypot(...sai)) + 0.03 * l.raio;
    if (!lago || nota > lago.nota) lago = { l, g, nota, sai };
  }
});
if (junta && lago) {
  const j = junta as { x: number; z: number }, L = lago as { l: Lago; g: Regiao; sai: number[] }, A = 120, B = 92;
  const um = recorte(j.x, j.z, A, B), dois = recorte(L.l.x, L.l.z, A, B), dir = (v: number[], d: number): number[] => [L.l.x + (v[0] * d) / Math.hypot(...v), L.l.z + (v[1] * d) / Math.hypot(...v) + 1];
  const placa = (v: number[], t: string): string => { const q = dir(v, 36); return seta(L.l.x, L.l.z, q[0], q[1], A, B, t); };
  const placas = [placa(L.sai, 'sai')];
  for (const r of L.g.rios) r.x.forEach((x, k) => { if (k > 7 && Math.hypot(x - L.l.x, r.z[k] - L.l.z) < 0.5) placas.push(placa([r.x[k - 5] - L.l.x, r.z[k - 5] - L.l.z], 'entra')); });
  writeFileSync(`${pasta}/recorte_${semente}.html`, `${ESTILO}<h2>Encontro de rios</h2><p>O da montanha é o mais largo, de água clara e pedra no leito. O riacho de fora é fino, turvo e sem pedra.</p>${um.replace('@@', '')}
<h2>Lago atravessado</h2><p>O rio entra de um lado e sai do outro, sempre descendo.</p>${dois.replace('@@', placas.join(''))}<p style="padding-top:18px;font-size:26px">Semente ${semente}, largura real. Desenho do ensaio, não imagem do jogo.</p>`);
}
