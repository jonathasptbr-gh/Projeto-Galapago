/** Correndo ela vai por cima da água; ao parar, cai nela e segue a pé: nos lagos e nos paredões de verdade, com o chão e o corpo do jogo. */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import terrenosJson from '../../dados/terrenos.json';
import { nadoDe } from '../src/corpo_view';
import { campoAguaDaJanela, mundoDaJanela } from '../src/mundo_chunks';
import { type Colisor, colisoresDe } from '../src/sim/contato';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { baseJogo } from '../src/sim/mapa/relevo';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarChao } from '../src/sistemas/chao';
import { criarCriatura } from '../src/sistemas/criatura';
import type { Jogo, Quadro } from '../src/sistemas/tipos';
import { armazenamentoFalso } from './apoio/navegador';
import { semDesvio } from './apoio/sem_desvio';

const PX = 32, DT = 1 / 60;
const Q: Quadro = { real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 };
afterEach(() => { MONTANHA.ligada = false; });

const janelaEm = (x: number, z: number, semente: number): ReturnType<typeof gerarJanela> => gerarJanela(Math.round(x / 16) * 16 - 32, Math.round(z / 16) * 16 - 32, semente);
/** O chão e ela, de verdade, no mapa: sem planta nem pedra. */
function montar(mapa: ReturnType<typeof gerarJanela>) {
  armazenamentoFalso();
  const j = {
    janela: {
      origem: { x: mapa.origem[0], y: mapa.origem[1] }, mapa, agua: campoAguaDaJanela(mapa, aguaJson),
      mundo: mundoDaJanela(mapa, terrenosJson as never, { arvores: [] } as never), superficie: { fatorVelocidade: () => 1 },
    },
    mudancas: { edicoes: [] }, avisar: { lajes: () => {} }, cena: { caidas: () => [], pontes: () => [], colisoresCorpo: () => [] }, montanha: { fatorPasso: () => 1 }, alvos: [],
    elemento: { ligado: true, ativo(): boolean { return this.ligado; }, tomba: () => 0, alternar(): void { this.ligado = !this.ligado; } },
  };
  const jogo = j as unknown as Jogo, chao = criarChao(jogo);
  Object.assign(j, { chao });
  const criatura = criarCriatura(jogo);
  Object.assign(j, { criatura });
  chao.passo(Q);
  return { ...j.janela, chao, criatura, elemento: j.elemento };
}
type Cena = ReturnType<typeof montar>;
/** Ela segue a rota correndo; `antes` roda antes de cada quadro. Devolve os segundos até a rota acabar (`Infinity`: não acabou). */
function correr({ chao, criatura }: Cena, rota: Vec2[], depois: (n: number) => void, limite = 25): number {
  const corpo = criatura.nascer(rota[0]);
  corpo.olhar = v2(rota[1].x - rota[0].x, rota[1].y - rota[0].y);
  criatura.comandos.seguir(rota);
  for (let n = 1; n < limite / DT; n++) {
    if (n === 20) expect(criatura.comandos.correr()).toMatch(/^ok/);
    chao.passo(Q);
    criatura.passo(Q);
    depois(n);
    if (n > 20 && !corpo.emRota() && !corpo.emDeslocamento()) return n * DT;
  }
  return Infinity;
}
/** Uma reta de oeste a leste, do seco ao seco, por cima de 6 u ou mais de lago com mais de 0,2 u de água. */
function peloLago({ chao, origem }: Cena): { rota: Vec2[]; meio: number } {
  for (let z = 6; z < 74; z += 4) for (let x = 13, ini = -1, fundas = 0; x < 71; x++) {
    const f = chao.fundura(origem.x + x + 0.5, origem.y + z + 0.5);
    if (f > 0.02) {
      if (ini < 0) ini = x;
      if (f > 0.2) fundas++;
    } else {
      if (ini > 13 && fundas >= 6) return { rota: Array.from({ length: (x + 10 - ini) * 2 + 1 }, (_, k) => v2((ini - 5 + k / 2) * PX, (z + 0.5) * PX)), meio: (ini + x) / 2 * PX };
      ini = -1;
      fundas = 0;
    }
  }
  throw new Error('sem lago');
}

