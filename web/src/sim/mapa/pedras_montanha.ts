/**
 * MA1: onde ficam as pedras da montanha, por zona do chão — pé do paredão,
 * parede, borda, patamar e sopé. Puro: hash da célula de mundo e o chão em
 * volta dela; a mesma célula dá a mesma pedra em qualquer janela.
 */
import { coberturaDaMontanha, coberturaVazia, temAguaPerto } from './cobertura_montanha';
import { pedrasNaMargem, type MargemMontanha } from './margem_montanha';
import { MONTANHA, RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { aguaFixaEm, rampaDoRelevo } from './relevo';
import { travessiasNaArea, type Travessia } from './travessias_montanha';
import { TOPO_PASSO, type FormaPedra } from '../pedra_malha';
import { distAoSegmento } from '../rng';
import { hash2, ruidoValor, smoothstep } from './ruido';

export type ZonaPedra = 'parede' | 'pe' | 'borda' | 'patamar' | 'sope' | 'margem' | 'agua';

export interface PedraDaMontanha {
  forma: FormaPedra;
  zona: ZonaPedra;
  x: number;
  z: number;
  /** Meia escala no chão e na altura (1 = a malha). */
  escala: number;
  alto: number;
  giro: number;
  /** Quanto (u) ela entra no chão. */
  afunda: number;
  /** Inclinação da pedra: [ângulo, dx, dz] (`ItemFlora.inclina`). */
  inclina?: [number, number, number];
  /** Barra a criatura (matacão e bloco); o cascalho e a pedra da parede, não. */
  barra: boolean;
}

/** Tangente da inclinação que já é parede (48°) e a do chão de patamar (~37°). */
const PAREDE = 1.1;
const PLANO = 0.75;
/** Até onde (u) vai o pé do paredão e a borda dele. */
const PE = 3.4;
const BORDA = 1.8;
/** Raio (u) que a pedra fecha por unidade de escala, e a folga do corpo que passa ao lado. */
const FECHA = 0.85;
const PASSAGEM = 1.1;
/** A folga da segunda volta, rente à pedra. */
const PRATELEIRA = 0.6;
/** Quanto (u) em volta das células pedidas o chão é lido: o pé e a passagem da maior pedra. */
const MARGEM = 9;
/** Soma (u) do maciço em que o sopé começa a ter pedras e em que acaba. */
const SOPE: readonly [number, number] = [1.5, 12];
/** Altura (u) do maciço a partir da qual o patamar vira campo de blocos. */
const ALTO: readonly [number, number] = [60, 95];

/** Chance por célula de 1 u de cada pedra em cada zona. */
const CHANCE = {
  parede: 0.24,
  blocoDoPe: 0.12,
  borda: 0.16,
  matacao: 0.012,
  matacaoNoAlto: 0.045,
  matacaoNoSope: 0.01,
  /** O punhado de cascalho tem seis pedras: 0,12 cobre o chão como 35% de pedras soltas. */
  cascalho: 0.12,
  cascalhoNoSope: 0.05,
} as const;

const S_PEDRA = 57041;

/** O chão lido uma vez em cada canto de célula do retângulo e interpolado: a volta de cada pedra o lê dezenas de vezes. */
function chaoGuardado(x0: number, z0: number, x1: number, z1: number, chao: (x: number, z: number) => number): (x: number, z: number) => number {
  const n = x1 - x0 + 1, h = new Float32Array(n * (z1 - z0 + 1));
  for (let j = 0, k = 0; j <= z1 - z0; j++) for (let i = 0; i < n; i++) h[k++] = chao(x0 + i, z0 + j);
  return (x, z) => {
    const u = x - x0, v = z - z0, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * n + i;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + n] * (1 - fx) + h[k + n + 1] * fx) * fz;
  };
}

/**
 * A pedra fecharia uma passagem? Em volta dela o chão andável forma mais de um
 * trecho, separados por parede ou queda: era por ali que se ia de um ao outro.
 */
function fechaPassagem(x: number, z: number, escala: number, chao: (x: number, z: number) => number, folga = PASSAGEM, passo = 0.4): boolean {
  const r = FECHA * escala + folga, n = 16;
  const anda = (i: number): boolean => {
    const a = (i / n) * Math.PI * 2, px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
    return Math.hypot(chao(px + passo, pz) - chao(px - passo, pz), chao(px, pz + passo) - chao(px, pz - passo)) < 2 * passo;
  };
  let trechos = 0, antes = anda(n - 1);
  for (let i = 0; i < n; i++) {
    const agora = anda(i);
    if (agora && !antes) trechos++;
    antes = agora;
  }
  return trechos > 1;
}

