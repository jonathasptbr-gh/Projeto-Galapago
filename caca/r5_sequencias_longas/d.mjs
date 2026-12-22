import { abrir, save } from './base.mjs';
const j = await abrir({ semente: 42 });
console.log(await j.ev(() => Object.keys(__GALAPAGO__).join(' ')));
console.log(JSON.stringify(await j.ev(() => S())).slice(0, 1500));
let t = Date.now(); await j.passar(5000, 33); console.log('5s em', Date.now() - t);
console.log(await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; const col = c._religado.col; const v = []; g.scene?.traverse?.((o) => { if (o.renderOrder === 6 && o.isMesh) v.push(o.geometry.type); }); return { col: [...col.lista()].length, t: [...new Set(col.lista().map((k) => k.tipo + (k.ponte ? 'P' : '')))], lim: c.limitesContato(), v, puloAuto: c.puloAuto }; }));
await j.fechar(); process.exit(0);
