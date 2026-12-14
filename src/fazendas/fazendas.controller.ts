import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ehLinkCurto, expandirLinkMapa } from '../common/localizacao.util';
import { CreateFazendaDto } from './dto/create-fazenda.dto';
import { UpdateFazendaDto } from './dto/update-fazenda.dto';
import { FazendasService } from './fazendas.service';

@ApiTags('fazendas')
@ApiBearerAuth()
// Consultar e cadastrar: liberado a todos (o Normal escolhe ou cadastra pecuarista, fazenda
// e comprador ao cadastrar um negócio). Alterar e excluir: só Admin (Normal → 403).
// O Normal só enxerga as fazendas ligadas a algum pecuarista visível para ele (as demais
// respondem 404); fazenda sem pecuarista vinculado, só o Admin.
@Controller('fazendas')
export class FazendasController {
  constructor(private readonly fazendasService: FazendasService) {}

  @Post()
  create(@Body() dto: CreateFazendaDto) {
    return this.fazendasService.create(dto);
  }

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.fazendasService.findAll(user);
  }

  /**
   * Link completo por trás de um link curto do Google Maps (maps.app.goo.gl), usado pelo
   * front na pré-visualização do mapa. Declarado antes de ':id' para não cair no ParseIntPipe.
   */
  @Get('mapa/expandir')
  @ApiQuery({ name: 'link', example: 'https://maps.app.goo.gl/abc123' })
  async expandirMapa(@Query('link') link?: string) {
    if (typeof link !== 'string' || !ehLinkCurto(link)) {
      throw new BadRequestException(
        'link deve ser um link curto do Google Maps (maps.app.goo.gl ou goo.gl/maps)',
      );
    }
    return { link: await expandirLinkMapa(link) };
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.fazendasService.findOne(id, user);
  }

  @Roles('Admin')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateFazendaDto) {
    return this.fazendasService.update(id, dto);
  }

  @Roles('Admin')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.fazendasService.remove(id);
  }
}
