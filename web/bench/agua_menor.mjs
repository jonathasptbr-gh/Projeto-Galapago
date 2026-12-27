// A água em menos pixels (⚙ › ÁGUA) contra a cheia, no mesmo quadro parado do jogo.
//
//   node bench/agua_menor.mjs [--estacoes lago,vagalumes] [--ir corredeira] [--cheia 0.08] [--perto perspectiva|ortografica]
//        [--saida pasta] [--dist outro build]     em `web/`, depois de `pnpm build`
//
// Por valor da opção: quantos pixels a água pinta (o alvo dela) e quantos pintaria sem a profundidade do que a tapa
// (`sem_prof`); quantos da tela mudam mais de 8 e de 24 níveis; quantos secos mudam mais de 8 junto da linha d'água
// (`linha`, que anda menos de um pixel) e até quantos pixels dela algo muda (`alcance`); e quantos mudam longe dela (`fora`, mais de 2 níveis: menos que isso é água tão
// rala que escondê-la não muda nada), que têm de ser zero: margem, pedra, planta e criatura seguem no pixel cheio. `--ir`: um lugar do TELEPORTE. `--saida` guarda um PNG de cada.
// Sai com erro se algo de fora mudar, se a profundidade não poupar pixel, se um programa quebrar ou se a água cheia não voltar igual.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { desenhar } from '../e2e/sem_desenho.mjs';

/** Na página: cheia, 1/3 e 1/4 no mesmo quadro parado. */
function comparar() {
  const g = window.__GALAPAGO__, r = g.pipeline.renderer, gl = r.getContext(), t = g.testeGpu, tela = r.domElement, w = tela.width, h = tela.height;
  const quadro = () => {
    t.desenharParado();
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const c = document.createElement('canvas');
    [c.width, c.height] = [w, h];
    c.getContext('2d').drawImage(tela, 0, 0);
    return { px, png: c.toDataURL('image/png') };
  };
  // Os pixels do alvo da água com cobertura.
  const contar = () => {
    const alvo = g.alvoDaAgua();
    if (!alvo) return 0;
    const px = new Uint8Array(alvo.width * alvo.height * 4);
    r.readRenderTargetPixels(alvo, 0, 0, alvo.width, alvo.height, px, undefined, 2);
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i]) n++;
    return n;
  };
  // Sem o triângulo da profundidade, a água roda também atrás do que a tapa.
  const semProfundidade = (f) => {
    const desenha = gl.drawArrays;
    gl.drawArrays = function (modo, de, n) { if (n !== 3 || gl.getParameter(gl.VIEWPORT)[2] === g.pipeline.target.width) desenha.call(this, modo, de, n); };
    try { return f(); } finally { delete gl.drawArrays; }
  };
  const nivel = (a, b, i) => Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
  // A água cheia é a base; 'agua' tira a água do quadro.
  const escolhida = g.aguaMenor.escolha, PARTES = { 'agua-1-3': 3, 'agua-1-4': 4 };
  g.aguaMenor.escolha = 0;
  const etapas = t.etapas(), com = (id) => {
    g.aguaMenor.escolha = PARTES[id] ?? 0;
    const volta = PARTES[id] ? () => {} : etapas.find((e) => e.id === id).aplicar(), q = quadro(), pintados = contar();
    volta();
    g.aguaMenor.escolha = 0;
    return { ...q, pintados };
  };
  // Aquecer: o primeiro desenho de cada programa e do espelho de plantas.
  for (const id of ['agua', 'agua-1-3', 'agua-1-4']) com(id);
  quadro();
  const cheia = quadro(), fotos = { cheia: cheia.png }, v = { tela: [w, h] };
  // O antisserrilhado e a nitidez espalham a cor em volta: o que é água se lê na cena crua, antes deles.
  const crua = (id) => { const volta = g.pipeline.passeFinalCru(), q = id ? com(id) : quadro(); volta(); return q.px; };
  const cruaCheia = crua(), cruaSem = crua('agua'), agua = Uint8Array.from({ length: w * h }, (_, i) => (nivel(cruaCheia, cruaSem, i * 4) ? 1 : 0));
  // Com o que a planta e a pedra escondem: na beira do junco, a água mais perto pode não aparecer.
  const laminas = new Set();
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') laminas.add(o.material); });
  for (const m of laminas) m.depthTest = false;
  const nua = crua(), inteira = agua.map((x, i) => x || (nivel(nua, cruaSem, i * 4) ? 1 : 0));
  for (const m of laminas) m.depthTest = true;
  // A quantos pixels está a água mais perto, até 16. Em cima do que a tapa, só conta a que se vê.
  const ateAAgua = (x, y) => {
    const mapa = inteira[y * w + x] ? agua : inteira;
    let perto = 16;
    for (let j = Math.max(0, y - 15); j <= Math.min(h - 1, y + 15); j++) for (let i = Math.max(0, x - 15); i <= Math.min(w - 1, x + 15); i++) if (mapa[j * w + i]) perto = Math.min(perto, Math.max(Math.abs(i - x), Math.abs(j - y)));
    return perto;
  };
  v.agua_na_tela = agua.reduce((s, x) => s + x, 0);
  for (const id of ['agua-1-3', 'agua-1-4']) {
    const q = com(id), c = crua(id), d = { pintados: q.pintados, sem_prof: semProfundidade(() => com(id).pintados), mudou: 0, mais_de_8: 0, mais_de_24: 0, linha: 0, alcance: 0, fora: 0 };
    for (let i = 0; i < w * h; i++) {
      const k = nivel(cheia.px, q.px, i * 4);
      if (k) d.mudou++;
      const cru = agua[i] ? 0 : nivel(cruaCheia, c, i * 4);
      if (cru > 2) {
        const longe = ateAAgua(i % w, Math.floor(i / w));
        d.alcance = Math.max(d.alcance, longe);
        // O filtro de quem compõe lê até um pixel do alvo pequeno: em 1/3, 3 pixels da tela; em 1/4, 4.
        if (longe > (id === 'agua-1-4' ? 4 : 3)) d.fora++;
      }
      if (cru > 8) d.linha++;
      if (k > 8) d.mais_de_8++;
      if (k > 24) d.mais_de_24++;
    }
    v[id] = d;
    fotos[id] = q.png;
  }
  const volta = quadro();
  v.voltou = volta.px.reduce((s, x, i) => s + (x !== cheia.px[i]), 0);
  v.erro = gl.getError();
  v.quebrados = r.info.programs.filter((p) => p.diagnostics?.runnable === false).length;
  g.aguaMenor.escolha = escolhida;
  return { v, fotos };
}

