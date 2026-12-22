// Fome ZERADA e um fruto à vista que ela já desistiu de alcançar: o jogador consegue tirá-la dali?
import { abrir, instalar } from './ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = 125000;
const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
await instalar(j); await j.ev((d) => { window.__GALAPAGO__.tempo.segundos = d * 86400 + 9 * 3600; window.sm = 1;
  window.zera = () => { const b = document.getElementById('zerarTrecho'); while (!b.textContent.includes('FOME')) b.click(); document.getElementById('reporNecessidades').click(); b.click(); }; }, dia); await j.passar(500);
let vistos = 0, casos = 0;
while (Date.now() - T0 < LIM && casos < 2) {
  const r = await j.ev(async (T) => { const g = window.__GALAPAGO__, S = window.S, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647; let n = 0;
    while (Date.now() < T) { const c = { x: 60 + Math.floor(rnd() * 72), y: 60 + Math.floor(rnd() * 72) }; if (!g.mundo.andavel(c, 'superficie')) continue;
      g.corpo.cancelarRota(); g.corpo.pos = g.mundo.centro(c); window.zera(); await window.__caca.passar(900, 50); let e = S(); if (!e.instintoAlvo) continue; n++;
      const ant = JSON.stringify(e.comeu); let quieta = 0;
      for (let t = 0; t < 16; t++) { await window.__caca.passar(1000, 50); e = S(); if (JSON.stringify(e.comeu) !== ant || e.morta || e.relatorio) break; quieta = e.ida || !e.instintoAlvo ? 0 : quieta + 1; if (quieta >= 2) { const p = window.P(); return { n, p, alvo: e.instintoAlvo, d: Math.hypot(p[0] - e.instintoAlvo.x, p[1] - e.instintoAlvo.z) }; } } }
    return { n }; }, T0 + LIM);
  vistos += r.n; if (!r.p) break; casos++;
  console.log(`caso ${casos}: desistiu de ${r.alvo.especie}, a ${r.d.toFixed(1)} m; fome 0`);
  const log = [];
  for (const graus of [180, 180, 180, 150, 210, 120, 240, 90]) {
    const e0 = await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); return { p: window.P(), a: window.S().instintoAlvo, v: window.S().vida }; }); if (!e0.a) { log.push('sem alvo'); break; }
    const d = await j.ev(([p, a, gr]) => { const A = window.tela(p[0], p[1]), t = Math.atan2(a.z - p[1], a.x - p[0]) + gr * Math.PI / 180, B = window.tela(p[0] + 3 * Math.cos(t), p[1] + 3 * Math.sin(t)); return { A, B }; }, [e0.p, e0.a, graus]);
    const l = Math.hypot(d.B[0] - d.A[0], d.B[1] - d.A[1]), ux = (d.B[0] - d.A[0]) / l * 80, uy = (d.B[1] - d.A[1]) / l * 80;
    await j.toque('touchStart', [[120, 280, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[120 + ux * q / 6, 280 + uy * q / 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(1500);
    const e1 = await j.ev(() => ({ p: window.P(), av: window.aviso(), v: window.S().vida })); log.push(`${graus}°: andou ${Math.hypot(e1.p[0] - e0.p[0], e1.p[1] - e0.p[1]).toFixed(1)} m "${e1.av}" vida ${e1.v}`);
  }
  console.log('  traço relativo à comida | ESPERADO: obedece, pois já desistiu desse fruto\n   ', log.join('\n    '));
}
console.log('lugares com comida à vista', vistos, 'casos', casos, j.erros.slice(0, 1)); await j.fechar(); process.exit(0);
