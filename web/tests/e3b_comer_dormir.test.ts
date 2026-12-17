import { describe, expect, it } from 'vitest';
import defsJson from '../src/data/necessidades.json';
import perigoJson from '../src/data/perigo.json';
import calendario from '../src/data/calendario.json';
import { Necessidades, fraseDaMorte, type DefsNecessidades } from '../src/sim/necessidades';
import { decidirComer, fomeDaMordida, sedeDaMordida } from '../src/sim/comer';
import { decidirDormir, podeDormirPorToque } from '../src/sim/frio_sono';
import {
  Afinidade, Recusas, decidirApagar, decidirIda, decidirMordida, forcaInstinto, hesitacaoDoTraco,
  ignoraComando, raioDoInstinto, segueMarca,
} from '../src/sim/instinto';

const DEFS = defsJson as unknown as DefsNecessidades;
const C = DEFS.comer;
const FS = DEFS.frio_sono;
const I = DEFS.instinto;
const A = DEFS.afinidade;
const S_DIA = calendario.escala.segundos_reais_por_dia;

const idaBase = {
  ocupada: false, saciada: false, marcada: null as { especie: string } | null,
  instinto: null as { especie: string } | null, forca: 0, efetiva: 0.5, recusas: new Recusas(),
};

describe('E3b: comer pela marca e o instinto', () => {
  it('com a afinidade efetiva alta (ou o sono controlado) ela vai sozinha à comida marcada', () => {
    const m = { especie: 'macieira' };
    expect(decidirIda({ ...idaBase, marcada: m, efetiva: A.seguir_marca }, I, A)).toEqual({ ir: true, por: 'marca' });
    expect(decidirIda({ ...idaBase, marcada: m, efetiva: A.seguir_marca - 0.01 }, I, A)).toEqual({ ir: false });
    // o sono controlado (≥ 50 %) soma o bônus: a afinidade inicial passa do limiar
    const af = new Afinidade(A);
    expect(segueMarca(af.efetiva(0.9), A)).toBe(true);
    expect(segueMarca(af.efetiva(0.3), A)).toBe(false);
    // ocupada (traço do jogador, dormindo) ou saciada: não vai
    expect(decidirIda({ ...idaBase, marcada: m, efetiva: 1, ocupada: true }, I, A).ir).toBe(false);
    expect(decidirIda({ ...idaBase, marcada: m, efetiva: 1, saciada: true }, I, A).ir).toBe(false);
  });

  it('o instinto é zero com a fome alta e cresce conforme ela cai; o raio cresce junto', () => {
    expect(forcaInstinto(I.inicio, I)).toBe(0);
    expect(forcaInstinto(0.9, I)).toBe(0);
    expect(forcaInstinto(0, I)).toBe(1);
    expect(forcaInstinto(0.1, I)).toBeGreaterThan(forcaInstinto(0.4, I));
    expect(raioDoInstinto(0, I)).toBe(I.raio_min_m);
    expect(raioDoInstinto(1, I)).toBe(I.raio_max_m);
  });

  it('com o instinto forte ela desvia sozinha para o comível que não recusa', () => {
    const rec = new Recusas();
    const f = forcaInstinto(0.2, I);
    expect(f).toBeGreaterThanOrEqual(I.forca_desvia);
    expect(decidirIda({ ...idaBase, instinto: { especie: 'amora' }, forca: f, recusas: rec }, I, A)).toEqual({ ir: true, por: 'instinto' });
    // fraco demais: não desvia
    expect(decidirIda({ ...idaBase, instinto: { especie: 'amora' }, forca: I.forca_desvia / 2, recusas: rec }, I, A).ir).toBe(false);
    rec.passouMal('amora');
    expect(decidirIda({ ...idaBase, instinto: { especie: 'amora' }, forca: f, recusas: rec }, I, A).ir).toBe(false);
  });

  it('ignora cada vez mais o traço que a afasta da comida', () => {
    const paraLa = { x: 1, y: 0 }, contra = { x: -1, y: 0.2 };
    expect(ignoraComando(0.9, paraLa, paraLa, 0)).toBe(false); // na direção da comida: obedece
    expect(ignoraComando(0.9, contra, paraLa, 0.5)).toBe(true);
    expect(ignoraComando(0.3, contra, paraLa, 0.5)).toBe(false);
    expect(ignoraComando(0, contra, paraLa, 0)).toBe(false);
    expect(ignoraComando(1, contra, null, 0)).toBe(false); // sem comida à vista
    // a chance de ignorar é a força: cresce com a fome
    const conta = (forca: number) => Array.from({ length: 100 }, (_, i) => ignoraComando(forca, contra, paraLa, i / 100)).filter(Boolean).length;
    expect(conta(0.8)).toBeGreaterThan(conta(0.3));
  });

  it('sem marca nem instinto, parar perto da fruta não come; marcada, come', () => {
    const rec = new Recusas();
    expect(decidirMordida({ especie: 'macieira', marcada: false, forca: 0, efetiva: 0.5, recusas: rec }, A)).toBe('nada');
    expect(decidirMordida({ especie: 'macieira', marcada: true, forca: 0, efetiva: 0.5, recusas: rec }, A)).toBe('morde');
    expect(decidirMordida({ especie: 'macieira', marcada: false, forca: 0.3, efetiva: 0.5, recusas: rec }, A)).toBe('morde');
  });
});

