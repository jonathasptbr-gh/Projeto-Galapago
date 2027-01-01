// Ensaio da chama com volume: as fotos, o giro e a conta de pixels de uma versão numa cena.
//   node web/bench/chama_fotos.mjs <porta> <modo> <chao|arvore> <pasta> <cena.js>
// O contador troca o fragmento por uma soma de 1 e lê o quadro pequeno; no volume, soma os passos do raio.
import { mkdirSync, readFileSync } from 'node:fs';
const [porta, modo, tipo, pasta, cenaJs] = process.argv.slice(2), base = `http://127.0.0.1:${porta}`, texto = readFileSync(cenaJs, 'utf8');
const js = async (c) => { const r = await fetch(`${base}/js`, { method: 'POST', body: c }), t = await r.text(); if (!r.ok) throw new Error(t); return JSON.parse(t || 'null'); };
mkdirSync(pasta, { recursive: true });
const dentro = { antiga: 'volume', atual: 'atual', aperfeicoada: 'antiga', volume: 'volume', gotas: 'gotas' }[modo];
await js(`globalThis.__chama = '${dentro}'; return 1`);
const foto = async (nome, giro, inclina, altura, dy, passos = 2, dt = 0.033) => {
  const foco = await js('return window.__foco');
  foco[1] += dy;
  const r = await fetch(`${base}/foto`, { method: 'POST', body: JSON.stringify({ saida: `${pasta}/${modo}_${nome}.png`, giro, inclina, altura, passos, dt, foco }) });
  if (!r.ok) throw new Error(await r.text());
};
const conta = (nome) => js(`const V = __volume, r = G.pipeline.renderer, soma = (t, k) => { const d = new Float32Array(t.width * t.height * 4), h = new Uint16Array(d.length); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, h); let s = 0, n = 0; for (let i = k; i < h.length; i += 4) { const e = (h[i] >> 10) & 31, f = h[i] & 1023, v = (h[i] >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * f / 1024); if (v > 0) { s += v; n++; } } return { s: Math.round(s), n, px: t.width * t.height }; };
  const so = { nome: '${nome}', ...V.conta() };
  if ('${dentro}' === 'volume' && '${modo}' !== 'antiga') {
    const m = V.material, antes = m.fragmentShader;
    m.fragmentShader = antes.replace('float alto, d = forma(', 'passos += 1.0; float alto, d = forma(').replace('      if (d > 0.0) {', '      if (d != -0.5) cheios += 1.0; if (d > 0.0) {').replace('float A = 0.0,', 'float cheios = 0.0, A = 0.0,').replace('float cheios = 0.0,', 'float passos = 0.0, cheios = 0.0,').replace('  oCor = vec4(C, A);', '  oCor = vec4(passos, cheios, 0.0, A);');
    m.needsUpdate = true; await B.anda(1, 0.034, true); so.passos = soma(V.alvos()[0], 0); so.cheios = soma(V.alvos()[0], 1); m.fragmentShader = antes; m.needsUpdate = true; so.caixas = V.mapa().nCaixas;
    const M = V.mapa(), t0 = performance.now(); for (let i = 0; i < 50; i++) { V.meia(M.baixo); if (M.temCopa) V.meia(M.copa); } so.meiaMs = (performance.now() - t0) / 50;
  }
  const ms = [V.grumos.material, V.leito.material], ja = ms.map((m) => [m.fragmentShader, m.blendDst, m.blendDstAlpha]);
  ms.forEach((m) => { m.fragmentShader = 'layout(location = 0) out vec4 oCor; layout(location = 1) out vec4 oFundo; void main() { oCor = oFundo = vec4(1.0); }'; m.blendDst = m.blendDstAlpha = 201; m.needsUpdate = true; });
  await B.anda(1, 0.034, true); so.fragmentos = soma(V.alvos()[${modo === 'aperfeicoada' ? 0 : 1}], 3);
  ms.forEach((m, i) => { [m.fragmentShader, m.blendDst, m.blendDstAlpha] = ja[i]; m.needsUpdate = true; });
  await B.anda(1, 0.034, true);
  return so;`);
const tres = async (cena, altura, dy) => { await foto(`${cena}_frente`, 0, -35, altura, dy, 14); await foto(`${cena}_lado`, 90, -22, altura, dy); await foto(`${cena}_cima`, 0, -75, altura, dy); };
const giro = async (cena, altura, dy) => { for (let i = 0; i < 48; i++) await foto(`giro_${cena}_${String(i).padStart(2, '0')}`, i * 7.5, -28, altura, dy, 1, 1 / 12); };
const contas = [];
const medir = async (cena, altura, dy) => { await foto('medida', 0, -35, altura, dy); contas.push(await conta(cena)); };
const comeca = async (cena, seg) => js(`const CENA = '${cena}', SEG = ${seg}, HORA = 14; ${texto}`);
const mais = async (seg, hora) => js(`await B.anda(${seg * 10}, 0.1, false); G.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: ${hora} }); await B.anda(6, 0.03, false); return 1`);
if (tipo === 'arvore') { await comeca('arvore', 34); await tres('arvore', 13, 2.5); await giro('arvore', 13, 2.5); await medir('arvore', 13, 2.5); } else {
  await comeca('capim', 42); await tres('capim', 10.5, 0.5); await medir('capim', 10.5, 0.5);
  await js('window.__foco[0] += 1.2; return 1'); await mais(38, 14); await tres('incendio', 14, 1); await giro('incendio', 14, 1); await medir('incendio', 14, 1);
  await mais(1, 23.5); await tres('noite', 14, 1);
}
console.log(JSON.stringify({ modo, tipo, contas }));
