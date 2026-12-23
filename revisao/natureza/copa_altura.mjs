// ALVO=<cópia>: r4_fogo_raio-2 com a altura da instância na conta (a prova velha só lê escala × malha): tília (162,4; -98,4) da semente 42.
const { abrir } = await import(`${process.env.ALVO}/caca/relevo_fogo/servir.mjs`);
const j = await abrir({ semente: 42, largura: 200, altura: 300 });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 11 }); g.clima.forcar('limpo'); });
const a = { x: 162.42137517216617, z: -98.37901999985334 }; await j.por(a.x + 1.5, a.z + 5); await j.jogar(500, 100);
const medir = () => j.ev((a) => { const g = window.__GALAPAGO__, f = g.fogo, o = {}; let pe = 0; g.scene.traverse((m) => { if (!m.isInstancedMesh || !/^flora:/.test(m.name) || !m.parent || !['copa', 'tronco'].includes(m.userData.tipo)) return; const A = m.instanceMatrix.array; for (let i = 0; i < m.instanceMatrix.count; i++) if (Math.hypot(A[i * 16 + 12] - a.x, A[i * 16 + 14] - a.z) < .1) { const s = Math.hypot(A[i * 16 + 4], A[i * 16 + 5], A[i * 16 + 6]); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, y = A[i * 16 + 13]; if (m.userData.tipo === 'tronco') pe = y; o[m.userData.tipo] = [b.min.y * s + y, b.max.y * s + y]; } }); for (const k in o) o[k] = o[k].map((v) => +(v - pe).toFixed(2)); const c = { x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }; return JSON.stringify({ ...o, resta: +f.resta.arvore[f.indice(c)].toFixed(2), estado: f.estado(c) }); }, a);
console.log('antes', await medir()); await j.ev((a) => { const f = window.__GALAPAGO__.fogo; f.acender({ x: Math.floor(a.x) - f.origem[0], y: Math.floor(a.z) - f.origem[1] }); }, a);
for (const t of [8, 8, 6]) { await j.jogar(t * 1000, 100); console.log('ardendo', await medir()); }
console.log(j.erros); await j.fechar(); process.exit(0);
