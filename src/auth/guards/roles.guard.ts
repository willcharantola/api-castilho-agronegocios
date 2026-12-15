import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMITIR_EXTERNO_KEY, ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { ehExterno, NIVEIS_ACESSO } from '../permissoes.util';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = request.user;
    // Externo: recusado por padrão; só as rotas com @PermitirExterno() (leitura dos seus
    // pecuaristas e das fazendas deles). Nunca cai nas regras do Normal.
    // Perfil fora de Admin/Normal/Externo: recusado em tudo (não cai nas regras do Normal).
    if (
      user &&
      !(NIVEIS_ACESSO as readonly string[]).includes(user.nivel_acesso)
    ) {
      return false;
    }
    if (user && ehExterno(user)) {
      return (
        this.reflector.getAllAndOverride<boolean>(PERMITIR_EXTERNO_KEY, [
          context.getHandler(),
          context.getClass(),
        ]) === true
      );
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    return !!user && requiredRoles.includes(user.nivel_acesso);
  }
}
