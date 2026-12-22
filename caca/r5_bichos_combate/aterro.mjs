// Peixe e sapo com aterro (e cratera) em cima: 4 s depois, algum peixe à vista fora d'água ou sapo enterrado/no ar?
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42) }); await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = __caca, out = [];
  for (const [bt, esp] of [['LEVAR À ÁGUA COM PEIXES', 'peixe'], ['LEVAR AO PEIXE NO RIO', 'peixe'], ['LEVAR AO SAPO NA LAMA', 'sapo']]) for (const ed of ['aterro', 'cratera']) {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.startsWith(bt)); if (!b) { out.push('sem botão ' + bt); continue; } b.click(); for (let k = 0; k < 60; k++) { c.quadro(33); if (k % 6 === 0) await new Promise((r) => setTimeout(r, 0)); }
    const p = F.pos(); const a = [...F.bichos.values()].filter((x) => x.esp === esp).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (!a) { out.push([bt, 'sem bicho']); continue; }
    F.ir(a.x + 1.5, a.z); g.corpo.olhar = { x: -1, y: 0 }; const pr0 = g.profundidadeAgua(a.x, a.z); g.editarRelevo(ed); for (let k = 0; k < 180; k++) { c.quadro(33); if (k % 6 === 0) await new Promise((r) => setTimeout(r, 0)); }
    const perto = [...F.bichos.values()].filter((x) => x.esp === esp && Math.hypot(x.x - a.x, x.z - a.z) < 8).map((x) => ({ estado: x.estado, sel: x.id === a.id, agua: +g.profundidadeAgua(x.x, x.z).toFixed(2), y: x.y === undefined ? undefined : +x.y?.toFixed?.(2) }));
    out.push({ ed, esp, id: a.id, aguaAntes: +pr0.toFixed(2), aguaDepois: +g.profundidadeAgua(a.x, a.z).toFixed(2), edicoes: g.edicoesRelevo?.length, chaves: Object.keys(a).join().slice(0, 300), perto }); }
  return out; });
for (const l of r) console.log(JSON.stringify(l)); console.log(j.erros); await j.fechar(); process.exit(0);
