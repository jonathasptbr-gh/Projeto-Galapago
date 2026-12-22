// Corre pelo mapa e lista os quadros que mais gastam CPU (sem o render). uso: semente hora clima quadros sobrevivencia comRender
import { abrir } from './apoio.mjs';
import { achar, quadros, resumo } from './cpu.mjs';
const [sem = '42', hora = '11', clima = 'ensolarado', N = '1500', sobr = '0', rend = '0', est = '1'] = process.argv.slice(2);
const j = await abrir({ semente: Number(sem), pref: sobr === '1' ? { 'galapago-sobrevivencia': '1' } : {} }); const pid = achar();
await j.ev(([h, c, r, e]) => { const g = window.__GALAPAGO__; g.clima.forcar(c); g.tempo.pularPara({ estacao: e, hora: h }); console.log = () => {}; if (!r) g.pipeline.render = () => {}; }, [Number(hora), clima, rend === '1', Number(est)]);
await quadros(j, pid, 200);
await j.page.keyboard.down('w');
const q = await quadros(j, pid, Number(N), 1000 / 60, async (k) => { if (k % 240 === 0) { await j.page.keyboard.up('Shift'); await j.page.keyboard.down('Shift'); } if (k % 400 === 399) await j.ev(() => window.__GALAPAGO__.rig.rotatePixels(120)); if (k % 6 === 0) await new Promise((r) => setTimeout(r, 25)); });
resumo(`corrida s${sem} h${hora} ${clima}`, q, 14);
const s = {}; for (const x of q) if (x.cpu > 8) { const [f] = Object.entries(x.fa).filter(([k]) => !['janela', 'preparo', 'vida', 'agua', 'luz_agua', 'vida_cenario'].includes(k)).sort((a, b) => b[1] - a[1])[0] ?? ['?']; s[f] = (s[f] ?? 0) + 1; } console.log('quadros > 8 ms CPU por fase dominante', JSON.stringify(s));
console.log(await j.ev(() => [window.__GALAPAGO__.origem, window.__GALAPAGO__.semente]), j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
