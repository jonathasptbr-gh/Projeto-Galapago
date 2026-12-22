// Cada botão liga/desliga ou ciclo de ⚙: o rótulo depois de 1 toque sobrevive à recarga?
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const j = await abrir({ semente: 42, base: await servir(), pref: { 'galapago-sobrevivencia': '1' } });
const ids = ['modo', 'somLigado', 'cameraAuto', 'caminhoModo', 'habFogo', 'habCratera', 'habAgua', 'habVento', 'dieta', 'relogioTeste', 'estadoTeste', 'afinidadeTeste', 'frutosMaduros', 'frutosDestaque', 'motivoTeste', 'contadorComida', 'climaForcado', 'debugPainel', 'debugGpu', 'testeNitidez', 'testeFxaa', 'testeLamina', 'testeCartaoAjustado', 'testeCartaoCopas', 'testeOrdemOpacos', 'testeMediump', 'testeCausticaNova', 'testeCopaCaida', 'testeContornoLinha', 'sombraGrade', 'sombraGuardada', 'tetoSombra'];
const ler = () => j.ev((ids) => ids.map((i) => document.getElementById(i)?.textContent), ids);
const a = await ler();
await j.ev((ids) => { for (const i of ids) document.getElementById(i).click(); const s = document.getElementById('sensTraco'); s.value = '2'; s.dispatchEvent(new Event('input')); const v = document.getElementById('somVolume'); v.value = '0.3'; v.dispatchEvent(new Event('input')); }, ids);
await j.passar(500, 90);
const b = await ler();
await j.recarregar(); await j.passar(300, 90);
const c = await ler();
ids.forEach((i, k) => console.log(b[k] === c[k] ? 'ok   ' : 'VOLTA', i, '|', a[k], '→', b[k], '→ recarga', c[k]));
console.log(await j.ev(() => [document.getElementById('sensTracoValor').textContent, document.getElementById('somVolumeValor').textContent]), j.erros);
await j.fechar(); process.exit(0);
