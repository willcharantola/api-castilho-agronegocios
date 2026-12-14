import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  mensagemUsuarioResponsavel,
  UsuariosService,
} from './usuarios.service';

const ADMIN = { id: 1, empresa_id: 1, email: 'a@x', nivel_acesso: 'Admin' };

function servico(pecuaristas: number, negocios: number) {
  const prisma = {
    usuario: {
      findFirst: jest.fn().mockResolvedValue({
        usuario_id: 5,
        empresa_id: 1,
        nivel_acesso: 'Normal',
      }),
      findUnique: jest.fn().mockResolvedValue({
        usuario_id: 5,
        empresa_id: 1,
        nivel_acesso: 'Normal',
      }),
      delete: jest.fn().mockResolvedValue({ usuario_id: 5 }),
    },
    pecuarista: { count: jest.fn().mockResolvedValue(pecuaristas) },
    negocio: { count: jest.fn().mockResolvedValue(negocios) },
  };
  return {
    prisma,
    servico: new UsuariosService(prisma as unknown as PrismaService),
  };
}

describe('UsuariosService.remove — responsável por pecuaristas/negócios', () => {
  it('mensagem com as contagens', () => {
    expect(mensagemUsuarioResponsavel(2, 1)).toBe(
      'Este usuário é responsável por 2 pecuaristas e 1 negócio. ' +
        'Reatribua antes de excluir (pecuaristas podem passar para "Todos").',
    );
    expect(mensagemUsuarioResponsavel(1, 0)).toMatch(/por 1 pecuarista\./);
  });

  it('responsável por pecuarista → 409 sem excluir', async () => {
    const { prisma, servico: s } = servico(3, 0);
    await expect(s.remove(ADMIN, 5)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });

  it('sem nada sob sua responsabilidade → exclui', async () => {
    const { prisma, servico: s } = servico(0, 0);
    await s.remove(ADMIN, 5);
    expect(prisma.usuario.delete).toHaveBeenCalled();
  });
});
