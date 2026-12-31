import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';
import gestos from '../../dados/gestos.json' with { type: 'json' };

// MA3: o Worker monta o chão da montanha. Um ciclo de importação
// já o impediu de abrir, e o jogo parava no carregamento sem que nenhum teste de
// tela notasse. Aqui o TELEPORTE leva à montanha e a janela chega por ele.
test('MONTANHA: o teleporte chega e a janela vem do Worker, sem erro', async ({ page }) => {
  const erros = [], janelas = [];
  let plano = false, travessias = false;
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
    if (t.startsWith('GALAPAGO_MONTANHA')) {
      plano = true;
      travessias ||= t.includes('travessias: true');
    }
    if (/^GALAPAGO_JANELA\b/.test(t)) Promise.all(m.args().map((a) => a.jsonValue())).then(([, d]) => janelas.push(d)).catch(() => {});
  });
  // O pedido do plano sai 6 s depois: o toque chega sempre antes da resposta.
  await page.addInitScript(() => {
    const enviar = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...resto) {
      if (m && typeof m === 'object' && 'formasDe' in m) setTimeout(() => enviar.call(this, m, ...resto), 6000);
      else enviar.call(this, m, ...resto);
    };
  });
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);

  const lugar = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro()), [x, z] = r.janela.origem;
    return { x: x + r.corpo.pos[0] / 32, z: z + r.corpo.pos[1] / 32, origem: [x, z] };
  });
  // MA4: tocado antes de o plano da montanha chegar do Worker, o botão espera por ele.
  const antes = await lugar();
  // Com uma ida em curso, outro botão não faz nada.
  const rotulos = await page.evaluate(() => ['ir_montanha', 'ir_campo'].map((id) => {
    const b = document.getElementById(id);
    b.click();
    return b.textContent;
  }));
  expect(rotulos).toEqual(['MONTANHA: PROCURANDO…', 'CAMPO']);
  expect(plano).toBe(false);
  await expect(page.locator('#ir_montanha')).toHaveText('MONTANHA: NO PÉ', { timeout: 180_000 });
  expect(plano, 'o plano da montanha chega do Worker').toBe(true);
  await expect(page.locator('#loading'), 'a tela de espera sai').toHaveClass(/off/);
  await expect.poll(async () => {
    const d = await lugar();
    return Math.hypot(d.x - antes.x, d.z - antes.z) > 100 && String(d.origem) !== String(antes.origem);
  }, { message: 'a janela troca para a montanha', timeout: 180_000 }).toBe(true);
  // A troca usou a janela preparada pelo Worker, não o caminho síncrono (que não tem `prefetchMs`).
  await expect.poll(() => janelas.some((d) => d?.prefetch === true && d.prefetchMs?.worker > 0), { message: 'a janela da montanha vem do Worker', timeout: 180_000 }).toBe(true);
  // B115: depois do plano, o mesmo Worker manda as travessias dos rios, que o plantio na página lê.
  await expect.poll(() => travessias, { message: 'as travessias chegam do Worker', timeout: 180_000 }).toBe(true);
  expect(erros).toEqual([]);
});

/** O raio do joystick na tela (px de CSS). */
const RAIO_PX = (gestos.limiares.joystick_limite_mm * 160) / 25.4;

