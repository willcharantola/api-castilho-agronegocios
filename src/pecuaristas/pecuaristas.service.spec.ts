import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { FazendasService } from '../fazendas/fazendas.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { CreatePecuaristaDto } from './dto/create-pecuarista.dto';
import {
  PecuaristasService,
  validarDadosBancarios,
} from './pecuaristas.service';

const DTO = {
  nome_pecuarista: 'João',
  fisico_juridico: 'fisico',
  cpf_cnpj: '000.000.000-00',
  banco: 'BB',
  agencia: '1234',
  conta: '12345',
  chave_pix: 'joao@x.com',
  uuid_origem: '6f1c8a52-3f7e-4f2b-9c55-0d0d7a1c2b11',
  fazendas: [
    {
      nome_fazenda: 'Sonho Meu II',
      municipio: 'Três Lagoas',
      inscricao_estadual: '123456789',
      uuid_origem: '0b7a5a8e-2a7b-4b8e-8f0a-6a3c1d9e4f22',
    },
    { fazenda_id: 7 },
  ],
} as CreatePecuaristaDto;

const ADMIN = { id: 1, empresa_id: 1, email: 'a@x', nivel_acesso: 'Admin' };
const NORMAL = { id: 9, empresa_id: 1, email: 'n@x', nivel_acesso: 'Normal' };
const EXTERNO = {
  id: 10,
  empresa_id: 1,
  email: 'e@x',
  nivel_acesso: 'Externo',
};

