// ALVO SEMENTE : MONTANHA ligada — os 4 lugares, saves intocados com SOBREVIVÊNCIA ligada, MONTANHA desligada devolve a vida.
const { abrir } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const semente = Number(process.env.SEMENTE ?? 42);
const j = await abrir({ semente, pref: { 'galapago-sobrevivencia': '1' }, largura: 270, altura: 585 });
const saves = () => j.ev(() => Object.fromEntries(Object.entries({ ...localStorage }).filter(([k]) => /vida|save/.test(k)).map(([k, v]) => [k, v.length > 60 ? v.slice(0, 9999) : v])));
const est = () => j.ev(() => { const g = __GALAPAGO__, p = g.corpo.pos; return { x: +(g.origem.x + p.x / 32).toFixed(1), z: +(g.origem.y + p.y / 32).toFixed(1), y: +g.world.wolf.root.position.y.toFixed(1), hora: g.tempo.estado().hora.toFixed(2), sob: document.getElementById('sobrevivencia').textContent, mont: document.getElementById('testeMontanha').textContent }; });
await j.ev(() => document.getElementById('baixarFomeSono').click());
await j.passar(3000, 33);
console.log('antes', JSON.stringify(await est()));
// liga pelo botão: recarrega
await Promise.all([j.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), j.ev(() => document.getElementById('testeMontanha').click())]);
const pronto = async () => { await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'), null, { timeout: 180000 }); await j.ev(() => __caca.ligar()); };
await pronto();
const s0 = JSON.stringify(await saves());
console.log('ligada', JSON.stringify(await est()), 'saves', Object.keys(JSON.parse(s0)));
for (let k = 0; k < 4; k++) {
  await j.ev(() => document.getElementById('testePeMontanha').click());
  await j.page.waitForTimeout(3000);
  for (let q = 0; q < 60; q++) { await j.passar(200, 40); await j.page.waitForTimeout(100); }
  const r = await j.ev(() => { const g = __GALAPAGO__, cj = g.cenaJanela, m = g.janela, [ox, oz] = m.origem; let falta = 0; for (let a = 0; a < m.largura; a += 16) for (let b = 0; b < m.altura; b += 16) if (!cj.chunkMontado((ox + a) / 16, (oz + b) / 16)) falta++; return { txt: document.getElementById('testePeMontanha').textContent, falta }; });
  console.log(r.txt, '| chunks faltando', r.falta, JSON.stringify(await est()));
  await j.ev(() => { __caca.desenho = true; __caca.quadro(16); }); await j.page.screenshot({ path: `m_${semente}_${k}.png`, timeout: 120000 }); await j.ev(() => { __caca.desenho = false; });
}
// passar a noite / matar / apagar com ela ligada
await j.ev(() => { document.getElementById('ferirVida').click(); });
await j.passar(1500, 33);
await j.ev(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
console.log('saves intocados?', JSON.stringify(await saves()) === s0);
await Promise.all([j.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), j.ev(() => document.getElementById('testeMontanha').click())]);
await pronto();
console.log('desligada', JSON.stringify(await est()));
console.log('fome/sono', await j.ev(() => localStorage.getItem('galapago-vida-v1')?.slice(0, 260)));
console.log('ERROS', j.erros);
await j.fechar();
