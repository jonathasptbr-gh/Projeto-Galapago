/**
 * R25: a FUGA DO PEIXE. Assustado, ele nada pela água até um feixe de juncos
 * longe dela e some dentro dele; sem junco ao alcance, vai para o ponto mais
 * fundo e longe que a água permite. O caminho nunca cruza o seco.
 *
 * A água em volta da casa é lida uma vez, de dentro para fora e em partes
 * (`mapearFuga`): cada quadro lê um pouco, e o susto usa o que já houver.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { MOLHADO } from './agua_editada';
import { LADO_LADRILHO_BEIRA } from './mapa/abrigo_junco';
import { clamp01 } from './rng';

/** O que a fuga lê do mundo (parte de `MundoMicro`). */
export interface AguaDaFuga {
  prof(x: number, z: number): number;
  borda?(x: number, z: number): number;
  junco(x: number, z: number, raio: number): { x: number; z: number } | null;
}
interface Ponto { x: number; z: number }

/** Os números da fuga (`peixe_rio` de `dados/microfauna.json`). */
export interface DefsFuga {
  /** Até onde (m) pela água ele procura o feixe. */
  esconde_m: number;
  /** A esta distância (m) dela o feixe já conta como longe. */
  longe_m: number;
}

/** A água em volta de um ponto, em células de 1 m: por onde se chega a cada uma e os juncos que saem dela. */
export interface MapaDeFuga {
  /** O canto (m) e o lado (células) da grade. */
  x0: number;
  z0: number;
  lado: number;
  /** De que célula se chega a esta (−1: não se chega; a primeira aponta para si). */
  pai: Int16Array;
  /** O caminho (m) desde a primeira. */
  anda: Float32Array;
  fundo: Float32Array;
  /** As células alcançadas, da mais perto à mais longe. */
  ordem: number[];
  /** Os pés de junco na água: o ponto, a célula dele, o fundo ali e quantos há no feixe (com ele). */
  juncos: { x: number; z: number; celula: number; fundo: number; pes: number }[];
}

/** Quantas leituras valem a água de uma célula e um ladrilho novo de junco (as de `LEITURAS`, em `microfauna.ts`). */
const LE_AGUA = 2, LE_JUNCO = 10;
/** O raio (m) que cobre uma célula de 1 m. */
const NA_CELULA = 0.71;
/** Pés de junco a até isto (m) um do outro são do mesmo feixe; com `CHEIO` pés ele esconde bem. */
const FEIXE_M = 1, CHEIO = 3;
/** Ele não foge para mais perto dela que isto (m). */
const LONGE_MIN = 3;
/** Ela no caminho dele só conta a menos disto (m). */
const CERCO_M = 4;
/** A que distância (m) dela o caminho passa ao menos, com ela a `d` m dele. */
const folgaDela = (d: number): number => Math.min(1, 0.8 * d);

const nadavel = (m: AguaDaFuga, x: number, z: number): boolean => m.prof(x, z) > MOLHADO && (!m.borda || m.borda(x, z) >= 0);

/** Até onde (m) o peixe em seco alcança a água vizinha. */
const AGUA_VIZINHA_M = 3;

/** A água nadável mais perto de quem ficou no seco em `(x, z)`, de meio em meio metro; `null`: nenhuma ao alcance. */
export function aguaVizinha(m: AguaDaFuga, x: number, z: number): Ponto | null {
  for (let r = 0.5; r <= AGUA_VIZINHA_M; r += 0.5) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (nadavel(m, p.x, p.z)) return p;
    }
  }
  return null;
}

/** O mapa em volta de `(x, z)`, ainda vazio: `mapearFuga` o preenche. */
export function mapaDeFuga(x: number, z: number, D: DefsFuga): MapaDeFuga {
  const r = Math.ceil(D.esconde_m), lado = 2 * r + 1;
  return {
    x0: Math.floor(x) - r, z0: Math.floor(z) - r, lado, pai: new Int16Array(lado * lado).fill(-1), anda: new Float32Array(lado * lado),
    fundo: new Float32Array(lado * lado), ordem: [], juncos: [],
  };
}

const RUMOS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/**
 * Enche o mapa a partir do meio, pela água, até `esconde_m` de caminho. Cada
 * `yield` diz quantas leituras custou; parado no meio, o que já leu vale.
 */
