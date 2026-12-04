import { BadRequestException } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { registerDecorator, type ValidationOptions } from 'class-validator';

// Inscrição estadual de frigorífico e fazenda nos formatos de MS, GO, MT e SP. O estado não é
// informado nem guardado: o formato sai da quantidade de dígitos. O valor é gravado com a
// máscara. Só formato: dígito verificador não é conferido.
//
// Mesma implementação de sistema-castilho-agronegocios/src/lib/inscricao-estadual.ts (front),
// com os mesmos testes: alterar os dois juntos.
//
//   9 dígitos      XX.XXX.XXX-X       MS e GO
//   11 dígitos     XXXXXXXXXX-X       MT
//   12 dígitos     XXX.XXX.XXX.XXX    SP
//   P + 12 dígitos P-XXXXXXXX.X/XXX   SP, produtor rural (só fazenda)

export type TipoIE = 'frigorifico' | 'fazenda';

/** Máscara mais longa (16) com folga; é o tamanho da coluna no banco (VARCHAR(20)). */
export const TAMANHO_MAXIMO_IE = 20;

/** Formata progressivamente enquanto o usuário digita. Aceita valor com ou sem pontuação. */
export function formatarInscricaoEstadual(
  entrada: string,
  tipo: TipoIE,
): string {
  const bruto = (entrada ?? '').toUpperCase();
  const rural = tipo === 'fazenda' && /^\s*P/.test(bruto);
  const n = bruto.replace(/\D/g, '').slice(0, 12);

  if (rural) {
    // P-XXXXXXXX.X/XXX
    let out = 'P';
    if (n.length > 0) out += '-' + n.slice(0, 8);
    if (n.length > 8) out += '.' + n.slice(8, 9);
    if (n.length > 9) out += '/' + n.slice(9, 12);
    return out;
  }
  if (n.length <= 9) {
    // MS/GO: XX.XXX.XXX-X
    let out = n.slice(0, 2);
    if (n.length > 2) out += '.' + n.slice(2, 5);
    if (n.length > 5) out += '.' + n.slice(5, 8);
    if (n.length > 8) out += '-' + n.slice(8, 9);
    return out;
  }
  if (n.length <= 11) {
    // MT: XXXXXXXXXX-X
    return n.slice(0, 10) + (n.length > 10 ? '-' + n.slice(10) : '');
  }
  // SP: XXX.XXX.XXX.XXX
  return `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6, 9)}.${n.slice(9, 12)}`;
}

/** Valor COMPLETO e no formato de algum dos estados. */
export function validarInscricaoEstadual(valor: string, tipo: TipoIE): boolean {
  const v = (valor ?? '').trim();
  if (tipo === 'fazenda' && /^P-\d{8}\.\d\/\d{3}$/.test(v)) return true;
  return /^(\d{2}\.\d{3}\.\d{3}-\d|\d{10}-\d|\d{3}\.\d{3}\.\d{3}\.\d{3})$/.test(
    v,
  );
}

export function mensagemInscricaoEstadual(tipo: TipoIE): string {
  return (
    'Inscrição estadual incompleta ou em formato inválido (MS/GO: 9 dígitos; MT: 11; SP: 12' +
    (tipo === 'fazenda' ? '; produtor rural SP: P + 12).' : ').')
  );
}

/**
 * Normaliza (aplica a máscara, também a valores enviados sem pontuação) e valida o formato.
 * Use junto com @IsString/@IsNotEmpty/@MaxLength(20).
 */
export function IsInscricaoEstadual(
  tipo: TipoIE,
  options?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string'
        ? formatarInscricaoEstadual(value, tipo)
        : value,
    )(target, propertyName);
    registerDecorator({
      name: 'isInscricaoEstadual',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: mensagemInscricaoEstadual(tipo), ...options },
      constraints: [tipo],
      validator: {
        validate: (valor) =>
          typeof valor === 'string' && validarInscricaoEstadual(valor, tipo),
      },
    });
  };
}

/**
 * Edição (PATCH): só normaliza. Um valor válido sai mascarado; um fora do padrão chega ao
 * service como veio, que o aceita apenas se for igual ao já gravado (dados antigos, ex.: ' ',
 * que o usuário não alterou) — ver `inscricaoEstadualParaAtualizar`.
 */
export function NormalizarInscricaoEstadual(tipo: TipoIE): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const formatado = formatarInscricaoEstadual(value, tipo);
    return validarInscricaoEstadual(formatado, tipo) ? formatado : value;
  });
}

/**
 * Dados de uma edição com `inscricao_estadual` resolvida: sem o campo (não mexe) se não veio
 * ou se é igual ao gravado; com o novo valor se válido; senão, 400.
 */
export function comInscricaoEstadualParaAtualizar<
  T extends { inscricao_estadual?: string },
>(dto: T, gravado: string | null | undefined, tipo: TipoIE): T {
  const { inscricao_estadual: enviado, ...demais } = dto;
  if (enviado === undefined || enviado === gravado) return demais as T;
  if (!validarInscricaoEstadual(enviado, tipo)) {
    throw new BadRequestException(mensagemInscricaoEstadual(tipo));
  }
  return { ...demais, inscricao_estadual: enviado.trim() } as T;
}
