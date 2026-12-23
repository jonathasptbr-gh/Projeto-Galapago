// T3 — folhagem E (decisão do operador, 2026-12-14), com o ajuste T3b
// (operador, 2026-12-14: "o billboard do grupo de folhas parece uma folha
// grande"). A copa vira
//  * cartões de RAMO: os 55% de folhas mais de fora da copa do E3 viram, cada
//    uma, `porFolha` cartões menores em leque, cada um com uma variante do
//    ramo desenhado no atlas (folhas separadas, pecíolo, vãos; alpha test; a
//    conífera leva agulhas);
//  * BILLBOARDS de volume no miolo: as folhas de dentro, agrupadas (~1 por
//    `porBillboard`), viram um quad voltado à câmera com folhas soltas;
//  * no salgueiro, CAMADAS de cortina por dentro e por fora de cada cortina;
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
  /** Fração de folhas do E3 que viram ramo (as mais de fora). */
  fora: 0.55,
  /** T3b: cartões de ramo por folha (o primeiro no lugar dela, os outros em leque) e o tamanho de cada um. */
  porFolha: 3,
  escala: 1.3,
  /** Leque: giro no plano do cartão (rad, + sorteio de 0,3) e inclinação máxima para fora dele. */
  leque: 0.55,
  inclinacao: 0.7,
  /** Por espécie: outro tamanho (hoje nenhuma) e outro número de cartões (o salgueiro já ganha as camadas de cortina). */
  escalaEspecie: {},
  porFolhaEspecie: { Salgueiro: 2 },
  /** Folhas de dentro por billboard e quanto o billboard recua para o centro. */
  porBillboard: 8,
  recuo: 0.3,
  /** Capa dos galhos: passo da amostra (u da malha) e tamanho mínimo do billboard. */
  passo: 0.1,
  capaMin: 0.45,
  /** Lado do billboard: × o raio do grupo de folhas; o da capa, × a mediana dos billboards. */
  tufo: 0.6,
  capa: 0.6,
  /** Volume de folhas: raio da esfera do cartão (× comprimento) e do billboard (× lado). */
  raioCartao: 0.45,
  raioBillboard: 0.42,
  /** A base da copa: este percentil da altura das folhas (as cortinas pendentes não contam). */
  percentilBase: 0.05,
  /**
   * Salgueiro: camadas de cortina por cortina — [recuo radial (u; − para
   * dentro), deslocamento de lado (u), tom (× a cor da cortina)].
   */
  camadas: [[-0.3, 0.2, 0.92], [-0.65, -0.18, 0.8], [0.12, -0.3, 1.02]],
});

// --- atlas ------------------------------------------------------------------

/**
 * T3b (operador, 2026-12-14): o ramo do T3 lia sólido, "uma folha grande".
 * Agora cada célula desenha folhas SEPARADAS — pecíolo e raminho à vista,
 * vãos transparentes, borda recortada e contorno escuro (a folha de trás se
 * separa da da frente), nervura, tom por folha, meia folha na luz e meia na
 * sombra, e algumas viradas mostrando o verso mais claro. Várias variantes
 * por espécie (ramo e tufo) para a copa não repetir; o salgueiro ganha
 * células de cortina (raminho pendente com folhas em lança) para as camadas
 * de dentro. Células de 128 px num atlas 8 × 8 (as frias do GL3a, num 8 × 2 à parte).
 */
const ATLAS_JOGO = Object.freeze({ celula: 128, colunas: 8, linhas: 8, largura: 1024, altura: 1024, ganho: 1.6, variantesRamo: 3, variantesTufo: 2, variantesCortina: 3 });
const ESPECIES_JOGO = Object.freeze(['Mata', 'Tilia', 'Betula', 'Arvoreta', 'Salgueiro', 'Carvalho', 'Castanheiro', 'Macieira', 'Cerejeira', 'Pereira', 'Conifera']);
/**
 * GL3a: as espécies frias (abeto e pinheiro) têm atlas próprio, 1024 × 256 com
 * o mesmo leiaute de células, que vai com o pacote delas
 * (`tools/flora/flora_frias.json`): o atlas e o `flora_t3.bin` do jogo
 * ficam como estão até o GL3. `noAtlasFrio(fn)` roda `fn` com ele.
 */
export const ATLAS_FRIAS = Object.freeze({ ...ATLAS_JOGO, linhas: 2, altura: 256 });
export const ESPECIES_FRIAS_T3 = Object.freeze(['Abeto', 'Pinheiro']);
export let ATLAS = ATLAS_JOGO;
export let ESPECIES_T3 = ESPECIES_JOGO;
let NE = ESPECIES_T3.length;
export function noAtlasFrio(fn) {
  const antes = [ATLAS, ESPECIES_T3, NE];
  [ATLAS, ESPECIES_T3, NE] = [ATLAS_FRIAS, ESPECIES_FRIAS_T3, ESPECIES_FRIAS_T3.length];
  try { return fn(); } finally { [ATLAS, ESPECIES_T3, NE] = antes; }
}
/** Índice da célula: ramo (espécie, variante), tufo, sólida (fitas) e cortina do salgueiro. */
export const CELULA = Object.freeze({
  ramo: (k, v) => k * ATLAS.variantesRamo + (v % ATLAS.variantesRamo),
  tufo: (k, v) => NE * ATLAS.variantesRamo + k * ATLAS.variantesTufo + (v % ATLAS.variantesTufo),
  // getter (RV-B B25): lido na hora, segue o atlas ativo (`noAtlasFrio`).
  get solido() { return NE * (ATLAS.variantesRamo + ATLAS.variantesTufo); },
  cortina: v => NE * (ATLAS.variantesRamo + ATLAS.variantesTufo) + 1 + (v % ATLAS.variantesCortina),
});
/**
 * Folha por espécie: contorno, folhas no ramo (o ramo é menor que no T3: o
 * cartão encolheu e dobrou), comprimento e largura (fração da célula) e o
 * recorte da borda (amplitude e número de dentes).
 */
