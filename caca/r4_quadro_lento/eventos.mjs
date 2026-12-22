// Bateria de eventos de jogo com o render ligado: o pior quadro de cada um contra o normal.
import { abrir } from './apoio.mjs';
import { achar, quadros } from './cpu.mjs';
const [sem = '42', grupo = 'a'] = process.argv.slice(2);
const j = await abrir({ semente: Number(sem), pref: { 'galapago-sobrevivencia': '1' } }); const pid = achar();
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 11 }); console.log = () => {}; });
const B = (id) => () => j.ev((id) => document.getElementById(id).click(), id);
const E = (f) => () => j.ev(f);
const linha = async (rot, f, n = 90) => {
  if (f) await f(); const q = await quadros(j, pid, n);
  const o = q.map((x) => x.cpu).sort((a, b) => a - b), p = [...q].sort((a, b) => b.cpu - a.cpu).slice(0, 2);
  console.log(`${rot.padEnd(24)} med=${o[n >> 1].toFixed(1)} soma=${o.reduce((a, b) => a + b, 0).toFixed(0)} prog=${q.reduce((s, x) => s + x.prog, 0)} upMax=${(Math.max(...q.map((x) => x.up)) / 1024).toFixed(0)}KB draws=${Math.min(...q.map((x) => x.draws))}-${Math.max(...q.map((x) => x.draws))} | ` + p.map((x) => `q${x.i} cpu=${x.cpu.toFixed(0)}/${x.ms.toFixed(0)} ${JSON.stringify(x.fa).replace(/"/g, '')}`).join(' | '));
};
await quadros(j, pid, 200);
await linha('normal'); await linha('normal 2');
const G = {
  a: [['girar 90', E(() => window.__GALAPAGO__.rig.rotatePixels(150))], ['zoom longe', E(() => window.__GALAPAGO__.rig.setHeight(25))], ['zoom perto', E(() => window.__GALAPAGO__.rig.setHeight(3))], ['zoom medio', E(() => window.__GALAPAGO__.rig.setHeight(12))],
    ['cratera', E(() => window.__GALAPAGO__.editarRelevo('cratera')), 150], ['abrir menu', B('config'), 40], ['fechar menu', B('configFechar'), 40], ['bichos', B('chamarBichos')], ['carnivoro', B('chamarCarnivoro')], ['micro em volta', B('chamarMicro')], ['relatorio', B('relatorioAgora'), 40]],
  b: [['noite 22h', E(() => window.__GALAPAGO__.tempo.pularPara({ hora: 22 }))], ['5h30', E(() => window.__GALAPAGO__.tempo.pularPara({ hora: 5.5 }))], ['12h', E(() => window.__GALAPAGO__.tempo.pularPara({ hora: 12 }))], ['frutos maduros', B('frutosMaduros')], ['rajada', B('testeRajada')], ['outono', E(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, hora: 11 }))], ['inverno', E(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 3, hora: 11 }))], ['nevasca', E(() => window.__GALAPAGO__.clima.forcar('nevasca')), 200], ['primavera', E(() => { window.__GALAPAGO__.clima.forcar('tempestade'); window.__GALAPAGO__.tempo.pularPara({ estacao: 0, hora: 11 }); }), 200]],
  c: [['relogio 1000x', B('relogioTeste'), 120], ['mais rapido', B('relogioTeste'), 120], ['mais', B('relogioTeste'), 120], ['dormir', E(() => window.__GALAPAGO__.corpo.deitar?.()), 120]],
};
for (const [r, f, n] of G[grupo]) await linha(r, f, n);
console.log(await j.ev(() => [document.getElementById('relogioTeste').textContent, window.__GALAPAGO__.pipeline.renderer.info.memory]), j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
