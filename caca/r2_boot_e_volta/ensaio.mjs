import { abrir, est, curto, por } from './apoio.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-sobrevivencia': '1', 'galapago-modo': 'artistico', 'galapago-velocidade': '5', 'galapago-camera-auto': '0' } });
const ls = () => j.ev(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage[k]])));
const casco = () => j.ev(() => ({ q: location.search, modo: document.getElementById('modo')?.textContent, vel: window.__GALAPAGO__.tempo.velocidade, est2: window.__GALAPAGO__.estilo2.atual ?? window.__GALAPAGO__.estilo2.nome, ensaio: window.__GALAPAGO__.ensaio }));
await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.passar(1500);
// 30 min no fundo: um quadro só com o tempo inteiro
const x = await est(j); await j.passar(1800000, 1800000); const y = await est(j); console.log('30 min parado: relógio andou', y.t - x.t, 's de jogo (esperado ≤', Math.round(0.1 * 5 * 86400 / 384), ') fome', x.vida.fome, y.vida.fome);
console.log('ANTES ', curto(await est(j)), JSON.stringify(await casco())); 
await Promise.all([j.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), j.ev(() => window.__GALAPAGO__.irAoMapaTestes(true))]);
const L0 = await ls();
await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 60000 }); await j.page.waitForTimeout(5000);
console.log('ENSAIO', JSON.stringify(await casco()));
const L1 = await ls(); console.log('save mudou no ensaio?', Object.keys({ ...L0, ...L1 }).filter((k) => L0[k] !== L1[k]));
await Promise.all([j.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), j.ev(() => document.getElementById('mapaTestesCancelar').click())]);
await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 60000 }); await j.ev(() => window.__caca.ligar()); await j.passar(100);
console.log('DEPOIS', curto(await est(j)), JSON.stringify(await casco()));
console.log(j.erros); await j.fechar(); process.exit(0);