export const FOLHA_T3 = Object.freeze({
  Mata: { forma: 'oval', n: 9, comp: 0.31, larg: 0.46, dente: 0.06, dentes: 9 },
  Tilia: { forma: 'coracao', n: 7, comp: 0.3, larg: 0.8, dente: 0.07, dentes: 14 },
  Betula: { forma: 'triangular', n: 10, comp: 0.28, larg: 0.66, dente: 0.12, dentes: 11 },
  Arvoreta: { forma: 'oval', n: 9, comp: 0.3, larg: 0.5, dente: 0.05, dentes: 8 },
  Salgueiro: { forma: 'lanca', n: 11, comp: 0.4, larg: 0.26, dente: 0.04, dentes: 16 },
  Carvalho: { forma: 'lobada', n: 7, comp: 0.34, larg: 0.56, dente: 0.03, dentes: 6 },
  Castanheiro: { forma: 'serrilhada', n: 8, comp: 0.4, larg: 0.36, dente: 0.14, dentes: 18 },
  Macieira: { forma: 'oval', n: 8, comp: 0.3, larg: 0.56, dente: 0.06, dentes: 12 },
  Cerejeira: { forma: 'ponta', n: 9, comp: 0.33, larg: 0.46, dente: 0.08, dentes: 16 },
  Pereira: { forma: 'oval', n: 8, comp: 0.3, larg: 0.6, dente: 0.04, dentes: 10 },
  Conifera: { forma: 'agulha', n: 9, comp: 0.24, larg: 0.07, dente: 0, dentes: 0 },
  // GL3a: o abeto tem agulha curta e densa; o pinheiro, agulha longa em pincel.
  Abeto: { forma: 'agulha', n: 9, comp: 0.17, larg: 0.07, dente: 0, dentes: 0 },
  Pinheiro: { forma: 'agulha', n: 9, comp: 0.27, larg: 0.05, dente: 0, dentes: 0 },
});

/** Meia-largura relativa do contorno em u ∈ [0, 1] (base → ponta). */
function contorno(forma, u) {
  const s = Math.sin(Math.PI * u);
  switch (forma) {
    case 'coracao': return Math.pow(Math.sin(Math.PI * (0.22 + 0.78 * u)), 0.7) * Math.min(1, u / 0.06);
    case 'triangular': return Math.pow(u < 0.35 ? u / 0.35 : (1 - u) / 0.65, 0.8);
    case 'lanca': return Math.pow(s, 1.3);
    case 'lobada': return Math.pow(s, 0.8) * (0.55 + 0.45 * Math.abs(Math.sin(u * Math.PI * 4.5)));
    case 'serrilhada': return Math.pow(s, 1.1);
    case 'ponta': return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.9);
    case 'agulha': return u < 0.85 ? 1 : (1 - u) / 0.15;
    default: return Math.pow(s, 0.8);
  }
}

const celulaXY = cel => [cel % ATLAS.colunas, Math.floor(cel / ATLAS.colunas)];

/**
 * Uma folha (ou agulha, ou trecho de haste) na célula, raster com supersample
 * 4 × 4, por cima do que já está. `o` = { verso, luz (±: lado da nervura na
 * luz), contorno (escurece a borda), ay (a célula é ay × mais alta no mundo:
 * as cortinas) }.
 */
function pintarFolha(img, cel, origem, dir, comp, larg, f, brilho, o = {}) {
  const { celula: C, largura: W } = ATLAS;
  const [cx, cy] = celulaXY(cel);
  const ay = o.ay ?? 1, forma = f.forma ?? f;
  const [ox, oy] = origem, [dx, dy] = dir;
  const meia = larg * 0.5;
  const xs = [ox, ox + dx * comp], ys = [oy, oy + dy * comp];
  const x0 = Math.max(0, Math.floor((Math.min(...xs) - meia) * C) - 1), x1 = Math.min(C - 1, Math.ceil((Math.max(...xs) + meia) * C) + 1);
  const y0 = Math.max(0, Math.floor((Math.min(...ys) - meia) / ay * C) - 1), y1 = Math.min(C - 1, Math.ceil((Math.max(...ys) + meia) / ay * C) + 1);
  const dente = f.dente ?? 0, dentes = f.dentes ?? 0, fase = o.fase ?? 0;
  const folha = forma !== 'agulha' && !o.haste;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      let dentro = 0, lum = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const x = (px + (sx + 0.5) / 4) / C - ox, y = (py + (sy + 0.5) / 4) / C * ay - oy;
        const u = (x * dx + y * dy) / comp, v = -x * dy + y * dx;
        if (u < 0 || u > 1) continue;
        // Borda recortada: dentes (serra) e um pouco de irregularidade.
        const serra = dente ? 1 - dente * Math.pow(Math.abs(Math.sin((u * dentes + fase) * Math.PI)), 0.6) : 1;
        const w = contorno(forma, u) * meia * serra;
        if (w <= 0 || Math.abs(v) > w) continue;
        dentro++;
        const borda = Math.abs(v) / w;
        let l = brilho * (1 - 0.18 * borda * borda);
        if (folha) {
          // Meia folha na luz, meia na sombra (a dobra da nervura).
          l += (v > 0 ? 1 : -1) * (o.luz ?? 0.07);
          // Nervura: escura na frente, clara no verso.
          if (borda < 0.09 && u < 0.92) l += o.verso ? 0.1 : -0.16;
          // Contorno escuro: a folha da frente se separa da de trás.
          if (o.contorno !== false && (borda > 0.86 || u > 0.97)) l -= 0.2;
        }
        lum += l;
      }
      if (!dentro) continue;
      const a = dentro / 16, i = ((cy * C + py) * W + cx * C + px) * 2;
      img[i] = img[i] * (1 - a) + (lum / dentro) * a;
      img[i + 1] = img[i + 1] + (1 - img[i + 1]) * a;
    }
  }
}

/** Haste (raminho ou pecíolo) de `a` a `b`, afinando. */
function pintarHaste(img, cel, a, b, larg, brilho, ay = 1) {
  const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(d[0], d[1]);
  if (l < 1e-4) return;
  const passos = Math.max(2, Math.ceil(l * 80));
  for (let k = 0; k < passos; k++) {
    const t = k / passos, p = [a[0] + d[0] * t, a[1] + d[1] * t];
    pintarFolha(img, cel, p, [d[0] / l, d[1] / l], l / passos * 1.6, larg * (1 - 0.5 * t), 'agulha', brilho, { ay, haste: true });
  }
}

