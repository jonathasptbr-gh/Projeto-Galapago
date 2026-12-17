import { expect, test } from '@playwright/test';

// Sem mocks de rede, Worker, renderer ou simulação. O reposicionamento abaixo
// prepara SOMENTE o cenário curto de streaming; não é um percurso humano completo.
test('boot, HUD, arrasto e shift pré-construído pelo main + Worker reais', async ({ page }, testInfo) => {
  const errors = [];
  const consoleLog = [];
  const streaming = [];
  const workers = [];
  const responses = [];
  const consoleTasks = [];
  let scenario;
  // DEDO real (2026-12-15): no canvas o mouse não faz gesto (no computador o
  // andar é o WASD), então o arrasto vem de toques do próprio Chromium pelo
  // CDP — `pointerType: 'touch'`, e o `touchCancel` vira `pointercancel` real.
  let cdp;
  const dedo = async (tipo, x = 0, y = 0) => {
    cdp ??= await page.context().newCDPSession(page);
    const fim = tipo === 'touchEnd' || tipo === 'touchCancel';
    await cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: fim ? [] : [{ x, y, id: 0 }] });
  };
  const arrastarDedo = async (de, ate, passos) => {
    await dedo('touchStart', de[0], de[1]);
    for (let i = 1; i <= passos; i++) {
      const u = i / passos;
      await dedo('touchMove', de[0] + (ate[0] - de[0]) * u, de[1] + (ate[1] - de[1]) * u);
    }
  };

  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('crash', () => errors.push('A página do jogo encerrou inesperadamente'));
  page.on('worker', (worker) => workers.push(worker.url()));
  page.on('requestfailed', (request) => {
    errors.push(`requestfailed: ${request.url()} — ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => {
    responses.push({ url: response.url(), status: response.status() });
    if (response.status() >= 400) errors.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  page.on('console', (message) => {
    const text = message.text();
    consoleLog.push({ type: message.type(), text });
    if (message.type() === 'error' || text.includes('GALAPAGO_PREFETCH_ERRO')) {
      errors.push(`console.${message.type()}: ${text}`);
    }
    if (/^GALAPAGO_(PREFETCH|JANELA)\b/.test(text)) {
      consoleTasks.push(Promise.all(message.args().map((arg) => arg.jsonValue()))
        .then(([tag, data]) => streaming.push({ tag, data }))
        .catch((error) => errors.push(`leitura do log de streaming: ${error.message}`)));
    }
  });
  await page.addInitScript(() => {
    // O smoke mede boot, gesto e streaming com o lobo de sempre: SOBREVIVÊNCIA
    // desligada (E5: senão nasce bola de pelo, mais lenta, e o relatório da
    // noite pausa o jogo).
    localStorage.setItem('galapago-sobrevivencia', '0');
    window.__e2eContextLosses = 0;
    document.addEventListener('webglcontextlost', () => window.__e2eContextLosses++, true);
  });

  const assertRendered = async () => {
    await expect.poll(() => page.evaluate(() => window.__GALAPAGO__?.pipeline.getStats().calls ?? 0), {
      message: 'O renderer real deve emitir draw calls; boot com canvas vazio não passa',
    }).toBeGreaterThan(0);
    expect(await page.evaluate(() => ({
      lost: window.__GALAPAGO__.pipeline.renderer.getContext().isContextLost(),
      losses: window.__e2eContextLosses,
      triangles: window.__GALAPAGO__.pipeline.getStats().triangles,
    }))).toMatchObject({ lost: false, losses: 0, triangles: expect.any(Number) });
    expect(await page.evaluate(() => window.__GALAPAGO__.pipeline.getStats().triangles)).toBeGreaterThan(2);
  };

  try {
    await test.step('boot da seed 42 com assets e desenho reais', async () => {
      const flora = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/data/flora.json'));
      // Árvores F1 (oficiais desde 2026-12-04): somadas ao asset congelado.
      const floraF1 = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/data/flora_f1.json'));
      const lobo = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/models/Lobo.glb'));
      await page.goto('/?semente=42&debug=1', { waitUntil: 'domcontentloaded' });
      expect((await flora).status()).toBe(200);
      expect((await floraF1).status()).toBe(200);
      expect((await lobo).status()).toBe(200);
      await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'));
      await expect(page.locator('#loading')).not.toHaveClass(/err/);
      await expect(page.locator('#loading')).toHaveClass(/off/);
      // Versão 0.S.P no canto da HUD; o build do CI tem histórico, nunca `.dev`.
      await expect(page.locator('#version')).toHaveText(/^v0\.\d+\.\d+$/);
      const boot = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        // Pausa só a autonomia enquanto o Worker prepara a janela. O laço,
        // renderização e streaming continuam rodando sem chamadas diretas.
        g.corpo._autoEspera = 180;
        g.corpo.autonomia = 'parado';
        let wolfMeshes = 0;
        g.world.wolf.root.traverse((object) => { if (object.isMesh) wolfMeshes++; });
        const terrain = g.cenaJanela.grupoConteudo.getObjectByName('terreno_gerado');
        return {
          seed: g.semente,
          origin: g.origem,
          body: [g.corpo.pos.x, g.corpo.pos.y].every(Number.isFinite),
          route: g.corpo.emRota(),
          wolfMeshes,
          terrainVertices: terrain?.geometry.getAttribute('position').count ?? 0,
          grassTufts: g.grama.tufos,
          grassInScene: g.grama.mesh.parent !== null,
          detailedFlora: g.cenaJanela.flora !== null,
        };
      });
      expect(boot.seed).toBe(42);
      // S1: o link com semente tem prioridade — a tela de abertura não aparece.
      await expect(page.locator('#abertura')).toBeHidden();
      expect(boot.body).toBe(true);
      expect(boot.route).toBe(false);
      expect(boot.wolfMeshes).toBeGreaterThan(0);
      expect(boot.terrainVertices).toBeGreaterThan(0);
      expect(boot.grassTufts).toBeGreaterThan(0);
      expect(boot.grassInScene).toBe(true);
      expect(boot.detailedFlora).toBe(true);
      await assertRendered();
      await expect(page.locator('#debug')).toContainText(/calls [1-9]\d*/);
      await expect(page.locator('#relogio')).not.toContainText('--:--');
      await expect(page.locator('#fps')).toContainText(/\d+ fps/);
      await expect(page.locator('#fpsPotencial')).toContainText(/potencial \d+ fps/);
    });

    await test.step('opções abrem pela HUD real', async () => {
      await page.getByRole('button', { name: 'Opções', exact: true }).click();
      await expect(page.locator('#configPanel')).toBeVisible();
      // Categorias recolhidas por padrão; a versão aparece sem abrir nada.
      await expect(page.locator('#configPanel details.grupo[open]')).toHaveCount(0);
      await expect(page.locator('#versaoInfo')).toHaveText(/^VERSÃO 0\.\d+\.\d+$/);
      await expect(page.locator('#habFogo')).toBeHidden();
      for (const grupo of ['CONTROLE E CÂMERA', 'TEMPO E CLIMA', 'MUNDO E SAVE', 'MEDIÇÃO E TESTES']) {
        await page.locator('#configPanel summary', { hasText: grupo }).click();
      }
      await expect(page.locator('#configPanel details.grupo[open]')).toHaveCount(4);
      // E2b: o seletor de habilidades (as 4 desligadas por padrão) substituiu HABILIDADES DE TESTE.
      await expect(page.getByRole('button', { name: 'FOGO · TIRO: OFF', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'VENTO · BOTE: OFF', exact: true })).toBeVisible();
      await expect(page.getByRole('slider', { name: 'Acelerador do tempo' })).toBeVisible();
      await expect(page.locator('#sementeInfo')).toHaveText('SEMENTE 42');
      await expect(page.getByRole('button', { name: 'TROCAR SEMENTE', exact: true })).toBeVisible();
      // O painel de debug abre e fecha pelas opções, sem mexer no link.
      await page.getByRole('button', { name: 'PAINEL DEBUG: ON', exact: true }).click();
      await expect(page.locator('#debug')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'ESPERAR GPU: OFF', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'PAINEL DEBUG: OFF', exact: true }).click();
      await expect(page.locator('#debug')).toContainText(/calls [1-9]\d*/);
      // MODO: NATURAL ↔ ARTÍSTICO (o passe da pintura compila e desenha); a escolha fica gravada.
      // O Pixel 1/3 saiu do menu, mas segue no código: trocado direto e desenhado.
      // Uma avaliação só (o quadro do SwiftShader é lento): erro de shader vira console.error.
      await expect(page.locator('#modo')).toHaveText('MODO: NATURAL');
      await expect(page.locator('#imagem')).toHaveCount(0);
      await expect(page.locator('#qualidade')).toHaveCount(0);
      const imagem = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        const botao = document.getElementById('modo');
        const cena = g.world.group.parent;
        const medir = () => {
          g.pipeline.render(cena, g.rig.camera);
          return { texto: botao.textContent, w: g.pipeline.getSize().w, calls: g.pipeline.getStats().calls, salvo: localStorage.getItem('galapago-modo') };
        };
        const passo = () => { botao.click(); return medir(); };
        const cheio = g.pipeline.getSize().w;
        const r = { cheio, artistico: passo(), natural: passo() };
        g.imagem.aplicar('pixel3', g.pipeline.dpr);
        r.pixel = medir();
        g.imagem.aplicar('normal', g.pipeline.dpr);
        r.normal = medir();
        r.perdido = g.pipeline.renderer.getContext().isContextLost();
        return r;
      });
      expect(imagem.artistico).toMatchObject({ texto: 'MODO: ARTÍSTICO (EM CONSTRUÇÃO)', salvo: 'artistico' });
      expect(imagem.artistico.w).toBeLessThan(imagem.cheio * 0.4);
      expect(imagem.natural).toMatchObject({ texto: 'MODO: NATURAL', w: imagem.cheio, salvo: 'natural' });
      expect(imagem.pixel.w).toBeLessThan(imagem.cheio * 0.4);
      expect(imagem.normal.w).toBe(imagem.cheio);
      for (const k of ['artistico', 'natural', 'pixel', 'normal']) expect(imagem[k].calls).toBeGreaterThan(0);
      expect(imagem.perdido).toBe(false);
      // Toque fora do painel fecha e não chega ao jogo (o lobo não ganha rota).
      const caixa = await page.locator('#configPanel').boundingBox();
      expect(caixa.x).toBeGreaterThan(12);
      await page.mouse.click(6, page.viewportSize().height / 2);
      await expect(page.locator('#configPanel')).toBeHidden();
      await expect(page.locator('#configFundo')).toBeHidden();
      expect(await page.evaluate(() => window.__GALAPAGO__.corpo.emRota())).toBe(false);
      // Reabrir: tudo recolhido de novo, nada guardado.
      await page.getByRole('button', { name: 'Opções', exact: true }).click();
      await expect(page.locator('#configPanel details.grupo[open]')).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem('galapago-opcoes-abertas'))).toBeNull();
      // TESTES DA VERSÃO: cada botão troca o rótulo, a chave e a preferência; dois cliques voltam.
      await page.locator('#configPanel summary', { hasText: 'MEDIÇÃO E TESTES' }).click();
      // Padrões de visual do operador (2026-12-17): nitidez 1×, FXAA ligado, sombra guardada 1 px.
      await expect(page.locator('#testeNitidez')).toHaveText('NITIDEZ: 1×');
      await expect(page.locator('#testeFxaa')).toHaveText('FXAA NA ALTA: LIGADO');
      await expect(page.locator('#sombraGrade')).toHaveText('SOMBRA NA GRADE: ON');
      await expect(page.locator('#sombraGuardada')).toHaveText('SOMBRA GUARDADA: 1 px');
      await expect(page.locator('#tetoSombra')).toHaveText('TETO DA SOMBRA: SEM');
      const testes = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        const clicar = (id) => { document.getElementById(id).click(); return document.getElementById(id).textContent; };
        const r = {
          nitidez: [clicar('testeNitidez'), g.pipeline.nitidez, localStorage.getItem('galapago-teste-nitidez')],
          fxaa: [clicar('testeFxaa'), g.pipeline.fxaaForcado, localStorage.getItem('galapago-teste-fxaa-alta')],
          lamina: [clicar('testeLamina'), g.otim.laminaMinima, localStorage.getItem('galapago-teste-lamina-minima')],
          ordem: [clicar('testeOrdemOpacos'), g.otim.ordemOpacos, localStorage.getItem('galapago-teste-ordem-opacos')],
          mediump: [clicar('testeMediump'), g.otim.mediumpFragmento, localStorage.getItem('galapago-teste-mediump')],
          porCima: [clicar('testeCaminhoPorCima'), g.otim.caminhoPorCima, localStorage.getItem('galapago-teste-caminho-por-cima')],
          contorno: [clicar('testeCaminhoContorno'), g.otim.caminhoContorno, localStorage.getItem('galapago-teste-caminho-contorno')],
          juncoLonge: [clicar('testeJuncoLonge'), g.otim.juncoLonge, localStorage.getItem('galapago-teste-junco-longe')],
          sombraJunco: [clicar('testeSombraJunco'), g.otim.sombraJunco, localStorage.getItem('galapago-teste-sombra-junco')],
          // B38: a força do sopro do bote (1× → 2× → DESLIGADO → 1×).
          sopro: [clicar('testeSoproBote'), localStorage.getItem('galapago-teste-sopro-bote'), clicar('testeSoproBote'), clicar('testeSoproBote')],
          // B40: a faixa do junco na água (A → B → C → A).
          faixa: [document.getElementById('testeFaixaJunco').textContent, clicar('testeFaixaJunco'),
            localStorage.getItem('galapago-teste-faixa-junco'), clicar('testeFaixaJunco'), clicar('testeFaixaJunco')],
        };
        g.pipeline.render(g.world.group.parent, g.rig.camera);
        for (let i = 0; i < 4; i++) clicar('testeNitidez');
        for (const id of ['testeFxaa', 'testeLamina', 'testeOrdemOpacos', 'testeMediump', 'testeCaminhoPorCima', 'testeCaminhoContorno',
          'testeJuncoLonge', 'testeSombraJunco']) clicar(id);
        g.pipeline.render(g.world.group.parent, g.rig.camera);
        r.volta = [g.pipeline.nitidez, g.pipeline.fxaaForcado, g.otim.laminaMinima, g.otim.ordemOpacos, g.otim.mediumpFragmento, g.otim.caminhoPorCima, g.otim.caminhoContorno,
          g.otim.juncoLonge, g.otim.sombraJunco];
        r.perdido = g.pipeline.renderer.getContext().isContextLost();
        return r;
      });
      expect(testes.nitidez).toEqual(['NITIDEZ: 0×', 0, '0']);
      expect(testes.fxaa).toEqual(['FXAA NA ALTA: DESLIGADO', false, '0']);
      expect(testes.lamina).toEqual(['LÂMINA MÍNIMA: OFF', false, '0']);
      expect(testes.ordem).toEqual(['ORDEM DOS OPACOS: OFF', false, '0']);
      expect(testes.mediump).toEqual(['MEDIUMP: OFF', false, '0']);
      expect(testes.porCima).toEqual(['CAMINHO POR CIMA: OFF', false, '0']);
      // O contorno nasce desligado (operador, 2026-12-17): o clique liga.
      expect(testes.contorno).toEqual(['CONTORNO DO CAMINHO: ON', true, '1']);
      expect(testes.juncoLonge).toEqual(['JUNCO DE LONGE: ANTIGO', false, '0']);
      expect(testes.sombraJunco).toEqual(['SOMBRA DO JUNCO: OFF', false, '0']);
      expect(testes.faixa).toEqual(['FAIXA DO JUNCO: A (0,6 · 0,9 u)', 'FAIXA DO JUNCO: B (0,75 · 0,9 u)', 'B',
        'FAIXA DO JUNCO: C (0,6 · 1,2 u)', 'FAIXA DO JUNCO: A (0,6 · 0,9 u)']);
      expect(testes.sopro).toEqual(['SOPRO DO BOTE: 2×', '2', 'SOPRO DO BOTE: DESLIGADO', 'SOPRO DO BOTE: 1×']);
      expect(testes.volta).toEqual([1, true, true, true, true, true, false, true, true]);
      expect(testes.perdido).toBe(false);
      // CAMINHO: PONTILHADO / SÓ DESTINO (opção do jogador em CONTROLE E CÂMERA, 2026-12-17).
      const modoCaminho = await page.evaluate(() => {
        const b = document.getElementById('caminhoModo');
        const r = [b.textContent];
        b.click();
        r.push(b.textContent, localStorage.getItem('galapago-caminho-so-destino'));
        b.click();
        r.push(b.textContent, localStorage.getItem('galapago-caminho-so-destino'));
        return r;
      });
      expect(modoCaminho).toEqual(['CAMINHO: PONTILHADO', 'CAMINHO: SÓ DESTINO', '1', 'CAMINHO: PONTILHADO', '0']);
      await page.mouse.click(6, page.viewportSize().height / 2);
      await expect(page.locator('#configPanel')).toBeHidden();
    });

    await test.step('cenário preparado cruza a borda pelo loop e consome o prefetch real', async () => {
      // A fila prepara a próxima janela (W1, um chunk da atual) e, se o corpo
      // andou antes da pausa, a seguinte (W2, um chunk depois da W1). A ORDEM
      // em que ficam prontas depende da CPU: no runner só a W1 termina até
      // aqui; na sessão na nuvem a W2 também, e "a última pronta" vinha a 32
      // células (2026-12-17). O passo usa a W1 pelo que ela é, não pela ordem.
      const origin = await page.evaluate(() => window.__GALAPAGO__.janela.origem);
      const passo = (de, para) => Math.abs(para[0] - de[0]) + Math.abs(para[1] - de[1]);
      const prontas = () => streaming.filter((event) => event.tag === 'GALAPAGO_PREFETCH').map((event) => event.data);
      await expect.poll(() => prontas().some((data) => passo(origin, data.origem) === 16), {
        message: 'O Worker real precisa responder e a montagem fatiada da próxima janela precisa concluir',
        timeout: 90_000,
      }).toBe(true);
      await expect(page.locator('#debug')).toContainText('pref pronto', { timeout: 180_000 });
      expect(workers.some((url) => /prefetch_worker[^/]*\.js$/.test(new URL(url).pathname))).toBe(true);
      const prepared = prontas().filter((data) => passo(origin, data.origem) === 16).at(-1);
      expect(Number.isFinite(prepared.workerMs)).toBe(true);
      expect(prepared.atual).toEqual(origin);
      // Toda janela pronta é a próxima ou a seguinte dela, preparada a partir desta.
      for (const data of prontas()) {
        expect(data.atual).toEqual(origin);
        expect(passo(origin, data.origem) === 16 || passo(prepared.origem, data.origem) === 16).toBe(true);
      }
      const dx = prepared.origem[0] - origin[0];
      const dz = prepared.origem[1] - origin[1];
      expect(Math.abs(dx) + Math.abs(dz)).toBe(16);

      scenario = await page.evaluate(({ dx, dz }) => {
        const g = window.__GALAPAGO__;
        const axisX = dx !== 0;
        const positive = (axisX ? dx : dz) > 0;
        // A troca acontece a MARGEM_SHIFT (24, desde 2026-12-03) da borda: em
        // 56 indo para + e em 24 indo para −; a faixa atravessa o disparo.
        const indices = positive ? [53, 54, 55, 56, 57, 58] : [26, 25, 24, 23, 22, 21];
        // Faixa de três células de largura, toda andável e na mesma cota:
        // a estrada orgânica pode oscilar sem encontrar tronco ou falésia.
        // Primeiro em seco; sem faixa seca (um rio corre ao longo da borda),
        // uma faixa toda dentro d'água — desde o vau (2026-12-04) ela é andável.
        for (const seca of [true, false]) for (let row = 24; row <= 55; row++) {
          const cell = (along, across = row) => axisX ? { x: along, y: across } : { x: across, y: along };
          const height = g.mundo.altura(cell(indices[0]));
          const cells = indices.flatMap((index) => [-1, 0, 1].map((offset) => cell(index, row + offset)));
          if (seca && cells.some((c) => g.mundo.celulas[c.y]?.[c.x] === '~')) continue;
          if (!cells.every((c) => g.mundo.andavel(c, 'superficie') && g.mundo.altura(c) === height)) continue;
          const start = g.mundo.centro(cell(indices[0]));
          const end = g.mundo.centro(cell(indices.at(-1)));
          if (!g.mundo.caminhoLivre(start, end, 'superficie')) continue;
          if (g.corpo.emRota() || g.corpo.emInercia()) throw new Error('O cenário exige corpo parado');
          g.corpo.pos = { ...start };
          g.corpo.autonomia = 'parado';
          g.corpo._autoEspera = 180;
          window.__e2eSuperficieAntes = g.superficie;
          return { start, end, row, height, origin: g.janela.origem, target: [g.origem.x + dx, g.origem.y + dz] };
        }
        throw new Error(`Não há corredor andável e plano para a borda (${dx}, ${dz}) da seed 42`);
      }, { dx, dz });
      expect(scenario.target).toEqual(prepared.origem);
      // Espera o laço observar o reposicionamento; não chama o coordenador,
      // gerente.aplicarPrevisto, cena.aplicar nem atualizarJanela.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      // Com o corpo no corredor, os chunks que a pegada vai cruzar mudam e a W1
      // pode voltar a `cena` até montá-los. No run 644 (12,8 s/quadro) os 45 s
      // padrão eram ~3 quadros: a mesma margem da troca, abaixo.
      await expect(page.locator('#debug')).toContainText('pref pronto', { timeout: 180_000 });
      expect(await page.evaluate(() => window.__GALAPAGO__.janela.origem)).toEqual(scenario.origin);
      const command = await page.evaluate(({ start, end }) => {
        const g = window.__GALAPAGO__;
        const result = g.corpo.tracar([start, end], g.mundo, true, g.alvos);
        g.corpo.finalizarRota(g.alvos);
        return { result, route: g.corpo.emRota() };
      }, scenario);
      expect(command.result).toMatch(/^ok: rota/);
      expect(command.route).toBe(true);
      // Margem para runner lento (runs 114 e 126 falharam aqui por tempo, o 114
      // num commit só de docs): o laço limita o dt a 0,1 s por quadro e o trote
      // precisa de ~0,9 s de sim (80 px, rampa 0,3 s) até a borda — ~11
      // quadros. Com SwiftShader a 5–10 s/quadro, 60 s de relógio não davam.
      // A asserção não muda: só os passos reais disparam a troca.
      await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.janela.origem), {
        message: 'Só os passos reais do corpo/main devem disparar a troca da janela',
        timeout: 180_000,
      }).toEqual(scenario.target);
      await expect.poll(() => streaming.some((event) => event.tag === 'GALAPAGO_JANELA'
        && event.data.prefetch === true
        && event.data.origem.x === scenario.target[0]
        && event.data.origem.y === scenario.target[1])).toBe(true);
      expect(streaming.filter((event) => event.tag === 'GALAPAGO_JANELA').every((event) => event.data.prefetch === true)).toBe(true);
      const worldPosition = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        return { x: g.origem.x + g.corpo.pos.x / 32, z: g.origem.y + g.corpo.pos.y / 32 };
      });
      const progress = dx !== 0
        ? (worldPosition.x - (scenario.origin[0] + scenario.start.x / 32)) * Math.sign(dx)
        : (worldPosition.z - (scenario.origin[1] + scenario.start.y / 32)) * Math.sign(dz);
      expect(progress).toBeGreaterThan(2.5);
      // B1: as pegadas deixadas ANTES da troca, na faixa que continua visível,
      // estão na superfície da janela nova (o main herdou a sobreposição).
      const pegada = await page.evaluate(({ dx, dz, scenario }) => {
        const g = window.__GALAPAGO__;
        const sx = scenario.origin[0] + scenario.start.x / 32;
        const sz = scenario.origin[1] + scenario.start.y / 32;
        let maior = 0;
        for (let t = 0; t <= 2; t += 0.1) {
          for (let off = -0.8; off <= 0.8; off += 0.1) {
            const x = dx !== 0 ? sx + Math.sign(dx) * t : sx + off;
            const z = dx !== 0 ? sz + off : sz + Math.sign(dz) * t;
            maior = Math.max(maior, g.superficie.amostrar(x, z).pegada);
          }
        }
        return { maior, janelaNova: g.superficie !== window.__e2eSuperficieAntes };
      }, { dx, dz, scenario });
      expect(pegada.janelaNova).toBe(true);
      expect(pegada.maior, 'pegadas da área comum atravessam a troca de janela').toBeGreaterThan(0);
      await assertRendered();
    });

    await test.step('arrasto do mouse não desenha; arrasto real do dedo produz o traço do jogo', async () => {
      // O passo anterior acaba logo depois da troca, com o corpo ainda no fim
      // da rota do cenário (~2,5 células, ~6 quadros). No run 634
      // (2026-12-17) o runner desenhava a 9 s/quadro e a rota ainda corria
      // aqui: o mouse levava a culpa do `emRota`. Espera a rota acabar.
      await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.emRota()), {
        message: 'a rota do cenário do shift termina antes do gesto',
        timeout: 180_000,
      }).toBe(false);
      const before = await page.evaluate(() => JSON.stringify(window.__GALAPAGO__.corpo.traco));
      await page.mouse.move(130, 430);
      await page.mouse.down();
      await page.mouse.move(280, 470, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(600);
      expect(await page.evaluate((before) => {
        const g = window.__GALAPAGO__;
        return { mudou: JSON.stringify(g.corpo.traco) !== before, emRota: g.corpo.emRota() };
      }, before), 'o mouse não faz gesto no canvas').toEqual({ mudou: false, emRota: false });
      await arrastarDedo([130, 430], [280, 470], 6);
      try {
        await expect.poll(() => page.evaluate((before) => {
          const g = window.__GALAPAGO__;
          return g.corpo.traco.length >= 2 && JSON.stringify(g.corpo.traco) !== before && g.pathView.dots.count > 0;
        }, before), { message: 'pointerdown/move → main.livePath → traço + pontos desenhados' }).toBe(true);
      } finally {
        await dedo('touchEnd');
      }
      await assertRendered();
    });

    await test.step('toque interrompido (pointercancel) anula o caminho desenhado (B2)', async () => {
      // Começa de um corpo parado e CONTA as chamadas que o main faz (o laço
      // drena os eventos do corpo a cada quadro, então eles não servem de prova).
      // Cada chamada é registrada com o momento (antes/depois da interrupção):
      // com quadros lentos (SwiftShader no CI) o dedo parado pode passar de
      // 380 ms antes do 1º movimento e virar SEGURAR — ação legítima DO toque,
      // que a interrupção também precisa desfazer. Depois dela, nada pode sair.
      await page.evaluate(() => {
        const c = window.__GALAPAGO__.corpo;
        c.cancelarRota();
        window.__e2eInterrompido = false;
        window.__e2eChamadas = [];
        for (const nome of ['cancelarRota', 'cancelarSegurar', 'finalizarRota', 'comandar']) {
          const original = c[nome].bind(c);
          c[nome] = (...args) => {
            window.__e2eChamadas.push({
              nome,
              acao: nome === 'comandar' ? args[0]?.acao : undefined,
              depois: window.__e2eInterrompido,
            });
            return original(...args);
          };
        }
        const canvas = document.getElementById('game');
        // Captura: marca o instante ANTES de o main tratar o pointercancel.
        canvas.addEventListener('pointercancel', () => { window.__e2eInterrompido = true; }, { capture: true });
      });
      await arrastarDedo([140, 520], [300, 540], 6);
      let cancelado = false;
      try {
        await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.corpo.traco.length >= 2), {
          message: 'o desenho ao vivo já virou caminho antes da interrupção',
        }).toBe(true);
        // O sistema interrompe o toque: o Chromium manda `pointercancel` real.
        await dedo('touchCancel');
        cancelado = true;
      } finally {
        if (!cancelado) await dedo('touchEnd');
      }
      // A janela do toque duplo passa: nenhum toque pendente pode virar tiro.
      await page.waitForTimeout(600);
      const depois = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        return {
          emRota: g.corpo.emRota(),
          traco: g.corpo.traco.length,
          mira: g.corpo.miraFinalId,
          carregando: g.corpo.carregando(),
          correndo: g.corpo.correndo(),
          escavando: g.corpo.escavando,
          chamadas: window.__e2eChamadas,
        };
      });
      await testInfo.attach('b2-chamadas', {
        body: Buffer.from(JSON.stringify(depois, null, 2)),
        contentType: 'application/json',
      });
      expect(depois).toMatchObject({
        emRota: false, traco: 0, mira: '', carregando: false, correndo: false, escavando: false,
      });
      const antes = depois.chamadas.filter((c) => !c.depois);
      const apos = depois.chamadas.filter((c) => c.depois);
      // Antes da interrupção, só o que o PRÓPRIO toque pode ter disparado: segurar.
      expect(antes.filter((c) => c.nome !== 'comandar')).toEqual([]);
      expect(antes.every((c) => c.acao === 'segurar')).toBe(true);
      // Depois: só a anulação. Nenhum comando, nenhum fim de rota.
      expect(apos.filter((c) => c.nome === 'comandar' || c.nome === 'finalizarRota')).toEqual([]);
      expect(apos.filter((c) => c.nome === 'cancelarRota')).toHaveLength(1);
      // Se houve segurar, o main também o desfez.
      if (antes.length) expect(apos.filter((c) => c.nome === 'cancelarSegurar')).toHaveLength(1);
      await assertRendered();
    });

    await test.step('cratera (gancho de teste) desce o chão, refaz o chunk e vai para o save', async () => {
      // Põe o corpo parado numa célula seca com terra seca à volta, olhando
      // para +x: o selo nasce 3 células à frente, em terra (desde o rio
      // interativo o selo é aceito junto da água, mas a medida do chão aqui é
      // a de terra seca). Procura do miolo para fora: os rios mais longos
      // (2026-12-04) cortam o miolo da janela da semente 42.
      const alvo = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        g.corpo.cancelarRota();
        const seco = (x, y) => g.mundo.celulas[y]?.[x] !== undefined && g.mundo.celulas[y][x] !== '~';
        const candidatas = [];
        for (let y = 8; y < 72; y++) for (let x = 8; x < 66; x++) candidatas.push({ x, y });
        candidatas.sort((a, b) => Math.hypot(a.x - 40, a.y - 40) - Math.hypot(b.x - 40, b.y - 40));
        for (const { x, y } of candidatas) {
          {
            let ok = true;
            for (let dy = -4; dy <= 4 && ok; dy++) for (let dx = -2; dx <= 7 && ok; dx++) ok = seco(x + dx, y + dy);
            if (!ok || !g.mundo.andavel({ x, y }, 'superficie')) continue;
            g.corpo.pos = g.mundo.centro({ x, y });
            g.corpo.olhar = { x: 1, y: 0 };
            g.corpo.autonomia = 'parado';
            g.corpo._autoEspera = 600;
            const sx = g.origem.x + g.corpo.pos.x / 32 + 3;
            const sz = g.origem.y + g.corpo.pos.y / 32;
            return { sx, sz, antes: g.cenaJanela.alturaChao(sx, sz), n: g.edicoesRelevo.length };
          }
        }
        throw new Error('sem terra seca para o selo de teste');
      });
      // Sem botão de cratera na tela desde 2026-12-04: o gancho de teste cava.
      await page.evaluate(() => window.__GALAPAGO__.editarRelevo('cratera'));
      await expect(page.locator('#relevoInfo')).toContainText(/cratera · [1-9]\d* chunk/);
      const depois = await page.evaluate(() => {
        const g = window.__GALAPAGO__;
        const selo = g.edicoesRelevo.at(-1);
        const save = JSON.parse(localStorage.getItem('galapago-save-42') ?? '{}');
        return {
          n: g.edicoesRelevo.length,
          selo,
          chao: g.cenaJanela.alturaChao(selo.x, selo.z),
          salvos: save.relevo?.length ?? 0,
        };
      });
      expect(depois.n).toBe(alvo.n + 1);
      expect(Math.abs(depois.selo.x - alvo.sx)).toBeLessThan(0.02);
      expect(Math.abs(depois.selo.z - alvo.sz)).toBeLessThan(0.02);
      expect(depois.chao).toBeLessThan(alvo.antes - 0.6);
      expect(depois.salvos).toBe(depois.n);
      await assertRendered();
    });
  } finally {
    await Promise.all(consoleTasks);
    const state = await page.evaluate(() => ({
      loading: document.getElementById('loading')?.textContent,
      debug: document.getElementById('debug')?.textContent,
      contextLosses: window.__e2eContextLosses,
      origin: window.__GALAPAGO__?.origem,
    })).catch((error) => ({ unavailable: error.message }));
    await testInfo.attach('browser-e-streaming', {
      body: Buffer.from(JSON.stringify({ errors, consoleLog, streaming, workers, responses, scenario, state }, null, 2)),
      contentType: 'application/json',
    });
    expect.soft(errors, 'Sem pageerror, console.error, falha HTTP/rede/módulo ou erro do Worker').toEqual([]);
  }
});
