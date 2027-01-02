import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { type Registro, type ResumoLeituras } from '../../modules/mapeamento';
import { Mapa } from '../Mapa';
import { orgaoDe } from '../orgaos';
import { aConferir, agrupar, jaMapeados, plural, textoDia, textoLeituras, tudo, vaiNoDocumento, type Grupo } from '../dados';
import { Botao, Caixa, Cor, Icone, Voltar, avisar, estilos } from '../ui';

/** Os problemas de um dia, por bairro. */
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
  const [tempos, setTempos] = useState<ResumoLeituras | null>(null);
  const [fora, setFora] = useState<Set<string>>(new Set());
  useEffect(() => {
    Mapeamento.percurso(dia).then(setPercursos).catch(console.warn);
    Mapeamento.leituras(dia).then(setTempos).catch(console.warn);
  }, [dia]);

  const grupos = agrupar(registros);
  const escolhidos = grupos.filter((g) => !fora.has(g.chave) && g.itens.some(vaiNoDocumento));
  const documentos = new Set(escolhidos.flatMap((g) => g.itens.filter(vaiNoDocumento)).map(orgaoDe)).size; // um por órgão
  const fotos = escolhidos.reduce((s, g) => s + g.itens.filter(vaiNoDocumento).flatMap(tudo).length, 0);

  // para treinar a IA: quem escolhe o destino do arquivo é a pessoa
  async function exportar() {
    try {
      await Sharing.shareAsync(await Mapeamento.exportar(dia), { mimeType: 'application/zip' });
    } catch (e) {
      console.warn(e);
      avisar('Não foi possível exportar.');
    }
  }

  function apagarDia() {
    if (rodando) return avisar('Encerre o mapeamento antes de apagar.');
    Alert.alert('', `Apagar as ${plural(registros.flatMap(tudo).length, 'foto', 'fotos')} de ${textoDia(dia)}? Não dá para desfazer.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          for (const r of registros.flatMap(tudo)) await Mapeamento.apagarRegistro(r.id);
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
          <Text style={estilos.suave}>{textoDia(dia)}{jaMapeados(registros)}{aConferir(registros)}. Toque para conferir as fotos.</Text>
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
                    <Text style={estilos.hora}>{plural(g.itens.length, 'problema', 'problemas')} em {plural(ruas, 'rua', 'ruas')}{jaMapeados(g.itens)}{aConferir(g.itens)}</Text>
                  </View>
                  <Icone nome="seguir" tamanho={20} cor={Cor.tinta} />
                </Pressable>
              </View>
            );
          })}
          <Botao
            rotulo={!fotos ? 'Escolha um bairro'
              : `Gerar ${documentos > 1 ? `${documentos} documentos` : 'documento'} com ${plural(fotos, 'foto', 'fotos')}`}
            apagado={!fotos}
            aoTocar={() => (fotos ? gerar(escolhidos) : avisar('Escolha ao menos um bairro.'))}
          />
          <Botao rotulo="Exportar fotos e correções" variante="claro" aoTocar={exportar} />
          {!!tempos && <Text style={estilos.hora}>{textoLeituras(tempos)}</Text>}
          <Botao rotulo="Apagar os registros deste dia" variante="perigo" aoTocar={apagarDia} />
        </View>
      </ScrollView>
    </View>
  );
}
