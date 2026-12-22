// Parada, sem tocar em nada, anoitece (e amanhece): os bichos somem/nascem de um quadro para o outro na frente da câmera?
import { jogo } from './apoio.mjs';
for (const semente of (process.argv[2] ?? '42,7').split(',').map(Number)) {
  const j = await jogo({ semente });
  await j.passar(2000);
  for (const [nome, h0] of [['anoitecer', 17.6], ['amanhecer', 5.2]]) {
    await j.ev((h) => { const t = __GALAPAGO__.tempo, e = t.estado(); t.pularPara({ estacao: 0, diaDaEstacao: 12, hora: h }); }, h0);
    await j.passar(6000, 33);
    const r = await j.ev(async () => {
      const g = __GALAPAGO__, c = __caca, y = g.rig.focus.y, p0 = F.pos(); const ev = [];
      const foto = () => { const m = new Map(); for (const [id, b] of F.bichos) m.set(id, { esp: b.esp, x: b.x, z: b.z, e: b.estado, a: b.alfa, v: b.estado !== 'escondido' && b.alfa > 0.9 && F.tela(b.x, y, b.z) }); for (const [id, b] of F.seres) m.set(id, { esp: b.esp, x: b.x, z: b.z, e: b.estado, a: b.alfa, v: b.toca < 1 && b.alfa > 0.9 && F.tela(b.x, y, b.z) }); return m; };
      let a = foto(), q = 0; const n0 = [...a.values()].filter((b) => b.v).length;
      for (let k = 0; k < 30 * 34; k++) { c.quadro(33.3); if (k % 10 === 0) await new Promise((r) => setTimeout(r, 0)); const b = foto(); const h = +g.tempo.estado().hora.toFixed(2);
        for (const [id, s] of a) if (s.v && !b.has(id)) ev.push([h, 'SUMIU', s.esp, +Math.hypot(s.x - p0.x, s.z - p0.z).toFixed(1)]);
        for (const [id, s] of b) if (s.v && !a.has(id)) ev.push([h, 'NASCEU', s.esp, +Math.hypot(s.x - p0.x, s.z - p0.z).toFixed(1)]);
        a = b; }
      const p = F.pos(); return { visiveisAntes: n0, visiveisDepois: [...a.values()].filter((b) => b.v).length, andou: +Math.hypot(p.x - p0.x, p.z - p0.z).toFixed(2), horaFim: g.tempo.estado().hora.toFixed(2), ev };
    });
    console.log(`semente ${semente} ${nome}: na tela antes ${r.visiveisAntes}, depois ${r.visiveisDepois}, ela andou ${r.andou} m, até ${r.horaFim} h; de um quadro (33 ms) para o outro:`, r.ev.map((e) => e.join(' ')).join(' | '));
  }
  console.log(j.erros); await j.fechar();
}
process.exit(0);
