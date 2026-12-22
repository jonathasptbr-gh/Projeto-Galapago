// JAN-2 por dedo: chama o caçador, MARCA com um toque, foge por traços desenhados; anel por quadro. Outra semente e rumo.
import { comecar } from './apoio.mjs';
const [sem, ux, uz] = [process.argv[2] ?? 7, process.argv[3] ?? 0, process.argv[4] ?? -1].map(Number);
const j = await comecar({ semente: sem });
await j.andar(20);
const id = 'reativo:2'; let trocas = 0, normal = 0;
for (let r = 0; r < 14 && trocas < 3; r++) {
  let m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId);
  if (m !== id) {
    await j.ev(() => document.getElementById('chamarHerbivoro').click()); await j.andar(6);
    const t = await j.ev((id) => { const k = window.__k, b = k.bicho(id); return b && k.virar(b.x, b.z); }, id);
    if (t) { const b = await j.ev((id) => { const k = window.__k, b = k.bicho(id); return b && k.tela(b.x, b.z); }, id); if (b) await j.tocar(b[0], b[1]); await j.andar(24); }
    m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId);
    console.log('toque no bicho em', t?.map(Math.round), '-> marca', m);
  }
  await j.ev(([ux, uz]) => { const k = window.__k, e = k.eu(); k.virar(e.x + ux * 6, e.z + uz * 6); }, [ux, uz]);
  await j.arrastar(180, 540, 330); await j.soltar();
  const s = await j.andar(130, 4);
  for (let i = 1; i < s.length - 1; i++) {
    const [a, b, c] = [s[i - 1], s[i], s[i + 1]]; if (!a.anel || !b.anel || a.marca !== b.marca) continue;
    const d = (p, q) => +Math.hypot(p.anel.x - q.anel.x, p.anel.z - q.anel.z).toFixed(3);
    if (a.o.join() !== b.o.join()) { trocas++; console.log('TROCA', a.o, '->', b.o, 'anel anda', d(a, b), 'm e volta', c.anel && d(b, c), '(esperado <0,2) tela', a.anel.tela, b.anel.tela, c.anel?.tela); }
    else if (s[i - 1] && !(i > 1 && s[i - 2].o.join() !== a.o.join())) normal = Math.max(normal, d(a, b));
  }
}
console.log('maior passo do anel sem troca', normal, j.erros); process.exit(0);
