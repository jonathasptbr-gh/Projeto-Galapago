import { expect, test } from '@playwright/test';
import { desenhar, pararRelogio } from './sem_desenho.mjs';

// TESTE DE GPU (MEDIÇÃO): o teste roda inteiro no jogo real (SwiftShader), devolve
// o jogo exatamente como estava e o quadro desenhado depois é o de antes, byte a
// byte. Relógio virtual (`page.clock`): o jogo só anda quando a prova manda, então
// o quadro de antes e o de depois são do mesmo instante. Com o relógio virtual os
// tempos medidos são 0 (o `performance.now` não anda dentro do quadro): esta prova
// confere sequência, restauração e imagem, não números.
// Cada teste vem com o jogo aberto do zero: no CI eles se repartem entre os jobs.
let errors, antes, tocar;

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  // Tela pequena: o SwiftShader desenha mais rápido e a prova é a mesma.
  await page.setViewportSize({ width: 240, height: 420 });
  await page.clock.install();
  await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  // Até o relógio parar ninguém olha a imagem: desenhar esses ~300 quadros levava minutos no CI.
  await desenhar(page, false);
  // A janela termina de montar (sem shift nem preparo pendente) com o relógio andando.
  await expect.poll(() => page.evaluate(() => {
    const c = window.__GALAPAGO__.cenaJanela;
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto') && !!c;
  }), { timeout: 180_000 }).toBe(true);
  // Para o relógio virtual logo adiante (pauseAt corre até lá disparando os quadros).
  await pararRelogio(page);
  await desenhar(page, true);

  // O estado que o teste mexe, e o quadro parado lido inteiro (hash + bytes guardados).
  await page.addScriptTag({ content: `
    window.__estadoGpu = () => {
      const g = window.__GALAPAGO__;
      const cena = g.world.group.parent;
      const vis = [];
      // Os frutos se recortam pela vista de cada quadro: fora dela fica o recorte da última que os viu.
      cena.traverse((o) => { if (o.name !== 'frutos' && o.name !== 'cogumelos') vis.push(o.visible ? 1 : 0); });
      const u = g.pipeline.uniforms;
      return {
        otim: JSON.stringify(g.otim),
        espelho: JSON.stringify([g.aguaEspelho.cada, g.aguaEspelho.comoGirando]),
        dpr: g.pipeline.dpr,
        tamanho: g.pipeline.getSize(),
        mapa: g.world.sun.shadow.mapSize.x,
        autoUpdate: g.pipeline.renderer.shadowMap.autoUpdate,
        visiveis: vis.join(''),
        bruma: u.uBrumaForca.value,
        tilt: u.uTilt.value,
        feixes: u.uFeixesDens.value,
      };
    };
    window.__quadroParado = () => {
      const g = window.__GALAPAGO__;
      g.invalidarSombra('e2e');
      // Parado, o espelho de plantas só se refaz de vez em quando: a foto o refaz, como a sombra.
      const { cada } = g.aguaEspelho;
      g.aguaEspelho.cada = { girando: 1, andando: 1, parado: 1 };
      g.testeGpu.desenharParado();
      g.aguaEspelho.cada = cada;
      const gl = g.pipeline.renderer.getContext();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    window.__diferenca = (a, b) => {
      if (!a || !b || a.length !== b.length) return -1;
      let n = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
      return n;
    };
  ` });

  // Com o relógio parado o clique do Playwright espera quadros de animação que não vêm:
  // o toque é o `click()` do próprio botão (o mesmo evento que o dedo gera).
  tocar = (id) => page.evaluate((i) => document.getElementById(i).click(), id);
  antes = await page.evaluate(() => {
    window.__A = window.__quadroParado();
    // O mesmo quadro duas vezes: o desenho parado é determinístico.
    const de_novo = window.__diferenca(window.__A, window.__quadroParado());
    const naoVazio = window.__A.some((v, i) => i % 4 !== 3 && v > 0);
    return { estado: window.__estadoGpu(), de_novo, naoVazio, bytes: window.__A.length };
  });
  expect(antes.naoVazio).toBe(true);
  expect(antes.de_novo).toBe(0);
  await tocar('config');
  await expect(page.locator('#configPanel')).toHaveClass(/on/);
});

test.afterEach(() => expect(errors).toEqual([]));

