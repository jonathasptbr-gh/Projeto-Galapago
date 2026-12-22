// AGUA_CORPO: o rastro do nado conforme o ritmo da tela. Esperado: o mesmo número de ondas em 60, 90 e 120 Hz.
import { abrir } from './abrir.mjs';
let mau = 0;
for (const sem of (process.argv[2] ?? '42').split(',').map(Number)) {
  const j = await abrir({ semente: sem }); await j.passar(300);
  for (const id of (process.argv[3] ?? 'testeNadaLago').split(',')) { let base = null; for (const [nome, seq] of [['60 Hz', [1000 / 60]], ['60 Hz com jitter ±1 ms', [15.7, 17.6, 16.7]], ['90 Hz', [1000 / 90]], ['120 Hz', [1000 / 120]]]) {
    const r = await j.ev(async ([id, seq]) => {
      const g = window.__GALAPAGO__, c = g.corpo, q = window.__caca.quadro; c.cancelarRota();
      for (let k = 0; k < 40; k++) q(100); // apaga o rastro velho
      document.getElementById(id).click(); const rot = document.getElementById(id).textContent;
      const vistos = new Set(), vis = []; let t = 0, k = 0, andou = 0, a = null, forca=0;
      while (t < 6000 && (c.emRota() || t < 200)) { const dt = seq[k++ % seq.length]; q(dt); t += dt; const o = g.origem, p = { x: c.pos.x / 32 + o.x, z: c.pos.y / 32 + o.y }; if (a) { const d = Math.hypot(p.x - a.x, p.z - a.z); if (d < 1) andou += d; } a = p;
        const ep = g.rastroAgua().epicentros.filter((e) => e.tipo === 'passo'); for (const e of ep) {const h=e.x.toFixed(4) + e.z.toFixed(4) + e.t0.toFixed(4); if(!vistos.has(h)){vistos.add(h);forca+=Math.hypot(e.dx,e.dz);}} vis.push(ep.length); if (k % 32 === 0) await new Promise((r) => setTimeout(r, 0)); }
      return { rot, ondas: vistos.size, naTela: Math.max(...vis), andou: +andou.toFixed(2), s: +(t / 1000).toFixed(2), vMedia: +(forca/Math.max(1,vistos.size)).toFixed(2), prof: +g.profundidadeAgua(a.x, a.z).toFixed(2) };
    }, [id, seq]);
    base ??= r; if (base.ondas > 4 && r.ondas < base.ondas * 0.5) mau++;
    console.log(sem, id, nome.padEnd(24), JSON.stringify(r)); } }
  await j.fechar();
}
console.log(mau ? `DEFEITO: ${mau} ritmo(s) com menos da metade das ondas de 60 Hz` : 'ok'); process.exit(mau ? 1 : 0);
