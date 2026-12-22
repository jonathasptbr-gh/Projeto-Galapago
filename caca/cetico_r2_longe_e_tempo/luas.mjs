// Vida exportada pelo próprio CicloDeVida (rotina variada). O jogo cruza a próxima lua sozinho; depois traço reto por toque.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs'; import fs from 'fs';
const base = await servir(), t = [];
for (const L of [4, 24]) {
  const ciclo = JSON.parse(fs.readFileSync(new URL(`ciclo${L}.json`, import.meta.url)));
  ciclo.idadeDias = (L + 1) * 7 - 0.004; ciclo.semana = { correr: 200 }; ciclo.relatorioAberto = false; ciclo.opcoes = []; ciclo.pesos = {};
  const vida = { versao: 1, relogioS: 20 * 86400 + 9 * 3600, posicao: null, sobrevivencia: { necessidades: { fome: 1, sede: 1, sono: 1, vida: 1 }, ciclo, afinidade: 1, recusas: {}, dormindo: false, molhado: 0 } };
  const j = await abrir({ base, semente: 7, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': JSON.stringify(vida) } });
  await j.passar(300); const f0 = await j.ev(() => window.__GALAPAGO__.corpo.fatorVelocidade);
  await j.passar(3000); 
  const bot = await j.ev(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && /CONTINUAR|OK|SEGUIR|FECHAR/i.test(b.textContent)).map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, r.x + r.width / 2, r.y + r.height / 2]; }));
  for (const b of bot.slice(0, 1)) { await j.toque('touchStart', [[b[1], b[2], 1]]); await j.toque('touchEnd', []); }
  await j.passar(500); const f1 = await j.ev(() => window.__GALAPAGO__.corpo.fatorVelocidade);
  let v = 0;
  for (const d of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    await j.toque('touchStart', [[120, 240, 1]]);
    for (let k = 1; k < 12; k++) { await j.toque('touchMove', [[120 + d[0] * k * 9, 240 + d[1] * k * 14, 1]]); await j.passar(33); }
    await j.toque('touchEnd', []);
    v = Math.max(v, await j.ev(async () => { const g = window.__GALAPAGO__, a = []; let p = null; for (let q = 0; q < 30; q++) { const x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32; if (p) a.push(Math.hypot(x - p[0], z - p[1]) / 0.1); p = [x, z]; await window.__caca.passar(100, 1000 / 60); } return a.sort((m, n) => n - m)[2]; }));
  }
  t.push({ luas: L, botoes: bot.map((b) => b[0]).join('|'), fatorAntes: +f0.toFixed(3), fatorDepoisDaLua: +f1.toFixed(3), 'u/s': +v.toFixed(2), erros: j.erros.length }); await j.fechar();
}
console.table(t); process.exit(0);
