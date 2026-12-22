// AGD1: semente 7, pântano (-564,-384): cratera por dedo parado; foto antes, depois e após recarregar.
import { abrir, T, instalar } from '../cetico_relevo_fogo/comum.mjs';
const D = new URL('.', import.meta.url).pathname;
const j = await abrir({ semente: 7, largura: 300, altura: 400, query: 'x=-608&z=-432', pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1' } });
const foto = async (n) => { await j.ev(async () => { window.__caca.desenho = true; await window.__caca.passar(40, 20); }); await j.page.screenshot({ path: D + n, timeout: 60000 }); await j.ev(() => { window.__caca.desenho = false; }); };
const turvo = () => j.ev(() => { const g = window.__GALAPAGO__; let r = null; g.scene.traverse((o) => { if (o.name !== 'pocas_relevo') return; const p = o.geometry.getAttribute('position'), t = o.geometry.getAttribute('turvoAgua'), m = o.geometry.getAttribute('margemAgua'), e = g.edicoesRelevo.at(-1); if (!p || !t || !e) return; let n = 0, s = 0; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) + o.matrixWorld.elements[12] - e.x, p.getZ(i) + o.matrixWorld.elements[14] - e.z) < 3.5 && m.getX(i) > .05) { n++; s += t.getX(i); } r = { selo: e, molhados: n, turvoMedio: s / n }; }); return r; });
const dia = () => j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 12 }); });
await instalar(j); await dia();
await j.ev(() => { const g = window.__GALAPAGO__; K.por({ x: -564, z: -384 }, 3); }); await j.jogar(2000, 33);
console.log(await j.ev(() => [window.__GALAPAGO__.origem, K.eu(), window.__GALAPAGO__.profundidadeAgua(-564, -384)])); await foto('p7_antes.png');
await T(j, 'Start', [150, 330, 2]); await j.jogar(800); await T(j, 'End'); await j.assentar(); await j.jogar(25000, 50); await dia(); await j.jogar(500, 33);
console.log('depois da cratera por toque', await turvo()); await foto('p7_depois.png');
await j.recarregar(); await instalar(j); await dia(); await j.jogar(8000, 50); await dia(); await j.jogar(500, 33);
console.log('recarregado', await turvo(), await j.ev(() => K.eu())); await foto('p7_recarga.png');
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
