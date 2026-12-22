import { describe, expect, it } from 'vitest';
import defsJson from '../../dados/necessidades.json';
import calendario from '../../dados/calendario.json';
import {
  CicloDeVida, ELEMENTOS, TRACOS, ehNoite, fatoresDoCiclo, habilidadesLiberadas, sortearPeso, textoDaVivencia, textoDoEfeito,
} from '../src/sim/fases';
import { Necessidades, type DefsNecessidades } from '../src/sim/necessidades';
import { passoMolhado, temperaturaSentida, type Ambiente } from '../src/sim/frio_sono';
import { Corpo } from '../src/sim/corpo';

const DEFS = defsJson as unknown as DefsNecessidades;
const F = DEFS.fases;
const FS = DEFS.frio_sono;
const S_DIA = calendario.escala.segundos_reais_por_dia;
const L = F.lua_dias;

/** Roda `seg` segundos reais a 60 quadros/s, com o relógio de teste, a luz dada e ela dormindo ou não. */
function rodar(c: CicloDeVida, seg: number, relogio = 1, luz = 1, dormindo = false): number {
  let aberturas = 0;
  for (let t = 0; t < seg; t += 1 / 60) if (c.passo((1 / 60) * relogio, luz, dormindo).abriuRelatorio) aberturas++;
  return aberturas;
}

/** Abre o relatório da noite (viu o dia, dorme à noite). */
function abrirNoite(c: CicloDeVida): void {
  c.passo(0.01, 0.9, false);
  expect(c.passo(0.01, 0.1, true).abriuRelatorio).toBe(true);
}

describe('E5b — fases da vida', () => {
  it('bola de pelo → filhote → adulto, cada fase uma troca de lua (7 dias)', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(c.fase().nome).toBe('BOLA DE PELO');
    expect(F.fases[0].ate_dias).toBe(L);
    expect(F.fases[1].ate_dias).toBe(2 * L);
    c.idadeDias = L - 0.001;
    expect(c.fase().nome).toBe('BOLA DE PELO');
    const r = c.passo(1, 1, false);
    expect(r.mudouFase).toBe(true);
    expect(r.lua).not.toBeNull();
    expect(c.fase().nome).toBe('FILHOTE');
    c.idadeDias = 2 * L + 0.1;
    expect(c.fase().nome).toBe('ADULTO');
    expect(c.fase().escala).toBe(1);
    expect(F.fases[0].escala).toBeLessThan(F.fases[1].escala);
  });

  it('o relógio de teste acelera: a 60× a primeira lua passa em ~45 s reais', () => {
    const lento = new CicloDeVida(F, S_DIA);
    const rapido = new CicloDeVida(F, S_DIA);
    rodar(lento, 30, 1);
    rodar(rapido, 30, 60);
    expect(rapido.idadeDias).toBeCloseTo(lento.idadeDias * 60, 6);
    expect(rapido.luas).toBe(0);
    rodar(rapido, (L * S_DIA) / 60 - 30 + 1, 60);
    expect(rapido.luas).toBe(1);
    expect(rapido.fase().nome).toBe('FILHOTE');
  });
});

describe('E5 — relatório noturno (B43 mantido)', () => {
  it('B43: dormindo à noite abre, uma vez por noite, e só depois de ver o dia', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(1);
    expect(c.relatorioAberto).toBe(true);
    c.escolher(0);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, false)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.45, true)).toBe(0);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(0);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 5, 1, 0.1, true)).toBe(1);
  });

  it('B43: acordada, o anoitecer não abre; dormir depois, ainda à noite, abre', () => {
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 5, 1, 0.9);
    expect(rodar(c, 30, 1, 0.1, false)).toBe(0);
    expect(rodar(c, 1, 1, 0.1, true)).toBe(1);
  });

  it('B43: apagar de sono à noite abre (apagada conta como dormindo)', () => {
    const nec = new Necessidades(DEFS, S_DIA);
    nec.sono = 0;
    nec.passo(0.01, 'parado');
    expect(nec.apagada).toBe(true);
    const c = new CicloDeVida(F, S_DIA);
    rodar(c, 5, 1, 0.9);
    expect(c.passo(0.01, 0.1, nec.apagada || false).abriuRelatorio).toBe(true);
  });

  it('B43: dormir de dia (e no crepúsculo acima do limiar) não abre', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(rodar(c, 10, 1, 0.9, true)).toBe(0);
    expect(rodar(c, 10, 1, F.luz_anoitecer + 0.05, true)).toBe(0);
    expect(ehNoite(F.luz_anoitecer, F)).toBe(false);
    expect(ehNoite(F.luz_anoitecer - 0.01, F)).toBe(true);
    expect(rodar(c, 1, 1, 0.1, true)).toBe(1);
  });

  it('aberto, a idade não corre (o jogo pausa), não conta vivência e só se escolhe uma vez', () => {
    const c = new CicloDeVida(F, S_DIA);
    abrirNoite(c);
    const idade = c.idadeDias;
    rodar(c, 60, 1, 0.1);
    c.viver('correr', 30);
    expect(c.idadeDias).toBe(idade);
    expect(c.dia.correr).toBeUndefined();
    expect(c.escolher(0)).not.toBeNull();
    expect(c.escolher(0)).toBeNull();
  });
});

