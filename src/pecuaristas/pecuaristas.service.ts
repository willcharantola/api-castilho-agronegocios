import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { ehAdmin, ehExterno } from '../auth/permissoes.util';
import { impedirExclusaoComNegocios } from '../common/exclusao.util';
import { criarIdempotente } from '../common/idempotencia.util';
import { handlePrismaError } from '../common/prisma-error.util';
import { FazendasService } from '../fazendas/fazendas.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePecuaristaDto } from './dto/create-pecuarista.dto';
import { FazendaDoPecuaristaDto } from './dto/fazenda-do-pecuarista.dto';
import { UpdatePecuaristaDto } from './dto/update-pecuarista.dto';
import {
  apresentarPecuarista,
  filtroFazendasVisiveis,
  filtroPecuaristasVisiveis,
  MENSAGEM_PECUARISTA_NAO_ENCONTRADO,
  SELECT_RESPONSAVEL,
} from './pecuaristas-visibilidade';

const INCLUDE_FAZENDAS = {
  pecuarista_fazenda: { include: { fazenda: true } },
  responsavel: SELECT_RESPONSAVEL,
} as const;

type Usuario = Pick<AuthenticatedUser, 'id' | 'empresa_id' | 'nivel_acesso'>;

export const MENSAGEM_RESPONSAVEL_PECUARISTA_INVALIDO =
  'O responsável deve ser um usuário Externo';

/** `{ fazenda_id }` não pode vir junto com dados de fazenda nova. */
function validarItemFazenda(item: FazendaDoPecuaristaDto) {
  if (item.fazenda_id === undefined) return;
  const { fazenda_id: _id, ...dadosNova } = item;
  if (Object.values(dadosNova).some((valor) => valor !== undefined)) {
    throw new BadRequestException(
      'Informe fazenda_id (fazenda já cadastrada) ou os dados de uma fazenda nova, não os dois',
    );
  }
}

type DadosConta = {
  banco?: string | null;
  agencia?: string | null;
  conta?: string | null;
};

const CAMPOS_CONTA = [
  ['banco', 'banco'],
  ['agencia', 'agência'],
  ['conta', 'conta'],
] as const;

/**
 * Banco, agência e conta: todos preenchidos ou nenhum (a chave Pix é independente). Os
 * dados vêm já sem espaços e com vazio como null (DadoBancarioOpcional).
 */
export function validarDadosBancarios(dados: DadosConta) {
  const faltando = CAMPOS_CONTA.filter(([campo]) => dados[campo] == null);
  if (faltando.length > 0 && faltando.length < CAMPOS_CONTA.length) {
    throw new BadRequestException(
      'Dados bancários incompletos: informe banco, agência e conta juntos, ou deixe os ' +
        `três em branco. Faltando: ${faltando.map(([, nome]) => nome).join(', ')}.`,
    );
  }
}

