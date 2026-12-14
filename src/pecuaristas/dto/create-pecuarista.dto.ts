import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CpfCnpj } from '../../common/documentos.util';
import { FazendaDoPecuaristaDto } from './fazenda-do-pecuarista.dto';

/**
 * Dado bancário opcional: espaços nas pontas são removidos e vazio vira null (sem dado).
 * Banco, agência e conta juntos ou nenhum: regra no service (validarDadosBancarios), que
 * na edição também considera o que já está gravado.
 */
function DadoBancarioOpcional(maxLength: number): PropertyDecorator {
  return (alvo, propriedade) => {
    ApiPropertyOptional({ maxLength, nullable: true })(alvo, propriedade);
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') return value;
      const texto = value.trim();
      return texto === '' ? null : texto;
    })(alvo, propriedade);
    IsOptional()(alvo, propriedade);
    IsString()(alvo, propriedade);
    MaxLength(maxLength)(alvo, propriedade);
  };
}

export class CreatePecuaristaDto {
  @ApiProperty({ maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100, {
    message: 'O nome do pecuarista pode ter no máximo 100 caracteres',
  })
  nome_pecuarista: string;

  @ApiProperty({ enum: ['fisico', 'juridico'] })
  @IsIn(['fisico', 'juridico'])
  fisico_juridico: string;

  @ApiProperty({
    maxLength: 20,
    example: '123.456.789-09',
    description:
      'CPF (pessoa física) ou CNPJ (jurídica), conforme fisico_juridico, com dígitos ' +
      'verificadores válidos. Aceita sem pontuação; é gravado formatado.',
  })
  @IsString()
  @IsNotEmpty()
  @CpfCnpj()
  @MaxLength(20)
  cpf_cnpj: string;

  @DadoBancarioOpcional(20)
  banco?: string | null;

  @DadoBancarioOpcional(10)
  agencia?: string | null;

  @DadoBancarioOpcional(20)
  conta?: string | null;

  /** Independente de banco/agência/conta. */
  @DadoBancarioOpcional(50)
  chave_pix?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Usuário a quem o pecuarista é direcionado; `null` = "Todos" (todos os usuários o ' +
      'enxergam). Usuário Normal só enxerga os pecuaristas "Todos" e aqueles em que é o ' +
      'responsável. Só o Admin define: enviado por um Normal, é ignorado (na criação, o ' +
      'responsável passa a ser ele mesmo). Padrão na criação pelo Admin: null (Todos).',
  })
  @IsOptional()
  @ValidateIf((o: CreatePecuaristaDto) => o.responsavel_id !== null)
  @IsInt()
  responsavel_id?: number | null;

  @ApiProperty({
    type: [FazendaDoPecuaristaDto],
    description:
      'Pelo menos uma fazenda: nova (criada junto, na mesma transação) ou `{ fazenda_id }` de ' +
      'uma já cadastrada. Só no POST — depois, use POST /pecuaristas/:id/fazendas.',
  })
  @IsArray()
  @ArrayMinSize(1, {
    message: 'Cadastre pelo menos uma fazenda para o pecuarista',
  })
  @ValidateNested({ each: true })
  @Type(() => FazendaDoPecuaristaDto)
  fazendas: FazendaDoPecuaristaDto[];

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
