// ALVO=<cópia> SEMENTE=n [FOTO=1] [PREF=json] [SO=id,id] node teleporte.mjs : aperta cada lugar, espera a busca, diz o rótulo e o que há na tela.
const { abrir } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const semente = Number(process.env.SEMENTE ?? 42), foto = !!process.env.FOTO;
const j = await abrir({ semente, pref: JSON.parse(process.env.PREF ?? '{}'), largura: 270, altura: 585 });
const ids = process.env.SO?.split(',') ?? await j.ev(() => [...document.querySelectorAll('#lugaresBox button')].map((b) => b.id));
const pos = () => j.ev(() => { const g = __GALAPAGO__, p = g.corpo.pos; return { x: g.origem.x + p.x / 32, z: g.origem.y + p.y / 32 }; });
const medir = () => j.ev(() => {
  const g = __GALAPAGO__, cam = g.rig.camera; cam.updateMatrixWorld();
  const x = g.origem.x + g.corpo.pos.x / 32, z = g.origem.y + g.corpo.pos.y / 32;
  const alt = g.world.wolf.root.position.y;
  const tela = (px, py, pz) => { const v = g.rig.focus.clone().set(px, py, pz).project(cam); return Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95; };
  const vis = (l, h = 0) => l.filter((o) => tela(o.x, alt + h, o.z)).length;
  const cj = g.cenaJanela, r = { prof: +g.profundidadeAgua(x, z).toFixed(2), nado: g.corpo.emRota(), zoom: +g.rig.height.toFixed(1) };
  r.arvTela = vis(g.vegetacao.arvores, 0.5);
  const sal = g.vegetacao.arvores.filter((a) => a.especie === 'salgueiro'); r.salTela = vis(sal, 0.5);
  r.obsTela = cj.obstaculosAgua().filter((o) => tela(o.x ?? o.x0, alt, o.z ?? o.z0)).length;
  r.caidasTela = cj.caidas ? cj.caidas().filter((f) => tela((f.x0 + f.x1) / 2, alt, (f.z0 + f.z1) / 2)).map((f) => f.tipo ?? f.estado ?? Object.keys(f).join('/')).join(',') : '?';
  r.moitaTela = cj.abrigosPlantas().filter((a) => tela(a.x, alt, a.z)).map((a) => a.especie).slice(0, 4).join(',');
  let agua = 0, n = 0; for (let a = -8; a <= 8; a += 1) for (let b = -10; b <= 10; b += 1) if (tela(x + a, alt, z + b)) { n++; if (g.profundidadeAgua(x + a, z + b) > 0.03) agua++; }
  r.aguaPct = Math.round((100 * agua) / n);
  r.y = +alt.toFixed(1);
  return r;
});
for (const id of ids) {
  const de = await pos(), n = j.erros.length;
  await j.ev((i) => document.getElementById(i).click(), id);
  let txt = '', k = 0;
  for (; k < 150; k++) { await j.passar(200, 33.3); await j.page.waitForTimeout(100); txt = await j.ev((i) => document.getElementById(i).textContent, id); if (!/PROCURANDO|LEVANDO/.test(txt)) break; }
  await j.passar(1000, 33.3);
  const p = await pos();
  console.log(`${semente} ${id} | ${txt} | andou ${Math.round(Math.hypot(p.x - de.x, p.z - de.z))} em ${p.x.toFixed(1)}/${p.z.toFixed(1)} |`, JSON.stringify(await medir()), j.erros.length > n ? 'ERRO ' + j.erros.slice(n).join(';;').slice(0, 300) : '');
  if (foto) { for (let q = 0; q < 40; q++) { await j.passar(200, 100); await j.page.waitForTimeout(50); }
    await j.ev(() => { __caca.desenho = true; __caca.quadro(16); }); await j.page.screenshot({ path: `f_${semente}_${id}.png`, timeout: 120000 }); await j.ev(() => { __caca.desenho = false; }); }
}
console.log('ERROS', j.erros.length);
await j.fechar();