describe('E3b: nutrição — carne > fruta e verdura; fruta dá sede', () => {
  it('a presa repõe mais fome que qualquer fruta, verdura ou cogumelo', () => {
    const maior = Math.max(...Object.values(C.fome_por_mordida));
    expect(perigoJson.presa.fome).toBeGreaterThan(maior);
  });

  it('a fruta suculenta repõe também um pouco de sede; verdura, cogumelo e tóxico não', () => {
    for (const fruta of ['macieira', 'pereira', 'amora', 'morango']) expect(sedeDaMordida(C, fruta)).toBeGreaterThan(0);
    for (const outra of ['cenoura', 'boleto', 'castanheiro', 'azevinho', 'mata_moscas']) expect(sedeDaMordida(C, outra)).toBe(0);
    const n = new Necessidades(DEFS, S_DIA);
    n.fome = 0.5;
    n.sede = 0.5;
    n.comer(fomeDaMordida(C, 'macieira'), 0, sedeDaMordida(C, 'macieira'));
    expect(n.fome).toBeCloseTo(0.5 + C.fome_por_mordida.macieira, 6);
    expect(n.sede).toBeCloseTo(0.5 + C.sede_por_mordida.macieira, 6);
    // a caixa ferida aperta também a sede reposta
    const f = new Necessidades(DEFS, S_DIA);
    f.vida = 0.4;
    f.sede = 0.39;
    f.comer(0, 0, 0.5);
    expect(f.sede).toBeCloseTo(0.4, 6);
  });
});

describe('E3b: beber automático', () => {
  it('na beira, parada, ela bebe sozinha (antes de comer) e a sede enche', () => {
    const base = { ligada: true, morta: false, parada: true, paradaS: C.parado_para_agir, desdeMordidaS: 9, fome: 0.3, sede: 0.3, naBeira: true, temComida: true };
    expect(decidirComer(base, C)).toBe('beber');
    // a sede que mal caiu (99,9 %) não a prende na beira: ela come; bebendo, segue até encher
    expect(decidirComer({ ...base, sede: 0.999, desdeMordidaS: 9 }, C)).toBe('morder');
    expect(decidirComer({ ...base, sede: 0.999, bebendo: true }, C)).toBe('beber');
    const n = new Necessidades(DEFS, S_DIA);
    n.sede = 0;
    for (let i = 0; i < 30 * 6; i++) n.beber(1 / 30, C.sede_por_segundo);
    expect(n.sede).toBe(1);
  });

  it('beber com a sede baixa sobe a afinidade (necessidade atendida); com ela alta, não', () => {
    const af = new Afinidade(A);
    expect(af.atender('beber', 0.2)).toBe(true);
    expect(af.valor).toBeCloseTo(A.inicial + A.atendida, 6);
    expect(af.atender('beber', 0.9)).toBe(false);
    expect(af.valor).toBeCloseTo(A.inicial + A.atendida, 6);
  });
});

