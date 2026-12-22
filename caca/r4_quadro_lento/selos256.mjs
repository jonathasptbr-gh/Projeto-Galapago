// O mesmo passeio com 0 e com 250 selos guardados no save (espalhados no caminho). ESPERADO: custo parecido.
import { abrir } from './apoio.mjs';
import { achar, quadros, resumo } from './cpu.mjs';
const [sem = 42, NS = 250, N = 1300] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem });
if (NS) {
  await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera'));
  console.log('salvos', await j.ev(([sem, NS]) => { const g = window.__GALAPAGO__, k = `galapago-save-${sem}`, s = JSON.parse(localStorage.getItem(k)); const kk = Object.keys(s).find((q) => Array.isArray(s[q]) && s[q][0]?.raio) ?? 'relevo'; const x0 = g.origem.x + g.corpo.pos.x / 32, z0 = g.origem.y + g.corpo.pos.y / 32, l = []; let h = 1; const r = () => (h = (h * 16807) % 2147483647) / 2147483647; while (l.length < NS) { const e = { x: Math.round((x0 + (r() - 0.5) * 220) * 100) / 100, z: Math.round((z0 + (r() - 0.5) * 220) * 100) / 100, raio: 3, altura: r() < 0.7 ? -0.8 : 0.8 }; if (l.every((o) => Math.hypot(o.x - e.x, o.z - e.z) > 7) && Math.hypot(e.x - x0, e.z - z0) > 6) l.push(e); } s[kk] = l; localStorage.setItem(k, JSON.stringify(s)); window.onpagehide = null; Storage.prototype.setItem = () => {}; return [Object.keys(s), kk, l.length]; }, [sem, NS]));
  await j.fechar?.call; // o recarregar perderia o medidor: abre outra página com o mesmo save
}
let jj = j;
if (NS) { const st = await j.ev(() => Object.fromEntries(Object.entries(localStorage))); await j.fechar(); jj = await abrir({ semente: sem, pref: st }); }
const pid = achar();
await jj.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); console.log = () => {}; g.pipeline.render = () => {}; });
console.log('selos', await jj.ev(() => window.__GALAPAGO__.edicoesRelevo.length));
await quadros(jj, pid, 200); await jj.page.keyboard.down('w');
const q = await quadros(jj, pid, N, 1000 / 60, async (k) => { if (k % 240 === 0) { await jj.page.keyboard.up('Shift'); await jj.page.keyboard.down('Shift'); } if (k % 6 === 0) await new Promise((r) => setTimeout(r, 25)); });
resumo(`corrida com ${NS} selos`, q, 10); console.log('soma CPU', q.reduce((s, x) => s + x.cpu, 0).toFixed(0), await jj.ev(() => [window.__GALAPAGO__.origem, window.__GALAPAGO__.corpo.pos]));
console.log(jj.erros.slice(0, 3)); await jj.fechar(); process.exit(0);
