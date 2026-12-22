import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Particulas, intensidadesDe } from '../../src/particulas_view';
import { Tempo } from '../../src/sim/tempo';
import { Clima } from '../../src/sim/clima';
import { desfolhaGradual } from '../../src/sim/folhagem';
import calendario from '../../../dados/calendario.json';
import climaJson from '../../../dados/clima.json';
import particulasJson from '../../../dados/particulas.json';

const DIA = 86400;

/** vAng = uTempo * aGiro * (1 + uVentoForca) + s: o tempo total multiplica um fator que muda. */
it('o giro da folha não acelera com o tempo de sessão', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const scene = new THREE.Scene();
  const p = new Particulas(scene, particulasJson as never);
  p.definirModo('ligado');
  p.definirCopas([{ x: 0, z: 0, raio: 2, topo: 6, chao: 0 }]);
  const folhas = scene.getObjectByName('particulas_folhas') as THREE.Points;
  const u = (folhas.material as THREE.ShaderMaterial).uniforms;
  expect((folhas.material as THREE.ShaderMaterial).vertexShader).toContain('vAng = uTempo * aGiro * (1.0 + uVentoForca) + s;');
  const tempo = new Tempo(calendario as never, { segundos: 58 * DIA + 9 * 3600 }); // outono, dia 2
  const clima = new Clima(climaJson as never);
  const foco = new THREE.Vector3(), luz = new THREE.Color(1, 1, 1);
  const giro = 1.3; // o do meio (0,4 a 2,2 rad/s)
  const ang = () => u.uTempo.value * giro * (1 + u.uVentoForca.value);
  const dt = 1 / 60;
  let ant = ang();
  const faixas: { minuto: string; pior: number; soma: number; n: number; reverso: number; estrobo: number }[] = [];
  const cortes = [2, 10, 30, 60, 90];
  let i = 0, at = { pior: 0, soma: 0, n: 0, reverso: 0, estrobo: 0 };
  for (let k = 1; k <= 90 * 60 * 60; k++) {
    tempo.avancar(dt);
    const e = tempo.estado(), c = clima.atualizar(e);
    p.atualizar(dt, e, c, foco, { x: 1, y: 0, forca: 0.3 }, luz);
    const a = ang(), v = (a - ant) / dt; ant = a;
    at.pior = Math.max(at.pior, Math.abs(v)); at.soma += Math.abs(v); at.n++;
    if (v < 0) at.reverso++;
    if (Math.abs(v) * dt > Math.PI) at.estrobo++;
    if (k * dt >= cortes[i] * 60) { faixas.push({ minuto: `até ${cortes[i]}`, ...at }); at = { pior: 0, soma: 0, n: 0, reverso: 0, estrobo: 0 }; i++; }
  }
  console.table(faixas.map((f) => ({ sessao_min: f.minuto, 'media rad/s': +(f.soma / f.n).toFixed(1), 'pior rad/s': +f.pior.toFixed(1), 'voltas/s no pior': +(f.pior / 6.283).toFixed(1), '% quadros girando ao contrário': +(100 * f.reverso / f.n).toFixed(1), '% quadros > meia volta por quadro': +(100 * f.estrobo / f.n).toFixed(1) })));
  const teto = giro * (1 + 1.5);
  console.log(`ESPERADO: no máximo giro*(1+uVentoForca max) = ${teto.toFixed(2)} rad/s, em qualquer minuto`);
  expect(Math.max(...faixas.map((f) => f.pior))).toBeLessThanOrEqual(teto * 1.1);
}, 60_000);

it('folha cai de copa que tem folha (fim do outono, começo da primavera)', () => {
  const clima = { tipo: 'limpo', rotulo: '', nuvens: 0, precipitacao: 0, chuva: 0, neve: 0, vento: 0.6, neblina: 0, temperatura: 10 };
  const linhas = [];
  let nuas = 0;
  for (const [d, nome] of [[55.9, 'verão, último dia'], [56.1, 'outono, 1º dia'], [70, 'outono, meio'], [82, 'outono 27'], [83.1, 'outono 28'], [83.9, 'outono 28, noite'], [84.1, 'inverno 1'], [111.9, 'inverno 28'], [112.1, 'primavera 1'], [113, 'primavera 2'], [115, 'primavera 4'], [121, 'primavera 10']] as [number, string][]) {
    const t = new Tempo(calendario as never, { segundos: d * DIA }); const e = t.estado();
    const f = ((d % 112) / 112);
    const folhas = Math.round(600 * intensidadesDe(clima, e.estacao).folhas), caiu = desfolhaGradual(f);
    linhas.push({ dia: d, nome, 'copa caduca já sem': `${(caiu * 100).toFixed(0)}%`, 'folhas no ar': folhas });
    if (caiu > 0.99 && folhas > 0) nuas++;
  }
  console.table(linhas);
  expect(nuas, 'ESPERADO: 0 momentos com copa >99% nua soltando folha').toBe(0);
});
