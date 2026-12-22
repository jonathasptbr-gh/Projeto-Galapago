// B72/B64 incompletos: o pássaro com poleiro numa copa que o fogo queimou segue (ou volta a) pousado lá, no ar.
// Acende a célula da árvore (o mesmo fogo.acender do impacto do tiro), deixa queimar e mede, no jogo:
// a altura do pássaro sobre o chão e a distância dele à malha desenhada mais perto da árvore (tronco e galhos).
// uso: node ave_copa_queimada.mjs [semente] [foto]
import { jogo } from '../r2_fauna/apoio.mjs';
const foto = process.argv[3] === 'foto';
const j = await jogo({ semente: Number(process.argv[2] ?? 42), pref: { 'galapago-sobrevivencia': '0' }, largura: foto ? 300 : 160, altura: foto ? 400 : 240 });
await j.passar(1000, 50);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, p = F.pos(), t0 = Date.now();
  const cel = (t) => ({ x: Math.floor(t.x) - g.fogo.origem[0], y: Math.floor(t.z) - g.fogo.origem[1] });
  const bs = [...F.bichos.values()].filter((b) => b.esp === 'passaro' && b.arvore).map((b) => ({ id: b.id, t: { ...b.arvore }, ac: false, v: null }))
    .sort((a, b) => Math.hypot(a.t.x - p.x, a.t.z - p.z) - Math.hypot(b.t.x - p.x, b.t.z - p.z));
  for (const b of bs) b.ac = g.fogo.acender(cel(b.t), undefined, g.agua);
  const q = (b) => g.fogo.copaQueimada(g.fogo.indice(cel(b.t)));
  const V = g.rig.camera.position.constructor;
  const ateMalha = (s, t) => { // menor distância aos triângulos do tronco (e galhos) da árvore t
    const P = new V(s.x, s.poleiroY, s.z), a = new V(), b = new V(), d = new V(), o = new V(), M = g.rig.camera.matrix.clone(); let m = Infinity, nome = '';
    g.scene.traverse((i) => {
      if (!i.isInstancedMesh || !/tronco/i.test(i.name) || !i.name.startsWith('flora:') || !i.geometry.attributes.position) return;
      for (let k = 0; k < i.count; k++) {
        i.getMatrixAt(k, M); M.premultiply(i.matrixWorld); o.setFromMatrixPosition(M);
        if (Math.hypot(o.x - t.x, o.z - t.z) > 0.2) continue;
        const pos = i.geometry.attributes.position, ix = i.geometry.index, n = ix ? ix.count : pos.count;
        for (let e = 0; e + 2 < n; e += 3) {
          const at = (w, v) => v.fromBufferAttribute(pos, ix ? ix.getX(w) : w).applyMatrix4(M); at(e, a); at(e + 1, b); at(e + 2, d);
          for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) { const x = (a.x * u + b.x * v + d.x * (6 - u - v)) / 6, y = (a.y * u + b.y * v + d.y * (6 - u - v)) / 6, z = (a.z * u + b.z * v + d.z * (6 - u - v)) / 6; const l = Math.hypot(x - P.x, y - P.y, z - P.z); if (l < m) { m = l; nome = i.name; } }
        }
      }
    });
    return [+m.toFixed(2), nome];
  };
  let k = 0;
  for (; k < 2400 && Date.now() - t0 < 60000; k++) {
    c.quadro(50); if (k % 10) continue;
    await new Promise((r) => setTimeout(r, 0));
    for (const b of bs) {
      const s = F.bichos.get(b.id);
      if (!s || !q(b) || s.estado !== 'livre' || s.poleiroY === null || s.trajeto) continue;
      const v = (b.v ??= { desde_s: k / 20, s: 0 }); v.s += 0.5; v.x = s.x; v.z = s.z; v.y = s.poleiroY;
    }
    if (bs.some((b) => b.v?.s >= 20)) break;
  }
  for (const b of bs) { const s = F.bichos.get(b.id); if (b.v && s) { b.v.malhaMaisPerto_m = ateMalha(s, b.t); const a = g.vegetacao.arvores.find((a) => a.x === b.t.x && a.z === b.t.z); b.v.arvore = a?.especieF1 ?? a?.especie; } }
  const alvo = bs.find((b) => b.v); if (alvo) F.ir(alvo.t.x + 2, alvo.t.z + 5);
  return { segundos: k / 20, aves: bs.filter((b) => b.ac).map((b) => ({ id: b.id, copaQueimada: q(b), pousadoNaCopaQueimada: b.v })) };
}).catch((e) => String(e));
console.log('ESPERADO: ninguém pousado na copa que virou carvão. OBTIDO:'); console.log(JSON.stringify(r, null, 1));
if (foto) {
  await j.passar(500, 50);
  await j.ev((a) => { __caca.desenho = true; const g = __GALAPAGO__; for (let k = 0; k < 3; k++) __caca.quadro(16); }, 0);
  const png = await j.ev((a) => { const g = __GALAPAGO__, V = g.rig.camera.position.constructor; __caca.quadro(16); const u = document.querySelector('canvas').toDataURL('image/png'); const v = new V(a.x, a.y, a.z).project(g.rig.camera); return { u, tela: [(v.x + 1) / 2, (1 - v.y) / 2] }; }, r.aves.find((b) => b.pousadoNaCopaQueimada).pousadoNaCopaQueimada);
  (await import('node:fs')).writeFileSync(new URL('./ave_copa_queimada.png', import.meta.url), Buffer.from(png.u.split(',')[1], 'base64')); console.log('ave na tela em', png.tela);
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
