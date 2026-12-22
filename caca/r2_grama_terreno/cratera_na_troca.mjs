// Cratera na borda da janela com a janela seguinte em preparo e troca logo em seguida: costura e grama × chão ficam certas? E a densidade de tufos junto à borda do chunk × no meio.
import { abrir } from '../relevo_fogo/servir.mjs';
import { readFile } from 'node:fs/promises';
const j = await abrir({ semente: +(process.argv[2] ?? 42), query: 'debug=1', largura: 300, altura: 480, pref: { 'galapago-hab-cratera': '1' } });
const src = await readFile(new URL('costuras.mjs', import.meta.url), 'utf8');
await j.page.evaluate('(' + src.slice(src.indexOf('await j.ev(() => {') + 'await j.ev('.length, src.indexOf('\n});\nconst L') + 2) + ')()');
const L = async (t) => { const r = await j.ev(() => { const m = medir(); const s = {}; for (const k in m.dif) if (k !== 'margemAgua') s[k] = m.dif[k]; const g = {}; for (const k in m.grama) if (/tufos|flores|rocha|arbusto|sub_bosque|samambaia/.test(k)) g[k] = [m.grama[k].n, m.grama[k].min, m.grama[k].max]; return { o: m.origem, costura: s, g, pend: __GALAPAGO__.cenaJanela.refeitosPendentes }; }); console.log(t, JSON.stringify(r)); };
console.log('tufos por faixa de 1 u a partir da borda do chunk (x):', JSON.stringify(await j.ev(() => { const h = Array(16).fill(0); __GALAPAGO__.scene.traverse(o => { if (!o.isInstancedMesh || !o.name.startsWith('tufos')) return; for (let i = 0; i < o.count; i++) { const x = o.instanceMatrix.array[i * 16 + 12] + o.matrixWorld.elements[12]; h[Math.floor(((x % 16) + 16) % 16)]++; } }); return h; })));
for (const giro of [1, -1, 1]) {
  const a = await j.ev(() => __GALAPAGO__.janela.origem);
  // perto do gatilho: anda até a janela seguinte começar o preparo, cratera na borda da janela, e atravessa
  await j.ev((s) => { const g = __GALAPAGO__, o = g.janela.origem; const x = s > 0 ? o[0] + 47 : o[0] + 33; const c = { x: (x - g.origem.x) * 32, y: g.corpo.pos.y }; g.corpo.pos = c; }, giro); await j.passar(300, 30);
  for (const dx of giro > 0 ? [64, 72] : [16, 8]) console.log('  cratera', JSON.stringify(await j.ev(([x, z, s]) => { const g = __GALAPAGO__, p = { ...g.corpo.pos }; const e = cratera(x, z); g.corpo.pos = p; return e; }, [a[0] + dx, a[1] + 48, giro])));
  await L('  logo apos');
  await j.ev((s) => { const g = __GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); for (let k = 0; k < 20; k++) for (const u of [1, -1]) { const p = { x: c.x + s * 14, y: c.y + u * k }; if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); return; } } }, giro);
  for (let i = 0; i < 10; i++) { await j.passar(200, 33); await new Promise(r => setTimeout(r, 80)); } await L('apos troca');
}
console.log(j.erros); await j.fechar(); process.exit(0);
