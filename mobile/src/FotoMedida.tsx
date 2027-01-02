import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Registro } from '../modules/mapeamento';
import { CONTORNOS, nomeDe, plural } from './dados';
import { Cor, estilos } from './ui';

const TEM = '#5fcf6a';
const FALTA = '#c0179b';
const LONGE = '#e1e5ee';
// abaixo de um deles, a medição sozinha já pede pintura; os mesmos números estão em Tinta.kt
const LIMITE_MEDIA = 0.65;
const LIMITE_PIOR = 0.45;

const sumiram = (n: number) => plural(n, 'listra sumiu', 'listras sumiram');
const porcento = (v: number) => `${Math.round(v * 100)}%` as const;

/** A medição de tinta da faixa; some se a pessoa trocou o tipo. */
export const medicaoDe = (r: Registro) => (r.tipo === 'faixa' ? r.tinta : null);

const ehPintura = (r: Registro) => r.tipo === 'linha' || r.tipo === 'ciclofaixa';
/** Tem contorno para mostrar; some se a pessoa trocou para um tipo que não tem ou disse que não é problema. */
const temContorno = (r: Registro) => (r.tipo === 'buraco' || r.tipo === 'rachadura' || ehPintura(r) || !!CONTORNOS[r.tipo]) && !r.tinta && !r.naoE && !!r.marca;
/** A cor do contorno de entulho, lixo, galhos, pichação e mato. Segue o tipo escolhido, mesmo que a IA tenha dito outro. */
export const corDe = (r: Registro) => (temContorno(r) ? CONTORNOS[r.tipo]?.cor : undefined);
/** Há marcação da IA para pôr por cima da foto. */
export const temMarcacao = (r: Registro) => !!medicaoDe(r) || temContorno(r);

/** Na lista: quanto resta de tinta na faixa ou, no buraco e na rachadura, que há um contorno para ver. */
export function Tinta({ registro: r }: { registro: Registro }) {
  const m = medicaoDe(r);
  if (corDe(r)) return <Text style={estilos.suave}>{CONTORNOS[r.tipo].visto}.</Text>;
  if (temContorno(r)) return <Text style={estilos.hora}>Toque na foto para ver a {ehPintura(r) ? 'pintura gasta' : 'área danificada'}.</Text>;
  if (!m) return null;
  return (
    <View style={{ gap: 5 }}>
      <Text style={estilos.forte}>Resta {porcento(m.media)} da tinta</Text>
      <View style={{ height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: FALTA }}>
        <View style={{ width: porcento(m.media), height: '100%', backgroundColor: TEM }} />
      </View>
      <Text style={estilos.hora}>{m.faltam ? sumiram(m.faltam) : `Pior listra: ${porcento(m.pior)}`}.{r.marca ? ' Toque na foto para ver.' : ''}</Text>
    </View>
  );
}

/** A foto com a marcação da IA por cima: na faixa, a tinta com os números; nos outros problemas, o contorno. */
export function FotoMedida({ registro: r }: { registro: Registro }) {
  const [com, setCom] = useState(true);
  const [proporcao, setProporcao] = useState(4 / 3);
  const m = medicaoDe(r);
  if (!temMarcacao(r)) return null;
  const cor = corDe(r);
  const legenda = cor ? [[cor, CONTORNOS[r.tipo].nome]] : m ? [[TEM, 'Tem tinta'], [FALTA, 'Falta tinta'], ...(m.longe ? [[LONGE, 'Longe demais para medir']] : [])] : [[FALTA, ehPintura(r) ? 'Pintura gasta' : 'Área danificada']];
  return (
    <View style={{ gap: 10 }}>
      {!!r.marca && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {([[true, m ? 'Com medição' : 'Com marcação'], [false, 'Só a foto']] as const).map(([v, texto]) => (
            <Pressable key={texto} accessibilityRole="button" accessibilityState={{ selected: com === v }} onPress={() => setCom(v)}
              style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 2,
                borderColor: com === v ? Cor.azul : Cor.linha, backgroundColor: com === v ? Cor.azul : Cor.branco }}>
              <Text style={[estilos.forte, { fontSize: 14, color: com === v ? Cor.branco : Cor.tinta }]}>{texto}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ width: '100%', aspectRatio: proporcao, borderRadius: 14, overflow: 'hidden', backgroundColor: Cor.ceu }}>
        <Image source={{ uri: r.foto }} accessibilityLabel={`Foto de ${nomeDe(r)}`} style={StyleSheet.absoluteFill}
          onLoad={(e) => setProporcao(e.nativeEvent.source.width / e.nativeEvent.source.height)} />
        {!!r.marca && com && <Image source={{ uri: r.marca }} tintColor={cor} style={StyleSheet.absoluteFill} />}
      </View>
      {!!r.marca && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6, opacity: com ? 1 : 0 }}>
          {legenda.map(([cor, texto]) => (
            <View key={texto} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: cor, borderWidth: cor === LONGE ? 1 : 0, borderColor: Cor.suave }} />
              <Text style={estilos.normal}>{texto}</Text>
            </View>
          ))}
        </View>
      )}
      {!m && <Text style={estilos.hora}>Marcação feita pela IA: pode passar um pouco{cor ? '' : ' do estrago'} ou deixar um pedaço de fora.</Text>}
      {m && <View style={{ flexDirection: 'row', gap: 10 }}>
        {([[m.media, 'de tinta, na média'], [m.pior, 'na pior listra']] as const).map(([v, texto]) => (
          <View key={texto} style={{ flex: 1, backgroundColor: Cor.ceu, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 }}>
            <Text style={[estilos.forte, { fontSize: 26 }]}>{porcento(v)}</Text>
            <Text style={estilos.hora}>{texto}</Text>
          </View>
        ))}
      </View>}
      {m && m.faltam > 0 && (
        <Text style={estilos.hora}>{sumiram(m.faltam)} por completo: em rosa, onde deveria haver tinta.</Text>
      )}
      {m && m.faixas > 1 && <Text style={estilos.hora}>Há mais de uma faixa gasta na foto: os números são da mais gasta.</Text>}
      {m && m.media >= LIMITE_MEDIA && m.pior >= LIMITE_PIOR && (
        <Text style={estilos.hora}>Entrou na lista pela aparência da pintura, que a IA também avalia.</Text>
      )}
    </View>
  );
}
