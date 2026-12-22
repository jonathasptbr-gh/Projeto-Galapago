import { abrir } from './servir.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
j.page.on('console', (m) => { const t = m.text(); if (/RELEVO|REFEITO/.test(t)) console.log('  log', t.slice(0, 200)); });
console.log(await j.ev(() => {
  const g = window.__GALAPAGO__;
  const f = {}; g.scene.traverse((o) => { if (/^flora:|^frutos$|^cogumelos$/.test(o.name)) f[o.userData.tipo] = (f[o.userData.tipo] ?? 0) + o.count; });
  return { origem: g.origem, pos: g.corpo.pos, tempo: g.tempo.estado(), arv: g.vegetacao.arvores.length, a0: g.vegetacao.arvores[0], f, frutas: g.arvoresFruto(80).length, clima: Object.keys(g.clima) , proto: Object.getOwnPropertyNames(Object.getPrototypeOf(g.tempo)).join()};
}));
console.log(j.erros); await j.fechar(); process.exit(0);
