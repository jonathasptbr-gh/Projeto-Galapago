/** O mundo da microfauna como o main.ts o monta (sem cratera nem fogo). */
import aguaJson from '../../../dados/agua.json';
import { campoAguaDaJanela } from '../../src/mundo_chunks';
import { biomaNoPonto } from '../../src/sim/flora_f2';
import { juncoMaisPerto } from '../../src/sim/mapa/abrigo_junco';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
import { alturaEm } from '../../src/sim/niveis';
import { serraEm } from '../../src/sim/mapa/serra';
import { naClareira } from '../../src/sim/mapa/mata_zonas';
import { velocidadeCorrenteza } from '../../src/sim/agua_fluidez';
import type { MundoMicro } from '../../src/sim/microfauna';
export function mundoReal(cx: number, cz: number, semente: number) {
  const ox = Math.round((cx - 40) / 16) * 16, oz = Math.round((cz - 40) / 16) * 16;
  const mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson);
  const mem = new Map<string, ReturnType<typeof aguaComBordaEm>>();
  const b = (x: number, z: number) => { const k = `${x},${z}`; let v = mem.get(k); if (!v) mem.set(k, v = aguaComBordaEm(x, z, semente)); return v; };
  const i = (x: number, z: number) => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.indice(c) : -1; };
  const chao = (x: number, z: number) => alturaEm(mapa.relevo!, x, z);
  const m: MundoMicro = {
    prof: (x, z) => { const k = i(x, z); return k >= 0 ? agua.agua[k] : 0; },
    borda: (x, z) => b(x, z).borda,
    lago: (x, z) => b(x, z).agua?.tipo === 'lago',
    junco: (x, z, r) => juncoMaisPerto(x, z, r, semente),
    bioma: (x, z) => biomaNoPonto(x, z, semente),
    pedras: () => [],
    coberta: (x, z) => serraEm(x, z, semente) > 0.5,
    relva: (x, z) => naClareira(x, z, semente),
    corrente: (x, z) => { const a = b(x, z).agua; if (!a || a.tipo !== 'rio' || (a.poca ?? 0) > 0.5) return null; const l = Math.hypot(a.direcao.x, a.direcao.y); return l < 1e-6 ? null : { x: a.direcao.x / l, z: a.direcao.y / l, v: velocidadeCorrenteza(a.declive, 'rio') * (a.corrente ?? 1) }; },
    altura: (x, z) => { const k = i(x, z), y = chao(x, z); const a = b(x, z); return Math.max(y, a.borda >= 0 && a.agua ? a.agua.nivel : y, k >= 0 && agua.agua[k] > 0.015 ? agua.chao[k] + agua.agua[k] : y); },
  };
  return { m, mapa, agua, chao, borda: b, ox, oz };
}
