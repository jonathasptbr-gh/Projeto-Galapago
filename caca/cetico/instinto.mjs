// VIDA-5: fome 20 %, sozinha, 32 s. Quem não come repete do MESMO ponto com CF5 (a procura pula o `evitar`) e com PISO (não olha 1,4 u abaixo).
// node instinto.mjs <sem> <dia> <s> <x> <z>
import { abrir, instalar, save } from '../vida/ap.mjs';
const T0 = Date.now(), [sem, dia, lim, x, z] = process.argv.slice(2).map(Number);
const pos = { semente: sem, origemX: Math.round((x - 40) / 16) * 16, origemZ: Math.round((z - 40) / 16) * 16, x, z, olharX: 0, olharZ: 1, gerador: 0 };
const j = await abrir({ semente: sem, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, {}, { idadeDias: 15 }, pos, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.sm = 23; }); await j.passar(500, 50);
const R = { casos: 0, comeu: 0, naoComeu: 0, cf5: 0, piso: 0 }, ex = [];
const roda = (c, cf) => j.ev(async ([c, cf]) => { const g = window.__GALAPAGO__; let m = g.mundo; const L = () => { m = g.mundo; const px = m.celulaPx; return { x: (c.x - g.origem.x) * px, y: (c.y - g.origem.y) * px }; }; window.__CF5 = cf === 'cf5'; window.__PISO = cf === 'piso'; g.corpo.cancelarRota(); g.corpo.marcar('');
  // o `evitar` do caso anterior (20 s) tem de vencer: fome cheia, sem instinto
  document.getElementById('reporNecessidades').click(); g.corpo.pos = L(); await window.__caca.passar(22000, 100);
  g.corpo.cancelarRota(); g.corpo.pos = L(); const n0 = window.S().comeu.fruta ?? 0; document.getElementById('baixarFomeSono').click(); g.corpo._autoEspera = 99; await window.__caca.passar(700, 50);
  const al = {}; for (let t = 0; t < 32; t++) { await window.__caca.passar(1000, 50); m = g.mundo; const s = window.S(); if ((s.comeu.fruta ?? 0) > n0) return { t, al }; const a = s.instintoAlvo; if (a) { const h = g.mundo.alturaEm({ x: (a.x - g.origem.x) * m.celulaPx, y: (a.z - g.origem.y) * m.celulaPx }) - m.alturaEm(g.corpo.pos), k = `${a.especie} ${a.x},${a.z} chão ${h.toFixed(1)} u`; al[k] = (al[k] ?? 0) + 1; } } return { t: -1, al }; }, [c, cf]);
while (Date.now() - T0 < lim * 1000) {
  const c = await j.ev(async ([CX, CZ]) => { const g = window.__GALAPAGO__, m = g.mundo, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647; window.__CF5 = window.__PISO = false; for (let k = 0; k < 160; k++) { const c = { x: Math.floor(CX - 22 + rnd() * 44 - g.origem.x), y: Math.floor(CZ - 22 + rnd() * 44 - g.origem.y) }; if (c.x < 4 || c.y < 4 || c.x > 76 || c.y > 76) { g.corpo.pos = { x: (CX - g.origem.x) * m.celulaPx, y: (CZ - g.origem.y) * m.celulaPx }; await window.__caca.passar(3000, 100); continue; } if (!m.andavel(c, 'superficie') || m.falesiaEm(m.centro(c)) || g.profundidadeAgua(g.origem.x + c.x + .5, g.origem.y + c.y + .5) > .02) continue; g.corpo.cancelarRota(); g.corpo.pos = m.centro(c); document.getElementById('baixarFomeSono').click(); await window.__caca.passar(600, 50); const a = window.S().instintoAlvo; if (a && Math.hypot(a.x - g.origem.x - c.x, a.z - g.origem.y - c.y) > 1.5) return { x: g.origem.x + c.x + .5, y: g.origem.y + c.y + .5 }; } return null; }, [x, z]);
  if (!c) break; const a = await roda(c, ''); if (!a) continue; R.casos++; if (a.t >= 0) { R.comeu++; continue; } R.naoComeu++;
  const b = await roda(c, 'cf5'), p = await roda(c, 'piso'); if (b?.t >= 0) R.cf5++; if (p?.t >= 0) R.piso++; if (ex.length < 5) ex.push(`${JSON.stringify(a.al)} | cf5 comeu em ${b?.t} s | piso ${p?.t} s`);
}
console.log(`semente ${sem} dia ${dia} (${x}, ${z})`, JSON.stringify(R), j.erros.slice(0, 1)); console.log(ex.join('\n')); await j.fechar(); process.exit(0);
