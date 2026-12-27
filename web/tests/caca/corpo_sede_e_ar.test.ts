// CORPO: sede zerada x pulo automático do degrau; e o pulo automático interrompido no ar.
import { expect, test } from 'vitest';
import { distance, type Vec2 } from '../../src/sim/vec';
import { MONTANHA, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { Rng } from '../../src/sim/rng';
import { cena, colisoresDe, DT, dentroDe, livre, novoCorpo, PX } from './corpo_apoio';
const reta = (p: Vec2, a: number, L: number): Vec2[] => Array.from({ length: Math.ceil(L / 6) + 1 }, (_, i) => ({ x: p.x + Math.cos(a) * i * 6, y: p.y + Math.sin(a) * i * 6 }));
test('sede zerada', () => {
  MONTANHA.ligada = true;
  const n: Record<string, number> = {};
  let ex = '';
  for (const s of [42, 7, 1, 2024]) {
    const mt = primeiraMontanha(s), c = cena(mt.x - 200, mt.z + 120, s), m = c.mundo;
    for (const seco of [false, true]) for (let k = 0; k < 500; k++) {
      const r = new Rng(s * 977 + k), p = { x: r.range(15, 65) * PX, y: r.range(15, 65) * PX }, b = novoCorpo(c, p);
      if (!livre(b, m, p)) continue;
      if (seco) b.bloqueio.pular = b.bloqueio.correr = true;
      if (!b.tracar(reta(p, r.range(0, 6.283), 260), m, true).startsWith('ok')) continue;
      b.dedoNoTraco = false;
      const ev: string[] = [];
      for (let t = 0; t < 6 && b.emRota(); t += DT) { b.passo(DT, m); ev.push(...b.drenarEventos()); }
      for (const e of ev) if (/^pulo:(degrau|obstaculo|encosta|ponte)/.test(e)) { const q = `${seco ? 'sede zerada' : 'com sede'} ${e.split(':').slice(0, 2).join(':')}`; n[q] = (n[q] ?? 0) + 1; if (seco && !ex) ex = `s${s} de (${(c.ox + p.x / PX).toFixed(2)}, ${(c.oz + p.y / PX).toFixed(2)}): ${e}, e o bote responde "${b.comandar({ acao: 'pular' }, m)}"`; }
    }
  }
  console.log(n, ex); expect(n['com sede pulo:degrau']).toBeGreaterThan(0);
}, 600_000);
test('interrompido no ar', () => {
  MONTANHA.ligada = false;
  const n: Record<string, Record<string, number>> = {}, ex: string[] = [];
  const casos: Record<string, (b: ReturnType<typeof novoCorpo>, m: never, a: number) => void> = {
    'nada (controle)': () => {},
    'tiro no meio do pulo': (b, m) => { b.comandar({ acao: 'tiro', destino: b.destinoDoTraco()! }, m); },
    'golpe do caçador': (b, _m, a) => { b.levarGolpe({ x: Math.cos(a + 1.6), y: Math.sin(a + 1.6) }, 20, 0.25); },
    'traço novo para o lado': (b, m, a) => { b.tracar(reta(b.pos, a + 1.6, 200), m, true); },
  };
  for (const s of [42, 7, 1, 2024]) for (const [X, Z] of [[0, 0], [160, -160]]) {
    const c = cena(X, Z, s), m = c.mundo;
    for (const alvo of colisoresDe(m).lista().filter((k) => (k.tipo === 'pedra' || k.tipo === 'tronco') && !k.ponte && k.a.x > 400 && k.a.x < 2100 && k.a.y > 400 && k.a.y < 2100)) for (const a of [0.3, 1.9, 3.4, 5]) {
      const meio = { x: (alvo.a.x + alvo.b.x) / 2, y: (alvo.a.y + alvo.b.y) / 2 }, p = { x: meio.x - Math.cos(a) * 90, y: meio.y - Math.sin(a) * 90 };
      for (const [nome, faz] of Object.entries(casos)) {
        const b = novoCorpo(c, p); if (!livre(b, m, p)) continue;
        if (!b.tracar(reta(p, a, 220), m, true).startsWith('ok')) continue;
        b.dedoNoTraco = false;
        let feito = false, no = false;
        for (let t = 0; t < 6 && b.emRota(); t += DT) {
          b.passo(DT, m); const ev = b.drenarEventos();
          if (!feito && ev.some((e) => e.startsWith('pulo:obstaculo'))) no = true;
          if (no && !feito && b._puloT < b._puloDur * 0.55) { feito = true; faz(b, m as never, a); }
          if (feito && ev.includes('pulo:off')) {
            const o = (n[nome] ??= { pulos: 0, 'pousou dentro': 0 }), d = dentroDe(b, m, b.pos, 1); o.pulos++;
            if (d) { o['pousou dentro']++; if (ex.length < 8) ex.push(`${nome}: s${s} ${d.tipo} alt ${d.altura.toFixed(2)} em (${(c.ox + b.pos.x / PX).toFixed(2)}, ${(c.oz + b.pos.y / PX).toFixed(2)}), z ${b.z}`); }
            break;
          }
        }
      }
    }
  }
  console.log(n, '\n' + ex.join('\n')); expect(n['nada (controle)'].pulos).toBeGreaterThan(5); void distance;
}, 600_000);
