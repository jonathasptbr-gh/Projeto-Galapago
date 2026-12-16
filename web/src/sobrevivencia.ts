import { criarLeitorPatas } from './patas_lobo';
import { gravarPreferencia, lerPreferencia } from './armazenamento';
import type { WolfActor } from './world';
import necessidadesJson from './data/necessidades.json';
import {
  CHAVE_SOBREVIVENCIA,
  NECESSIDADES,
  Necessidades,
  escalaDoPorte,
  fraseDaMorte,
  passoDaOpcao,
  proximoRelogioTeste,
  tetoDaEstamina,
  sobrevivenciaLigada,
  urlDoRecomeco,
  type AcaoCorpo,
  type DefsNecessidades,
} from './sim/necessidades';
import { COMIDOS, decidirComer, ehToxico, fomeDaMordida, nomeDoItem } from './sim/comer';
import { CicloDeVida, TRACOS, fatoresDoCiclo, nomeDoTraco, type Traco } from './sim/fases';
import type { Corpo } from './sim/corpo';
import { decidirDormir, passoMolhado, ritmoDoSono, temperaturaSentida, type Ambiente } from './sim/frio_sono';

/**
 * SOBREVIVÊNCIA (E1 do esqueleto): a barra de vida e necessidades na tela, a
 * opção em ⚙, a morte e o recomeço. A regra é `sim/necessidades.ts`; aqui só
 * o desenho e a entrada. Desligada, nada aparece, nada cai e o lobo tem o
 * tamanho de sempre — o jogo é o de antes.
 *
 * E2: parada perto da comida ela come; na beira da água, bebe (`sim/comer`).
 * O retorno é uma linha de texto curta na própria barra.
 *
 * E3: parada uns segundos com sono baixo, ou à noite, ela dorme; andar
 * acorda. O frio do ar e do lugar gasta o CALOR (teto da estamina) e depois a
 * vida; chuva e água molham e pioram o frio (`sim/frio_sono`). A linha mostra
 * o estado: DORMINDO · COM FRIO · MOLHADO.
 *
 * E5: a vida começa como bola de pelo e cresce (filhote, adulto); a fase dá
 * o tamanho, a velocidade, o pulo e a resistência ao frio. Ao anoitecer, uma
 * vez por noite, o relatório pausa o jogo e oferece três opções de
 * locomoção; a escolha favorece, não garante (`sim/fases`).
 */
const DEFS = necessidadesJson as unknown as DefsNecessidades;
const CHAVE_RELOGIO = 'galapago-relogio-teste';