export function* mapearFuga(mapa: MapaDeFuga, m: AguaDaFuga, D: DefsFuga): Generator<number, void, undefined> {
  const { lado, pai, anda, ordem } = mapa;
  const visto = new Uint8Array(lado * lado);
  const ladrilhos = new Set<string>();
  const pes = new Set<string>();
  const inicio = (lado * lado - 1) / 2;
  pai[inicio] = inicio;
  visto[inicio] = 1;
  ordem.push(inicio);
  for (let k = 0; k < ordem.length; k++) {
    const c = ordem[k];
    const { x, z } = centro(mapa, c);
    mapa.fundo[c] = m.prof(x, z);
    const ladrilho = `${Math.floor(x / LADO_LADRILHO_BEIRA)},${Math.floor(z / LADO_LADRILHO_BEIRA)}`;
    let leu = 0;
    if (!ladrilhos.has(ladrilho)) {
      ladrilhos.add(ladrilho);
      leu += LE_JUNCO;
    }
    const j = m.junco(x, z, NA_CELULA);
    if (j && !pes.has(`${j.x},${j.z}`)) {
      pes.add(`${j.x},${j.z}`);
      if (nadavel(m, j.x, j.z)) {
        const pe = { x: j.x, z: j.z, celula: c, fundo: m.prof(j.x, j.z), pes: 1 };
        for (const q of mapa.juncos) {
          if (Math.hypot(q.x - pe.x, q.z - pe.z) > FEIXE_M) continue;
          q.pes++;
          pe.pes++;
        }
        mapa.juncos.push(pe);
      }
    }
    const i = c % lado, l = (c - i) / lado;
    for (const [di, dl] of RUMOS) {
      const a = i + di, b = l + dl;
      if (a < 0 || b < 0 || a >= lado || b >= lado) continue;
      const v = b * lado + a;
      // Na diagonal só com os dois lados na água: o canto da margem não se corta.
      if (di && dl && (pai[l * lado + a] < 0 || pai[b * lado + i] < 0)) continue;
      const d = anda[c] + Math.hypot(di, dl);
      if (d > D.esconde_m) continue;
      if (!visto[v]) {
        visto[v] = 1;
        const p = centro(mapa, v);
        leu += LE_AGUA;
        if (!nadavel(m, p.x, p.z)) continue;
        pai[v] = c;
        anda[v] = d;
        ordem.push(v);
      }
    }
    yield leu;
  }
}

function centro(mapa: MapaDeFuga, c: number): Ponto {
  const i = c % mapa.lado;
  return { x: mapa.x0 + i + 0.5, z: mapa.z0 + (c - i) / mapa.lado + 0.5 };
}

/** A célula alcançada mais perto do ponto (a dele, quase sempre); −1 longe do mapa. */
function celulaEm(mapa: MapaDeFuga, x: number, z: number): number {
  const i = Math.floor(x) - mapa.x0, l = Math.floor(z) - mapa.z0;
  let melhor = -1, dMin = Infinity;
  for (let a = Math.max(0, i - 1); a <= Math.min(mapa.lado - 1, i + 1); a++) {
    for (let b = Math.max(0, l - 1); b <= Math.min(mapa.lado - 1, l + 1); b++) {
      const c = b * mapa.lado + a;
      if (mapa.pai[c] < 0) continue;
      if (a === i && b === l) return c;
      const p = centro(mapa, c), d = Math.hypot(p.x - x, p.z - z);
      if (d < dMin) {
        dMin = d;
        melhor = c;
      }
    }
  }
  return melhor;
}

/** A água do mapa chega ao ponto? */
export const alcancada = (mapa: MapaDeFuga, x: number, z: number): boolean => celulaEm(mapa, x, z) >= 0;

/** Ela está no caminho de `p` a `q`, à frente dele e perto? (a `folga` da escolha, com sobra para não mudar à toa) */
export function cortaACaminho(ela: Ponto, p: Ponto, q: Ponto): boolean {
  const d = Math.hypot(ela.x - p.x, ela.z - p.z);
  return d < CERCO_M && distAoSegmento(ela.x, ela.z, p.x, p.z, q.x, q.z) < 0.9 * folgaDela(d);
}

/** As células de `de` a `ate`, pelo ramo em que os dois caminhos se encontram. */
function ramo(mapa: MapaDeFuga, de: number, ate: number): number[] {
  const ida = [de], volta = [ate];
  while (ida[ida.length - 1] !== volta[volta.length - 1]) {
    const a = ida[ida.length - 1], b = volta[volta.length - 1];
    if (mapa.anda[a] >= mapa.anda[b] && mapa.pai[a] !== a) ida.push(mapa.pai[a]);
    else volta.push(mapa.pai[b]);
  }
  volta.pop();
  return ida.concat(volta.reverse());
}

/** A distância de `(px, pz)` ao segmento de `(ax, az)` a `(bx, bz)`. */
function distAoSegmento(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? clamp01(((px - ax) * dx + (pz - az) * dz) / l2) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Só há água de `p` a `q` (sem contar o próprio `p`)? */
export function trechoMolhado(m: AguaDaFuga, p: Ponto, q: Ponto): boolean {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.5);
  for (let k = 1; k <= n; k++) if (m.prof(p.x + ((q.x - p.x) * k) / n, p.z + ((q.z - p.z) * k) / n) <= MOLHADO) return false;
  return true;
}

