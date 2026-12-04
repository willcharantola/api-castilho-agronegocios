import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  NormalizarInscricaoEstadual,
  TAMANHO_MAXIMO_IE,
} from '../../common/inscricao-estadual.util';
import { CreateCompradorDto } from './create-comprador.dto';

export class UpdateCompradorDto extends PartialType(
  OmitType(CreateCompradorDto, ['uuid_origem', 'inscricao_estadual'] as const),
) {
  @ApiPropertyOptional({
    maxLength: TAMANHO_MAXIMO_IE,
    example: '28.123.456-8',
    description:
      'Mesmas regras do cadastro. Um valor antigo fora do padrão (ex.: em branco) reenviado ' +
      'sem alteração é aceito e não muda nada; um valor novo precisa estar no formato.',
  })
  @IsOptional()
  @IsString()
  @NormalizarInscricaoEstadual('frigorifico')
  @MaxLength(TAMANHO_MAXIMO_IE)
  inscricao_estadual?: string;
}
