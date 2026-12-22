// Toque BEM EM CIMA do desenho dela (ossos projetados na tela). ESPERADO: deita/acorda; OBTIDO por zoom e parte do corpo.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ base: await servir(), semente: Number(process.argv[2] ?? 42), largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(300);
await j.ev(() => { const b = [...document.querySelectorAll('button')].find((b) => /SONO A 40/.test(b.textContent)); b.click(); });
const ossos = () => j.ev(() => { const g = window.__GALAPAGO__, r = []; g.world.wolf.root.updateMatrixWorld(true); g.rig.camera.updateMatrixWorld();
  const y0 = g.world.wolf.root.position.y + g.world.wolf.foot;
  g.world.wolf.root.traverse((o) => { if (o.isBone) { const v = g.rig.focus.clone().setFromMatrixPosition(o.matrixWorld); const h = v.y - y0; v.project(g.rig.camera); r.push({ n: o.name, h: +h.toFixed(2), x: (v.x + 1) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2 }); } }); return r; });
const dorme = () => j.ev(() => JSON.parse(window.__GALAPAGO__.registro()).sobrevivencia.dormindo);
const o0 = await ossos(); console.log(o0.map((o) => o.n + ':' + o.h).join(' '));
for (const alt of [18.75, 12, 8, 6]) for (const yaw of [0, 1.57, 3.14, -1.57]) {
  await j.ev(([a, y]) => { const g = window.__GALAPAGO__; g.rig.setHeight(a); g.rig.yaw = y; }, [alt, yaw]); await j.passar(1500, 33);
  const o = await ossos(); const esc = 640 / alt;
  const pega = (re) => o.find((b) => re.test(b.n)); const lista = [['cabeca', pega(/head/i)], ['peito', pega(/chest|spine|torso|body/i)], ['pata', o.slice().sort((a, b) => a.h - b.h)[0]]];
  const out = [];
  for (const [n, b] of lista) { if (!b) continue; const a = await dorme();
    await j.toque('touchStart', [[b.x, b.y, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(500, 33);
    const d = await dorme(); out.push(`${n}(h ${b.h} m) ${a !== d ? 'PEGOU' : 'NADA'}`); }
  console.log(`altura ${alt} yaw ${yaw} pitch ${await j.ev(() => ((window.__GALAPAGO__.rig.pitch + window.__GALAPAGO__.rig.ajustePitch) * 57.3).toFixed(0))}:`, out.join(' | '), 'px/m', esc.toFixed(0));
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
