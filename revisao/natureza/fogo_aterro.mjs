// ALVO=<cópia> node fogo_aterro.mjs [semente]: (1) de quem são os frutos vistos perto da árvore queimada; (2) aterro ao lado da queimada: a copa e os frutos voltam?
import { writeFileSync } from 'node:fs';
const { abrir } = await import(`${process.env.ALVO}/caca/relevo_fogo/servir.mjs`);
const s = Number(process.argv[2] ?? 42), j = await abrir({ semente: s, largura: 360, altura: 480 });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 12 }); g.clima.forcar('limpo');
  window.copa = (x, z) => { let r = 0; g.scene.traverse((o) => { if (!o.isInstancedMesh || !/^flora:/.test(o.name) || o.userData.tipo !== 'copa' || !o.parent) return; const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (Math.hypot(a[i * 16 + 12] - x, a[i * 16 + 14] - z) < 0.06) r = Math.max(r, Math.hypot(a[i * 16], a[i * 16 + 1], a[i * 16 + 2])); }); return +r.toFixed(2); };
  window.frutos = (x, z) => { let dela = 0, outra = 0, perto = ''; const ch = g.cenaJanela.alturaChao(x, z); g.scene.traverse((o) => { if (o.name !== 'frutos' || !o.parent || !o.visible) return; const a = o.instanceMatrix.array, b = o.geometry.attributes.aBase, w = o.matrixWorld.elements; for (let i = 0; i < o.count; i++) { const px = a[i * 16 + 12] + w[12], py = a[i * 16 + 13] + w[13], pz = a[i * 16 + 14] + w[14]; if (Math.hypot(px - x, pz - z) > 3 || py - ch < 0.6) continue; let d = 0; if (b) { const bx = b.getX(i), bz = b.itemSize > 2 ? b.getZ(i) : b.getY(i); d = Math.min(Math.hypot(bx - x, bz - z), Math.hypot(bx + w[12] - x, bz + w[14] - z)); } if (d < 0.3) dela++; else { outra++; perto = d.toFixed(1); } } }); return { dela, outra, perto }; };
  window.med = (a) => { const c = { x: Math.floor(a.x) - g.origem.x, y: Math.floor(a.z) - g.origem.y }; return JSON.stringify({ estado: g.fogo.estado(c), copa: window.copa(a.x, a.z), ...window.frutos(a.x, a.z) }); }; });
await j.jogar(500);
const cs = await j.ev(() => { const g = window.__GALAPAGO__, vs = g.vegetacao.arvores; return g.arvoresFruto(60).filter((f) => { const c = { x: Math.floor(f.x) - g.origem.x, y: Math.floor(f.z) - g.origem.y }; if (c.x < 16 || c.y < 16 || c.x > 64 || c.y > 64) return false; const i = g.fogo.indice(c); return g.fogo.carga.arvore[i] > 0 && g.fogo.umidadeBase[i] < 0.5 && !vs.some((v) => { const d = Math.hypot(v.x - f.x, v.z - f.z); return d > 0.05 && d < 2.5; }); }); });
let a = null; for (const c of cs.slice(0, 25)) { await j.por(c.x - 4, c.z); await j.jogar(100, 33); if ((await j.ev((c) => window.frutos(c.x, c.z).dela, c)) >= 3) { a = c; break; } }
if (!a) { console.log('sem árvore'); process.exit(1); }
await j.por(a.x - 1, a.z + 3); await j.jogar(300, 33);
console.log('árvore', a.x.toFixed(1), a.z.toFixed(1), 'antes', await j.ev((a) => window.med(a), a));
const foto = async (n) => { await j.ev(() => { window.__caca.desenho = true; }); await j.passar(34); writeFileSync(new URL(`./${n}.png`, import.meta.url), await j.page.screenshot({ type: 'png' })); await j.ev(() => { window.__caca.desenho = false; }); };
await j.ev((a) => { const g = window.__GALAPAGO__; g.fogo.acender({ x: Math.floor(a.x) - g.origem.x, y: Math.floor(a.z) - g.origem.y }); }, a);
for (let k = 1; k <= 4; k++) { await j.jogar(10000, 33); console.log(k * 10, 's', await j.ev((a) => window.med(a), a)); }
await foto(`aterro_antes_${process.env.ROT ?? ''}`);
await j.por(a.x + 2 - 3, a.z + 0.9 + 0, 1, 0); await j.jogar(200, 33); await j.por(a.x - 1.0, a.z + 1.8, 1, 0);
await j.ev(() => window.__GALAPAGO__.editarRelevo('aterro'));
const e = await j.ev(() => window.__GALAPAGO__.edicoesRelevo.at(-1));
console.log('aterro a', e ? Math.hypot(e.x - a.x, e.z - a.z).toFixed(2) + ' m' : 'recusado');
await j.assentar(); await j.por(a.x - 1, a.z + 3); await j.jogar(1500, 33);
console.log('depois do aterro', await j.ev((a) => window.med(a), a));
await foto(`aterro_depois_${process.env.ROT ?? ''}`);
console.log(j.erros); await j.fechar(); process.exit(0);
