// node foto.mjs <cena> <dist> <saida-prefixo> ; fotos do fogo no mesmo lugar, dia e noite
import { abrirChromium, abrirPreview } from '/home/user/Projeto-Galapago/tools/navegador.mjs';
import { writeFileSync } from 'fs';
import { semDesenho, desenhar } from '/home/user/Projeto-Galapago/web/e2e/sem_desenho.mjs';
const [cena, dist, pre] = process.argv.slice(2);
const T0 = Date.now(), diz = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0) + 's', cena, ...a);
const CENAS = {
  capim: { tempos: [10, 30], alt: 8, em: [276, -534] }, ralo: { tempos: [10, 30], alt: 7, em: [276, -534] }, cheio: { tempos: [10, 30], alt: 7, em: [-211, 539] }, arvore: { tempos: [50], alt: 15, em: [-211, 539] }, mata: { tempos: [50], alt: 17, s: 42 },
};
if (process.env.T) CENAS[cena].tempos = process.env.T.split(',').map(Number);
const C = CENAS[cena], base = await abrirPreview(dist), b = await abrirChromium();
try {
  const p = await b.newPage({ viewport: { width: 412, height: 700 }, deviceScaleFactor: 1.5 });
  p.on('pageerror', (e) => diz('ERRO', e.message));
  await p.clock.install();
  await semDesenho(p);
  await p.goto(`${base}?semente=${C.s ?? 20261130}&modo=natural${C.em ? `&x=${Math.round((C.em[0] - 40) / 16) * 16}&z=${Math.round((C.em[1] - 40) / 16) * 16}` : ''}`, { timeout: 60000 });
  await p.waitForFunction(() => window.__GALAPAGO__?.fogo && window.__GALAPAGO__?.cenaJanela, null, { timeout: 120000, polling: 500 });
  await p.addStyleTag({ content: '#hud,#loading{display:none!important}' });
  await p.clock.runFor(1000);
  diz('aberto');
  const info = await p.evaluate(({ cena }) => {
    const G = window.__GALAPAGO__, f = G.fogo, L = f.largura, [ox, oz] = f.origem, V = G.vegetacao.arvores, P = G.cenaJanela.abrigosPlantas();
    const ca = (x, z) => Math.floor(z - oz) * L + Math.floor(x - ox), dentro = (x, z) => x > ox + 24 && z > oz + 24 && x < ox + L - 24 && z < oz + f.altura - 24;
    const perto = (x, z, r, l) => l.filter((a) => Math.hypot(a.x - x, a.z - z) < r).length;
    const cand = [];
    if (cena === 'capim') for (let z = oz + 24; z < oz + f.altura - 24; z += 2) for (let x = ox + 24; x < ox + L - 24; x += 2) { const i = ca(x + .5, z + .5); if (f.carga.capim[i] > 0.9 && f.carga.arbusto[i] < 0.6) cand.push({ x, z, n: perto(x, z, 8, V) + perto(x, z, 4, P), h: G.grama.alturaEm?.(x, z) ?? 0 }); }
    if (cena === 'ralo') for (const a of P) { const i = ca(a.x, a.z); if (dentro(a.x, a.z) && a.especie !== 'moita_beira' && a.raio > 0.3 && f.carga.arbusto[i] > 0 && f.carga.arbusto[i] <= 0.6 && f.carga.capim[i] > 0.5 && !f.carga.arvore[i]) cand.push({ ...a, n: perto(a.x, a.z, 6, V), h: a.raio }); }
    if (cena === 'cheio') for (const a of P) { const i = ca(a.x, a.z); if (dentro(a.x, a.z) && a.especie !== 'moita_beira' && a.raio > 0.5 && f.carga.arbusto[i] > 0.45 && f.carga.capim[i] > 0.3 && !f.carga.arvore[i] && f.umidade(i, { chuva: 0, neve: 0, secura: 1, vento: {x:0,y:0}, crescimento: 0, dias: 0 }) < 0.45) cand.push({ ...a, n: perto(a.x, a.z, 5, V) - a.raio, h: a.raio }); }
    if (cena === 'arvore' || cena === 'mata') for (const a of V) { const i = ca(a.x, a.z); if (dentro(a.x, a.z) && f.carga.arvore[i] > 0.9 && (a.especieF1 ?? a.especie) !== 'salgueiro' && f.carga.capim[i] > 0) cand.push({ x: a.x, z: a.z, especie: a.especieF1 ?? a.especie, n: perto(a.x, a.z, 8, V), h: a.altura }); }
    cand.sort((a, c) => a.n - c.n || c.h - a.h);
    return { L, n: cand.length, cand: cand.slice(0, 5), especies: [...new Set(P.map((q) => q.especie))] };
  }, { cena });
  diz(JSON.stringify(info));
  const alvo = process.env.ALVO ? { x: +process.env.ALVO.split(',')[0], z: +process.env.ALVO.split(',')[1] } : info.cand[0];
  await p.evaluate(({ alvo }) => {
    const G = window.__GALAPAGO__, [ox, oz] = G.janela.origem;
    G.tempo.pularPara({ estacao: 1, diaDaEstacao: 20, hora: 13 }); G.tempo.definirVelocidade?.(0); G.clima.forcar('ensolarado');
    G.corpo.pos.x = (alvo.x + 5 - ox) * 32; G.corpo.pos.y = (alvo.z + 7 - oz) * 32; G.corpo.rota = [];
  }, { alvo });
  await p.clock.runFor(1500);
  // A câmera e a criatura ficam presas; a grade se trava durante o quadro e anda por aqui.
  const r0 = await p.evaluate(({ alvo, alt, raio, yaw, foco }) => {
    const G = window.__GALAPAGO__, f = G.fogo, [ox, oz] = f.origem, y = G.chao?.alturaEm?.(alvo.x, alvo.z) ?? G.world.wolf.root.position.y;
    window.__prende = () => { G.rig.setHeight(alt); G.rig.yaw = yaw; G.rig.ajustePitch = 0; G.rig.focusOn(alvo.x, y + foco, alvo.z); G.rig.updatePosition(); };
    const o = G.pipeline.render.bind(G.pipeline); G.pipeline.render = (...a) => { window.__prende(); window.__q = (window.__q ?? 0) + 1; return o(...a); };
    const c = { x: Math.floor(alvo.x - ox), y: Math.floor(alvo.z - oz) }; let n = 0;
    window.__amb = { vento: { x: 0.1, y: 0.05 }, chuva: 0, neve: 0, secura: 0.9, crescimento: 0, dias: 0 };
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dz) <= raio && f.acender({ x: c.x + dx, y: c.y + dz }, window.__amb)) n++;
    window.__t = 0; window.__i = c.y * f.largura + c.x;
    return { n, y, carga: ['capim', 'arbusto', 'arvore'].map((k) => f.carga[k][window.__i].toFixed(2)) };
  }, { alvo, foco: +(process.env.FOCO ?? C.alt * 0.12), yaw: +(process.env.YAW ?? 0), alt: +(process.env.ALT ?? C.alt), raio: +(process.env.R ?? 0.5) });
  diz('aceso', JSON.stringify(r0));
  let t = 0; const SOLTO = 5;
  for (const ate of C.tempos) {
    const salta = Math.max(0, ate - SOLTO - t);
    await p.evaluate(({ salta }) => { const f = window.__GALAPAGO__.fogo; for (let k = 0; k < salta * 5; k++) f.passo(0.2, window.__amb); }, { salta });
    await p.clock.runFor((ate - t - salta) * 1000); t = ate;
    const e = await p.evaluate(() => { const f = window.__GALAPAGO__.fogo, i = window.__i; return { calor: +f.calor[i].toFixed(2), resta: ['capim', 'arbusto', 'arvore'].map((k) => +f.resta[k][i].toFixed(2)), acesas: f.acesas[i], n: f.queimando() }; });
    const quando = process.env.Q ?? 'dia';
    await p.evaluate((q) => window.__GALAPAGO__.tempo.pularPara({ estacao: 1, diaDaEstacao: 20, hora: q === 'dia' ? 13 : 23 }), quando);
    await p.clock.runFor(200);
    await desenhar(p, true); await p.evaluate(() => window.__GALAPAGO__.pipeline.fluidoDaChama?.esquecer());
    for (let k = 0; k < 3; k++) await p.clock.runFor(17);
    await p.evaluate(() => {
      // A câmera está parada: a cena já pintada fica, e daqui em diante só o fogo e o passe final se refazem, um quadro sim, outro não (30 por segundo).
      const L = window.__GALAPAGO__.pipeline, R = L.renderer; let v = 0; window.__fotos = [];
      L.render = (cena, camera) => {
        window.__prende(); if (v++ % 2) return;
        L.antesDoFinal?.(camera, L.target.width, L.target.height);
        R.setRenderTarget(null); R.render(L.quadScene, L.quadCamera);
        const a = R.autoClear; R.autoClear = false; camera.updateMatrixWorld(); R.render(L.cenaPorCima, camera); R.autoClear = a;
        window.__fotos.push(R.domElement.toDataURL('image/jpeg', 0.93));
      };
    });
    const N = +(process.env.N ?? 20), t1 = Date.now(); let feitas = 0;
    while (feitas < N) { await p.clock.runFor(34); for (const u of await p.evaluate(() => window.__fotos.splice(0))) if (feitas < N) writeFileSync(`${pre}-${String(feitas++).padStart(3, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
    diz('por quadro', ((Date.now() - t1) / N).toFixed(0), 'ms');
    diz(`foto ${ate}s`, JSON.stringify(e));
  }
} catch (e) { diz('FALHOU', e.stack.slice(0, 600)); process.exitCode = 1; } finally { await b.close(); process.exit(); }
