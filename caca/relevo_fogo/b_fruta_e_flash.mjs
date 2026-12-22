// FRUTO na árvore queimada; copa que volta verde quando o chunk é refeito por uma cratera ao lado.
import { abrir } from './servir.mjs';
const j = await abrir({ semente: 42 });
await j.ev(() => { window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 12 }); window.__GALAPAGO__.clima.forcar('limpo'); });
await j.jogar(500);
await j.ev(() => {
  const g = window.__GALAPAGO__;
  window.copa = (x, z) => { const r = []; const cx = Math.floor(x), cz = Math.floor(z); g.scene.traverse((o) => { if (!o.isInstancedMesh || !/^flora:/.test(o.name) || o.userData.tipo !== 'copa' || !o.parent) return; const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (Math.floor(a[i * 16 + 12]) === cx && Math.floor(a[i * 16 + 14]) === cz) r.push(Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2])); }); return Math.max(0, ...r); };
  // frutos desenhados presos à árvore de base (x,z): aBase = base do tronco
  window.frutos = (x, z) => { let galho = 0, chao = 0; const cham = g.cenaJanela.alturaChao(x, z); g.scene.traverse((o) => { if (o.name !== 'frutos' || !o.parent || !o.visible) return; const a = o.instanceMatrix.array; const mw = o.matrixWorld.elements; for (let i = 0; i < o.count; i++) { const px = a[i * 16 + 12] + mw[12], py = a[i * 16 + 13] + mw[13], pz = a[i * 16 + 14] + mw[14]; if (Math.hypot(px - x, pz - z) > 3) continue; if (py - cham > 0.6) galho++; else chao++; } }); return { galho, chao }; };
});
// candidata: árvore de fruto com frutos no galho, sozinha num raio de 3, que pegue fogo, longe das divisas
// (o recorte pela vista só deixa na malha os frutos na tela: ela vai até cada uma)
const cands = await j.ev(() => {
  const g = window.__GALAPAGO__, vs = g.vegetacao.arvores;
  return g.arvoresFruto(60).filter((f) => {
    const c = { x: Math.floor(f.x) - g.origem.x, y: Math.floor(f.z) - g.origem.y };
    if (c.x < 14 || c.y < 14 || c.x > 66 || c.y > 66) return false;
    const i = g.fogo.indice(c);
    return g.fogo.carga.arvore[i] > 0 && g.fogo.umidadeBase[i] < 0.5 && !vs.some((v) => { const d = Math.hypot(v.x - f.x, v.z - f.z); return d > 0.05 && d < 2.5; });
  });
});
let alvo = null;
for (const c of cands.slice(0, 25)) { await j.por(c.x - 4, c.z); await j.jogar(100, 33); const n = (await j.ev((a) => window.frutos(a.x, a.z), c)).galho; if (n >= 3) { alvo = { ...c, n }; break; } }
console.log('candidatas', cands.length);
console.log('árvore de fruto', alvo);
await j.por(alvo.x - 5, alvo.z, 1, 0);
const antes = await j.ev((a) => ({ copa: window.copa(a.x, a.z), frutos: window.frutos(a.x, a.z) }), alvo);
await j.ev((a) => { const g = window.__GALAPAGO__; g.fogo.acender({ x: Math.floor(a.x) - g.origem.x, y: Math.floor(a.z) - g.origem.y }); }, alvo);
for (let s = 0; s < 40; s += 10) { await j.jogar(10000, 33); console.log(s + 10, 's', await j.ev((a) => { const g = window.__GALAPAGO__, c = { x: Math.floor(a.x) - g.origem.x, y: Math.floor(a.z) - g.origem.y }; return { estado: g.fogo.estado(c), resta: g.fogo.resta.arvore[g.fogo.indice(c)], copa: window.copa(a.x, a.z), frutos: window.frutos(a.x, a.z) }; }, alvo)); }
console.log('ANTES', antes);
// frutos ainda são comida / caem ao esbarrar?
console.log('árvore ainda listada como de fruto:', await j.ev((a) => window.__GALAPAGO__.arvoresFruto(80).some((f) => Math.hypot(f.x - a.x, f.z - a.z) < 0.1), alvo));
// cratera a 5 m da árvore, no mesmo chunk
const dx = ((alvo.x % 16) + 16) % 16 > 8 ? -1 : 1;
await j.por(alvo.x + dx * 8, alvo.z, -dx, 0);
await j.jogar(200);
await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera'));
console.log('selo', await j.ev(() => window.__GALAPAGO__.edicoesRelevo));
const serie = [];
let fim = 0;
for (let k = 0; k < 900 && fim < 60; k++) {
  await j.passar(1000 / 60); await new Promise((r) => setTimeout(r, 8));
  const s = await j.ev((a) => [window.copa(a.x, a.z), window.__GALAPAGO__.cenaJanela.refeitosPendentes], alvo);
  serie.push(s); if (s[1] === 0) fim++;
}
const troca = serie.findIndex((s) => s[1] === 0);
console.log('quadros até trocar', troca, '| copa por quadro em volta da troca', serie.slice(Math.max(0, troca - 2), troca + 30).map((s) => s[0].toFixed(2)).join(' '));
console.log('quadros com a copa verde de volta:', serie.filter((s) => s[0] > 0.01).length, '(esperado 0)');
console.log(j.erros); await j.fechar(); process.exit(0);
