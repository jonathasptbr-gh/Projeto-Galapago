import { criarLeitorPatas } from './patas_lobo';
import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';
import type { WolfActor } from './world';
import necessidadesJson from './data/necessidades.json';
import {
  CHAVES_ANTIGAS,
  CHAVE_SOBREVIVENCIA,
  ICONES,
  NECESSIDADES,
  Necessidades,
  energiaDoSprint,
  fraseDaMorte,
  passoDaOpcao,
  porteDoLobo,
  proximoRelogioTeste,
  sobrevivenciaLigada,
  urlDoRecomeco,
  type AcaoCorpo,
  type DefsNecessidades,
  type Evento,
} from './sim/necessidades';
import { COMIDOS, decidirComer, ehToxico, fomeDaMordida, nomeDoItem } from './sim/comer';
import { CicloDeVida, TRACOS, fatoresDoCiclo, nomeDoTraco, type Traco } from './sim/fases';
import type { Corpo } from './sim/corpo';
import { decidirDormir, passoMolhado, ritmoDoSono, temperaturaDoCalor, temperaturaSentida, type Ambiente } from './sim/frio_sono';

/**
 * SOBREVIVÊNCIA (esqueleto): a barra na tela, a opção em ⚙, a morte e o
 * recomeço. A regra é `sim/necessidades.ts`; aqui só o desenho e a entrada.
 * **Desligada por padrão** (operador, 2026-12-17): nada aparece, nada cai,
 * a estamina antiga volta e o lobo tem o tamanho de sempre — o jogo de antes.
 *
 * E1b (barra unificada): a VIDA é a caixa, e dentro dela a linha
 * fome | sede | sono (cor + ícone) é a energia; a caixa ferida aperta a
 * linha. Frio, calor e queimadura são ícones no canto da caixa. O trecho
 * zerado bloqueia (fome: habilidades; sede: corrida e pulo; sono: ela apaga).
 *
 * E2: parada perto da comida ela come; na beira da água, bebe (`sim/comer`).
 * E3: parada uns segundos com sono baixo, ou à noite, ela dorme; andar
 * acorda; chuva e água molham (`sim/frio_sono`).
 * E5: a vida começa como bola de pelo e cresce; ao anoitecer, uma vez por
 * noite, o relatório pausa o jogo (`sim/fases`).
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
  /** E4: dano direto (mordida); o fogo acende a queimadura (E1b). */
  ferir(dano: number, causa: 'predador' | 'fogo'): void;
  /** E4: comer a presa (o `comer` do E2, sem veneno). */
  reporFome(q: number): void;
  /** E5 + E1b: velocidade, pulo, sprint e bloqueios no corpo (desligada, o de sempre). */
  aplicarCorpo(corpo: Corpo): void;
  /** E5: o relatório noturno está aberto (o jogo pausa). */
  pausado(): boolean;
  /** E1b: um comando do jogador (custa sono). False = ela está apagada e o ignora. */
  comando(acao?: string): boolean;
  /** E1b: uma habilidade pontual (gasta fome). False = fome zerada, não sai. */
  habilidade(nome: Extract<Evento, 'cratera' | 'fogo' | 'vento'>): boolean;
  /** E2b: a água da corrida, `dt` s reais (gasta fome). False = fome zerada. */
  habilidadeContinua(dt: number): boolean;
  /** E1b: a habilidade sairia agora? (sem gastar) */
  podeHabilidade(): boolean;
  /** E1b: eventos do corpo que custam (o pulo gasta sede). */
  eventosCorpo(eventos: readonly string[]): void;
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
  // B35: a bola de pelo guardada pelo E1 não vale mais (a fase é do E5).
  for (const k of CHAVES_ANTIGAS) apagarPreferencia(k);
  let ligada = sobrevivenciaLigada(lerPreferencia(CHAVE_SOBREVIVENCIA));
  const guardado = Number(lerPreferencia(CHAVE_RELOGIO));
  let relogio = DEFS.relogio_teste.includes(guardado) ? guardado : 1;
  const nec = new Necessidades(DEFS, opts.sPorDia);
  const ciclo = new CicloDeVida(DEFS.fases, opts.sPorDia);
  nec.resistenciaFrio = ciclo.fator('frio');
  let lobo: WolfActor | null = null;
  /** B35: a medida de nascença do lobo (escala, pé e apoio das patas na pose de descanso). */
  let base: { escala: number; foot: number; apoio: [number, number, number, number] | null } | null = null;
  let mortoS = -1;

  const caixa = document.getElementById('necessidades');
  const caixaVida = document.getElementById('caixaVida');
  const trechos = new Map<string, { trecho: HTMLElement; barra: HTMLElement }>();
  for (const nome of NECESSIDADES) {
    const trecho = caixa?.querySelector<HTMLElement>(`[data-nec="${nome}"]`);
    const barra = trecho?.querySelector<HTMLElement>('i');
    if (trecho && barra) trechos.set(nome, { trecho, barra });
  }
  const icones = new Map<string, HTMLElement>();
  for (const nome of ICONES) {
    const el = caixa?.querySelector<HTMLElement>(`[data-icone="${nome}"]`);
    if (el) icones.set(nome, el);
  }
  const energiaEl = document.getElementById('energyWrap');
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
    // E1b: ligada, a estamina deixa de existir (a energia é a linha da barra).
    if (energiaEl) energiaEl.hidden = ligada;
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
  /**
   * A caixa tem a largura da vida; cada trecho ocupa um terço dela e enche
   * pela fração da caixa (o trecho nunca passa da vida): ferida a 60 %, a
   * linha inteira só cabe em 60 % da moldura.
   */
  const desenharBarras = (): void => {
    const vida = Math.max(0, nec.vida);
    if (caixaVida) caixaVida.style.width = `${(vida * 100).toFixed(1)}%`;
    for (const [nome, el] of trechos) {
      const v = nec[nome as 'fome'];
      el.barra.style.width = `${vida > 0 ? Math.min(100, (v / vida) * 100).toFixed(1) : 0}%`;
      el.trecho.classList.toggle('baixo', v < 0.25 && v > 0);
      el.trecho.classList.toggle('zerado', v <= 0);
    }
    const acesos = nec.icones();
    for (const [nome, el] of icones) el.hidden = !acesos.includes(nome as never);
  };
  const porte = (): void => {
    if (!lobo || !base) return;
    const p = porteDoLobo(ligada, ciclo.fase().escala, base);
    lobo.root.scale.setScalar(p.escala);
    lobo.foot = p.foot;
    // O leitor das patas guarda o plano de apoio na escala em que nasceu: é
    // refeito na pose do clipe (sem a trava da pata do quadro) e o apoio de
    // descanso vem da medida de nascença, na escala nova.
    if (lobo.patas && base.apoio) {
      lobo.mixer.update(0);
      const k = p.escala / base.escala;
      const novo = criarLeitorPatas(lobo.root, lobo.foot);
      if (novo) lobo.patas = { ...novo, apoio: base.apoio.map((h) => h * k) as [number, number, number, number] };
    }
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
  let calorC: number | null = null;
  let amb: Ambiente | null = null;
  let ambS = 0;
  let apagadaAntes = false;
  /** A linha de estado quando não há aviso: APAGADA/DORMINDO · MOLHADO (frio e calor são ícones). */
  const mostrarEstado = (dt: number): void => {
    if (!avisoEl) return;
    if (avisoS > 0 && (avisoS -= dt) > 0) return;
    const partes: string[] = [];
    if (nec.apagada) partes.push('APAGADA');
    else if (dormindo) partes.push('DORMINDO');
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
    // E1b: saciada é relativo à caixa (a fome não passa da vida).
    const teto = Math.max(1e-6, nec.vida);
    const base = { ligada, morta: nec.morta, parada, paradaS, desdeMordidaS: desdeMordida, fome: nec.fome / teto, sede: nec.sede / teto, naBeira: beira };
    const faz = decidirComer({ ...base, temComida: true }, C);
    if (faz === 'beber') {
      quietaS = 0;
      nec.beber(dt, C.sede_por_segundo);
      avisar(nec.sede >= teto ? 'SEDE MATADA' : 'BEBENDO', 0.8);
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

  /** A opção está valendo agora (ligada, viva e sem o relatório aberto). */
  const ativa = (): boolean => ligada && !nec.morta && mortoS < 0;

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
      // E1b: apagada (sono zerado), ela dorme onde está, parada ou não.
      dormindo = nec.apagada || (amb ? decidirDormir({ dormindo, parada, paradaS: quietaS, sono: nec.sono, luzSolar: amb.luzSolar }, FS) : false);
      if (amb) {
        molhado = passoMolhado(molhado, amb, dt, FS);
        sentidaC = temperaturaSentida(amb, molhado, FS);
        calorC = temperaturaDoCalor(amb, molhado, FS);
      }
      const ambPasso = amb && sentidaC !== null ? { sentidaC, calorC: calorC ?? sentidaC, dormindo, ritmoSono: ritmoDoSono(amb, FS) } : undefined;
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
        if (nec.apagada && !apagadaAntes) avisar('APAGOU DE SONO', 2.4);
        apagadaAntes = nec.apagada;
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
      base = { escala: wolf.root.scale.x, foot: wolf.foot, apoio: wolf.patas ? [...wolf.patas.apoio] : null };
      porte();
    },
    estado() {
      const r1 = (v: number) => Number(v.toFixed(2));
      return {
        ligada, relogio, ...nec.estado(),
        fase: ciclo.fase().nome, idadeDias: Number(ciclo.idadeDias.toFixed(3)), relatorio: ciclo.relatorioAberto,
        ganhos: { ...ciclo.ganhos }, escolhas: ciclo.escolhas.length,
        dormindo, molhado: r1(molhado), sentidaC: sentidaC === null ? null : r1(sentidaC),
        calorC: calorC === null ? null : r1(calorC), escala: lobo ? Number(lobo.root.scale.x.toFixed(4)) : null,
      };
    },
    ligada: () => ligada,
    relogio: () => relogio,
    morta: () => nec.morta,
    ferir(dano, causa) {
      if (!ligada) return;
      // E1b: o fogo não arranca vida de uma vez: acende a queimadura (ícone, dano baixo).
      if (causa === 'fogo') nec.queimar();
      else if (nec.ferir(dano, causa)) morrer();
    },
    reporFome(q) {
      if (ligada) nec.comer(q);
    },
    aplicarCorpo(corpo) {
      const f = fatoresDoCiclo(ligada, ciclo);
      const on = ativa();
      corpo.fatorVelocidade = f.velocidade * (on ? nec.fatorAndar() : 1);
      corpo.fatorPulo = f.pulo;
      corpo.energia = energiaDoSprint(on, nec, corpo.energia);
      const b = on ? nec.bloqueios() : null;
      corpo.bloqueio.correr = !!b?.correr;
      corpo.bloqueio.pular = !!b?.pular;
      corpo.bloqueio.quieta = !!b?.semControle;
      // Apagada, a rota (ou o traço ao vivo) não vale: ela ignora o comando.
      if (b?.semControle && corpo.emRota()) corpo.cancelarRota();
    },
    pausado: () => ligada && ciclo.relatorioAberto && !nec.morta,
    comando(acao) {
      if (!ativa() || acao === 'soltar_segurar') return true;
      return nec.gastar('comando');
    },
    habilidade(nome) {
      return ativa() ? nec.gastar(nome) : true;
    },
    habilidadeContinua(dt) {
      return ativa() ? nec.gastarContinuo('agua', dt) : true;
    },
    podeHabilidade: () => !ativa() || !nec.bloqueios().habilidades,
    eventosCorpo(eventos) {
      if (!ativa()) return;
      // E2b: o bote (pulo manual) gasta bem mais sede que o pulo automático do degrau.
      for (const e of eventos) {
        if (e === 'bote:on' || e === 'bote:mira') nec.gastar('bote');
        else if (e === 'pulo:auto') nec.gastar('pulo');
      }
    },
  };
}
