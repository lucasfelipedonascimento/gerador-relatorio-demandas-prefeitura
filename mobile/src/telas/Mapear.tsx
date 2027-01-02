import { Fragment, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { Visor, type Estado } from '../../modules/mapeamento';
import { CONTORNOS, TIPOS, formatarCep, plural } from '../dados';
import { Botao, Cor, Folha, FolhaDeCores, Letra, LinkDeCores, Voltar, estilos } from '../ui';

type Destaque = Estado['destaques'][number];

/** O contorno colorido ou os quatro cantos amarelos em volta de cada problema (a câmera cobre a tela, então é cortada). */
function Molduras({ destaque, linha }: { destaque: Destaque; linha: number }) {
  const { width: L, height: A } = useWindowDimensions();
  const nome = TIPOS[destaque.tipo]?.visto ?? TIPOS[destaque.tipo]?.curto;
  // sem lugar definido na foto: as etiquetas ficam uma embaixo da outra, no meio
  if (!destaque.caixas.length) return <Text style={[s.etiqueta, { alignSelf: 'center', top: A * 0.45 + linha * 44 }]}>{nome}</Text>;

  const escala = Math.max(L / destaque.proporcao, A);
  const largura = escala * destaque.proporcao;
  const canto = (lados: ViewStyle) => <View style={[s.canto, lados]} />;

  if (destaque.marca && CONTORNOS[destaque.tipo]) { // um nome só, na mancha maior
    const [x, y, w] = destaque.caixas[0];
    return (
      <>
        <Image source={{ uri: destaque.marca }} fadeDuration={0}
          style={{ position: 'absolute', left: (L - largura) / 2, top: (A - escala) / 2, width: largura, height: escala }} />
        <Text style={[s.etiqueta, { backgroundColor: CONTORNOS[destaque.tipo].cor,
          left: Math.max(8, Math.min(L - 130, (L - largura) / 2 + (x + w / 2) * largura - 50)),
          top: Math.max(8, Math.min(A - 44, (A - escala) / 2 + y * escala + 12)) }]}>{nome}</Text>
      </>
    );
  }

  return destaque.caixas.map(([x, y, w, h], i) => {
    const esquerda = (L - largura) / 2 + x * largura;
    const alto = (A - escala) / 2 + y * escala;
    return (
      <Fragment key={i}>
        <View style={{ position: 'absolute', left: esquerda, top: alto, width: w * largura, height: h * escala }}>
          {canto({ left: 0, top: 0, borderLeftWidth: 5, borderTopWidth: 5, borderTopLeftRadius: 12 })}
          {canto({ right: 0, top: 0, borderRightWidth: 5, borderTopWidth: 5, borderTopRightRadius: 12 })}
          {canto({ left: 0, bottom: 0, borderLeftWidth: 5, borderBottomWidth: 5, borderBottomLeftRadius: 12 })}
          {canto({ right: 0, bottom: 0, borderRightWidth: 5, borderBottomWidth: 5, borderBottomRightRadius: 12 })}
        </View>
        <Text style={[s.etiqueta, { left: Math.max(8, Math.min(L - 130, esquerda)), top: Math.max(8, alto - 44) }]}>{nome}</Text>
      </Fragment>
    );
  });
}

export function Mapear({ estado, voltar, encerrar }: { estado: Estado | null; voltar: () => void; encerrar: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const [marcando, setMarcando] = useState(false);
  const [cores, setCores] = useState(false);
  const n = estado?.problemas ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: Cor.tinta }}>
      <Visor style={StyleSheet.absoluteFill} />
      {estado?.destaques.map((d) => (
        <Molduras key={d.tipo} destaque={d} linha={estado.destaques.filter((x) => !x.caixas.length).indexOf(d)} />
      ))}
      {estado?.pausado && (
        <View style={[StyleSheet.absoluteFill, s.pausado]}>
          <Text style={[estilos.subtitulo, { color: Cor.branco }]}>Mapeamento pausado</Text>
          <Text style={[estilos.normal, { color: Cor.branco, textAlign: 'center' }]}>
            A câmera está livre. O caminho e os registros continuam guardados.
          </Text>
        </View>
      )}

      <View style={[s.placa, { marginTop: top + 12 }]}>
        <View style={s.placaDentro}>
          <Text style={s.rua}>{estado?.rua ?? (estado?.gpsBom ? 'Fora da área coberta' : 'Procurando sua localização…')}</Text>
          <Text style={s.local}>
            {estado?.bairro ? `${estado.bairro}   CEP ${formatarCep(estado.cep ?? '')}` : 'Os endereços são só de João Pessoa.'}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', marginLeft: 16, marginTop: 10 }}>
        <View style={s.redondo}><Voltar aoTocar={voltar} /></View>
      </View>

      <View style={[s.painel, { paddingBottom: bottom + 16 }]}>
        <View style={[estilos.linha, { gap: 12 }]}>
          <Text style={s.total}>{n}</Text>
          <View style={estilos.duas}>
            <Text style={estilos.forte}>{plural(n, 'problema hoje', 'problemas hoje').replace(/^\d+ /, '')}</Text>
            <Text style={estilos.suave}>{estado?.situacao ?? 'Abrindo a câmera…'}</Text>
          </View>
        </View>
        <LinkDeCores aoTocar={() => setCores(true)} />
        <View style={s.dupla}>
          <Botao rotulo="Marcar" icone="mais" variante="claro" apagado={estado?.pausado} estilo={{ flex: 1 }} aoTocar={() => !estado?.pausado && setMarcando(true)} />
          <Botao rotulo={estado?.pausado ? 'Retomar' : 'Pausar'} variante="claro" estilo={{ flex: 1 }}
            aoTocar={() => Mapeamento.pausar(!estado?.pausado)} />
        </View>
        <Botao rotulo="Encerrar" aoTocar={encerrar} />
      </View>

      <FolhaDeCores aberta={cores} fechar={() => setCores(false)} />
      <Folha aberta={marcando} fechar={() => setMarcando(false)}>
        <Text style={estilos.subtitulo}>O que você viu?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {Object.entries(TIPOS).map(([tipo, t]) => (
            <Botao key={tipo} rotulo={t.curto} variante="claro" estilo={{ width: '48%', flexGrow: 1 }}
              aoTocar={() => {
                Mapeamento.marcar(tipo);
                setMarcando(false);
              }} />
          ))}
        </View>
        <Botao rotulo="Cancelar" variante="texto" aoTocar={() => setMarcando(false)} />
      </Folha>
    </View>
  );
}

const s = StyleSheet.create({
  placa: { marginHorizontal: 16, backgroundColor: Cor.azul, borderRadius: 14, padding: 5, elevation: 6 },
  placaDentro: { borderWidth: 2, borderColor: Cor.branco, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11 },
  rua: { fontFamily: Letra.titulo, fontSize: 26, lineHeight: 30, color: Cor.branco },
  local: { fontFamily: Letra.media, fontSize: 15, color: Cor.branco, marginTop: 4 },
  pausado: { backgroundColor: Cor.tinta, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  redondo: { backgroundColor: Cor.branco, borderRadius: 14 },
  painel: {
    position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: Cor.branco,
    borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, gap: 12,
  },
  total: { fontFamily: Letra.titulo, fontSize: 46, color: Cor.azul },
  dupla: { flexDirection: 'row', gap: 12 },
  canto: { position: 'absolute', width: 26, height: 26, borderColor: Cor.sol },
  etiqueta: {
    position: 'absolute', backgroundColor: Cor.sol, color: Cor.tinta, fontFamily: Letra.semi,
    fontSize: 17, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10,
  },
});
