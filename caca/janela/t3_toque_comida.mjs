// Toque numa comida andando: a troca de janela cai entre soltar o dedo e o fim da janela do duplo (340 ms).
import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await comecar({ semente: sem, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => {
  const g = window.__GALAPAGO__, w = window.__jan;
  document.getElementById('frutosMaduros').click();
  w.tela = (x, z) => { // ponto de tela do chão na altura do corpo
    const v = g.rig.camera.position.clone().set(x, g.rig.focus.y - 0.55, z).project(g.rig.camera);
    const r = g.pipeline.renderer.domElement.getBoundingClientRect();
    return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
  };
});
const passo = (n) => j.ev((n) => window.__jan.andar(n, 16.67, 6).then((o) => o[o.length - 1]), n);
const tocar = async ([x, y]) => { await j.toque('touchStart', [[x, y, 1]]); await passo(2); await j.toque('touchEnd', []); };
await passo(30);
// Encosta o corpo a 0,5 célula do disparo leste (56) e acha uma comida tocável.
let comida = null;
for (const z of [40, 34, 46, 28, 52]) {
  await j.ev((z) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: 55.0 * 32, y: z * 32 }; g.rig.focusOn(g.origem.x + 55, g.rig.focus.y, g.origem.y + z); }, z);
  await passo(40);
  for (const [x, y] of [[180, 250], [120, 300], [240, 300], [180, 380], [100, 240], [260, 240], [120, 400], [240, 400], [180, 200], [90, 340], [280, 340]]) {
    await tocar([x, y]); const s = await passo(26);
    if (s.marcaId.startsWith('comida:')) { comida = s; break; }
  }
  if (comida) break;
}
if (!comida) { console.log('sem comida', sem); await j.fechar(); process.exit(0); }
const [cx, cz] = comida.marcaId.slice(7).split(',').map(Number);
const dist = (a) => a ? +Math.hypot(a.x - cx, a.z - cz).toFixed(2) : null;
console.log('CONTROLE parada: comida', [cx, cz], 'anel a', dist(comida.marca), 'm da comida; janela', comida.o);
// solta a marca com outro toque nela e corre para leste
async function rodada(xIni, rot) {
  await j.ev(([x]) => { const g = window.__GALAPAGO__; g.corpo.marcar(''); g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: g.corpo.pos.y }; }, [xIni]);
  await passo(60); // assenta a câmera e o preparo da janela
  const t0 = await j.ev(() => window.__jan.trocas.length);
  await j.ev(() => { window.__jan.ir(1, 0, 12); }); await passo(20);
  const p = await j.ev(([x, z]) => window.__jan.tela(x, z), [cx, cz]);
  const antes = await j.ev(() => window.__jan.ler());
  await tocar(p);
  const seq = await j.ev(() => window.__jan.andar(60, 16.67, 6));
  const iT = seq.findIndex((s) => s.o[0] !== antes.o[0]), iM = seq.findIndex((s) => s.marcaId !== ''), m = seq[iM];
  const iF = iM < 0 ? -1 : seq.findIndex((s, i) => i > iM && s.marcaId === '');
  console.log(rot, { janelaTrocouNoQuadro: iT, marcouNoQuadro: iM, marcaId: m?.marcaId, anelAte: dist(m?.marca), somiuNoQuadro: iF, anelNoFim: dist(seq[59].marca) });
}
const o = comida.o[0];
const xT = o + 55; // 1 célula antes do disparo da janela [o]
// Mesmo ponto de mundo e mesmo toque: com a janela antiga (troca no meio) e já na janela nova (sem troca).
const levar = async (x) => { await j.ev((x) => { const g = window.__GALAPAGO__; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * 32, y: g.corpo.pos.y }; }, x); await passo(150); };
for (const d of [0, 0.15, 0.3]) {
  await levar(o + 30); await rodada(xT + d, `COM TROCA    x=${(xT + d).toFixed(2)}`);
  await levar(o + 62); await rodada(xT + d, `CONTROLE     x=${(xT + d).toFixed(2)}`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
