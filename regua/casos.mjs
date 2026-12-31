export async function sistema({ page, ok }) {
  const r = await page.evaluate(async () => {
    const g = window.__GALAPAGO__, p = () => g.scene.getObjectByName('poeira');
    const parado = p().visible, rumo = reto(14);
    const v = await vigia(5, () => ({ n: p().visible ? p().geometry.drawRange.count : 0, y: p().geometry.attributes.position.array[1] }));
    const l = { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 };
    return { parado, rumo, quadros: v.length, max: Math.max(...v.map((a) => a.n)), umidade: g.superficie.amostrar(l.x, l.z).umidade };
  });
  ok(!r.parado && r.max > 5, 'a corrida no seco levanta pó, parada não', r);
  const s = await page.evaluate(async () => {
    const g = window.__GALAPAGO__, p = () => g.scene.getObjectByName('poeira'), em = () => ({ x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 });
    await espera(1.5);
    reto(14);
    const t = performance.now();
    while (!(p().visible && p().geometry.drawRange.count > 5) && performance.now() - t < 8000) await espera(0.02);
    const havia = p().geometry.drawRange.count, de = em();
    document.querySelector('[id^="ir_"]').click();
    const t2 = performance.now();
    let longe = false;
    while (performance.now() - t2 < 40000) { await espera(0); const a = em(); if (Math.hypot(a.x - de.x, a.z - de.z) > 60) { longe = true; break; } }
    // O primeiro quadro andado depois do salto não mostra o pó de lá.
    const tela = document.getElementById('loading');
    while (!tela.classList.contains('off') && performance.now() - t2 < 60000) await espera(0.05);
    await vigia(0.3, () => 0);
    const pos = p().geometry.attributes.position.array, a = em(), n = p().visible ? p().geometry.drawRange.count : 0;
    let velhos = 0; for (let i = 0; i < n; i++) if (Math.hypot(pos[i * 3] - a.x, pos[i * 3 + 2] - a.z) > 40) velhos++;
    return { havia, longe, n, velhos };
  });
  ok(s.havia > 0 && s.longe && s.velhos === 0, 'no teleporte o pó de lá some', s);
}
export async function habilidade({ page, ok }) {
  const r = await page.evaluate(async () => {
    const g = window.__GALAPAGO__, m = () => g.scene.getObjectByName('tremor'), cam = () => g.rig.camera.position.toArray().map((v) => +v.toFixed(3)).join();
    const pula = async () => { let vis = 0, raio = 0; const cams = new Set(); g.corpo.comandar({ acao: 'pular' }, g.mundo, g.alvos);
      await vigia(2.2, () => { if (m().visible) { vis++; const p = m().geometry.attributes.position.array, k = 48; raio = Math.max(raio, Math.hypot(p[0] - p[k / 2 * 6], p[2] - p[k / 2 * 6 + 2]) / 2); } cams.add(cam()); }); return { vis, raio: +raio.toFixed(2) }; };
    const ligada = await pula(), texto = document.getElementById('habTremor').textContent;
    document.getElementById('habTremor').click();
    await espera(1);
    const desligada = await pula(), texto2 = document.getElementById('habTremor').textContent;
    document.getElementById('habTremor').click();
    // Ao pé de uma árvore de fruto, no outono: o tremor derruba.
    g.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 10 });
    await espera(1);
    const arv = g.arvoresFruto(40)[0], antes = JSON.stringify(g.frutos());
    if (arv) { g.corpo.porEm({ x: (arv.x + 1.5 - g.origem.x) * 32, y: (arv.z - g.origem.y) * 32 }); await espera(0.6); await pula(); }
    return { ligada, texto, desligada, texto2, arv: !!arv, antes, depois: JSON.stringify(g.frutos()) };
  });
  ok(r.ligada.vis > 0 && r.ligada.raio > 2, 'ligada, o pouso do bote abre o anel', r.ligada);
  ok(r.desligada.vis === 0 && /ON$/.test(r.texto) && /OFF$/.test(r.texto2), 'desligada no seletor, nada', [r.texto, r.texto2]);
  ok(r.arv && r.antes !== r.depois, 'o tremor derruba fruto', [r.antes, r.depois]);
}
export async function corpo({ page, ok }) {
  const r = await page.evaluate(async () => {
    const g = window.__GALAPAGO__, c = () => g.scene.getObjectByName('companheira');
    for (let i = 0; i < 200 && !c(); i++) await espera(0.05);
    const v = await vigia(14, () => { const p = c().position; return [p.x, p.y, p.z, g.world.wolf.root.position.x, g.world.wolf.root.position.z]; });
    const andou = v.slice(1).reduce((s, a, i) => s + Math.hypot(a[0] - v[i][0], a[2] - v[i][2]), 0), dela = Math.hypot(v.at(-1)[3] - v[0][3], v.at(-1)[4] - v[0][4]);
    const salto = Math.max(...v.slice(1).map((a, i) => Math.hypot(a[0] - v[i][0], a[2] - v[i][2])));
    return { andou: +andou.toFixed(1), dela: +dela.toFixed(2), salto: +salto.toFixed(2), caixa: [0, 1, 2].map((k) => [Math.min(...v.map((a) => a[k])).toFixed(1), Math.max(...v.map((a) => a[k])).toFixed(1)]), quadros: v.length };
  });
  ok(r.andou > 8 && r.dela < 0.1 && r.salto < 1.5, 'o segundo corpo anda o roteiro sozinho, com ela parada', r);
  const t = await page.evaluate(async () => {
    const g = window.__GALAPAGO__, c = () => g.scene.getObjectByName('companheira'), o0 = JSON.stringify(g.origem), p0 = c().position.toArray();
    // Logo além da margem em que a janela troca: ele continua dentro da nova.
    g.corpo.porEm({ x: (g.janela.largura - 22) * 32, y: g.corpo.pos.y });
    const t0 = performance.now(); let max = 0, ant = c().position.toArray();
    while (performance.now() - t0 < 45000 && JSON.stringify(g.origem) === o0) { await espera(0); const p = c().position.toArray(); max = Math.max(max, Math.hypot(p[0] - ant[0], p[2] - ant[2])); ant = p; }
    await vigia(1.5, () => { const p = c().position.toArray(); max = Math.max(max, Math.hypot(p[0] - ant[0], p[2] - ant[2])); ant = p; });
    const vivo = ant; await vigia(3, () => { const p = c().position.toArray(); max = Math.max(max, Math.hypot(p[0] - ant[0], p[2] - ant[2])); ant = p; }); return { visivel: c().visible, origem: [o0, JSON.stringify(g.origem)], depois: ant.map(Math.round), trocou: JSON.stringify(g.origem) !== o0, max: +max.toFixed(2), de: p0.map(Math.round), ate: ant.map(Math.round) };
  });
  ok(t.trocou && t.visivel && t.max > 0 && t.max < 1.5, 'a janela troca e ele não pula no mundo', t);
}
export async function corpo2(a) {
  await corpo(a);
  const r = await a.page.evaluate(async () => {
    const g = window.__GALAPAGO__, c = g.scene.getObjectByName('companheira'), s = g.superficie, velha = s.lamaEm, em = [];
    s.lamaEm = (x, z) => { em.push([x, z]); return velha.call(s, x, z); };
    await espera(6);
    delete s.lamaEm;
    const w = g.world.wolf.root.position, perto = (o) => em.filter(([x, z]) => Math.hypot(x - o.x, z - o.z) < 12).length;
    return { perguntas: em.length, dele: perto(c.position), dela: perto(w) };
  });
  a.ok(r.dele > 5, 'a pata dele pergunta a lama e marca', r);
}
export async function botao({ page, ok }) {
  const r = await page.evaluate(async () => {
    const p = window.__GALAPAGO__.scene.getObjectByName('poeira');
    await espera(1.5);
    const antes = p.visible;
    document.getElementById('testePoeira').click();
    return { antes, max: Math.max(...await vigia(0.6, () => (p.visible ? p.geometry.drawRange.count : 0))) };
  });
  ok(!r.antes && r.max >= 50, 'o botão de ⚙ levanta pó em volta', r);
}
