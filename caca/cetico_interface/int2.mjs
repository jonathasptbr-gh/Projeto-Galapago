// toques reais no menu; semente 7; controle sem save
import { abrir } from '../jogo.mjs'; import { espera, menu } from './apoio.mjs';
const comSave = process.argv[2] !== 'controle';
const j = await abrir({ base: process.env.BASE, semente: 7, largura: 320, altura: 560 });
const est = (n) => j.ev((n) => { const g = __GALAPAGO__, o = g.janela.origem, c = g.corpo.pos; const v = JSON.parse(localStorage.getItem('galapago-vida-v1') || 'null'); return n + ' url ' + location.search + ' janela ' + o + ' mundo(m) ' + (o[0] + c.x / 32).toFixed(1) + ',' + (o[1] + c.y / 32).toFixed(1) + ' px/m? pos ' + c.x.toFixed(0) + ',' + c.y.toFixed(0) + ' relogio ' + g.tempo.segundos.toFixed(0) + ' save ' + (v ? v.posicao.x.toFixed(1) + ',' + v.posicao.z.toFixed(1) + ' r' + v.relogioS.toFixed(0) : 'nao') + ' | ' + document.getElementById('sobrevivencia').textContent; }, n);
console.log(await est('inicio'));
if (comSave) { console.log(await menu(j, 'grupoSobrevivencia', 'sobrevivencia')); await j.passar(500); await espera(400); await j.ev(() => dispatchEvent(new Event('pagehide'))); console.log(await est('ligada')); console.log(await menu(j, 'grupoSobrevivencia', 'sobrevivencia')); }
// anda pelo traço do dedo, várias vezes para o mesmo lado
for (let i = 0; i < 14; i++) { await j.toque('touchStart', [[160, 300, 1]]); for (let k = 1; k <= 12; k++) { await j.toque('touchMove', [[160 + k * 11, 300 - k * 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(5000, 33); }
await espera(1500); await j.passar(500);
console.log(await est('andou, OFF'));
await j.recarregar(); console.log(await est('RECARREGOU'));
await j.page.goto(j.url, { waitUntil: 'domcontentloaded' }); await j.page.waitForSelector('#aberturaForm', { state: 'visible' });
await j.page.fill('#sementeCampo', '7'); await j.page.click('#sementeEntrar'); await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 90000 });
console.log(await est('PELA ABERTURA'));
console.log(j.erros); await j.fechar(); process.exit(0);
