import { criarRepositorios } from '../src/dados/repositorios.js';
import { criarContexto } from '../src/servicos/index.js';

export const novoContexto = () => criarContexto(criarRepositorios());
export const BURACO = 'RD-2026-01432';