// PT1: o dedo de verdade não acerta as pedras: o traço passa a 1 u delas, tremendo, e ela atravessa aos pulos assim mesmo.
for (const [camera, perto] of [['', false], [', com a câmera no fim da pinça', true]]) test(`TRAVESSIA DE PEDRAS: o dedo passa ao lado das pedras e ela atravessa pulando nelas${camera}`, async ({ page }) => {
  test.setTimeout(600_000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  await semDesenho(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => {
    localStorage.setItem('galapago-camera-auto', '0');
  });
  await page.goto('/?semente=42&montanha=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__, l = g.lugarDaMontanha('travessia'), o = g.janela.origem;
    g.corpo.porEm({ x: (l.x - o[0]) * 32, y: (l.z - o[1]) * 32 });
    g.corpo.olhar = { x: l.olhar[0], y: l.olhar[1] };
    g.rig.yaw = Math.atan2(-l.olhar[0], -l.olhar[1]);
  });
  // As travessias da janela chegam ao corpo com os colisores do chunk; a mais perto dela é a do lugar.
  await expect.poll(() => page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo, d = (p) => Math.hypot(p.x - c.pos.x, p.y - c.pos.y);
    const t = (c._religado?.col?.travessias ?? []).filter((k) => k.ponte).sort((p, q) => Math.min(d(p.a), d(p.b)) - Math.min(d(q.a), d(q.b)))[0];
    if (!t || Math.min(d(t.a), d(t.b)) > 8 * 32) return false;
    const [a, b] = d(t.a) < d(t.b) ? [t.a, t.b] : [t.b, t.a], l = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    const em = (q, e) => ({ x: a.x + ux * q - uy * e, y: a.y + uy * q + ux * e });
    // Lugar no mundo: a janela pode trocar no meio.
    const o = window.__GALAPAGO__.janela.origem, mundo = (p) => ({ x: o[0] + p.x / 32, z: o[1] + p.y / 32 });
    window.__pt1 = { n: t.passos.length, passos: t.passos.map(mundo), alvos: [em(-24, 32), em(l / 2, 32), em(l + 48, 32)].map(mundo), pisou: [], raio: t.raio / 32 };
    const passo = c.passo.bind(c);
    c.passo = (...x) => {
      const r = passo(...x), p = mundoDe();
      if (!c.noAr()) window.__pt1.passos.forEach((k, i) => { if (Math.hypot(k.x - p.x, k.z - p.z) <= window.__pt1.raio && !window.__pt1.pisou.includes(i)) window.__pt1.pisou.push(i); });
      return r;
    };
    const mundoDe = () => { const w = window.__GALAPAGO__.janela.origem; return { x: w[0] + c.pos.x / 32, z: w[1] + c.pos.y / 32 }; };
    return true;
  }), { message: 'a travessia do lugar está no corpo', timeout: 120_000 }).toBe(true);

  if (perto) {
    await page.evaluate(() => window.__GALAPAGO__.rig.setHeight(0));
    await expect.poll(() => page.evaluate(() => Number.isFinite(window.__GALAPAGO__.rig.camera.olho)), { message: 'a perspectiva está ligada' }).toBe(true);
  }
  const cdp = await page.context().newCDPSession(page);
  const toque = (type, p, timestamp) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ ...p, id: 1 }] : [], timestamp });
  // O dedo vai para onde, na tela, fica o próximo alvo a partir da ponta do traço, com o tremor de quem não mira.
  // `andou`: antes de o traço aparecer, quanto ele já rendeu no chão (m), a partir dela.
  const rumo = (i, andou = { x: 0, z: 0 }) => page.evaluate(([k, ja]) => {
    const g = window.__GALAPAGO__, c = g.corpo, w = g.janela.origem, o = c.traco.length ? w : [w[0] + ja.x, w[1] + ja.z], alvo = window.__pt1.alvos[k];
    const p = c.traco[c.traco.length - 1] ?? c.pos, de = { x: o[0] + p.x / 32, z: o[1] + p.y / 32 }, falta = Math.hypot(alvo.x - de.x, alvo.z - de.z);
    // A altura do chão em que o jogo lê o dedo.
    const y = -g.rig.plane.constant, tela = (x, z) => {
      const v = g.rig.camera.position.clone().set(x, y, z).project(g.rig.camera);
      return [v.x * innerWidth / 2, -v.y * innerHeight / 2];
    };
    const [ax, ay] = tela(de.x, de.z), [bx, by] = tela(de.x + (alvo.x - de.x) / falta, de.z + (alvo.z - de.z) / falta), l = Math.hypot(bx - ax, by - ay);
    return { falta, x: (bx - ax) / l, y: (by - ay) / l, pxPorM: l, rumo: { x: (alvo.x - de.x) / falta, z: (alvo.z - de.z) / falta } };
  }, [i, andou]);
  const dedo = { x: 180, y: 520 }, tocou = { ...dedo };
  let alvo = 0, k = 0;
  const andar = (r) => {
    const passo = Math.min(8, 4 + r.falta * 4), treme = Math.sin(k * 2.1) * 2;
    dedo.x += r.x * passo - r.y * treme;
    dedo.y += r.y * passo + r.x * treme;
    return passo;
  };
  // Perto do toque o dedo é o joystick, que a leva pela água: quem quer as pedras desenha, e sai do raio depressa.
  const comeco = [], andou = { x: 0, z: 0 };
  for (; k < 100 && Math.hypot(dedo.x - tocou.x, dedo.y - tocou.y) < RAIO_PX + 8; k++) {
    const r = await rumo(alvo, andou);
    if (r.falta < 0.5) { alvo++; continue; }
    // O ganho do traço: o dobro para os lados e para baixo (`fatorSensibilidade`).
    const m = (andar(r) * (1 + Math.max(Math.abs(r.x), r.y, 0))) / r.pxPorM;
    andou.x += r.rumo.x * m;
    andou.z += r.rumo.z * m;
    comeco.push({ ...dedo });
  }
  const t0 = Date.now() / 1000 - 0.2;
  await Promise.all([toque('touchStart', tocou, t0), ...comeco.map((p, i) => toque('touchMove', p, t0 + (0.08 * (i + 1)) / comeco.length))]);
  await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.traco.length), { message: 'o traço apareceu' }).toBeGreaterThan(1);
  for (; k < 400 && alvo < 3; k++) {
    const r = await rumo(alvo);
    if (r.falta < 0.5) { alvo++; continue; }
    andar(r);
    await toque('touchMove', dedo);
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(ok)));
  }
  expect(alvo, 'o dedo chegou à outra margem').toBe(3);
  await toque('touchEnd');
  await expect.poll(() => page.evaluate(() => window.__pt1.pisou.length === window.__pt1.n && !window.__GALAPAGO__.corpo.emRota()), { message: 'pisou em todas as pedras e chegou', timeout: 180_000 }).toBe(true);
  expect(erros).toEqual([]);
});