/** Escala acima da qual a pedra da margem barra: a menor ela pisa e salta por cima. */
const BARRA_DE = 0.34;
/** Folga (u) de chão livre entre duas pedras que barram na margem: por ali se chega à água. */
const VAO_LIVRE = 1.25;
/** A maior escala da pedra da margem e quantas células em volta uma pode encostar na outra. */
const MAIOR = 1.75;
const VIZINHAS = Math.ceil(2 * FECHA * MAIOR + VAO_LIVRE);
/** Lâmina (u) além da linha d'água em que nasce a rocha do meio da água, e a chance dela por célula, na água parada e na forte. */
const NO_MEIO = 0.8;
const CHANCE_NA_AGUA: readonly [number, number] = [0.03, 0.1];

/** O topo da malha na escala 1 (u) e quanto o da rocha do meio da água passa dela; a rocha esticada além de `ESTICA` não nasce. */
const TOPO_DA_MALHA = 1.08;
const FORA_DAGUA = 0.3;
const ESTICA = 1.5;
/** Escala da pedra da travessia, quanto (u) ela entra no leito, e a distância (u) à travessia em que não nasce outra que barre. */
const ESCALA_PASSO = 0.62;
const AFUNDA_PASSO = 0.15;
const LONGE_DO_PASSO = 1.9;

/** A pedra deixa livres as travessias e o chegar às margens delas? */
const longeDosPassos = (passos: readonly Travessia[], x: number, z: number, escala: number): boolean =>
  passos.every((t) => distAoSegmento(x, z, ...t.margens[0], ...t.margens[1]) > LONGE_DO_PASSO + FECHA * escala);

interface CandidataMargem { x: number; z: number; escala: number; forca: number; naAgua: boolean; h: (q: number) => number }

/**
 * MA3: as pedras da margem e as rochas do meio da água. Cada célula dá no
 * máximo uma que barra e duas menores. A que barra só fica se nenhuma vizinha
 * de sorteio maior a apertar: entre duas há sempre passagem até a água.
 */
