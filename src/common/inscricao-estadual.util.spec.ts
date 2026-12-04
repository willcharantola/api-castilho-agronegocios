import { BadRequestException } from '@nestjs/common';
import {
  comInscricaoEstadualParaAtualizar,
  formatarInscricaoEstadual,
  validarInscricaoEstadual,
  type TipoIE,
} from './inscricao-estadual.util';

// Mesma tabela de src/lib/inscricao-estadual.test.mjs (front).
describe('formatarInscricaoEstadual', () => {
  it.each<[string, TipoIE, string]>([
    ['281234568', 'frigorifico', '28.123.456-8'],
    ['28.123.456-8', 'frigorifico', '28.123.456-8'],
    ['00130000019', 'frigorifico', '0013000001-9'],
    ['109876547', 'frigorifico', '10.987.654-7'],
    ['110042490114', 'frigorifico', '110.042.490.114'],
    ['110042490114999', 'frigorifico', '110.042.490.114'],
    ['P012345678123', 'fazenda', 'P-01234567.8/123'],
    ['p-01234567.8/123', 'fazenda', 'P-01234567.8/123'],
    ['P', 'fazenda', 'P'],
    ['P0', 'fazenda', 'P-0'],
    ['P-', 'fazenda', 'P'],
    ['P012345678123', 'frigorifico', '012.345.678.123'],
    ['abc', 'frigorifico', ''],
    ['abc', 'fazenda', ''],
  ])('%s (%s) → %s', (entrada, tipo, esperado) => {
    expect(formatarInscricaoEstadual(entrada, tipo)).toBe(esperado);
  });

  it('é idempotente', () => {
    for (const v of [
      '28.123.456-8',
      '0013000001-9',
      '110.042.490.114',
      '2812',
      '2812345678',
    ]) {
      const uma = formatarInscricaoEstadual(v, 'frigorifico');
      expect(formatarInscricaoEstadual(uma, 'frigorifico')).toBe(uma);
    }
    expect(formatarInscricaoEstadual('P-01234567.8/123', 'fazenda')).toBe(
      'P-01234567.8/123',
    );
  });

  it('muda de máscara conforme a quantidade de dígitos', () => {
    expect(formatarInscricaoEstadual('2812345', 'frigorifico')).toBe(
      '28.123.45',
    );
    expect(formatarInscricaoEstadual('2812345678', 'frigorifico')).toBe(
      '2812345678',
    );
    expect(formatarInscricaoEstadual('28123456789', 'frigorifico')).toBe(
      '2812345678-9',
    );
  });
});

describe('validarInscricaoEstadual', () => {
  it.each(['28.123.456-8', '0013000001-9', '110.042.490.114'])(
    '%s é válida para frigorífico e fazenda',
    (v) => {
      expect(validarInscricaoEstadual(v, 'frigorifico')).toBe(true);
      expect(validarInscricaoEstadual(v, 'fazenda')).toBe(true);
    },
  );

  it('produtor rural SP (P) só vale na fazenda', () => {
    expect(validarInscricaoEstadual('P-01234567.8/123', 'fazenda')).toBe(true);
    expect(validarInscricaoEstadual('P-01234567.8/123', 'frigorifico')).toBe(
      false,
    );
  });

  it.each(['2812345678', '28.123.456', '', ' ', '281234568', 'ISENTO'])(
    '%j é inválida',
    (v) => {
      expect(validarInscricaoEstadual(v, 'frigorifico')).toBe(false);
      expect(validarInscricaoEstadual(v, 'fazenda')).toBe(false);
    },
  );
});

describe('comInscricaoEstadualParaAtualizar (edição)', () => {
  it('valor antigo fora do padrão reenviado sem alteração não bloqueia nem regrava', () => {
    expect(
      comInscricaoEstadualParaAtualizar(
        { nome_fazenda: 'Nova', inscricao_estadual: ' ' },
        ' ',
        'fazenda',
      ),
    ).toEqual({ nome_fazenda: 'Nova' });
  });

  it('sem o campo, não mexe', () => {
    expect(
      comInscricaoEstadualParaAtualizar<{
        nome_fazenda: string;
        inscricao_estadual?: string;
      }>({ nome_fazenda: 'Nova' }, ' ', 'fazenda'),
    ).toEqual({ nome_fazenda: 'Nova' });
  });

  it('valor novo válido é gravado', () => {
    expect(
      comInscricaoEstadualParaAtualizar(
        { inscricao_estadual: '0013000001-9' },
        ' ',
        'frigorifico',
      ),
    ).toEqual({ inscricao_estadual: '0013000001-9' });
  });

  it('valor novo inválido → 400', () => {
    expect(() =>
      comInscricaoEstadualParaAtualizar(
        { inscricao_estadual: '2812345678' },
        '28.123.456-8',
        'frigorifico',
      ),
    ).toThrow(BadRequestException);
  });
});
