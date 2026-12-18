import { describe, expect, it } from 'vitest';
import acoesJson from '../src/data/acoes.json';
import { PX_CELULA } from '../src/coordenador_janela';
import { Corpo, type Defs } from '../src/sim/corpo';
import { dadosDoSopro } from '../src/sim/sopro';
import { SoprosBaixos, soproBaixoEm } from '../src/sim/sopro_baixo';
import { v2, type Vec2 } from '../src/sim/vec';

/**
 * RV1 nº 4 (revisão do B50f, 2026-12-18): "o `soproBote` e os sopros herdados
 * não são rebaseados na troca de janela". Conferido: NÃO precisam. O
 * `rebasearJanela` muda só o referencial px da simulação (o corpo, o gesto) e
 * a troca muda a origem junto (`origemMundo`); o mundo é desenhado em
 * coordenada de MUNDO (a origem flutuante, GL1, mexe só na câmera). O sopro
 * nasce em mundo (`localDe` = origem + px / PX), os herdados são cópias dele,
 * e os shaders comparam com a posição de mundo da planta (`gramaMundo.xz`,
 * `plantaBaseMundo.xz`…); o campo das árvores indexa a célula de mundo. Este
 * teste trava o invariante: rebasear o sopro (somar dx) é que poria a onda no
 * lugar errado.
 */
const acoes = acoesJson as unknown as Defs;
const PX = PX_CELULA;
/** A força do sopro do pulo (`PULO_VENTO.forca` do main). */
const FORCA = 2.2;

/** O `localDe` do main: px da janela → mundo. */
const localDe = (origem: Vec2, q: Vec2): Vec2 => ({ x: origem.x + q.x / PX, y: origem.y + q.y / PX });

/** A troca do main: `rebasearJanela` (o px anda −dx) e `trocarJanela` (a origem anda +dx). */
function trocar(c: Corpo, origem: Vec2, dx: number, dz: number): Vec2 {
  c.rebasear(dx * PX, dz * PX);
  return { x: origem.x + dx, y: origem.y + dz };
}

describe('RV1 — o sopro do pulo na troca de janela', () => {
  it('o bote, a criatura e o sopro ficam no mesmo ponto de mundo depois da troca', () => {
    const c = new Corpo(acoes);
    c.pos = v2(60 * PX, 40 * PX);
    c._boteDe = v2(58 * PX, 40 * PX);
    c._boteAte = v2(62 * PX, 40 * PX);
    let origem = { x: 1600, y: -320 };
    // O pulo: o sopro nasce em mundo (como `ventoDoPulo`).
    const sopro = { a: localDe(origem, c._boteDe), b: localDe(origem, c._boteAte) };
    const corpoAntes = localDe(origem, c.pos);
    origem = trocar(c, origem, 16, 0);
    // Depois da troca o corpo e o bote em mundo não mudaram: o sopro guardado continua certo.
    expect(localDe(origem, c.pos)).toEqual(corpoAntes);
    expect(localDe(origem, c._boteDe)).toEqual(sopro.a);
    expect(localDe(origem, c._boteAte)).toEqual(sopro.b);
  });

  it('a onda nas plantas baixas (o sopro de agora e os herdados) é a mesma com ou sem a troca', () => {
    const empurroes = (comTroca: boolean, rebasearSopro: boolean, planta = { x: 45, z: 41 }): number[] => {
      const c = new Corpo(acoes);
      c._boteDe = v2(40 * PX, 40 * PX);
      c._boteAte = v2(44 * PX, 40 * PX);
      let origem = { x: 0, y: 0 };
      const baixos = new SoprosBaixos();
      const atual = new Float32Array(8);
      // Dois pulos seguidos: o 1º perde a vaga e vira herdado.
      let bote = { a: localDe(origem, c._boteDe), b: localDe(origem, c._boteAte), idade: 0 };
      const fora: number[] = [];
      const dt = 1 / 60;
      for (let q = 0; q < 180; q++) {
        if (q === 30) bote = { a: { x: 41, y: 42 }, b: { x: 45, y: 42 }, idade: 0 };
        if (comTroca && q === 45) {
          origem = trocar(c, origem, 16, 0);
          if (rebasearSopro) {
            // O que o RV1 pedia: deslocar o sopro guardado junto com o px.
            bote = { ...bote, a: { x: bote.a.x - 16, y: bote.a.y }, b: { x: bote.b.x - 16, y: bote.b.y } };
          }
        }
        bote.idade += dt;
        dadosDoSopro(atual, bote.a, bote.b, bote.idade, FORCA);
        baixos.passo(atual, dt);
        const s = soproBaixoEm(baixos.dados, planta.x, planta.z);
        fora.push(Math.hypot(s.x, s.z));
      }
      return fora;
    };
    const sem = empurroes(false, false);
    expect(Math.max(...sem)).toBeGreaterThan(0);
    // Sem mexer no sopro, a troca não muda nada (quadro a quadro, número a número).
    expect(empurroes(true, false)).toEqual(sem);
    // Rebasear o sopro (o que o RV1 pedia) põe uma onda falsa 16 células a
    // oeste, onde não houve pulo (prova de que não se deve).
    const longe = { x: 45 - 16, z: 41 };
    expect(Math.max(...empurroes(true, false, longe))).toBe(0);
    expect(Math.max(...empurroes(true, true, longe))).toBeGreaterThan(Math.max(...sem) * 0.3);
  });
});
