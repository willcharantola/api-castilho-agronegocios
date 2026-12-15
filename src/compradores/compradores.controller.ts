import {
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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PermitirExterno, Roles } from '../auth/decorators/roles.decorator';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { CompradoresService } from './compradores.service';
import { CreateCompradorDto } from './dto/create-comprador.dto';
import { OpcoesCompradorQueryDto } from './dto/opcoes-comprador-query.dto';
import { UpdateCompradorDto } from './dto/update-comprador.dto';

@ApiTags('compradores')
@ApiBearerAuth()
// Consultar e cadastrar: liberado a todos (o Normal escolhe ou cadastra pecuarista, fazenda
// e comprador ao cadastrar um negócio). Alterar e excluir: só Admin (Normal → 403).
@Controller('compradores')
export class CompradoresController {
  constructor(private readonly compradoresService: CompradoresService) {}

  @Post()
  create(@Body() dto: CreateCompradorDto) {
    return this.compradoresService.create(dto);
  }

  // O Externo consulta os frigoríficos (lista e ficha), só leitura.
  @PermitirExterno()
  @Get()
  findAll() {
    return this.compradoresService.findAll();
  }

  // Antes de ':id', senão "opcoes" seria lido como id.
  @ApiOperation({
    summary: 'Compradores possíveis de um negócio',
    description:
      'Frigoríficos e pecuaristas juntos, ordenados por nome, cada um com tipo, id, nome, ' +
      'documento e município. `busca` filtra por nome ou documento (sem maiúsculas).',
  })
  @ApiQuery({ name: 'busca', required: false, type: String })
  @ApiQuery({ name: 'limite', required: false, type: Number })
  @ApiQuery({ name: 'pagina', required: false, type: Number })
  @Get('opcoes')
  opcoes(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: OpcoesCompradorQueryDto,
  ) {
    return this.compradoresService.opcoes(
      user,
      query.busca,
      query.limite,
      query.pagina,
    );
  }

  @PermitirExterno()
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.compradoresService.findOne(id);
  }

  @Roles('Admin')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCompradorDto,
  ) {
    return this.compradoresService.update(id, dto);
  }

  @Roles('Admin')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.compradoresService.remove(id);
  }
}
