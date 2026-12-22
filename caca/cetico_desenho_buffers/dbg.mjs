import { abrir, instalar } from './comum.mjs';
const j = await abrir({ semente: 11 }); await instalar(j);
console.log(JSON.stringify(await j.ev(async () => { const g = window.__GALAPAGO__, c = window.__caca, out = [];
  g.tempo.pularPara({ estacao: 2, diaDaEstacao: 2, hora: 10 }); await c.passar(300, 33);
  const a = g.arvoresFruto(60)[2]; K.por(a, 3); await c.passar(1000, 33);
  const cel = () => { const f = g.fogo; return f.indice({ x: Math.floor(a.x - f.origem[0]), y: Math.floor(a.z - f.origem[1]) }); };
  const f0 = g.fogo, ac = f0.acender; f0.acender = function (c, amb, ag) { const i = this.indice(c); const r = ac.call(this, c, amb, ag); out.push(['ACENDER', c, r, this.combustivel(i), this.umidade(i, amb, ag), amb, this.calor[i]]); return r; };
  g.corpo.impactos.push({ x: (a.x-g.origem.x)*32, y: (a.z-g.origem.y)*32 });
  out.push([g.origem, g.fogo.origem, a, g.corpo.pos, g.mundo.celulaDe({ x: (a.x-g.origem.x)*32, y: (a.z-g.origem.y)*32 }), cel(), g.fogo.largura]);
  for (let k = 0; k < 8; k++) { c.quadro(16.7); out.push([g.corpo.impactos.length, g.fogo.calor[cel()], g.fogo.resta.arvore[cel()], g.fogo.calor.reduce((s, v) => s + (v > 0), 0)]); }
  for (let k = 0; k < 5; k++) { await c.passar(3000, 50); out.push([g.fogo.calor[cel()], g.fogo.resta.arvore[cel()], K.copa(a), g.fogo.calor.reduce((s, v) => s + (v > 0), 0)]); }
  return out; })), j.erros);
await j.fechar(); process.exit(0);
