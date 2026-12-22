// Fome zerada e um fruto que ela desistiu de alcançar: parada, quantos traços REAIS para longe dele ela obedece?
import { abrir, traco } from '../cetico_vida/ap.mjs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63);
const j = await abrir({ semente: sem, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev((d) => { const g = window.__GALAPAGO__; g.tempo.segundos = d * 86400 + 9 * 3600; window.S = () => { const r = JSON.parse(g.registro()); return r.sobrevivencia ?? r.jogo.sobrevivencia; }; window.sm = 1; }, dia); await j.passar(500);
let achou = 0, vistos = 0;
while (Date.now() - T0 < 130000 && achou < 2) {
  const r = await j.ev(async (T) => {
    const g = window.__GALAPAGO__, px = g.mundo.celulaPx, S = window.S, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647, b = (i) => document.getElementById(i).click();
    let n = 0;
    while (Date.now() < T) {
      const c = { x: 60 + Math.floor(rnd() * 72), y: 60 + Math.floor(rnd() * 72) };
      if (!g.mundo.andavel(c, 'superficie')) continue;
      g.corpo.cancelarRota(); g.corpo.pos = g.mundo.centro(c); b('reporNecessidades'); b('baixarFomeSono');
      await window.__caca.passar(1200, 50); let e = S(); if (!e.instintoAlvo) continue; n++;
      const ant = JSON.stringify(e.comeu); let quieta = 0;
      for (let t = 0; t < 14; t++) { await window.__caca.passar(1000, 50); e = S(); if (JSON.stringify(e.comeu) !== ant || e.relatorio) break; quieta = e.ida || !e.instintoAlvo ? 0 : quieta + 1; if (quieta >= 2) { const p = [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px]; return { n, p, alvo: e.instintoAlvo, d: Math.hypot(p[0] - e.instintoAlvo.x, p[1] - e.instintoAlvo.z), yaw: g.rig.yaw }; } }
    }
    return { n };
  }, T0 + 130000);
  vistos += r.n; if (!r.p) break; achou++;
  console.log('desistiu de', r.alvo, 'a', r.d.toFixed(2), 'm, parada em', r.p.map((v) => v.toFixed(1)));
  // direção de tela para longe do fruto
  const dir = await j.ev(([p, a]) => { const g = window.__GALAPAGO__, c = g.rig.camera, v = g.world.wolf.root.position, f = (x, z) => { const q = v.clone(); q.x = x; q.z = z; q.project(c); return [(q.x + 1) * innerWidth / 2, (1 - q.y) * innerHeight / 2]; }; const L = Math.hypot(p[0] - a.x, p[1] - a.z), A = f(p[0], p[1]), B = f(p[0] + (p[0] - a.x) / L * 3, p[1] + (p[1] - a.z) / L * 3); return { A, B }; }, [r.p, r.alvo]);
  const l = Math.hypot(dir.B[0] - dir.A[0], dir.B[1] - dir.A[1]), ux = (dir.B[0] - dir.A[0]) / l * 80, uy = (dir.B[1] - dir.A[1]) / l * 80;
  let ok = 0; const N = 6, log = [];
  for (let k = 0; k < N; k++) {
    await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); });
    await j.toque('touchStart', [[dir.A[0], dir.A[1] + 30, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[dir.A[0] + ux * q / 6, dir.A[1] + 30 + uy * q / 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(100);
    const e = await j.ev(() => ({ rota: window.__GALAPAGO__.corpo.emRota(), aviso: document.getElementById('avisoNec').textContent, ida: !!window.S().ida, ins: window.S().instinto })); log.push(`${e.rota ? 'obedeceu' : 'ignorou'}:${e.aviso}`); if (e.rota) ok++;
    if (k === 0) log.push('força ' + e.ins);
  }
  console.log('  traços para longe', N, 'obedecidos', ok, '|', log.join(' ; '));
}
console.log('lugares com comida à vista', vistos, '| desistiu em', achou, '| erros', j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