/** Na página: a cheia começa em `f` (0..1); a meia altura, a lâmina do rio e a da grade se misturam. */
async function encher(f) {
  const { agua } = window.__GALAPAGO__;
  agua.cheia = f;
  agua.aplicarCheia(f * 0.15);
  for (let i = 0; i < 40; i++) await new Promise((ok) => requestAnimationFrame(ok));
}

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const base = await abrirPreview(arg('dist', undefined)), b = await abrirChromium(), pasta = arg('saida', null), ir = arg('ir', null);
const p = await b.newPage({ viewport: { width: 412, height: 826 }, hasTouch: true, isMobile: true });
p.on('pageerror', (e) => console.error('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); });
// Nem todo lugar que o jogo sabe achar tem botão em ⚙: o do RIO faz as vezes.
if (ir && ir !== 'rio') await p.route((u) => u.searchParams.has('semente'), async (rota) => {
  const resposta = await rota.fetch(), texto = await resposta.text();
  await rota.fulfill({ response: resposta, body: texto.includes(`id="ir_${ir}"`) ? texto : texto.replace('id="ir_rio"', `id="ir_${ir}"`) });
});
await p.goto(`${base}?${ir ? 'semente=42' : 'ensaio=1'}&debug=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction((ir) => (ir ? window.__GALAPAGO__?.testeGpu : window.__GALAPAGO__?.mapaTestes?.()), ir, { timeout: 300_000 });
let ruins = 0;
for (const id of ir ? [ir] : arg('estacoes', 'lago,vagalumes,pedras,margem').split(',')) {
  await desenhar(p, false);
  if (ir) {
    await p.evaluate((b) => document.getElementById(b).click(), `ir_${ir}`);
    const disse = await p.waitForFunction((b) => /.*(TOQUE DE NOVO|: N[AO] ).*/.exec(document.getElementById(b).textContent)?.[0], `ir_${ir}`, { timeout: 240_000 });
    if (/NÃO ACHEI/.test(await disse.jsonValue())) throw new Error(`o teleporte não achou ${ir}`);
    await p.waitForTimeout(4000);
  } else await p.evaluate((id) => { const m = window.__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find((e) => e.id === id)); }, id);
  if (arg('cheia', null)) await p.evaluate(encher, Number(arg('cheia', '0')));
  if (arg('perto', null)) await p.evaluate((sim) => { window.__GALAPAGO__.testeGpu.ctx.chegarPerto(sim); }, arg('perto', null) === 'perspectiva');
  await desenhar(p, true);
  const { v, fotos } = await p.evaluate(comparar);
  const bom = !v.erro && !v.quebrados && !v.voltou && !v['agua-1-3'].fora && !v['agua-1-4'].fora && ['agua-1-3', 'agua-1-4'].every((k) => v[k].pintados > 0 && v[k].pintados < v[k].sem_prof);
  if (!bom) ruins++;
  console.log(id, bom ? 'BOM' : 'RUIM', JSON.stringify(v));
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    for (const [n, url] of Object.entries(fotos)) writeFileSync(join(pasta, `${id}_${n}.png`), Buffer.from(url.split(',')[1], 'base64'));
  }
}
await b.close();
process.exit(ruins ? 1 : 0);
