import { abrir } from '../jogo.mjs';
const lixo = ['sens-traco','velocidade','camera-auto','som-ligado','som-volume','semente-ultima','teste-nitidez','teste-fxaa-alta','sobrevivencia','relogio-teste','sombra-guardada','teto-sombra','sombra-grade','modo','save-42','teste-destaque-maduro','debug-gpu'];
const vida = { versao: 1, sobrevivencia: { necessidades: { fome: 5, sede: -1, sono: .5, vida: 9 }, ciclo: { idadeDias: 3, pesos: null, mudancas: 7, opcoes: [null], relatorioAberto: true }, afinidade: 4, recusas: [] }, relogioS: 1e6, posicao: { semente: 42, origemX: 112, origemZ: -128, x: 170, z: -80, olharX: 0, olharZ: 0 } };
const j = await abrir({ base: process.env.BASE, semente: 42, query: 'x=400&z=400', pref: { ...Object.fromEntries(lixo.map((k) => ['galapago-' + k, '{"x":'])), 'galapago-vida-v1': JSON.stringify(vida) } });
await j.passar(1000);
const t = (id) => j.ev((id) => document.getElementById(id).textContent, id);
for (const i of ['sensTracoValor','velocidadeValor','somLigado','somVolumeValor','testeNitidez','relogioTeste','sobrevivencia','modo','tetoSombra','sombraGuardada','relevoInfo','data']) console.log(i, '=', await t(i));
console.log('link x=400&z=400, SOBREVIVENCIA OFF: OBTIDO janela', await j.ev(() => [location.search, __GALAPAGO__.janela.origem, __GALAPAGO__.corpo.pos]));
// slider do acelerador pelo teclado
await j.ev(() => { document.getElementById('config').click(); document.getElementById('grupoTempo').open = true; document.getElementById('velocidade').focus(); });
const v = []; for (let i = 0; i < 12; i++) { await j.page.keyboard.press('ArrowRight'); v.push(await j.ev(() => document.getElementById('velocidade').value + ':' + document.getElementById('velocidadeValor').textContent)); }
console.log('acelerador, 12 setas:', v.join(' '));
const w = await j.ev(() => { const s = document.getElementById('velocidade'), r = []; for (let p = 0; p <= 100; p++) { s.value = p; s.dispatchEvent(new Event('input')); if (+s.value !== p) r.push(p + '->' + s.value); } return r; }); console.log('posicoes que o controle nao segura', w.length, w.slice(0, 12).join(' '));
console.log(j.erros); await j.fechar(); process.exit(0);
