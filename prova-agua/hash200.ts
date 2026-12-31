import { createHash } from 'node:crypto';
import { inicioDoMundo } from '@w/sim/mapa/inicio';
import { primeiraMontanha } from '@w/sim/mapa/montanha';
import { baciasDescritasNaArea } from '@w/sim/mapa/hidrografia';
import { baseJogo, aguaFixaEm } from '@w/sim/mapa/relevo';
import { gerarChunkRelevo } from '@w/sim/mapa/relevo_chunk';
import { laminaDoCampo, margemETetoDoCampo } from '@w/sim/mapa/margem_chunk';
// por semente: hash do chão, do nível, da margem e da lâmina, no começo (9 chunks), na montanha e na coroa (6 chunks com rio cada)
const h = (...as: any[]): string => { const c = createHash('sha1'); for (const a of as) c.update(a ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength) : 'nada'); return c.digest('hex').slice(0, 10); };
for (const s of process.argv.slice(2).map(Number)) {
  const [x, z] = inicioDoMundo(s), m = primeiraMontanha(s), T = 16, onde: Record<string, [number, number][]> = { comeco: [], montanha: [], coroa: [] };
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) onde.comeco.push([Math.floor(x / T) + 2 * i, Math.floor(z / T) + 2 * j]);
  const cs: Record<string, Map<string, [number, number]>> = { montanha: new Map(), coroa: new Map() }, R = 640;
  for (const b of baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)) for (const r of b.rios) for (let i = 0; i < r.fino.length; i += 2) { const d = Math.hypot(r.fino[i] - m.x, r.fino[i + 1] - m.z), q = d < 440 ? 'montanha' : d > 490 && d < 590 ? 'coroa' : ''; if (!q) continue; const c = Math.floor(r.fino[i] / T), e = Math.floor(r.fino[i + 1] / T); cs[q].set(c + ',' + e, [c, e]); }
  for (const q of ['montanha', 'coroa']) { const l = [...cs[q].values()]; for (let k = 0; k < 6 && k < l.length; k++) onde[q].push(l[Math.floor((k + 0.5) * l.length / 6)] ?? l[k]); }
  for (const q in onde) { const chao: string[] = [], niv: string[] = [], mar: string[] = [], lam: string[] = [];
    for (const [cx, cz] of onde[q]) { const c = gerarChunkRelevo(cx, cz, s), l = laminaDoCampo(c), mt = margemETetoDoCampo(c); chao.push(h(c.campo.base)); mar.push(h(mt?.margem)); lam.push(l ? h(l.pos, l.prof, l.fluxo, l.indices) : 'seco'); const n = new Float64Array(289); for (let k = 0; k < 289; k++) n[k] = aguaFixaEm(cx * T + k % 17, cz * T + Math.floor(k / 17), s)?.nivel ?? -99; niv.push(h(n)); }
    console.log(JSON.stringify({ s, q, onde: onde[q], chao, niv, mar, lam })); }
}
