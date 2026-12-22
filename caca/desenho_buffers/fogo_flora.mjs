// Queima árvores de fruto e mede: (1) frutos que ficam no galho da copa sumida; (2) a copa queimada
// que volta inteira quando o chunk é refeito por uma cratera; (3) a mancha do chão queimado no ar sobre a cratera.
import { abrir } from './servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42) });
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, c = window.__caca, out = {};
  const PX = 32;
  g.tempo.pularPara({ estacao: 1, diaDaEstacao: 5, hora: 10 });
  document.getElementById('frutosMaduros').click(); await c.passar(100, 16.7);
  document.getElementById('frutosMaduros').click(); // volta ao calendário
  g.tempo.pularPara({ estacao: 2, diaDaEstacao: 2, hora: 10 });
  await c.passar(300, 16.7);
  const inst = (f) => { const l = []; g.scene.traverse((o) => { if (o.isInstancedMesh && f(o)) l.push(o); }); return l; };
  const M = (o) => o.instanceMatrix.array;
  const copas = () => inst((o) => o.name.startsWith('flora:Folhas_') && o.userData.tipo === 'copa');
  const escalaCopa = (a) => { let s = -1; for (const o of copas()) { const m = M(o), e = o.matrixWorld.elements; for (let i = 0; i < o.instanceMatrix.count; i++) if (Math.hypot(m[i*16+12]+e[12]-a.x, m[i*16+14]+e[14]-a.z) < 0.15) s = Math.max(s, Math.hypot(m[i*16], m[i*16+1], m[i*16+2])); } return s; };
  const frutosGalho = (a) => { let n = 0; for (const m of inst((o) => o.userData.tipo === 'fruto')) { const b = m.geometry.getAttribute('aBase').array, e = m.matrixWorld.elements; for (let i = 0; i < m.count; i++) if (b[i*4+3] > 0 && Math.hypot(b[i*4]+e[12]-a.x, b[i*4+2]+e[14]-a.z) < 0.1) n++; } return n; };
  g.clima?.forcar?.('limpo');
  out.clima = g.clima?.tipo ?? null;
  const lig = g.arvoresFruto(60).map((a) => ({ ...a }));
  // a árvore com frutos e vizinhança seca
  const f = () => g.fogo;
  const acende = (a) => f().acender({ x: Math.floor(a.x - f().origem[0]), y: Math.floor(a.z - f().origem[1]) });
  const alvo = []; 
  for (const a of lig) {
    if (alvo.length >= 1) break;
    g.corpo.cancelarRota(); g.corpo.pos = { x: (a.x + 3 - g.origem.x) * PX, y: (a.z + 1 - g.origem.y) * PX };
    await c.passar(2500, 33);
    const fr = frutosGalho(a); if (fr < 3) continue;
    const e0 = escalaCopa(a);
    if (!acende(a)) { out.recusadas = (out.recusadas ?? 0) + 1; continue; }
    await c.passar(6000, 50);
    if (!(escalaCopa(a) < e0 * 0.95)) { out.naoQueimou = (out.naoQueimou ?? 0) + 1; continue; }
    alvo.push(a); out.arvore = a; out.antes = { frutosNoGalho: fr, escalaCopa: e0 };
  }
  const a = alvo[0]; if (!a) return { erro: 'nenhuma', lig: lig.length };
  out.serieFrutos = [];
  for (let k = 0; k < 9; k++) { out.serieFrutos.push([frutosGalho(a), +escalaCopa(a).toFixed(2), g.recorteFrutos.visiveis, g.recorteFrutos.naVista]); await c.passar(5000, 50); }
  out.depois45s = { frutosNoGalho: frutosGalho(a), escalaCopa: escalaCopa(a), queimando: f().calor.some((v) => v > 0) };
  // (2)+(3): cratera do jogo a 2,5 u da árvore queimada, fora do tronco
  const chao = () => { const o = inst((q) => q.name === 'fogo:chao')[0], m = M(o), l = []; for (let i = 0; i < o.count; i++) l.push([m[i*16+12], m[i*16+13], m[i*16+14]]); return l; };
  const alt = (x, z) => { const cx = { x, z }; return null; };
  out.marcas = chao().length;
  // anda para que a cratera (3 u à frente) caia ao lado da árvore, dentro da queimada
  const antes = chao();
  g.corpo.pos = { x: (a.x + 1.5 - g.origem.x) * PX, y: (a.z + 7.7 - g.origem.y) * PX }; g.corpo.olhar = { x: 0, y: -1 };
  g.editarRelevo('cratera');
  out.selo = g.edicoesRelevo.at(-1);
  const serie = [], s = out.selo;
  for (let k = 0; k < 150; k++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 0)); serie.push(+escalaCopa(a).toFixed(3)); }
  // comprime a série
  const comp = []; for (const v of serie) { const u = comp.at(-1); if (u && u[0] === v) u[1]++; else comp.push([v, 1]); }
  out.escalaCopaQuadroAQuadro = comp;
  await c.passar(4000, 33);
  const dep = chao();
  const cont = s ? dep.filter(([x,, z]) => Math.hypot(x - s.x, z - s.z) < s.raio * 0.5) : [];
  out.marcasNoFundo = cont.map((v) => v.map((q) => +q.toFixed(2)));
  out.antesNoFundo = antes.filter(([x,, z]) => Math.hypot(x - s.x, z - s.z) < s.raio * 0.5).map((v) => v.map((q) => +q.toFixed(2)));
  return out;
});
console.log(JSON.stringify(r), j.erros);
if (r.serieFrutos) {
  const nua = r.serieFrutos.filter(([, e]) => e === 0);
  console.log(`(1) copa queimada (escala 0): ESPERADO 0 frutos no galho; OBTIDO ${nua.map(([n]) => n).join(', ')} (a cada 5 s)`);
  console.log(`(2) cratera a 4,5 u da árvore queimada: ESPERADO copa 0 em todos os quadros; OBTIDO ${r.escalaCopaQuadroAQuadro.map(([v, n]) => `${v} por ${n} quadros`).join(' -> ')}`);
}
await j.fechar(); process.exit(0);
