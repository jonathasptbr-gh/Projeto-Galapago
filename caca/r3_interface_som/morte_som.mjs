// Morrer dormindo (exausta e com fome e sede zeradas): a respiração de sono segue sob a tela de morte?
import { abrirComSom } from './apoio.mjs'; import { save } from '../cetico_vida/ap.mjs';
const j = await abrirComSom({ semente: 42, largura: 320, altura: 568, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(42, { sede: 0, fome: 0, sono: 0, vida: 0.03, apagada: true }, { idadeDias: 3 }, null, 20 * 86400 + 11 * 3600) } });
const est = () => j.ev(() => { const e = document.getElementById('morte'), c = window.__som.camadas?.get('dormir'); let larg = null; if (!e.hidden) { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); larg = [b.left | 0, b.right | 0]; } return { morta: !e.hidden, texto: e.textContent, larg, dormirAlvo: c?.alvo, dormirToca: !!c?.fonte, ganho: c?.ganho ? +c.ganho.gain.value.toFixed(3) : null }; });
let e = await est(), k = 0; while (!e.morta && k++ < 120) { await j.passar(180, 90); e = await est(); }
console.log('ao morrer', e);
for (let q = 0; q < 4; q++) { await j.passar(450, 90); console.log(`+${((q + 1) * .45).toFixed(2)} s`, JSON.stringify(await est())); }
console.log('ESPERADO: dormirAlvo 0 na tela de morte');
await j.fechar(); process.exit(0);
