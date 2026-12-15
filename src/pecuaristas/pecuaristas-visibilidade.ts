import type { Prisma } from '@prisma/client';
import { ehExterno } from '../auth/permissoes.util';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';

// Regra única de visibilidade do pecuarista (tabela vendedor). `responsavel_id` NULL = Interno.
// - Admin e Normal: veem todos (direcionados a Externos ou não).
// - Externo: só os que têm `responsavel_id` = ele mesmo.
// Toda consulta de pecuarista passa por aqui. Quem não pode ver recebe 404 (não 403), para não
// revelar que o pecuarista existe. Checagem explícita do Externo: nunca "não Admin = Normal".

type Usuario = Pick<AuthenticatedUser, 'id' | 'nivel_acesso'>;

export const MENSAGEM_PECUARISTA_NAO_ENCONTRADO = 'Pecuarista não encontrado';

/** Filtro do Prisma (`where`) para listagens e buscas de pecuarista. */
export function filtroPecuaristasVisiveis(
  usuario: Usuario,
): Prisma.pecuaristaWhereInput {
  if (ehExterno(usuario)) return { responsavel_id: usuario.id };
  return {};
}

/** Para checagens pontuais, com o registro já carregado. */
export function podeVerPecuarista(
  usuario: Usuario,
  pecuarista: { responsavel_id: number | null },
): boolean {
  return !ehExterno(usuario) || pecuarista.responsavel_id === usuario.id;
}

/**
 * Fazendas visíveis: Admin e Normal, todas; Externo, as ligadas a pelo menos um pecuarista
 * dele (fazenda sem pecuarista vinculado: só Admin e Normal).
 */
export function filtroFazendasVisiveis(
  usuario: Usuario,
): Prisma.fazendaWhereInput {
  if (!ehExterno(usuario)) return {};
  return {
    pecuarista_fazenda: {
      some: { pecuarista: filtroPecuaristasVisiveis(usuario) },
    },
  };
}

/** Dados do responsável (Externo) que vão na resposta de Admin e Normal. */
export const SELECT_RESPONSAVEL = {
  select: { usuario_id: true, nome: true, sobrenome: true },
} as const;

/**
 * Resposta de pecuarista conforme o perfil: Admin e Normal recebem `responsavel_id` e
 * `responsavel` ({ usuario_id, nome, sobrenome } ou null = Interno); o Externo, nenhum dos dois.
 */
export function apresentarPecuarista<T extends object>(
  pecuarista: T,
  usuario: Usuario,
): T {
  if (!ehExterno(usuario)) return pecuarista;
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
