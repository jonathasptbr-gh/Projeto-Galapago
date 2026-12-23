/** Custo no trajeto: ela anda 60 u pela água da janela mais molhada, 1 u por busca (0,5 s a 2 u/s): leituras e CPU por busca do som;
 *  e quanto do chão seco pede a consulta cara (aguaComBordaEm) a cada leitura de profundidadeAguaDela. */
import { expect, test } from 'vitest';
import aguaJson from '../../dados/agua.json';
import * as audio from '../../dados/audio.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaDoLeito, campoAguaDaJanela } from '../src/mundo_chunks';
import * as som from '../src/sim/som';

import { aguaComBordaEm, aguaFixaEm, tetoAguaFixaEm } from '../src/sim/mapa/relevo';
import { fluxoVisual } from '../src/sim/agua_fluidez';
import { bocasDaChave, chaveBocas } from '../src/sim/mapa/bocas_janela';
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const S: any = som, dist = ((audio as any).default ?? audio).distancia, voz = { volume: 0.7, volumeLago: 0.45, limiarRio: 0.15 };
test('custo', () => {
  for (const s of [42, 7, 5, 1]) {
    let m: any, g: any;
    for (const [ox, oz] of [[-48, -48], [32, -48], [-48, 32], [112, 32], [-128, -128], [128, 48], [-160, -80]]) { const a = gerarJanela(ox, oz, s), b = campoAguaDaJanela(a, aguaJson); if (!g || b.rios.size > g.rios.size) { m = a; g = b; } }
    let na = 0, nc = 0; const L = m.largura, [ox, oz] = m.origem;
    const aguaEm = (x: number, z: number) => { na++; const i = Math.floor(x - ox), j = Math.floor(z - oz); return i < 0 || j < 0 || i >= L || j >= m.altura ? 0 : g.agua[j * L + i]; };
    const bocas = new Map<string, any>();
    const correnteEm = (x: number, z: number) => { nc++; const a = aguaFixaEm(x, z, s); if (!a) return 0; const k = chaveBocas(x) + ',' + chaveBocas(z); if (!bocas.has(k)) bocas.set(k, bocasDaChave(chaveBocas(x), chaveBocas(z), s)); return fluxoVisual(a, x, z, bocas.get(k))[2]; };
    const r = [...g.rios.keys()] as number[]; for (const i of r) correnteEm(ox + (i % L) + 0.5, oz + Math.floor(i / L) + 0.5);
    const meio = r[r.length >> 1], z = oz + Math.floor(meio / L) + 0.5;
    const e = S.EscutaDaAgua ? new S.EscutaDaAgua(24) : null, t: number[] = [], c: number[] = [], as: number[] = [];
    for (let x = ox + 10; x < ox + L - 10; x++) { na = nc = 0; const a = performance.now(); if (e) e.ouvir(aguaEm, correnteEm, x, z, voz, dist); else { const q = S.aguaMaisPerta(aguaEm, x, z, 24); if (q) correnteEm(q.x, q.z); } t.push(performance.now() - a); c.push(nc); as.push(na); }
    const med = (v: number[]) => v.slice().sort((a, b) => a - b)[v.length >> 1];
    console.log(`semente ${s} rios ${r.length} ${e ? 'EscutaDaAgua' : 'aguaMaisPerta'}: água/busca med ${med(as)}; corrente/busca med ${med(c)} máx ${Math.max(...c)}; ms med ${med(t).toFixed(2)} máx ${Math.max(...t).toFixed(2)}`);
    let seco = 0, pede = 0, molha = 0; const pts: [number, number][] = [];
    for (let j = 2; j < m.altura - 2; j++) for (let i = 2; i < L - 2; i++) { if (g.agua[j * L + i] > 0.04) continue; seco++; const x = ox + i + 0.37, zz = oz + j + 0.61; if (tetoAguaFixaEm(x, zz, s) - alturaDoLeito(m, x, zz) > 0.04) { pede++; if (pts.length < 2000) pts.push([x, zz]); } }
    const c0 = cpu(); for (const [x, zz] of pts) if (aguaComBordaEm(x, zz, s).agua) molha++;
    console.log(`  chão seco ${seco}, pede a consulta cara ${pede} (${(100 * pede / seco).toFixed(0)} %), CPU ${((cpu() - c0) / Math.max(1, pts.length) * 1000).toFixed(0)} us cada`);
  }
  expect(1).toBe(1);
}, 160000);
