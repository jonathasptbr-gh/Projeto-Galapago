import { expect, test } from '@playwright/test';

// T1 — TESTES GUIADOS: jogo real (SwiftShader), tela de celular em retrato.
// Abre ⚙ › TESTES GUIADOS, começa o B45b, responde um passo (opção + texto),
// confere que o lugar não manda andar e que REPETIR O LUGAR volta ao ponto,
// chega ao resumo, copia o resultado e baixa o .md; o teste sai dos pendentes.
// Com GALAPAGO_CAPTURAS=<pasta> grava o cartão, as opções e o resumo.
test('testes guiados: começa, responde, repete o lugar, copia e baixa o resultado', async ({ page, context }) => {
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
  await expect.poll(() => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro());
    return r.debug.pendente == null && (r.debug.pref == null || r.debug.pref.fase === 'pronto');
  }), { timeout: 180_000 }).toBe(true);

  const cartao = page.locator('#guiadoCartao');

  await test.step('⚙ › TESTES GUIADOS lista os pendentes; começar leva ao lugar e fecha o painel', async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await page.locator('#configPanel summary', { hasText: 'TESTES GUIADOS' }).click();
    const itens = page.locator('#guiadosLista .guiadoItem');
    await expect(itens.first()).toBeVisible();
    expect(await itens.count()).toBeGreaterThanOrEqual(5);
    await page.locator('#guiadosLista .guiadoItem[data-lote="B45b"]').click();
    await expect(page.locator('#configPanel')).not.toHaveClass(/\bon\b/);
    await expect(cartao).toBeVisible();
    await expect(cartao.locator('.guiadoTitulo')).toHaveText('TESTE B45b · 1/3');
    // O lugar veio do botão do TELEPORTE (o rótulo dele aparece no cartão).
    await expect(cartao.locator('.guiadoLugar')).toContainText('LOBO NO RIO COM PEDRA');
    await expect(cartao.locator('.guiadoBotaoVersao')).toHaveText(/RASTRO NA ÁGUA: B45/);
    await capturar('t1_cartao');
  });

  await test.step('o cartão recolhe e volta', async () => {
    await page.locator('#guiadoDobrar').click();
    await expect(cartao).toHaveClass(/recolhido/);
    await expect(cartao.locator('.guiadoTexto')).toHaveCount(0);
    await expect(page.locator('#guiadoResponder')).toBeVisible();
    await capturar('t1_cartao_recolhido');
    await page.locator('#guiadoDobrar').click();
    await expect(cartao.locator('.guiadoTexto')).toBeVisible();
  });

  await test.step('REPETIR O LUGAR volta ao ponto e à hora do passo', async () => {
    // A janela recentra depois do salto: mede com ela parada.
    await expect.poll(() => page.evaluate(() => JSON.parse(window.__GALAPAGO__.registro()).debug.pendente == null), { timeout: 180_000 }).toBe(true);
    const antes = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    await page.evaluate(() => { window.__GALAPAGO__.corpo.pos.x += 12; });
    await page.locator('#guiadoRepetir').click();
    const depois = await page.evaluate(() => ({ ...window.__GALAPAGO__.corpo.pos }));
    expect(Math.hypot(depois.x - antes.x, depois.y - antes.y)).toBeLessThan(0.5);
  });

  await test.step('RESPONDER: escolhe uma opção, escreve e avança', async () => {
    await page.locator('#guiadoResponder').click();
    const folha = page.locator('#guiadoFolha');
    await expect(folha).toBeVisible();
    await expect(folha.locator('.guiadoOpcao')).toHaveCount(4);
    await expect(folha.locator('.guiadoOpcao').first().locator('.guiadoRec')).toHaveText('RECOMENDADA');
    await folha.locator('.guiadoOpcao[data-opcao="2"]').click();
    await expect(folha.locator('.guiadoOpcao[data-opcao="2"]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#guiadoCampo').fill('espuma clara demais na beira');
    await capturar('t1_opcoes');
    await page.locator('#guiadoSalvar').click();
    await expect(folha).toBeHidden();
    await expect(cartao.locator('.guiadoTitulo')).toHaveText('TESTE B45b · 2/3');
  });

  await test.step('o lugar do nado não manda andar: ela fica parada no começo do trecho', async () => {
    await page.locator('#guiadoAvancar').click();
    await expect(cartao.locator('.guiadoTitulo')).toHaveText('TESTE B45b · 3/3');
    expect(await page.evaluate(() => window.__GALAPAGO__.corpo.rota.length)).toBe(0);
  });

  await test.step('FIM: o resumo copia e baixa o resultado', async () => {
    await page.locator('#guiadoAvancar').click();
    const resumo = page.locator('#guiadoResumo');
    await expect(resumo).toBeVisible();
    await expect(cartao).toBeHidden();
    const texto = await page.locator('#guiadoTextoResultado').textContent();
    expect(texto).toContain('TESTE GUIADO B45b');
    expect(texto).toContain('→ Forte demais');
    expect(texto).toContain('✎ espuma clara demais na beira');
    expect(texto).toContain('(pulado; recomendada era Sim)');
    await capturar('t1_resumo');
    await page.locator('#guiadoCopiar').click();
    await expect(page.locator('#guiadoCopiar')).toHaveText('COPIADO ✓');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(texto);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#guiadoBaixar').click()]);
    expect(download.suggestedFilename()).toMatch(/^galapago-teste-guiado-B45b-\d{4}-\d\d-\d\d\.md$/);
    await page.locator('#guiadoFechar').click();
    await expect(resumo).toBeHidden();
  });

  await test.step('o teste respondido sai dos pendentes', async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await page.locator('#configPanel summary', { hasText: 'TESTES GUIADOS' }).click();
    await expect(page.locator('#guiadosLista .guiadoItem.feito[data-lote="B45b"]')).toBeVisible();
    await expect(page.locator('#guiadosLista .guiadoItem:not(.feito)[data-lote="B45b"]')).toHaveCount(0);
  });

  expect(errors).toEqual([]);
});
