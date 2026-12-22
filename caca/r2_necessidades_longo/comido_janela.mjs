// Fruto comido e derrubado: visível (contagem por chunk) x comível, antes e depois de sair da janela e voltar.
import { abrir } from '../cetico_vida/ap.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42), largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = 63 * 86400 + 9 * 3600; g.tempo.definirVelocidade?.(1); window.S = () => { const r = JSON.parse(g.registro()); return r.sobrevivencia ?? r.jogo.sobrevivencia; };
  window.P = () => { const px = g.mundo.celulaPx; return [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px]; };
  window.ir = async (x, z) => { for (let k = 0; k < 60; k++) { const p = window.P(), d = Math.hypot(x - p[0], z - p[1]); const q = d < 12 ? [x, z] : [p[0] + (x - p[0]) / d * 12, p[1] + (z - p[1]) / d * 12]; const px = g.mundo.celulaPx; g.corpo.cancelarRota(); g.corpo.pos = { x: (q[0] - g.origem.x) * px, y: (q[1] - g.origem.y) * px }; await window.__caca.passar(500, 50); await new Promise((r) => setTimeout(r, 120)); if (d < 12) break; } };
  window.C = (x, z) => { const r = {}; g.scene.traverse((o) => { if (o.userData?.tipo !== 'fruto' && o.userData?.tipo !== 'cogumelo') return; o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, b = o.geometry.boundingSphere, cx = e[12] + b.center.x, cz = e[14] + b.center.z; if (Math.hypot(cx - x, cz - z) < 40) r[o.userData.tipo + '@' + e[12] + ',' + e[14] + ':' + o.userData.total] = o.count; }); return r; }; });
await j.passar(1000); const AM = [374.4, 116.2], BL = [173.9, -59.1]; const L0 = process.argv[3] === "b" ? BL : AM;
await j.ev((l) => window.ir(...l), L0); await j.passar(500);
const lugar = L0;
const cont = async () => { await j.passar(300); return j.ev((l) => window.C(...l), lugar); };
await j.ev(() => { document.getElementById('reporNecessidades').click(); });
const comer = async (n) => { for (let k = 0; k < n; k++) { await j.ev(() => { document.getElementById('reporNecessidades').click(); document.getElementById('baixarFomeSono').click(); }); await j.passar(2500, 50); } };
console.log('chaves scene', await j.ev(() => !!window.__GALAPAGO__.scene));
const a = await cont(); await comer(8); await j.ev(() => document.getElementById('reporNecessidades').click()); const s = await j.ev(() => ({ c: window.S().comeu, p: window.P(), al: window.S().instintoAlvo })); await j.ev((l) => window.ir(...l), L0); const b = await cont();
await j.ev((l) => window.ir(l[0] + 110, l[1]), L0); await j.passar(1500); const fora = await cont(); await j.ev((l) => window.ir(...l), L0); await j.passar(3000, 50); const c = await cont();
console.log('comeu', JSON.stringify(s)); console.log('antes ', JSON.stringify(a)); console.log('comido', JSON.stringify(b)); console.log('fora', Object.keys(fora).length); console.log('voltou', JSON.stringify(c));

console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
