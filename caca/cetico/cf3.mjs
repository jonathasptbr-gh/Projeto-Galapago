// Jogador toca numa fruta miúda (moita): ela come o fruto marcado. A marca sai (como na fruta isolada) e, se fica acesa numa vizinha, ela come essa?
// Uso: node marca_presa.mjs <semente> <dia do ano> <segundos>
import { abrir, instalar, save, tocar } from '../vida/ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = Number(process.argv[4] ?? 90) * 1000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, {}, { idadeDias: 1 }, null, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.sm = 7; window.__CF3 = true; }); await j.passar(500);
const r = { comeu: 0, saiu: 0, presa: 0 };
while (Date.now() - T0 < LIM) {
  const a = await j.ev(async (T) => { const g = window.__GALAPAGO__, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647, m = g.mundo;
    while (Date.now() < T) { const c = { x: 20 + Math.floor(rnd() * 40), y: 20 + Math.floor(rnd() * 40) }; if (!m.andavel(c, 'superficie') || g.profundidadeAgua(g.origem.x + c.x + .5, g.origem.y + c.y + .5) > .02) continue; g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = m.centro(c); document.getElementById('reporNecessidades').click(); document.getElementById('baixarFomeSono').click(); g.corpo._autoEspera = 99; await window.__caca.passar(550, 50); const al = window.S().instintoAlvo; if (!al) continue; const P = window.P(), d = Math.hypot(P[0] - al.x, P[1] - al.z); if (d > 6) continue;
      // de pé a 0,7 m do fruto, sem instinto (fome logo abaixo de saciada)
      document.getElementById('reporNecessidades').click(); g.corpo.cancelarRota(); const px = m.celulaPx, k = Math.max(0, d - .7) / d; g.corpo.pos = { x: (P[0] + (al.x - P[0]) * k - g.origem.x) * px, y: (P[1] + (al.z - P[1]) * k - g.origem.y) * px }; return { al }; } return null; }, T0 + LIM);
  if (!a) break;
  await j.ev(() => { const b = document.getElementById('relogioTeste'); b.click(); b.click(); }); await j.passar(12000, 50); await j.ev(() => { document.getElementById('relogioTeste').click(); }); await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); window.__GALAPAGO__.corpo._autoEspera = 99; }); await j.passar(300, 50);
  const e0 = await j.ev(() => ({ c: JSON.stringify(window.S().comeu), f: window.S().fome, l: window.S().comeu.fruta ?? 0 }));
  const p = await j.ev(([x, z]) => window.tela(x, z, .15), [a.al.x, a.al.z]); if (p[0] < 5 || p[0] > 295 || p[1] < 90 || p[1] > 590) continue;
  await tocar(j, p); const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); if (!m.startsWith('comida')) continue;
  const linha = []; let comeuEm = -1, saiuEm = -1, n = 0;
  for (let t = 0; t < 20; t += .5) { await j.passar(500, 50); const e = await j.ev(() => ({ n: window.S().comeu.fruta ?? 0, f: window.S().fome, m: window.__GALAPAGO__.corpo.marcaId })); n = e.n - e0.l; if (n > 0 && comeuEm < 0) comeuEm = t; if (comeuEm >= 0 && !e.m) { saiuEm = t; break; } linha.push(e.f); }
  if (comeuEm < 0) { console.log('não comeu', a.al.especie, 'fome', e0.f); continue; } r.comeu++; if (saiuEm >= 0) r.saiu++; else r.presa++;
  console.log(`${a.al.especie}: fome ${e0.f}; comeu o marcado em ${comeuEm} s; ${saiuEm >= 0 ? `marca saiu em ${saiuEm} s (certo)` : `MARCA ACESA até 20 s, comeu só ${n} fruto(s), fome ${linha.at(-1)} (saciada = 0.98)`}`);
}
console.log(`semente ${sem} dia ${dia}:`, JSON.stringify(r), 'ESPERADO presa 0', j.erros.slice(0, 1)); await j.fechar(); process.exit(0);