describe('E5b — o registro do dia gera 3 opções coerentes', () => {
  it('as 3 opções são as que mais casam com o que ela viveu no dia', () => {
    const c = new CicloDeVida(F, S_DIA);
    c.viver('correr', 60); // 3 no placar
    c.viver('pular', 16); // 2
    c.viver('frio', 40); // 1
    c.viver('andar', 10); // pouco
    abrirNoite(c);
    expect(c.opcoes.map((o) => o.chave)).toEqual(['arquetipo:patas_longas', 'arquetipo:ancas_fortes', 'arquetipo:pelo_denso']);
    expect(c.opcoes.every((o) => o.tema === 'arquetipo' && o.classe)).toBe(true);
    expect(textoDaVivencia(c.dia, F)).toBe('CORREU 60 s · PULOU 16× · PASSOU FRIO 40 s · ANDOU 10 s');
  });

  it('sempre 3, sem repetir; dia vazio completa pela semana e pela ordem dos dados', () => {
    const c = new CicloDeVida(F, S_DIA);
    c.viver('nadar', 30);
    c.passo(0.01, 0.1, false); // anoiteceu
    c.passo(0.01, 0.9, false); // manhã: o dia zera, a semana fica
    expect(c.dia).toEqual({});
    expect(c.semana.nadar).toBe(30);
    abrirNoite(c);
    expect(c.opcoes).toHaveLength(3);
    expect(new Set(c.opcoes.map((o) => o.chave)).size).toBe(3);
    expect(c.opcoes[0].chave).toBe('arquetipo:patas_espalmadas');
    expect(c.opcoes[1].chave).toBe('arquetipo:patas_longas');
  });
});

