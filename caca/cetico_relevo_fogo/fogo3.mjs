// FOGO-3: tiro no capim, cratera por segurar, inverno limpo x primavera; imagem do inverno.
import { abrir, T, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' }, largura: 300, altura: 500 }); await instalar(j);
const chao = () => j.ev(() => { const g = window.__GALAPAGO__, o = g.scene.getObjectByName('fogo:chao'), e = g.edicoesRelevo.at(-1), a = o.instanceMatrix.array, c = o.instanceColor.array, cor = {}; let n = 0; for (let i = 0; i < o.count; i++) if (Math.hypot(a[i*16+12]-e.x, a[i*16+14]-e.z) < 2) { n++; const k = [0,1,2].map((q) => c[i*3+q].toFixed(2)).join(','); cor[k] = (cor[k] ?? 0) + 1; } return { visivel: o.visible, total: o.count, naCratera: n, cor }; });
for (const [nome, est] of [['primavera', 0], ['inverno', 3]]) {
  await j.ev((e) => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: e, diaDaEstacao: 10, hora: 12 }); g.clima.forcar('limpo'); }, est); await j.jogar(500);
  const c = await j.ev(() => { const g = window.__GALAPAGO__, f = g.fogo, r = [], y = g.rig.yaw; for (let z = 25; z < 60; z++) for (let x = 25; x < 60; x++) { const i = z*f.largura+x; if (f.carga.capim[i] >= 0.9 && f.umidadeBase[i] < 0.3 && f.queimado[i] === 0 && !g.vegetacao.arvores.some((v) => Math.hypot(v.x-g.origem.x-x, v.z-g.origem.y-z) < 5)) r.push({ x: g.origem.x+x+.5, z: g.origem.y+z+.5 }); } return [r.length, r[Math.floor(r.length/2)]]; });
  const p = c[1]; await j.ev((p) => { K.por(p, 3); K.tiro(p); }, p); await j.jogar(14000, 50);
  const nq = await j.ev(() => window.__GALAPAGO__.scene.getObjectByName('fogo:chao').count);
  await j.ev((p) => K.por(p, 3), p); await j.passar(500, 33); await j.ev((p) => K.por(p, 3), p); await j.passar(50);
  await T(j, 'Start', [150, 460, 2]); await j.jogar(700); await T(j, 'End'); await j.assentar(); await j.jogar(3000, 33);
  console.log(nome, 'marcas antes', nq, 'depois', JSON.stringify(await chao())); await j.jogar(20000, 50); console.log(nome, '+20 s', JSON.stringify(await chao()), 'esperado naCratera 0');
}
await j.ev(() => { const e = window.__GALAPAGO__.edicoesRelevo.at(-1); K.por(e, 3.5); }); await j.passar(1500, 33);
await j.ev(async () => { const c = window.__caca; c.desenho = true; for (let i = 0; i < 3; i++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 50)); } });
await j.page.screenshot({ path: new URL('./inverno.png', import.meta.url).pathname, timeout: 60000 }).catch((e) => console.log(String(e)));
console.log(j.erros); await j.fechar(); process.exit(0);