function criarServico(pecuaristaJaExiste = false) {
  // `tx` é o cliente da transação: tudo do cadastro precisa passar por ele.
  const tx = {
    pecuarista: {
      create: jest.fn().mockResolvedValue({ pecuarista_id: 5 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({ pecuarista_id: 5 }),
    },
    fazenda: {
      findMany: jest.fn().mockResolvedValue([{ fazenda_id: 7 }]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ fazenda_id: 8 }),
    },
    pecuarista_fazenda: { createMany: jest.fn() },
  };
  const prisma = {
    pecuarista: {
      findUnique: jest
        .fn()
        .mockResolvedValue(pecuaristaJaExiste ? { pecuarista_id: 5 } : null),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({ pecuarista_id: 5 }),
    },
    usuario: { findUnique: jest.fn().mockResolvedValue({ empresa_id: 1 }) },
    negocio: { count: jest.fn().mockResolvedValue(2) },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const uploads = { prefixoMarcas: () => 'https://bucket/' };
  const fazendas = new FazendasService(
    prisma as unknown as PrismaService,
    uploads as unknown as UploadsService,
  );
  return {
    tx,
    prisma,
    servico: new PecuaristasService(
      prisma as unknown as PrismaService,
      fazendas,
    ),
  };
}

describe('PecuaristasService', () => {
  it('cria pecuarista, fazenda nova e vínculos na mesma transação', async () => {
    const { tx, prisma, servico } = criarServico();
    await servico.create(DTO, ADMIN);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.pecuarista.create).toHaveBeenCalledTimes(1);
    expect(tx.fazenda.create).toHaveBeenCalledTimes(1);
    expect(tx.pecuarista_fazenda.createMany).toHaveBeenCalledWith({
      data: [
        { pecuarista_id: 5, fazenda_id: 8 },
        { pecuarista_id: 5, fazenda_id: 7 },
      ],
      skipDuplicates: true,
    });
  });

  it('reenvio com o mesmo uuid_origem não duplica', async () => {
    const { tx, prisma, servico } = criarServico(true);
    await expect(servico.create(DTO, ADMIN)).resolves.toEqual({
      pecuarista_id: 5,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.pecuarista.create).not.toHaveBeenCalled();
  });

  it('falha em um passo propaga o erro (a transação desfaz tudo)', async () => {
    const { tx, servico } = criarServico();
    tx.pecuarista_fazenda.createMany.mockRejectedValue(new Error('falhou'));
    await expect(servico.create(DTO, ADMIN)).rejects.toThrow('falhou');
  });

  it('fazenda nova reenviada (mesmo uuid_origem) é reaproveitada', async () => {
    const { tx, servico } = criarServico();
    tx.fazenda.findUnique.mockResolvedValue({ fazenda_id: 8 });
    await servico.create(DTO, ADMIN);
    expect(tx.fazenda.create).not.toHaveBeenCalled();
  });

  it('desvincular com negócios usando o par → 409', async () => {
    const { prisma, servico } = criarServico(true);
    prisma.pecuarista.findFirst.mockResolvedValue({ pecuarista_id: 5 });
    await expect(
      servico.desassociarFazenda(5, 7, ADMIN),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('dados bancários (banco, agência e conta juntos ou nenhum)', () => {
  it('validarDadosBancarios: completo ou vazio passa; parcial é recusado', () => {
    expect(() =>
      validarDadosBancarios({ banco: 'BB', agencia: '1234', conta: '5' }),
    ).not.toThrow();
    expect(() =>
      validarDadosBancarios({ banco: null, agencia: null, conta: null }),
    ).not.toThrow();
    expect(() => validarDadosBancarios({})).not.toThrow();
    expect(() =>
      validarDadosBancarios({ banco: 'BB', agencia: null, conta: undefined }),
    ).toThrow(/Faltando: agência, conta/);
  });

  it('cadastro sem conta (só Pix) passa; conta pela metade → 400 antes de gravar', async () => {
    const { prisma, servico } = criarServico();
    const semConta = { ...DTO, banco: null, agencia: null, conta: null };
    await expect(servico.create(semConta, ADMIN)).resolves.toBeDefined();

    const metade = { ...DTO, conta: null };
    await expect(servico.create(metade, ADMIN)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('edição considera o que já está gravado', async () => {
    const { prisma, servico } = criarServico();
    const gravado = { pecuarista_id: 5, banco: 'BB', agencia: '1', conta: '2' };
    prisma.pecuarista.findFirst.mockResolvedValue(gravado);
    const update = prisma.pecuarista.update.mockResolvedValue(gravado);

    // Apagar só a conta deixaria banco e agência sozinhos.
    await expect(
      servico.update(5, { conta: null }, ADMIN),
    ).rejects.toBeInstanceOf(BadRequestException);
    // Apagar os três, ou mudar só o Pix, passa.
    await expect(
      servico.update(5, { banco: null, agencia: null, conta: null }, ADMIN),
    ).resolves.toBeDefined();
    await expect(
      servico.update(5, { chave_pix: null }, ADMIN),
    ).resolves.toBeDefined();
    expect(update).toHaveBeenCalledTimes(2);
  });
});

describe('responsável (Externo) e visibilidade do pecuarista', () => {
  const EXTERNO_RESP = { empresa_id: 1, nivel_acesso: 'Externo' };

  it('Admin cria sem responsável → Interno (null)', async () => {
    const { tx, servico } = criarServico();
    await servico.create(DTO, ADMIN);
    expect(tx.pecuarista.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ responsavel_id: null }),
    });
  });

  it('Admin direciona a um Externo; Admin/Normal ou outra empresa → 400', async () => {
    const { tx, prisma, servico } = criarServico();
    prisma.usuario.findUnique.mockResolvedValue(EXTERNO_RESP);
    await servico.create({ ...DTO, responsavel_id: 10 }, ADMIN);
    expect(tx.pecuarista.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ responsavel_id: 10 }),
    });
    for (const invalido of [
      { empresa_id: 1, nivel_acesso: 'Normal' },
      { empresa_id: 1, nivel_acesso: 'Admin' },
      { empresa_id: 2, nivel_acesso: 'Externo' },
      null,
    ]) {
      prisma.usuario.findUnique.mockResolvedValue(invalido);
      await expect(
        servico.create({ ...DTO, responsavel_id: 10 }, ADMIN),
      ).rejects.toThrow('O responsável deve ser um usuário Externo');
    }
  });

  it('Normal cria: o responsável enviado é ignorado (Interno)', async () => {
    const { tx, prisma, servico } = criarServico();
    await servico.create({ ...DTO, responsavel_id: 10 }, NORMAL);
    expect(tx.pecuarista.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ responsavel_id: null }),
    });
    expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
  });

  it('Externo cria: o pecuarista fica liberado a ele mesmo', async () => {
    const { tx, prisma, servico } = criarServico();
    prisma.usuario.findUnique.mockResolvedValue(EXTERNO_RESP);
    await servico.create({ ...DTO, responsavel_id: null }, EXTERNO);
    expect(tx.pecuarista.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ responsavel_id: EXTERNO.id }),
    });
  });

  it('listagem: Admin e Normal sem filtro; Externo só os seus', async () => {
    const { prisma, servico } = criarServico();
    for (const usuario of [ADMIN, NORMAL]) {
      await servico.findAll(usuario);
      expect(prisma.pecuarista.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ where: {} }),
      );
    }
    await servico.findAll(EXTERNO);
    expect(prisma.pecuarista.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { responsavel_id: EXTERNO.id } }),
    );
  });

  it('por id, pecuarista de outro Externo → 404', async () => {
    const { prisma, servico } = criarServico();
    await expect(servico.findOne(5, EXTERNO)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.pecuarista.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { pecuarista_id: 5, responsavel_id: EXTERNO.id },
      }),
    );
  });

  it('Admin e Normal recebem o responsável; Externo não', async () => {
    const { prisma, servico } = criarServico();
    const gravado = {
      pecuarista_id: 5,
      responsavel_id: EXTERNO.id,
      responsavel: { usuario_id: EXTERNO.id, nome: 'E', sobrenome: '1' },
    };
    prisma.pecuarista.findFirst.mockResolvedValue(gravado);
    await expect(servico.findOne(5, ADMIN)).resolves.toEqual(gravado);
    await expect(servico.findOne(5, NORMAL)).resolves.toEqual(gravado);
    await expect(servico.findOne(5, EXTERNO)).resolves.toEqual({
      pecuarista_id: 5,
    });
  });

  it('edição: só o Admin troca o responsável (null = Interno)', async () => {
    const { prisma, servico } = criarServico();
    prisma.pecuarista.findFirst.mockResolvedValue({ pecuarista_id: 5 });
    await servico.update(5, { responsavel_id: null }, ADMIN);
    expect(prisma.pecuarista.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { responsavel_id: null } }),
    );
    await servico.update(
      5,
      { nome_pecuarista: 'Novo', responsavel_id: 3 },
      NORMAL,
    );
    expect(prisma.pecuarista.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { nome_pecuarista: 'Novo' } }),
    );
  });

  it('definir responsável em lote: um pecuarista inexistente → 404', async () => {
    const { prisma, servico } = criarServico();
    prisma.pecuarista.findMany.mockResolvedValue([{ pecuarista_id: 1 }]);
    await expect(
      servico.definirResponsavel([1, 2], null, ADMIN),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