/** Fração já opaca ao longo do eixo de uma folha candidata (para deixar vãos). */
function ocupado(img, cel, origem, dir, comp, larg, ay = 1) {
  const { celula: C, largura: W } = ATLAS, [cx, cy] = celulaXY(cel);
  let n = 0, cheio = 0;
  for (let i = 1; i <= 6; i++) for (const s of [-0.25, 0, 0.25]) {
    const t = i / 7, x = origem[0] + dir[0] * comp * t - dir[1] * larg * s, y = (origem[1] + dir[1] * comp * t + dir[0] * larg * s) / ay;
    const px = Math.floor(x * C), py = Math.floor(y * C);
    n++;
    if (px < 0 || py < 0 || px >= C || py >= C) { cheio += 0.5; continue; }
    if (img[((cy * C + py) * W + cx * C + px) * 2 + 1] > 0.5) cheio++;
  }
  return cheio / n;
}

/** Dentro do triângulo do cartão (ápice no alto, base embaixo). */
const noTriangulo = (x, y, folga = 0) => y <= 1 - folga && Math.abs(x - 0.5) <= 0.5 * y - folga;

/** Brilho, verso e luz de uma folha (sorteio estável). */
function tomFolha(s) {
  const verso = hash(s * 1.7 + 0.3) < 0.2;
  return { brilho: (verso ? 1.16 : 0.92) + 0.2 * hash(s * 3.1 + 1.1), o: { verso, luz: (hash(s * 5.3) < 0.5 ? 1 : -1) * (0.05 + 0.06 * hash(s * 2.9)), fase: hash(s * 7.7) } };
}

/**
 * Ramo da espécie (variante `vr`): raminho principal da base ao ápice, com 1
 * ou 2 raminhos de lado; as folhas saem alternadas por pecíolo, com tamanho,
 * ângulo e tom sorteados, e só entram onde há vão (nada de massa sólida).
 */
function pintarRamo(img, k, especie, vr) {
  const f = FOLHA_T3[especie], cel = CELULA.ramo(k, vr), s0 = k * 101 + vr * 37;
  const agulha = f.forma === 'agulha';
  const curva = (hash(s0 + 1) - 0.5) * 0.16;
  const base = [0.5, 0.98], apice = [0.5 + curva, 0.12];
  const eixo = t => [base[0] + (apice[0] - base[0]) * t + Math.sin(t * Math.PI) * curva * 0.6, base[1] + (apice[1] - base[1]) * t];
  const hastes = [];
  for (let t = 0; t < 1; t += 0.05) hastes.push([eixo(t), eixo(t + 0.05), 0.016 * (1 - 0.5 * t)]);
  // Raminhos de lado.
  const nLado = agulha ? 3 : 2 + (hash(s0 + 2) < 0.5 ? 1 : 0);
  const pontas = [];
  for (let j = 0; j < nLado; j++) {
    const t = 0.16 + 0.4 * j / Math.max(1, nLado - 1) + 0.06 * hash(s0 + j * 5);
    const lado = (j + vr) % 2 ? 1 : -1, p = eixo(t);
    const ang = -Math.PI / 2 + lado * (0.55 + 0.3 * hash(s0 + j * 7));
    const comp = (agulha ? 0.3 : 0.26) * (1 - 0.35 * t);
    let q = [p[0] + Math.cos(ang) * comp, p[1] + Math.sin(ang) * comp];
    for (let tent = 0; tent < 6 && !noTriangulo(q[0], q[1], 0.04); tent++) q = [p[0] + (q[0] - p[0]) * 0.8, p[1] + (q[1] - p[1]) * 0.8];
    hastes.push([p, q, 0.011]);
    pontas.push({ p, q, ang });
  }
  for (const [a, b, l] of hastes) pintarHaste(img, cel, a, b, l, 0.52);
  // Pontos de folha: ao longo do principal e dos de lado.
  const pontos = [];
  const nPrin = agulha ? 9 : Math.max(3, f.n - pontas.length * 2 + 1);
  for (let i = 0; i < nPrin; i++) {
    const t = 0.08 + 0.9 * i / (nPrin - 1), p = eixo(Math.min(1, t));
    const lado = i % 2 ? 1 : -1, ultima = i === nPrin - 1;
    pontos.push({ p, ang: ultima ? -Math.PI / 2 + curva : -Math.PI / 2 + lado * (0.5 + 0.45 * hash(s0 + i * 3)), esc: ultima ? 0.85 : 1 });
  }
  for (const [j, { p, q, ang }] of pontas.entries()) {
    for (const t of agulha ? [0.3, 0.55, 0.8, 1] : [0.55, 1]) {
      const r = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      const lado = (t * 10 + j) % 2 < 1 ? 1 : -1;
      pontos.push({ p: r, ang: t === 1 ? ang : ang + lado * (0.45 + 0.35 * hash(s0 + j * 11 + t * 3)), esc: 0.9 });
    }
  }
  pontos.forEach(({ p, ang, esc }, i) => {
    const s = s0 + i * 13;
    if (agulha) {
      // Agulhas em leque dos dois lados, tom alternado.
      for (const lado of [-1, 1]) {
        const a2 = ang + lado * (0.75 + 0.35 * hash(s + lado));
        const c = f.comp * (0.75 + 0.4 * hash(s + 2 + lado)) * (0.6 + 0.4 * p[1]);
        pintarFolha(img, cel, p, [Math.cos(a2), Math.sin(a2)], c, c * 0.14, f, 0.72 + 0.3 * hash(s * 3 + lado), { contorno: false });
      }
      return;
    }
    const { brilho, o } = tomFolha(s);
    // Pecíolo curto e a folha depois dele; se não cabe ou não há vão, encolhe, gira, desiste.
    const tamanho = f.comp * esc * (0.75 + 0.45 * hash(s + 4)) * (0.5 + 0.7 * p[1]);
    for (let tent = 0; tent < 6; tent++) {
      const a2 = -Math.PI / 2 + (ang + Math.PI / 2) * (1 - 0.18 * tent);
      const d = [Math.cos(a2), Math.sin(a2)], c = tamanho * (1 - 0.12 * tent), pec = c * 0.2;
      const b = [p[0] + d[0] * pec, p[1] + d[1] * pec], ponta = [b[0] + d[0] * c, b[1] + d[1] * c];
      if (!noTriangulo(ponta[0], ponta[1], 0.02) || ocupado(img, cel, b, d, c, c * f.larg) > 0.42) continue;
      pintarHaste(img, cel, p, b, 0.009, 0.5);
      pintarFolha(img, cel, b, d, c, c * f.larg, f, brilho, o);
      return;
    }
  });
  // Fora do triângulo do cartão nada aparece.
  const C = ATLAS.celula, [cx, cy] = celulaXY(cel);
  for (let py = 0; py < C; py++) for (let px = 0; px < C; px++) {
    if (!noTriangulo((px + 0.5) / C, (py + 0.5) / C, -0.01)) img[((cy * C + py) * ATLAS.largura + cx * C + px) * 2 + 1] = 0;
  }
}

