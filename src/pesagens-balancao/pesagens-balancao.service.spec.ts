import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { NegociosService } from '../negocios/negocios.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePesagemBalancaoDto } from './dto/create-pesagem-balancao.dto';
import { UpdatePesagemBalancaoDto } from './dto/update-pesagem-balancao.dto';
import {
  MENSAGEM_TARA_INVALIDA,
  PesagensBalancaoService,
} from './pesagens-balancao.service';

const dec = (valor: number) => new Prisma.Decimal(valor);
const num = (valor: unknown) => Number(valor);

const usuario = (id: number, nivel_acesso: string): AuthenticatedUser => ({
  id,
  empresa_id: 1,
  email: 'x@x.com',
  nivel_acesso,
});
const ADMIN = usuario(1, 'Admin');

type Caminhao = Record<string, unknown> & {
  pesagem_balancao_id: number;
  lote_id: number;
};

/** Um negócio com um lote (28 cabeças, 52%, R$ 300/@) e o NegociosService real. */
function bancoEmMemoria(modalidade = 'balancao') {
  const negocio: Record<string, unknown> = {
    negocio_id: 1,
    empresa_id: 1,
    responsavel_id: 5,
    status_visualizacao: 'Publico',
    modalidade,
    tipo_gado: 'Gordo',
    tipo_negocio: 'Funrural',
    porcentagem_comissao: dec(2),
    aliquota_funrural: dec(1.5),
    aliquota_senar: dec(0.2),
    hora_inicio_pesagem: null,
    hora_fim_pesagem: null,
  };
  const lote: Record<string, unknown> = {
    lote_id: 10,
    negocio_id: 1,
    valor_unidade: dec(300),
    rendimento_carcaca: dec(52),
    qtd_animais: 28,
    gados: [],
  };
  const caminhoes: Caminhao[] = [];
  const achar = (where: Record<string, unknown>) =>
    caminhoes.find((c) =>
      Object.entries(where).every(([k, v]) => c[k] === v),
    ) ?? null;
  const comDecimais = (data: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(data)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [
          k,
          k.startsWith('peso_') && typeof v === 'number' ? dec(v) : v,
        ]),
    );
  let proximo = 1;
  const tx = {
    negocio: {
      findUniqueOrThrow: jest.fn(async () => negocio),
      update: jest.fn(async ({ data }) =>
        Object.assign(negocio, data, {
          aliquota_funrural: dec(data.aliquota_funrural),
          aliquota_senar: dec(data.aliquota_senar),
        }),
      ),
      // Como no banco: só atualiza se o negócio casar com o filtro (ex.: início ainda NULL).
      updateMany: jest.fn(async ({ where, data }) =>
        Object.entries(where).every(([k, v]) => negocio[k] === v)
          ? Object.assign(negocio, data)
          : negocio,
      ),
    },
    lote: {
      findMany: jest.fn(async () => [
        { ...lote, pesagens_balancao: caminhoes },
      ]),
      update: jest.fn(async ({ data }) => Object.assign(lote, data)),
    },
    pesagem_balancao: {
      create: jest.fn(async ({ data }) => {
        const criado = {
          pesagem_balancao_id: proximo++,
          ...comDecimais(data),
        } as Caminhao;
        caminhoes.push(criado);
        return criado;
      }),
      update: jest.fn(async ({ where, data }) =>
        Object.assign(achar(where)!, comDecimais(data)),
      ),
      delete: jest.fn(async ({ where }) =>
        caminhoes.splice(caminhoes.indexOf(achar(where)!), 1),
      ),
    },
  };
  const prisma = {
    lote: {
      findUnique: jest.fn(async ({ where }) =>
        where.lote_id === 10 ? { negocio_id: 1, negocio } : null,
      ),
    },
    pesagem_balancao: {
      findUnique: jest.fn(async ({ where }) => {
        const c = achar(where);
        return c && { ...c, lote: { negocio_id: 1, negocio } };
      }),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const servico = new PesagensBalancaoService(
    prisma as unknown as PrismaService,
    new NegociosService(prisma as unknown as PrismaService),
  );
  return { servico, negocio, lote, caminhoes };
}

const C1 = { peso_bruto: 40000, peso_tara: 15000, horario_pesagem: '10:30' };
const C2 = { peso_bruto: 33000, peso_tara: 15000 };

describe('PesagensBalancaoService', () => {
  it('lançar os caminhões recalcula lote e negócio (exemplo conferido à mão)', async () => {
    const { servico, negocio, lote } = bancoEmMemoria();
    const primeiro = await servico.create(10, C1, ADMIN);
    await servico.create(10, C2, ADMIN);
    expect(num(primeiro.peso_liquido)).toBe(25000);
    expect(primeiro.horario_pesagem.toISOString()).toContain('T10:30');
    expect(lote).toMatchObject({
      peso_total_quilos: 43000,
      valor_total_lote: 447200,
      qtd_animais: 28,
    });
    expect(negocio).toMatchObject({
      qtd_animais: 28,
      peso_total_quilos: 43000,
      rendimento_medio: 52,
      valor_total_bruto: 447200,
      funrural: 6708,
      senar: 0,
      valor_total_liquido: 440492,
      comissao: 5733.33,
      mais_pesado_quilos: null,
      mais_leve_quilos: null,
    });
    expect(negocio.hora_inicio_pesagem).not.toBeNull();
  });

  it('início na primeira pesagem; fim na última, sem precisar concluir', async () => {
    const { servico, negocio } = bancoEmMemoria();
    await servico.create(10, C1, ADMIN);
    await servico.create(10, { ...C2, horario_pesagem: '11:45' }, ADMIN);
    const hora = (v: unknown) => (v as Date).toISOString().slice(11, 16);
    expect(hora(negocio.hora_inicio_pesagem)).toBe('10:30');
    expect(hora(negocio.hora_fim_pesagem)).toBe('11:45');
  });

  it('editar e excluir recalculam tudo', async () => {
    const { servico, negocio } = bancoEmMemoria();
    await servico.create(10, C1, ADMIN);
    await servico.create(10, C2, ADMIN);
    await servico.update(2, { peso_tara: 14000 }, ADMIN);
    expect(negocio.peso_total_quilos).toBe(44000);
    await servico.remove(2, ADMIN);
    // 25.000 × 0,52 ÷ 15 × 300
    expect(negocio).toMatchObject({
      peso_total_quilos: 25000,
      valor_total_bruto: 260000,
      funrural: 3900,
      valor_total_liquido: 256100,
      comissao: 3333.33,
    });
    await servico.remove(1, ADMIN);
    expect(negocio).toMatchObject({
      peso_total_quilos: null,
      valor_total_bruto: 0,
      comissao: 0,
    });
  });

  it.each([15000, 16000])('tara %d com bruto 15000 → 400', async (tara) => {
    const { servico, caminhoes } = bancoEmMemoria();
    await expect(
      servico.create(10, { peso_bruto: 15000, peso_tara: tara }, ADMIN),
    ).rejects.toThrow(MENSAGEM_TARA_INVALIDA);
    expect(caminhoes).toHaveLength(0);
  });

  it('na edição, confere a tara com o bruto já gravado', async () => {
    const { servico } = bancoEmMemoria();
    await servico.create(10, C1, ADMIN);
    await expect(
      servico.update(1, { peso_tara: 40000 }, ADMIN),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['arroba', 'kg', 'cabeca'])('negócio "%s" → 400', async (m) => {
    const { servico } = bancoEmMemoria(m);
    await expect(servico.create(10, C1, ADMIN)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('reenviar o mesmo uuid_origem não duplica', async () => {
    const { servico, caminhoes } = bancoEmMemoria();
    const dto = { ...C1, uuid_origem: 'a' };
    const um = await servico.create(10, dto, ADMIN);
    const dois = await servico.create(10, dto, ADMIN);
    expect(caminhoes).toHaveLength(1);
    expect(dois.pesagem_balancao_id).toBe(um.pesagem_balancao_id);
  });

  it.each(['Normal', 'Externo'])(
    '%s: pesa no negócio sob sua responsabilidade; nos demais, 404',
    async (nivel) => {
      const { servico, negocio } = bancoEmMemoria();
      await servico.create(10, C1, usuario(5, nivel));
      const outro = usuario(6, nivel);
      await expect(servico.create(10, C1, outro)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(servico.update(1, C2, outro)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      negocio.status_visualizacao = 'Privado';
      await expect(servico.remove(1, usuario(5, nivel))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    },
  );
});

describe('DTOs da pesagem do balanção', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const validar = (metatype: new () => object, value: object) =>
    pipe.transform(value, { type: 'body', metatype });

  it('normaliza a placa; vazios viram null', async () => {
    await expect(
      validar(CreatePesagemBalancaoDto, {
        ...C1,
        placa: ' abc 1d23 ',
        numero_ticket: ' ',
      }),
    ).resolves.toMatchObject({ placa: 'ABC1D23', numero_ticket: null });
  });

  it.each([
    ['peso_liquido do cliente', { peso_liquido: 25000 }],
    ['bruto zero', { peso_bruto: 0 }],
    ['tara negativa', { peso_tara: -1 }],
    ['3 casas decimais', { peso_bruto: 40000.123 }],
    ['cabeças fracionadas', { qtd_animais: 1.5 }],
    ['cabeças zero', { qtd_animais: 0 }],
    ['hora inválida', { horario_pesagem: '25:00' }],
  ])('recusa %s', async (_caso, extra) => {
    await expect(
      validar(CreatePesagemBalancaoDto, { ...C1, ...extra }),
    ).rejects.toThrow();
  });

  it('PATCH aceita só um campo e recusa uuid_origem', async () => {
    await expect(
      validar(UpdatePesagemBalancaoDto, { peso_tara: 1 }),
    ).resolves.toMatchObject({ peso_tara: 1 });
    await expect(
      validar(UpdatePesagemBalancaoDto, {
        uuid_origem: '2f1b1f0e-6b1e-4c53-9d0b-0d2f5a3f8a11',
      }),
    ).rejects.toThrow();
  });
});
