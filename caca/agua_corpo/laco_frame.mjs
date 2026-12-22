import { abrir } from './abrir.mjs';
const cs = JSON.parse(process.argv[3]);
const j = await abrir({ semente: Number(process.argv[2]) }); await j.passar(300);
const r = await j.ev(([cs, seed]) => {
  const g = window.__GALAPAGO__, c = g.corpo, m = g.mundo, PX = 32, o = g.origem; c.passo(1/60,m,[]);
  const p = { x: (cs.p[0] - o.x) * PX, y: (cs.p[1] - o.y) * PX }, a = cs.ang; let best = null;
  const D0=c._deslizar, L0=c._desvioLeque, A0=c._alvoVisivel; let flag='';
  c._deslizar=function(...x){const r=D0.apply(this,x);flag+=(r?'D':'d')+(this._deslizeLado>0?'+':'-');return r;}; c._desvioLeque=function(...x){flag+='L';return L0.apply(this,x);};
  c._alvoVisivel=function(...x){const r=A0.apply(this,x);flag+=`alvo${(r.s/PX).toFixed(2)}${r.contorno?'C':''} `;return r;};
  for (let q = 0; q < 30; q++) {
  c.cancelarRota(); c._puloT = 0; c._recargas = {}; c.energia = 1; c.pos = { ...p }; c.olhar = { x: Math.cos(a), y: Math.sin(a) };
  const pts = []; for (let i = 0; i <= 32; i++) pts.push({ x: p.x + Math.cos(a) * i * 8, y: p.y + Math.sin(a) * i * 8 });
  c.comandar({ acao: 'mover', pontos: pts }, m, []); let k = 0; const tr = [];
  for (; k < 60 * 14 && c.emRota(); k++) { flag=''; const b={...c.pos}; c.passo(1 / 60, m, []); if (k > 700 && k<724) tr.push([(c.pos.x / PX + o.x).toFixed(3), (c.pos.y / PX + o.y).toFixed(3),'rotaT '+(c.rotaT/PX).toFixed(2),'dir '+(Math.atan2(c._dirSuave.y,c._dirSuave.x)*57.3).toFixed(0),'mov '+(Math.atan2(c.pos.y-b.y,c.pos.x-b.x)*57.3).toFixed(0),flag].join(' ')); }
  if (c.emRota()) { best = best ?? tr; best.n = (best.n ?? 0) + 1; } }
  return { tr: best, n: best?.n };
}, [cs]); console.log('em laço >14 s:', r.n, 'de 30'); console.log(r.tr?.join('\n')); await j.fechar(); process.exit(0);
