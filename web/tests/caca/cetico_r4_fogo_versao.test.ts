import { it } from 'vitest';
import fogoJson from '../../../dados/fogo.json';
import { Fogo } from '../../src/sim/fogo';
it('a versão do fogo apagado anda na rebrota?', () => {
  for (const cresc of [1, 0]) {
    const f = new Fogo(80, 80, [0, 0], 1, fogoJson);
    for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) f.definirCelula({ x, y: z }, { capim: 1, arbusto: 0.5, arvore: (x + z) % 7 ? 0 : 1, umidade: 0.15 });
    for (let k = 0; k < 5; k++) f.acender({ x: 5 + k * 9, y: 5 });
    for (let t = 0; t < 400; t++) f.passo(0.1);
    let refrescos = 0, mudou = 0, v = f.versao;
    for (let t = 0; t < 6000; t++) { // 100 s a 60 fps; 1 dia de jogo = 384 s
      f.passo(1 / 60, { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 0.5, crescimento: cresc, dias: 1 / 60 / 384 });
      if (t % 20 === 0) { refrescos++; if (f.versao !== v) mudou++; v = f.versao; }
    }
    console.log(`crescimento ${cresc}: queimando ${f.queimando()}, versão nova em ${mudou} de ${refrescos} refrescos`);
  }
});