test('TESTE DE GPU: o botão abre o teste e cancela; tudo volta (0 bytes de diferença)', async ({ page }) => {
  // O botão mora em MEDIÇÃO E TESTES; abrir a categoria não mexe no teste.
  await expect(page.locator('#grupoMedicao #testeGpu')).toHaveText('TESTE DE GPU');
  await page.evaluate(() => { document.getElementById('grupoMedicao').open = true; });
  // Opções curtas antes do clique (o botão usa as opções do teste).
  await page.evaluate(() => Object.assign(window.__GALAPAGO__.testeGpu.teste.opcoes,
    { aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0 }));
  await tocar('testeGpu');
  await expect(page.locator('#testeGpu')).toHaveText(/CANCELAR TESTE/);
  // Até a 3ª etapa estar aplicada (a 2ª pode trocar o mapa de sombra).
  for (let k = 0; k < 80; k++) {
    const p = await page.evaluate(() => window.__GALAPAGO__.testeGpu.teste.progresso.feito);
    if (p >= 3) break;
    await page.clock.runFor(16);
  }
  expect(await page.evaluate(() => window.__GALAPAGO__.testeGpu.teste.estado)).toBe('medindo');
  await page.evaluate(() => {
    window.__GALAPAGO__.testeGpu.aoFim = () => { window.__B = window.__quadroParado(); };
  });
  await tocar('testeGpu');
  expect(await page.evaluate(() => window.__GALAPAGO__.testeGpu.teste.estado)).toBe('interrompido');
  await expect(page.locator('#testeGpuResultado')).toContainText('interrompido (cancelado)');
  await expect(page.locator('#testeGpu')).toHaveText('TESTE DE GPU');
  const depois = await page.evaluate(() => ({ estado: window.__estadoGpu(), dif: window.__diferenca(window.__A, window.__B) }));
  expect(depois.estado).toEqual(antes.estado);
  expect(depois.dif).toBe(0);
});

test('TESTE DE GPU: girar a tela no meio para o teste, e o jogo fica com o alvo e a sombra da tela nova', async ({ page }) => {
  const deitado = { width: 420, height: 240 }, em_pe = { width: 240, height: 420 };
  const daTela = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, s = g.world.sun.shadow, c = s.camera;
    return { largura: innerWidth, dpr: g.pipeline.dpr, alvo: g.pipeline.getSize(), mapa: [s.mapSize.x, s.mapSize.y], caixa: [c.left, c.right, c.top, c.bottom], otim: JSON.stringify(g.otim) };
  });
  const girar = async (tela) => {
    // O `innerWidth` muda antes de o evento chegar ao jogo: espera o evento, que o jogo ouve primeiro.
    await page.evaluate((w) => {
      window.__girou = new Promise((r) => { window.addEventListener('resize', function ouvir() { if (innerWidth === w) { window.removeEventListener('resize', ouvir); r(); } }); });
    }, tela.width);
    await page.setViewportSize(tela);
    await page.evaluate(() => window.__girou);
    return daTela();
  };
  // Sem teste nenhum, o que o jogo usa de cada lado.
  const sozinho = await girar(deitado);
  const volta = await girar(em_pe);
  expect(sozinho.mapa).not.toEqual(volta.mapa);
  await page.evaluate(() => window.__GALAPAGO__.testeGpu.iniciar({ aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0, intercalado: null, rajada: 1 }, ['sombra-caixa']));
  for (let k = 0; k < 80 && !(await page.evaluate(() => window.__GALAPAGO__.testeGpu.teste.itemAtual?.etapa)); k++) await page.clock.runFor(16);
  expect(await page.evaluate(() => window.__GALAPAGO__.testeGpu.teste.itemAtual?.etapa?.id)).toBe('sombra-caixa');
  const depois = await girar(deitado);
  expect(await page.evaluate(() => [window.__GALAPAGO__.testeGpu.teste.estado, window.__GALAPAGO__.testeGpu.teste.motivo])).toEqual(['interrompido', 'a tela girou ou mudou de tamanho']);
  expect(depois).toEqual(sozinho);
});

test('CARGA FIXA: desenha de verdade, a amostra não cria programa nem textura e devolve o alvo', async ({ page }) => {
  const r = await page.evaluate(() => {
    const g = window.__GALAPAGO__, c = g.testeGpu.carga, rd = g.pipeline.renderer, gl = rd.getContext();
    const conta = () => [rd.info.programs.length, rd.info.memory.textures, rd.info.memory.geometries];
    c.preparar();
    const antes = conta(), alvo = rd.getRenderTarget();
    c.amostra();
    const depois = conta(), voltou = rd.getRenderTarget() === alvo;
    const px = new Uint8Array(4 * 64 * 64);
    rd.readRenderTargetPixels(c.pecas.alvos[c.lado], 0, 0, 64, 64, px);
    return { antes, depois, voltou, tons: new Set(px).size, erro: gl.getError() };
  });
  expect(r.depois).toEqual(r.antes);
  expect(r).toMatchObject({ voltou: true, erro: 0 });
  // Cada pixel leu o ruído: nada de cor única.
  expect(r.tons).toBeGreaterThan(20);
});

