// Inimigo marcado (anel vermelho) e troca de janela: o anel salta 16 m por um quadro?
import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42), dirx = +(process.argv[3] ?? 1), dirz = +(process.argv[4] ?? 0);
const j = await comecar({ semente: sem, pref: { 'galapago-sobrevivencia': '1' } });
const r = await j.ev(async ([dx, dz]) => {
  const w = window.__jan, g = window.__GALAPAGO__;
  await w.andar(30, 16.67, 5);
  document.getElementById('chamarHerbivoro').click();
  await w.andar(10, 16.67, 5);
  let k = 0;
  const cada = [];
  while (w.trocas.length < 2 && k++ < 12) {
    if (g.corpo.marcaId === '') { document.getElementById('chamarHerbivoro').click(); await w.andar(3, 16.67, 5); g.corpo.marcar('reativo:2'); }
    w.ir(dx, dz, 22);
    let ant = null;
    await w.andar(150, 1000 / 60, 4, (s) => { cada.push(s); return !s.rota; });
  }
  const i = [];
  cada.forEach((s, n) => { if (n && (s.o[0] !== cada[n - 1].o[0] || s.o[1] !== cada[n - 1].o[1])) i.push([-1, 0, 1, 2].map((d) => cada[n + d] && ({ q: d, janela: cada[n + d].o, marcaId: cada[n + d].marcaId, anel: cada[n + d].marca }))); });
  return { i, saltos: w.saltos };
}, [dirx, dirz]);
console.log(JSON.stringify(r, null, 1)); console.log(j.erros); await j.fechar(); process.exit(0);
