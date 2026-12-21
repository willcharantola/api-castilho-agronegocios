import { Prisma } from '@prisma/client';
import { calcularLoteBalancao, calcularPesoLiquido } from './balancao';
import { agregarPesosDosLotes, calcularLoteDoBalancao } from './calculo.util';

const dec = (valor: number) => new Prisma.Decimal(valor);

describe('calcularLoteBalancao', () => {
  const lote = {
    pesosLiquidos: [
      calcularPesoLiquido(40000, 15000),
      calcularPesoLiquido(33000, 15000),
    ],
    rendimentoCarcaca: dec(52),
    valorUnidade: dec(300),
    qtdAnimais: 28,
  };

  it('exemplo conferido à mão (43.000 kg, 52%, R$ 300/@)', () => {
    const r = calcularLoteBalancao(lote);
    expect(r.peso_total_quilos.toNumber()).toBe(43000);
    expect(r.peso_total_arroba.toNumber()).toBeCloseTo(1490.6667, 4);
    expect(r.valor_total_lote.toNumber()).toBe(447200);
    expect(r.peso_medio_quilos?.toNumber()).toBeCloseTo(1535.7143, 4);
    expect(r.peso_medio_arroba?.toNumber()).toBeCloseTo(53.2381, 4);
    expect(r.valor_medio_cabeca_lote?.toNumber()).toBe(15971.43);
  });

  it('sem quantidade de animais, as médias são null (não divide por zero)', () => {
    const r = calcularLoteBalancao({ ...lote, qtdAnimais: 0 });
    expect(r.peso_medio_quilos).toBeNull();
    expect(r.peso_medio_arroba).toBeNull();
    expect(r.valor_medio_cabeca_lote).toBeNull();
    expect(r.valor_total_lote.toNumber()).toBe(447200);
  });

  it('só o dinheiro é arredondado, com meio centavo para cima', () => {
    // 15,05 kg × 100% ÷ 15 × 0,30 = 0,301 → 0,30; 15,25 kg → 0,305 → 0,31
    const valor = (kg: number) =>
      calcularLoteBalancao({
        pesosLiquidos: [dec(kg)],
        rendimentoCarcaca: dec(100),
        valorUnidade: dec(0.3),
        qtdAnimais: 1,
      }).valor_total_lote.toNumber();
    expect(valor(15.05)).toBe(0.3);
    expect(valor(15.25)).toBe(0.31);
  });
});

describe('agregados do balanção', () => {
  const lote = (rendimento: number, qtd: number, pesos: number[]) =>
    calcularLoteDoBalancao(
      {
        valor_unidade: dec(300),
        rendimento_carcaca: dec(rendimento),
        qtd_animais: qtd,
      },
      pesos.map(dec),
    );

  it('lote sem caminhões: pesos null, valor 0, quantidade informada', () => {
    expect(lote(52, 28, [])).toMatchObject({
      qtd_animais: 28,
      valor_total_lote: 0,
      valor_medio_cabeca_lote: null,
      peso_total_quilos: null,
      rendimento_medio: null,
    });
  });

  it('não tem mais pesado nem mais leve', () => {
    expect(lote(52, 28, [25000])).toMatchObject({
      mais_pesado_quilos: null,
      mais_leve_quilos: null,
      mais_pesado_arroba: null,
      mais_leve_arroba: null,
    });
  });

  it('negócio: soma os lotes e pondera o rendimento pelo peso vivo', () => {
    const r = agregarPesosDosLotes([
      lote(50, 10, [30000]),
      lote(60, 10, [10000]),
    ]);
    expect(r.peso_total_quilos).toBe(40000);
    expect(r.peso_total_arroba).toBeCloseTo(1400, 6);
    expect(r.rendimento_medio).toBeCloseTo(52.5, 6); // e não 55
    expect(r.peso_medio_quilos).toBe(2000);
  });

  it('negócio sem caminhões: tudo null', () => {
    expect(agregarPesosDosLotes([lote(52, 28, [])]).peso_total_quilos).toBe(
      null,
    );
  });
});
