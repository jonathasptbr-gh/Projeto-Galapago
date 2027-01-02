import { appendFileSync } from 'node:fs';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { golpesDe } from '../src/sim/golpes';
import { Rng } from '../src/sim/rng';
import { varaDe } from '../src/sim/tronco_levado';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarPalcoDoLobo, lerLobo } from './apoio/lobo';
import * as solta from './apoio/solta';
export const { leva_kg: LEVA, maximo_kg: MAXIMO } = golpesDe('lobo').carrega!, ALI = { x: 30, z: 20 }, G = 180 / Math.PI;
let asset: any, flora: any, lobo: GLTF;
export const prep = async (): Promise<void> => { asset = floraDoJogo(); flora = criarFloraDeTeste(asset); lobo = await lerLobo(); };
const ateMorder = (p: any): any => { for (let i = 0; i < 20; i++) p.quadro(); p.corpo.golpear(ALI); for (let n = 0; n < 150 && !p.corpo.golpes.preso; n++) p.quadro(); for (let i = 0; i < 25; i++) p.quadro(); return p; };
export function tronco(s: number, parte: readonly [number, number], ex: any = {}, kg: readonly [number, number] = [LEVA * 1.9, MAXIMO * 0.9]): any {
  const r = new Rng(s), peso = r.range(...kg), rumo = r.range(0, 6.28), d = r.range(0.8, 1.3);
  return ateMorder(criarPalcoDoLobo(flora, lobo, { troncos: [solta.troncoDe(r, peso, { ...ALI, y: ex.chao?.(30, 20) ?? 0 }, parte)], rumo, de: { x: ALI.x - Math.cos(rumo) * d, z: ALI.z - Math.sin(rumo) * d }, ...ex }));
}
export function copa(s: number, kg: number, parte: readonly [number, number], tronco: string, ex: any = {}): any {
  const r = new Rng(s), c = (solta as any).cortadaDe(r, asset, kg, ALI, { parte, tronco }), v = varaDe(c.de), lado = r.next() < 0.5 ? 1 : -1, d = r.range(0.8, 1.2), para = Math.atan2(-v.dx * lado, v.dz * lado);
  return ateMorder(criarPalcoDoLobo(flora, lobo, { cortadas: [c], rumo: para, de: { x: ALI.x - Math.cos(para) * d, z: ALI.z - Math.sin(para) * d }, ...ex } as any));
}
export function pedra(s: number, ex: any = {}): any {
  const r = new Rng(s), rumo = r.range(0, 6.28), d = r.range(0.8, 1.3);
  return ateMorder(criarPalcoDoLobo(flora, lobo, { soltas: [solta.pedraDe(r, r.range(LEVA + 5, MAXIMO - 5), ALI)], rumo, de: { x: ALI.x - Math.cos(rumo) * d, z: ALI.z - Math.sin(rumo) * d }, ...ex }));
}
export const atras = (p: any): number => { const r = p.corpo.golpes.reboque; return r ? Math.atan2(-r.y, -r.x) : Math.atan2(-p.corpo.olhar.y, -p.corpo.olhar.x); };
const dif = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** tc: trocas de sentido do giro e do passo; ang: quanto (graus) as costas ficam do rumo `fr` no fim; anda: m no rumo; fim: quadro em que largou ou chegou (ou -1). */
export function medir(p: any, rumo: (i: number) => number | null, n: number, fr: number): any {
  const { corpo } = p, de = { ...corpo.pos }, rota = rumo(0) === null;
  let tg = 0, tp = 0, tfim = 0, sg = 0, pv = { x: 0, y: 0 }, era = Math.atan2(corpo.olhar.y, corpo.olhar.x), em = { ...corpo.pos }, girou = 0, i = 0, parado = 0, parouFim = 0;
  for (; i < n && corpo.golpes.preso && (!rota || corpo.emRota()); i++) {
    p.quadro(rumo(i));
    const a = Math.atan2(corpo.olhar.y, corpo.olhar.x), g = dif(a, era), v = { x: corpo.pos.x - em.x, y: corpo.pos.y - em.y }; let t = 0;
    if (Math.abs(g) > 0.003) { if (sg && Math.sign(g) !== sg) { tg++; t = 1; } sg = Math.sign(g); }
    if (Math.hypot(v.x, v.y) > 0.05) { if (v.x * pv.x + v.y * pv.y < 0) { tp++; t = 1; } pv = v; }
    if (i > n * 0.75) tfim += t;
    girou += Math.abs(g); parado = Math.hypot(v.x, v.y) < 0.02 ? parado + 1 : 0; if (parado > 60) parouFim = 1;
    era = a; em = { ...corpo.pos };
  }
  const dx = (corpo.pos.x - de.x) / 32, dy = (corpo.pos.y - de.y) / 32;
  return { tc: tg + tp, tfim, girou: +(girou * G).toFixed(0), ang: +(Math.abs(dif(era + Math.PI, fr)) * G).toFixed(0), anda: +(dx * Math.cos(fr) + dy * Math.sin(fr)).toFixed(2), larga: corpo.golpes.preso ? 0 : 1, fim: i, parado: parado > 30 ? 1 : 0 };
}
export const log = (nome: string, o: any): void => appendFileSync(`${process.env.ZZ_OUT}/${nome}.jsonl`, JSON.stringify(o) + '\n');
