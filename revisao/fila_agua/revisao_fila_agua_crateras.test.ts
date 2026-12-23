/** Custo da cratera (thread principal) com N crateras na janela, e salto do nível quando a janela troca com a cratera perto da borda. */
import { expect, test } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaSobreSelo, campoAguaDaJanela } from '../src/mundo_chunks';
import { SELO_RELEVO, aplicarEdicoes } from '../src/sim/mapa/edicao_relevo';
import { chuva } from './apoio/agua';
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
test('custo da cratera', () => {
  for (const [s, ox, oz] of [[42, 112, 32], [42, 32, -48], [7, -48, -48], [1, -48, 32]]) {
    const m = gerarJanela(ox, oz, s), g = campoAguaDaJanela(m, aguaJson), r = [...g.rios.keys()], L = m.largura;
    if (r.length < 60) continue;
    const t: number[] = [];
    for (let k = 0; k < 24; k++) {
      const i = r[Math.floor((k + 0.5) * r.length / 24)], selo = { x: ox + (i % L) + 0.5, z: oz + Math.floor(i / L) + 0.5, ...SELO_RELEVO.cratera };
      aplicarEdicoes(m.relevo!, [selo]);
      const c = cpu(); aguaSobreSelo(g, m, selo); t.push(cpu() - c);
    }
    console.log(`CUSTO s${s} ${ox},${oz} rios ${r.length}: CPU ms da cratera nº 1..24: ${t.map((x) => x.toFixed(0)).join(' ')}`);
  }
}, 160000);
test('troca com a cratera perto da borda', () => {
  let n = 0, saltam = 0, secam = 0; const ex: string[] = [];
  for (const [s, ox, oz] of [[42, 112, 32], [42, 32, -48], [7, -48, -48], [1, -48, 32], [3, -48, -48], [6, -48, -48]]) {
    const m0 = gerarJanela(ox, oz, s), g0 = campoAguaDaJanela(m0, aguaJson), r = [...g0.rios.keys()], L = m0.largura;
    // crateras em rio a 17–24 células da borda oeste: a janela seguinte (+16) as deixa a 1–8 da borda
    const perto = r.filter((i) => i % L >= 18 && i % L <= 24 && Math.floor(i / L) > 6 && Math.floor(i / L) < m0.altura - 6);
    for (let k = 0; k < 3 && perto.length; k++) {
      const i = perto[Math.floor((k + 0.5) * perto.length / 3)], selo = { x: ox + (i % L) + 0.5, z: oz + Math.floor(i / L) + 0.5, ...SELO_RELEVO.cratera };
      const a = gerarJanela(ox, oz, s), ga = campoAguaDaJanela(a, aguaJson); aplicarEdicoes(a.relevo!, [selo]); aguaSobreSelo(ga, a, selo); chuva(ga, 0, 60);
      const b = gerarJanela(ox + 16, oz, s, [selo]), gb = campoAguaDaJanela(b, aguaJson);
      gb.copiarSobreposicaoDe(ga, 16, 0); gb.preencherFaixaNova(ga, 16, 0);
      const le = () => { const v: number[] = []; for (let z = -3; z <= 3; z++) for (let x = -3; x <= 3; x++) { const X = Math.floor(selo.x) + x - ox - 16, Z = Math.floor(selo.z) + z - oz; v.push(X < 0 ? NaN : gb.chao[Z * L + X] + gb.agua[Z * L + X]); } return v; };
      const mx = (p: number[], q: number[]) => Math.max(...p.map((x, j) => (Number.isNaN(x) ? 0 : Math.abs(x - q[j]))));
      const d0 = le(); gb.passo(1 / 30); const d1 = le(); chuva(gb, 0, 120); const d2 = le();
      const cx = Math.floor(selo.x) - ox - 16, cz = Math.floor(selo.z) - oz, prof = gb.agua[cz * L + cx], profA = ga.agua[cz * L + cx + 16];
      n++; if (mx(d0, d1) > 0.03) saltam++; if (profA > 0.2 && prof < 0.05) secam++;
      ex.push(`s${s} ${selo.x},${selo.z}: quadro ${mx(d0, d1).toFixed(3)} 120s ${mx(d0, d2).toFixed(3)} centro ${profA.toFixed(2)}->${prof.toFixed(2)}`);
    }
  }
  console.log(`BORDA ${n} crateras: saltam >3 cm num quadro ${saltam}, secam ${secam}\n` + ex.join('\n'));
  expect(n).toBeGreaterThan(0);
}, 160000);