describe.each([42, 7, 3])('correr até o lago (semente %i)', (semente) => {
  const lago = (): Cena => {
    const b = descreverBacia(0, 0, semente, baseJogo);
    return montar(janelaEm(b.lagoX - b.raioLago, b.lagoZ, semente));
  };
  /** Onde ela se apoia agora, e a lâmina dali. */
  const apoio = ({ chao, criatura, mundo }: Cena): { y: number; lamina: number; leito: number; funda: boolean } => {
    const { x, y } = chao.local(criatura.corpo.pos);
    return { y: mundo.apoioEm(criatura.corpo.pos), lamina: chao.lamina(x, y), leito: chao.leito(x, y), funda: chao.fundura(x, y) > 0.21 };
  };

  it('ela segue por cima e sai do outro lado; solta no meio, cai na água e sai a pé, mais devagar', () => {
    const corrida = lago(), { rota, meio } = peloLago(corrida), fim = rota[rota.length - 1];
    let porCima = 0;
    const direto = correr(corrida, rota, () => {
      const a = apoio(corrida);
      if (!corrida.criatura.correSobreAgua() || !a.funda) return;
      expect(a.y).toBeCloseTo(Math.max(a.lamina, a.leito), 6);
      porCima++;
    });
    expect(porCima).toBeGreaterThan(30);
    expect(Math.hypot(corrida.criatura.corpo.pos.x - fim.x, corrida.criatura.corpo.pos.y - fim.y)).toBeLessThan(PX);

    const solta = lago();
    let naAgua = 0;
    const devagar = correr(solta, rota, () => {
      const { corpo, comandos } = solta.criatura;
      if (corpo.correndo() && corpo.pos.x > meio) comandos.pararDeCorrer();
      if (corpo.correndo() || corpo.pos.x < meio) return;
      const a = apoio(solta);
      if (!a.funda) return;
      expect(a.y).toBeCloseTo(Math.max(a.leito, a.lamina - nadoDe(1)), 6);
      expect(a.y).toBeLessThan(a.lamina - 0.1);
      naAgua++;
    });
    expect(naAgua).toBeGreaterThan(10);
    expect(devagar).toBeGreaterThan(direto + 0.5);
    expect(Math.hypot(solta.criatura.corpo.pos.x - fim.x, solta.criatura.corpo.pos.y - fim.y)).toBeLessThan(PX);
  });

  it('sem o elemento, ela corre dentro da água, no ritmo do vau e do nado, e sai do outro lado; desligado no meio, afunda ali e segue', () => {
    const ligada = lago(), { rota, meio } = peloLago(ligada), fim = rota[rota.length - 1], direto = correr(ligada, rota, () => {});
    for (const desde of [-Infinity, meio]) {
      const cena = lago();
      let naAgua = 0;
      const s = correr(cena, rota, () => {
        const { corpo, comandos } = cena.criatura;
        if (corpo.pos.x >= desde && cena.elemento.ligado) expect(comandos.alternarElemento()).toBe('ok');
        const a = apoio(cena);
        if (cena.elemento.ligado || !a.funda) return;
        expect(cena.criatura.correSobreAgua()).toBe(false);
        expect(a.y).toBeCloseTo(Math.max(a.leito, a.lamina - nadoDe(1)), 6);
        if (corpo.correndo()) naAgua++;
      });
      expect(naAgua, `desde ${desde}`).toBeGreaterThan(10);
      expect(s).toBeGreaterThan(direto + 0.2);
      expect(s).toBeLessThan(25);
      expect(Math.hypot(cena.criatura.corpo.pos.x - fim.x, cena.criatura.corpo.pos.y - fim.y)).toBeLessThan(PX);
    }
  });

  it('o tiro no meio do lago a faz cair na água enquanto ela para, e depois ela segue por cima', () => {
    const cena = lago(), { rota, meio } = peloLago(cena);
    let parada = 0, depoisDela = 0, atirou = false;
    correr(cena, rota, () => {
      const { corpo, comandos } = cena.criatura, a = apoio(cena);
      if (!atirou && corpo.pos.x > meio) {
        atirou = true;
        expect(comandos.atirar(v2(corpo.pos.x, corpo.pos.y - 5 * PX))).toMatch(/^ok/);
      } else if (atirou && a.funda && corpo.correndo()) {
        if (corpo.emDeslocamento()) { if (parada) depoisDela++; return; }
        expect(a.y).toBeCloseTo(Math.max(a.leito, a.lamina - nadoDe(1)), 6);
        parada++;
      }
    });
    expect(parada).toBeGreaterThan(10);
    expect(depoisDela).toBeGreaterThan(0);
  });

  it('barrada no lago com a corrida ligada, cercada de pedras, ela fica dentro da água', () => {
    const cena = lago(), { rota, meio } = peloLago(cena), { y } = rota[0];
    // No grupo das árvores: o da flora o chão refaz.
    colisoresDe(cena.mundo).definir('arvores', Array.from({ length: 24 }, (_, k): Colisor => {
      const p = v2(meio + Math.cos(k * Math.PI / 12) * 1.9 * PX, y + Math.sin(k * Math.PI / 12) * 1.9 * PX);
      return { tipo: 'pedra', a: p, b: { ...p }, raio: 0.5 * PX, altura: 3 };
    }));
    let presa = 0;
    // (sem o desvio: com ele, o lobo para em outro canto do cerco, às vezes no raso)
    semDesvio(() => correr(cena, [v2(meio, y), ...rota.filter((p) => p.x > meio + PX)], () => {
      const { corpo } = cena.criatura, a = apoio(cena);
      if (!corpo.correndo() || !corpo.barrado()) return;
      expect(a.y).toBeCloseTo(Math.max(a.leito, a.lamina - nadoDe(1)), 6);
      if (a.funda) presa++;
    }, 6));
    expect(presa).toBeGreaterThan(30);
  });

  it('o caminho que acaba no meio do lago acaba com ela dentro da água, e dali ela sai', () => {
    const cena = lago(), { rota, meio } = peloLago(cena);
    expect(correr(cena, rota.filter((p) => p.x <= meio), () => {})).toBeLessThan(15);
    expect(cena.criatura.correSobreAgua()).toBe(false);
    const a = apoio(cena);
    expect(a.y).toBeCloseTo(Math.max(a.leito, a.lamina - nadoDe(1)), 6);
    const { corpo, comandos } = cena.criatura;
    comandos.seguir([{ ...corpo.pos }, ...rota.filter((p) => p.x > corpo.pos.x + PX)]);
    for (let n = 0; n < 15 / DT && corpo.emRota(); n++) cena.criatura.passo(Q);
    expect(cena.chao.fundura(cena.chao.local(corpo.pos).x, cena.chao.local(corpo.pos).y)).toBeLessThan(0.05);
  });
});

