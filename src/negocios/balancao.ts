import { Prisma } from '@prisma/client';

// Cálculo da modalidade "balancao": o gado é pesado por caminhão (bruto − tara), sem peso por
// animal. Funções puras, testadas em balancao.spec.ts.

const { Decimal } = Prisma;

const KG_POR_ARROBA = 15;

const centavos = (valor: Prisma.Decimal) =>
  valor.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Peso vivo do caminhão (kg): bruto − tara. */
export function calcularPesoLiquido(
  pesoBruto: number,
  pesoTara: number,
): Prisma.Decimal {
  return new Decimal(pesoBruto).minus(pesoTara);
}

/**
 * Valores de um lote do balanção, a partir do peso líquido de cada caminhão. A arroba é de
 * carcaça e é calculada sobre o total do lote, sem arredondar: só o dinheiro tem 2 casas.
 */
export function calcularLoteBalancao(p: {
  pesosLiquidos: Prisma.Decimal[];
  /** % */
  rendimentoCarcaca: Prisma.Decimal;
  /** R$ por arroba de carcaça. */
  valorUnidade: Prisma.Decimal;
  qtdAnimais: number;
}) {
  const pesoVivo = p.pesosLiquidos.reduce((a, b) => a.plus(b), new Decimal(0));
  const pesoCarcaca = pesoVivo.mul(p.rendimentoCarcaca).div(100);
  const arrobas = pesoCarcaca.div(KG_POR_ARROBA);
  // TODO: confirmar com o cliente a unidade do preço. Se for R$/kg de carcaça, trocar por
  // pesoCarcaca.mul(p.valorUnidade) e espelhar em src/lib/balancao.ts do front.
  const valorTotal = centavos(arrobas.mul(p.valorUnidade));
  const qtd = p.qtdAnimais > 0 ? p.qtdAnimais : null;
  return {
    peso_total_quilos: pesoVivo,
    peso_total_arroba: arrobas,
    rendimento_medio: p.rendimentoCarcaca,
    peso_medio_quilos: qtd ? pesoVivo.div(qtd) : null,
    peso_medio_arroba: qtd ? arrobas.div(qtd) : null,
    valor_total_lote: valorTotal,
    valor_medio_cabeca_lote: qtd ? centavos(valorTotal.div(qtd)) : null,
  };
}
