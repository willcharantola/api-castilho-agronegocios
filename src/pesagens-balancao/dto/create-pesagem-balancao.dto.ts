import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { HORA_REGEX } from '../../common/time.util';

/** Maiúsculas e sem espaços; vazio vira null. */
function normalizarPlaca({ value }: { value: unknown }) {
  if (typeof value !== 'string') return value;
  return value.replace(/\s+/g, '').toUpperCase() || null;
}

function vazioParaNull({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() || null : value;
}

const pesoInvalido = (campo: string) =>
  `${campo} deve ser um número com até 2 casas decimais`;

export class CreatePesagemBalancaoDto {
  @ApiPropertyOptional({
    maxLength: 10,
    nullable: true,
    type: String,
    description: 'Placa do caminhão; gravada em maiúsculas e sem espaços.',
  })
  @Transform(normalizarPlaca)
  @IsOptional()
  @IsString()
  @MaxLength(10)
  placa?: string | null;

  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    type: String,
    description: 'Número do tíquete impresso pela balança.',
  })
  @Transform(vazioParaNull)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  numero_ticket?: string | null;

  @ApiPropertyOptional({
    minimum: 1,
    nullable: true,
    type: Number,
    description: 'Cabeças neste caminhão (informativo).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  qtd_animais?: number | null;

  @ApiProperty({ description: 'Caminhão carregado (kg), maior que zero.' })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: pesoInvalido('peso_bruto') })
  @IsPositive({ message: 'O peso bruto deve ser maior que zero' })
  peso_bruto: number;

  @ApiProperty({
    minimum: 0,
    description: 'Caminhão vazio (kg), menor que o peso bruto.',
  })
  @IsNumber({ maxDecimalPlaces: 2 }, { message: pesoInvalido('peso_tara') })
  @Min(0, { message: 'A tara não pode ser negativa' })
  peso_tara: number;

  // peso_liquido (bruto − tara) é calculado pela API: enviado, o forbidNonWhitelisted
  // responde 400.

  @ApiPropertyOptional({
    example: '10:30',
    description:
      'Hora local da pesagem, HH:mm ou HH:mm:ss. Omitida, a API usa a hora atual no fuso do ' +
      'cliente.',
  })
  @ValidateIf((o: CreatePesagemBalancaoDto) => o.horario_pesagem != null)
  @Matches(HORA_REGEX, { message: 'horario_pesagem deve ser HH:mm' })
  horario_pesagem?: string;

  @ApiPropertyOptional({
    example: '2026-12-19T14:30:00.000Z',
    description:
      'Instante da pesagem em UTC. Omitido, a API usa o instante atual.',
  })
  @IsOptional()
  @IsDateString()
  data_pesagem?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identificador gerado no aparelho. Reenvios com o mesmo valor devolvem o registro já ' +
      'criado (idempotência da sincronização).',
  })
  @IsOptional()
  @IsUUID()
  uuid_origem?: string;
}
