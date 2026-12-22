// MONTANHA ligada no meio de uma vida e depois desligada. ESPERADO: vida, lugar e cratera de antes voltam iguais.
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-sobrevivencia': '1' } });
const st = async (n) => { const r = await j.ev(() => { const g = __GALAPAGO__, P = 32; const s = g.sobrevivencia?.estado?.(); return { url: location.search, mont: document.getElementById('testeMontanha').textContent, x: +(g.corpo.pos.x / P + g.origem.x).toFixed(1), z: +(g.corpo.pos.y / P + g.origem.y).toFixed(1), h: +g.mundo.alturaEm(g.corpo.pos).toFixed(2), crat: g.edicoesRelevo.length, fome: s?.necessidades?.fome ?? s?.fome, fase: s?.fase, ligada: s?.ligada, tempo: g.tempo.estado().hora?.toFixed?.(2), dia: g.tempo.estado().dia, chaves: Object.keys(localStorage).map((k) => k + ':' + localStorage[k].length).join(' ') }; }); console.log(n, JSON.stringify(r)); };
await j.passar(1000); await st('início');
await j.ev(() => { const g = __GALAPAGO__; g.editarRelevo('cratera'); g.corpo.pos = { x: g.corpo.pos.x + 160, y: g.corpo.pos.y + 96 }; }); await j.passar(9000, 33); await st('antes');
const clicar = async () => { const nav = j.page.waitForNavigation({ timeout: 60000 }); await j.ev(() => { document.getElementById('testeMontanha').click(); }); await nav.catch((e) => console.log('sem recarga', e.message.slice(0, 80))); await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 90000 }); await j.ev(() => __caca.ligar()); await j.passar(500); };
await clicar(); await st('montanha ON');
await j.ev(() => { const g = __GALAPAGO__; g.editarRelevo('cratera'); g.corpo.pos = { x: g.corpo.pos.x - 300, y: g.corpo.pos.y }; }); await j.passar(8000, 33); await st('ON, outra cratera'); await j.recarregar(); await j.passar(500); await st('ON, recarga');
await clicar(); await st('montanha OFF'); console.log(j.erros.slice(0, 5)); await j.fechar(); process.exit(0);
