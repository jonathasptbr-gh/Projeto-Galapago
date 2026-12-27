// Apoio das provas da área `corpo`: janela real (como o Worker entrega), água da grade, travessias e pontes marcadas.
import acoesJson from '../../../dados/acoes.json';
import aguaJson from '../../../dados/agua.json';
import terrenosJson from '../../../dados/terrenos.json';
import { campoAguaDaJanela, mundoDaJanela } from '../../src/mundo_chunks';
import { PROF_NADO } from '../../src/sim/agua';
import { ponteDeCaidas, type FormaCaida } from '../../src/sim/caidas';
import { colisoresDasArvores, colisoresDe, colisoresLocais, distanciaAoEixo, marcarPontes, alturaEm as alturaCol, type Colisor } from '../../src/sim/contato';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { alturaEm } from '../../src/sim/niveis';
import { Mundo, SUPERFICIE } from '../../src/sim/mundo';
import type { Vec2 } from '../../src/sim/vec';
import { floraDoJogo } from '../apoio/flora';

const resumo = resumoDaFlora(floraDoJogo());
export const PX = 32, DT = 1 / 60;
export interface Cena { mundo: Mundo; ox: number; oz: number; porte: { v: number } }
export function cena(x: number, z: number, semente: number): Cena {
  const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
  const d = prepararJanela(ox, oz, semente, undefined, [], resumo, { semGrama: true });
  const mundo = mundoDaJanela(d.mapa, terrenosJson as never, d.vegetacao);
  const ag = campoAguaDaJanela(d.mapa, aguaJson);
  const L = d.mapa.largura, porte = { v: 1 };
  const ind = (wx: number, wz: number): number => { const i = Math.floor(wx - ox), j = Math.floor(wz - oz); return i < 0 || j < 0 || i >= L || j >= d.mapa.altura ? -1 : j * L + i; };
  const crua = (wx: number, wz: number): number => { const i = ind(wx, wz); return i < 0 ? 0 : ag.agua[i]; };
  const formas = d.floras!.flatMap((f) => (f as unknown as { caidas?: FormaCaida[] }).caidas ?? []);
  const ponteEm = (wx: number, wz: number): number | null => ponteDeCaidas(formas, wx, wz, (a, b) => (a < ox || b < oz || a > ox + L || b > oz + d.mapa.altura ? Infinity : alturaEm(d.mapa.relevo!, a, b)), crua);
  const marcada = marcarPontes(d.floras!.flatMap((f) => f.colisores ?? []), (a, b) => ponteEm(a, b) !== null);
  colisoresDe(mundo).definir('flora', colisoresLocais(marcada, { x: ox, y: oz }, PX));
  const trav = marcada.filter((c) => c.tipo === 'travessia' && c.ponte);
  const alto = (wx: number, wz: number): boolean => ponteEm(wx, wz) !== null || trav.some((t) => t.passos!.some((p) => Math.hypot(p.x - wx, p.z - wz) <= t.raio));
  mundo.agua = {
    lamina: (p) => { const wx = ox + p.x / PX, wz = oz + p.y / PX, i = ind(wx, wz); return i >= 0 && ag.agua[i] >= 0.1 && !alto(wx, wz) ? ag.chao[i] + ag.agua[i] : null; },
    profNado: () => PROF_NADO * porte.v,
  };
  return { mundo, ox, oz, porte };
}
export function novoCorpo(c: Cena, p: Vec2, porte = 1): Corpo {
  const k = new Corpo(acoesJson as unknown as Defs);
  k.porte = k.fatorPulo = porte; c.porte.v = porte;
  k.pos = { ...p }; k._autoEspera = 1e9;
  k._mundoDoPasso(c.mundo);
  return k;
}
/** O colisor em cujo MIOLO (sem o raio do corpo) o ponto está, e que ela não pisa por cima. */
export function dentroDe(k: Corpo, m: Mundo, p: Vec2, folga = 0): Colisor | null {
  const lim = k.limitesContato();
  return colisoresDe(m).perto(p, p, 2 * PX).find((c) => !c.ponte && !c.passo && distanciaAoEixo(p, c) < c.raio - folga && (c.tipo === 'arvore' || alturaCol(c, p) > lim.passaPorCima)) ?? null;
}
/** Chão bom para começar: andável, sem água funda, sem colisor e sem falésia. */
export function livre(k: Corpo, m: Mundo, p: Vec2): boolean {
  const mc = k._mundoDoPasso(m);
  return m.dentro(m.celulaDe(p)) && !mc.falesiaEm(p) && !k._ocupado(p, mc) && !mc.sustentadoEm(p);
}
export { SUPERFICIE, colisoresDe, distanciaAoEixo };