describe('E3b: tóxico — ícone de envenenado e recusa em graus', () => {
  it('a mordida tóxica acende o envenenado: dano baixo por segundo por um tempo, gastando sede', () => {
    const n = new Necessidades(DEFS, S_DIA);
    n.envenenar(C.toxico_veneno_s);
    expect(n.icones()).toContain('veneno');
    const sede0 = n.sede;
    for (let i = 0; i < 30 * 5; i++) n.passo(1 / 30, 'parado');
    expect(n.vida).toBeLessThan(1);
    expect(n.sede).toBeLessThan(sede0 - DEFS.barra.veneno_sede_s * 4);
    // passa: o ícone apaga e o dano para
    for (let i = 0; i < 30 * C.toxico_veneno_s; i++) n.passo(1 / 30, 'parado');
    expect(n.icones()).not.toContain('veneno');
    // uma mordida não mata (dá para evitar)
    expect(n.morta).toBe(false);
  });

  it('mordidas seguidas somam (até o teto) e matam: MORREU ENVENENADO', () => {
    const n = new Necessidades(DEFS, S_DIA);
    for (let i = 0; i < 6; i++) n.envenenar(C.toxico_veneno_s);
    expect(n.venenoS).toBe(DEFS.barra.veneno_max_s);
    let morreu = false;
    for (let t = 0; t < 30 * 600 && !morreu; t++) {
      if (t % (30 * 10) === 0) n.envenenar(C.toxico_veneno_s);
      morreu = n.passo(1 / 30, 'parado');
    }
    expect(morreu).toBe(true);
    expect(fraseDaMorte(n.causa)).toBe('MORREU ENVENENADO');
  });

  it('depois de passar mal ela recusa a espécie; o grau cresce e pede afinidade cada vez maior', () => {
    const rec = new Recusas();
    const mordida = (marcada: boolean, efetiva: number) => decidirMordida({ especie: 'azevinho', marcada, forca: 1, efetiva, recusas: rec }, A);
    expect(mordida(false, 0.5)).toBe('morde'); // ela não sabe de antemão
    expect(rec.passouMal('azevinho')).toBe(1);
    expect(mordida(false, 1)).toBe('nada'); // sem marca, nunca o recusado
    expect(mordida(true, A.recusa_limiar[0])).toBe('morde');
    expect(mordida(true, A.recusa_limiar[0] - 0.01)).toBe('recusa');
    rec.passouMal('azevinho');
    expect(mordida(true, A.recusa_limiar[0])).toBe('recusa');
    expect(mordida(true, A.recusa_limiar[1])).toBe('morde');
    rec.passouMal('azevinho');
    rec.passouMal('azevinho');
    expect(mordida(true, A.recusa_limiar[1])).toBe('recusa');
    expect(mordida(true, A.recusa_limiar[2])).toBe('morde'); // grau alto: só com afinidade muito alta
    expect(rec.recusa('macieira')).toBe(false);
  });

  it('mandar comer o recusado reduz a afinidade (mais quando ela obedece)', () => {
    const a = new Afinidade(A), b = new Afinidade(A);
    a.mandouRecusado(true);
    b.mandouRecusado(false);
    expect(a.valor).toBeLessThan(b.valor);
    expect(b.valor).toBeLessThan(A.inicial);
  });
});

