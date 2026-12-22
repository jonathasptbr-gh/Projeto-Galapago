// Depois de o contexto voltar e o jogador GIRAR a tela (o que solta a trava da água): o passe de sombra do jogo sobrevive?
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs'; import fs from 'node:fs';
const foto = process.argv.includes('--foto');
const j = await abrir({ semente: 42, desenho: foto, base: await servir() });
await j.ev(() => { window.__GALAPAGO__.pipeline.renderer.info; });
const girar = async () => { await j.page.setViewportSize({ width: 480, height: 240 }); await new Promise(r=>setTimeout(r,900)); await j.passar(100,50).catch(()=>{}); await j.page.setViewportSize({ width: 240, height: 480 }); await new Promise(r=>setTimeout(r,1200)); };
const med = async (rot) => { await j.passar(foto?250:3000, 50); const q = await j.ev(() => { const g = window.__GALAPAGO__, r = g.pipeline.renderer, c = g.cacheSombra; const a = {r:c.remendos,d:c.redesenhos,i:c.inteiros}; let ch=0, tri=0; const n=8; for(let k=0;k<n;k++){ window.__caca.quadro(16); ch+=r.info.render.calls; tri+=r.info.render.triangles;} return { chamadasPorQuadro: ch/n, triPorQuadro: Math.round(tri/n), passesDoJogoEm8: {remendos:c.remendos-a.r, redesenhos:c.redesenhos-a.d, inteiros:c.inteiros-a.i}, hora: g.tempo?.estado?.().hora, shadowPatch: !r.shadowMap.render.toString().includes('Unsupported')&&r.shadowMap.render.toString().length }; }); console.log(rot, JSON.stringify(q)); if (foto) { const d = await j.ev(()=>{window.__caca.quadro(16);return document.querySelector('canvas').toDataURL()}); fs.writeFileSync(new URL('ctx2_'+rot+'.png', import.meta.url), Buffer.from(d.split(',')[1],'base64')); } };
await girar(); await med('antes');
await j.ev(async () => { const e = window.__GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__e=e; e.loseContext(); });
await new Promise(r => setTimeout(r, 300)); await j.ev(() => window.__e.restoreContext()); await new Promise(r => setTimeout(r, 500));
await j.passar(50,50).then(()=>console.log('sem erro'),e=>console.log('erro ao voltar:', e.message.slice(0,90)));
await girar(); await med('depois');
console.log([...new Set(j.erros)].slice(0,5).join('\n').slice(0,800));
await j.fechar(); process.exit(0);