/**
 * Tufo do miolo (variante `vt`): folhas pequenas soltas num disco, as de trás
 * mais escuras e as da frente mais claras (volume), cada uma com contorno e
 * vão em volta — de perto, folhas; de longe, a massa da copa.
 */
function pintarTufo(img, k, especie, vt) {
  const f = FOLHA_T3[especie], cel = CELULA.tufo(k, vt), s0 = 500 + k * 71 + vt * 29;
  const agulha = f.forma === 'agulha';
  // Agulha curta (GL3a: o abeto) pede mais agulhas para o tufo ler a mesma massa.
  const n = agulha ? Math.round(90 * Math.max(1, (0.24 / f.comp) ** 1.6)) : 60;
  for (let i = 0; i < n; i++) {
    const t = i / n, s = s0 + i * 17;
    const ang = hash(s * 1.37) * Math.PI * 2, r = 0.36 * Math.sqrt(hash(s * 0.791 + 0.5));
    const p = [0.5 + Math.cos(ang) * r, 0.5 + Math.sin(ang) * r];
    // Folha aponta para fora do centro (como num tufo visto de frente), com desvio.
    const a2 = ang + (hash(s * 0.5 + 2) - 0.5) * 1.4;
    const d = [Math.cos(a2), Math.sin(a2)];
    const c = f.comp * (agulha ? 0.75 : 0.62) * (0.75 + 0.5 * hash(s * 2.31));
    const b = [p[0] - d[0] * c * 0.4, p[1] - d[1] * c * 0.4];
    if (agulha) { pintarFolha(img, cel, b, d, c, c * 0.14, f, 0.55 + 0.45 * t, { contorno: false }); continue; }
    if (ocupado(img, cel, b, d, c, c * f.larg) > 0.55) continue;
    const { brilho, o } = tomFolha(s);
    pintarFolha(img, cel, b, d, c, c * f.larg, f, brilho * (0.68 + 0.4 * t), o);
  }
}

/**
 * Cortina do salgueiro (variante `vc`): o raminho pendente desce pelo meio
 * (x = 0,5 em cima e embaixo, para os trechos emendarem) e solta folhas em
 * lança dos dois lados, com um raminho curto de lado. A célula vale `AY` ×
 * mais alta que larga no mundo.
 */
export const CORTINA = Object.freeze({ ay: 2, largura: 0.34 });
function pintarCortina(img, vc) {
  const f = FOLHA_T3.Salgueiro, cel = CELULA.cortina(vc), s0 = 900 + vc * 53, ay = CORTINA.ay;
  const xr = y => 0.5 + 0.05 * Math.sin(y / ay * Math.PI * 2 + vc) * Math.sin(y / ay * Math.PI);
  for (let y = 0; y < ay; y += 0.04) pintarHaste(img, cel, [xr(y), y], [xr(y + 0.04), y + 0.04], 0.022, 0.5, ay);
  // Raminho de lado, curto, preso no meio.
  const yl = ay * (0.3 + 0.3 * hash(s0)), lado = vc % 2 ? 1 : -1, pl = [xr(yl), yl], ql = [0.5 + lado * 0.3, yl + 0.55];
  pintarHaste(img, cel, pl, ql, 0.014, 0.5, ay);
  const pontos = [];
  for (let i = 0; i < 9; i++) pontos.push([xr(ay * (i + 0.3) / 9), ay * (i + 0.3) / 9, i % 2 ? 1 : -1]);
  for (let i = 0; i < 3; i++) { const t = 0.3 + 0.3 * i; pontos.push([pl[0] + (ql[0] - pl[0]) * t, pl[1] + (ql[1] - pl[1]) * t, i % 2 ? lado : -lado]); }
  pontos.forEach(([x, y, l], i) => {
    const s = s0 + i * 7;
    const ang = Math.PI / 2 + l * (0.35 + 0.35 * hash(s)), d = [Math.cos(ang), Math.sin(ang)];
    const c = 0.48 * (0.75 + 0.4 * hash(s + 1));
    const { brilho, o } = tomFolha(s);
    pintarFolha(img, cel, [x + d[0] * 0.03, y + d[1] * 0.03], d, c, c * f.larg, f, brilho, { ...o, ay });
  });
}

