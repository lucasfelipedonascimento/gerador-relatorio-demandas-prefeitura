import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CARTOES, type Permissoes } from '../permissoes';
import { Botao, Cor, Icone, Topo, avisar, estilos, type NomeIcone } from '../ui';

const DICAS: [NomeIcone, string][] = [
  ['suporte', 'Prenda o celular no suporte, com a câmera de trás livre.'],
  ['pino', 'Permita a câmera e a localização. É assim que o app descobre rua, bairro e CEP.'],
  ['raio', 'Ligue o carregador.'],
  ['olho', 'Pode abrir outro app: o botão flutuante continua mapeando.'],
  ['mudo', 'O app usa só a câmera de trás e não grava som.'],
];

export function Preparar({ permissoes, voltar, iniciar }: {
  permissoes: Permissoes | null;
  voltar: () => void;
  iniciar: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const faltam = permissoes ? CARTOES.filter((c) => !permissoes[c.chave]) : [];
  const pronto = !!permissoes?.camera && permissoes.local;

  return (
    <View style={{ flex: 1 }}>
      <Topo titulo="Mapear" voltar={voltar} />
      <ScrollView contentContainerStyle={[estilos.corpo, { paddingBottom: bottom + 24 }]}>
        <Text style={estilos.titulo}>Antes de sair</Text>
        {DICAS.map(([icone, texto]) => (
          <View key={icone} style={estilos.linha}>
            <Icone nome={icone} tamanho={26} cor={Cor.azul} />
            <Text style={[estilos.normal, { flex: 1 }]}>{texto}</Text>
          </View>
        ))}
        {faltam.map((c) => (
          <View key={c.chave} style={estilos.cartao}>
            <Text style={estilos.forte}>{c.nome}</Text>
            <Text style={estilos.suave}>{c.motivo}</Text>
            <Botao rotulo="Permitir" variante="claro" aoTocar={c.pedir} />
          </View>
        ))}
        <Text style={[estilos.forte, { textAlign: 'center', marginTop: 8 }]}>
          Inicie com o carro parado. Dirigindo, não mexa no celular.
        </Text>
        <Botao
          rotulo="Iniciar mapeamento"
          apagado={!pronto}
          aoTocar={() => (pronto ? iniciar() : avisar('Libere a câmera e a localização antes de começar.'))}
        />
      </ScrollView>
    </View>
  );
}
