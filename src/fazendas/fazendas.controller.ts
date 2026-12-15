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
import { PermitirExterno, Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ehLinkCurto, expandirLinkMapa } from '../common/localizacao.util';
import { CreateFazendaDto } from './dto/create-fazenda.dto';
import { UpdateFazendaDto } from './dto/update-fazenda.dto';
import { FazendasService } from './fazendas.service';

@ApiTags('fazendas')
@ApiBearerAuth()
// Consultar e cadastrar: Admin e Normal (o Normal escolhe ou cadastra pecuarista, fazenda
// e comprador ao cadastrar um negócio). Alterar e excluir: só Admin (Normal → 403).
// O Externo só consulta, e só as fazendas ligadas a algum pecuarista dele (as demais
// respondem 404); fazenda sem pecuarista vinculado: só Admin e Normal.
@Controller('fazendas')
export class FazendasController {
  constructor(private readonly fazendasService: FazendasService) {}

  @Post()
  create(@Body() dto: CreateFazendaDto) {
    return this.fazendasService.create(dto);
  }

  @PermitirExterno()
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.fazendasService.findAll(user);
  }

  /**
   * Link completo por trás de um link curto do Google Maps (maps.app.goo.gl), usado pelo
   * front na pré-visualização do mapa. Declarado antes de ':id' para não cair no ParseIntPipe.
   */
  @PermitirExterno()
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

  @PermitirExterno()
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
