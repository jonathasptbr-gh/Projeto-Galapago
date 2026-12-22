// Incêndio na mata: CPU e bytes por quadro com render ligado (draws viram nada, envios contam).
import { abrir, fases } from './apoio.mjs';
import { achar, quadros, resumo } from './cpu.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42) }); const pid = achar();
await j.ev(async () => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 13 }); console.log = () => {}; document.getElementById('testeMeioMata').click(); });
await quadros(j, pid, 200); resumo('antes', await quadros(j, pid, 200), 2); await fases(j);
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ventania'); const f = g.fogo, p = g.corpo.pos; window.__log = []; window.ac = () => { let n = 0; for (let a = 0; a < 24; a++) { const r = 3 + (a % 4) * 2.5; f.acender({ x: Math.floor(p.x / 32 + r * Math.cos(a)), y: Math.floor(p.y / 32 + r * Math.sin(a)) }, { umidade: 0, vento: 1, direcao: { x: 1, y: 0 }, chuva: 0 }); } return f.nAtivos; }; });
console.log('acesos', await j.ev(() => window.ac()), await j.ev(() => Object.keys(window.__GALAPAGO__.fogo).join(' ')));
for (let k = 0; k < 6; k++) { const q = await quadros(j, pid, 240, 33); resumo(`fogo ${k * 8}s ativos ${await j.ev(() => window.__GALAPAGO__.fogo.nAtivos)}`, q, 4); }
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
