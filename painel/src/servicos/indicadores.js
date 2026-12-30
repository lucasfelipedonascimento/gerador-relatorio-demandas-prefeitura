/** Números calculados sobre as solicitações. */
import { compararPorPrioridade } from '../dominio/prioridade.js';
import { diasEntre } from '../dominio/datas.js';
import { estaAberta } from '../dominio/situacoes.js';
import { ehDaPrefeitura, nomeDoTipo } from '../dominio/tipos.js';

export function contarPor(lista, chave) {
  return lista.reduce((contas, item) => {
    const valor = chave(item);
    contas[valor] = (contas[valor] ?? 0) + 1;
    return contas;
  }, {});
}

const media = (numeros) => (numeros.length ? Math.round(numeros.reduce((a, b) => a + b, 0) / numeros.length) : 0);
const emOrdemDecrescente = (contas) => Object.entries(contas).sort((a, b) => b[1] - a[1]);

export function criarServicoDeIndicadores({ solicitacoes }, hoje) {
  return {
    async visaoGeral() {
      const todas = await solicitacoes.listar();
      const abertas = todas.filter(estaAberta);
      return {
        porSituacao: contarPor(todas, (s) => s.situacao),
        porBairro: emOrdemDecrescente(contarPor(abertas, (s) => s.bairro)),
        porResponsavel: emOrdemDecrescente(contarPor(abertas.filter((s) => ehDaPrefeitura(s.responsavel)), (s) => s.responsavel)),
        chegando: abertas.filter((s) => s.situacao === 'recebida').sort(compararPorPrioridade).slice(0, 3),
      };
    },

    async desempenho() {
      const feitas = (await solicitacoes.listar()).filter((s) => s.situacao === 'concluida');
      const duracoes = feitas.map((s) => ({ tipo: nomeDoTipo(s.tipo), dias: diasEntre(s.criadaEm, s.concluidaEm) }))
        .filter((d) => d.dias >= 0);
      const porTipo = Object.entries(Object.groupBy(duracoes, (d) => d.tipo))
        .map(([tipo, itens]) => [tipo, media(itens.map((d) => d.dias))])
        .sort((a, b) => a[1] - b[1]);
      return {
        concluidas: feitas.length,
        confirmadas: feitas.filter((s) => s.confirmada).length,
        diasAteConcluir: media(duracoes.map((d) => d.dias)),
        porTipo,
        hoje: hoje(),
      };
    },
  };
}
