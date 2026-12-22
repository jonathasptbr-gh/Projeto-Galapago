// O fruto derrubado some do ar? Esbarra correndo numa árvore de fruto no outono (calendário real)
// e conta, na malha desenhada, os frutos daquela árvore (galho e chão) quadro a quadro.
import { abrir } from './servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42) });
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, c = window.__caca, out = [];
  const PX = 32;
  g.tempo.pularPara({ estacao: 2, diaDaEstacao: 2, hora: 10 });
  await c.passar(300, 16.7);
  const arvs = g.arvoresFruto(80);
  const camadas = () => { const l = []; g.scene.traverse((o) => { if (o.userData?.tipo === 'fruto' && o.isInstancedMesh) l.push(o); }); return l; };
  const daArvore = (a) => { // frutos desenhados da árvore: galho (w>0) pela base e chão perto
    let galho = 0, chao = 0;
    for (const m of camadas()) {
      const b = m.geometry.getAttribute('aBase').array, e = m.matrixWorld.elements, M = m.instanceMatrix.array;
      for (let i = 0; i < m.count; i++) {
        const bx = b[i*4] + e[12], bz = b[i*4+2] + e[14];
        if (Math.hypot(bx - a.x, bz - a.z) > 0.1) continue;
        if (b[i*4+3] > 0) galho++; else chao++;
      }
    }
    return { galho, chao };
  };
  out.push({ arvores: arvs.length });
  let feitas = 0;
  for (const a of arvs) {
    if (feitas >= 4) break;
    // teleporte ao lado e corrida contra ela
    for (const [dx, dz] of [[4,0],[-4,0],[0,4],[0,-4]]) {
      g.corpo.cancelarRota(); 
      g.corpo.pos = { x: (a.x + dx - g.origem.x) * PX, y: (a.z + dz - g.origem.y) * PX };
      g.corpo.vel && (g.corpo.vel = { x: 0, y: 0 });
      await c.passar(3000, 16.7); // deixa a câmera chegar
      const ar = g.frutos().balancos;
      const antes = daArvore(a);
      if (antes.galho + antes.chao === 0) break;
      const p0 = g.corpo.pos, alvo = { x: (a.x - g.origem.x) * PX, y: (a.z - g.origem.y) * PX };
      const pts = []; for (let i = 1; i <= 20; i++) pts.push({ x: p0.x + (alvo.x - p0.x) * i / 14, y: p0.y + (alvo.y - p0.y) * i / 14 });
      g.corpo.comandar({ acao: 'mover', pontos: pts }, g.mundo, []);
      g.corpo.comandar({ acao: 'segurar' }, g.mundo, []);
      let bateu = false; const cai0 = g.frutos().caidos;
      for (let k = 0; k < 240 && !bateu; k++) { c.quadro(16.7); if (g.frutos().balancos > ar) bateu = true; }
      if (!bateu) continue;
      const cairam = g.frutos().caidos - cai0;
      const serie = [];
      serie.push(['0s', daArvore(a)]);
      for (const s of [0.1, 0.3, 1, 3, 10, 20, 40]) { await c.passar((s - (serie.at(-1)[2] ?? 0)) * 1000, 33.4); serie.push([s + 's', daArvore(a), s]); }
      out.push({ arvore: a.chave, antes, cairam, serie: serie.map(([n, v]) => `${n}: galho ${v.galho} chao ${v.chao}`) });
      feitas++;
      break;
    }
  }
  return out;
});
console.log(JSON.stringify(r, null, 1), j.erros);
await j.fechar(); process.exit(0);