describe('E5b — noites acumulam, a lua aplica', () => {
  it('cada escolha soma peso; a lua no dia 7 sorteia pelos pesos e aplica', () => {
    const c = new CicloDeVida(F, S_DIA, () => 0.1);
    for (let n = 0; n < 3; n++) {
      c.viver('pular', 8);
      abrirNoite(c);
      const i = c.opcoes.findIndex((o) => o.chave === 'arquetipo:ancas_fortes');
      expect(c.escolher(i)!.chave).toBe('arquetipo:ancas_fortes');
      c.passo(0.01, 0.9, false);
    }
    expect(c.pesos['arquetipo:ancas_fortes']).toBe(3 * F.peso_escolha);
    expect(c.mudancas).toEqual([]);
    // Ainda não é a lua: nada mudou.
    c.idadeDias = L - 0.0001;
    expect(c.fator('pulo')).toBe(F.fases[0].pulo);
    const r = c.passo(1, 0.9, false);
    expect(r.lua!.lua).toBe(1);
    expect(r.lua!.tema).toBe('arquetipo');
    expect(r.lua!.soVivencia).toBe(false);
    expect(r.lua!.mudanca!.chave).toBe('arquetipo:ancas_fortes');
    // Os pesos: escolhas (3) + vivência da semana (2, toda no pulo).
    expect(r.lua!.pesos['arquetipo:ancas_fortes']).toBeCloseTo(3 * F.peso_escolha + F.peso_vivencia, 9);
    // A semana nova começa limpa.
    expect(c.pesos).toEqual({});
    expect(c.semana).toEqual({});
  });

  it('favorece, não garante: o sorteio pode cair numa opção de menos peso', () => {
    const pesos = { a: 9, b: 1 };
    expect(sortearPeso(pesos, 0)).toBe('a');
    expect(sortearPeso(pesos, 0.89)).toBe('a');
    expect(sortearPeso(pesos, 0.91)).toBe('b');
    expect(sortearPeso({}, 0.5)).toBeNull();
    const c = new CicloDeVida(F, S_DIA, () => 0.99);
    c.viver('correr', 20);
    abrirNoite(c);
    c.escolher(c.opcoes.findIndex((o) => o.chave === 'arquetipo:patas_longas'));
    c.viver('frio', 400); // a semana passou muito frio
    expect(c.trocarLua('arquetipo').mudanca!.chave).toBe('arquetipo:pelo_denso');
  });

  it('sem escolha, a vivência decide sozinha', () => {
    const c = new CicloDeVida(F, S_DIA, () => 0.5);
    c.viver('nadar', 100);
    c.viver('correr', 1);
    c.idadeDias = L - 0.0001;
    const r = c.passo(1, 0.9, false).lua!;
    expect(r.soVivencia).toBe(true);
    expect(r.mudanca!.chave).toBe('arquetipo:patas_espalmadas');
    const total = Object.values(r.pesos).reduce((s, p) => s + p, 0);
    expect(total).toBeCloseTo(F.peso_vivencia, 9);
  });

  it('sem nada (nem escolha, nem vivência), a lua passa e nada muda', () => {
    const c = new CicloDeVida(F, S_DIA);
    const r = c.pularParaLua();
    expect(r.lua.mudanca).toBeNull();
    expect(c.luas).toBe(1);
    expect(c.idadeDias).toBe(L);
    expect(c.fase().nome).toBe('FILHOTE');
  });
});

describe('E5b — três camadas por mudança', () => {
  it('especialização (receita), adaptação (números) e evolução (texto)', () => {
    const c = new CicloDeVida(F, S_DIA);
    c.viver('correr', 60);
    const r = c.pularParaLua().lua;
    expect(r.mudanca!.nome).toBe('PATAS LONGAS');
    // receita: correr gasta 20 % menos sede
    expect(c.receita()['sprint.sede']).toBeCloseTo(0.8, 9);
    // números: velocidade da fase × 1,1 (agora filhote)
    expect(c.fator('velocidade')).toBeCloseTo(F.fases[1].velocidade * 1.1, 9);
    expect(c.fator('pulo')).toBe(F.fases[1].pulo);
    // texto
    expect(textoDoEfeito(r.mudanca!)).toBe('CORRER −20 % SEDE · VELOCIDADE +10 %');
    expect(c.mudancas.map((m) => m.nome)).toEqual(['PATAS LONGAS']);
  });

  it('a barra obedece à receita: correr gasta menos sede; o evento também', () => {
    const base = new Necessidades(DEFS, S_DIA);
    const esp = new Necessidades(DEFS, S_DIA);
    esp.receitaX = { 'sprint.sede': 0.8, 'pulo.sede': 0.5 };
    base.passo(20, 'sprint');
    esp.passo(20, 'sprint');
    expect(1 - esp.sede).toBeCloseTo((1 - base.sede) * 0.8, 9);
    expect(esp.fome).toBeCloseTo(base.fome, 9);
    const a = new Necessidades(DEFS, S_DIA);
    const b = new Necessidades(DEFS, S_DIA);
    b.receitaX = { 'pulo.sede': 0.5 };
    a.gastar('pulo');
    b.gastar('pulo');
    expect(1 - b.sede).toBeCloseTo((1 - a.sede) * 0.5, 9);
  });

  it('o corpo recebe os números (velocidade, pulo e dano); desligada, tudo 1', () => {
    const c = new CicloDeVida(F, S_DIA);
    expect(fatoresDoCiclo(false, c)).toEqual({ escala: 1, velocidade: 1, pulo: 1, frio: 1, dano: 1 });
    const l = fatoresDoCiclo(true, c);
    expect(l.escala).toBe(F.fases[0].escala);
    expect(l.dano).toBe(F.fases[0].dano);
    const a = new Corpo();
    const b = new Corpo();
    b.fatorVelocidade = 0.7;
    expect(b.velocidadeBase()).toBeCloseTo(a.velocidadeBase() * 0.7, 9);
    a._iniciarPulo();
    b.fatorPulo = 0.6;
    b._iniciarPulo();
    expect(b._puloAltura).toBeCloseTo(a._puloAltura * 0.6, 9);
  });
});

