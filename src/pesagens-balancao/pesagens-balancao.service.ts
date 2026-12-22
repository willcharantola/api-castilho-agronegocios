import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { podeAcessarNegocio } from '../auth/permissoes.util';
import { criarIdempotente } from '../common/idempotencia.util';
import { handlePrismaError } from '../common/prisma-error.util';
import { horaAtual, horaParaDate } from '../common/time.util';
import { calcularPesoLiquido } from '../negocios/balancao';
import { NegociosService } from '../negocios/negocios.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePesagemBalancaoDto } from './dto/create-pesagem-balancao.dto';
import { UpdatePesagemBalancaoDto } from './dto/update-pesagem-balancao.dto';

export const MENSAGEM_TARA_INVALIDA =
  'O peso da tara deve ser menor que o peso bruto';

const SELECT_LOTE = {
  negocio_id: true,
  negocio: {
    select: {
      empresa_id: true,
      responsavel_id: true,
      status_visualizacao: true,
      modalidade: true,
    },
  },
} as const;

/** Pesagens por caminhão dos lotes de negócios "balancao". */
@Injectable()
export class PesagensBalancaoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly negociosService: NegociosService,
  ) {}

  async create(
    loteId: number,
    dto: CreatePesagemBalancaoDto,
    usuario: AuthenticatedUser,
    fuso?: string,
  ) {
    // Acesso conferido pelo negócio do lote (podeAcessarNegocio); sem acesso, 404.
    const lote = await this.prisma.lote.findUnique({
      where: { lote_id: loteId },
      select: SELECT_LOTE,
    });
    if (!lote || !podeAcessarNegocio(usuario, lote.negocio)) {
      throw new NotFoundException(`Lote ${loteId} não encontrado`);
    }
    if (lote.negocio.modalidade !== 'balancao') {
      throw new BadRequestException(
        `O negócio ${lote.negocio_id} não é da modalidade "Balanção"`,
      );
    }
    this.garantirTara(dto.peso_bruto, dto.peso_tara);

    const horario = dto.horario_pesagem
      ? horaParaDate(dto.horario_pesagem)
      : horaAtual(fuso);
    const { registro } = await criarIdempotente(
      dto.uuid_origem,
      (uuid_origem) =>
        this.prisma.pesagem_balancao.findUnique({ where: { uuid_origem } }),
      () =>
        this.prisma.$transaction(async (tx) => {
          const pesagem = await tx.pesagem_balancao.create({
            data: {
              ...dto,
              lote_id: loteId,
              peso_liquido: calcularPesoLiquido(dto.peso_bruto, dto.peso_tara),
              horario_pesagem: horario,
              data_pesagem: dto.data_pesagem
                ? new Date(dto.data_pesagem)
                : new Date(),
            },
          });
          await this.negociosService.registrarHorariosPesagem(
            tx,
            lote.negocio_id,
            horario,
          );
          await this.negociosService.recalcular(tx, lote.negocio_id);
          return pesagem;
        }),
    );
    return registro;
  }

  async update(
    id: number,
    dto: UpdatePesagemBalancaoDto,
    usuario: AuthenticatedUser,
  ) {
    const { lote, ...atual } = await this.acessivel(id, usuario);
    const pesoBruto = dto.peso_bruto ?? atual.peso_bruto.toNumber();
    const pesoTara = dto.peso_tara ?? atual.peso_tara.toNumber();
    this.garantirTara(pesoBruto, pesoTara);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const pesagem = await tx.pesagem_balancao.update({
          where: { pesagem_balancao_id: id },
          data: {
            placa: dto.placa,
            numero_ticket: dto.numero_ticket,
            qtd_animais: dto.qtd_animais,
            peso_bruto: pesoBruto,
            peso_tara: pesoTara,
            peso_liquido: calcularPesoLiquido(pesoBruto, pesoTara),
            ...(dto.horario_pesagem
              ? { horario_pesagem: horaParaDate(dto.horario_pesagem) }
              : {}),
            ...(dto.data_pesagem
              ? { data_pesagem: new Date(dto.data_pesagem) }
              : {}),
          },
        });
        await this.negociosService.recalcular(tx, lote.negocio_id);
        return pesagem;
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  async remove(id: number, usuario: AuthenticatedUser) {
    const { lote } = await this.acessivel(id, usuario);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const pesagem = await tx.pesagem_balancao.delete({
          where: { pesagem_balancao_id: id },
        });
        await this.negociosService.recalcular(tx, lote.negocio_id);
        return pesagem;
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  /** Pesagem de um negócio que o usuário pode acessar; senão 404. */
  private async acessivel(id: number, usuario: AuthenticatedUser) {
    const pesagem = await this.prisma.pesagem_balancao.findUnique({
      where: { pesagem_balancao_id: id },
      include: { lote: { select: SELECT_LOTE } },
    });
    if (!pesagem || !podeAcessarNegocio(usuario, pesagem.lote.negocio)) {
      throw new NotFoundException(`Pesagem ${id} não encontrada`);
    }
    return pesagem;
  }

  private garantirTara(pesoBruto: number, pesoTara: number) {
    if (pesoTara >= pesoBruto) {
      throw new BadRequestException(MENSAGEM_TARA_INVALIDA);
    }
  }
}
