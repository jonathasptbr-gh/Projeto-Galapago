/**
 * R18 — A MICROFAUNA REAGE (operador, 2026-12-17, conferido pela direção).
 * Regra pura, sem DOM, `three` nem `Math.random`: o que a microfauna (E3d) e
 * o cenário vivo (E3e) fazem com pulos, botes, vento e habilidades. Números
 * em `dados/microfauna.json` (`reacao`).
 *
 * - **Abalo:** um acontecimento num ponto (m, mundo) com um raio pelo tipo —
 *   o pouso de um pulo, o pouso do bote, o fogo, a água, a cratera e o vento
 *   (a habilidade). No raio, o bicho do chão foge ou se esconde (a consulta
 *   de abrigo), o voador levanta voo e se dispersa, a nuvem de insetos se
 *   desfaz. O fogo também QUEIMA quem fica perto; o vento empurra como uma
 *   rajada forte; a água e a cratera só espantam. O pulo ou o bote em cheio
 *   no bicho do chão o pegam (comida, como no E3d).
 * - **Deriva:** o voador (nuvem de insetos, cigarra, borboleta, libélula,
 *   vagalume) é levado pelo vento acima de um limiar (a rajada e o sopro do
 *   pulo) e, sem vento, volta para casa em ~`junta_s` s; a nuvem se desfaz
 *   com o vento e se junta de novo.
 */

import microJson from '../../../dados/microfauna.json';

export type TipoAbalo = 'pouso' | 'bote' | 'fogo' | 'agua' | 'cratera' | 'vento';

/** Um abalo neste quadro (m, mundo). */
export interface Abalo {
  tipo: TipoAbalo;
  x: number;
  z: number;
}

export interface DefsReacao {
  /** O raio do susto de cada tipo (m). */
  raio: Record<TipoAbalo, number>;
  /** O pulo em cheio: o bicho do chão a até isto do pouso vira comida (o bote usa `captura.raio_bote_m`). */
  cheio_m: number;
  /** Até onde o bicho do chão procura abrigo, para o lado de fora do susto (m). */
  abrigo_busca_m: number;
  /** O fogo: queima a até `queima_m` do impacto durante `queima_s` s, e em toda célula em chamas. */
  queima_m: number;
  queima_s: number;
  /** O ser do cenário queimado volta depois disto (s). */
  volta_queimado_s: number;
  /** O empurrão do abalo nos voadores: força (como o vento) e duração (s); o do vento é a rajada forte. */
  empurrao: number;
  empurrao_s: number;
  vento_forca: number;
  vento_s: number;
  /** A deriva: vento abaixo do `limiar` não leva; acima, `empurra_ms` m/s por unidade. */
  limiar: number;
  empurra_ms: number;
  /** Tempo de resposta da velocidade (s), volta para casa (s), a nuvem se desfaz (s por unidade) e o teto (m). */
  reage_s: number;
  junta_s: number;
  /** R18c: parado onde o vento o deixou (s), a confiança que cresce (s) e o teto da volta (m/s). */
  espera_s: number;
  confia_s: number;
  volta_ms: number;
  dispersa_s: number;
  deriva_max_m: number;
}

export const DEFS_REACAO: Readonly<DefsReacao> = (microJson as unknown as { reacao: DefsReacao }).reacao;

/** O vento que leva os voadores no ponto: vetor adimensional (rajada × rumo + sopro). */
export type VentoMicro = (x: number, z: number) => { x: number; z: number };

/** O desvio de um voador: deslocamento da casa (m), velocidade (m/s), a nuvem desfeita (0–1) e o empurrão do abalo. */
export interface Deriva {
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  disp: number;
  ex: number;
  ez: number;
  es: number;
  /** R18c: segundos sem vento nem empurrão (a confiança para voltar). */
  calma: number;
}

export function novaDeriva(): Deriva {
  return { ox: 0, oz: 0, vx: 0, vz: 0, disp: 0, ex: 0, ez: 0, es: 0, calma: 0 };
}

/** O `w` de `passoDaDeriva` onde não há vento. */
export const SEM_VENTO = { x: 0, z: 0 } as const;

/**
 * Um quadro da deriva. `w`: o vento no ponto (o empurrão do abalo soma por
 * cima enquanto dura). Acima do `limiar`, a velocidade vai para o vento; sem
 * ele (R18c: demoram a confiar), fica parado onde está por `espera_s` s e
 * depois volta para casa devagar: a velocidade cresce em `confia_s` s até no
 * máximo `volta_ms` (perto de casa, exponencial). Devolve o quanto o vento
 * passou do limiar (0: parado).
 */
