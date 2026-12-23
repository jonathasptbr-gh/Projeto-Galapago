// Dois golpes em 0,3 s (os dois caçadores; o segundo ataque adiantado à mão). Esperado: o segundo não tira vida (invencível por 0,8 s).
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: 7 }); await j.passar(500);
console.log(await j.ev(() => { const g = __GALAPAGO__, c = __caca, L = []; let n = 0; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); if (e.includes('levou:golpe')) n++; return e; };
  F.clic('chamarCarnivoro'); F.clic('chamarHerbivoro'); c.quadro(16); const p = F.pos(); const z = (t) => ({ tipo: 'mordida', linha: false, x0: p.x, z0: p.z, x1: p.x, z1: p.z, raio: 2, t, prep: 0.8, emboscada: false, dano: 0.2, empurra: 0.5 });
  F.c.carnivoro.ataque = z(0.7); F.c.herbivoro.ataque = z(0.4); let v = 1; for (let k = 0; k < 40; k++) { const inv = g.corpo.invencivel(); c.quadro(16); const q = JSON.parse(g.registro()).sobrevivencia.vida; if (v - q > 0.02) L.push({ t: +(k * .016).toFixed(2), perdeu: +(v - q).toFixed(2), jaInvencivel: inv, empurroes: n }); v = q; } return L; }));
await j.fechar(); process.exit(0);