/** O atlas em escala de cinza + alfa (brilho × `ganho` no shader); `rgba` para o PNG. */
export function gerarAtlas() {
  const { largura: W, altura: H, celula: C } = ATLAS;
  const img = new Float32Array(W * H * 2);
  for (let i = 0; i < W * H; i++) img[i * 2] = 0.75; // cor de fundo sem halo claro nem escuro no mip
  ESPECIES_T3.forEach((e, k) => {
    for (let v = 0; v < ATLAS.variantesRamo; v++) pintarRamo(img, k, e, v);
    for (let v = 0; v < ATLAS.variantesTufo; v++) pintarTufo(img, k, e, v);
  });
  for (let v = 0; v < ATLAS.variantesCortina; v++) pintarCortina(img, v);
  const [sx, sy] = celulaXY(CELULA.solido);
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

function uvCelula(cel, x, y) {
  const { celula: C, largura: W, altura: H } = ATLAS;
  const pad = 1.5 / C;
  const [cx, cy] = celulaXY(cel);
  const px = pad + x * (1 - 2 * pad), py = pad + y * (1 - 2 * pad);
  return [(cx + px) * C / W, (cy + py) * C / H];
}

// --- a copa -----------------------------------------------------------------

/** A espécie T3 pelo nome da malha (`Folhas_<Especie>_<i>`). */
export function especieDaCopa(nome) {
  const m = /^Folhas_([A-Za-z]+)_\d+$/.exec(nome);
  return m && ESPECIES_T3.includes(m[1]) ? m[1] : null;
}

/** Gira `v` em volta do eixo unitário `k` (Rodrigues). */
function girar(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a);
  const kxv = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
  return add(add(mul(v, c), mul(kxv, s)), mul(k, dot(k, v) * (1 - c)));
}
const cruz = (a, b) => V(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);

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

  // 1. Cartões de ramo (os de fora): `porFolha` cartões menores por folha
  //    (T3b), o primeiro no lugar dela e os outros em leque — girados no
  //    plano, inclinados para fora dele e deslocados de lado —, cada um com
  //    uma variante sorteada do ramo.
  let nCartoes = 0;
  for (const { f, i } of mantidas) {
    const esc = T3.escalaEspecie[especie] ?? T3.escala;
    const eixo0 = sub(f.topo, f.base), lado0 = f.lado;
    const normal = norm(cruz(lado0, eixo0));
    const q0 = pend[f.i0];
    const topoP = q0 && q0[0] > 0 ? q0[0] + vertices[f.i0][1] : null;
    for (let c = 0; c < (T3.porFolhaEspecie[especie] ?? T3.porFolha); c++) {
      const s = i * 7 + c * 131;
      let eixo = eixo0, lado = lado0, base = f.base, e = esc;
      if (c > 0) {
        const sinal = c % 2 ? 1 : -1;
        const giro = sinal * (T3.leque + 0.3 * hash(s + 1)), incl = (hash(s + 2) - 0.5) * 2 * T3.inclinacao;
        eixo = girar(eixo, normal, giro); lado = girar(lado, normal, giro);
        const ne = norm(eixo);
        lado = girar(lado, ne, incl);
        base = add(add(base, mul(lado0, sinal * 0.5 * esc)), mul(eixo0, 0.12 + 0.15 * hash(s + 3)));
        e = esc * (0.82 + 0.22 * hash(s + 4));
      }
      const l = mul(lado, e);
      const pts = [add(base, l), sub(base, l), add(base, mul(eixo, e))];
      const flip = hash(s * 3 + 1) < 0.5;
      const cel = CELULA.ramo(k, Math.floor(hash(s * 5 + 2) * ATLAS.variantesRamo));
      const uvs = [uvCelula(cel, flip ? 1 : 0, 1), uvCelula(cel, flip ? 0 : 1, 1), uvCelula(cel, 0.5, 0)];
      const rnd = 0.15 + 0.85 * hash(i + c * 0.37);
      for (let j = 0; j < 3; j++) {
        const nrm = normais ? normais[f.i0 + j] : V(0, 1, 0);
        const pd = q0 ? [topoP === null ? 0 : Math.max(0, topoP - pts[j][1]), q0[1], q0[2]] : null;
        emitir(pts[j], f.cor, nrm, uvs[j], [0, 0, 0, rnd], pd);
      }
      elementos.push({ c: mul(add(add(pts[0], pts[1]), pts[2]), 1 / 3), r: T3.raioCartao * len(mul(eixo, e)) });
      nCartoes++;
    }
  }
  // 2. Triângulos soltos (a saia da conífera: com o ramo; as fitas do salgueiro: sólidas).
  const cortinas = new Map();
  for (const r of regs) {
    if (r.k === 'folha') continue;
    const uvs = r.k === 'fita'
      ? [0, 1, 2].map(() => uvCelula(CELULA.solido, 0.5, 0.5))
      : [uvCelula(CELULA.ramo(k, 0), 0, 1), uvCelula(CELULA.ramo(k, 0), 1, 1), uvCelula(CELULA.ramo(k, 0), 0.5, 0)];
    for (let j = 0; j < 3; j++) emitir(vertices[r.i0 + j], cores[r.i0 + j], normais ? normais[r.i0 + j] : V(0, 1, 0), uvs[j], [0, 0, 0, r.k === 'fita' ? 1 : 0.15 + 0.85 * hash(r.i0)], pend[r.i0 + j]);
    // A fita pendente (com pêndulo) é uma cortina do salgueiro: guarda o eixo dela.
    const q = pend[r.i0];
    if (r.k === 'fita' && q) {
      const fase = q[2], ys = [0, 1, 2].map(j => vertices[r.i0 + j]);
      const cort = cortinas.get(fase) ?? { pts: [], comprimento: q[1], fase, cores: [] };
      cort.pts.push(...ys);
      cortinas.set(fase, cort);
    }
  }
  for (const f of folhas) { const q = pend[f.i0]; if (q && cortinas.has(q[2])) cortinas.get(q[2]).cores.push(f.cor); }
  // 3. Billboards do miolo: k-médias determinístico das folhas de dentro.
  const corMedia = (lista, fator = 0.9) => {
    const s = [0, 0, 0];
    for (const c of lista) [1, 3, 5].forEach((o, j) => { s[j] += parseInt(c.slice(o, o + 2), 16); });
    return '#' + s.map(x => Math.min(255, Math.round(x / lista.length * fator)).toString(16).padStart(2, '0')).join('');
  };
  let nBill = 0;
  const billboard = (c, lado, cor, rnd) => {
    const nrm = foraCopa(c);
    const cel = CELULA.tufo(k, Math.floor(hash(nBill++ * 3.7 + 1) * ATLAS.variantesTufo));
    const cantos = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (const [x, y] of cantos) emitir(c, cor, nrm, uvCelula(cel, x + 0.5, 0.5 - y), [x, y, lado, rnd], null);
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
    const idx = dono.flatMap((d, i) => (d === j ? [i] : []));
    if (!idx.length) return;
    const raio = Math.max(...idx.map(i => len(sub(mids[i], c))));
    const lado = 2 * (Math.min(raio, 1.4) * T3.tufo + tamFolha * 0.5);
    lados.push(lado);
    billboard(lerp(c, centro, T3.recuo), lado, corMedia(idx.map(i => dentro[i].f.cor)), 0.6 * hash(j * 7 + 3));
  });
  // 4. Salgueiro (T3b): camadas de cortina por dentro e por fora de cada
  //    cortina — painéis pendentes com o raminho e as folhas em lança do
  //    atlas, girados e recuados, que balançam com o pêndulo da cortina
  //    (fase vizinha). A de dentro, mais escura (sombra da copa).
  let nCamadas = 0;
  for (const cort of [...cortinas.values()].sort((a, b) => a.fase - b.fase)) {
    const ys = cort.pts.map(p => p[1]);
    const yTopo = Math.max(...ys), yFundo = Math.min(...ys);
    const meio = cort.pts.reduce(add, V()).map(x => x / cort.pts.length);
    const radial = norm(V(meio[0] - centro[0], 0, meio[2] - centro[2]));
    const cor0 = cort.cores.length ? corMedia(cort.cores, 1) : '#7aa04a';
    T3.camadas.forEach(([rec, desl, fCor], ci) => {
      const s = nCamadas * 7.3 + ci;
      const giro = (hash(s + 1) - 0.5) * 1.2;
      const dirR = girar(radial, V(0, 1, 0), giro);
      const ladoV = mul(norm(cruz(V(0, 1, 0), dirR)), CORTINA.largura * 0.5);
      const topo = add(V(meio[0], yTopo - 0.05 - 0.25 * hash(s + 2), meio[2]), add(mul(radial, rec), mul(norm(ladoV), desl)));
      const queda = (yTopo - yFundo) * (0.75 + 0.25 * hash(s + 3));
      const trechos = Math.max(1, Math.round(queda / (CORTINA.largura * CORTINA.ay)));
      const passo = queda / trechos, cor = corMedia([cor0], fCor);
      const nrm = norm(add(radial, V(0, 0.35, 0)));
      const fase = cort.fase + 0.6 * (ci + 1), rnd = 0.15 + 0.85 * hash(s + 4);
      for (let t = 0; t < trechos; t++) {
        const cel = CELULA.cortina(Math.floor(hash(s * 3 + t) * ATLAS.variantesCortina));
        const a = sub(topo, V(0, t * passo, 0)), b = sub(a, V(0, passo, 0));
        const quad = [[add(a, ladoV), 0, 0], [sub(a, ladoV), 1, 0], [sub(b, ladoV), 1, 1], [add(a, ladoV), 0, 0], [sub(b, ladoV), 1, 1], [add(b, ladoV), 0, 1]];
        for (const [p, u, v] of quad) emitir(p, cor, nrm, uvCelula(cel, u, v), [0, 0, 0, rnd], [Math.max(0, yTopo - p[1]), cort.comprimento, fase]);
        elementos.push({ c: lerp(a, b, 0.5), r: CORTINA.largura * 0.6 });
      }
      nCamadas++;
    });
  }
  // 5. Capa dos galhos: o que fica fora do volume (acima da base da copa) ganha um tufo.
  const alturas = folhas.filter(f => !pend[f.i0]).map(f => f.base[1]).sort((a, b) => a - b);
  const baseCopa = alturas.length ? alturas[Math.floor(alturas.length * T3.percentilBase)] : -Infinity;
  const ladoCapa = Math.max(T3.capaMin, lados.length ? lados.sort((a, b) => a - b)[Math.floor(lados.length / 2)] * T3.capa : T3.capaMin);
  const corCapa = corMedia(folhas.map(f => f.cor));
  let nCapa = 0;
  for (const p of amostrar(t3.galhos, T3.passo, baseCopa)) {
    if (coberto(p, elementos)) continue;
    billboard(p, ladoCapa, corCapa, 0.2 + 0.6 * hash(nCapa++ * 11 + 5));
  }
  const m = { v: out.v, c: out.c, n: out.n, uv: out.uv, b: out.b, tri: out.c.length / 3 };
  if (temPend) m.p = out.p;
  Object.defineProperty(m, 'volume', { enumerable: false, value: { elementos, galhos: t3.galhos, baseCopa, capa: nCapa, billboards: lados.length + nCapa, cartoes: nCartoes, folhasFora: mantidas.length, camadas: nCamadas, folhas: folhas.length } });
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

