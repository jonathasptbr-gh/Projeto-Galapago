import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(300); await j.ev(() => document.getElementById('chamarCarnivoro').click()); await j.passar(2000, 50);
console.log(await j.ev(() => { const g = window.__GALAPAGO__; return JSON.stringify({ al: g.alvos.map((a) => [a.id, a.pos, a.dados?.alvoVisivel?.()]).slice(-4), o: g.origem, p: g.corpo.pos, gr: g.scene.children.filter((o) => o.type === 'Group' && o.visible).map((o) => [o.name, o.position.x, o.position.y, o.position.z]).slice(0, 30), l: [g.janela.largura, g.janela.altura] }); }));
await j.fechar(); process.exit(0);
