// Toque nela ENQUANTO anda num traço, com sono 40 %. ESPERADO: para e deita. Mede quadro a quadro.
import { abrir, save, traco } from '../cetico_vida/ap.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42), largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(42, { sono: .4 }, { idadeDias: 3 }, null, 20 * 86400 + 11 * 3600) } });
await j.passar(1000);
await j.ev(() => { const g = window.__GALAPAGO__; window.E = () => { const r = JSON.parse(g.registro()), s = r.sobrevivencia ?? r.jogo.sobrevivencia; return { dorm: s.dormindo, sono: s.sono, rota: g.corpo.emRota(), ida: !!s.ida, av: document.getElementById('avisoNec').textContent, pos: [Math.round(g.corpo.pos.x), Math.round(g.corpo.pos.y)] }; };
  window.L = []; const c = g.corpo; for (const f of ['cancelarRota', '_adotarTraco', 'comandar', '_guardarRota']) { const v = c[f].bind(c); c[f] = (...a) => { if (window.log) window.L.push(f + (a[0]?.acao ? ':' + a[0].acao : '') + (f === '_adotarTraco' ? ' ' + new Error().stack.split('\n').slice(2, 5).map((s) => s.trim().slice(3, 20)).join('<') : '')); return v(...a); }; } });
let n = 0, ok = 0;
for (let k = 0; k < 6; k++) {
  await traco(j, (k % 2 ? 1 : -1) * 40, -150, true, 120, 300); await j.passar(500);
  const p = await j.ev(() => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone(); v.y += 0.25; v.project(g.rig.camera); window.log = 1; window.L.length = 0; return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; });
  const a = await j.ev(() => window.E());
  await j.toque('touchStart', [[...p, 1]]); await j.passar(67); await j.toque('touchEnd', []);
  const s = []; for (let q = 0; q < 14; q++) { await j.passar(34); s.push(await j.ev(() => window.E())); }
  await j.passar(1000); const f = await j.ev(() => { window.log = 0; return { ...window.E(), L: window.L.slice(0, 12) }; });
  if (!s.some((x) => x.av === 'DEITOU')) { console.log(k, 'toque não a acertou / sem sono:', s.at(-1).av, a); }
  n++; if (f.dorm) ok++;
  console.log(k, 'antes', JSON.stringify(a), '\n   ', s.filter((x,i)=>i%2===0).map((x) => `${x.av}/dorm ${x.dorm}/rota ${x.rota}`).join(' > '), '\n    1 s depois', JSON.stringify(f));
}
console.log('toques que disseram DEITOU', n, '| dormindo 1 s depois', ok, j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
