// touchcancel do sistema no meio de cada gesto; depois um traço comum precisa funcionar.
import { abrir } from '../jogo.mjs';
const j = await abrir({ largura: 360, altura: 800, pref: { 'galapago-sobrevivencia': '1' } }); const g = (f, a) => j.ev(f, a);
const est = () => g(() => { const { corpo: c, rig: r } = __GALAPAGO__; return { est: c.estado, rota: c.rota.length, traco: c.traco.length, sprint: c._sprint, hab: c.habilidade, yaw: +r.yaw.toFixed(2), h: +r.height.toFixed(1), crat: __GALAPAGO__.edicoesRelevo.length, x: Math.round(c.pos.x), y: Math.round(c.pos.y) }; });
const traco = async (id, x = 180, y = 500, dx = 0, dy = -14, n = 12) => { await j.toque('touchStart', [[x, y, id]]); for (let k = 1; k <= n; k++) { await j.toque('touchMove', [[x + dx * k, y + dy * k, id]]); await j.passar(17); } };
const limpa = async () => { await g(() => __GALAPAGO__.corpo.cancelarRota()); await j.passar(900); };
const prova = async (nome) => { const a = await est(); await limpa(); const b = await est(); await traco(9); await j.toque('touchEnd', []); await j.passar(1000); const c = await est(); const giro = c.yaw; await j.toque('touchStart', [[180, 40, 8]]); await j.toque('touchMove', [[230, 40, 8]]); await j.passar(17); await j.toque('touchEnd', []); await j.passar(17); const d = await est();
  console.log(nome.padEnd(26), JSON.stringify(a), '| traço seguinte andou', (Math.hypot(c.x - b.x, c.y - b.y) / 32).toFixed(2), 'm; barra girou', (d.yaw - giro).toFixed(2)); await limpa(); };
const P = process.argv[2] ?? '1'; if (P === '1') { await prova('controle');
await traco(1); await j.toque('touchCancel', []); await j.passar(200); await prova('traço');
await traco(1); await j.toque('touchEnd', []); await j.passar(300); await j.toque('touchStart', [[180, 400, 1]]); await j.passar(700); console.log('  correndo', JSON.stringify(await est())); await j.toque('touchCancel', []); await j.passar(200); await prova('segurar correndo');
await j.toque('touchStart', [[180, 400, 1]]); await j.passar(200); await j.toque('touchCancel', []); await j.passar(600); await prova('segurar antes de abrir');
} else {
await j.toque('touchStart', [[100, 400, 1]]); await j.toque('touchStart', [[100, 400, 1], [250, 400, 2]]); for (let k = 1; k < 8; k++) { await j.toque('touchMove', [[100 - k * 6, 400, 1], [250 + k * 6, 400, 2]]); await j.passar(17); } console.log('  pinça', JSON.stringify(await est())); await j.toque('touchCancel', []); await j.passar(200); await prova('pinça');
await traco(1); await j.toque('touchStart', [[180, 332, 1], [280, 600, 2]]); for (let k = 1; k < 8; k++) { await j.toque('touchMove', [[180, 332, 1], [280 + k * 6, 600, 2]]); await j.passar(17); } await j.toque('touchCancel', []); await j.passar(200); await prova('giro com traço');
await j.toque('touchStart', [[180, 40, 1]]); await j.toque('touchMove', [[220, 40, 1]]); await j.passar(17); await j.toque('touchCancel', []); await prova('barra');
await j.toque('touchStart', [[100, 400, 1]]); await j.toque('touchStart', [[100, 400, 1], [200, 400, 2]]); await j.toque('touchStart', [[100, 400, 1], [200, 400, 2], [300, 450, 3]]); await j.toque('touchStart', [[100, 400, 1], [200, 400, 2], [300, 450, 3], [150, 600, 4]]); await j.passar(500); await j.toque('touchCancel', []); await j.passar(200); await prova('palma (4 dedos)');
// aba escondida com o dedo na tela, e o dedo solto depois da volta
await traco(1); await g(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
await g(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }); await j.toque('touchMove', [[100, 300, 1]]); await j.passar(200); await j.toque('touchEnd', []); await j.passar(200); await prova('aba escondida');
}
console.log(j.erros); await j.fechar(); process.exit(0);
