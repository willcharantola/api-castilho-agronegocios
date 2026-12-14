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
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CreatePecuaristaDto } from './dto/create-pecuarista.dto';
import { DefinirResponsavelDto } from './dto/definir-responsavel.dto';
import { FazendaDoPecuaristaDto } from './dto/fazenda-do-pecuarista.dto';
import { UpdatePecuaristaDto } from './dto/update-pecuarista.dto';
import { PecuaristasService } from './pecuaristas.service';

@ApiTags('pecuaristas')
@ApiBearerAuth()
// Visibilidade (pecuaristas-visibilidade.ts): o Normal só enxerga os pecuaristas "Todos"
// (responsavel_id null) e aqueles em que é o responsável; os demais respondem 404. Consultar
// e cadastrar: liberado a todos (o Normal cadastra como responsável ele mesmo). Alterar,
// excluir e definir o responsável: só Admin (Normal → 403).
@Controller('pecuaristas')
export class PecuaristasController {
  constructor(private readonly pecuaristasService: PecuaristasService) {}

  @ApiOperation({
    description:
      'Admin: responsavel_id opcional (null ou ausente = "Todos"). Normal: responsavel_id é ' +
      'ignorado e o pecuarista é direcionado a ele mesmo.',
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
      'Admin: todos, com responsavel_id e responsavel ({ usuario_id, nome, sobrenome } ou ' +
      'null = "Todos"). Normal: só os "Todos" e os seus, sem o responsável.',
  })
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.pecuaristasService.findAll(user);
  }

  // Antes de ':id', senão "responsavel" seria lido como id.
  @ApiOperation({
    summary: 'Define o responsável de vários pecuaristas',
    description:
      'Mesmo responsável (ou null = "Todos") para todos os pecuaristas informados, numa ' +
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
