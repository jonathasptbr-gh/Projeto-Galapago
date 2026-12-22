// (a) a copa que arde ou rebrota: altura do meio dela × altura dos galhos; (b) o chão queimado muda quantos pixels da tela?
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: 42, largura: 420, altura: 640 });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 11 }); g.clima.forcar('limpo'); });
const a = { x: 162.42137517216617, z: -98.37901999985334 };
await j.por(a.x + 1.5, a.z + 5); await j.jogar(500, 100);
const medir = () => j.ev((a) => { const g = window.__GALAPAGO__, f = g.fogo; const o = { }; g.scene.traverse((m) => { if (!m.isInstancedMesh || !/^flora:/.test(m.name) || !m.parent || !['copa', 'tronco'].includes(m.userData.tipo)) return; const A = m.instanceMatrix.array; for (let i = 0; i < m.instanceMatrix.count; i++) if (Math.hypot(A[i * 16 + 12] - a.x, A[i * 16 + 14] - a.z) < .1) { const s = Math.hypot(A[i * 16 + 4], A[i * 16 + 5], A[i * 16 + 6]); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; o[m.userData.tipo] = [+(b.min.y * s).toFixed(2), +(b.max.y * s).toFixed(2)]; } }); const i = f.indice({ x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }); return { ...o, resta: +f.resta.arvore[i].toFixed(2), estado: f.estado({ x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }) }; }, a);
console.log('alturas acima do pé [de, até] m. antes', JSON.stringify(await medir()));
await j.ev((a) => { const g = window.__GALAPAGO__, f = g.fogo; f.acender({ x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }); }, a);
for (const t of [8, 8, 6]) { await j.jogar(t * 1000, 100); console.log('ardendo', JSON.stringify(await medir())); }
await j.jogar(20000, 200);
const pixels = async () => { const b = (await j.page.screenshot({ type: 'png' })).toString('base64'); return b; };
await j.ev(() => { window.__caca.desenho = true; }); await j.passar(33);
await j.ev(() => { window.__GALAPAGO__.scene.getObjectByName('fogo:chao').material.opacity = .82; }); await j.passar(0.1, 0.1); const com = await pixels();
await j.ev(() => { window.__GALAPAGO__.scene.getObjectByName('fogo:chao').material.opacity = 0; }); await j.passar(0.1, 0.1); const sem = await pixels();
await j.ev(() => { window.__GALAPAGO__.scene.getObjectByName('fogo:chao').material.opacity = 0; }); await j.passar(0.1, 0.1); const sem2 = await pixels();
const dif = (x, y) => j.ev(async ([x, y]) => { const le = async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const k = c.getContext('2d'); k.drawImage(i, 0, 0); return k.getImageData(0, 0, c.width, c.height).data; }; const A = await le(x), B = await le(y); let n = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 30) n++; return n; }, [x, y]);
await j.ev(() => { const m = window.__GALAPAGO__.scene.getObjectByName('fogo:chao').material; m.opacity = .82; m.depthTest = false; }); await j.passar(0.1, 0.1); const livre = await pixels();
console.log('chão queimado:', await j.ev(() => ({ quadrados: window.__GALAPAGO__.scene.getObjectByName('fogo:chao').count })), 'pixels que ele muda', await dif(com, sem), 'se nada o cobrisse', await dif(livre, sem), 'ruído', await dif(sem, sem2));
(await import('node:fs')).writeFileSync(new URL('./chao.png', import.meta.url), Buffer.from(com, 'base64'));
console.log(j.erros); await j.fechar(); process.exit(0);
