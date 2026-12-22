// O caçador nasce à vista? node nascer.mjs [semente] [altura da câmera]. Natural: relógio 1x, ela anda aos poucos; no quadro em que cada caçador aparece, mede distância e se cai dentro da tela.
import { jogo } from '../r2_fauna/apoio.mjs';
const [L, A] = (process.argv[4] ?? '390x844').split('x').map(Number);
const j = await jogo({ semente: Number(process.argv[2] ?? 42), largura: L, altura: A }); await j.passar(500);
const r = await j.ev(async (H) => {
  const g = __GALAPAGO__, c = __caca, out = []; const p0 = F.pos(); if (H) g.rig.setHeight(H);
  const M = {}; for (const o of g.scene.children) if (o.type === 'Group' && o.children.length === 3 && o.children[0].geometry?.type === 'CapsuleGeometry') M[o.children[0].material.color.getHex() === 0x4a3a30 ? 'carnivoro' : 'herbivoro'] = o;
  const HERD = g.scene.children.filter((o) => o.isMesh && o.material?.color?.getHex?.() === 0x806a4e);
  const naTela = (o) => F.tela(o.position.x, o.position.y, o.position.z);
  for (let s = 0; s < 14; s++) {
    F.ir(p0.x + Math.cos(s * 2.4) * (3 + s * 2), p0.z + Math.sin(s * 2.4) * (3 + s * 2)); if (!s) { F.clic('relogioTeste'); F.clic('relogioTeste'); }
    let antes = { carnivoro: M.carnivoro?.visible, herbivoro: M.herbivoro?.visible };
    for (let k = 0; k < 60; k++) { c.quadro(100); if (k % 10 === 0) await new Promise((r) => setTimeout(r, 0));
      for (const e of ['carnivoro', 'herbivoro']) { const m = M[e]; if (m?.visible && !antes[e]) { const p = F.pos(); out.push({ e, dist: +Math.hypot(m.position.x - p.x, m.position.z - p.z).toFixed(1), naTela: naTela(m), manadaNaTela: e === 'herbivoro' ? HERD.filter(naTela).length : undefined }); } antes[e] = m?.visible; } }
    // some com os dois (longe) para nascer outra vez
    F.clic('sobrevivencia'); c.quadro(33); F.clic('sobrevivencia'); 
  }
  return { cam: g.rig.height, achou: Object.keys(M), out };
}, Number(process.argv[3] ?? 0));
console.log(JSON.stringify(r, null, 0)); console.log(j.erros); await j.fechar(); process.exit(0);
