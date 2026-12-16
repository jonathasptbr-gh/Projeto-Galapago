import { criarLeitorPatas } from './patas_lobo';
import { gravarPreferencia, lerPreferencia } from './armazenamento';
import type { WolfActor } from './world';
import necessidadesJson from './data/necessidades.json';
import {
  CHAVE_BOLA_DE_PELO,
  CHAVE_SOBREVIVENCIA,
  NECESSIDADES,
  Necessidades,
  escalaDoPorte,
  fraseDaMorte,
  passoDaOpcao,
  proximoRelogioTeste,
  sobrevivenciaLigada,
  urlDoRecomeco,
  type AcaoCorpo,
  type DefsNecessidades,
} from './sim/necessidades';
import { COMIDOS, decidirComer, ehToxico, fomeDaMordida, nomeDoItem } from './sim/comer';

/**
 * SOBREVIVÊNCIA (E1 do esqueleto): a barra de vida e necessidades na tela, a
 * opção em ⚙, a morte e o recomeço. A regra é `sim/necessidades.ts`; aqui só
 * o desenho e a entrada. Desligada, nada aparece, nada cai e o lobo tem o
 * tamanho de sempre — o jogo é o de antes.
 *
 * E2: parada perto da comida ela come; na beira da água, bebe (`sim/comer`).
 * O retorno é uma linha de texto curta na própria barra.
 */
const DEFS = necessidadesJson as unknown as DefsNecessidades;
const CHAVE_RELOGIO = 'galapago-relogio-teste';

export interface Sobrevivencia {
  /** Um quadro: `dt` em segundos reais. */
  quadro(dt: number, acao: AcaoCorpo): void;
  /** Tamanho do lobo: bola de pelo depois da morte, com a opção ligada. */
  aplicarPorte(wolf: WolfActor): void;
  estado(): Record<string, unknown>;
  /** E4 (perigo): a opção, o relógio de teste e a morte. */
  ligada(): boolean;
  relogio(): number;
  morta(): boolean;
  /** E4: dano direto (mordida, fogo), com a causa para a frase da morte. */
  ferir(dano: number, causa: 'predador' | 'fogo'): void;
  /** E4: comer a presa (o `comer` do E2, sem veneno). */
  reporFome(q: number): void;
}

