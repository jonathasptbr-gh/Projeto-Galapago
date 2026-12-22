// Os dois caçadores em cima dela, parada: golpes que a empurram ('levou:golpe') x perdas de vida. Esperado (guia): na invencibilidade de 0,8 s o golpe não a atinge.
import { jogo } from '../r2_fauna/apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 7) }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, L = []; const d = g.corpo.drenarEventos.bind(g.corpo); let T0 = 0, g1 = 0; g.corpo.drenarEventos = () => { const e = d(); if (e.includes('levou:golpe')) g1++; return e; };
  const p0 = F.pos(); let perdas = 0, noInv = 0;
  for (let n = 0; n < 6; n++) { F.ir(p0.x, p0.z); F.clic('reporNecessidades'); F.clic('chamarCarnivoro'); F.clic('chamarHerbivoro'); c.quadro(16); 
    F.c.carnivoro.fome = 1; F.c.carnivoro.cria = false;
    let v = 1, ult = -9; for (let k = 0; k < 500; k++) { const inv = g.corpo.invencivel(), ga = g1, va = window.__v ?? 1; c.quadro(33); const s = JSON.parse(g.registro()).sobrevivencia; const vida = s.vida; if (va - vida > 0.03) { perdas++; L.push(`t ${n}:${(k * .033).toFixed(1)}s −${(va - vida).toFixed(2)} ${g1 > ga ? 'com empurrão' : 'SEM empurrão (invencível: ' + inv + ')'} `); if (g1 === ga) noInv++; } window.__v = vida; if (s.morta || vida < 0.25) break; if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } window.__v = 1; F.clic('sobrevivencia'); c.quadro(16); F.clic('sobrevivencia'); c.quadro(16); if (g.registro().includes('"morta":true')) break; F.clic('reporNecessidades'); window.__v = JSON.parse(g.registro()).sobrevivencia.vida; }
  return { perdas, noInv, L };
});
console.log(r); console.log(j.erros); await j.fechar(); process.exit(0);
