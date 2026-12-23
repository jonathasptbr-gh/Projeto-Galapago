// ALVO=<cópia> node comportamento.mjs : R24 (onde ela fica na tela correndo), CAM1b, R42 e R31, com toques reais.
const { abrir } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const semente = Number(process.env.SEMENTE ?? 42), W = 270, H = 585;
const j = await abrir({ semente, largura: W, altura: H });
await j.ev(() => { __GALAPAGO__.corpo._autoEspera = 1e9; __GALAPAGO__.corpo.autonomia = 'parado'; });
// um campo aberto: o ponto da janela mais longe de árvore, pedra e água
const campo = await j.ev(() => { const g = __GALAPAGO__, [ox, oz] = g.janela.origem, arv = g.vegetacao.arvores, ob = g.cenaJanela.colisoresCorpo();
  let m = null, md = -1; for (let x = ox + 24; x < ox + 56; x += 2) for (let z = oz + 24; z < oz + 56; z += 2) { let d = Math.min(...arv.map((a) => Math.hypot(a.x - x, a.z - z)), ...ob.map((o) => Math.hypot((o.x0 ?? o.ax ?? o.x) - x, (o.z0 ?? o.az ?? o.z) - z)).filter(Number.isFinite)); for (let a = 0; a < 6.3; a += 0.5) if (g.profundidadeAgua(x + 6 * Math.cos(a), z + 6 * Math.sin(a)) > 0) d = 0; if (d > md) { md = d; m = [x, z]; } } return { m, md }; });
console.log('campo', JSON.stringify(campo));
const por = () => j.ev((m) => { const g = __GALAPAGO__, c = g.corpo; c.cancelarRota(); c.pos = { x: (m[0] - g.origem.x) * 32, y: (m[1] - g.origem.y) * 32 }; }, campo.m);
const tela = () => j.ev(() => { const g = __GALAPAGO__, r = g.world.wolf.root.position, v = g.rig.focus.clone().set(r.x, r.y + 0.5, r.z).project(g.rig.camera); return [+v.x.toFixed(2), +v.y.toFixed(2), +g.rig.yaw.toFixed(3)]; });
for (const alt of [6, 12, 18.75]) for (const [nome, ux, uz] of [['esquerda', -1, 0], ['direita', 1, 0], ['cima', 0, -1], ['baixo', 0, 1]]) {
  await por(); await j.ev((a) => { const r = __GALAPAGO__.rig; r.setHeight(a); r.yaw = 0; if (/ON/.test(document.getElementById('cameraAuto').textContent)) document.getElementById('cameraAuto').click(); }, alt);
  await j.passar(2500, 33);
  const s = [];
  s.push(await tela());
  await j.ev(([x, z]) => { const g = __GALAPAGO__, c = g.corpo, p = []; for (let k = 1; k <= 40; k++) p.push({ x: c.pos.x + x * k * 8, y: c.pos.y + z * k * 8 }); c.comandar({ acao: 'mover', alvo: p[39], pontos: p }, g.mundo, g.alvos); }, [ux, uz]);
  for (let k = 0; k < 5; k++) { await j.passar(400, 16.7); s.push(await tela()); }
  console.log(`R24 zoom ${alt} ${nome}:`, s.map((a) => a.slice(0, 2).join('/')).join('  '));
}
// CAM1b: traço para a direita com o dedo 1, CÂMERA AUTO ligada; com e sem segundo toque
for (const segundo of [false, true]) {
  await por(); await j.ev(() => { __GALAPAGO__.rig.setHeight(18.75); __GALAPAGO__.rig.yaw = 0; if (/OFF/.test(document.getElementById('cameraAuto').textContent)) document.getElementById('cameraAuto').click(); });
  await j.passar(1500, 33);
  await j.toque('touchStart', [[120, 380, 1]]);
  for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[120 + k * 8, 380, 1]]); await j.passar(33, 16.5); }
  await j.toque('touchEnd', []); await j.passar(300, 16.7);
  const y0 = (await tela())[2];
  if (segundo) { await j.toque('touchStart', [[90, 300, 5], [180, 300, 6]]); await j.passar(100, 16.7); for (let k = 1; k <= 6; k++) { await j.toque('touchMove', [[90 - k * 6, 300, 5], [180 - k * 6, 300, 6]]); await j.passar(33, 16.5); } await j.toque('touchEnd', []); }
  const y1 = (await tela())[2]; await j.passar(2000, 16.7); const y2 = (await tela())[2];
  console.log(`CAM1b segundo dedo=${segundo}: yaw ${y0} -> ${y1} -> 2 s depois ${y2}`, 'em rota', await j.ev(() => __GALAPAGO__.corpo.emRota()));
}
// R42: andando, um toque no vazio
for (const fogo of [false, true]) {
  await por(); await j.ev((f) => { const b = document.getElementById('habFogo'); if (/ON/.test(b.textContent) !== f) b.click(); const g = __GALAPAGO__, c = g.corpo; g.rig.yaw = 0; g.rig.setHeight(18.75);
    if (!c.__ev) { c.__ev = []; const o = c.drenarEventos.bind(c); c.drenarEventos = () => { const e = o(); c.__ev.push(...e); return e; }; } c.__ev.length = 0; }, fogo);
  await j.passar(1000, 33);
  await j.ev(() => { const g = __GALAPAGO__, c = g.corpo, p = []; for (let k = 1; k <= 40; k++) p.push({ x: c.pos.x + k * 6, y: c.pos.y - k * 3 }); c.comandar({ acao: 'mover', alvo: p[39], pontos: p }, g.mundo, g.alvos); c.__fim = p[39]; });
  await j.passar(500, 16.7);
  await j.toque('touchStart', [[60, 480, 1]]); await j.passar(60, 16.7); await j.toque('touchEnd', []);
  const s = []; let tiro = null;
  for (let k = 0; k < 24; k++) { await j.passar(100, 16.7); const r = await j.ev(() => { const c = __GALAPAGO__.corpo, e = c.efeitos.find((x) => x.tipo === 'tiro'); return { x: c.pos.x, y: c.pos.y, rota: c.emRota(), t: e ? { dx: e.dir.x, dy: e.dir.y, px: e.pos.x, py: e.pos.y } : null, fx: c.__fim.x - c.pos.x, fy: c.__fim.y - c.pos.y }; }); s.push(r); if (r.t && !tiro) tiro = r; }
  console.log(`R42 fogo=${fogo}: eventos`, (await j.ev(() => __GALAPAGO__.corpo.__ev.filter((e) => !/passo/.test(e)))).join(','), '| tiro', tiro ? `rumo ${Math.atan2(tiro.t.dy, tiro.t.dx).toFixed(2)} destino ${Math.atan2(tiro.fy, tiro.fx).toFixed(2)}` : '-', '| andou por 100 ms:', s.map((a, i) => (i ? Math.round(Math.hypot(a.x - s[i - 1].x, a.y - s[i - 1].y)) : 0)).join(' '), '| rota no fim', s.at(-1).rota);
}
console.log('ERROS', j.erros); await j.fechar();
