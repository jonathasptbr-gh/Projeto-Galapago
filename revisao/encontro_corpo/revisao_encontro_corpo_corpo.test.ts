// Encontros entre lotes no Corpo. Copiar para $ALVO/web/tests/ e rodar com vitest -t <nome>.
import { expect, it } from 'vitest';
import acoes from '../../dados/acoes.json';
import terrenos from '../../dados/terrenos.json';
import { colisoresDe, type Colisor, CONTATO_CORRIDA } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
const P = 32, DT = 1 / 60;
const mundo = (arv: Colisor[] = [], flora: Colisor[] = [], n = 60) => {
  const m = Mundo.criar({ celula_px: P, celulas: Array.from({ length: n }, () => ','.repeat(n)), objetos: [] }, terrenos as unknown as Terrenos);
  colisoresDe(m).definir('arvores', arv); colisoresDe(m).definir('flora', flora); return m;
};
const novo = (x: number, y: number, s = 1) => { const c = new Corpo(acoes as unknown as Defs); c.rng = new Rng(s); c.pos = { x: x * P, y: y * P }; c._autoEspera = 1e9; return c; };
const linha = (x0: number, y0: number, x1: number, y1: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => ({ x: (x0 + (x1 - x0) * i / n) * P, y: (y0 + (y1 - y0) * i / n) * P }));

it('T1 dedo parado no fim do traço x ida sozinha (fome)', () => {
  const m = mundo(), c = novo(10, 10), pts = linha(10, 10, 18, 10);
  let ini = true; const dedo = () => { c.tracar(pts, m, ini, []); ini = false; };
  for (let t = 0; t < 15; t += DT) { c.passo(DT, m, []); dedo(); }
  console.log('chegou', (c.pos.x / P).toFixed(1), (c.pos.y / P).toFixed(1), 'rota', c.emRota(), 'feito', c.tracoFeito());
  // a ida sozinha: comida 3 m ao lado
  c.comandar({ acao: 'mover', alvo: { x: 18 * P, y: 13 * P }, pontos: [{ x: 18 * P, y: 13 * P }] }, m, []);
  let minX = 99, and = 0, voltas = 0; const linhas: string[] = [];
  for (let t = 0; t < 20; t += DT) { const a = { ...c.pos }; c.passo(DT, m, []); dedo(); and += Math.hypot(c.pos.x - a.x, c.pos.y - a.y) / P; minX = Math.min(minX, c.pos.x / P); if (Math.round(t / DT) % 120 === 0) linhas.push(`${t.toFixed(0)}s ${(c.pos.x / P).toFixed(1)},${(c.pos.y / P).toFixed(1)} rota=${c.emRota()}`); }
  console.log(linhas.join(' | ')); console.log(`andou ${and.toFixed(1)} m; x mínimo ${minX.toFixed(1)} (traço começava em 10, ela estava em 18); fim ${(c.pos.x / P).toFixed(1)},${(c.pos.y / P).toFixed(1)}`);
  expect(Math.hypot(c.pos.x / P - 18, c.pos.y / P - 13)).toBeLessThan(1); // chega à comida
});

it('T2 carga do tiro x desmaio', () => {
  const m = mundo(), c = novo(10, 10), pts = linha(10, 10, 30, 10);
  c.tracar(pts, m, true, []); for (let t = 0; t < 1; t += DT) c.passo(DT, m, []);
  c.tiroComElemento = true;
  c.comandar({ acao: 'tiro', alvo: c.pos, pontos: [], destino: { x: 30 * P, y: 10 * P } } as never, m, []);
  for (let t = 0; t < 0.2; t += DT) c.passo(DT, m, []);
  // desmaia: o que aplicarCorpo + cancelarRota fazem
  c.bloqueio.quieta = true; c.cancelarRota(); c.drenarEventos();
  for (let t = 0; t < 60; t += DT) c.passo(DT, m, []);
  console.log('60 s apagada: carregando', c.carregando(), 'eventos', c.drenarEventos());
  c.bloqueio.quieta = false; for (let t = 0; t < 1; t += DT) c.passo(DT, m, []);
  console.log('1 s depois de acordar: eventos', c.drenarEventos(), 'tiros no ar', c.efeitos.length);
  expect(c.efeitos.length).toBe(0); // acordar não atira sozinha
});

it('T2b carga com inimigo marcado x apagar (vale na base)', () => {
  const m = mundo(), c = novo(10, 10); const al = [{ id: 'bicho:x', tipo: 'inimigo', pos: { x: 14 * P, y: 10 * P }, raio: 10, travavel: true, dados: { pos: { x: 14 * P, y: 10 * P }, raio: 10 } }] as never;
  c.marcaId = 'bicho:x'; c.tiroComElemento = true;
  c.comandar({ acao: 'tiro', alvo: c.pos, pontos: [] } as never, m, al);
  for (let t = 0; t < 0.2; t += DT) c.passo(DT, m, al);
  c.bloqueio.quieta = true; c.cancelarRota(); for (let t = 0; t < 60; t += DT) c.passo(DT, m, al);
  c.drenarEventos(); c.bloqueio.quieta = false; for (let t = 0; t < 0.6; t += DT) c.passo(DT, m, al);
  const e = c.drenarEventos(); console.log('T2b ao acordar:', e); expect(e).not.toContain('tiro:disparo');
});
