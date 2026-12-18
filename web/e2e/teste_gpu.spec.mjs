import { expect, test } from '@playwright/test';

// TESTE DE GPU (MEDIÇÃO): o teste roda inteiro no jogo real (SwiftShader), devolve
// o jogo exatamente como estava e o quadro desenhado depois é o de antes, byte a
// byte. Relógio virtual (`page.clock`): o jogo só anda quando a prova manda, então
// o quadro de antes e o de depois são do mesmo instante. Com o relógio virtual os
// tempos medidos são 0 (o `performance.now` não anda dentro do quadro): esta prova
// confere sequência, restauração e imagem, não números.
test('TESTE DE GPU: roda inteiro, cancela pelo botão e restaura o jogo (0 bytes de diferença)', async ({ page }) => {
  // 15 min, como o resto (playwright.config.mjs): o run 521 cortou aos 7 min num
  // runner lento (smoke a 7,3 min); localmente a prova leva ~2 min.
  test.setTimeout(900_000);
  const errors = [];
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
  // A janela termina de montar (sem shift nem preparo pendente) com o relógio andando.
  await expect.poll(() => page.evaluate(() => {
    const c = window.__GALAPAGO__.cenaJanela;
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto') && !!c;
  }), { timeout: 180_000 }).toBe(true);
  // Para o relógio virtual logo adiante (pauseAt corre até lá disparando os quadros).
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5000);

  // O estado que o teste mexe, e o quadro parado lido inteiro (hash + bytes guardados).
  await page.addScriptTag({ content: `
    window.__estadoGpu = () => {
      const g = window.__GALAPAGO__;
      const cena = g.world.group.parent;
      const vis = [];
      cena.traverse((o) => vis.push(o.visible ? 1 : 0));
      const u = g.pipeline.uniforms;
      return {
        otim: JSON.stringify(g.otim),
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
      g.testeGpu.desenharParado();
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
  const tocar = (id) => page.evaluate((i) => document.getElementById(i).click(), id);
  const antes = await page.evaluate(() => {
    window.__A = window.__quadroParado();
    // O mesmo quadro duas vezes: o desenho parado é determinístico.
    const de_novo = window.__diferenca(window.__A, window.__quadroParado());
    const naoVazio = window.__A.some((v, i) => i % 4 !== 3 && v > 0);
    return { estado: window.__estadoGpu(), de_novo, naoVazio, bytes: window.__A.length };
  });
  expect(antes.naoVazio).toBe(true);
  expect(antes.de_novo).toBe(0);

  await test.step('o botão abre o teste e cancela; tudo volta', async () => {
    await tocar('config');
    await expect(page.locator('#configPanel')).toHaveClass(/on/);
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

  await test.step('o teste inteiro: todas as etapas, referência 3×, restaurado e o mesmo quadro', async () => {
    const inicio = await page.evaluate(() => {
      const g = window.__GALAPAGO__;
      window.__B = null;
      g.testeGpu.aoFim = () => { window.__B = window.__quadroParado(); window.__estadoFim = window.__estadoGpu(); };
      g.testeGpu.iniciar({
        aquecerMs: 0, aquecerQuadros: 1, medirMs: 0, medirQuadros: 2, esperaMaxMs: 0,
        // 2 blocos (referência, etapa) de 1 quadro: o CI desenha ~1–2 s por quadro.
        intercalado: { blocos: 2, quadros: 1, descartar: 0 },
      });
      return g.testeGpu.teste.progresso.total;
    });
    // ALTA: 54 etapas (AC17: saíram 3 da água que não mediam nada, e as 3 da chuva só entram com poças ou chovendo — aqui céu limpo; FL1: o sub-bosque a mais; sombra ×11 com a faixa esmaecendo do AC13, grama ×5, copas ×6 (RT2: a copa inteira no mapa do AC15 saiu), vento das árvores parado (B50c), opacos sem ordem, sem mediump, flora, flora-recorte, troncos, água ×6 (água, luz da água, reflexo só do céu, 16 passos, cáustica nova, sem R8/B45), chão,
    // céu, feixes, névoa, nitidez, partículas, microfauna (B51c), cenário vivo, mancha dos cogumelos e sombra das moitas da beira (R14b; R14c tirou a mancha das plantas),
    // lobo, AC20 ×6: grama recortada, grama da frente, opacos antes da grama e troncos, plantas e chão fora da sombra;
    // resolução ×2), cada uma em 2 blocos (referência, etapa), + a referência longa.
    expect(inicio).toBe(109);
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
    expect([...visto].sort()).toEqual([
      'agua', 'agua-caustica-nova', 'agua-luz', 'agua-reflexo-16-passos', 'agua-reflexo-ceu', 'agua-sem-r8-b45', 'arvores-campo-parado', 'cenario-vivo', 'ceu', 'chao', 'copa-com-cartao-ajustado', 'copas', 'copas-fora-da-sombra', 'copas-sem-prepasse', 'copas-sem-vento', 'copas-sombra-1-amostra', 'dpr-1', 'dpr-1.5', 'feixes', 'flora', 'flora-recorte', 'grama',
      'grama-sem-cartao-ajustado', 'grama-sem-lamina-minima', 'grama-sem-prepasse', 'grama-sem-sombra-junco', 'lobo', 'mancha-pontos', 'microfauna', 'nevoa', 'nitidez', 'opacos-sem-ordem', 'particulas', 'ref', 'sem-mediump', 'sombra', 'sombra-andando',
      'sombra-caixa', 'sombra-d24', 'sombra-esmaecendo', 'sombra-frag', 'sombra-l5', 'sombra-mapa-2048', 'sombra-mapa-3072', 'sombra-moitas-beira', 'sombra-p0', 'sombra-p1', 'sub-bosque-fl1', 'troncos',
      'vis-grama-frente', 'vis-grama-recorte', 'vis-opacos-antes-da-grama', 'vis-sombra-sem-chao', 'vis-sombra-sem-plantas', 'vis-sombra-sem-troncos',
    ]);
    expect(fim.estadoFim).toEqual(antes.estado);
    expect(fim.dif).toBe(0);
    const reg = fim.registro;
    expect(reg).toMatchObject({ estado: 'fim', estavel: expect.any(Boolean), erros: [], qualidade: 'alta' });
    expect(reg.versao).toMatch(/^0\.\d+\.(\d+|dev)$/);
    expect(reg.dispositivo).toBeTruthy();
    expect(reg.resultado.referencias).toHaveLength(3);
    expect(reg.resultado.etapas).toHaveLength(54);
    for (const e of reg.resultado.etapas) expect(e.quadros).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#testeGpuResultado table tr')).toHaveCount(56);
    await expect(page.locator('#testeGpuResultado')).toContainText('teste_gpu no COPIAR REGISTRO');
  });

  await test.step('o jogo volta a andar depois do teste', async () => {
    const t0 = await page.evaluate(() => window.__GALAPAGO__.tempo.segundos);
    await page.clock.runFor(500);
    expect(await page.evaluate(() => window.__GALAPAGO__.tempo.segundos)).toBeGreaterThan(t0);
  });

  expect(errors).toEqual([]);
});
