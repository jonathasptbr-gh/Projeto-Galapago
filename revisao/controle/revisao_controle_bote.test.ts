// D3: o bote contra árvore em pé, em todo porte, parada ou correndo, com ou sem alvo marcado atrás do tronco, encostada no tronco.
import { it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
const PX = 32, DT = 1 / 60; type V = { x: number; y: number };
const d = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y);
it('bote × tronco', () => {
  for (const modo of ['parada', 'rota', 'correndo', 'marcado', 'encostada', 'encostada de costas'] as const) for (const porte of [0.5, 1]) {
    let n = 0, dentroVoo = 0, dentroPouso = 0, atravessa = 0, naoSai = 0, pouco = 0;
    for (let s = 1; s <= 200; s++) {
      const r = new Rng(s), k = { x: 30 * PX, y: 30 * PX }, raio = r.range(0.15, 0.5) * PX, arv: Colisor = { tipo: 'arvore', a: k, b: { ...k }, raio, altura: 99 } as Colisor;
      const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 60 }, () => ','.repeat(60)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
      colisoresDe(m).definir('arvores', [arv]); colisoresDe(m).definir('flora', []);
      const c = new Corpo(acoesJson as unknown as Defs); c.rng = new Rng(s); c._autoEspera = 1e9; c.porte = porte; c.fatorPulo = porte < 1 ? 0.7 : 1;
      const enc = modo.startsWith('encostada'), dist = enc ? raio + 0.12 * PX : raio + r.range(0.5, 1.6) * PX, a = r.range(0, 6.283), lado = enc ? 0 : r.range(-0.6, 0.6) * raio;
      c.pos = { x: k.x - Math.cos(a) * dist - Math.sin(a) * lado, y: k.y - Math.sin(a) * dist + Math.cos(a) * lado }; const sg = modo === 'encostada de costas' ? -1 : 1; c.olhar = { x: Math.cos(a) * sg, y: Math.sin(a) * sg };
      let alvos: any[] = []; c._mundoDoPasso(m);
      if (modo === 'rota' || modo === 'correndo') { c.pos = { x: k.x - Math.cos(a) * (dist + 2.5 * PX), y: k.y - Math.sin(a) * (dist + 2.5 * PX) }; const pts: V[] = []; for (let i = 0; i <= 40; i++) pts.push({ x: c.pos.x + Math.cos(a) * i * 6, y: c.pos.y + Math.sin(a) * i * 6 }); c.tracar(pts, m, true, []); if (modo === 'correndo') c.comandar({ acao: 'segurar' }, m, []); let t = 0; while (d(c.pos, k) > dist && c.emRota() && t++ < 300) c.passo(DT, m, []); if (!c.emRota()) continue; }
      if (modo === 'marcado') { const p = { x: k.x + Math.cos(a) * (raio + 0.8 * PX), y: k.y + Math.sin(a) * (raio + 0.8 * PX) }; alvos = [{ id: 'reativo:1', pos: p, raio: 14, tipo: 'reativo', travavel: true }]; c.marcar('reativo:1'); }
      const p0 = { ...c.pos }; c.comandar({ acao: 'pular' }, m, alvos); if (!c._bote) continue; n++; let dv = false;
      for (let i = 0; i < 60 && c._bote; i++) { c.passo(DT, m, alvos); if (c._bote && distanciaAoEixo(c.pos, arv) < raio) dv = true; }
      if (dv) dentroVoo++; if (distanciaAoEixo(c.pos, arv) < raio) dentroPouso++; const al = (c.pos.x - k.x) * Math.cos(a) + (c.pos.y - k.y) * Math.sin(a), at = (p0.x - k.x) * Math.cos(a) + (p0.y - k.y) * Math.sin(a); if (sg > 0 && at < 0 && al > 0) atravessa++; if (d(c.pos, p0) < 0.1 * PX) naoSai++; if (sg < 0 && d(c.pos, p0) < 1 * PX) pouco++;
    }
    console.log(`BOTE ${modo} porte ${porte}: ${n} botes; centro dentro do tronco no voo ${dentroVoo}, no pouso ${dentroPouso}; saiu do outro lado ${atravessa}; não saiu do lugar ${naoSai}; de costas curto (<1 m) ${pouco}`);
  }
});
