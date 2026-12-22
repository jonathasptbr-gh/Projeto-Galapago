// BAT-1 no jogo: caçador de verdade, dedo de verdade. args: semente especie(carnivoro|herbivoro) solta(1 = controle, solta o dedo depois do traço)
import { comecar } from './apoio.mjs';
const [sem = 7, esp = 'carnivoro', solta = 0] = [process.argv[2], process.argv[3], +(process.argv[4] ?? 0)];
const id = esp === 'carnivoro' ? 'reativo:1' : 'reativo:2';
const j = await comecar({ semente: +(sem ?? 7) });
await j.andar(20);
await j.ev((b) => document.getElementById(b).click(), esp === 'carnivoro' ? 'chamarCarnivoro' : 'chamarHerbivoro');
for (let r = 0; r < 4; r++) {
  // espera ele chegar a 2,5-6 m
  let perto = false;
  for (let i = 0; i < 30 && !perto; i++) perto = await j.ev(async (id) => { const k = window.__k; await k.andar(10, 0); const b = k.bicho(id), e = k.eu(); if (!b) return false; const d = Math.hypot(b.x - e.x, b.z - e.z); return d > 1.5 && d < 7; }, id);
  if (!perto) { console.log('longe', await j.ev((id) => { const k = window.__k; return [k.bicho(id), k.eu()]; }, id)); await j.ev((b) => document.getElementById(b).click(), esp === 'carnivoro' ? 'chamarCarnivoro' : 'chamarHerbivoro'); continue; }
  const b = await j.ev((id) => { const k = window.__k, b = k.bicho(id); const e = k.eu(); return { b, e, t: k.virar(b.x, b.z), ue: k.tela(e.x, e.z) }; }, id);
  const n0 = await j.ev(() => window.__k.ev.length);
  await j.arrastar(180, 520, 330);
  const f = await j.ev(() => { const g = window.__GALAPAGO__, t = g.corpo.traco.at(-1); return t && { x: g.origem.x + t.x / 32, z: g.origem.y + t.y / 32 }; });
  if (solta) await j.soltar();
  const s = await j.ev(async ([n0, id]) => { const k = window.__k; const c = []; await k.andar(150, 2, () => { const b = k.bicho(id), e = k.eu(); c.push(b ? +Math.hypot(b.x - e.x, b.z - e.z).toFixed(2) : null); return false; });
    return { bat: k.ev.slice(n0).filter((e) => e[1].startsWith('batida:')).map((e) => e.join(' ')), dist: c.filter((_, i) => i % 15 === 0), vivo: !!k.bicho(id) }; }, [n0, id]);
  if (!solta) await j.soltar();
  console.log(`rodada ${r} dedo ${solta ? 'SOLTO (controle)' : 'NA TELA'}: alvo a ${Math.hypot(b.b.x - b.e.x, b.b.z - b.e.z).toFixed(1)} m, traço até ${f ? Math.hypot(f.x - b.e.x, f.z - b.e.z).toFixed(1) : '?'} m; BATIDAS ${s.bat.length} (esperado <=1)`, JSON.stringify(s));
  await j.andar(30, 0);
}
console.log(j.erros); process.exit(0);
