/** Minhas solicitações: protocolo, o que já foi resolvido e a reiteração. */
import { TIPOS, data, el, plural } from '/js/util.js';
import { botao, icone, ir, topo } from '/js/ui.js';
import { listarTodasOcorrencias, salvarOcorrencia } from '/js/banco.js';
import { apagarSolicitacao, lerSolicitacao, listarSolicitacoes, salvarProtocolo } from '/js/historico.js';
import { agrupar, bairroDe, resolver, textoGravidade, unir } from '/js/ocorrencias.js';
import { pedido } from '/js/telas/documento.js';
import { ORGAOS, carregarRodovias } from '/js/orgaos.js';

const nomes = (s) => s.ruas.join(', ') || 'Preenchida sem mapear';
const orgaoDaSolicitacao = (s) => ORGAOS[s.orgao] || ORGAOS.mun; // antigas não têm o campo

export function solicitacoes(raiz) {
  const lista = listarSolicitacoes();
  if (!lista.length) { ir('#/'); return; }
  raiz.append(
    topo('#/', 'Minhas solicitações'),
    el('div', { class: 'corpo' },
      el('ul', { class: 'cartao linhas' }, lista.map((s) => el('li', {}, el('a', { href: `#/solicitacao/${s.id}` },
        el('span', { class: 'selo' }, icone('documento', 23)),
        el('span', { class: 'duas' },
          el('b', {}, `${data(s.quando)} · ${nomes(s)}`),
          el('span', {}, `${orgaoDaSolicitacao(s).curto} · ${s.protocolo ? `Protocolo ${s.protocolo}` : 'Sem protocolo: toque para anotar'}`)),
        icone('seguir', 20))))),
      el('p', { class: 'pequeno suave centro' }, 'A lista fica só neste celular.')));
}

export async function solicitacao(raiz, id) {
  const s = lerSolicitacao(id);
  if (!s) { ir('#/solicitacoes'); return undefined; }
  await carregarRodovias();
  const todas = unir(await listarTodasOcorrencias());
  const miniaturas = [];
  const corpo = el('div', { class: 'corpo' });

  const protocolo = el('input', { id: 'protocolo', value: s.protocolo || '', maxLength: 60, autocomplete: 'off' });
  // salva enquanto digita: não se perde ao voltar
  protocolo.addEventListener('input', () => { s.protocolo = protocolo.value.trim(); salvarProtocolo(s.id, s.protocolo); });

  function desenhar() {
    miniaturas.splice(0).forEach(URL.revokeObjectURL);
    const itens = todas.filter((o) => s.registros.includes(o.id));
    const abertos = itens.filter((o) => o.incluir && !o.resolvido);

    const cartoes = itens.map((o) => {
      const url = URL.createObjectURL(o.foto);
      miniaturas.push(url);
      return el('div', { class: 'cartao ocorrencia' },
        el('img', { src: url, alt: `Foto de ${TIPOS[o.tipo].nome}` }),
        el('div', { class: 'meio' },
          el('h2', {}, TIPOS[o.tipo].nome),
          el('p', {}, o.endereco?.rua || 'Sem endereço'),
          textoGravidade(o) ? el('p', { class: 'urgencia' }, textoGravidade(o)) : null,
          o.resolvido ? el('p', {}, `Resolvido em ${data(o.resolvido)}.`) : null,
          el('button', {
            type: 'button', class: 'ligacao',
            onclick: async () => {
              for (const x of resolver(todas, o, o.resolvido ? null : Date.now())) await salvarOcorrencia(x);
              desenhar();
            },
          }, o.resolvido ? 'Reabrir' : 'Marcar como resolvido')));
    });

    const reiterar = botao(abertos.length ? `Reiterar ${plural(abertos.length, 'problema', 'problemas')}` : 'Nada a reiterar', {
      disabled: !abertos.length,
      onclick: () => {
        const quando = `${data(s.quando)}${s.protocolo ? `, protocolo ${s.protocolo}` : ''}`;
        pedido.definir(
          [...agrupar(abertos, bairroDe)].map(([bairro, i]) => ({ bairro, itens: i })),
          location.hash,
          `Reitero a solicitação feita em ${quando}, ainda não atendida. Solicito providências para os problemas abaixo.`);
        ir('#/dados');
      },
    });

    corpo.replaceChildren(...[
      el('h1', { class: 'titulo' }, nomes(s)),
      el('p', { class: 'suave' }, `Gerada em ${data(s.quando)}${s.total ? ` com ${plural(s.total, 'problema', 'problemas')}` : ''}.`),
      el('div', { class: 'campo' },
        el('label', { for: 'protocolo' }, s.orgao === 'dnit' || s.orgao === 'der' ? `Protocolo no ${orgaoDaSolicitacao(s).curto}` : 'Protocolo no app “João Pessoa na Palma da Mão”'), protocolo,
        el('p', { class: 'pequeno suave' }, 'Fica salvo neste celular enquanto você digita.')),
      ...cartoes,
      el('div', { class: 'fim' },
        s.registros.length ? reiterar : null,
        botao('Apagar da lista', {
          onclick: () => {
            if (!confirm('Apagar esta solicitação da lista? As fotos continuam no mapeamento.')) return;
            apagarSolicitacao(s.id);
            ir('#/solicitacoes');
          },
        }, 'perigo'))].filter(Boolean));
  }

  raiz.append(topo('#/solicitacoes', 'Solicitação'), corpo);
  desenhar();
  return () => miniaturas.forEach(URL.revokeObjectURL);
}
