// CLIMA-3/4 no jogo real: flor da grama some num quadro; folha caindo de copa nua.
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42 });
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, c = window.__caca, D = 86400, S = {};
  let folhas; const flores = []; g.scene.traverse((o) => { if (o.name === 'particulas_folhas') folhas = o; if (/flor/i.test(o.name) && o.isInstancedMesh) flores.push(o); });
  const u = folhas.material.uniforms, uf = g.grama.uniforms;
  const gira = () => u.uTempo.value * 1.3 * (1 + u.uVentoForca.value);
  // flor: virada primavera -> verão e nevada da primavera (ano 2, dia 1, 0,7 h)
  S.flor = [];
  for (const [nome, s0, s1] of [['primavera->verão', 140 * D - 40, 140 * D + 40], ['nevada da primavera', (224 + 1) * D + 1000, (224 + 1) * D + 4200]]) {
    g.tempo.segundos = s0; c.quadro(16.7); let a = uf.uFlor.value;
    while (g.tempo.segundos < s1) { c.quadro(16.7); const b = uf.uFlor.value; if (b !== a) S.flor.push({ nome, de: a, para: b, hora: g.tempo.estado().hora.toFixed(2), 'peso da virada da grama': (g.tempo.estado().posicaoEstacao % 1).toFixed(2), neve: g.clima.atualizar(g.tempo.estado()).neve.toFixed(3), 'instâncias de flor na cena': flores.reduce((n, m) => n + m.count, 0) }); a = b; }
  }
  // folha de copa nua: último dia do outono, meio-dia
  g.tempo.segundos = 83.5 * D; for (let k = 0; k < 200; k++) c.quadro(16.7);
  S.nua = { dia: 'outono 28, 12 h', uQuedaT3: g.world.folhagem.uQuedaT3.value, 'folhas no ar (drawRange)': folhas.geometry.drawRange.count, visivel: folhas.visible };
  return S;
});
console.table(r.flor); console.log(r.nua); console.log('ESPERADO: flor em rampa (peso da virada); 0 folha com uQuedaT3=1. erros', j.erros.length);
await j.fechar(); process.exit(0);
