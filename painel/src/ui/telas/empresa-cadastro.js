import { html } from '../html.js';
import { cabecalho, campo, cartao, formulario, link } from '../componentes.js';

export default {
  async carregar(ctx, [id]) {
    return { e: (await ctx.repositorios.empresas.obter(id)) ?? {} };
  },

  desenhar: ({ e }) => {
    const c = (rotulo, nome, opcoes) => campo(rotulo, nome, { valor: e[nome] ?? '', ...opcoes });
    return html`
${cabecalho(e.id ? `Editar ${e.nome}` : 'Adicionar empresa', 'Cadastro e contrato', link('Voltar às empresas', '#/empresas'))}
${cartao('', formulario('salvarEmpresa', { id: e.id ?? '' }, html`
${c('Razão social', 'nome', { obrigatorio: true })}${c('CNPJ', 'cnpj', { obrigatorio: true })}
${c('Responsável', 'responsavel')}${c('Telefone', 'telefone', { tipo: 'tel' })}${c('E-mail para ordens', 'email', { tipo: 'email' })}
${campo('Serviços que executa (separe por vírgula)', 'servicos', { valor: (e.servicos ?? []).join(', ') })}
${c('Número do contrato', 'contrato')}${c('Início', 'inicio', { tipo: 'date' })}${c('Fim', 'fim', { tipo: 'date' })}
${c('Garantia do serviço (meses)', 'garantiaMeses', { tipo: 'number' })}`, 'Salvar cadastro'))}`;
  },

  acoes: {
    async salvarEmpresa(ctx, { servicos, ...dados }) {
      const lista = (servicos ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      const salva = await ctx.empresas.salvar({ ...dados, servicos: lista });
      return { aviso: 'Cadastro salvo.', ir: `#/empresas/${salva.id}` };
    },
  },
};