/**
 * Fração opaca e brilho médio do triângulo do ramo e do disco do tufo de uma
 * espécie, na variante `v` (para o teste e o ajuste).
 */
export function cobertura(atlas, especie, v = 0) {
  const k = ESPECIES_T3.indexOf(especie), C = ATLAS.celula;
  const medir = (cel, dentro) => {
    const [cx, cy] = celulaXY(cel);
    let n = 0, a = 0, l = 0;
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      if (!dentro((x + 0.5) / C, (y + 0.5) / C)) continue;
      const i = ((cy * C + y) * ATLAS.largura + cx * C + x) * 4;
      n++; if (atlas.rgba[i + 3] >= 128) { a++; l += atlas.rgba[i] / 255 * ATLAS.ganho; }
    }
    return { opaco: a / n, brilho: a ? l / a : 0 };
  };
  return {
    ramo: medir(CELULA.ramo(k, v), (x, y) => Math.abs(x - 0.5) <= 0.5 * y),
    tufo: medir(CELULA.tufo(k, v), (x, y) => Math.hypot(x - 0.5, y - 0.5) <= 0.42),
  };
}

/**
 * Vãos do ramo: pedaços transparentes do triângulo cercados de folha (o
 * desenho não é uma massa só). Conta as manchas de vazio de mais de 6 px que
 * não tocam a borda do triângulo.
 */
