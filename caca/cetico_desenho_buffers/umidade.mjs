import { abrir, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 11) }); await instalar(j);
console.log(JSON.stringify(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, out = {};
  const acOrig = g.fogo.acender; const arvs = g.arvoresFruto(60).slice(0, 12); 
  for (const [e, d] of [[0,18],[1,3],[1,12],[1,20],[2,2],[2,12],[2,18]]) { g.tempo.pularPara({ estacao: e, diaDaEstacao: d, hora: 12 }); await c.passar(400, 33);
    let amb = null; const f = g.fogo, v = f.passo; f.passo = function (dt, a, ag) { amb = a; f.ag = ag; return v.call(this, dt, a, ag); }; await c.passar(70, 33); delete f.passo;
    out[e + '/' + d] = { fr: arvs.map((a) => K.frutos(a)[0]).join(','), um: arvs.map((a) => { const x = Math.floor(a.x - f.origem[0]), y = Math.floor(a.z - f.origem[1]); return +f.umidade(f.indice({ x, y }), amb, f.ag).toFixed(2) + (f.carga.arvore[f.indice({x,y})] > 0 ? 'A' : '-'); }).join(' '), chuva: +amb.chuva?.toFixed?.(2) }; }
  out.lim = g.fogo.cfg.campo.umidade_nao_queima; return out; }), null, 1), j.erros);
await j.fechar(); process.exit(0);
