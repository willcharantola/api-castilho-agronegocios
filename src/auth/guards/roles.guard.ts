import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { NIVEIS_ACESSO } from '../permissoes.util';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = request.user;
    // O Externo segue as mesmas rotas do Normal (rotas sem @Roles); a diferença dele está
    // nos dados: só os pecuaristas liberados pelo Admin (pecuaristas-visibilidade.ts).
    // Perfil fora de Admin/Normal/Externo: recusado em tudo (não cai nas regras do Normal).
    if (
      user &&
      !(NIVEIS_ACESSO as readonly string[]).includes(user.nivel_acesso)
    ) {
      return false;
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
