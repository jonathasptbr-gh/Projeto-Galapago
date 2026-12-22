// R2-2b: bote por cima da cratera recém-aberta. ESPERADO: arco (sobe e desce uma vez). Mede o y do MODELO.
import { abrir } from './base.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), largura: 412, altura: 915 });
await j.passar(500);
const r = await j.ev(async () => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf; const p0 = { ...c.pos }; const q = async (n) => { const o = []; for (let k = 0; k < n; k++) { __caca.quadro(1000 / 60); o.push([w.root.position.y, c.z / 32]); if (k % 8 === 0) await new Promise((r) => setTimeout(r, 2)); } return o; };
  c._autoEspera = 1e9; const salta = async () => { c.cancelarRota(); c._autoEspera = 1e9; c.pos = { ...p0 }; c.olhar = { x: 1, y: 0 }; await q(30); c.olhar = { x: 1, y: 0 }; c.comandar({ acao: 'pular' }, g.mundo, []); return q(34); };
  const antes = await salta(); c.pos = { ...p0 }; c.olhar = { x: 1, y: 0 }; g.editarRelevo('cratera'); const s = g.edicoesRelevo.at(-1); const cx = (s.x - g.origem.x) * 32 - p0.x; p0.x += cx - 48; await q(120); const depois = await salta(); return { s, antes, depois }; });
const f = (o) => o.map((l) => l[0].toFixed(2)).join(' '); console.log('selo', r.s); console.log('chão plano  y:', f(r.antes)); console.log('sobre cratera:', f(r.depois)); console.log('pulo z       :', r.depois.map((l) => l[1].toFixed(2)).join(' '));
await j.fechar(); process.exit(0);
