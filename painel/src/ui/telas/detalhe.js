import { html } from '../html.js';
import { cabecalho, cartao, campo, escolha, formulario, link, selo, tabela } from '../componentes.js';
import { fotoDeExemplo, mapa } from '../ilustracoes.js';
import { formatarData } from '../../dominio/datas.js';
import { podePassar } from '../../dominio/situacoes.js';
import { nomeDoTipo } from '../../dominio/tipos.js';
import { buscarObrigatorio } from '../../servicos/base.js';

const DESTINOS = ['Cagepa', 'Energisa', 'DNIT', 'DER-PB', 'Proprietário do terreno', 'Condomínio'];

const agendamento = (s, equipes, hoje) => cartao('Agendar execução', formulario('agendar', { id: s.id }, html`
${escolha('Equipe', 'equipeId', equipes.map((e) => [e.id, `${e.nome} · ${e.secretaria}`]), s.equipeId)}
${campo('Data', 'data', { tipo: 'date', valor: s.agendadaPara ?? hoje, obrigatorio: true })}`, 'Agendar'));

const recusa = (s) => cartao('Não é nossa responsabilidade', formulario('recusar', { id: s.id }, html`
${escolha('Encaminhar para', 'destino', DESTINOS.map((d) => [d, d]), s.responsavel)}
${campo('Motivo que o cidadão vai ler', 'motivo', { obrigatorio: true })}`, 'Encaminhar e encerrar'));

export default {
  async carregar(ctx, [id, secao]) {
    const solicitacao = await buscarObrigatorio(ctx.repositorios.solicitacoes, id);
    return { s: solicitacao, secao, equipes: await ctx.repositorios.equipes.listar(), hoje: ctx.hoje() };
  },

  desenhar: ({ s, secao, equipes, hoje }) => html`
${cabecalho(`${s.id} · ${nomeDoTipo(s.tipo)}`, `${s.rua} · ${s.bairro}`, link('Voltar à triagem', '#/triagem'))}
<div class="colunas"><div class="pilha">
${cartao('Registros dos cidadãos', s.foto
    ? html`<img class="foto" src="${s.foto}" alt="Foto enviada pelo cidadão">` : fotoDeExemplo(nomeDoTipo(s.tipo)), `${s.registros} registro(s)`)}
${s.descricao || s.solicitante?.nome ? cartao('O que o cidadão escreveu', html`<p>${s.descricao}</p><small>${s.solicitante?.nome}</small>`) : ''}
${cartao('Local', mapa([s]), `${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`)}
${s.evidencia ? cartao('Serviço pronto', html`<img class="foto" src="${s.evidencia.foto}" alt="Foto do serviço pronto">`, formatarData(s.concluidaEm)) : ''}
</div><div class="pilha">
${cartao('Resumo', tabela(['Campo', 'Valor'], [['Situação', selo(s.situacao)], ['Responsável', s.responsavel],
    ['Agendada para', formatarData(s.agendadaPara)], ['Garantia até', formatarData(s.garantiaAte)]]))}
${secao === 'recusar' && podePassar(s.situacao, 'naoSeraFeita') ? recusa(s)
    : podePassar(s.situacao, 'agendada') ? agendamento(s, equipes, hoje) : ''}
${cartao('Andamento', tabela(['Data', 'O que houve', 'Quem'], s.historico.map((h) => [formatarData(h.data), h.texto, h.autor])))}
</div></div>`,

  acoes: {
    async agendar(ctx, { id, equipeId, data }) {
      await ctx.agenda.agendar(id, { equipeId, data });
      return { aviso: 'Execução agendada. O cidadão verá a data no app.' };
    },
    async recusar(ctx, { id, destino, motivo }) {
      await ctx.triagem.recusar(id, { destino, motivo });
      return { aviso: `Encaminhada a ${destino}.`, ir: '#/nao-feitas' };
    },
  },
};