/**
 * O caminho pela água de `de` a `ate`, em poucos pontos (sem o de partida):
 * corta reto onde a água deixa e nunca passa a menos de `folga` m de `longe`.
 * `null`: não há, ou a água que havia secou.
 */
export function rotaPelaAgua(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ate: Ponto, longe: Ponto | null = null, folga = 0): Ponto[] | null {
  const a = celulaEm(mapa, de.x, de.z), b = celulaEm(mapa, ate.x, ate.z);
  if (a < 0 || b < 0) return null;
  const pts: Ponto[] = [de, ...ramo(mapa, a, b).slice(1, -1).map((c) => centro(mapa, c)), ate];
  const livre = (p: Ponto, q: Ponto): boolean => {
    if (longe && distAoSegmento(longe.x, longe.z, p.x, p.z, q.x, q.z) < folga) return false;
    return trechoMolhado(m, p, q);
  };
  const rota: Ponto[] = [];
  for (let k = 0; k < pts.length - 1;) {
    let q = pts.length - 1;
    while (q > k + 1 && !livre(pts[k], pts[q])) q--;
    // (o passo de uma célula à vizinha: só o que ela barra ou o que secou o impede)
    if (q === k + 1 && !livre(pts[k], pts[q])) return null;
    rota.push(pts[q]);
    k = q;
  }
  return rota;
}

/** Para onde o peixe foge: os pontos do caminho, o último o esconderijo; `junco` diz se é dentro de um feixe. */
export interface Fuga { rota: Ponto[]; junco: boolean }

/**
 * A fuga de quem está em `de` com ela em `ela`. O feixe melhor é longe dela,
 * cheio, em água funda e sem volta grande, e o caminho não passa por ela;
 * `fase` (0–1) espalha o cardume pelos pés do feixe. Sem feixe, o ponto mais
 * fundo e longe. Cercado, mergulha onde está.
 */
export function escolherFuga(mapa: MapaDeFuga, m: AguaDaFuga, de: Ponto, ela: Ponto, fase: number, D: DefsFuga): Fuga {
  const a = celulaEm(mapa, de.x, de.z);
  const parado: Fuga = { rota: [{ x: de.x, z: de.z }], junco: false };
  if (a < 0) return parado;
  const folga = folgaDela(Math.hypot(de.x - ela.x, de.z - ela.z));
  const nota = (x: number, z: number, celula: number, fundo: number, pesoDoFundo: number): number => {
    const d = Math.hypot(x - ela.x, z - ela.z);
    if (d < LONGE_MIN) return -Infinity;
    return Math.min(d, D.longe_m) + pesoDoFundo * Math.min(1, fundo) - 0.15 * Math.abs(mapa.anda[celula] - mapa.anda[a]);
  };
  const tentar = (lista: { x: number; z: number; nota: number }[]): { ponto: Ponto; rota: Ponto[] } | null => {
    lista.sort((p, q) => q.nota - p.nota);
    for (const p of lista.slice(0, 12)) {
      if (p.nota === -Infinity) return null;
      const rota = rotaPelaAgua(mapa, m, de, p, ela, folga);
      if (rota) return { ponto: p, rota };
    }
    return null;
  };
  const feixe = tentar(mapa.juncos.map((j) => ({ x: j.x, z: j.z, nota: nota(j.x, j.z, j.celula, j.fundo, 4) + 3 * Math.min(1, j.pes / CHEIO) })));
  /** O cardume se espalha: a fase escolhe um dos pontos a até `raio` m do melhor. */
  const espalhar = (melhor: { ponto: Ponto; rota: Ponto[] }, pontos: Ponto[], raio: number): Ponto[] => {
    const perto = pontos.filter((q) => Math.hypot(q.x - melhor.ponto.x, q.z - melhor.ponto.z) <= raio);
    const dele = perto[Math.floor(fase * perto.length) % perto.length];
    return (dele && rotaPelaAgua(mapa, m, de, dele, ela, folga)) || melhor.rota;
  };
  if (feixe) return { rota: espalhar(feixe, mapa.juncos, FEIXE_M), junco: true };
  const fundo = tentar(mapa.ordem.map((c) => ({ ...centro(mapa, c), nota: nota(centro(mapa, c).x, centro(mapa, c).z, c, mapa.fundo[c], 8) })));
  return fundo ? { rota: espalhar(fundo, mapa.ordem.map((c) => centro(mapa, c)), 1.5), junco: false } : parado;
}
