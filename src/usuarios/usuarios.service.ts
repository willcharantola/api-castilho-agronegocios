import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import {
  NIVEL_ADMIN,
  NIVEL_EXTERNO,
  NIVEL_NORMAL,
} from '../auth/permissoes.util';
import { handlePrismaError } from '../common/prisma-error.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { SALT_ROUNDS, USUARIO_PUBLICO } from './usuario.constants';

/**
 * Gestão de usuários pelo administrador. Tudo é restrito à empresa do admin
 * autenticado; usuários de outra empresa respondem 404 (sem revelar que o id existe).
 */
@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  async create(admin: AuthenticatedUser, dto: CreateUsuarioDto) {
    const senhaHash = await bcrypt.hash(dto.senha, SALT_ROUNDS);
    try {
      return await this.prisma.usuario.create({
        data: { ...dto, senha: senhaHash, empresa_id: admin.empresa_id },
        select: USUARIO_PUBLICO,
      });
    } catch (error) {
      this.tratarErro(error);
    }
  }

  findAll(admin: AuthenticatedUser) {
    return this.prisma.usuario.findMany({
      where: { empresa_id: admin.empresa_id },
      select: USUARIO_PUBLICO,
      orderBy: [{ nome: 'asc' }, { sobrenome: 'asc' }],
    });
  }

  /** Opções do seletor "Usuário responsável" do negócio: Admin e Normal (sem Externo). */
  responsaveis(admin: AuthenticatedUser) {
    return this.prisma.usuario.findMany({
      where: {
        empresa_id: admin.empresa_id,
        nivel_acesso: { in: [NIVEL_ADMIN, NIVEL_NORMAL] },
      },
      select: {
        usuario_id: true,
        nome: true,
        sobrenome: true,
        nivel_acesso: true,
      },
      orderBy: [{ nome: 'asc' }, { sobrenome: 'asc' }],
    });
  }

  /** Opções do "Usuário responsável" do pecuarista: só os usuários Externos da empresa. */
  externos(usuario: AuthenticatedUser) {
    return this.prisma.usuario.findMany({
      where: { empresa_id: usuario.empresa_id, nivel_acesso: NIVEL_EXTERNO },
      select: { usuario_id: true, nome: true, sobrenome: true },
      orderBy: [{ nome: 'asc' }, { sobrenome: 'asc' }],
    });
  }

  async findOne(admin: AuthenticatedUser, usuarioId: number) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { usuario_id: usuarioId, empresa_id: admin.empresa_id },
      select: USUARIO_PUBLICO,
    });
    if (!usuario) {
      throw new NotFoundException(`Usuário ${usuarioId} não encontrado`);
    }
    return usuario;
  }

  async update(
    admin: AuthenticatedUser,
    usuarioId: number,
    dto: UpdateUsuarioDto,
  ) {
    const atual = await this.findOne(admin, usuarioId);
    const novoNivel = dto.nivel_acesso;
    if (novoNivel !== undefined && novoNivel !== atual.nivel_acesso) {
      if (atual.nivel_acesso === NIVEL_ADMIN) {
        await this.garantirOutroAdmin(admin.empresa_id, usuarioId);
      }
      await this.garantirTrocaDeNivel(usuarioId, atual.nivel_acesso, novoNivel);
    }

    const { senha, ...campos } = dto;
    try {
      return await this.prisma.usuario.update({
        where: { usuario_id: usuarioId },
        data: {
          ...campos,
          ...(senha ? { senha: await bcrypt.hash(senha, SALT_ROUNDS) } : {}),
        },
        select: USUARIO_PUBLICO,
      });
    } catch (error) {
      this.tratarErro(error);
    }
  }

  async remove(admin: AuthenticatedUser, usuarioId: number) {
    const alvo = await this.findOne(admin, usuarioId);
    if (alvo.usuario_id === admin.id) {
      throw new BadRequestException(
        'Você não pode excluir a sua própria conta.',
      );
    }
    if (alvo.nivel_acesso === NIVEL_ADMIN) {
      await this.garantirOutroAdmin(admin.empresa_id, usuarioId);
    }
    // As FKs de negocio.responsavel_id e vendedor.responsavel_id recusariam a exclusão;
    // aqui sai uma mensagem clara, com as contagens.
    const [pecuaristas, negocios] = await Promise.all([
      this.prisma.pecuarista.count({ where: { responsavel_id: usuarioId } }),
      this.prisma.negocio.count({ where: { responsavel_id: usuarioId } }),
    ]);
    if (pecuaristas > 0 || negocios > 0) {
      throw new ConflictException(
        mensagemUsuarioResponsavel(pecuaristas, negocios),
      );
    }
    try {
      return await this.prisma.usuario.delete({
        where: { usuario_id: usuarioId },
        select: USUARIO_PUBLICO,
      });
    } catch (error) {
      this.tratarErro(error);
    }
  }

  /**
   * O banco não impede: um Externo com pecuaristas direcionados não pode deixar de ser
   * Externo (eles ficariam com responsável inválido), e quem é responsável por negócios não
   * pode virar Externo (o Externo não acessa negócios). 409 com as contagens.
   */
  private async garantirTrocaDeNivel(
    usuarioId: number,
    nivelAtual: string,
    novoNivel: string,
  ) {
    if (nivelAtual === NIVEL_EXTERNO) {
      const pecuaristas = await this.prisma.pecuarista.count({
        where: { responsavel_id: usuarioId },
      });
      if (pecuaristas > 0) {
        throw new ConflictException(
          `Este usuário tem ${pecuaristas} ${pecuaristas === 1 ? 'pecuarista direcionado' : 'pecuaristas direcionados'}; redirecione antes.`,
        );
      }
    }
    if (novoNivel === NIVEL_EXTERNO) {
      const negocios = await this.prisma.negocio.count({
        where: { responsavel_id: usuarioId },
      });
      if (negocios > 0) {
        throw new ConflictException(
          `Este usuário é responsável por ${negocios} ${negocios === 1 ? 'negócio' : 'negócios'}; reatribua antes de torná-lo Externo.`,
        );
      }
    }
  }

  /** Impede excluir ou rebaixar o último administrador da empresa. */
  private async garantirOutroAdmin(empresaId: number, usuarioIdAlvo: number) {
    const outros = await this.prisma.usuario.count({
      where: {
        empresa_id: empresaId,
        nivel_acesso: NIVEL_ADMIN,
        NOT: { usuario_id: usuarioIdAlvo },
      },
    });
    if (outros === 0) {
      throw new BadRequestException(
        'A empresa precisa ter pelo menos um administrador.',
      );
    }
  }

  private tratarErro(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException('E-mail já cadastrado.');
    }
    handlePrismaError(error);
  }
}

/** 409 ao excluir um usuário que ainda é responsável por pecuaristas e/ou negócios. */
export function mensagemUsuarioResponsavel(
  pecuaristas: number,
  negocios: number,
) {
  const partes = [
    pecuaristas > 0
      ? `${pecuaristas} ${pecuaristas === 1 ? 'pecuarista' : 'pecuaristas'}`
      : null,
    negocios > 0
      ? `${negocios} ${negocios === 1 ? 'negócio' : 'negócios'}`
      : null,
  ].filter(Boolean);
  return (
    `Este usuário é responsável por ${partes.join(' e ')}. ` +
    'Reatribua antes de excluir (pecuaristas podem passar para "Interno").'
  );
}