@Injectable()
export class PecuaristasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fazendas: FazendasService,
  ) {}

  /**
   * Pecuarista + fazendas novas + vínculos numa única transação: ou tudo é gravado, ou
   * nada. Idempotente pelo uuid_origem do pecuarista (e de cada fazenda nova), para o
   * reenvio da fila offline não duplicar o cadastro.
   */
  async create(dto: CreatePecuaristaDto, usuario: Usuario) {
    const { fazendas, responsavel_id: responsavelEnviado, ...dados } = dto;
    validarDadosBancarios(dados);
    fazendas.forEach(validarItemFazenda);
    // Admin: o Externo informado, ou Interno (null). Normal: o campo é ignorado (Interno).
    // Externo: o pecuarista que ele cadastra fica liberado a ele mesmo (senão nem o veria).
    const responsavelId = ehAdmin(usuario)
      ? (responsavelEnviado ?? null)
      : ehExterno(usuario)
        ? usuario.id
        : null;
    await this.garantirResponsavel(responsavelId, usuario);
    const { registro } = await criarIdempotente(
      dto.uuid_origem,
      (uuid_origem) =>
        this.prisma.pecuarista.findUnique({
          where: { uuid_origem },
          include: INCLUDE_FAZENDAS,
        }),
      () =>
        this.prisma.$transaction(async (tx) => {
          const pecuarista = await tx.pecuarista.create({
            data: { ...dados, responsavel_id: responsavelId },
          });
          await this.vincularFazendas(
            tx,
            pecuarista.pecuarista_id,
            fazendas,
            usuario,
          );
          return tx.pecuarista.findUniqueOrThrow({
            where: { pecuarista_id: pecuarista.pecuarista_id },
            include: INCLUDE_FAZENDAS,
          });
        }),
    );
    return apresentarPecuarista(registro, usuario);
  }

  /** Só os pecuaristas visíveis para o usuário (Externo: só os direcionados a ele). */
  async findAll(usuario: Usuario) {
    const pecuaristas = await this.prisma.pecuarista.findMany({
      where: filtroPecuaristasVisiveis(usuario),
      include: INCLUDE_FAZENDAS,
    });
    return pecuaristas.map((p) => apresentarPecuarista(p, usuario));
  }

  async findOne(pecuaristaId: number, usuario: Usuario) {
    return apresentarPecuarista(
      await this.pecuaristaVisivel(pecuaristaId, usuario),
      usuario,
    );
  }

  /** Pecuarista visível para o usuário; senão 404 (não revela que existe). */
  private async pecuaristaVisivel(pecuaristaId: number, usuario: Usuario) {
    const pecuarista = await this.prisma.pecuarista.findFirst({
      where: {
        pecuarista_id: pecuaristaId,
        ...filtroPecuaristasVisiveis(usuario),
      },
      include: INCLUDE_FAZENDAS,
    });
    if (!pecuarista) {
      throw new NotFoundException(MENSAGEM_PECUARISTA_NAO_ENCONTRADO);
    }
    return pecuarista;
  }

  async update(
    pecuaristaId: number,
    dto: UpdatePecuaristaDto,
    usuario: Usuario,
  ) {
    const atual = await this.pecuaristaVisivel(pecuaristaId, usuario);
    // Só o Admin altera o responsável; enviado por um Normal, é ignorado (fica o gravado).
    const { responsavel_id: responsavelEnviado, ...demais } = dto;
    const data: Prisma.pecuaristaUncheckedUpdateInput = { ...demais };
    if (ehAdmin(usuario) && responsavelEnviado !== undefined) {
      await this.garantirResponsavel(responsavelEnviado, usuario);
      data.responsavel_id = responsavelEnviado;
    }
    // Campo ausente no PATCH mantém o gravado; null apaga.
    const valor = (campo: keyof DadosConta) =>
      dto[campo] !== undefined ? dto[campo] : atual[campo];
    validarDadosBancarios({
      banco: valor('banco'),
      agencia: valor('agencia'),
      conta: valor('conta'),
    });
    try {
      return apresentarPecuarista(
        await this.prisma.pecuarista.update({
          where: { pecuarista_id: pecuaristaId },
          data,
          include: INCLUDE_FAZENDAS,
        }),
        usuario,
      );
    } catch (error) {
      handlePrismaError(error);
    }
  }

  /**
   * Define o mesmo responsável Externo (ou Interno, null) para vários pecuaristas de uma vez, numa
   * transação. Só Admin. Negócios já criados não mudam.
   */
  async definirResponsavel(
    pecuaristaIds: number[],
    responsavelId: number | null,
    usuario: Usuario,
  ) {
    await this.garantirResponsavel(responsavelId, usuario);
    const ids = [...new Set(pecuaristaIds)];
    const encontrados = await this.prisma.pecuarista.findMany({
      where: { pecuarista_id: { in: ids } },
      select: { pecuarista_id: true },
    });
    const faltando = ids.filter(
      (id) => !encontrados.some((p) => p.pecuarista_id === id),
    );
    if (faltando.length > 0) {
      throw new NotFoundException(
        `Pecuarista(s) não encontrado(s): ${faltando.join(', ')}`,
      );
    }
    const { count } = await this.prisma.$transaction((tx) =>
      tx.pecuarista.updateMany({
        where: { pecuarista_id: { in: ids } },
        data: { responsavel_id: responsavelId },
      }),
    );
    return { atualizados: count };
  }

  async remove(pecuaristaId: number, usuario: Usuario) {
    await this.pecuaristaVisivel(pecuaristaId, usuario);
    await impedirExclusaoComNegocios(
      this.prisma,
      // Como vendedor ou como comprador.
      {
        OR: [
          { pecuarista_id: pecuaristaId },
          { comprador_pecuarista_id: pecuaristaId },
        ],
      },
      'este pecuarista',
    );
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.pecuarista_fazenda.deleteMany({
          where: { pecuarista_id: pecuaristaId },
        });
        return tx.pecuarista.delete({ where: { pecuarista_id: pecuaristaId } });
      });
    } catch (error) {
      handlePrismaError(error);
    }
  }

  /** Cria uma fazenda nova e a vincula, ou vincula uma existente (`{ fazenda_id }`). */
  async associarFazenda(
    pecuaristaId: number,
    item: FazendaDoPecuaristaDto,
    usuario: Usuario,
  ) {
    validarItemFazenda(item);
    await this.pecuaristaVisivel(pecuaristaId, usuario);
    try {
      await this.prisma.$transaction((tx) =>
        this.vincularFazendas(tx, pecuaristaId, [item], usuario),
      );
    } catch (error) {
      handlePrismaError(error);
    }
    return this.findOne(pecuaristaId, usuario);
  }

  async desassociarFazenda(
    pecuaristaId: number,
    fazendaId: number,
    usuario: Usuario,
  ) {
    await this.pecuaristaVisivel(pecuaristaId, usuario);
    // A FK composta negocio → vendedor_fazenda recusaria a exclusão; a checagem aqui dá
    // uma mensagem clara.
    const negocios = await this.prisma.negocio.count({
      where: { pecuarista_id: pecuaristaId, fazenda_id: fazendaId },
    });
    if (negocios > 0) {
      throw new ConflictException(
        `Não é possível desvincular: há ${negocios} negócio(s) deste pecuarista com esta fazenda`,
      );
    }
    try {
      await this.prisma.pecuarista_fazenda.delete({
        where: {
          pecuarista_id_fazenda_id: {
            pecuarista_id: pecuaristaId,
            fazenda_id: fazendaId,
          },
        },
      });
    } catch (error) {
      handlePrismaError(error);
    }
    return this.findOne(pecuaristaId, usuario);
  }

  /**
   * Responsável de pecuarista: null (Interno) ou um usuário Externo da mesma empresa de quem grava.
   */
  private async garantirResponsavel(
    responsavelId: number | null,
    usuario: Usuario,
  ) {
    if (responsavelId === null) return;
    // O banco não valida o perfil: só usuário Externo da mesma empresa pode ser responsável.
    const responsavel = await this.prisma.usuario.findUnique({
      where: { usuario_id: responsavelId },
      select: { empresa_id: true, nivel_acesso: true },
    });
    if (
      !responsavel ||
      responsavel.empresa_id !== usuario.empresa_id ||
      !ehExterno(responsavel)
    ) {
      throw new BadRequestException(MENSAGEM_RESPONSAVEL_PECUARISTA_INVALIDO);
    }
  }

  /**
   * Cria as fazendas novas e grava os vínculos; vínculo já existente é ignorado. Uma fazenda
   * já cadastrada (`{ fazenda_id }`) precisa ser visível para quem vincula (sempre, para Admin
   * e Normal), senão 404 como se não existisse.
   */
  private async vincularFazendas(
    tx: Prisma.TransactionClient,
    pecuaristaId: number,
    itens: FazendaDoPecuaristaDto[],
    usuario: Usuario,
  ) {
    const existentes = itens
      .map((item) => item.fazenda_id)
      .filter((id): id is number => id !== undefined);
    if (existentes.length > 0) {
      const encontradas = await tx.fazenda.findMany({
        where: {
          fazenda_id: { in: existentes },
          ...filtroFazendasVisiveis(usuario),
        },
        select: { fazenda_id: true },
      });
      const faltando = existentes.filter(
        (id) => !encontradas.some((f) => f.fazenda_id === id),
      );
      if (faltando.length > 0) {
        throw new NotFoundException(
          `Fazenda(s) não encontrada(s): ${faltando.join(', ')}`,
        );
      }
    }

    const fazendaIds: number[] = [];
    for (const item of itens) {
      if (item.fazenda_id !== undefined) {
        fazendaIds.push(item.fazenda_id);
      } else {
        const { fazenda_id: _id, ...dados } = item;
        const fazenda = await this.fazendas.criarNaTransacao(tx, {
          nome_fazenda: dados.nome_fazenda!,
          municipio: dados.municipio!,
          inscricao_estadual: dados.inscricao_estadual!,
          marca_url: dados.marca_url,
          marca_escrita: dados.marca_escrita,
          endereco_fazenda: dados.endereco_fazenda,
          localizacao_google: dados.localizacao_google,
          uuid_origem: dados.uuid_origem,
        });
        fazendaIds.push(fazenda.fazenda_id);
      }
    }

    await tx.pecuarista_fazenda.createMany({
      data: [...new Set(fazendaIds)].map((fazenda_id) => ({
        pecuarista_id: pecuaristaId,
        fazenda_id,
      })),
      skipDuplicates: true,
    });
  }
}