describe('E3b: dormir pelo toque e os limites de sono', () => {
  it('de dia só com o sono abaixo da metade; à noite abaixo de 80 %', () => {
    const dia = 1, noite = 0;
    expect(podeDormirPorToque(0.49, dia, FS)).toBe(true);
    expect(podeDormirPorToque(0.5, dia, FS)).toBe(false);
    expect(podeDormirPorToque(0.7, dia, FS)).toBe(false);
    expect(podeDormirPorToque(0.79, noite, FS)).toBe(true);
    expect(podeDormirPorToque(0.8, noite, FS)).toBe(false);
  });

  it('deitada fica deitada (à noite ou até encher); andar acorda', () => {
    const b = { dormindo: true, parada: true, sono: 0.6, luzSolar: 1 };
    expect(decidirDormir(b, FS)).toBe(true);
    expect(decidirDormir({ ...b, parada: false }, FS)).toBe(false);
    expect(decidirDormir({ ...b, sono: 1 }, FS)).toBe(false);
    expect(decidirDormir({ ...b, sono: 1, luzSolar: 0 }, FS)).toBe(true);
  });

  it('sono zerado: procura a copa; chegou, sem copa ou passou o prazo, deita onde está', () => {
    expect(decidirApagar({ abrigo: true, procurandoS: 1, chegou: false }, I)).toBe('procura');
    expect(decidirApagar({ abrigo: true, procurandoS: 1, chegou: true }, I)).toBe('deita');
    expect(decidirApagar({ abrigo: false, procurandoS: 0, chegou: false }, I)).toBe('deita');
    expect(decidirApagar({ abrigo: true, procurandoS: I.abrigo_prazo_s, chegou: false }, I)).toBe('deita');
  });

  it('dormir pelo toque com o sono baixo sobe a afinidade', () => {
    const af = new Afinidade(A);
    af.atender('dormir', 0.3);
    expect(af.valor).toBeGreaterThan(A.inicial);
  });
});

describe('E3b: afinidade mínima (oculta e sutil)', () => {
  const dia = (af: Afinidade, trechos: number[], andando: boolean, dias = 1) => {
    for (let i = 0; i < 100; i++) af.passo(dias / 100, (dias * S_DIA) / 100, trechos, andando);
  };

  it('sobe devagar andando junto com as necessidades em dia', () => {
    const af = new Afinidade(A);
    dia(af, [0.8, 0.8, 0.8], true);
    expect(af.valor).toBeCloseTo(A.inicial + A.explorar_dia, 6);
    const parada = new Afinidade(A);
    dia(parada, [0.8, 0.8, 0.8], false);
    expect(parada.valor).toBeCloseTo(A.inicial, 6);
  });

  it('desce sobretudo com necessidades baixas sem atender (mais que o andar junto sobe)', () => {
    const af = new Afinidade(A);
    dia(af, [0.1, 0.8, 0.8], true);
    expect(af.valor).toBeLessThan(A.inicial);
    const pior = new Afinidade(A);
    dia(pior, [0.1, 0.1, 0.1], true);
    expect(pior.valor).toBeLessThan(af.valor);
    // fica no intervalo
    dia(pior, [0, 0, 0], false, 20);
    expect(pior.valor).toBe(0);
  });

  it('comandos demais (rajada) descem um pouco; o ritmo normal não', () => {
    const calma = new Afinidade(A);
    for (let i = 0; i < 30; i++) {
      calma.passo(0, 2, [1, 1, 1], false);
      calma.comando();
    }
    expect(calma.valor).toBeCloseTo(A.inicial, 6);
    const rajada = new Afinidade(A);
    for (let i = 0; i < 30; i++) {
      rajada.passo(0, 0.1, [1, 1, 1], false);
      rajada.comando();
    }
    expect(rajada.valor).toBeLessThan(A.inicial);
    expect(A.inicial - rajada.valor).toBeLessThan(0.1); // sutil
  });

  it('pesa no traço: baixa hesita e às vezes larga; alta segue na hora; nunca trava', () => {
    expect(hesitacaoDoTraco(0.8, 0, A)).toEqual({ esperaS: 0, larga: false });
    const baixa = hesitacaoDoTraco(0.1, 0.99, A);
    expect(baixa.esperaS).toBeGreaterThan(0);
    expect(baixa.esperaS).toBeLessThanOrEqual(A.hesita_max_s);
    expect(baixa.larga).toBe(false); // a maioria dos traços vale
    expect(hesitacaoDoTraco(0.1, 0, A).larga).toBe(true);
    expect(hesitacaoDoTraco(0, 0.5, A).larga).toBe(false); // a chance tem teto (larga_max < 1)
  });
});
