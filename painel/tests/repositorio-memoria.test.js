import { testarContratoDoRepositorio } from './contrato-repositorio.js';
import { criarColecaoEmMemoria } from '../src/dados/memoria.js';

testarContratoDoRepositorio('memória', () => criarColecaoEmMemoria());
