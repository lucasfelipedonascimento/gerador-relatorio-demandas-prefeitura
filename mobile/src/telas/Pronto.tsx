import { StatusBar } from 'expo-status-bar';
import * as Sharing from 'expo-sharing';
import { Image, Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { plural } from '../dados';
import { DOCX, salvarEmPasta, type Documento } from '../documento';
import { ORGAOS } from '../orgaos';
import { Botao, Cor, Letra, Selo, Voltar, avisar, estilos } from '../ui';

export function Pronto({ documentos, voltar }: { documentos: Documento[]; voltar: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const compartilhar = (uri: string, mimeType: string) =>
    Sharing.shareAsync(uri, { mimeType }).catch(() => avisar('Não foi possível compartilhar.'));
  const { previa } = documentos[0];
  const linhas = previa.demanda.split('\n').filter(Boolean);
  const papel = { fontFamily: Letra.normal, fontSize: 12, lineHeight: 17, color: Cor.tinta };

  return (
    <ScrollView style={{ backgroundColor: Cor.azul }} contentContainerStyle={{ flexGrow: 1 }}>
      <StatusBar style="light" />
      <View style={{ height: 440, overflow: 'hidden', alignItems: 'center', paddingTop: top }}>
        <Svg width={352} height={352} style={{ position: 'absolute', bottom: -176 }}>
          <Circle cx={176} cy={176} r={176} fill={Cor.sol} />
        </Svg>
        <View style={{ alignSelf: 'flex-start', marginLeft: 8, backgroundColor: Cor.branco, borderRadius: 14 }}>
          <Voltar aoTocar={voltar} />
        </View>
        <Text style={[estilos.titulo, { color: Cor.branco, fontSize: 34, textAlign: 'center', marginHorizontal: 20, marginBottom: 16 }]}>
          {documentos.length > 1 ? `${documentos.length} documentos prontos` : 'Documento pronto'}
        </Text>
        <View style={{ width: 262, height: 372, overflow: 'hidden', backgroundColor: Cor.branco, padding: 20, gap: 4, borderTopLeftRadius: 6, borderTopRightRadius: 6, elevation: 10 }}>
          <Text style={papel}><Text style={{ fontFamily: Letra.forte }}>Solicitante: </Text>{previa.solicitante}</Text>
          <Text style={papel}><Text style={{ fontFamily: Letra.forte }}>Nome: </Text>{previa.nome}</Text>
          <Text style={papel} numberOfLines={3}><Text style={{ fontFamily: Letra.forte }}>Demanda: </Text>{linhas[0]}</Text>
          {linhas.slice(1, 3).map((l, i) => <Text key={i} style={papel} numberOfLines={1}>{l}</Text>)}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {previa.fotos.map((f) => <Image key={f} source={{ uri: f }} style={{ flex: 1, aspectRatio: 1, borderRadius: 8 }} />)}
          </View>
        </View>
      </View>
      <View style={[estilos.corpo, { flexGrow: 1, backgroundColor: Cor.fundo, borderTopLeftRadius: 26, borderTopRightRadius: 26, marginTop: -26, paddingTop: 24, paddingBottom: bottom + 24 }]}>
        <Text style={[estilos.suave, { textAlign: 'center' }]}>Salve ou envie agora: o servidor não guarda cópia.</Text>
        {documentos.map((d, i) => {
          const org = ORGAOS[d.orgao];
          // o que distingue dois documentos do mesmo órgão são as ruas
          const ruas = d.titulo.replace(/^\d+\. /, '').replace(`${org.curto}: `, '');
          return (
            <View key={i} style={[estilos.cartao, { gap: 8, padding: 14 }]}>
              <View style={[estilos.linha, { justifyContent: 'space-between' }]}>
                <Selo orgao={d.orgao} />
                {!!d.total && <Text style={estilos.hora}>{plural(d.total, 'problema', 'problemas')}</Text>}
              </View>
              <Text style={estilos.forte}>{org.para}</Text>
              {documentos.length > 1 && !!ruas && ruas !== org.curto && ruas !== 'Solicitação' && <Text style={estilos.hora}>{ruas}</Text>}
              <Text style={estilos.hora}>
                Como enviar: {org.url
                  ? <Text style={{ color: Cor.azul, textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => Linking.openURL(org.url!)}>{org.canal}</Text>
                  : org.canal}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Botao rotulo="Word" variante="claro" estilo={{ flex: 1 }} aoTocar={() => compartilhar(d.docx.uri, DOCX)} />
                <Botao rotulo="PDF" estilo={{ flex: 1 }} aoTocar={() => compartilhar(d.pdf.uri, 'application/pdf')} />
              </View>
              <Botao rotulo="Salvar em uma pasta" variante="texto"
                aoTocar={() => salvarEmPasta(d).then(() => avisar('PDF e Word salvos.'), () => avisar('Nada foi salvo.'))} />
            </View>
          );
        })}
        <Botao rotulo="Voltar ao início" variante="texto" aoTocar={voltar} />
      </View>
    </ScrollView>
  );
}