// Todas as etapas, um sexto em cada teste: uma a cada seis, na ordem do jogo.
const PARTES = 6;
for (let parte = 0; parte < PARTES; parte++) test(`TESTE DE GPU: o sexto ${parte + 1} das etapas roda, referência 3×, e restaura o jogo (0 bytes de diferença)`, async ({ page }) => {
  // As etapas são as que o jogo pôs na fila (`etapasDoJogo`, pelo perfil e pela
  // cena): etapa nova não mexe aqui. A prova é que cada uma roda, sai no
  // resultado e devolve o jogo como estava.
  const { total, todas, etapas } = await page.evaluate(([parte, PARTES]) => {
    const g = window.__GALAPAGO__;
    // A fila inteira, lida sem rodar nenhuma etapa.
    g.testeGpu.iniciar();
    const ids = () => [...new Set(g.testeGpu.teste.seq.flatMap((i) => (i.etapa ? [i.etapa.id] : [])))];
    const todas = ids();
    g.testeGpu.interromper('lista lida');
    window.__B = null;
    g.testeGpu.aoFim = () => { window.__B = window.__quadroParado(); window.__estadoFim = window.__estadoGpu(); };
    g.testeGpu.iniciar({
      aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0,
      // 2 blocos (referência, etapa) de 1 quadro: o CI desenha ~1–2 s por quadro.
      intercalado: { blocos: 2, quadros: 1, descartar: 0 },
      // Uma das partes, a que anda, vai em rajada, como no aparelho.
      rajada: todas.indexOf('sombra-andando') % PARTES === parte ? 2 : 1,
    }, todas.filter((_, i) => i % PARTES === parte));
    return { total: g.testeGpu.teste.progresso.total, todas, etapas: ids() };
  }, [parte, PARTES]);
  expect(etapas).toEqual(todas.filter((_, i) => i % PARTES === parte));
  // Uma de cada parte da lista; com céu limpo, as das poças ficam de fora.
  expect(todas).toEqual(expect.arrayContaining(['sombra', 'grama', 'copas', 'agua', 'agua-reflexo-ceu', 'ceu', 'lobo', 'quadro-vazio', 'passe-final', 'sombra-andando', 'dpr-1', 'dpr-1.5']));
  expect(todas).not.toContain('agua-caustica-nova');
  expect(todas).not.toContain('agua-sem-pocas');
  // As do TESTE DA ÁGUA são só dele.
  for (const id of ['agua-enxuta', 'agua-lastro', 'copa-sem-furo']) expect(todas).not.toContain(id);
  // Cada etapa em 2 blocos (referência, etapa), mais a referência longa.
  expect(total).toBe(2 * etapas.length + 1);
  const visto = new Set();
  for (let k = 0; k < 900; k++) {
    const s = await page.evaluate(() => {
      const t = window.__GALAPAGO__.testeGpu.teste;
      return { estado: t.estado, item: t.itemAtual?.etapa?.id ?? (t.itemAtual ? 'ref' : null) };
    });
    if (s.item) visto.add(s.item);
    if (s.estado !== 'medindo' && s.estado !== 'esperando') break;
    await page.clock.runFor(16);
  }
  const fim = await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    return {
      estado: g.testeGpu.teste.estado,
      motivo: g.testeGpu.teste.motivo,
      registro: JSON.parse(g.registro()).teste_gpu,
      dif: window.__diferenca(window.__A, window.__B),
      estadoFim: window.__estadoFim,
    };
  });
  expect(fim.estado).toBe('fim');
  expect(fim.motivo).toBeNull();
  expect([...visto].sort()).toEqual([...etapas, 'ref'].sort());
  expect(fim.estadoFim).toEqual(antes.estado);
  expect(fim.dif).toBe(0);
  const reg = fim.registro;
  expect(reg).toMatchObject({ estado: 'fim', estavel: expect.any(Boolean), erros: [], qualidade: 'alta' });
  expect(reg.versao).toMatch(/^0\.\d+\.(\d+|dev)$/);
  expect(reg.dispositivo).toBeTruthy();
  expect(reg.resultado.referencias).toHaveLength(3);
  expect(reg.resultado.etapas.map((e) => e.id)).toEqual(etapas);
  for (const e of reg.resultado.etapas) expect(e.quadros).toBeGreaterThanOrEqual(1);
  await expect(page.locator('#testeGpuResultado table tr')).toHaveCount(etapas.length + 2);
  await expect(page.locator('#testeGpuResultado')).toContainText('teste_gpu no COPIAR REGISTRO');

  // O jogo volta a andar depois do teste.
  const t0 = await page.evaluate(() => window.__GALAPAGO__.tempo.segundos);
  await page.clock.runFor(500);
  expect(await page.evaluate(() => window.__GALAPAGO__.tempo.segundos)).toBeGreaterThan(t0);
});
