// LIGADA: anda e salva; DESLIGA; abre pela tela de abertura e por link com canto. Esperado: o jogo de sempre (inicio do mundo; canto do link).
import { abrir } from '../jogo.mjs'; import { espera, menu } from './apoio.mjs';
const j = await abrir({ base: process.env.BASE, semente: 7, largura: 320, altura: 560 });
const est = (n) => j.ev((n) => { const g = __GALAPAGO__, o = g.janela.origem, c = g.corpo.pos; return `${n}: janela ${o} mundo ${(o[0] + c.x / 32).toFixed(1)},${(o[1] + c.y / 32).toFixed(1)} relogio ${g.tempo.segundos.toFixed(0)} ${document.getElementById('sobrevivencia').textContent}`; }, n);
console.log(await est('mundo novo'));
await menu(j, 'grupoSobrevivencia', 'sobrevivencia');
for (let i = 0; i < 14; i++) { await j.toque('touchStart', [[160, 300, 1]]); for (let k = 1; k <= 12; k++) { await j.toque('touchMove', [[160 + k * 11, 300 - k * 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(4000, 33); }
await espera(6000); console.log(await est('ligada, andou')); await menu(j, 'grupoSobrevivencia', 'sobrevivencia'); console.log(await est('desligou'));
const pronto = () => j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 90000 });
await j.page.goto(j.url, { waitUntil: 'domcontentloaded' }); await j.page.waitForSelector('#aberturaForm', { state: 'visible' }); await j.page.fill('#sementeCampo', '7'); await j.page.click('#sementeEntrar'); await pronto(); console.log(await est('ABERTURA, OFF'));
await j.page.goto(j.url + '?semente=7&x=400&z=400', { waitUntil: 'domcontentloaded' }); await pronto(); console.log(await est('LINK 400,400, OFF'));
await j.ev(() => localStorage.removeItem('galapago-vida-v1'));
await j.page.goto(j.url + '?semente=7&x=400&z=400', { waitUntil: 'domcontentloaded' }); await pronto(); console.log(await est('CONTROLE link sem save'));
await j.fechar(); process.exit(0);
