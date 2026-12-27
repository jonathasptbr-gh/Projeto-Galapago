import { it, expect, vi } from 'vitest';
const cap = vi.hoisted(() => ({ on: false, l: [] as unknown[] }));
vi.mock('../../src/sim/contato', async (o) => { const r = await o<typeof import('../../src/sim/contato')>(); return { ...r, colisoresDaFlora: (i: never) => { if (cap.on) cap.l.push(...(i as unknown[])); return r.colisoresDaFlora(i); } }; });
(globalThis as { __cet?: boolean }).__cet = process.env.CET === '1';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { encostaSemPlanta, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { bancadasNaArea } from '../../src/sim/mapa/bancadas_serra';
import { naLajeDaMontanha, sobreALaje } from '../../src/sim/mapa/lajes_montanha';
import { colisoresDaFlora } from '../../src/sim/contato';
import { malhaPedra, PREFIXO_PEDRA, DA_AGUA, type FormaPedra } from '../../src/sim/pedra_malha';
import { MIUDA_UNICA, sementeDaForma, sementeDoLugar } from '../../src/sim/pedra_unica';
import { ESPECIES_FRUTO, FORMAS_COGUMELO, PASSO_FRUTO, fenologiaDe } from '../../src/sim/frutos';
import { alturaEm } from '../../src/sim/niveis';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { candidatoDoBioma } from '../../src/sim/mapa/lugares_bioma';
const resumo = resumoDaFlora(floraDoJogo()), SEM = (process.env.SEM ?? '7,99,1234').split(',').map(Number);
const FORMA = new Map(Object.entries(PREFIXO_PEDRA).map(([f, p]) => [p, f as FormaPedra]));
interface It { tipo: string; malha: string; x: number; y: number; z: number; giro: number; escala: number[]; solta?: boolean; pes?: unknown; inclina?: number[] }
/** Altura (u, de mundo) da malha desenhada na vertical de (x, z); -Infinity fora dela. A inclinação (até ~10°) fica de fora. */
function topoDaMalha(it: It, x: number, z: number): number {
  const k = it.malha.lastIndexOf('_'), f = FORMA.get(it.malha.slice(0, k))!, miuda = Math.max(it.escala[0], it.escala[2]) < MIUDA_UNICA;
  const unica = f === 'solta' || f === 'passo' || (DA_AGUA as readonly string[]).includes(f);
  const { v } = unica ? malhaPedra(f, Number(it.malha.slice(k + 1)), sementeDaForma(sementeDoLugar(it.x, it.z), miuda), miuda) : malhaPedra(f, Number(it.malha.slice(k + 1)));
  const c = Math.cos(it.giro), s = Math.sin(it.giro), dx = x - it.x, dz = z - it.z, px = (dx * c - dz * s) / it.escala[0], pz = (dx * s + dz * c) / it.escala[2];
  let y = -Infinity;
  for (let t = 0; t < v.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = v.slice(t, t + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
    const a = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, b = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d, g = 1 - a - b;
    if (a >= -1e-6 && b >= -1e-6 && g >= -1e-6) y = Math.max(y, a * ay + b * by + g * cy);
  }
  return it.y + y * it.escala[1];
}
it('montanha', () => {
  let arv = 0, noCirculo = 0, naMalha = 0, jan = 0, comCaso = 0, cog = 0, naLaje = 0, noPar = 0, enterrado = 0; const alt: number[] = [], ex: string[] = [], exC: string[] = [], vistosC = new Set<string>(), arvC = new Set<string>();
  let par45 = 0;
  for (const s of SEM) { const M = primeiraMontanha(s), I = inicioDoMundo(s); for (let a = 0; a < 5; a++) { const lug = process.env.SERRA ? candidatoDoBioma('serra', s, { x: I[0], z: I[1] }, [], a) : null; if (process.env.SERRA && !lug) continue;
    const r = 60 + a * 85, x = lug ? lug.x : M.x + Math.cos(a * 2.1 + s + 0.7) * r, z = lug ? lug.z : M.z + Math.sin(a * 2.1 + s + 0.7) * r, ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
    cap.l = []; cap.on = true; const d = prepararJanela(ox, oz, s, undefined, [], resumo, { semGrama: true }), chao = (p: number, q: number) => alturaEm(d.mapa.relevo!, p, q); jan++; cap.on = false;
    const dentro = (p: number, q: number) => p > ox + 2 && q > oz + 2 && p < ox + 78 && q < oz + 78;
    const planos = d.floras!.map((f) => ({ frutos: Array.from(f.flora.frutos) })), pedras = (cap.l as It[]).filter((i) => i.tipo === 'rocha' && !i.solta && !i.pes); let casos = 0;
    for (const t of d.vegetacao.arvores) { if (!dentro(t.x, t.z)) continue; arv++; let circ = false, topo = -Infinity, qual: It | null = null;
      for (const p of pedras) { if (Math.hypot(p.x - t.x, p.z - t.z) > 3) continue; for (const c of colisoresDaFlora([p])) { const ex_ = c.bx - c.ax, ez = c.bz - c.az, l = ex_ * ex_ + ez * ez, u = l ? Math.max(0, Math.min(1, ((t.x - c.ax) * ex_ + (t.z - c.az) * ez) / l)) : 0; if (Math.hypot(t.x - c.ax - ex_ * u, t.z - c.az - ez * u) < c.raio - 0.05) circ = true; } const h = topoDaMalha(p, t.x, t.z); if (h > topo) { topo = h; qual = p; } }
      if (circ) noCirculo++; const sobe = topo - chao(t.x, t.z); if (sobe > 0.1) { naMalha++; casos++; alt.push(sobe); if (ex.length < 6) ex.push(`s${s} (${t.x.toFixed(1)},${t.z.toFixed(1)}) ${t.especieF1 ?? t.especie} porte ${(t.porte ?? 1).toFixed(2)}: ${qual!.malha} em (${qual!.x.toFixed(1)},${qual!.z.toFixed(1)}) escala ${qual!.escala[0].toFixed(2)}, a pedra sobe ${sobe.toFixed(2)} u no eixo do tronco`); }
    }
    if (casos) comCaso++;
    for (const f of planos) for (let i = 0; i < (f.frutos?.length ?? 0); i += PASSO_FRUTO) { const [cx, cy, cz] = f.frutos.slice(i, i + 3), e = ESPECIES_FRUTO[f.frutos[i + 10]], fen = fenologiaDe(e); if (!fen || !FORMAS_COGUMELO.has(fen.forma) || e === 'ostra' || !dentro(cx, cz)) continue; const k = `${s},${cx.toFixed(3)},${cz.toFixed(3)}`; if (vistosC.has(k)) continue; vistosC.add(k); cog++;
      const laje = naLajeDaMontanha(cx, cz, s), par = encostaSemPlanta(cx, cz, s, chao); if (par) noPar++; if (Math.hypot(chao(cx + 0.5, cz) - chao(cx - 0.5, cz), chao(cx, cz + 0.5) - chao(cx, cz - 0.5)) > 1.19) par45++;
      if (laje) { naLaje++; const l = bancadasNaArea(cx - 0.01, cz - 0.01, cx + 0.01, cz + 0.01, s).filter((q) => sobreALaje(q, cx, cz)), t = Math.max(...l.map((q) => q.a * cx + q.b * cz + q.c)); if (t > cy + 0.15) enterrado++; if (exC.length < 5) exC.push(`s${s} (${cx.toFixed(1)},${cz.toFixed(1)}) ${e}: laje ${(t - cy).toFixed(2)} u acima do pé`); } else if (par && exC.length < 8) exC.push(`s${s} (${cx.toFixed(1)},${cz.toFixed(1)}) ${e}: paredão, inclinação ${Math.hypot(chao(cx + 0.5, cz) - chao(cx - 0.5, cz), chao(cx, cz + 0.5) - chao(cx, cz - 0.5)).toFixed(2)}`); }
  } }
  alt.sort((p, q) => p - q);
  console.log(`janelas ${jan}, árvores ${arv}: eixo no círculo ${noCirculo}; eixo na MALHA desenhada (>0,1 u) ${naMalha}, em ${comCaso} janelas; mediana da pedra no eixo ${alt[alt.length >> 1]?.toFixed(2)}\n ${ex.join('\n ')}`);
  console.log(`S1 cogumelos de chão ${cog}: sobre laje ${naLaje} (com o topo da laje >0,15 acima: ${enterrado}); no paredão ${noPar}, acima de 50°: ${par45}\n ${exC.join('\n ')}`);
  expect(jan).toBeGreaterThan(0);
}, 3600_000);
