// node foto.mjs x z [saida.png]
import { abrir } from '../jogo.mjs';import { servir } from '../clima_tempo/servidor.mjs';const base = await servir();
const [x, z, nome, larg = 400, alt = 640] = process.argv.slice(2);
const t0 = Date.now();
const j = await abrir({ base, semente: 42, desenho: false, largura: +larg, altura: +alt, query: `x=${x}&z=${z}` });
console.log('boot', Date.now() - t0);
await j.passar(500, 50);
await j.ev(() => { const g = window.__GALAPAGO__; window.__caca.desenho = true; });
await j.passar(120, 40);
console.log(await j.ev(() => { const g = window.__GALAPAGO__; return { o: g.origem, cam: g.rig.camera.position.toArray(), chaves: Object.keys(g).join(' ') }; }), j.erros.slice(0, 5));
const b = await j.ev(() => { window.__caca.quadro(16); return document.querySelector('canvas').toDataURL('image/png'); });
(await import('fs')).writeFileSync(nome, Buffer.from(b.split(',')[1], 'base64'));
console.log('fim', Date.now() - t0);
await j.fechar(); process.exit(0);
