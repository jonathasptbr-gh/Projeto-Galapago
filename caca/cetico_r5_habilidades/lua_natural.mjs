// Lua NATURAL (idade 6,99 dias no save), corrida travada por toque. argv: agua(1/0) correr(1/0)
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const agua = process.argv[2] ?? '1', correr = process.argv[3] !== '0', semente = 11; const base = await servir();
const pref = { 'galapago-sobrevivencia': '1', 'galapago-hab-agua': agua };
const a = await abrir({ semente, base, pref }); await a.passar(300);
const v = await a.ev(() => { window.dispatchEvent(new Event('pagehide')); const k = Object.keys(localStorage).find((k) => (localStorage[k] || '').includes('idadeDias')); return [k, localStorage[k], JSON.parse(__GALAPAGO__.registro()).sobrevivencia.idadeDias]; });
await a.passar(5000); const i2 = await a.ev(() => { window.dispatchEvent(new Event('pagehide')); return JSON.parse(Object.values(localStorage).find((x) => x.includes('idadeDias'))).sobrevivencia.ciclo.idadeDias; });
const s = JSON.parse(v[1]), ritmo = (i2 - s.sobrevivencia.ciclo.idadeDias) / 5; await a.fechar();
s.sobrevivencia.ciclo.idadeDias = 7 - ritmo * 2.6; s.sobrevivencia.ciclo.viuNoite = false;
const j = await abrir({ semente, base, pref: { ...pref, [v[0]]: JSON.stringify(s) } });
const est = () => j.ev(() => { const g = __GALAPAGO__, s = JSON.parse(g.registro()).sobrevivencia, c = g.corpo; let m = 0; const w = g.agua, cx = Math.floor(c.pos.x / 32), cy = Math.floor(c.pos.y / 32); for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) if (!w.rios.has(y * w.largura + x)) m += w.agua[y * w.largura + x]; return { fome: +s.fome.toFixed(3), sede: +s.sede.toFixed(3), vida: s.vida, lua: s.painelLua, sprint: c.correndo(), agua: +m.toFixed(2), pos: [Math.round(c.pos.x), Math.round(c.pos.y)] }; });
if (correr) {
  const tr = async (id) => { for (let k = 1; k <= 30; k++) { await j.toque('touchMove', [[120 - k * 3, 300 - k * 6, id]]); await j.passar(17); } };
  await j.toque('touchStart', [[120, 300, 1]]); await tr(1); await j.toque('touchEnd', []); await j.passar(150);
  await j.toque('touchStart', [[120, 300, 2]]); for (let k = 0; k < 9; k++) { await new Promise((r) => setTimeout(r, 60)); await j.passar(60); } await tr(2); await j.toque('touchEnd', []);
}
let e; for (let k = 0; k < 100; k++) { e = await est(); if (e.lua) break; await j.passar(100); }
console.log(`AGUA=${agua} correr=${correr} painel natural`, JSON.stringify(e), 'relatório visível', await j.ev(() => !document.getElementById('relatorio').hidden));
for (const t of [10, 20, 40]) { await j.passar(t === 10 ? 10000 : t === 20 ? 10000 : 20000); console.log(`  +${t} s pausada`, JSON.stringify(await est())); }
await j.ev(() => [...document.querySelectorAll('#relatorio button')].find((b) => /SEGUIR/.test(b.textContent))?.click()); await j.passar(500); console.log('  SEGUIR', JSON.stringify(await est()), j.erros.slice(0, 2));
await j.fechar(); process.exit(0);
