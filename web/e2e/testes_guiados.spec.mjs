import { expect, test } from '@playwright/test';

// T1/T1b — TESTES GUIADOS em sessão única: jogo real (SwiftShader), tela de
// celular em retrato. ⚙ › TESTES GUIADOS mostra os lotes pendentes e um
// COMEÇAR; o cartão diz "PASSO n DE N"; o passo cita botões de outra seção de
// ⚙ (SOBREVIVÊNCIA no RT2); REPETIR O LUGAR volta ao ponto; SAIR guarda e
// CONTINUAR retoma; ◂ volta um passo; no fim, UM resultado com todos os lotes
// (a versão em jogo no cabeçalho), copiado e baixado; nada fica pendente.
// Com GALAPAGO_CAPTURAS=<pasta> grava o cartão, as opções e o resumo.
test('testes guiados: uma sessão com todos os lotes, sair e continuar, um resultado só', async ({ page, context }) => {
  test.setTimeout(900_000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  const capturas = process.env.GALAPAGO_CAPTURAS;
  const capturar = async (nome) => {
    if (capturas) await page.screenshot({ path: `${capturas}/${nome}.png` });
  };
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo._autoEspera = 1e9;
    g.corpo.autonomia = 'parado';
  });
  const janelaParada = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto');
  });
  await expect.poll(janelaParada, { timeout: 180_000 }).toBe(true);
  const versaoJogo = (await page.locator('#versaoInfo').textContent()).replace('VERSÃO ', '').trim();

  const cartao = page.locator('#guiadoCartao');
  const progresso = page.locator('#guiadoProgresso');
  const abrirGuiados = async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await page.locator('#configPanel summary', { hasText: 'TESTES GUIADOS' }).click();
  };
  const responder = async (opcao, texto) => {
    await page.locator('#guiadoResponder').click();
    const folha = page.locator('#guiadoFolha');
    await expect(folha).toBeVisible();
    await folha.locator(`.guiadoOpcao[data-opcao="${opcao}"]`).click();
    await expect(folha.locator(`.guiadoOpcao[data-opcao="${opcao}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#guiadoCampo').fill(texto);
    return folha;
  };
  let total = 0;
  /** O lote do passo 3 (o primeiro do primeiro lugar da sessão: a ordem dos arquivos; hoje o AC15, ao pé da árvore). */
  let lote2 = '';
  let lote3 = '';

  await test.step('⚙ › TESTES GUIADOS: um COMEÇAR para todos os lotes; sem teste avulso', async () => {
    await abrirGuiados();
    await expect(page.locator('#guiadosSessaoInfo')).toContainText(/\d+ LOTES · \d+ PASSOS: /);
    await expect(page.locator('#guiadosLista .guiadoItem')).toHaveCount(1);
    const comecar = page.locator('#guiadosComecar');
    const rotulo = await comecar.textContent();
    expect(rotulo).toMatch(/^COMEÇAR \(\d+ PASSOS\)$/);
    total = Number(/\((\d+)/.exec(rotulo)[1]);
    expect(total).toBeGreaterThanOrEqual(8);
    await comecar.click();
    await expect(page.locator('#configPanel')).not.toHaveClass(/\bon\b/);
    await expect(cartao).toBeVisible();
    // Primeiro os passos que ficam onde ela está (RT2: a barra), com o botão de outra seção de ⚙.
    await expect(progresso).toHaveText(`PASSO 1 DE ${total} · RT2`);
    await expect(cartao.locator('.guiadoBotaoVersao[data-alvo="sobrevivencia"]')).toHaveText(/^SOBREVIVÊNCIA: /);
    await capturar('t1b_cartao');
  });

  await test.step('o cartão recolhe e volta', async () => {
    await page.locator('#guiadoDobrar').click();
    await expect(cartao).toHaveClass(/recolhido/);
    await expect(cartao.locator('.guiadoTexto')).toHaveCount(0);
    await expect(page.locator('#guiadoResponder')).toBeVisible();
    await page.locator('#guiadoDobrar').click();
    await expect(cartao.locator('.guiadoTexto')).toBeVisible();
  });

  await test.step('RESPONDER no passo 1, AVANÇAR até o rio com pedra', async () => {
    const folha = await responder(2, 'sombra forte demais');
    await capturar('t1b_opcoes');
    await page.locator('#guiadoSalvar').click();
    await expect(folha).toBeHidden();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 2 DE ${total} · `));
    lote2 = (await progresso.textContent()).split(' · ')[1].replace(' ✓', '');
    await page.locator('#guiadoAvancar').click();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 3 DE ${total} · `));
    lote3 = (await progresso.textContent()).split(' · ')[1].replace(' ✓', '');
    expect(lote3).toMatch(/^[A-Z]+\d+[a-z]?$/);
    // O passo 3 já é de um lugar: o cartão diz qual (o botão do TELEPORTE que levou até ele).
    await expect(cartao).toHaveAttribute('data-lugar', /^[a-z-]+$/);
    await expect(cartao.locator('.guiadoLugar')).not.toBeEmpty();
  });

  await test.step('REPETIR O LUGAR volta ao ponto do passo', async () => {
    await expect.poll(janelaParada, { timeout: 180_000 }).toBe(true);
    const antes = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    await page.evaluate(() => { window.__GALAPAGO__.corpo.pos.x += 12; });
    await page.locator('#guiadoRepetir').click();
    const depois = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    expect(Math.hypot(depois.x - antes.x, depois.y - antes.y)).toBeLessThan(0.5);
  });

  await test.step('SAIR guarda onde parou; CONTINUAR retoma no mesmo passo', async () => {
    await page.locator('#guiadoSair').click();
    await expect(cartao).toBeHidden();
    await abrirGuiados();
    await expect(page.locator('#guiadosComecar')).toHaveText(`CONTINUAR · PASSO 3 DE ${total}`);
    await page.locator('#guiadosComecar').click();
    await expect(progresso).toHaveText(`PASSO 3 DE ${total} · ${lote3}`);
    // ◂ volta um passo (para refazer dentro da sessão).
    await page.locator('#guiadoAnterior').click();
    await expect(progresso).toHaveText(`PASSO 2 DE ${total} · ${lote2}`);
    await page.locator('#guiadoAvancar').click();
    await expect(progresso).toHaveText(`PASSO 3 DE ${total} · ${lote3}`);
    const folha = await responder(2, 'espuma clara demais na beira');
    await page.locator('#guiadoSalvar').click();
    await expect(folha).toBeHidden();
    await expect(progresso).toHaveText(new RegExp(`^PASSO 4 DE ${total} · `));
  });

  await test.step('AVANÇAR até o fim: o lugar que manda andar para no começo', async () => {
    for (let n = 4; n < total; n++) {
      await expect(progresso).toHaveText(new RegExp(`^PASSO ${n} DE ${total} · `));
      // Lugares cujo botão manda andar (nado, ponte, corrida): o teste para no começo.
      if (['nado-rio', 'nado-lago', 'ponte', 'arvore'].includes(await cartao.getAttribute('data-lugar'))) {
        await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.rota.length), { timeout: 10_000 }).toBe(0);
      }
      await page.locator('#guiadoAvancar').click();
    }
    await expect(progresso).toHaveText(new RegExp(`^PASSO ${total} DE ${total} · `));
    await expect(page.locator('#guiadoAvancar')).toHaveText('FIM');
    await page.locator('#guiadoAvancar').click();
  });

  await test.step('FIM: UM resultado com todos os lotes, a versão em jogo no cabeçalho; copia e baixa', async () => {
    const resumo = page.locator('#guiadoResumo');
    await expect(resumo).toBeVisible();
    await expect(cartao).toBeHidden();
    const texto = await page.locator('#guiadoTextoResultado').textContent();
    expect(texto.split('\n')[0]).toMatch(new RegExp(`^TESTES GUIADOS — versão do jogo ${versaoJogo.replace(/\./g, '\\.')} · `));
    expect(texto).toMatch(/^\d+ lotes · \d+ passos · 2 respondidos$/m);
    expect(texto).toMatch(/^\[RT2\] .* \(lote publicado na 0\.\d+\.\d+\)$/m);
    expect(texto).toMatch(new RegExp(`^\\[${lote3}\\] .* \\(lote publicado na 0\\.\\d+\\.\\d+\\)$`, 'm'));
    expect(texto).toContain('✎ sombra forte demais');
    expect(texto).toContain('✎ espuma clara demais na beira');
    // Um bloco por lote da sessão.
    expect((texto.match(/^\[/gm) ?? []).length).toBeGreaterThanOrEqual(2);
    await capturar('t1b_resumo');
    await page.locator('#guiadoCopiar').click();
    await expect(page.locator('#guiadoCopiar')).toHaveText('COPIADO ✓');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(texto);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#guiadoBaixar').click()]);
    expect(download.suggestedFilename()).toMatch(/^galapago-testes-guiados-0\.\d+\.[0-9a-z]+-\d{4}-\d\d-\d\d\.md$/);
    await page.locator('#guiadoFechar').click();
    await expect(resumo).toBeHidden();
  });

  await test.step('o resultado saiu: nada pendente, nada guardado', async () => {
    await abrirGuiados();
    await expect(page.locator('#guiadosLista')).toContainText('NENHUM TESTE PENDENTE NESTA VERSÃO.');
    await expect(page.locator('#guiadosComecar')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('galapago-guiados-sessao'))).toBeNull();
  });

  expect(errors).toEqual([]);
});
