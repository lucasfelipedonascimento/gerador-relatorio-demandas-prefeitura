import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { type Registro } from '../../modules/mapeamento';
import { TIPOS, data, plural, resolver, textoGravidade } from '../dados';
import { apagarSolicitacao, salvarProtocolo, type Solicitacao } from '../historico';
import { ORGAOS, type Orgao } from '../orgaos';
import { Botao, Campo, Cor, Icone, Topo, avisar, estilos } from '../ui';

const nomes = (s: Solicitacao) => s.ruas.join(', ') || 'Preenchida sem mapear';
const orgaoDaSolicitacao = (s: Solicitacao) => ORGAOS[(s.orgao ?? 'mun') as Orgao] ?? ORGAOS.mun;

export function Solicitacoes({ lista, voltar, abrir }: { lista: Solicitacao[]; voltar: () => void; abrir: (id: string) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <Topo titulo="Minhas solicitações" voltar={voltar} />
      <ScrollView contentContainerStyle={[estilos.corpo, { paddingBottom: bottom + 24 }]}>
        <View style={[estilos.cartao, { paddingVertical: 6, gap: 0 }]}>
          {lista.map((s) => (
            <Pressable key={s.id} accessibilityRole="button" onPress={() => abrir(s.id)}
              style={[estilos.linha, { minHeight: 60, paddingVertical: 6 }]}>
              <View style={estilos.selo}><Icone nome="documento" tamanho={23} cor={Cor.azul} /></View>
              <View style={estilos.duas}>
                <Text style={estilos.forte}>{data(s.quando)} · {nomes(s)}</Text>
                <Text style={estilos.hora}>{orgaoDaSolicitacao(s).curto} · {s.protocolo ? `Protocolo ${s.protocolo}` : 'Sem protocolo: toque para anotar'}</Text>
              </View>
              <Icone nome="seguir" tamanho={20} />
            </Pressable>
          ))}
        </View>
        <Text style={[estilos.hora, { textAlign: 'center' }]}>A lista fica só neste celular.</Text>
      </ScrollView>
    </View>
  );
}

/** Protocolo, o que já foi resolvido e a reiteração. `registros` são todos os do aparelho. */
export function Pedido({ solicitacao: s, registros, rodando, mudou, voltar, reiterar }: {
  solicitacao: Solicitacao;
  registros: Registro[];
  rodando: boolean;
  mudou: () => Promise<void>;
  voltar: () => void;
  reiterar: (itens: Registro[], abertura: string) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [protocolo, setProtocolo] = useState(s.protocolo);
  const itens = registros.filter((r) => s.registros.includes(r.id)).sort((a, b) => a.quando - b.quando);
  const abertos = itens.filter((r) => r.incluir && !r.resolvido);
  async function marcar(r: Registro) {
    if (rodando) return avisar('Encerre o mapeamento para revisar.');
    await resolver(registros, r, r.resolvido ? 0 : Date.now());
    await mudou();
  }

  function pedirDeNovo() {
    const quando = `${data(s.quando)}${protocolo.trim() ? `, protocolo ${protocolo.trim()}` : ''}`;
    reiterar(abertos, `Reitero a solicitação feita em ${quando}, ainda não atendida. Solicito providências para os problemas abaixo.`);
  }

  function apagar() {
    Alert.alert('', 'Apagar esta solicitação da lista? As fotos continuam no mapeamento.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => { apagarSolicitacao(s.id); voltar(); } },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Topo titulo="Solicitação" voltar={voltar} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[estilos.corpo, { paddingBottom: bottom + 24 }]}>
        <Text style={estilos.titulo}>{nomes(s)}</Text>
        <Text style={estilos.suave}>Gerada em {data(s.quando)}{s.total ? ` com ${plural(s.total, 'problema', 'problemas')}` : ''}.</Text>
        <Campo rotulo={s.orgao === 'dnit' || s.orgao === 'der' ? `Protocolo no ${orgaoDaSolicitacao(s).curto}` : 'Protocolo no app “João Pessoa na Palma da Mão”'} value={protocolo} maxLength={60}
          ajuda="Fica salvo neste celular enquanto você digita."
          onChangeText={(v) => { setProtocolo(v); salvarProtocolo(s.id, v.trim()); }} />

        {itens.map((r) => (
          <View key={r.id} style={[estilos.cartao, estilos.linha, { padding: 10 }]}>
            <Image source={{ uri: r.foto }} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: Cor.ceu }} />
            <View style={estilos.duas}>
              <Text style={[estilos.forte, { fontSize: 17 }]}>{TIPOS[r.tipo].nome}</Text>
              <Text style={estilos.suave}>{r.rua || 'Sem endereço'}</Text>
              {!!textoGravidade(r) && <Text style={estilos.erro}>{textoGravidade(r)}</Text>}
              {!!r.resolvido && <Text style={estilos.hora}>Resolvido em {data(r.resolvido)}.</Text>}
              <Pressable accessibilityRole="button" onPress={() => marcar(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                <Text style={[estilos.forte, { color: Cor.azul }]}>{r.resolvido ? 'Reabrir' : 'Marcar como resolvido'}</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {!!s.registros.length && (
          <Botao
            rotulo={abertos.length ? `Reiterar ${plural(abertos.length, 'problema', 'problemas')}` : 'Nada a reiterar'}
            apagado={!abertos.length}
            aoTocar={() => (abertos.length ? pedirDeNovo() : avisar('Nada a reiterar.'))}
          />
        )}
        <Botao rotulo="Apagar da lista" variante="perigo" aoTocar={apagar} />
      </ScrollView>
    </View>
  );
}
