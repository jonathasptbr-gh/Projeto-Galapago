// Prova: andando em neve virgem o terreno alterna 0,65 / 1,00 a cada poucos quadros
// (o carimbo da própria pisada baixa a neve sob ela para menos de 0,5, ou sobe a trilha acima de 0,6).
// ESPERADO: em neve funda, a marcha atrasada e CONSTANTE (0 a 2 trocas no trecho); sem neve, constante.
import { inverno } from './base.mjs';
const j = await inverno();
await j.ev(() => { window.PX = 32; G.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); });
const medir = (alvo) => j.ev(async (alvo) => {
  const g = G; let c = corredor(12);
  if (alvo > 0) {
    g.clima.forcar('chuva', -5); g.tempo.definirVelocidade(40);
    for (let k = 0; k < 90; k++) { await __caca.passar(500, 50); if (g.superficie.amostrar(c.x, c.z).neve > alvo) break; }
  }
  g.clima.forcar('nublado', -5); g.tempo.definirVelocidade(1);
  c = corredor(12, (x, z) => { const a = g.superficie.amostrar(x, z); return a.pegada < .02 && a.neve >= alvo - .03; });
  if (!c) return null;
  por(c.x, c.z); await __caca.passar(400, 1000 / 60);
  const r = ir(c.x, c.z, c.x1, c.z1); const v = [], n = []; let trocas = 0, ant = null;
  for (let k = 0; k < 240; k++) {
    const p0 = { ...g.corpo.pos }, f = g.corpo._fatorTerreno();
    __caca.quadro(1000 / 60); if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
    if (k < 45) continue; if (!g.corpo.emRota()) break;
    v.push(Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / PX * 60); if (ant !== null && f !== ant) trocas++; ant = f;
  }
  const s = [...v].sort((a, b) => a - b);
  return { neve: +g.superficie.amostrar(c.x1, c.z1).neve.toFixed(2), r, quadros: v.length, trocasDeRitmo: trocas, porSegundo: +(trocas / v.length * 60).toFixed(1), vMin: +s[2].toFixed(2), vMed: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), vMax: +s.at(-3).toFixed(2) };
}, alvo);
const L = []; for (const a of [0, 0.3, 0.55, 0.7, 0.97]) L.push({ alvo: a, ...(await medir(a)) });
console.table(L); console.log('erros', j.erros); await j.fechar(); process.exit(0);
