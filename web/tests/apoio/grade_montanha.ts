/**
 * O núcleo da montanha triângulo a triângulo, na treliça do jogo (0,5 u) e com
 * a regra de andar, pular e cair (`sim/mundo.ts`): o que é penhasco, se o cume
 * se alcança a pé e onde a criatura ficaria presa.
 */
import { REGRA_MONTANHA, REGRA_RELEVO } from '../../src/sim/mundo';
import { CONTATO_PADRAO } from '../../src/sim/contato';
import { chaveDaMontanha, type Macico } from '../../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, alturaProcedural } from '../../src/sim/mapa/relevo';
import { pedrasDaMontanha } from '../../src/sim/mapa/pedras_montanha';

const MEIO = 260;
const NUCLEO = 222;
/** O pulo olhado (u, em meias unidades): o parado chega a 2,7 u; o correndo, a 4,5 u, dá mais saídas. */
const PULO = 6;
/** Raio (u) da pedra que barra por unidade de escala (`contato.colisoresDaFlora`) e o do corpo. */
const PEDRA = 0.85;
const CORPO = CONTATO_PADRAO.raio_corpo_m!;
const DIRECOES = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]].flatMap(([a, b]) => [[a, b], [-a, -b]]);

export interface GradeMontanha {
  /** Fração do núcleo acima de 45°. */
  penhasco: number;
  cumeAPe: boolean;
  /** As trilhas que não se andam de ponta a ponta, na parte que cabe na grade, sem sair da largura delas: o último ponto a que se chega. */
  cortados: Array<{ caminho: number; x: number; z: number }>;
  /** Fração do chão andável do núcleo a que a criatura chega, a pé, pulando ou caindo. */
  alcance: number;
  /** Áreas (u²) a que se chega e de onde não se volta à base. */
  presos: Array<{ x: number; z: number; area: number }>;
  /** Saltos para baixo que a regra recusa por acabarem num recanto. */
  recantos: Array<{ deX: number; deZ: number; x: number; z: number; desce: number }>;
}

/** As faixas em que as alturas da grade se dividem: medi-las é quase todo o tempo, e no CI a grade inteira passa de um minuto. */
export const FAIXAS_DA_GRADE = [0, 1, 2, 3] as const;
const alturas = new Map<number, { H: Float32Array; feitas: Set<number> }>();

/** Mede a faixa `f` das alturas da grade, uma vez, e a guarda para `gradeDaMontanha`: cada faixa cabe num caso de teste. */
export function medirFaixa(semente: number, m: Macico, f: number): Float32Array {
  const n = MEIO * 4 + 1, x0 = Math.round(m.x) - MEIO, z0 = Math.round(m.z) - MEIO, chave = chaveDaMontanha(m, semente);
  let a = alturas.get(chave);
  if (!a) alturas.set(chave, a = { H: new Float32Array(n * n), feitas: new Set() });
  if (!a.feitas.has(f)) {
    const passo = Math.ceil(n / FAIXAS_DA_GRADE.length);
    for (let j = f * passo; j < Math.min(n, (f + 1) * passo); j++) for (let i = 0; i < n; i++) a.H[j * n + i] = alturaProcedural(x0 + i / 2, z0 + j / 2, semente);
    a.feitas.add(f);
  }
  return a.H;
}

/** Anda cada trilha, cada parte dela dentro da grade, de triângulo em triângulo e só por dentro da largura dela: as que param antes do fim. */
function caminhosCortados(semente: number, m: Macico, chao: Uint8Array, N: number, x0: number, z0: number): GradeMontanha['cortados'] {
  const cortados: GradeMontanha['cortados'] = [], dentro = (v: number): boolean => v > 2 && v < N / 2 - 2;
  caminhosDaMontanha(semente, LONGE_DO_RELEVO, m).forEach((c, caminho) => {
    const cabe = (k: number): boolean => k < c.x.length && dentro(c.x[k] - x0) && dentro(c.z[k] - z0);
    for (let de = 0, fim = 0; de < c.x.length; de = fim + 1) {
      fim = de;
      if (!cabe(de)) continue;
      while (cabe(fim + 1)) fim++;
      /** O ponto do eixo mais adiante perto de cada triângulo da faixa da trilha. */
      const faixa = new Map<number, number>(), comeco = new Set<number>();
      for (let k = de; k <= fim; k++) {
        const u = (c.x[k] - x0) * 2, v = (c.z[k] - z0) * 2, r = 2 * c.meia[k];
        for (let j = Math.floor(v - r); j <= v + r; j++) for (let i = Math.floor(u - r); i <= u + r; i++) for (const t of [0, 1]) {
          const d = Math.hypot(i + (t ? 0.33 : 0.67) - u, j + (t ? 0.67 : 0.33) - v), w = (j * N + i) * 2 + t;
          if (d > r || chao[w] !== 1) continue;
          faixa.set(w, k);
          // Começa rente ao eixo: no terreiro largo, o começo é também dos pontos adiante.
          if (k < de + 3 && d <= 3) comeco.add(w);
        }
      }
      const fila = [...comeco], vistos = new Set(fila);
      let longe = de;
      while (fila.length) {
        const w = fila.pop()!, i = (w >> 1) % N;
        longe = Math.max(longe, faixa.get(w)!);
        for (const v of w & 1 ? [w ^ 1, i > 0 ? w - 3 : -1, w + 2 * N - 1] : [w ^ 1, i < N - 1 ? w + 3 : -1, w - 2 * N + 1]) if (faixa.has(v) && !vistos.has(v)) { vistos.add(v); fila.push(v); }
      }
      if (longe < fim) cortados.push({ caminho, x: c.x[longe], z: c.z[longe] });
    }
  });
  return cortados;
}

