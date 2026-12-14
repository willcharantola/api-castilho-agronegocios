import type { Prisma } from '@prisma/client';
import { ehAdmin } from '../auth/permissoes.util';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

// Regra única de visibilidade do pecuarista (tabela vendedor). `responsavel_id` NULL = "Todos".
// - Admin: vê todos.
// - Normal: vê os "Todos" e aqueles em que é o responsável.
// Toda consulta de pecuarista passa por aqui. Quem não pode ver recebe 404 (não 403), para não
// revelar que o pecuarista existe. Negócios já existentes seguem as regras do próprio negócio.

type Usuario = Pick<AuthenticatedUser, 'id' | 'nivel_acesso'>;

export const MENSAGEM_PECUARISTA_NAO_ENCONTRADO = 'Pecuarista não encontrado';

/** Filtro do Prisma (`where`) para listagens e buscas de pecuarista. */
export function filtroPecuaristasVisiveis(
  usuario: Usuario,
): Prisma.pecuaristaWhereInput {
  if (ehAdmin(usuario)) return {};
  return { OR: [{ responsavel_id: null }, { responsavel_id: usuario.id }] };
}

/** Para checagens pontuais, com o registro já carregado. */
export function podeVerPecuarista(
  usuario: Usuario,
  pecuarista: { responsavel_id: number | null },
): boolean {
  return (
    ehAdmin(usuario) ||
    pecuarista.responsavel_id === null ||
    pecuarista.responsavel_id === usuario.id
  );
}

/**
 * Fazendas visíveis: Admin, todas; Normal, as ligadas a pelo menos um pecuarista visível
 * (fazenda sem pecuarista vinculado: só o Admin).
 */
export function filtroFazendasVisiveis(
  usuario: Usuario,
): Prisma.fazendaWhereInput {
  if (ehAdmin(usuario)) return {};
  return {
    pecuarista_fazenda: {
      some: { pecuarista: filtroPecuaristasVisiveis(usuario) },
    },
  };
}

/** Dados do responsável que vão na resposta do Admin. */
export const SELECT_RESPONSAVEL = {
  select: { usuario_id: true, nome: true, sobrenome: true },
} as const;

/**
 * Resposta de pecuarista conforme o perfil: o Admin recebe `responsavel_id` e
 * `responsavel` ({ usuario_id, nome, sobrenome } ou null = Todos); o Normal, nenhum dos dois.
 */
export function apresentarPecuarista<T extends object>(
  pecuarista: T,
  usuario: Usuario,
): T {
  if (ehAdmin(usuario)) return pecuarista;
  const {
    responsavel_id: _id,
    responsavel: _responsavel,
    ...demais
  } = pecuarista as T & {
    responsavel_id?: unknown;
    responsavel?: unknown;
  };
  return demais as T;
}