export function vaosDoRamo(atlas, especie, v = 0) {
  const k = ESPECIES_T3.indexOf(especie), C = ATLAS.celula, [cx, cy] = celulaXY(CELULA.ramo(k, v));
  const vazio = (x, y) => atlas.rgba[((cy * C + y) * ATLAS.largura + cx * C + x) * 4 + 3] < 128;
  const visto = new Uint8Array(C * C);
  let vaos = 0;
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    if (visto[y * C + x] || !vazio(x, y) || !noTriangulo((x + 0.5) / C, (y + 0.5) / C)) continue;
    let tam = 0, borda = false;
    const pilha = [[x, y]];
    visto[y * C + x] = 1;
    while (pilha.length) {
      const [px, py] = pilha.pop();
      tam++;
      if (!noTriangulo((px + 0.5) / C, (py + 0.5) / C, 0.03)) borda = true;
      for (const [qx, qy] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) {
        if (qx < 0 || qy < 0 || qx >= C || qy >= C || visto[qy * C + qx] || !vazio(qx, qy)) continue;
        if (!noTriangulo((qx + 0.5) / C, (qy + 0.5) / C)) { borda = true; continue; }
        visto[qy * C + qx] = 1; pilha.push([qx, qy]);
      }
    }
    if (!borda && tam > 6) vaos++;
  }
  return vaos;
}

// --- AC7b: o cartão ajustado ao contorno ------------------------------------

/**
 * AC7b (o AC7 da grama nas copas T3): o cartão de ramo era o triângulo
 * inteiro da célula (79 % vazio) e o billboard do miolo o quadrado inteiro
 * (64 % vazio). Para cada célula de ramo e de tufo do atlas sai daqui um
 * polígono convexo (no espaço da célula, 0..1, y para baixo) que cobre tudo o
 * que o recorte da copa (`copa_t3_view`, `RECORTE`: alfa × (1 + 0,35·lod) ≥
 * 0,5) pode deixar passar. O jogo desenha o cartão inteiro (o ajustado não
 * rendeu no aparelho) e só usa a grade do atlas que vai junto (`colunas`,
 * `linhas`, `recuo`), na copa da sombra (`copa_sombra_simples`). Conservador, como o da grama:
 *
 * - os mips 0..`niveis` do atlas INTEIRO (caixa 2×2, a do `generateMipmap`;
 *   a borda da célula lê o vizinho, como na GPU), cada um no filtro bilinear
 *   e no corte mais baixo em que ele ainda pesa no trilinear (lod = nível + 1);
 * - `margem` texels (do nível 0) em volta do casco;
 * - recortado pela forma de antes (o triângulo do ramo ou o quadrado do tufo:
 *   nada novo aparece) e simplificado por fora, sem sair dela, até o teto de
 *   vértices do tipo.
 *
 * O teto (medido, média das 55 células; a área em fração da forma de antes):
 * ramo 3 → 100 %, 4 → 79 %, 5 → 67 %, 6 → 64 %, 7 → 62,5 %, casco 62 %; tufo
 * 4 → 99 %, 5 → 90 %, 6 → 84 %, 7 → 79 %, 8 → 76,5 %, casco 74,5 %. A
 * geometria vai indexada à tela e à sombra (lote 6): o polígono de n vértices
 * custa n vértices e n − 2 triângulos. No pacote há 20 542 cartões de ramo
 * (0,22 u² cada, em média) e 2 558 billboards (0,63 u²): a área poupada POR
 * VÉRTICE a mais é ramo 3 → 4 0,046 u², 4 → 5 0,027, 5 → 6 0,006; tufo 4 → 6
 * 0,047, 6 → 7 0,033, 7 → 8 0,016. O equilíbrio: cada vértice a mais tem de
 * poupar ≥ 0,04 u² (~45 px de perto), então o ramo para no 4 (+1 vértice e +1
 * triângulo, −21 % de área) e o tufo no 6 (+2 e +2, −16 %). Os triângulos da
 * copa sobem 1,9× (28 040 → ~53 700 no pacote; com 5 e 7 seriam 2,7×, para
 * −33 % e −21 %).
 */
export const CONTORNO_T3 = Object.freeze({ niveis: 4, grade: 256, margem: 1.5, verticesRamo: 4, verticesTufo: 6 });

/** A forma de antes no espaço da célula (anti-horário pela `cruz2`, y para baixo). */
export const FORMA_RAMO = Object.freeze([[0, 1], [0.5, 0], [1, 1]].map(p => Object.freeze(p)));
export const FORMA_TUFO = Object.freeze([[0, 0], [1, 0], [1, 1], [0, 1]].map(p => Object.freeze(p)));