describe.each([7, 2024])('os paredões da montanha (semente %i)', (semente) => {
  let mapa: ReturnType<typeof gerarJanela>;
  beforeAll(() => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(semente);
    mapa = janelaEm(m.x + 60, m.z + 40, semente);
  });

  it('a poça do rastro não a leva parede acima: contra eles, ela corre como no seco', () => {
    MONTANHA.ligada = true;
    const c = 40 * PX;
    let barrada = 0;
    for (let k = 0; k < 8; k++) {
      const u = Math.cos(k * Math.PI / 4), v = Math.sin(k * Math.PI / 4), rota = Array.from({ length: 50 }, (_, i) => v2(c + u * i * PX / 2, c + v * i * PX / 2));
      const [seca, molhada] = [0, 0.17].map((poca) => {
        const cena = montar(mapa), { agua } = cena, andou: Vec2[] = [];
        correr(cena, rota, (n) => {
          // O mais que o rastro põe numa célula, em todas menos as do rio, assim que ela corre.
          if (n === 20) agua.agua.forEach((f, i) => { if (f < poca && !agua.rios.has(i)) agua.agua[i] = poca; });
          andou.push({ ...cena.criatura.corpo.pos });
        }, 6);
        return andou;
      });
      expect(molhada).toEqual(seca);
      const fim = seca[seca.length - 1];
      if (Math.hypot(fim.x - c, fim.y - c) < 20 * PX) barrada++;
    }
    expect(barrada).toBeGreaterThan(1);
  });
});
