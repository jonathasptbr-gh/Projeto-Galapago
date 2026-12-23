// Morrer no meio de um gesto: ALVO=<cópia> node vizinhos_morte.mjs dedo|bote|corrida|tiro [semente]
const caso = process.argv[2], { jogo } = await import(`${process.env.ALVO}/caca/r2_fauna/apoio.mjs`);
const j = await jogo({ semente: Number(process.argv[3] ?? 42), largura: 360, altura: 640, pref: { 'galapago-camera-auto': '0' } });
const T = (t, ...p) => j.toque('touch' + t, p);
const est = () => j.ev(() => { const c = __GALAPAGO__.corpo, p = F.pos(), s = JSON.parse(__GALAPAGO__.registro()).sobrevivencia; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), rota: c.emRota(), ar: c.noAr(), corre: c.correndo(), desl: c.emDeslocamento(), vida: s.vida, morte: !document.getElementById('morte').hidden, hora: __GALAPAGO__.tempo.estado().hora }; });
await j.passar(300);
for (let k = 0; k < 3; k++) await j.ev(() => F.clic('ferirVida'));
await j.ev(() => { for (let k = 0; k < 3; k++) F.clic('zerarTrecho'); });
await T('Start', [180, 540, 1]); for (let k = 1; k <= 16; k++) { await T('Move', [180, 540 - 20 * k, 1]); await j.passar(17, 17); }
if (caso !== 'dedo') await T('End', [180, 220, 1]);
if (caso === 'corrida') { await T('Start', [180, 580, 2]); await j.passar(500); }
await j.ev(() => F.clic('ferirVida'));
let n = 0, e = await est();
while (!e.morte && n++ < 400) {
  if (caso === 'bote' && n % 6 === 1) { for (const id of [3, 4]) { await T('Start', [180, 580, id]); await j.passar(33); await T('End', [180, 580, id]); await j.passar(33); } }
  if (caso === 'dedo') await T('Move', [180 + (n % 2 ? 4 : -4), 220, 1]);
  await j.passar(100, 20); e = await est();
}
console.log(caso, 'morreu após', n, JSON.stringify(e));
let ant = e; for (let k = 1; k <= 4; k++) { if (caso === 'dedo') for (let i = 0; i < 10; i++) { await T('Move', [180 + 8 * i, 200 - 8 * k, 1]); await j.passar(17, 17); } await j.passar(700, 20); const a = await est(); console.log(`  +${k * 0.7} s andou ${Math.hypot(a.x - ant.x, a.z - ant.z).toFixed(2)}`, JSON.stringify(a)); ant = a; }
console.log('erros', j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
