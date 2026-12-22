import { abrir } from '../jogo.mjs'; import { espera, tocar, menu } from './apoio.mjs';
const j = await abrir({ semente: 99, largura: 320, altura: 560 });
const t = (id) => j.ev((id) => { const e = document.getElementById(id); return e.hidden ? 'oculto' : e.textContent.slice(0, 60); }, id);
await j.passar(500);
// INT-6
console.log(await menu(j, 'grupoControle', 'puloAuto', 'cameraAuto', 'caminhoModo'));
console.log('antes  ', await t('puloAuto'), '|', await t('cameraAuto'), '|', await t('caminhoModo'));
await j.recarregar(); await j.passar(300);
console.log('recarga', await t('puloAuto'), '|', await t('cameraAuto'), '|', await t('caminhoModo'), '| puloAuto =', await j.ev(() => __GALAPAGO__.corpo.puloAuto));
// INT-7: quanto dura no ar, e o que resta com 3 toques ultrarrapidos (80 ms de jogo cada)
const pular = () => j.ev(() => { const g = __GALAPAGO__; return g.corpo.comandar({ acao: 'pular', pontos: [], alvo: g.corpo.pos }, g.mundo, g.alvos); });
await pular(); let ms = 0; while (ms < 2000) { await j.passar(17); ms += 17; if (!(await j.ev(() => __GALAPAGO__.corpo.noAr()))) break; } console.log('INT-7 bote no ar por', ms, 'ms');
await j.passar(1500); await pular(); await j.passar(17);
for (const s of ['#config', '#grupoTeleporte > summary', '#testeBeiraMata']) { await tocar(j, s, 200); console.log('  apos tocar', s, '(+200 ms) no ar =', await j.ev(() => __GALAPAGO__.corpo.noAr())); }
console.log('  rotulo', await t('testeBeiraMata')); const p0 = await j.ev(() => ({ ...__GALAPAGO__.corpo.pos })); await j.passar(200); console.log('  pos', p0, await j.ev(() => ({ ...__GALAPAGO__.corpo.pos })));
// INT-7b: painel aberto no TELEPORTE e ESPACO no teclado (PC)
await j.ev(() => document.activeElement?.blur()); await j.page.keyboard.press('Space'); await j.passar(60); console.log('  painel aberto + ESPACO: no ar =', await j.ev(() => __GALAPAGO__.corpo.noAr()));
await tocar(j, '#configFechar'); await j.passar(1000);
// INT-8: morre de verdade e desliga por toque dentro dos 3 s
console.log(await menu(j, 'grupoSobrevivencia', 'sobrevivencia', 'zerarTrecho', 'zerarTrecho', 'zerarTrecho'));
for (let i = 0; i < 12 && await t('morte') === 'oculto'; i++) { await tocar(j, '#config'); await tocar(j, '#grupoSobrevivencia > summary'); await tocar(j, '#ferirVida'); await tocar(j, '#configFechar'); for (let k = 0; k < 20 && await t('morte') === 'oculto'; k++) await j.passar(300, 50); }
console.log('INT-8 morte:', await t('morte'), t0());
function t0() { return ''; }
const org = await j.ev(() => performance.timeOrigin);
await j.passar(400); console.log('toques', await tocar(j, '#config', 500), await tocar(j, '#grupoSobrevivencia > summary', 600), await tocar(j, '#sobrevivencia', 300), await t('sobrevivencia'));
await tocar(j, '#configFechar'); await j.passar(10000, 50); await espera(500);
console.log('10 s depois: ESPERADO morte oculta ou recomeco; OBTIDO', await t('morte'), '| recarregou', (await j.ev(() => performance.timeOrigin)) !== org, '|', await t('sobrevivencia'));
// anda com o aviso na tela?
const a = await j.ev(() => ({ ...__GALAPAGO__.corpo.pos })); await j.toque('touchStart', [[160, 300, 1]]); for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[160 + k * 9, 300 - k * 5, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(2500);
const b = await j.ev(() => ({ ...__GALAPAGO__.corpo.pos })); console.log('andou px', Math.hypot(b.x - a.x, b.y - a.y).toFixed(0), 'com o aviso', await t('morte'));
await menu(j, 'grupoSobrevivencia', 'sobrevivencia'); await j.passar(8000, 50); await espera(3000); console.log('religada, 8 s:', await t('sobrevivencia').catch(() => 'recarregando'), await t('morte').catch(() => ''), 'recarregou', (await j.ev(() => performance.timeOrigin)) !== org);
console.log(j.erros); await j.fechar(); process.exit(0);
