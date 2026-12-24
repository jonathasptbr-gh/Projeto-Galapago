import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo, type Terrenos } from '../../src/sim/mundo';
import { campoDoJogo } from '../../src/sim/mapa/altura_jogo';
import { aguaFixaEm, BASE_DAS_FORMAS } from '../../src/sim/mapa/relevo';
import { colinaDaCelula, ravinaDaCelula } from '../../src/sim/mapa/relevo_formas';
import { pesoDaMontanha } from '../../src/sim/mapa/montanha';
import type { CampoNiveis } from '../../src/sim/niveis';
import { Rng } from '../../src/sim/rng';
import { v2, type Vec2 } from '../../src/sim/vec';

export const PX = 32;
const DT = 1 / 30;
const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;

/** Um pedaço de `lado` × `lado` células de grama com o relevo dado. */
export function pedaco(relevo: CampoNiveis): Mundo {
  return Mundo.criar({ celula_px: PX, celulas: Array.from({ length: relevo.altura }, () => ','.repeat(relevo.largura)), origem: relevo.origem as [number, number], relevo }, terrenos);
}

/** O chão do jogo em volta de `(x, z)`. */
export const chaoDoLugar = (x: number, z: number, lado: number, semente: number): Mundo =>
  pedaco(campoDoJogo(Math.round(x) - lado / 2, Math.round(z) - lado / 2, lado, lado, semente));

export type Forma = 'barranco' | 'ravina' | 'margem';

/** Os lugares da forma em volta da origem, fora da montanha. */
export function lugares(forma: Forma, semente: number, quantos: number): Array<[number, number]> {
  const r: Array<[number, number]> = [];
  const por = (x: number, z: number): void => { if (r.length < quantos && pesoDaMontanha(x, z, semente) <= 0) r.push([x, z]); };
  if (forma === 'margem') {
    for (let k = 0; k < 4000 && r.length < quantos; k++) {
      const a = k * 2.399963, d = 9 * Math.sqrt(k), x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (aguaFixaEm(x, z, semente) && !aguaFixaEm(x + 4, z, semente) && r.every(([p, q]) => Math.hypot(p - x, q - z) > 40)) por(x + 2, z);
    }
    return r;
  }
  for (let n = 0; n < 8; n++) for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== n) continue;
    if (forma === 'barranco') {
      const c = colinaDaCelula(i, j, semente, BASE_DAS_FORMAS);
      if (c && c.corte > 0) por(c.x + Math.cos(c.rumo) * c.raio * 0.6, c.z + Math.sin(c.rumo) * c.raio * 0.6);
    } else {
      const v = ravinaDaCelula(i, j, semente, BASE_DAS_FORMAS), m = v ? 2 * Math.floor(v.pontos.length / 4) : 0;
      if (v) por(v.pontos[m], v.pontos[m + 1]);
    }
  }
  return r;
}

export interface Travessia { de: Vec2; ate: Vec2; sobe: number; pior: number }

/** As retas de `comprido` u do pedaço que passam de `min` graus e nunca de `max`, no seco: a encosta que parece dar. */
export function travessias(m: Mundo, comprido: number, min: number, max: number, molhado: (x: number, z: number) => boolean, quantas = 40): Travessia[] {
  const r: Travessia[] = [], rng = new Rng(11), L = m.largura;
  for (let k = 0; k < 6000 && r.length < quantas; k++) {
    const x = rng.range(3, L - 3), z = rng.range(3, L - 3), a = rng.range(0, Math.PI * 2), bx = x + Math.cos(a) * comprido, bz = z + Math.sin(a) * comprido;
    if (Math.min(bx, bz) < 2 || Math.max(bx, bz) > L - 2) continue;
    let pior = 0, ok = true;
    for (let d = -0.3; ok && d <= comprido + 0.3; d += 0.1) {
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      pior = Math.max(pior, m.inclinacaoNo(v2(px * PX, pz * PX)));
      ok = pior <= max && !molhado(m.origem.x + px, m.origem.y + pz);
    }
    const de = v2(x * PX, z * PX), ate = v2(bx * PX, bz * PX), sobe = m.alturaEm(ate) - m.alturaEm(de);
    if (ok && pior > min) r.push({ de, ate, sobe, pior });
  }
  return r;
}

export type Modo = 'trote' | 'corrida' | 'teclado';
export interface Andada { chegou: boolean; tempo: number; /** O maior desvio (u) da reta. */ fora: number; saltos: number }

/** Ela faz a travessia, por um traço ou pelo teclado, em até `limite` s. */
export function andar(m: Mundo, t: Travessia, modo: Modo, limite = 14, puloAuto = true): Andada {
  const c = new Corpo(acoes), l = Math.hypot(t.ate.x - t.de.x, t.ate.y - t.de.y), ux = (t.ate.x - t.de.x) / l, uy = (t.ate.y - t.de.y) / l;
  c.rng = new Rng(5);
  c.puloAuto = puloAuto;
  c.pos = { ...t.de };
  if (modo !== 'teclado') c.comandar({ acao: 'mover', pontos: Array.from({ length: 13 }, (_, i) => v2(t.de.x + (ux * l * i) / 12, t.de.y + (uy * l * i) / 12)) }, m, []);
  else c.dirigir(v2(ux, uy));
  if (modo === 'corrida') c.comandar({ acao: 'segurar' }, m, []);
  let fora = 0, saltos = 0;
  for (let s = 0; s < limite; s += DT) {
    c.passo(DT, m, []);
    saltos += c.drenarEventos().filter((e) => e === 'pulo:encosta').length;
    const dx = c.pos.x - t.de.x, dy = c.pos.y - t.de.y, ao = dx * ux + dy * uy;
    if (ao < l) fora = Math.max(fora, Math.abs(dx * uy - dy * ux) / PX);
    if (ao >= l - 0.35 * PX && !c.noAr()) return { chegou: Math.abs(dx * uy - dy * ux) < 0.8 * PX, tempo: s, fora, saltos };
  }
  return { chegou: false, tempo: limite, fora, saltos };
}
