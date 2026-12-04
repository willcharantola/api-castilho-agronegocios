import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Cnpj } from '../../common/documentos.util';
import {
  IsInscricaoEstadual,
  TAMANHO_MAXIMO_IE,
} from '../../common/inscricao-estadual.util';

export class CreateCompradorDto {
  @ApiProperty({ maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  nome_empresa: string;

  @ApiProperty({
    maxLength: 18,
    example: '11.222.333/0001-81',
    description: 'CNPJ válido; aceita sem pontuação e é gravado formatado.',
  })
  @IsString()
  @IsNotEmpty()
  @Cnpj()
  @MaxLength(18)
  cnpj: string;

  @ApiProperty({
    maxLength: TAMANHO_MAXIMO_IE,
    example: '28.123.456-8',
    description:
      'Inscrição estadual do frigorífico, com ou sem pontuação; gravada com a máscara do ' +
      'estado, deduzido pela quantidade de dígitos: MS/GO 9 (28.123.456-8), MT 11 ' +
      '(0013000001-9), SP 12 (110.042.490.114).',
  })
  @IsString()
  @IsNotEmpty({ message: 'Informe a inscrição estadual' })
  @IsInscricaoEstadual('frigorifico')
  @MaxLength(TAMANHO_MAXIMO_IE)
  inscricao_estadual: string;

  @ApiProperty({ maxLength: 30 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  municipio: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Identificador gerado no aparelho para cadastros feitos offline. Reenvios com o mesmo ' +
      'valor devolvem o registro já criado (idempotência da sincronização).',
  })
  @IsOptional()
  @IsUUID()
  uuid_origem?: string;
}
