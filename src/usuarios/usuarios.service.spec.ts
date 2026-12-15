import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  mensagemUsuarioResponsavel,
  UsuariosService,
} from './usuarios.service';

const ADMIN = { id: 1, empresa_id: 1, email: 'a@x', nivel_acesso: 'Admin' };

function servico(pecuaristas: number, negocios: number, nivel = 'Normal') {
  const prisma = {
    usuario: {
      findFirst: jest.fn().mockResolvedValue({
        usuario_id: 5,
        empresa_id: 1,
        nivel_acesso: nivel,
      }),
      findUnique: jest.fn().mockResolvedValue({
        usuario_id: 5,
        empresa_id: 1,
        nivel_acesso: 'Normal',
      }),
      delete: jest.fn().mockResolvedValue({ usuario_id: 5 }),
      update: jest.fn().mockResolvedValue({ usuario_id: 5 }),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([]),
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
        'Reatribua antes de excluir (pecuaristas podem passar para "Interno").',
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

describe('UsuariosService — usuário Externo', () => {
  it('Externo com pecuaristas direcionados não muda de nível (409)', async () => {
    const { prisma, servico: s } = servico(2, 0, 'Externo');
    await expect(
      s.update(ADMIN, 5, { nivel_acesso: 'Normal' }),
    ).rejects.toThrow(
      'Este usuário tem 2 pecuaristas direcionados; redirecione antes.',
    );
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('Externo sem pecuaristas muda de nível; mesmo nível não confere nada', async () => {
    const { prisma, servico: s } = servico(0, 0, 'Externo');
    await s.update(ADMIN, 5, { nivel_acesso: 'Normal' });
    expect(prisma.usuario.update).toHaveBeenCalled();
    const outro = servico(3, 0, 'Externo');
    await outro.servico.update(ADMIN, 5, { nivel_acesso: 'Externo' });
    expect(outro.prisma.pecuarista.count).not.toHaveBeenCalled();
  });

  it('responsável por negócios não vira Externo (409)', async () => {
    const { prisma, servico: s } = servico(0, 4, 'Normal');
    await expect(
      s.update(ADMIN, 5, { nivel_acesso: 'Externo' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('Admin → Externo também exige outro administrador', async () => {
    const { prisma, servico: s } = servico(0, 0, 'Admin');
    prisma.usuario.count.mockResolvedValue(0);
    await expect(
      s.update(ADMIN, 5, { nivel_acesso: 'Externo' }),
    ).rejects.toThrow('A empresa precisa ter pelo menos um administrador.');
  });

  it('Externo com pecuaristas não é excluído (409)', async () => {
    const { prisma, servico: s } = servico(1, 0, 'Externo');
    await expect(s.remove(ADMIN, 5)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });

  it('listagens: externos só Externo; responsáveis do negócio sem Externo', async () => {
    const { prisma, servico: s } = servico(0, 0);
    await s.externos(ADMIN);
    expect(prisma.usuario.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { empresa_id: 1, nivel_acesso: 'Externo' },
      }),
    );
    await s.responsaveis(ADMIN);
    expect(prisma.usuario.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { empresa_id: 1, nivel_acesso: { in: ['Admin', 'Normal'] } },
      }),
    );
  });
});