export interface Sobrevivencia {
  /** Um quadro: `dt` em segundos reais. */
  quadro(dt: number, acao: AcaoCorpo): void;
  /** Tamanho do lobo: o da fase (E5), com a opção ligada. */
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
  /** E3: teto da energia do sprint (o calor); desligada, 1. */
  tetoEstamina(): number;
  /** E5: velocidade e pulo da fase e das escolhas no corpo (desligada, 1). */
  aplicarCorpo(corpo: Corpo): void;
  /** E5: o relatório noturno está aberto (o jogo pausa). */
  pausado(): boolean;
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
  /** E3: ar, lugar, chuva, copa, água e luz onde a criatura está (lido a cada 0,25 s). */
  ambiente: () => Ambiente | null;
}): Sobrevivencia {
  const C = DEFS.comer;
  const FS = DEFS.frio_sono;
  let ligada = sobrevivenciaLigada(lerPreferencia(CHAVE_SOBREVIVENCIA));
  const guardado = Number(lerPreferencia(CHAVE_RELOGIO));
  let relogio = DEFS.relogio_teste.includes(guardado) ? guardado : 1;
  const nec = new Necessidades(DEFS, opts.sPorDia);
  const ciclo = new CicloDeVida(DEFS.fases, opts.sPorDia);
  nec.resistenciaFrio = ciclo.fator('frio');
  let lobo: WolfActor | null = null;
  let escalaBase = 0;
  let footBase = 0;
  let mortoS = -1;

  const caixa = document.getElementById('necessidades');
  const barras = new Map<string, { barra: HTMLElement; valor: HTMLElement }>();
  for (const nome of ['vida', ...NECESSIDADES, 'calor']) {
    const linha = caixa?.querySelector<HTMLElement>(`[data-nec="${nome}"]`);
    const barra = linha?.querySelector<HTMLElement>('i');
    const valor = linha?.querySelector<HTMLElement>('b');
    if (barra && valor) barras.set(nome, { barra, valor });
  }
  const morteEl = document.getElementById('morte');
  const faseEl = document.getElementById('faseNec');
  const relatorioEl = document.getElementById('relatorio');
  const relatorioFaseEl = document.getElementById('relatorioFase');
  const relatorioRegraEl = document.getElementById('relatorioRegra');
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
    if (relatorioEl) relatorioEl.hidden = !(ligada && ciclo.relatorioAberto && !nec.morta);
  };
  const desenharFase = (): void => {
    if (!faseEl) return;
    const texto = `${ciclo.fase().nome} · DIA ${ciclo.idadeDias.toFixed(1).replace('.', ',')}`;
    if (faseEl.textContent !== texto) faseEl.textContent = texto;
  };
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  const abrirRelatorio = (): void => {
    if (relatorioFaseEl) {
      const g = TRACOS.map((t) => `${nomeDoTraco(t)} ${pct(ciclo.fator(t))}`).join(' · ');
      relatorioFaseEl.textContent = `${ciclo.fase().nome} · ${g}`;
    }
    if (relatorioRegraEl) {
      relatorioRegraEl.textContent = `LOCOMOÇÃO — ESCOLHA UMA. ${pct(DEFS.fases.chance)} DE CHANCE DE PEGAR (+${pct(DEFS.fases.ganho)}); SENÃO NADA MUDA.`;
    }
    desenharOpcoes();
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
    const k = escalaDoPorte(ligada, ciclo.fase().escala);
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
    if (!ligada) dormindo = false;
    desenharOpcoes();
    porte();
  });
  relogioBtn?.addEventListener('click', () => {
    relogio = proximoRelogioTeste(relogio, DEFS.relogio_teste);
    gravarPreferencia(CHAVE_RELOGIO, String(relogio));
    desenharOpcoes();
  });
  relatorioEl?.querySelectorAll<HTMLButtonElement>('button[data-traco]').forEach((b) => {
    b.addEventListener('click', () => {
      const e = ciclo.escolher(b.dataset.traco as Traco, Math.random());
      if (!e) return;
      nec.resistenciaFrio = ciclo.fator('frio');
      desenharOpcoes();
      avisar(e.pegou ? `${nomeDoTraco(e.traco)} +${pct(DEFS.fases.ganho)}` : `${nomeDoTraco(e.traco)}: NÃO PEGOU`, 3);
    });
  });
  reporBtn?.addEventListener('click', () => {
    nec.repor();
    desenharBarras();
  });
  desenharOpcoes();
  desenharBarras();
  desenharFase();

  const morrer = (): void => {
    mortoS = 0;
    // E5: a morte zera idade, fase e escolhas (o recomeço é a bola de pelo).
    ciclo.zerar();
    nec.resistenciaFrio = 1;
    desenharOpcoes();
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
  // E3: sono, frio e molhado.
  let dormindo = false;
  /** Segundos reais parada sem comer nem beber (para se deitar). */
  let quietaS = 0;
  let molhado = 0;
  let sentidaC: number | null = null;
  let amb: Ambiente | null = null;
  let ambS = 0;
  /** A linha de estado quando não há aviso de comer: DORMINDO · COM FRIO · MOLHADO. */
  const mostrarEstado = (dt: number): void => {
    if (!avisoEl) return;
    if (avisoS > 0 && (avisoS -= dt) > 0) return;
    const partes: string[] = [];
    if (dormindo) partes.push('DORMINDO');
    if (sentidaC !== null && sentidaC < FS.limiar_c) partes.push('COM FRIO');
    if (molhado > FS.molhado_aviso) partes.push('MOLHADO');
    const texto = partes.join(' · ');
    if (avisoEl.textContent !== texto) avisoEl.textContent = texto;
    avisoEl.hidden = !texto;
  };
  /** E2: parada perto, come ou bebe (tempo real, sem o relógio de teste). */
  const comerEBeber = (dt: number, acao: AcaoCorpo): void => {
    const parada = acao === 'parado';
    paradaS = parada ? paradaS + dt : 0;
    desdeMordida += dt;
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
      quietaS = 0;
      nec.beber(dt, C.sede_por_segundo);
      avisar(nec.sede >= 1 ? 'SEDE MATADA' : 'BEBENDO', 0.8);
      return;
    }
    if (faz !== 'morder') return;
    desdeMordida = 0;
    const achado = opts.procurarComida(C.alcance, C.alcance_alto);
    if (!achado) return;
    quietaS = 0;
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
          opts.antesDoRecomeco();
          location.replace(urlDoRecomeco(location.href));
        }
        return;
      }
      // E5: o relatório aberto pausa tudo até a escolha.
      if (ciclo.relatorioAberto) return;
      // E3: o ambiente não precisa ser lido a cada quadro.
      if ((ambS -= dt) <= 0) {
        ambS = 0.25;
        amb = opts.ambiente();
      }
      const parada = acao === 'parado';
      quietaS = parada ? quietaS + dt : 0;
      dormindo = amb ? decidirDormir({ dormindo, parada, paradaS: quietaS, sono: nec.sono, luzSolar: amb.luzSolar }, FS) : false;
      if (amb) {
        molhado = passoMolhado(molhado, amb, dt, FS);
        sentidaC = temperaturaSentida(amb, molhado, FS);
      }
      const ambPasso = amb && sentidaC !== null ? { sentidaC, dormindo, ritmoSono: ritmoDoSono(amb, FS) } : undefined;
      // E5: a idade (no tempo do E1) e o anoitecer.
      const fase = ciclo.passo(dt * relogio, amb ? amb.luzSolar : DEFS.fases.luz_anoitecer);
      if (fase.mudouFase) {
        porte();
        nec.resistenciaFrio = ciclo.fator('frio');
        avisar(`VIROU ${ciclo.fase().nome}`, 3);
      }
      if (fase.abriuRelatorio) {
        abrirRelatorio();
        return;
      }
      if (passoDaOpcao(ligada, nec, dt, relogio, acao, ambPasso)) morrer();
      else {
        if (!dormindo) comerEBeber(dt, acao);
        mostrarEstado(dt);
      }
      // A barra não precisa de 60 quadros por segundo.
      acumulado += dt;
      if (acumulado >= 0.25 || nec.morta) {
        acumulado = 0;
        desenharBarras();
        desenharFase();
      }
    },
    aplicarPorte(wolf) {
      lobo = wolf;
      escalaBase = wolf.root.scale.x;
      footBase = wolf.foot;
      porte();
    },
    estado() {
      const r1 = (v: number) => Number(v.toFixed(2));
      return {
        ligada, relogio, ...nec.estado(),
        fase: ciclo.fase().nome, idadeDias: Number(ciclo.idadeDias.toFixed(3)), relatorio: ciclo.relatorioAberto,
        ganhos: { ...ciclo.ganhos }, escolhas: ciclo.escolhas.length,
        dormindo, molhado: r1(molhado), sentidaC: sentidaC === null ? null : r1(sentidaC),
      };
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
    tetoEstamina: () => tetoDaEstamina(ligada, nec),
    aplicarCorpo(corpo) {
      const f = fatoresDoCiclo(ligada, ciclo);
      corpo.fatorVelocidade = f.velocidade;
      corpo.fatorPulo = f.pulo;
    },
    pausado: () => ligada && ciclo.relatorioAberto && !nec.morta,
  };
}
