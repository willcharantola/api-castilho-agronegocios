import {
  Body,
  Controller,
  Delete,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { FUSO_HEADER } from '../common/time.util';
import { CreatePesagemBalancaoDto } from './dto/create-pesagem-balancao.dto';
import { UpdatePesagemBalancaoDto } from './dto/update-pesagem-balancao.dto';
import { PesagensBalancaoService } from './pesagens-balancao.service';

// Mesmo acesso dos gados: Admin em qualquer negócio da empresa; os demais perfis, só nos
// negócios 'Publico' sob sua responsabilidade (senão 404). A pesagem não tem valores em R$.
// A leitura vem junto com o lote (GET /negocios/:id, /negocios/:id/pesagem e /lotes/:id).
@ApiTags('pesagens-balancao')
@ApiBearerAuth()
@Controller()
export class PesagensBalancaoController {
  constructor(private readonly service: PesagensBalancaoService) {}

  @ApiOperation({
    summary: 'Pesagem de um caminhão (modalidade "balancao")',
    description:
      'peso_liquido é calculado pela API. 400 se a tara não for menor que o bruto ou se o ' +
      'negócio não for "balancao".',
  })
  @ApiHeader({
    name: FUSO_HEADER,
    required: false,
    description: 'Fuso IANA do cliente, usado quando não há horario_pesagem.',
  })
  @Post('lotes/:loteId/pesagens-balancao')
  create(
    @Param('loteId', ParseIntPipe) loteId: number,
    @Body() dto: CreatePesagemBalancaoDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers(FUSO_HEADER) fuso?: string,
  ) {
    return this.service.create(loteId, dto, user, fuso);
  }

  @Patch('pesagens-balancao/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePesagemBalancaoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.update(id, dto, user);
  }

  @Delete('pesagens-balancao/:id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.remove(id, user);
  }
}
