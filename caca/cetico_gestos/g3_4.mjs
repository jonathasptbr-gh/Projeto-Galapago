import { abrir } from '../gestos/base.mjs';
const j = await abrir({ semente: 7, largura: 400, altura: 860 });
const yaw = () => j.ev(() => window.__GALAPAGO__.rig.yaw * 180 / Math.PI);
const rota = () => j.ev(() => window.__GALAPAGO__.corpo.emRota());
const T = (t, ...p) => j.toque('touch' + t, p);
const limpa = async () => { await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); await j.passar(100); };
// 3: arrasto normal de UM dedo (controle), depois 2º dedo encosta no meio do arrasto
for (const dois of [false, true]) {
  const y0 = await yaw(); let mx = 0, ant = y0;
  await T('Start', [100, 40, 1]);
  for (let k = 1; k <= 20; k++) {
    if (dois && k === 8) await T('Start', [320, 45, 2]);
    if (dois && k === 14) await T('End', [320, 45, 2]);
    await T('Move', [100 + 4 * k, 40, 1]); await j.passar(17, 17);
    const y = await yaw(); mx = Math.max(mx, Math.abs(y - ant)); ant = y;
  }
  await T('End', [180, 40, 1]);
  console.log(`BARRA ${dois ? '2º dedo encosta no 8º e sai no 14º' : 'controle 1 dedo'}: 80 px, giro ${(ant - y0).toFixed(1)} (esperado 28), maior salto num quadro ${mx.toFixed(1)} graus`);
}
for (const y1 of [40, 150]) {
  await limpa(); const y0 = await yaw();
  await T('Start', [120, y1, 1]); await T('Start', [220, 300, 2]);
  for (let k = 1; k <= 15; k++) { await T('Move', [120 + 5 * k, y1, 1], [220 + 5 * k, 300, 2]); await j.passar(17, 17); }
  await T('End', [195, y1, 1], [295, 300, 2]); await j.passar(50);
  console.log(`DOIS DEDOS 75 px, 1º em y=${y1}: giro ${(await yaw() - y0).toFixed(1)} rota=${await rota()}`);
}
// 4: caso inverso de controle (sai o do giro, volta o do giro) e o defeito com ordem natural, sem API
const traco = async (id, solta = true) => { await T('Start', [80, 560, id]); for (let k = 1; k <= 8; k++) { await T('Move', [80 + 10 * k, 560, id]); await j.passar(17, 17); } if (solta) await T('End', [160, 560, id]); await j.passar(40); };
await limpa(); await traco(1, false); await T('Start', [320, 400, 2]); await T('Move', [330, 400, 2]); await j.passar(34, 17);
await T('End', [330, 400, 2]); let y = await yaw(); await T('Start', [320, 400, 3]); await T('Move', [340, 400, 3]); await j.passar(17, 17);
console.log(`CONTROLE sai e volta o dedo do giro: giro ${(await yaw() - y).toFixed(1)} (esp 7) rota=${await rota()}`);
await T('End', [160, 560, 1]); await j.passar(6000, 33); console.log('rota acabou?', await rota());
for (let i = 0; i < 2; i++) { const p = await j.ev(() => ({ ...window.__GALAPAGO__.corpo.pos })); await traco(4 + i); await j.passar(1000); const q = await j.ev(() => ({ ...window.__GALAPAGO__.corpo.pos })); console.log(`GEST-4 traço ${i + 1} com o dedo do giro na tela: rota=${await rota()} andou ${(Math.hypot(q.x - p.x, q.y - p.y) / 32).toFixed(2)} m`); }
await T('End', [340, 400, 3]); await limpa(); await traco(7); console.log('depois de tirar o do giro: rota=', await rota());
console.log(j.erros); await j.fechar(); process.exit(0);