function pedrasDaAgua(x0: number, z0: number, x1: number, z1: number, semente: number, relevo: (x: number, z: number) => number, chao: (x: number, z: number) => number, passos: readonly Travessia[], out: PedraDaMontanha[]): void {
  const c = coberturaVazia(), lidas = new Map<number, CandidataMargem | null>(), n = x1 - x0 + 2 * VIZINHAS;
  const margemEm = (x: number, z: number): MargemMontanha | null => (temAguaPerto(x, z, semente) && coberturaDaMontanha(x, z, semente, relevo, c).peso > 0 ? c.margem : null);
  const candidata = (cx: number, cz: number): CandidataMargem | null => {
    const chave = (cz - z0 + VIZINHAS) * n + cx - x0 + VIZINHAS;
    let p = lidas.get(chave);
    if (p !== undefined) return p;
    p = null;
    const h = (q: number): number => hash2(cx, cz, S_PEDRA + 100 + q);
    const x = cx + 0.1 + 0.8 * h(0), z = cz + 0.1 + 0.8 * h(1), m = margemEm(x, z);
    if (m) {
      if (m.dist < -NO_MEIO) {
        if (h(3) < CHANCE_NA_AGUA[0] + (CHANCE_NA_AGUA[1] - CHANCE_NA_AGUA[0]) * m.forca) p = { x, z, escala: 0.7 + 0.75 * h(4), forca: m.forca, naAgua: true, h };
      } else {
        const ha = pedrasNaMargem(m);
        if (h(3) < ha.grande) p = { x, z, escala: Math.min(MAIOR, 0.5 + (0.5 + 0.75 * m.forca) * h(4) ** 1.5 * 1.1), forca: m.forca, naAgua: false, h };
      }
    }
    lidas.set(chave, p);
    return p;
  };
  for (const t of passos) for (const p of t.pedras) {
    if (p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
    out.push({ forma: 'passo', zona: 'agua', x: p.x, z: p.z, escala: ESCALA_PASSO, alto: (p.topo - chao(p.x, p.z) + AFUNDA_PASSO) / (TOPO_PASSO * ESCALA_PASSO), giro: hash2(Math.floor(p.x), Math.floor(p.z), S_PEDRA + 90) * Math.PI * 2, afunda: AFUNDA_PASSO, barra: true });
  }
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
    const p = candidata(cx, cz);
    if (p) {
      let livre = rampaDoRelevo(p.x, p.z, semente) <= 0 && longeDosPassos(passos, p.x, p.z, p.escala);
      for (let dz = -VIZINHAS; dz <= VIZINHAS && livre; dz++) for (let dx = -VIZINHAS; dx <= VIZINHAS && livre; dx++) {
        const v = dx || dz ? candidata(cx + dx, cz + dz) : null;
        if (v && v.h(3) + v.h(9) > p.h(3) + p.h(9) && Math.hypot(v.x - p.x, v.z - p.z) < FECHA * (v.escala + p.escala) + VAO_LIVRE) livre = false;
      }
      let alto = 0.8 + 0.35 * p.h(5);
      if (livre && p.naAgua) {
        const agua = aguaFixaEm(p.x, p.z, semente);
        alto = agua ? Math.max(alto, (agua.nivel - chao(p.x, p.z) + FORA_DAGUA + 0.2 * p.escala) / (TOPO_DA_MALHA * p.escala)) : Infinity;
        livre = alto <= ESTICA;
      }
      if (livre && !fechaPassagem(p.x, p.z, p.escala, relevo)) {
        // Na água, sempre a arredondada e tombada: a face plana do bloco cortaria a lâmina numa reta.
        const rumo = p.h(7) * Math.PI * 2;
        out.push({ forma: p.naAgua || p.h(6) < 0.75 ? 'matacao' : 'bloco', zona: p.naAgua ? 'agua' : 'margem', x: p.x, z: p.z, escala: p.escala, alto, giro: p.h(2) * Math.PI * 2, afunda: 0.2 * p.escala, ...(p.naAgua ? { inclina: [0.12 + 0.2 * p.h(8), Math.cos(rumo), Math.sin(rumo)] as [number, number, number] } : {}), barra: true });
      }
    }
    for (let q = 0; q < 2; q++) {
      const h = (w: number): number => hash2(cx, cz, S_PEDRA + 120 + 10 * q + w);
      const x = cx + h(0), z = cz + h(1), m = margemEm(x, z);
      if (!m) continue;
      const ha = pedrasNaMargem(m), sorte = h(3), media = sorte < ha.media;
      if (!media && sorte >= ha.media + ha.miuda) continue;
      const escala = media ? 0.2 + (BARRA_DE - 0.2) * h(4) : 0.1 + 0.1 * h(4);
      out.push({ forma: h(6) < 0.8 ? 'matacao' : 'bloco', zona: 'margem', x, z, escala, alto: 0.65 + 0.35 * h(5), giro: h(2) * Math.PI * 2, afunda: 0.25 * escala, barra: false });
    }
  }
}