export function criarSobrevivencia(opts: {
  sPorDia: number;
  /** A morte: guarda o que precisa antes do recomeço. */
  antesDoRecomeco: () => void;
  /** E2: o comível mais perto ao alcance (e como comê-lo), ou `null`. */
  procurarComida: (alcance: number, alto: number) => { especie: string; comer: () => void } | null;
  /** E2: a criatura está na beira (ou dentro) de alguma água, até `raio` u. */
  naBeira: (raio: number) => boolean;
  /** E2: a opção desligou — o comido volta à planta. */
  aoDesligar: () => void;
}): Sobrevivencia {
  const C = DEFS.comer;
  let ligada = sobrevivenciaLigada(lerPreferencia(CHAVE_SOBREVIVENCIA));
  const guardado = Number(lerPreferencia(CHAVE_RELOGIO));
  let relogio = DEFS.relogio_teste.includes(guardado) ? guardado : 1;
  const bolaDePelo = lerPreferencia(CHAVE_BOLA_DE_PELO) === '1';
  const nec = new Necessidades(DEFS, opts.sPorDia);
  let lobo: WolfActor | null = null;
  let escalaBase = 0;
  let footBase = 0;
  let mortoS = -1;

  const caixa = document.getElementById('necessidades');
  const barras = new Map<string, { barra: HTMLElement; valor: HTMLElement }>();
  for (const nome of ['vida', ...NECESSIDADES]) {
    const linha = caixa?.querySelector<HTMLElement>(`[data-nec="${nome}"]`);
    const barra = linha?.querySelector<HTMLElement>('i');
    const valor = linha?.querySelector<HTMLElement>('b');
    if (barra && valor) barras.set(nome, { barra, valor });
  }
  const morteEl = document.getElementById('morte');
  const avisoEl = document.getElementById('avisoNec');
  let avisoS = 0;
  const avisar = (texto: string, s = 1.6): void => {
    if (!avisoEl) return;
    if (avisoEl.textContent !== texto) avisoEl.textContent = texto;
    avisoEl.hidden = false;
    avisoS = s;
  };
  const botao = document.getElementById('sobrevivencia') as HTMLButtonElement | null;
  const relogioBtn = document.getElementById('relogioTeste') as HTMLButtonElement | null;
  const reporBtn = document.getElementById('reporNecessidades') as HTMLButtonElement | null;

  const desenharOpcoes = (): void => {
    if (botao) {
      botao.textContent = `SOBREVIVÊNCIA: ${ligada ? 'ON' : 'OFF'}`;
      botao.classList.toggle('on', ligada);
    }
    if (relogioBtn) {
      relogioBtn.textContent = `RELÓGIO DE TESTE: ${relogio}×`;
      relogioBtn.classList.toggle('on', relogio !== 1);
      relogioBtn.disabled = !ligada;
    }
    if (reporBtn) reporBtn.disabled = !ligada;
    if (caixa) caixa.hidden = !ligada;
  };
  const desenharBarras = (): void => {
    for (const [nome, el] of barras) {
      const v = nec[nome as 'vida'];
      el.barra.style.width = `${Math.round(v * 100)}%`;
      el.valor.textContent = String(Math.ceil(v * 100));
      el.barra.classList.toggle('baixo', v < 0.25);
    }
  };
  const porte = (): void => {
    if (!lobo) return;
    const k = escalaDoPorte(ligada, bolaDePelo, DEFS);
    lobo.root.scale.setScalar(escalaBase * k);
    lobo.foot = footBase * k;
    // O leitor das patas guarda o plano de apoio na escala em que nasceu.
    if (lobo.patas) lobo.patas = criarLeitorPatas(lobo.root, lobo.foot);
  };

  botao?.addEventListener('click', () => {
    ligada = !ligada;
    gravarPreferencia(CHAVE_SOBREVIVENCIA, ligada ? '1' : '0');
    if (!ligada && COMIDOS.tamanho > 0) {
      COMIDOS.limpar();
      opts.aoDesligar();
    }
    if (!ligada && avisoEl) avisoEl.hidden = true;
    desenharOpcoes();
    porte();
  });
  relogioBtn?.addEventListener('click', () => {
    relogio = proximoRelogioTeste(relogio, DEFS.relogio_teste);
    gravarPreferencia(CHAVE_RELOGIO, String(relogio));
    desenharOpcoes();
  });
  reporBtn?.addEventListener('click', () => {
    nec.repor();
    desenharBarras();
  });
  desenharOpcoes();
  desenharBarras();

  const morrer = (): void => {
    mortoS = 0;
    if (avisoEl) avisoEl.hidden = true;
    desenharBarras();
    if (morteEl) {
      morteEl.textContent = `${fraseDaMorte(nec.causaDano ?? nec.causa)}\nrecomeça como bola de pelo`;
      morteEl.hidden = false;
    }
  };

  let acumulado = 0;
  let paradaS = 0;
  let desdeMordida = 1e9;
  let consultaS = 0;
  let beira = false;
  /** E2: parada perto, come ou bebe (tempo real, sem o relógio de teste). */
  const comerEBeber = (dt: number, acao: AcaoCorpo): void => {
    const parada = acao === 'parado';
    paradaS = parada ? paradaS + dt : 0;
    desdeMordida += dt;
    if (avisoS > 0 && (avisoS -= dt) <= 0 && avisoEl) avisoEl.hidden = true;
    if (!parada || paradaS < C.parado_para_agir) {
      beira = false;
      consultaS = 0;
      return;
    }
    // A beira não precisa ser lida a cada quadro (17 pontos da grade de água).
    if ((consultaS -= dt) <= 0) {
      consultaS = 0.2;
      beira = opts.naBeira(C.beira);
    }
    const base = { ligada, morta: nec.morta, parada, paradaS, desdeMordidaS: desdeMordida, fome: nec.fome, sede: nec.sede, naBeira: beira };
    const faz = decidirComer({ ...base, temComida: true }, C);
    if (faz === 'beber') {
      nec.beber(dt, C.sede_por_segundo);
      avisar(nec.sede >= 1 ? 'SEDE MATADA' : 'BEBENDO', 0.8);
      return;
    }
    if (faz !== 'morder') return;
    desdeMordida = 0;
    const achado = opts.procurarComida(C.alcance, C.alcance_alto);
    if (!achado) return;
    achado.comer();
    const toxico = ehToxico(achado.especie);
    const nome = nomeDoItem(achado.especie);
    const morreu = nec.comer(fomeDaMordida(C, achado.especie), toxico ? C.toxico_vida : 0);
    avisar(toxico ? `${nome}: FEZ MAL` : `COMEU ${nome}`, toxico ? 2.4 : 1.6);
    desenharBarras();
    if (morreu) morrer();
  };

  return {
    quadro(dt, acao) {
      if (!ligada) return;
      if (mortoS >= 0) {
        mortoS += dt;
        if (mortoS >= DEFS.segundos_morto) {
          mortoS = -1e9; // uma vez só
          gravarPreferencia(CHAVE_BOLA_DE_PELO, '1');
          opts.antesDoRecomeco();
          location.replace(urlDoRecomeco(location.href));
        }
        return;
      }
      if (passoDaOpcao(ligada, nec, dt, relogio, acao)) morrer();
      else comerEBeber(dt, acao);
      // A barra não precisa de 60 quadros por segundo.
      acumulado += dt;
      if (acumulado >= 0.25 || nec.morta) {
        acumulado = 0;
        desenharBarras();
      }
    },
    aplicarPorte(wolf) {
      lobo = wolf;
      escalaBase = wolf.root.scale.x;
      footBase = wolf.foot;
      porte();
    },
    estado() {
      return { ligada, relogio, bolaDePelo, ...nec.estado() };
    },
    ligada: () => ligada,
    relogio: () => relogio,
    morta: () => nec.morta,
    ferir(dano, causa) {
      if (ligada && nec.ferir(dano, causa)) morrer();
    },
    reporFome(q) {
      if (ligada) nec.comer(q);
    },
  };
}
