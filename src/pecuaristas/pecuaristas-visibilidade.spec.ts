import {
  apresentarPecuarista,
  filtroFazendasVisiveis,
  filtroPecuaristasVisiveis,
  podeVerPecuarista,
} from './pecuaristas-visibilidade';

const ADMIN = { id: 1, nivel_acesso: 'Admin' };
const NORMAL = { id: 2, nivel_acesso: 'Normal' };
const E1 = { id: 10, nivel_acesso: 'Externo' };
const E2 = { id: 20, nivel_acesso: 'Externo' };

// A → E1, B → E2, C → Interno (null).
const A = { responsavel_id: 10 };
const B = { responsavel_id: 20 };
const C = { responsavel_id: null };

describe('visibilidade do pecuarista', () => {
  it('filtroPecuaristasVisiveis: Admin e Normal sem filtro; Externo, só os seus', () => {
    expect(filtroPecuaristasVisiveis(ADMIN)).toEqual({});
    expect(filtroPecuaristasVisiveis(NORMAL)).toEqual({});
    expect(filtroPecuaristasVisiveis(E1)).toEqual({ responsavel_id: 10 });
  });

  it('podeVerPecuarista: Admin e Normal veem A, B e C; E1 só A; E2 só B', () => {
    for (const p of [A, B, C]) {
      expect(podeVerPecuarista(ADMIN, p)).toBe(true);
      expect(podeVerPecuarista(NORMAL, p)).toBe(true);
    }
    expect([A, B, C].map((p) => podeVerPecuarista(E1, p))).toEqual([
      true,
      false,
      false,
    ]);
    expect([A, B, C].map((p) => podeVerPecuarista(E2, p))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('filtroFazendasVisiveis: Externo só vê fazendas dos seus pecuaristas', () => {
    expect(filtroFazendasVisiveis(ADMIN)).toEqual({});
    expect(filtroFazendasVisiveis(NORMAL)).toEqual({});
    expect(filtroFazendasVisiveis(E2)).toEqual({
      pecuarista_fazenda: { some: { pecuarista: { responsavel_id: 20 } } },
    });
  });

  it('apresentarPecuarista: responsável para Admin e Normal; nunca para o Externo', () => {
    const p = {
      pecuarista_id: 1,
      responsavel_id: 10,
      responsavel: { usuario_id: 10, nome: 'E', sobrenome: '1' },
    };
    expect(apresentarPecuarista(p, ADMIN)).toEqual(p);
    expect(apresentarPecuarista(p, NORMAL)).toEqual(p);
    expect(apresentarPecuarista(p, E1)).toEqual({ pecuarista_id: 1 });
  });
});
