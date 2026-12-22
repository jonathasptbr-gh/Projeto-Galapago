// Mesma janela: o mundo depois das crateras na sessão × o mundo recarregado do save. Diferença = estado que alguém esqueceu.
import { abrir } from './servir.mjs';
const [semente = 42, modo = 'agua'] = process.argv.slice(2);
const j = await abrir({ semente: Number(semente) });
const despejo = () => j.ev(() => {
  const g = window.__GALAPAGO__, cj = g.cenaJanela.conteudoAtual, out = {};
  const h = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s = (Math.imul(s, 31) + Math.round(a[i] * 1000)) | 0; return s; };
  for (const c of cj.chunks) {
    c.grupo.traverse((o) => {
      if (!o.geometry) return; const k = `${c.chave} ${o.name || o.type}${o.userData.tipo ? ':' + o.userData.tipo : ''}`;
      const pos = o.geometry.getAttribute('position'), nor = o.geometry.getAttribute('normal');
      if (/terreno|lago_rio|chao|relevo/i.test(o.name)) out[k] = [pos.count, h(pos.array), nor ? h(nor.array) : 0].join();
      else if (/^flora:/.test(o.name)) { const m = o.instanceMatrix.array.subarray(0, o.count * 16); out[k] = [o.count, h(m)].join(); }
      else if (/prepasse|sombra/.test(o.name)) return;
      else if (!/fruto|cogumelo/.test(o.name)) out[k + ' n'] = (Number(out[k + ' n']) || 0) + (o.count ?? o.geometry.instanceCount ?? pos?.count ?? 0);
    });
    out[c.chave + ' colisores'] = JSON.stringify(c.colisoresCorpo.map((q) => [q.tipo, +q.ax.toFixed(2), +q.az.toFixed(2)])).length + ':' + c.colisoresCorpo.length;
    out[c.chave + ' obstaculos'] = c.obstaculosAgua.length; out[c.chave + ' abrigos'] = c.abrigos.length;
  }
  out.arvores = g.vegetacao.arvores.length; out.objetos = g.mundo.objetos.filter((o) => o.tipo === 'arvore').length;
  out.rios = [...g.agua.rios.keys()].sort((a, b) => a - b).join().length + ':' + g.agua.rios.size;
  out.aguaChao = h(g.agua.chao.map((v, i) => (g.agua.rios.has(i) ? 0 : v)));
  out.campo = h(g.janela.relevo.base);
  out.fogo = ['capim', 'arbusto', 'arvore'].map((k) => h(g.fogo.carga[k])).join();
  out.alimenta = Object.entries(g.agua).filter(([, v]) => v instanceof Set).map(([k, v]) => k + v.size).join();
  return { o: JSON.stringify(g.origem), out };
});
const cavar = async (x, z, espera = true) => { await j.por(x - 3, z, 1, 0); const n = await j.ev(() => { const g = window.__GALAPAGO__; const a = g.edicoesRelevo.length; g.editarRelevo('cratera'); return g.edicoesRelevo.length - a; }); if (espera) await j.assentar(); return n; };
const o = await j.ev(() => window.__GALAPAGO__.origem);
if (modo === 'agua' || modo === 'aguaSeguidas') {
  const ps = await j.ev(() => { const g = window.__GALAPAGO__, f = g.agua, r = []; for (const i of (f.rios.keys ? f.rios.keys() : f.rios)) { const x = i % f.largura, y = Math.floor(i / f.largura); if (x < 22 || y < 22 || x > 58 || y > 58) continue; if ([1, -1, f.largura, -f.largura].some((d) => !f.rios.has(i + d))) r.push([g.origem.x + x + 0.5, g.origem.y + y + 0.5]); } return r; });
  console.log('beiras', ps.length);
  for (const k of [0.1, 0.35, 0.6, 0.85]) { const p = ps[Math.floor(ps.length * k)]; if (p) console.log('cratera', p, await cavar(p[0], p[1], modo === 'agua')); }
} else if (modo === 'canto') {
  for (const [dx, dz] of [[32, 32], [47.9, 33], [32.1, 48], [40, 47.95]]) console.log(await cavar(o.x + dx, o.y + dz));
} else if (modo === 'troca') {
  // anda para a direita até trocar, cavando a cada poucos metros sem esperar o refeito
  const p = await j.ev(() => { const g = window.__GALAPAGO__; return [g.origem.x + g.corpo.pos.x / 32, g.origem.y + g.corpo.pos.y / 32]; });
  let x = p[0], n = 0;
  for (let k = 0; k < 70; k++) {
    x += 0.5; if (k % 9 === 0) { n += await cavar(x + 3, p[1] + ((k / 9) % 3 - 1) * 5, false); } else { await j.por(x, p[1], 1, 0); }
    await j.jogar(200);
  }
  console.log('crateras', n, 'origem', o, '->', await j.ev(() => window.__GALAPAGO__.origem));
}
await j.assentar(); await j.jogar(3000);
const A = await despejo(); const url = await j.ev(() => location.search);
await j.recarregar();
const B = await despejo();
console.log('url', url, 'origens', A.o, B.o, 'selos', await j.ev(() => window.__GALAPAGO__.edicoesRelevo.length));
const ks = new Set([...Object.keys(A.out), ...Object.keys(B.out)]); let d = 0;
for (const k of ks) if (String(A.out[k]) !== String(B.out[k])) { if (d++ < 40) console.log('DIFERE', k, '| sessão', A.out[k], '| recarregado', B.out[k]); }
console.log('chaves', ks.size, 'diferentes', d); console.log(j.erros); await j.fechar(); process.exit(0);
