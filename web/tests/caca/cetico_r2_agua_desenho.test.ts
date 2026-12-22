import { expect, test } from 'vitest';
import aguaJson from '../../../dados/agua.json';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import { Tempo } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
import { chover } from '../../src/sim/chuva_agua';
import { densidadeAneisChuva } from '../../src/sim/agua_fluidez';
import { intensidadesDe } from '../../src/particulas_view';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../../src/mundo_chunks';
import { geometriaPocas } from '../../src/agua_relevo_view';
import { aplicarEdicoes } from '../../src/sim/mapa/edicao_relevo';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { chuva } from '../apoio/agua';
import { raster } from './r2agua_raster';

test('AGD2/3 clima do PLANO natural, sem forcar', () => {
  const tempo = new Tempo(calendario as never, { segundos: 0 }), clima = new Clima(climaJson as never);
  const dt = 1 / 30; let tot = 0, seca = 0, fant = 0, com = 0, ant = NaN, salto = 0, onde = '';
  const s0 = tempo.segundos; let seg = 0; const serie: number[] = []; const rot: string[] = [];
  while (tempo.estado().diaNoAno < 111 && seg < 60000) {
    tempo.avancar(1); seg++; const e = tempo.estado(), c = clima.atualizar(e); serie.push(c.chuva); rot.push(c.rotulo);
    const vis = intensidadesDe(c, e.estacao).chuva > 0.05, d = densidadeAneisChuva(c.chuva);
    tot++; if (vis) com++; else if (d > 0) { fant++; if (e.diaNoAno < 112) seca = Math.max(seca, d); }
  }
  console.log('segundos reais', tot, 'escala', (tempo.segundos - s0) / seg, '% do tempo com pingo', (100 * com / tot).toFixed(1), '% anéis SEM pingo', (100 * fant / tot).toFixed(1), 'densidade máx sem pingo', seca.toFixed(3));
  const cont: Record<string, number> = {}; serie.forEach((v, i) => { if (v > 0 && v < .076) cont[rot[i]] = (cont[rot[i]] ?? 0) + 1; }); console.log('rótulo na tela nesses segundos', cont);
  // degrau 60 fps
  const t2 = new Tempo(calendario as never, { segundos: 0 }); let n = 0;
  for (let k = 0; k < 60 * 6000; k++) { t2.avancar(1 / 60); const c = clima.atualizar(t2.estado()); const d = densidadeAneisChuva(c.chuva); if (Math.abs(d - ant) > .1) { n++; if (Math.abs(d - ant) > salto) { salto = Math.abs(d - ant); onde = `${ant.toFixed(3)}->${d.toFixed(3)} dia ${t2.estado().diaNoAno} ${t2.estado().hora.toFixed(1)}h ${c.rotulo}`; } } ant = d; }
  console.log('degraus >0,1 num quadro em 100 min reais:', n, 'maior', onde);
  // AGD3: achar tempestade/chuva forte seguida de nublado no plano
  const casos: { i: number; dur: number }[] = [];
  for (let i = 1; i < serie.length; i++) if (serie[i] < .076 && serie[i - 1] >= .076) { let a = i; while (a < serie.length && serie[a] < .076 && serie[a] > 0) a++; let p = 0; for (let k = Math.max(0, i - 300); k < i; k++) p += serie[k]; if (p > 60) casos.push({ i, dur: a - i }); }
  casos.sort((a, b) => b.dur - a.dur);
  console.log('chuvas seguidas de garoa invisível:', casos.length, 'durações (s reais)', casos.map((c) => c.dur).join(' '), 'chuvas totais que acabam', serie.filter((v, i) => i && v < .076 && serie[i - 1] >= .076).length);
  const c0 = casos[0];
  for (const lim of [0, .076]) { const g = campoAguaDaJanela(gerarJanela(32, -48, 42), aguaJson); let passo = 0; const L: string[] = [];
    const conta = () => { let q = 0; for (let i = 0; i < g.agua.length; i++) if (!g.rios.has(i) && g.agua[i] > .01) q++; return q; };
    for (let i = Math.max(0, c0.i - 400); i < c0.i + c0.dur + 60 && i < c0.i + 800; i++) { const v = serie[i] < lim ? 0 : serie[i]; for (let k = 0; k < 30; k++) { chover(g, v, dt, passo++); g.passo(dt); } const r = i - c0.i; if (r === -1 || (r >= 0 && r % 60 === 0)) L.push(`${r}s:${conta()}/${g.encharque.toFixed(2)}`); }
    console.log(lim ? 'CONTROLE (garoa invisível = 0)' : 'COMO ESTÁ', 'dur', c0.dur, 'células>1cm/encharque', L.join(' ')); }
}, 160000);

test('AGD1 outra semente, aterro/cratera e controle no lago claro', () => {
  const acha = (turva: boolean, s: number) => { for (let x = -500; x <= 500; x += 5) for (let z = -500; z <= 500; z += 5) { const a = aguaFixaEm(x, z, s); if (a && a.tipo === 'lago' && ((a.turvo ?? 0) > .9) === turva && ((a.turvo ?? 0) < .01 || turva) && [[4, 0], [-4, 0], [0, 4], [0, -4]].every(([d, e]) => aguaFixaEm(x + d, z + e, s))) return [x, z]; } return null; };
  for (const s of [7, 3]) for (const turva of [true, false]) { const p = acha(turva, s); if (!p) { console.log(s, turva, 'não achou'); continue; } const [px, pz] = p;
    for (const [n, raio, altura] of [['cratera', 3, -.8], ['aterro', 3, .6]] as const) {
      const mapa = gerarJanela(Math.floor((px - 40) / 16) * 16, Math.floor((pz - 40) / 16) * 16, s), g = campoAguaDaJanela(mapa, aguaJson), selo = { x: px, z: pz, raio, altura };
      aplicarEdicoes(mapa.relevo!, [selo]); aguaSobreSelo(g, mapa, selo); chuva(g, 0, 40);
      const geo = geometriaPocas(g, mapa), P = geo.getAttribute('position'), t = geo.getAttribute('turvoAgua'), c = geo.getAttribute('color'), m = geo.getAttribute('margemAgua'); let k = 0, zero = 0, fx = 0, area = 0;
      for (let i = 0; i < P.count; i++) if (m.getX(i) > .05 && c.getW(i) > .9) { k++; const f = aguaFixaEm(P.getX(i), P.getZ(i), s)?.turvo ?? 0; fx += f; if (t.getX(i) < .1 && f > .8) { zero++; area += .25; } }
      console.log('semente', s, turva ? 'PÂNTANO' : 'lago claro (controle)', p, n, 'vértices', k, 'turvo que a água fixa daria', (fx / Math.max(1, k)).toFixed(2), 'vértices clareados', zero, 'área', area, 'u²');
    } }
}, 100000);