describe('E5b — o tema muda com a fase', () => {
  it('bola de pelo: arquétipo; filhote: elemento inicial; adulto: desempenho', () => {
    const c = new CicloDeVida(F, S_DIA, () => 0.5);
    c.viver('fogo', 6);
    c.viver('correr', 20);
    abrirNoite(c);
    expect(c.opcoes.every((o) => o.tema === 'arquetipo')).toBe(true);
    c.fechar();
    c.irParaFase(1);
    expect(c.tema()).toBe('elemento');
    c.passo(0.01, 0.9, false); // a manhã (o dia da vivência começa)
    c.viver('fogo', 6);
    c.viver('correr', 20);
    abrirNoite(c);
    expect(c.opcoes.map((o) => o.elemento)).toEqual(['fogo', 'vento', 'agua']);
    c.fechar();
    c.viver('fogo', 6);
    const lua = c.pularParaLua().lua;
    expect(lua.tema).toBe('elemento');
    expect(c.elementos()).toEqual(['fogo']);
    expect(c.receita()['fogo.fome']).toBeCloseTo(0.75, 9);
    expect(c.tema()).toBe('desempenho');
    abrirNoite(c);
    expect(c.opcoes.every((o) => o.tema === 'desempenho' && !o.segundo)).toBe(true);
  });

  it('adulto: às vezes (chance por relatório) a 3ª opção é o segundo elemento', () => {
    const c = new CicloDeVida(F, S_DIA, () => 0);
    c.irParaFase(1);
    c.viver('agua', 30);
    c.pularParaLua();
    expect(c.elementos()).toEqual(['agua']);
    abrirNoite(c);
    const s = c.opcoes[2];
    expect(s.segundo).toBe(true);
    expect(s.elemento).toBe('fogo');
    expect(s.nome).toMatch(/^SEGUNDO ELEMENTO/);
    c.escolher(2);
    // Só a escolha pesa (a semana não viveu nada): a lua aplica o segundo elemento.
    c.pularParaLua();
    expect(c.elementos()).toEqual(['agua', 'fogo']);
    // Com dois elementos, não aparece mais.
    abrirNoite(c);
    expect(c.opcoes.some((o) => o.segundo)).toBe(false);
    // Sem o sorteio a favor, não aparece.
    const d = new CicloDeVida(F, S_DIA, () => 0.99);
    d.irParaFase(1);
    d.viver('agua', 30);
    d.pularParaLua();
    abrirNoite(d);
    expect(d.opcoes.some((o) => o.segundo)).toBe(false);
    expect(F.segundo_elemento_chance).toBeGreaterThan(0);
    expect(F.segundo_elemento_chance).toBeLessThan(0.5);
  });

  it('elemento inicial: no jogo libera uma habilidade a cada tantos dias', () => {
    expect(habilidadesLiberadas(null, 99, F.libera_dias)).toEqual([]);
    expect(habilidadesLiberadas('vento', 0, F.libera_dias)).toEqual(['vento']);
    expect(habilidadesLiberadas('vento', F.libera_dias, F.libera_dias)).toHaveLength(2);
    expect(new Set(habilidadesLiberadas('vento', 99 * F.libera_dias, F.libera_dias))).toEqual(new Set(ELEMENTOS));
  });
});