/** As pedras com a célula em `[x0, x1) × [z0, z1)`; `chao` é a altura do chão desenhado. */
export function pedrasDaMontanha(
  x0: number, z0: number, x1: number, z1: number, semente: number, chao: (x: number, z: number) => number,
): PedraDaMontanha[] {
  const out: PedraDaMontanha[] = [];
  if (!MONTANHA.ligada) return out;
  const m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) >= RAIO_MACICO) return out;
  const passos = travessiasNaArea(x0, z0, x1, z1, semente);
  const relevo = chaoGuardado(x0 - MARGEM, z0 - MARGEM, x1 + MARGEM, z1 + MARGEM, chao);
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
    const h = (q: number): number => hash2(cx, cz, S_PEDRA + q);
    const x = cx + 0.1 + 0.8 * h(0), z = cz + 0.1 + 0.8 * h(1);
    const lisa = somaDaMontanha(x, z, semente);
    if (lisa < SOPE[0]) continue;
    const y = relevo(x, z);
    const gx = (relevo(x + 0.6, z) - relevo(x - 0.6, z)) / 1.2, gz = (relevo(x, z + 0.6) - relevo(x, z - 0.6)) / 1.2;
    const g = Math.hypot(gx, gz);
    const giro = h(2) * Math.PI * 2, sorte = h(3), tam = h(4), alto = 0.85 + 0.4 * h(5);
    // Rumo da descida.
    const dx = g > 0.02 ? -gx / g : Math.cos(giro), dz = g > 0.02 ? -gz / g : Math.sin(giro);
    if (g > PAREDE) {
      // Encravada: metade dentro da rocha, deitada para fora — é ela que se sobrepõe à parede.
      if (sorte >= CHANCE.parede) continue;
      const escala = 0.7 + 1.2 * tam * tam;
      out.push({ forma: h(6) < 0.75 ? 'bloco' : 'matacao', zona: 'parede', x, z, escala, alto, giro, afunda: escala * (0.55 + 0.25 * h(7)), inclina: [0.25 + 0.5 * h(8), dx, dz], barra: false });
      continue;
    }
    if (g > PLANO) {
      if (sorte < CHANCE.cascalho) out.push(punhado('parede', x, z, 0.8 + 0.5 * tam, giro, g, dx, dz));
      continue;
    }
    const rampa = rampaDoRelevo(x, z, semente);
    // O pé e a borda: há parede a até `PE` u morro acima, ou a até `BORDA` u morro abaixo?
    let pe = Infinity, borda = false;
    for (let i = 0; i < 8; i++) {
      const c = Math.cos((i * Math.PI) / 4), s = Math.sin((i * Math.PI) / 4);
      let antes = y;
      for (let d = 0.8; d <= PE && d < pe; d += 0.8) {
        const agora = relevo(x + c * d, z + s * d), sobe = (agora - antes) / 0.8;
        if (sobe > PAREDE) { pe = d; break; }
        if (sobe < -PAREDE && d <= BORDA) { borda = true; break; }
        antes = agora;
      }
    }
    // De perto, no chão exato: a prateleira de meia unidade não aparece no guardado.
    const cabe = (escala: number): boolean => rampa <= 0 && longeDosPassos(passos, x, z, escala) && !fechaPassagem(x, z, escala, relevo) && !fechaPassagem(x, z, escala, chao, PRATELEIRA, 0.2);
    if (pe < Infinity) {
      if (sorte < CHANCE.blocoDoPe) {
        const escala = 0.45 + 1.35 * tam ** 1.6;
        if (!cabe(escala)) continue;
        out.push({ forma: h(6) < 0.7 ? 'bloco' : 'matacao', zona: 'pe', x, z, escala, alto, giro, afunda: 0.22 * escala, inclina: [0.35 * h(8), dx, dz], barra: true });
      } else if (h(9) < (1.15 - 0.22 * pe) * (1 - 0.7 * rampa)) {
        out.push(punhado('pe', x, z, 0.95 + 0.75 * h(10), giro, g, dx, dz));
      }
      continue;
    }
    if (borda) {
      if (sorte < CHANCE.borda && cabe(0.4 + 0.75 * tam)) out.push({ forma: h(6) < 0.6 ? 'bloco' : 'matacao', zona: 'borda', x, z, escala: 0.4 + 0.75 * tam, alto, giro, afunda: 0.2, barra: true });
      continue;
    }
    const noSope = lisa < SOPE[1];
    const chance = noSope ? CHANCE.matacaoNoSope : CHANCE.matacao + (CHANCE.matacaoNoAlto - CHANCE.matacao) * smoothstep(ALTO[0], ALTO[1], lisa);
    if (sorte < chance) {
      const escala = 0.6 + 1.6 * tam ** 1.8;
      if (!cabe(escala)) continue;
      out.push({ forma: h(6) < 0.6 ? 'matacao' : 'bloco', zona: noSope ? 'sope' : 'patamar', x, z, escala, alto, giro, afunda: 0.2 * escala, barra: true });
      continue;
    }
    // Cascalho em manchas.
    const mancha = smoothstep(0.35, 0.65, ruidoValor(x / 7, z / 7, S_PEDRA + 20)) * 2;
    if (h(9) < (noSope ? CHANCE.cascalhoNoSope : CHANCE.cascalho) * mancha) {
      out.push(punhado(noSope ? 'sope' : 'patamar', x, z, 0.7 + 0.6 * h(10), giro, g, dx, dz));
    }
  }
  pedrasDaAgua(x0, z0, x1, z1, semente, relevo, chao, passos, out);
  return out;
}

/** Um punhado de cascalho deitado na encosta. */
function punhado(zona: ZonaPedra, x: number, z: number, escala: number, giro: number, g: number, dx: number, dz: number): PedraDaMontanha {
  return { forma: 'cascalho', zona, x, z, escala, alto: 1, giro, afunda: 0.02, inclina: [Math.atan(g), dx, dz], barra: false };
}
