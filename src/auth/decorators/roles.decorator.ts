import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/** Restringe a rota a usuários com o(s) nivel_acesso informado(s), ex: @Roles('Admin'). */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

export const PERMITIR_EXTERNO_KEY = 'permitirExterno';

/**
 * Libera a rota (ou o controller) para o usuário Externo. Sem isto, o RolesGuard recusa o
 * Externo (403) em qualquer rota autenticada: ele só acessa o que foi liberado explicitamente.
 */
export const PermitirExterno = () => SetMetadata(PERMITIR_EXTERNO_KEY, true);
