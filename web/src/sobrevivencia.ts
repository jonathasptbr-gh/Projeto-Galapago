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

/**
 * SOBREVIVÊNCIA (E1 do esqueleto): a barra de vida e necessidades na tela, a
 * opção em ⚙, a morte e o recomeço. A regra é `sim/necessidades.ts`; aqui só
 * o desenho e a entrada. Desligada, nada aparece, nada cai e o lobo tem o
 * tamanho de sempre — o jogo é o de antes.
 */
const DEFS = necessidadesJson as unknown as DefsNecessidades;
const CHAVE_RELOGIO = 'galapago-relogio-teste';

export interface Sobrevivencia {
  /** Um quadro: `dt` em segundos reais. */
  quadro(dt: number, acao: AcaoCorpo): void;
  /** Tamanho do lobo: bola de pelo depois da morte, com a opção ligada. */
  aplicarPorte(wolf: WolfActor): void;
  estado(): Record<string, unknown>;
}

export function criarSobrevivencia(opts: {
  sPorDia: number;
  /** A morte: guarda o que precisa antes do recomeço. */
  antesDoRecomeco: () => void;
}): Sobrevivencia {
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

  let acumulado = 0;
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
      if (passoDaOpcao(ligada, nec, dt, relogio, acao)) {
        mortoS = 0;
        if (morteEl) {
          morteEl.textContent = `${fraseDaMorte(nec.causa)}\nrecomeça como bola de pelo`;
          morteEl.hidden = false;
        }
      }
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
  };
}
