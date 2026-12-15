import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PermitirExterno, Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreatePecuaristaDto } from './dto/create-pecuarista.dto';
import { DefinirResponsavelDto } from './dto/definir-responsavel.dto';
import { FazendaDoPecuaristaDto } from './dto/fazenda-do-pecuarista.dto';
import { UpdatePecuaristaDto } from './dto/update-pecuarista.dto';
import { PecuaristasService } from './pecuaristas.service';

@ApiTags('pecuaristas')
@ApiBearerAuth()
// Visibilidade (pecuaristas-visibilidade.ts): Admin e Normal enxergam todos; o Externo só os
// direcionados a ele (os demais respondem 404) e só consulta (escrita → 403). Cadastrar:
// Admin e Normal. Alterar, excluir e definir o responsável: só Admin.
@Controller('pecuaristas')
export class PecuaristasController {
  constructor(private readonly pecuaristasService: PecuaristasService) {}

  @ApiOperation({
    description:
      'Admin: responsavel_id opcional (usuário Externo; null ou ausente = Interno). Normal: ' +
      'responsavel_id é ignorado (Interno). Externo: 403.',
  })
  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePecuaristaDto,
  ) {
    return this.pecuaristasService.create(dto, user);
  }

  @ApiOperation({
    description:
      'Admin e Normal: todos, com responsavel_id e responsavel ({ usuario_id, nome, ' +
      'sobrenome } ou null = Interno). Externo: só os direcionados a ele, sem o responsável.',
  })
  @PermitirExterno()
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.pecuaristasService.findAll(user);
  }

  // Antes de ':id', senão "responsavel" seria lido como id.
  @ApiOperation({
    summary: 'Define o responsável de vários pecuaristas',
    description:
      'Mesmo responsável Externo (ou null = Interno) para todos os pecuaristas informados, numa ' +
      'transação. Negócios já criados não mudam.',
  })
  @Roles('Admin')
  @Patch('responsavel')
  definirResponsavel(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: DefinirResponsavelDto,
  ) {
    return this.pecuaristasService.definirResponsavel(
      dto.pecuarista_ids,
      dto.responsavel_id,
      user,
    );
  }

  @PermitirExterno()
  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.pecuaristasService.findOne(id, user);
  }

  @Roles('Admin')
  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePecuaristaDto,
  ) {
    return this.pecuaristasService.update(id, dto, user);
  }

  @Roles('Admin')
  @Delete(':id')
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.pecuaristasService.remove(id, user);
  }

  // Fazenda nova (criada e vinculada) ou `{ fazenda_id }` de uma existente (visível para o
  // usuário). Vincular de novo uma fazenda já vinculada não é erro.
  @Post(':id/fazendas')
  associarFazenda(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: FazendaDoPecuaristaDto,
  ) {
    return this.pecuaristasService.associarFazenda(id, dto, user);
  }

  @Roles('Admin')
  @Delete(':id/fazendas/:fazendaId')
  desassociarFazenda(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Param('fazendaId', ParseIntPipe) fazendaId: number,
  ) {
    return this.pecuaristasService.desassociarFazenda(id, fazendaId, user);
  }
}
