import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import ventoJson from '../../dados/vento.json';
import { PX_CELULA } from '../src/streaming_comum';
import { Corpo, type Defs } from '../src/sim/corpo';
import { SOPRO_VIDA_ARVORE, passoDoSoproDoBote, type SoproDoBote } from '../src/sim/sopro';
import { SoprosBaixos, soproBaixoEm } from '../src/sim/sopro_baixo';
import { v2, type Vec2 } from '../src/sim/vec';
import { VentoLocal } from '../src/sim/vento_local';

/**
 * RV1 nº 4 (revisão do B50f, 2026-12-18): "o sopro do bote e os herdados
 * não são rebaseados na troca de janela". Conferido: NÃO precisam. O
 * `rebasearJanela` muda só o referencial px da simulação (o corpo, o gesto) e
 * a troca muda a origem junto (`origemMundo`); o mundo é desenhado em
 * coordenada de MUNDO (a origem flutuante, GL1, mexe só na câmera). O sopro
 * nasce em mundo (`jogo.chao.local` = origem + px / PX), os herdados são cópias dele,
 * e os shaders comparam com a posição de mundo da planta (`gramaMundo.xz`,
 * `plantaBaseMundo.xz`…); o campo das árvores indexa a célula de mundo. Este
 * teste trava o invariante: rebasear o sopro (somar dx) é que poria a onda no
 * lugar errado.
 */
const acoes = acoesJson as unknown as Defs;
const PX = PX_CELULA;
/** A força do sopro do pulo no jogo. */
const FORCA = ventoJson.anel.forca;

/** O `jogo.chao.local`: px da janela → mundo. */
const localDe = (origem: Vec2, q: Vec2): Vec2 => ({ x: origem.x + q.x / PX, y: origem.y + q.y / PX });

/** O anel que nasce no bote, já em mundo. */
function soproDoBote(origem: Vec2, c: { _boteDe: Vec2; _boteAte: Vec2 }): SoproDoBote {
  const local = new VentoLocal(ventoJson.anel);
  local.soltarAnel(localDe(origem, c._boteDe), localDe(origem, c._boteAte), localDe(origem, c._boteDe));
  return { ...local.anel! };
}

/** A troca do main: `rebasearJanela` (o px anda −dx) e `trocarJanela` (a origem anda +dx). */
function trocar(c: Corpo, origem: Vec2, dx: number, dz: number): Vec2 {
  c.rebasear(dx * PX, dz * PX);
  return { x: origem.x + dx, y: origem.y + dz };
}

describe('o sopro do pulo na troca de janela', () => {
  it('o bote, a criatura e o sopro ficam no mesmo ponto de mundo depois da troca', () => {
    const c = new Corpo(acoes);
    c.pos = v2(60 * PX, 40 * PX);
    c._boteDe = v2(58 * PX, 40 * PX);
    c._boteAte = v2(62 * PX, 40 * PX);
    let origem = { x: 1600, y: -320 };
    // O pulo: o sopro nasce em mundo (o que o sistema do vento guarda).
    const sopro = soproDoBote(origem, c);
    expect(sopro.a).toEqual({ x: 1658, y: -280 });
    expect(sopro.b).toEqual({ x: 1662, y: -280 });
    const corpoAntes = localDe(origem, c.pos);
    origem = trocar(c, origem, 16, 0);
    // Depois da troca o corpo e o bote em mundo não mudaram: o sopro guardado continua certo.
    expect(localDe(origem, c.pos)).toEqual(corpoAntes);
    expect(localDe(origem, c._boteDe)).toEqual(sopro.a);
    expect(localDe(origem, c._boteAte)).toEqual(sopro.b);
  });

  it('o sopro guardado envelhece quadro a quadro, acaba no fim da vida e zera o uniforme', () => {
    const saida = new Float32Array(8);
    let sopro: SoproDoBote | null = soproDoBote({ x: 0, y: 0 }, { _boteDe: v2(0, 0), _boteAte: v2(PX, 0) });
    for (let q = 1; q <= 5; q++) {
      sopro = passoDoSoproDoBote(sopro, 1, saida);
      expect(sopro).not.toBeNull();
      expect([saida[4], saida[5]]).toEqual([q, Math.fround(FORCA)]);
    }
    sopro = passoDoSoproDoBote(sopro, SOPRO_VIDA_ARVORE - 5, saida);
    expect(sopro).toBeNull();
    expect(saida[5]).toBe(0);
    saida[5] = 1;
    expect(passoDoSoproDoBote(null, 1, saida)).toBeNull();
    expect(saida[5]).toBe(0);
  });

  it('a onda nas plantas baixas (o sopro de agora e os herdados) é a mesma com ou sem a troca', () => {
    const empurroes = (comTroca: boolean, rebasearSopro: boolean, planta = { x: 45, z: 41 }): number[] => {
      const c = new Corpo(acoes);
      c.pos = v2(40 * PX, 40 * PX);
      let origem = { x: 0, y: 0 };
      let sopro: SoproDoBote | null = null;
      /** Pula de onde o corpo está (posição local da janela do momento), 4 u para o leste. */
      const pular = (): void => {
        c._boteDe = v2(c.pos.x, c.pos.y);
        c._boteAte = v2(c.pos.x + 4 * PX, c.pos.y);
        sopro = soproDoBote(origem, c);
      };
      const baixos = new SoprosBaixos();
      const atual = new Float32Array(8);
      const fora: number[] = [];
      const dt = 1 / 60;
      for (let q = 0; q < 180; q++) {
        // Três pulos seguidos, de lugares vizinhos: o anterior perde a vaga e
        // vira herdado. A troca vem entre o 2º e o 3º.
        if (q === 30) c.pos = v2(c.pos.x + PX, c.pos.y + 2 * PX);
        if (q === 60) c.pos = v2(c.pos.x + PX, c.pos.y - 2 * PX);
        if (q === 0 || q === 30 || q === 60) pular();
        if (comTroca && q === 45) {
          origem = trocar(c, origem, 16, 0);
          if (rebasearSopro) {
            // O que o RV1 pedia: deslocar o sopro guardado junto com o px.
            sopro!.a.x -= 16;
            sopro!.b.x -= 16;
          }
        }
        sopro = passoDoSoproDoBote(sopro, dt, atual);
        baixos.passo(atual, dt);
        const s = soproBaixoEm(baixos.dados, planta.x, planta.z);
        fora.push(Math.hypot(s.x, s.z));
      }
      return fora;
    };
    const sem = empurroes(false, false);
    expect(Math.max(...sem)).toBeGreaterThan(0);
    // Sem mexer no sopro, a troca não muda nada (quadro a quadro, número a
    // número), nem no pulo seguinte, que já sai das posições rebaseadas.
    expect(empurroes(true, false)).toEqual(sem);
    // Rebasear o sopro (o que o RV1 pedia) põe uma onda falsa 16 células a
    // oeste, onde não houve pulo (prova de que não se deve).
    const longe = { x: 45 - 16, z: 41 };
    expect(Math.max(...empurroes(true, false, longe))).toBe(0);
    expect(Math.max(...empurroes(true, true, longe))).toBeGreaterThan(Math.max(...sem) * 0.3);
  });
});
