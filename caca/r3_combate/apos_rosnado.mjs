import { abrir, fim } from './base.mjs';
// FOGO desligado. Marca o caçador, toca no vazio (ROSNADO), depois termina o traço em cima dele.
// Esperado: o golpe do fim do traço fere igual antes e depois do rosnado. Obtido: antes, dano de FOGO e fuga; depois, nada.
const j = await abrir({ semente: +(process.argv[2] ?? 7) });
await j.passar(1000);
const rodada = async (rosna) => {
  await j.ev(() => T.clicar('chamarCarnivoro')); await j.passar(300);
  if (rosna) { await j.tocarBicho(1); await j.passar(400); await j.toqueEm(20, 440); await j.passar(1200); console.log('  eventos do toque:', (await j.eventos()).map((x) => x[1]).join(' ')); }
  const a = (await j.perigo()).c.carnivoro; await j.eventos();
  await j.tracarAte(1);
  for (let k = 0; k < 60; k++) { await j.passar(200); const e = (await j.eventos()).map((x) => x[1]);
    if (e.some((x) => x.startsWith('golpe_final'))) { const b = (await j.perigo()).c.carnivoro; console.log(rosna ? 'DEPOIS do rosnado' : 'ANTES do rosnado', '| vida', a.vida, '->', b?.vida, '| estado', a.estado, '->', b?.estado, '|', e.filter((x) => !x.startsWith('rota')).join(' ')); return; } }
  console.log('sem golpe final', rosna, JSON.stringify((await j.perigo()).c.carnivoro));
};
await rodada(false); await rodada(true); await rodada(true);
await fim(j);