describe('E5b — aperfeiçoamento do adulto', () => {
  it('usar a ação melhora o número dela, até o teto; antes de adulta, não', () => {
    const c = new CicloDeVida(F, S_DIA);
    c.viver('correr', 100);
    expect(c.aperfeicoamento('velocidade')).toBe(0);
    c.irParaFase(2);
    c.viver('correr', 100);
    c.viver('pular', 10);
    c.viver('cacar', 5);
    const A = F.aperfeicoamento;
    expect(c.aperfeicoamento('velocidade')).toBeCloseTo(100 * A.velocidade!.por, 9);
    expect(c.fator('velocidade')).toBeCloseTo(1 + 100 * A.velocidade!.por, 9);
    expect(c.fator('pulo')).toBeCloseTo(1 + 10 * A.pulo!.por, 9);
    expect(c.fator('dano')).toBeCloseTo(1 + 5 * A.dano!.por, 9);
    c.viver('correr', 1e6);
    expect(c.aperfeicoamento('velocidade')).toBe(A.velocidade!.max);
    // o corpo não muda: escala da fase
    expect(fatoresDoCiclo(true, c).escala).toBe(1);
    for (const t of TRACOS) expect(c.fator(t)).toBeGreaterThanOrEqual(1);
  });

  it('a morte zera idade, vivência, pesos e mudanças', () => {
    const c = new CicloDeVida(F, S_DIA);
    c.viver('correr', 60);
    c.pularParaLua();
    c.irParaFase(2);
    c.viver('correr', 100);
    c.zerar();
    expect(c.idadeDias).toBe(0);
    expect(c.fase().nome).toBe('BOLA DE PELO');
    expect(c.mudancas).toEqual([]);
    expect(c.receita()).toEqual({});
    expect(c.aperfeicoamento('velocidade')).toBe(0);
    expect(c.relatorioAberto).toBe(false);
  });
});

describe('E5b — frio e molhado', () => {
  const amb: Ambiente = { arC: FS.limiar_c + 4, lugarC: 0, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: 1 };

  it('molhada sente frio antes: a sentida cai e passa do limiar', () => {
    expect(temperaturaSentida(amb, 0, FS)).toBeGreaterThan(FS.limiar_c);
    expect(temperaturaSentida(amb, 1, FS)).toBeLessThan(FS.limiar_c);
    const seca = new Necessidades(DEFS, S_DIA);
    const molhada = new Necessidades(DEFS, S_DIA);
    seca.passo(1, 'parado', { sentidaC: temperaturaSentida(amb, 0, FS), dormindo: false, ritmoSono: 1, molhado: 0 });
    molhada.passo(1, 'parado', { sentidaC: temperaturaSentida(amb, 1, FS), dormindo: false, ritmoSono: 1, molhado: 1 });
    expect(seca.frio).toBe(false);
    expect(molhada.frio).toBe(true);
  });

  it('molhada, o frio dói mais (o mesmo frio tira mais vida)', () => {
    const frio = { sentidaC: FS.limiar_c - 5, dormindo: false, ritmoSono: 1 };
    const seca = new Necessidades(DEFS, S_DIA);
    const molhada = new Necessidades(DEFS, S_DIA);
    seca.vida = molhada.vida = 0.5;
    seca.fome = seca.sede = seca.sono = molhada.fome = molhada.sede = molhada.sono = 0.5;
    seca.passo(10, 'parado', { ...frio, molhado: 0 });
    molhada.passo(10, 'parado', { ...frio, molhado: 1 });
    // A diferença é só o dano extra do frio: frio_vida_dia × dias × molhado × x.
    expect(seca.vida - molhada.vida).toBeCloseTo((FS.frio_vida_dia * 10 * FS.frio_molhado_dano_x) / S_DIA, 9);
    expect(seca.fome).toBeCloseTo(molhada.fome, 9);
    expect(FS.frio_molhado_dano_x).toBeGreaterThan(0);
  });

  it('copa e mata abrigam da chuva; a céu aberto molha', () => {
    const chuva = { ...amb, chuva: 1 };
    const aberto = passoMolhado(0, chuva, 10, FS);
    const copa = passoMolhado(0, { ...chuva, copa: 1 }, 10, FS);
    const mata = passoMolhado(0, { ...chuva, mata: 1 }, 10, FS);
    expect(aberto).toBeGreaterThan(0.3);
    expect(copa).toBe(0);
    expect(mata).toBeGreaterThan(0);
    expect(mata).toBeLessThan(aberto * 0.5);
    // a resistência ao frio da fase ainda divide (E5)
    const fraca = new Necessidades(DEFS, S_DIA);
    const forte = new Necessidades(DEFS, S_DIA);
    fraca.resistenciaFrio = 0.7;
    forte.resistenciaFrio = 1.4;
    const f = { sentidaC: FS.limiar_c - 10, dormindo: false, ritmoSono: 1 };
    fraca.passo(30, 'parado', f);
    forte.passo(30, 'parado', f);
    expect(1 - fraca.vida).toBeGreaterThan(1 - forte.vida);
  });
});
