import { abrir, fim } from './base.mjs';
import { writeFileSync } from 'node:fs';
for (const sob of ['1', '0']) { const j = await abrir({ semente: 5, query: 'x=128&z=48', desenho: true, largura: 360, altura: 360, pref: { 'galapago-sobrevivencia': sob, 'galapago-qualidade': 'baixa' } });
  await j.ev(async () => { T.por(168.5, 96.5); for (let k = 0; k < 6; k++) { __caca.desenho = k === 5; __caca.quadro(50); await new Promise((r) => setTimeout(r, 20)); } });
  console.log(await j.ev(() => JSON.stringify([T.m(), __GALAPAGO__.rig.focus])));
  await j.ev(() => { __caca.desenho = true; __GALAPAGO__.rig.height = 6; for (let k = 0; k < 2; k++) __caca.quadro(50); });
  await j.page.screenshot({ path: new URL(`./foto_${sob === '1' ? 'bola' : 'adulto'}.png`, import.meta.url).pathname, timeout: 100000 }); await j.fechar(); }
process.exit(0);
