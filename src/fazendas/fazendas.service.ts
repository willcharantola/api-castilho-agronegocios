import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import {
  apresentarPecuarista,
  filtroFazendasVisiveis,
  filtroPecuaristasVisiveis,
} from '../pecuaristas/pecuaristas-visibilidade';
import { impedirExclusaoComNegocios } from '../common/exclusao.util';
import { comInscricaoEstadualParaAtualizar } from '../common/inscricao-estadual.util';
import { criarIdempotente } from '../common/idempotencia.util';
import { handlePrismaError } from '../common/prisma-error.util';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { CreateFazendaDto } from './dto/create-fazenda.dto';
import { UpdateFazendaDto } from './dto/update-fazenda.dto';

@Injectable()
export class FazendasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
  ) {}

  /** Só aceita marcas enviadas ao nosso bucket (impede gravar URL de outro site). */
  private validarMarcaUrl(marcaUrl: string | null | undefined) {
    if (marcaUrl == null) return;
    if (!marcaUrl.startsWith(this.uploads.prefixoMarcas())) {
      throw new BadRequestException('URL de marca inválida');
    }
  }

  async create(dto: CreateFazendaDto) {
    this.validarMarcaUrl(dto.marca_url);
    const { registro } = await criarIdempotente(
      dto.uuid_origem,
      (uuid_origem) =>
        this.prisma.fazenda.findUnique({ where: { uuid_origem } }),
      () => this.prisma.fazenda.create({ data: dto }),
    );
    return registro;
  }

  /**
   * Cria uma fazenda dentro da transação do cadastro de pecuarista (a fazenda só nasce
   * vinculada a um pecuarista). Com `uuid_origem` de um reenvio da fila offline, devolve
   * a fazenda já criada em vez de duplicá-la.
   */
  async criarNaTransacao(tx: Prisma.TransactionClient, dto: CreateFazendaDto) {
    this.validarMarcaUrl(dto.marca_url);
    if (dto.uuid_origem) {
      const existente = await tx.fazenda.findUnique({
        where: { uuid_origem: dto.uuid_origem },
      });
      if (existente) return existente;
    }
    return tx.fazenda.create({ data: dto });
  }

  /** Admin: todas. Normal: só as ligadas a pelo menos um pecuarista que ele enxerga. */
  findAll(usuario: Pick<AuthenticatedUser, 'id' | 'nivel_acesso'>) {
    return this.prisma.fazenda.findMany({
      where: filtroFazendasVisiveis(usuario),
    });
  }

  /**
   * Fazenda visível para o usuário (senão 404), com os pecuaristas vinculados que ele
   * enxerga (sem o responsável, para o Normal).
   */
  async findOne(
    fazendaId: number,
    usuario: Pick<AuthenticatedUser, 'id' | 'nivel_acesso'>,
  ) {
    const fazenda = await this.prisma.fazenda.findFirst({
      where: { fazenda_id: fazendaId, ...filtroFazendasVisiveis(usuario) },
      include: {
        pecuarista_fazenda: {
          where: { pecuarista: filtroPecuaristasVisiveis(usuario) },
          include: { pecuarista: true },
        },
      },
    });
    if (!fazenda) {
      throw new NotFoundException(`Fazenda ${fazendaId} não encontrada`);
    }
    return {
      ...fazenda,
      pecuarista_fazenda: fazenda.pecuarista_fazenda.map((v) => ({
        ...v,
        pecuarista: apresentarPecuarista(v.pecuarista, usuario),
      })),
    };
  }

  /** Existência da fazenda (rotas só de Admin). */
  private async garantirExiste(fazendaId: number) {
    const fazenda = await this.prisma.fazenda.findUnique({
      where: { fazenda_id: fazendaId },
    });
    if (!fazenda) {
      throw new NotFoundException(`Fazenda ${fazendaId} não encontrada`);
    }
    return fazenda;
  }

  async update(fazendaId: number, dto: UpdateFazendaDto) {
    this.validarMarcaUrl(dto.marca_url);
    const atual = await this.garantirExiste(fazendaId);
    // IE antiga fora do padrão reenviada sem alteração não bloqueia a edição.
    const data = comInscricaoEstadualParaAtualizar(
      dto,
      atual.inscricao_estadual,
      'fazenda',
    );
    try {
      return await this.prisma.fazenda.update({
        where: { fazenda_id: fazendaId },
        data,
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async remove(fazendaId: number) {
    await this.garantirExiste(fazendaId);
    await impedirExclusaoComNegocios(
      this.prisma,
      { fazenda_id: fazendaId },
      'esta fazenda',
    );
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.pecuarista_fazenda.deleteMany({
          where: { fazenda_id: fazendaId },
        });
        return tx.fazenda.delete({ where: { fazenda_id: fazendaId } });
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }
}