export function passoDaDeriva(d: Deriva, w: { x: number; z: number }, dt: number, R: DefsReacao = DEFS_REACAO): number {
  if (!(dt > 0)) return 0;
  let wx = w.x, wz = w.z;
  if (d.es > 0) {
    wx += d.ex;
    wz += d.ez;
    d.es = Math.max(0, d.es - dt);
  }
  const l = Math.hypot(wx, wz);
  const f = Math.max(0, l - R.limiar);
  let tx: number, tz: number;
  if (f > 0) {
    tx = (wx / l) * f * R.empurra_ms;
    tz = (wz / l) * f * R.empurra_ms;
  } else if (d.calma < R.espera_s) {
    tx = 0;
    tz = 0;
  } else {
    const k = 3 / R.junta_s;
    tx = -d.ox * k;
    tz = -d.oz * k;
    const teto = R.volta_ms * Math.min(1, (d.calma - R.espera_s) / R.confia_s), v = Math.hypot(tx, tz);
    if (v > teto) {
      tx *= teto / v;
      tz *= teto / v;
    }
  }
  d.calma = f > 0 || d.es > 0 ? 0 : d.calma + dt;
  const a = 1 - Math.exp(-dt / R.reage_s);
  d.vx += (tx - d.vx) * a;
  d.vz += (tz - d.vz) * a;
  d.ox += d.vx * dt;
  d.oz += d.vz * dt;
  const o = Math.hypot(d.ox, d.oz);
  if (o > R.deriva_max_m) {
    d.ox *= R.deriva_max_m / o;
    d.oz *= R.deriva_max_m / o;
  }
  d.disp = f > 0 ? Math.min(1, d.disp + (f * dt) / R.dispersa_s) : d.calma < R.espera_s ? d.disp : Math.max(0, d.disp - dt / R.junta_s);
  if (o < 1e-3 && f === 0 && d.es <= 0 && Math.hypot(d.vx, d.vz) < 1e-3) {
    d.ox = d.oz = d.vx = d.vz = 0;
  }
  return f;
}

/**
 * O empurrão de um abalo num voador em `(x, z)`: para fora do centro (a
 * `fase` 0–1 abre o leque, para a nuvem não ir toda junto), com `forca` por
 * `s` s; a nuvem se desfaz na hora.
 */
export function empurrarDeriva(d: Deriva, a: { x: number; z: number }, x: number, z: number, fase: number, forca: number, s: number): void {
  let ax = x - a.x, az = z - a.z;
  const l = Math.hypot(ax, az);
  if (l < 1e-3) {
    ax = Math.cos(fase * Math.PI * 2);
    az = Math.sin(fase * Math.PI * 2);
  } else {
    ax /= l;
    az /= l;
  }
  const g = (fase - 0.5) * 1.2;
  const c = Math.cos(g), sn = Math.sin(g);
  d.ex = (ax * c - az * sn) * forca;
  d.ez = (ax * sn + az * c) * forca;
  d.es = s;
  d.disp = 1;
  d.calma = 0;
}

/**
 * O fogo sobre os bichos (microfauna e cenário vivo): os impactos recentes, que
 * queimam por `queima_s` s, e as células em chamas, lidas a cada 0,25 s.
 */
export class FogoPerto {
  private readonly impactos: { x: number; z: number; s: number }[] = [];
  private celulasS = 0;
  private lerCelulas = false;

  marcar(x: number, z: number): void {
    this.impactos.push({ x, z, s: DEFS_REACAO.queima_s });
  }

  /** Um quadro. `false`: nada a conferir agora. */
  passo(dt: number, m: MundoComFogo): boolean {
    const F = this.impactos;
    for (let i = F.length - 1; i >= 0; i--) if ((F[i].s -= dt) <= 0) F.splice(i, 1);
    this.lerCelulas = !!m.queimando && (this.celulasS -= dt) <= 0;
    if (this.lerCelulas) this.celulasS = 0.25;
    return F.length > 0 || this.lerCelulas;
  }

  /** O ponto queima neste quadro? */
  queima(x: number, z: number, m: MundoComFogo): boolean {
    for (const f of this.impactos) if (Math.hypot(x - f.x, z - f.z) < DEFS_REACAO.queima_m) return true;
    return this.lerCelulas && m.queimando!(x, z);
  }
}
interface MundoComFogo { queimando?(x: number, z: number): boolean }

/** O raio do abalo (m). */
export function raioDoAbalo(a: Abalo, R: DefsReacao = DEFS_REACAO): number {
  return R.raio[a.tipo] ?? 0;
}

/**
 * Para onde o bicho do chão foge de um abalo em `de`: o refúgio dele (buraco,
 * fresta, junco) se fica mais longe do susto que ele; senão o primeiro abrigo
 * (a consulta única de esconder-se: copa, caída, moita, junco) num leque para
 * o lado de fora, de 1 m a `abrigo_busca_m`; sem abrigo, reto para longe a
 * `longe` m. `abrigo`: o ponto é esconderijo.
 */
export function fugaDoAbalo(
  b: { x: number; z: number; refX: number; refZ: number },
  de: { x: number; z: number },
  longe: number,
  abrigo?: (x: number, z: number) => boolean,
  R: DefsReacao = DEFS_REACAO,
): { x: number; z: number; abrigo: boolean } {
  let ux = b.x - de.x, uz = b.z - de.z;
  const l = Math.hypot(ux, uz);
  if (l < 1e-3) {
    ux = b.refX - b.x;
    uz = b.refZ - b.z;
    const lr = Math.hypot(ux, uz) || 1;
    ux /= lr;
    uz /= lr;
  } else {
    ux /= l;
    uz /= l;
  }
  if (Math.hypot(b.refX - de.x, b.refZ - de.z) > l + 0.3) return { x: b.refX, z: b.refZ, abrigo: true };
  if (abrigo) {
    const angulos = [0, 0.5, -0.5, 1, -1, 1.45, -1.45];
    for (let r = 1; r <= R.abrigo_busca_m; r += 1) {
      for (const g of angulos) {
        const c = Math.cos(g), s = Math.sin(g);
        const px = b.x + (ux * c - uz * s) * r, pz = b.z + (ux * s + uz * c) * r;
        if (abrigo(px, pz)) return { x: px, z: pz, abrigo: true };
      }
    }
  }
  return { x: b.x + ux * longe, z: b.z + uz * longe, abrigo: false };
}
