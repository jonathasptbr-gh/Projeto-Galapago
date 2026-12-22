// Medidor por quadro em cima da bancada: relógio que avança dentro do quadro
// (dt virtual + custo real), fases do registro do jogo e envios à GPU por origem.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { abrir as abrirJogo } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
const fonte = readFileSync(fileURLToPath(new URL('../../web/src/registro_desempenho.ts', import.meta.url)), 'utf8');
const lista = (n) => [...fonte.split(`export const ${n} = [`)[1].split('] as const')[0].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'(\w+)'/g)].map((m) => m[1]);
export const NOMES = [...lista('FASES'), ...lista('ETAPAS')];
export const NF = lista('FASES').length;
export async function abrir(o = {}) {
  const base = await servir();
  const j = await abrirJogo({ base, ...o });
  await j.ev(([nomes]) => {
    const c = window.__caca;
    const real = () => new Event('x').timeStamp;
    let baseT = c.t, ini = 0, dentro = false;
    Object.defineProperty(c, 't', { get: () => (dentro ? baseT + real() - ini : baseT), set: (v) => { baseT = v; } });
    const m = (window.__med = { quadros: [], real, pilhas: false, origem: new Map(), env: null });
    const gl = window.__GALAPAGO__.pipeline.renderer.getContext();
    m.up = 0; m.nup = 0;
    m.draws = 0; m.programas = 0; m.novasTex = 0; m.novosBuf = 0;
    const tam = (a) => { for (const x of a) if (ArrayBuffer.isView(x)) return x.byteLength; return 0; };
    for (const f of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texSubImage3D', 'texImage3D']) {
      const v = gl[f];
      gl[f] = function (...a) {
        let b = tam(a);
        if (f === 'bufferSubData' && a.length >= 5 && a[4]) b = a[4] * a[2].BYTES_PER_ELEMENT;
        m.up += b; m.nup++;
        if (m.pilhas && b) { const k = `${f} ${b}`; m.origem.set(k, (m.origem.get(k) ?? 0) + 1); }
        return v.apply(gl, a);
      };
    }
    const lp = gl.linkProgram; gl.linkProgram = (p) => { m.programas++; return lp.call(gl, p); };
    for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) { const v = gl[f]; gl[f] = function (...a) { m.draws++; return v.apply(gl, a); }; }
    c.quadro = (dt) => {
      baseT += dt; m.up = m.nup = m.draws = m.programas = 0;
      const n0 = baseT; ini = real(); dentro = true;
      const fs = [...c.fila.values()]; c.fila.clear();
      for (const f of fs) f(n0);
      const ms = real() - ini; dentro = false;
      const fa = {}; if (m.linha) nomes.forEach((nn, k) => { if (m.linha[k] >= 0.5) fa[nn] = +m.linha[k].toFixed(1); });
      m.somas ??= new Float64Array(nomes.length); if (m.linha) for (let k = 0; k < nomes.length; k++) m.somas[k] += m.linha[k];
      m.quadros.push({ fa, ms, up: m.up, nup: m.nup, draws: m.draws, prog: m.programas, i: m.quadros.length });
      if (m.aoFim) m.aoFim(m.quadros[m.quadros.length - 1]);
    };
    const cols = nomes.length + 15, set0 = Float64Array.prototype.set;
    Float64Array.prototype.set = function (a, o) { if (this.length === 1200 * cols) m.linha = Array.from(a).slice(0, nomes.length); return set0.call(this, a, o); };
    m.nomes = nomes;
  }, [NOMES]);
  return j;
}
/** Roda ms de jogo e resume: mediana, p95, os piores, bytes. */
export async function medir(j, rotulo, ms, dt = 1000 / 60, n = 5) {
  await j.ev(() => { window.__med.quadros.length = 0; });
  await j.passar(ms, dt);
  const q = await j.ev(() => window.__med.quadros.slice());
  const o = q.map((x) => x.ms).sort((a, b) => a - b);
  const p = (f) => +o[Math.min(o.length - 1, Math.floor(f * o.length))].toFixed(1);
  const md = (k) => Math.round(q.reduce((s, x) => s + x[k], 0) / q.length);
  console.log(`${rotulo.padEnd(34)} n=${q.length} med=${p(0.5)} p95=${p(0.95)} max=${p(1)} KB/q=${(md('up') / 1024).toFixed(0)} env/q=${md('nup')} draws=${md('draws')} prog=${q.reduce((s, x) => s + x.prog, 0)}`);
  const pi = [...q].sort((a, b) => b.ms - a.ms).slice(0, n).map((x) => `${x.i}:${x.ms.toFixed(0)}ms/${(x.up / 1024).toFixed(0)}KB`);
  console.log('    piores', pi.join('  '));
  return q;
}
/** Os piores quadros com as fases do próprio jogo. */
export function piores(q, n = 6) {
  for (const x of [...q].sort((a, b) => b.ms - a.ms).slice(0, n)) console.log(`      q${x.i} ${x.ms.toFixed(1)}ms ${(x.up / 1024).toFixed(0)}KB prog=${x.prog}`, JSON.stringify(x.fa).replace(/"/g, ''));
}
/** ms médios por fase no trecho desde a última chamada. */
export async function fases(j, min = 0.15) {
  const r = await j.ev(() => { const m = window.__med, s = Array.from(m.somas).map((v, i) => [m.nomes[i], v / m.quadros.length]); m.somas.fill(0); return s; });
  console.log('    fases/q', r.filter((x) => x[1] >= min).sort((a, b) => b[1] - a[1]).map((x) => `${x[0]}=${x[1].toFixed(2)}`).join(' '));
}
