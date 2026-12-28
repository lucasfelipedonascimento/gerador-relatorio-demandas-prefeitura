import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { type Registro } from '../../modules/mapeamento';
import { Mapa } from '../Mapa';
import { MAX_FOTOS, agrupar, plural, textoDia, type Grupo } from '../dados';
import { Botao, Caixa, Cor, Icone, Voltar, avisar, estilos } from '../ui';

/** Os problemas de um dia, por bairro: cada bairro vira um documento. */
export function Resumo({ dia, registros, rodando, mudou, voltar, abrir, gerar }: {
  dia: string;
  registros: Registro[];
  rodando: boolean;
  mudou: () => Promise<void>;
  voltar: () => void;
  abrir: (chave: string) => void;
  gerar: (grupos: Grupo[]) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [percursos, setPercursos] = useState<[number, number][][]>([]);
  const [fora, setFora] = useState<Set<string>>(new Set());
  useEffect(() => {
    Mapeamento.percurso(dia).then(setPercursos).catch(console.warn);
  }, [dia]);

  const grupos = agrupar(registros);
  const escolhidos = grupos.filter((g) => !fora.has(g.chave) && g.itens.some((r) => r.incluir));
  const documentos = escolhidos.reduce((s, g) => s + Math.ceil(g.itens.filter((r) => r.incluir).length / MAX_FOTOS), 0);

  function apagarDia() {
    if (rodando) return avisar('Encerre o mapeamento antes de apagar.');
    Alert.alert('', `Apagar as ${plural(registros.length, 'foto', 'fotos')} de ${textoDia(dia)}? Não dá para desfazer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          for (const r of registros) await Mapeamento.apagarRegistro(r.id);
          await mudou();
        },
      },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Voltar aoTocar={voltar} flutua />
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <Mapa
          percursos={percursos}
          pontos={registros.filter((r) => r.lat !== null && r.lon !== null)
            .map((r, i) => ({ id: r.id, lat: r.lat!, lon: r.lon!, rotulo: String(i + 1) }))}
        />
        <View style={estilos.corpo}>
          <Text style={estilos.titulo}>
            {plural(registros.length, 'problema', 'problemas')} em {plural(grupos.length, 'bairro', 'bairros')}
          </Text>
          <Text style={estilos.suave}>{textoDia(dia)}. Cada bairro vira um documento. Toque para conferir as fotos.</Text>
          {grupos.map((g) => {
            const ruas = new Set(g.itens.map((r) => r.rua)).size;
            return (
              <View key={g.chave} style={[estilos.cartao, estilos.linha, { gap: 4 }]}>
                <Caixa
                  rotulo={`Incluir ${g.bairro}`}
                  marcada={escolhidos.includes(g)}
                  aoMudar={(v) => setFora((f) => {
                    const novo = new Set(f);
                    if (v) novo.delete(g.chave);
                    else novo.add(g.chave);
                    return novo;
                  })}
                />
                <Pressable accessibilityRole="button" style={[estilos.linha, { flex: 1, minHeight: 48 }]} onPress={() => abrir(g.chave)}>
                  <View style={estilos.duas}>
                    <Text style={[estilos.forte, { fontSize: 18 }]}>{g.bairro}</Text>
                    <Text style={estilos.hora}>{plural(g.itens.length, 'problema', 'problemas')} em {plural(ruas, 'rua', 'ruas')}</Text>
                  </View>
                  <Icone nome="seguir" tamanho={20} cor={Cor.tinta} />
                </Pressable>
              </View>
            );
          })}
          <Botao
            rotulo={documentos ? `Gerar ${plural(documentos, 'documento', 'documentos')}` : 'Escolha um bairro'}
            apagado={!documentos}
            aoTocar={() => (documentos ? gerar(escolhidos) : avisar('Escolha ao menos um bairro.'))}
          />
          <Botao rotulo="Apagar os registros deste dia" variante="perigo" aoTocar={apagarDia} />
        </View>
      </ScrollView>
    </View>
  );
}
