// Dia NUBLADO (precipitação 0,05): anéis de chuva na água sem pingo nenhum no ar; e o solo que não seca.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42 });
const r = await j.ev(async () => {
  const g = window.__GALAPAGO__, c = window.__caca, L = [];
  const props = g.pipeline.renderer.properties;
  let u = null; g.scene.traverse((o) => { if (o.name === 'pocas_relevo') u = props.get(o.material).uniforms ?? u; });
  if (!u) g.scene.traverse((o) => { if (o.material?.name === 'agua_contorno') u ??= props.get(o.material).uniforms; });
  const sis = []; g.scene.traverse((o) => { if (o.material?.uniforms?.uOpacidade && o.material?.uniforms?.uComprimento) sis.push(o); });
  const ler = (n) => { const e = g.clima.atualizar(g.tempo.estado()); L.push({ caso: n, rotulo: e.rotulo, chuva: +e.chuva.toFixed(3), neve: +e.neve.toFixed(3), 'pingos no ar': sis.some((s) => s.visible), 'uAguaChuva (anéis)': +u.uAguaChuva.value.toFixed(3), encharque: +g.agua.encharque.toFixed(3) }); };
  for (const [n, est, frio, pul] of [['limpo', 'limpo', 0, { estacao: 1, diaDaEstacao: 14, hora: 10 }], ['nublado', 'nublado', 0, { estacao: 1, diaDaEstacao: 14, hora: 10 }], ['neblina', 'neblina', 0, { estacao: 2, diaDaEstacao: 14, hora: 8 }], ['chuva', 'chuva', 0, { estacao: 1, diaDaEstacao: 14, hora: 10 }]]) {
    g.clima.forcar(est, frio); g.tempo.pularPara(pul); await c.passar(6000, 33); ler(n);
  }
  // rampa limpo -> nublado: maior degrau num quadro
  return { L, sis: sis.length };
});
console.table(r.L); console.log('sistemas de pingo', r.sis);
// depois da tempestade, quanto dura a poça: dia limpo x dia nublado
const d = await j.ev(() => { const g = window.__GALAPAGO__, a = g.agua, out = [];
  const conta = () => { let n = 0; for (let i = 0; i < a.agua.length; i++) if (!a.rios.has(i) && a.agua[i] > 0.01) n++; return n; };
  for (const p of [0, 0.05]) { a.encharque = 0; for (let k = 0; k < 5; k++) g.simularChuva(0, 200); g.simularChuva(0.95, 150); const s = [conta()]; let seca = null; for (let t = 20; t <= 800; t += 20) { g.simularChuva(p, 20); const n = conta(); if (t % 100 === 0) s.push(n); if (n === 0 && seca === null) seca = t; } out.push({ 'chuva depois': p, 'celulas com >1cm a cada 100 s': s.join(' '), 'seca tudo em (s)': seca, 'encharque final': a.encharque }); }
  return out; });
console.table(d); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
