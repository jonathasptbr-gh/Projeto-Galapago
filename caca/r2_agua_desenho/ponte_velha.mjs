// A marca de ponte do colisor é feita na troca de janela e não acompanha a cheia que baixa.
// Trechos: tronco de terra firme (semente 7), traço ao longo dele. CONTROLE: a troca foi no seco. PROVA: a troca foi na cheia e a água baixou depois.
import { comecar } from '../cetico_janela/apoio.mjs';
const T = { ini: [-56.5, -189.8], fim: [-60.3, -186.3] };
for (const cheia of [process.argv[2] === "cheia"]) {
  const j = await comecar({ semente: 7, pref: {} });
  await j.andar(20);
  const r = await j.ev(async ([T, cheia]) => {
    const g = window.__GALAPAGO__, k = window.__k, out = [];
    const L = Math.hypot(T.fim[0] - T.ini[0], T.fim[1] - T.ini[1]), d = [(T.fim[0] - T.ini[0]) / L, (T.fim[1] - T.ini[1]) / L];
    const c = [(T.ini[0] + T.fim[0]) / 2, (T.ini[1] + T.fim[1]) / 2];
    out.push(['origem', k.st().o.join(), 'eu', k.eu().x | 0, k.eu().z | 0]);
    k.por(c[0] + 3, c[1] + 3); await k.andar(120, 14);
    const o1 = k.st().o.join();
    if (cheia) g.simularChuva(0.95, 240);
    const i = () => { const o = g.origem; return +g.agua.agua[Math.floor(c[1] - o.y) * g.agua.largura + Math.floor(c[0] - o.x)].toFixed(3); };
    out.push(['água no tronco', i()]);
    // troca de janela: vai 26 u para longe e volta
    k.por(c[0] + 36, c[1] + 3); await k.andar(200, 16); const o2 = k.st().o.join(); k.por(c[0] + 3, c[1] + 3); await k.andar(150, 14); const o3 = k.st().o.join();
    out.push(['janelas', o1, o2, o3, 'água', i()]);
    if (cheia) g.simularChuva(0, 420);
    out.push(['depois da vazante: água', i(), 'cheia', g.agua.cheia]);
    const o = g.origem, P = (s) => ({ x: (T.ini[0] + d[0] * s - o.x) * 32, y: (T.ini[1] + d[1] * s - o.y) * 32 });
    k.ev.length = 0; k.por(T.ini[0] - d[0] * 2, T.ini[1] - d[1] * 2); await k.andar(5, 2);
    const pts = []; for (let s = -2; s <= L + 2; s += .3) pts.push(P(s));
    g.corpo.comandar({ acao: 'mover', alvo: pts.at(-1), pontos: pts }, g.mundo, g.alvos);
    let dentro = 0, menor = 9; const tr = [];
    for (let q = 0; q < 420; q++) { await k.andar(1, 1); const e = k.eu(), px = e.x - T.ini[0], pz = e.z - T.ini[1], s = px * d[0] + pz * d[1], lado = Math.abs(px * d[1] - pz * d[0]); const y = g.world.wolf.root.position.y; if (s > .3 && s < L - .3 && lado < .15 && y < .6) { dentro++; } if (s > 0 && s < L) menor = Math.min(menor, lado); if (q % 25 === 0) tr.push([+s.toFixed(2), +lado.toFixed(2), +y.toFixed(2)]); }
    out.push(['s, lado, y do modelo', JSON.stringify(tr)], ['quadros com os pés no chão DENTRO do tronco (lado<0,15 u do eixo, y<0,60; topo do tronco ~0,86). ESPERADO 0. OBTIDO', dentro, 'menor lado', +menor.toFixed(2)], ['eventos', k.ev.map((e) => e.join(' ')).join(', ')]);
    return out;
  }, [T, cheia]);
  console.log(cheia ? '== TROCA NA CHEIA' : '== CONTROLE (troca no seco)'); r.forEach((l) => console.log(...l)); console.log(j.erros.slice(0, 3)); await j.fechar();
}
process.exit(0);