const cruz2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
/** Área com sinal (positiva no sentido da `cruz2`). */
export const areaPoligono = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
/** Casco convexo (cadeia monótona), sem colineares. */
export function cascoConvexo(pontos) {
  const p = [...pontos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lado = lista => { const out = []; for (const q of lista) { while (out.length >= 2 && cruz2(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); } return out; };
  return lado(p).slice(0, -1).concat(lado([...p].reverse()).slice(0, -1));
}
/** Dentro do polígono convexo `reg` (com folga). */
export const dentroDoConvexo = (reg, q, folga = 1e-9) => reg.every((a, i) => cruz2(a, reg[(i + 1) % reg.length], q) >= -folga);
/** Sutherland–Hodgman: `p` recortado pelo convexo `reg`. */
function recortarConvexo(p, reg) {
  let out = p;
  for (let i = 0; i < reg.length && out.length; i++) {
    const a = reg[i], b = reg[(i + 1) % reg.length], ent = out;
    out = [];
    for (let j = 0; j < ent.length; j++) {
      const P = ent[j], Q = ent[(j + 1) % ent.length], dp = cruz2(a, b, P), dq = cruz2(a, b, Q);
      if (dp >= 0) out.push(P);
      if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
    }
  }
  return cascoConvexo(out);
}
/** Simplifica por fora (contém a entrada), sem sair de `reg`, até `n` vértices; `null` se não dá. */
export function simplificarPorFora(poligono, n, reg) {
  let p = poligono.map(q => [q[0], q[1]]);
  while (p.length > n) {
    let melhor = -1, menor = Infinity, ponto = null;
    for (let i = 0; i < p.length; i++) {
      const m = p.length, a = p[(i - 1 + m) % m], b = p[i], c = p[(i + 1) % m], d = p[(i + 2) % m];
      const r = [b[0] - a[0], b[1] - a[1]], s = [c[0] - d[0], c[1] - d[1]], den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-12) continue;
      const t = ((c[0] - b[0]) * s[1] - (c[1] - b[1]) * s[0]) / den, w = ((c[0] - b[0]) * r[1] - (c[1] - b[1]) * r[0]) / den;
      if (t < 0 || w < 0) continue;
      const q = [b[0] + t * r[0], b[1] + t * r[1]];
      if (!dentroDoConvexo(reg, q)) continue;
      const area = Math.abs(areaPoligono([b, q, c]));
      if (area < menor) { menor = area; melhor = i; ponto = q; }
    }
    if (melhor < 0) return null;
    const j = (melhor + 1) % p.length;
    p = cascoConvexo(p.flatMap((q, i) => (i === melhor ? [ponto] : i === j ? [] : [q])));
  }
  return p;
}

/** A cadeia de mips do alfa do atlas inteiro (caixa 2×2), níveis 0..`ate`. */
export function mipsDoAtlas(atlas, ate = CONTORNO_T3.niveis) {
  const { largura: W, altura: H } = atlas;
  const a = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = atlas.rgba[i * 4 + 3] / 255;
  const niveis = [{ w: W, h: H, a }];
  while (niveis.length <= ate) {
    const p = niveis[niveis.length - 1], w = p.w >> 1, h = p.h >> 1, b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 2 * y * p.w + 2 * x; b[y * w + x] = (p.a[k] + p.a[k + 1] + p.a[k + p.w] + p.a[k + p.w + 1]) / 4; }
    niveis.push({ w, h, a: b });
  }
  return niveis;
}
/** Bilinear de um nível (centro do texel, borda presa). */
export function alfaBilinear(n, u, v) {
  const x = u * n.w - 0.5, y = v * n.h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const at = (i, j) => n.a[Math.min(n.h - 1, Math.max(0, j)) * n.w + Math.min(n.w - 1, Math.max(0, i))];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}
/** O corte do recorte da copa no nível `L` do mip (o mais baixo em que ele pesa: lod = L + 1). */
export const corteDoNivel = L => 0.5 / (1 + 0.35 * (L + 1)) - 0.5 / 255;
/** O uv do ponto (x, y) da célula (o mesmo `uvCelula` da copa). */
export const uvDaCelula = (cel, x, y) => uvCelula(cel, x, y);
/** Margem (texels do nível 0) no espaço da célula. */
const passoDaCelula = () => 1 / (ATLAS.celula * (1 - 3 / ATLAS.celula));

/** O polígono ajustado de uma célula: o casco do alfa visível, com margem, recortado pela forma e simplificado. */
export function contornoDaCelula(niveis, cel, forma, vertices, o = {}) {
  const G = o.grade ?? CONTORNO_T3.grade, nNiveis = o.niveis ?? CONTORNO_T3.niveis;
  const pontos = [];
  const dentro = new Uint8Array((G + 1) * (G + 1));
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) dentro[j * (G + 1) + i] = dentroDoConvexo(forma, [i / G, j / G], 0.02) ? 1 : 0;
  // uv linear em x e y (`uvCelula`): a origem e o passo da grade.
  const [u0, v0] = uvCelula(cel, 0, 0), [u1, v1] = uvCelula(cel, 1, 1), du = (u1 - u0) / G, dv = (v1 - v0) / G;
  const visto = new Uint8Array((G + 1) * (G + 1));
  for (let L = 0; L <= nNiveis; L++) {
    const corte = corteDoNivel(L);
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const k = j * (G + 1) + i;
      if (!dentro[k] || visto[k]) continue;
      if (alfaBilinear(niveis[L], u0 + i * du, v0 + j * dv) >= corte) { visto[k] = 1; pontos.push([i / G, j / G]); }
    }
  }
  if (pontos.length < 3) return forma.map(p => [...p]);
  const m = (o.margem ?? CONTORNO_T3.margem) * passoDaCelula();
  const comMargem = cascoConvexo(pontos).flatMap(([x, y]) => [[x - m, y - m], [x + m, y - m], [x + m, y + m], [x - m, y + m]]);
  const casco = recortarConvexo(cascoConvexo(comMargem), forma);
  return simplificarPorFora(casco, vertices, forma) ?? forma.map(p => [...p]);
}

/**
 * Os contornos de todas as células de ramo e de tufo do atlas ativo, para o
 * `flora_t3.bin` (`contornos`): o leiaute (colunas, linhas e o recuo da
 * célula, para o jogo achar a célula e o ponto pelo uv) e, por célula, os
 * pontos (x, y) arredondados PARA FORA em 4 casas (cada um empurrado do
 * centro do polígono antes de arredondar, e preso à forma).
 */
export function contornosT3(atlas = gerarAtlas()) {
  const niveis = mipsDoAtlas(atlas);
  const celulas = {};
  const fazer = (cel, forma, n) => {
    const p = contornoDaCelula(niveis, cel, forma, n);
    const c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
    celulas[cel] = p.map(([x, y]) => {
      const d = Math.hypot(x - c[0], y - c[1]) || 1, e = 1e-4;
      let q = [x + (x - c[0]) / d * e, y + (y - c[1]) / d * e];
      q = q.map(t => Math.min(1, Math.max(0, Math.round(t * 1e4) / 1e4)));
      return q;
    });
  };
  ESPECIES_T3.forEach((_, k) => {
    for (let v = 0; v < ATLAS.variantesRamo; v++) fazer(CELULA.ramo(k, v), FORMA_RAMO, CONTORNO_T3.verticesRamo);
    for (let v = 0; v < ATLAS.variantesTufo; v++) fazer(CELULA.tufo(k, v), FORMA_TUFO, CONTORNO_T3.verticesTufo);
  });
  return { colunas: ATLAS.colunas, linhas: ATLAS.linhas, recuo: 1.5 / ATLAS.celula, celulas };
}
