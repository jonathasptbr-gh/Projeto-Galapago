// Vizinhos de CF1/GEST/CF2/D1/D2: node vizinhos_gesto.mjs   (ALVO=caminho da cópia; SEM=semente; SO=a,b,c escolhe cenários)
const ALVO = process.env.ALVO, SEM = Number(process.env.SEM ?? 42), SO = (process.env.SO ?? '').split(',').filter(Boolean);
const { jogo } = await import(`${ALVO}/caca/r2_fauna/apoio.mjs`);
const quer = (k) => !SO.length || SO.includes(k);
const j = await jogo({ semente: SEM, largura: 360, altura: 640, pref: { 'galapago-camera-auto': '1' } });
await j.passar(400);
const T = (t, ...p) => j.toque('touch' + t, p);
const est = () => j.ev(() => { const g = __GALAPAGO__, c = g.corpo, p = F.pos(), s = JSON.parse(g.registro()); return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +(g.rig.yaw * 57.2958).toFixed(1), rota: c.emRota(), resta: +((c.totalRota - c.rotaT) / 32).toFixed(1), corre: c.correndo(), hora: g.tempo.estado().hora, or: g.origem.x + ',' + g.origem.y, desl: c.emDeslocamento(), fome: s.sobrevivencia?.fome, rel: s.sobrevivencia?.relatorio || !!s.sobrevivencia?.painelLua, dorm: s.sobrevivencia?.dormindo }; });
const zera = async () => { await j.ev(() => { __GALAPAGO__.corpo.cancelarRota(); F.clic('reporNecessidades'); }); await j.passar(200); };
const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z).toFixed(2);
const h = (a, b, ms) => ((((b.hora - a.hora) + 24) % 24) / (ms / 1000) / (24 / 386)).toFixed(2); // 1 = tempo normal
const traco = async (id, de, ate, n = 12, dt = 17) => { await T('Start', [...de, id]); for (let k = 1; k <= n; k++) { await T('Move', [de[0] + (ate[0] - de[0]) * k / n, de[1] + (ate[1] - de[1]) * k / n, id]); await j.passar(dt, dt); } };
if (quer('d2')) {
  await traco(1, [180, 500], [180, 400], 12);
  let a = await est(); for (let k = 1; k <= 30; k++) { await T('Move', [180, 400 - k * 2, 1]); await j.passar(33, 16.5); } let b = await est(); console.log('D2 desenhando 1 s: tempo do mundo', h(a, b, 990), 'x; ela andou', d(a, b));
  await j.passar(300); a = await est(); await j.passar(1000); b = await est(); console.log('D2 dedo parado: tempo', h(a, b, 1000), 'x; ela', d(a, b));
  for (const am of [0.6, 1.2, 2]) { a = await est(); for (let k = 1; k <= 60; k++) { await T('Move', [180 + (k % 2 ? am : -am) / 1, 340, 1]); await j.passar(33, 16.5); } b = await est(); console.log(`D2 dedo parado tremendo ±${am} px por 2 s: tempo`, h(a, b, 1980), 'x', 'rota', b.rota); }
  await T('End', [180, 340, 1]); await zera();
}
if (quer('d2girando')) { // o dedo do traço parado e o 2º girando a câmera
  await traco(1, [180, 500], [180, 300]); await j.passar(300); await T('Start', [60, 200, 2]); let a = await est(); for (let k = 1; k <= 30; k++) { await T('Move', [60 + 4 * k, 200, 2]); await j.passar(33, 16.5); } let b = await est(); console.log('D2 traço parado, 2º dedo girando: tempo', h(a, b, 990), 'yaw', a.yaw, '->', b.yaw); await T('End', [180, 200, 2]); await T('End', [180, 300, 1]); await zera();
}
if (quer('d1')) {
  await traco(1, [180, 520], [300, 260], 20, 33); await T('End', [300, 260, 1]); await j.passar(300);
  let a = await est(); await T('Start', [60, 20, 2]); for (let k = 1; k <= 10; k++) { await T('Move', [60 + 20 * k, 20, 2]); await j.passar(33, 16.5); } let b = await est(); await j.passar(1500); let c = await est(); await T('End', [260, 20, 2]);
  await T('Start', [180, 600, 3]); await j.passar(60); await T('End', [180, 600, 3]); await j.passar(900); let e = await est();
  console.log('D1 barra 200 px: antes', a.yaw, 'fim', b.yaw, '+1,5 s', c.yaw, '; depois de um toque solto', e.yaw, 'rota', e.rota, e.or);
  await traco(4, [180, 520], [60, 300], 20, 33); await T('End', [60, 300, 4]); await j.passar(2500); console.log('D1 traço novo depois: yaw', (await est()).yaw, '(a automática volta)'); await zera();
  // pinça no meio da rota
  await traco(1, [180, 520], [300, 260], 20, 33); await T('End', [300, 260, 1]); await j.passar(200); a = await est(); await T('Start', [100, 300, 5]); await T('Start', [250, 300, 6]); for (let k = 1; k <= 8; k++) { await T('Move', [100 - 5 * k, 300, 5], [250 + 5 * k, 300, 6]); await j.passar(33, 16.5); } await T('End', [60, 300, 5], [290, 300, 6]); b = await est(); await j.passar(1500); c = await est(); console.log('D1 pinça na rota: rota', a.rota, b.rota, c.rota, 'yaw', a.yaw, b.yaw, c.yaw); await zera();
}
if (quer('pausa')) {
  // relatório da lua com o dedo desenhando; depois SEGUIR com o dedo ainda na tela
  await traco(1, [180, 520], [180, 250], 16, 33); let a = await est(); await j.ev(() => F.clic('pularLua')); await j.passar(200); let b = await est();
  for (let k = 1; k <= 10; k++) { await T('Move', [180 + 6 * k, 250, 1]); await j.passar(33, 16.5); } let c = await est(); console.log('PAUSA com o dedo desenhando: antes', JSON.stringify(a), '\n  na pausa', JSON.stringify(b), '\n  mexendo na pausa', JSON.stringify(c), 'andou', d(b, c), 'tempo', h(b, c, 330));
  const bt = await j.ev(() => { const b = [...document.querySelectorAll('#relatorio button')].filter((x) => x.offsetParent); const t = b.map((x) => x.textContent); b.at(-1)?.click(); return t; }); await j.passar(500); let e = await est(); for (let k = 1; k <= 10; k++) { await T('Move', [240, 250 + 8 * k, 1]); await j.passar(33, 16.5); } let f = await est(); console.log('  botões', bt, '\n  fechou, dedo segue', JSON.stringify(e), JSON.stringify(f)); await T('End', [240, 330, 1]);
  await traco(2, [180, 520], [100, 420]); await T('End', [100, 420, 2]); await j.passar(100); console.log('  traço novo depois', (await est()).rota); await zera();
  // correndo (segurar) quando o relatório abre
  await traco(1, [180, 520], [180, 200], 16, 33); await T('End', [180, 200, 1]); await j.passar(100); await T('Start', [180, 560, 2]); await j.passar(600); a = await est(); await j.ev(() => F.clic('relatorioAgora')); await j.passar(200); b = await est(); await j.ev(() => { const b = [...document.querySelectorAll('#relatorio button')].filter((x) => x.offsetParent); b[0]?.click(); [...document.querySelectorAll('#relatorio button')].filter((x) => x.offsetParent).at(-1)?.click(); }); await j.passar(800); c = await est(); console.log('CORRENDO e pausa: corre', a.corre, b.corre, 'depois de fechar (dedo ainda embaixo) corre', c.corre, 'rota', c.rota, 'rel', c.rel); await T('End', [180, 560, 2]); await j.passar(900); console.log('  soltou', JSON.stringify(await est())); await zera();
}
if (quer('morte')) {
  for (const caso of ['traco', 'bote', 'corrida']) {
    const v = await j.ev(() => JSON.parse(__GALAPAGO__.registro()).sobrevivencia); if (v.morta) { console.log('morta: outro boot'); break; }
    await traco(1, [180, 520], [180, 260], 16, 33);
    if (caso === 'bote') { await T('End', [180, 260, 1]); await j.passar(100); for (const id of [2, 3]) { await T('Start', [180, 560, id]); await j.passar(50); await T('End', [180, 560, id]); await j.passar(60); } }
    if (caso === 'corrida') { await T('End', [180, 260, 1]); await T('Start', [180, 560, 2]); await j.passar(600); }
    const r = await j.ev(() => { const g = __GALAPAGO__; const ar = g.corpo.noAr(), z = g.corpo.z; for (let k = 0; k < 40; k++) { F.clic('ferirTeste'); } return { ar, z, s: JSON.parse(g.registro()).sobrevivencia.vida, ids: [...document.querySelectorAll('button')].map((b) => b.id).filter((x) => /fer|mat|mor/i.test(x)) }; });
    console.log('MORTE', caso, JSON.stringify(r)); break;
  }
}
console.log('erros', j.erros.slice(0, 5)); await j.fechar(); process.exit(0);
