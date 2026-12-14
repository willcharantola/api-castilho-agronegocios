import {
  apresentarPecuarista,
  filtroFazendasVisiveis,
  filtroPecuaristasVisiveis,
  podeVerPecuarista,
} from './pecuaristas-visibilidade';

const ADMIN = { id: 1, nivel_acesso: 'Admin' };
const X = { id: 10, nivel_acesso: 'Normal' };
const Y = { id: 20, nivel_acesso: 'Normal' };

describe('visibilidade do pecuarista', () => {
  it('filtroPecuaristasVisiveis: Admin sem filtro; Normal, "Todos" ou os seus', () => {
    expect(filtroPecuaristasVisiveis(ADMIN)).toEqual({});
    expect(filtroPecuaristasVisiveis(X)).toEqual({
      OR: [{ responsavel_id: null }, { responsavel_id: 10 }],
    });
  });

  it('podeVerPecuarista: A (responsável X) e B (Todos)', () => {
    const A = { responsavel_id: 10 };
    const B = { responsavel_id: null };
    expect(podeVerPecuarista(ADMIN, A)).toBe(true);
    expect(podeVerPecuarista(X, A)).toBe(true);
    expect(podeVerPecuarista(Y, A)).toBe(false);
    expect(podeVerPecuarista(X, B)).toBe(true);
    expect(podeVerPecuarista(Y, B)).toBe(true);
  });

  it('filtroFazendasVisiveis: Normal só vê fazendas com pecuarista visível', () => {
    expect(filtroFazendasVisiveis(ADMIN)).toEqual({});
    expect(filtroFazendasVisiveis(Y)).toEqual({
      pecuarista_fazenda: {
        some: {
          pecuarista: {
            OR: [{ responsavel_id: null }, { responsavel_id: 20 }],
          },
        },
      },
    });
  });

  it('apresentarPecuarista: responsável só para o Admin', () => {
    const p = {
      pecuarista_id: 1,
      responsavel_id: 10,
      responsavel: { usuario_id: 10, nome: 'X', sobrenome: '' },
    };
    expect(apresentarPecuarista(p, ADMIN)).toEqual(p);
    expect(apresentarPecuarista(p, X)).toEqual({ pecuarista_id: 1 });
  });
});
