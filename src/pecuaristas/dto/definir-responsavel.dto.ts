import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsInt,
  ValidateIf,
} from 'class-validator';

/** PATCH /pecuaristas/responsavel: o mesmo responsável para vários pecuaristas. */
export class DefinirResponsavelDto {
  @ApiProperty({ type: [Number], example: [3, 7, 12] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe ao menos um pecuarista' })
  @IsInt({ each: true })
  pecuarista_ids: number[];

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Usuário Externo da empresa, ou `null` = Interno.',
  })
  @IsDefined({ message: 'Informe responsavel_id (ou null para Interno)' })
  @ValidateIf((o: DefinirResponsavelDto) => o.responsavel_id !== null)
  @IsInt()
  responsavel_id: number | null;
}
