// ALVO=<cópia> node painel.mjs : rótulos do painel, estado das seções, cada liga/desliga duas vezes, erros e chaves gravadas.
const { abrir } = await import(`${process.env.ALVO}/caca/jogo.mjs`);
const pref = JSON.parse(process.env.PREF ?? '{}');
const j = await abrir({ semente: Number(process.env.SEMENTE ?? 42), pref });
const lista = await j.ev(() => [...document.querySelectorAll('#configLista button')].map((b) => [b.id, b.textContent, b.closest('details')?.id]));
console.log('BOTOES', JSON.stringify(lista));
await j.ev(() => document.getElementById('config').click());
console.log('ABERTAS ao abrir', await j.ev(() => [...document.querySelectorAll('#configLista details[open]')].map((d) => d.id)));
await j.ev(() => { document.querySelectorAll('#configLista details').forEach((d) => { d.open = true; }); document.getElementById('configFechar').click(); document.getElementById('config').click(); });
console.log('ABERTAS ao reabrir', await j.ev(() => [...document.querySelectorAll('#configLista details[open]')].map((d) => d.id)));
if (process.env.SO_LISTA) { await j.fechar(); process.exit(0); }
const pular = /recarregar|vidaApagar|testeGpu|mapaTestes|sementeTrocar|record|copy|testeMontanha|testeAtributosCompactos|testeSubBosque|versaoAtualizar|relevoLimpar|debugGpu/i;
for (const [id, , sec] of lista) {
  if (pular.test(id) || sec === 'grupoTeleporte' || sec === 'grupoSobrevivencia') continue;
  const n = j.erros.length, r = [];
  const antes = await j.ev(() => ({ ...localStorage }));
  for (let k = 0; k < 2; k++) {
    await j.ev((i) => document.getElementById(i).click(), id);
    await j.passar(300, 33);
    r.push(await j.ev((i) => document.getElementById(i).textContent, id));
  }
  const depois = await j.ev(() => ({ ...localStorage }));
  const mud = Object.keys(depois).filter((k) => depois[k] !== antes[k]).map((k) => `${k}=${depois[k]}`);
  console.log(id, '|', r.join(' -> '), '| grava', mud.join(',') || '-', j.erros.length > n ? 'ERRO ' + j.erros.slice(n).join(' ;; ') : '');
}
console.log('ERROS', j.erros);
await j.fechar();
