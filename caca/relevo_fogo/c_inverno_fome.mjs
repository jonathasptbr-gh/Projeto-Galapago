import { abrir } from './servir.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-hab-cratera': '1' } });
const chao = () => j.ev(() => { const g = window.__GALAPAGO__; const o = g.scene.getObjectByName('fogo:chao'); const e = g.edicoesRelevo.at(-1); let n = 0; const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (e && Math.hypot(a[i * 16 + 12] - e.x, a[i * 16 + 14] - e.z) < 2) n++; return { total: o.count, naCratera: n }; });
for (const [nome, estacao] of [['verão', 1], ['inverno', 3]]) {
  await j.ev((e) => { const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: e, diaDaEstacao: 10, hora: 12 }); g.clima.forcar('limpo'); }, estacao);
  await j.jogar(300);
  // célula seca com capim; ela a 3 de distância
  const c = await j.ev((k) => { const g = window.__GALAPAGO__, f = g.fogo; let r = []; for (let y = 25; y < 60; y++) for (let x = 25; x < 60; x++) { const i = y * f.largura + x; if (f.carga.capim[i] >= 0.9 && f.umidadeBase[i] < 0.3 && f.carga.arvore[i] === 0 && f.queimado[i] === 0) r.push([g.origem.x + x + 0.5, g.origem.y + y + 0.5]); } return r[Math.floor(r.length * k)]; }, nome === 'verão' ? 0.3 : 0.7);
  await j.por(c[0] - 3, c[1]);
  const ok = await j.ev((c) => { const g = window.__GALAPAGO__; return g.fogo.acender({ x: Math.floor(c[0]) - g.origem.x, y: Math.floor(c[1]) - g.origem.y }); }, c);
  await j.jogar(15000, 33);
  console.log(nome, 'acendeu', ok, 'marcas', await chao());
  await j.por(c[0] - 3, c[1]);
  await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera'));
  await j.assentar(); await j.jogar(3000);
  console.log(nome, 'depois da cratera', await chao(), 'esperado naCratera 0');
  await j.jogar(20000, 50);
  console.log(nome, '+20 s', await chao());
}
console.log(j.erros); await j.fechar(); process.exit(0);
