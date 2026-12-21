import { OmitType, PartialType } from '@nestjs/swagger';
import { CreatePesagemBalancaoDto } from './create-pesagem-balancao.dto';

// uuid_origem só existe na criação (sincronização offline).
export class UpdatePesagemBalancaoDto extends PartialType(
  OmitType(CreatePesagemBalancaoDto, ['uuid_origem'] as const),
) {}