export function gradeDaMontanha(semente: number, m: Macico): GradeMontanha {
  const n = MEIO * 4 + 1, N = n - 1, x0 = Math.round(m.x) - MEIO, z0 = Math.round(m.z) - MEIO;
  const H = FAIXAS_DA_GRADE.map((f) => medirFaixa(semente, m, f))[0];
  // 4 MB por semente: quem chama guarda o resultado, não as alturas.
  alturas.delete(chaveDaMontanha(m, semente));
  const T = N * N * 2, limite = Math.tan((REGRA_RELEVO.andarMaxGraus * Math.PI) / 180);
  // O penhasco é forma do mapa: mais de 45°, seja qual for a encosta que se sobe a pé.
  // 0: falésia; 1: anda; 2: pedra que barra. Triângulo 0, o de cima da diagonal; 1, o de baixo.
  const chao = new Uint8Array(T);
  let nucleo = 0, ingreme = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
    const g0 = Math.hypot(b - a, d - b) * 2, g1 = Math.hypot(d - c, c - a) * 2, k = (j * N + i) * 2;
    if (g0 <= limite) chao[k] = 1;
    if (g1 <= limite) chao[k + 1] = 1;
    if (Math.hypot(x0 + i / 2 - m.x, z0 + j / 2 - m.z) < NUCLEO) { nucleo += 2; ingreme += Number(g0 > 1) + Number(g1 > 1); }
  }
  const na = (x: number, z: number): number => {
    const u = (x - x0) * 2, v = (z - z0) * 2, i = Math.min(N - 1, Math.max(0, Math.floor(u))), j = Math.min(N - 1, Math.max(0, Math.floor(v)));
    const fx = u - i, fz = v - j, a = H[j * n + i], d = H[(j + 1) * n + i + 1];
    return fx >= fz ? a * (1 - fx) + d * fz + H[j * n + i + 1] * (fx - fz) : a * (1 - fz) + H[(j + 1) * n + i] * (fz - fx) + d * fx;
  };
  // Só as pedras tiram chão de andar; o recanto da regra olha o chão sem elas.
  const semPedra = chao.slice();
  const barram = pedrasDaMontanha(x0 + 2, z0 + 2, x0 + 2 * MEIO - 2, z0 + 2 * MEIO - 2, semente, na)
    .flatMap((p) => (!p.barra ? [] : p.pes ?? [{ x: p.x, z: p.z, raio: PEDRA * p.escala }]));
  for (const p of barram) {
    const r = p.raio + CORPO, u = (p.x - x0) * 2, v = (p.z - z0) * 2;
    for (let j = Math.floor(v - 2 * r); j <= v + 2 * r; j++) for (let i = Math.floor(u - 2 * r); i <= u + 2 * r; i++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      if (Math.hypot(i + 0.67 - u, j + 0.33 - v) < 2 * r) chao[(j * N + i) * 2] = 0;
      if (Math.hypot(i + 0.33 - u, j + 0.67 - v) < 2 * r) chao[(j * N + i) * 2 + 1] = 0;
    }
  }
  /** As áreas ligadas a pé: o número de cada triângulo e o tamanho de cada área. */
  const areas = (livre: Uint8Array): { de: Int32Array; tam: number[] } => {
    const de = new Int32Array(T).fill(-1), tam: number[] = [], pilha = new Int32Array(T);
    for (let t = 0; t < T; t++) {
      if (de[t] >= 0 || livre[t] !== 1) continue;
      let sp = 0, q = 0;
      const por = (w: number): void => { if (de[w] < 0 && livre[w] === 1) { de[w] = tam.length; pilha[sp++] = w; } };
      por(t);
      while (sp) {
        const w = pilha[--sp], k = w >> 1, i = k % N, j = Math.floor(k / N);
        q++;
        por(w ^ 1);
        if (w & 1) { if (i > 0) por(w - 3); if (j < N - 1) por((k + N) * 2); }
        else { if (i < N - 1) por(w + 3); if (j > 0) por((k - N) * 2 + 1); }
      }
      tam.push(q);
    }
    return { de, tam };
  };
  const { de, tam } = areas(chao), livre = areas(semPedra), basta = REGRA_MONTANHA.recanto * 8;
  const alto = (i: number, j: number): number => (H[j * n + i] + H[(j + 1) * n + i + 1] + H[j * n + i + 1]) / 3;
  // A folga em volta do pouso (`Mundo.noRecanto`): o chão ligado a ele, sem as pedras.
  const folgas = new Map<number, boolean>(), rf = REGRA_MONTANHA.folgaRaio * 2;
  const apertado = (k0: number): boolean => {
    let f = folgas.get(k0);
    if (f === undefined) {
      const i0 = (k0 >> 1) % N, j0 = Math.floor((k0 >> 1) / N), vistos = new Set([k0]), fila = [k0];
      for (let q = 0; q < fila.length; q++) {
        const w = fila[q], i = (w >> 1) % N, j = Math.floor((w >> 1) / N);
        for (const [a, b] of w & 1 ? [[i, j], [i - 1, j], [i, j + 1]] : [[i, j], [i + 1, j], [i, j - 1]]) {
          const v = (b * N + a) * 2 + 1 - (w & 1);
          if (a < 0 || b < 0 || a >= N || b >= N || (a - i0) ** 2 + (b - j0) ** 2 > rf * rf || vistos.has(v) || semPedra[v] !== 1) continue;
          vistos.add(v);
          fila.push(v);
        }
      }
      folgas.set(k0, f = fila.length < REGRA_MONTANHA.folga * 8);
    }
    return f;
  };
  const vai: Array<Set<number>> = tam.map(() => new Set()), volta: Array<Set<number>> = tam.map(() => new Set());
  const recantos: GradeMontanha['recantos'] = [];
  for (let j = PULO; j < N - PULO; j++) for (let i = PULO; i < N - PULO; i++) {
    const a = de[(j * N + i) * 2];
    if (a < 0) continue;
    for (const [dx, dz] of DIRECOES) for (let q = 1; q * Math.hypot(dx, dz) <= PULO; q++) {
      const pi = i + dx * q, pj = j + dz * q, k = (pj * N + pi) * 2, b = de[k];
      if (b < 0 || b === a) continue;
      const desce = alto(i, j) - alto(pi, pj);
      if (-desce > REGRA_RELEVO.puloSobe || desce > REGRA_MONTANHA.puloDesce) continue;
      if (desce > REGRA_RELEVO.puloSobe && (livre.tam[livre.de[k]] < basta || apertado(k))) {
        if (recantos.length < 200) recantos.push({ deX: x0 + (i + 0.67) / 2, deZ: z0 + (j + 0.33) / 2, x: x0 + (pi + 0.67) / 2, z: z0 + (pj + 0.33) / 2, desce });
        continue;
      }
      vai[a].add(b);
      volta[b].add(a);
    }
  }
  const alcanca = (de0: Iterable<number>, g: Array<Set<number>>): Set<number> => {
    const s = new Set(de0), fila = [...s];
    while (fila.length) for (const w of g[fila.pop()!]) if (!s.has(w)) { s.add(w); fila.push(w); }
    return s;
  };
  // A borda da grade é a saída: dali se anda até o sopé.
  const saida = new Set<number>();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (i >= PULO + 2 && j >= PULO + 2 && i < N - PULO - 2 && j < N - PULO - 2) { i = N - PULO - 3; continue; }
    for (const t of [0, 1]) if (de[(j * N + i) * 2 + t] >= 0) saida.add(de[(j * N + i) * 2 + t]);
  }
  const base = [...saida].sort((a, b) => tam[b] - tam[a])[0], vaiA = alcanca([base], vai), voltam = alcanca(saida, volta);
  const presos = new Map<number, { x: number; z: number; area: number }>();
  for (let t = 0; t < T; t++) {
    const a = de[t];
    if (a < 0 || !vaiA.has(a) || voltam.has(a) || presos.has(a)) continue;
    presos.set(a, { x: x0 + ((t >> 1) % N) / 2, z: z0 + Math.floor((t >> 1) / N) / 2, area: tam[a] / 8 });
  }
  const ci = Math.round((m.x - x0) * 2), cj = Math.round((m.z - z0) * 2);
  let cumeAPe = false;
  for (let j = cj - 4; j <= cj + 4; j++) for (let i = ci - 4; i <= ci + 4; i++) if (de[(j * N + i) * 2] === base) cumeAPe = true;
  let andavel = 0, chega = 0;
  for (let t = 0; t < T; t++) {
    const i = (t >> 1) % N, j = Math.floor((t >> 1) / N);
    if (chao[t] !== 1 || Math.hypot(x0 + i / 2 - m.x, z0 + j / 2 - m.z) >= NUCLEO) continue;
    andavel++;
    if (vaiA.has(de[t])) chega++;
  }
  return { penhasco: ingreme / nucleo, cumeAPe, cortados: caminhosCortados(semente, m, chao, N, x0, z0), alcance: chega / andavel, presos: [...presos.values()], recantos };
}
