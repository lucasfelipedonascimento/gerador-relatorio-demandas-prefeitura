import { criarServicoDoCidadao } from './cidadao.js';
import { criarServicoDeTriagem } from './triagem.js';
import { criarServicoDeAgenda } from './agenda.js';
import { criarServicoDaEquipe } from './equipe.js';
import { criarServicoDeEmpresas } from './empresas.js';
import { criarServicoDeGarantia } from './garantia.js';
import { criarServicoDeIndicadores } from './indicadores.js';

/** Data fixa da demonstração, para os números não mudarem de um dia para o outro. */
export const DATA_DA_DEMONSTRACAO = '2026-12-29';

export function criarContexto(repositorios, hoje = () => DATA_DA_DEMONSTRACAO) {
  return {
    repositorios,
    hoje,
    cidadao: criarServicoDoCidadao(repositorios, hoje),
    triagem: criarServicoDeTriagem(repositorios, hoje),
    agenda: criarServicoDeAgenda(repositorios, hoje),
    equipe: criarServicoDaEquipe(repositorios, hoje),
    empresas: criarServicoDeEmpresas(repositorios, hoje),
    garantia: criarServicoDeGarantia(repositorios, hoje),
    indicadores: criarServicoDeIndicadores(repositorios, hoje),
  };
}
