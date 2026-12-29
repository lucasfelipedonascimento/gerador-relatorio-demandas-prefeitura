import { Fragment, useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { type Registro } from '../../modules/mapeamento';
import { BorrarArea } from '../BorrarArea';
import { Mapa } from '../Mapa';
import { TIPOS, data, plural, acentuar, digitos, formatarCep, type Grupo } from '../dados';
import { Botao, Caixa, Campo, Cor, Folha, Opcoes, Voltar, avisar, estilos } from '../ui';

/** Confere as fotos de um dia em um bairro antes de gerar o documento. */
export function Revisao({ grupo, rodando, mudou, voltar, gerar }: {
  grupo: Grupo;
  rodando: boolean;
  mudou: () => Promise<void>;
  voltar: () => void;
  gerar: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [corrigindo, setCorrigindo] = useState<Registro | null>(null);
  const [ampliada, setAmpliada] = useState<string | null>(null);
  const [borrando, setBorrando] = useState<Registro | null>(null);
  const [percursos, setPercursos] = useState<[number, number][][]>([]);
  const marcados = grupo.itens.filter((r) => r.incluir).length;
  // os novos primeiro; os já mapeados em outro dia vão para o fim
  const itens = [...grupo.itens].sort((a, b) => Number(!!a.antes) - Number(!!b.antes));
  const antigos = itens.filter((r) => r.antes).length;

  // o serviço ainda usa os registros enquanto mapeia
  const livre = () => {
    if (rodando) avisar('Encerre o mapeamento para revisar.');
    return !rodando;
  };

  useEffect(() => {
    Mapeamento.percurso(grupo.dia).then(setPercursos).catch(console.warn);
  }, [grupo.dia]);

  // completa os acentos dos nomes de rua quando há internet
  useEffect(() => {
    if (rodando) return;
    let vivo = true;
    (async () => {
      let algum = false;
      for (const r of grupo.itens) {
        const nomes = await acentuar(r);
        if (!vivo) return;
        if (nomes) {
          await Mapeamento.atualizarRegistro(r.id, nomes);
          algum = true;
        }
      }
      if (algum) await mudou();
    })().catch(console.warn);
    return () => {
      vivo = false;
    };
  }, [grupo.chave, rodando]);

  async function mover(id: string, lat: number, lon: number) {
    if (!livre()) return;
    const e = await Mapeamento.enderecoEm(lat, lon);
    await Mapeamento.atualizarRegistro(id, { lat, lon, ...e });
    await mudou();
    avisar(e ? `Agora em ${e.rua}` : 'Sem endereço nesse ponto. Use Corrigir.');
  }

  return (
    <View style={{ flex: 1 }}>
      <Voltar aoTocar={voltar} flutua />
      <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <Mapa
          percursos={percursos}
          mover={mover}
          pontos={itens.map((r, i) => ({ r, i })).filter(({ r }) => r.lat !== null && r.lon !== null)
            .map(({ r, i }) => ({ id: r.id, lat: r.lat!, lon: r.lon!, rotulo: String(i + 1), arrastavel: true }))}
        />
        <View style={estilos.corpo}>
          <Text style={estilos.titulo}>{grupo.bairro}</Text>
          <Text style={estilos.suave}>Desmarque o que não for problema. Toque na foto para ampliar.</Text>

          {itens.map((r, i) => (
            <Fragment key={r.id}>
            {!!antigos && i === 0 && antigos < itens.length && <Text style={estilos.subtitulo}>Novos ({itens.length - antigos})</Text>}
            {!!antigos && i === itens.length - antigos && <Text style={estilos.subtitulo}>Já mapeados antes ({antigos})</Text>}
            <View style={[estilos.cartao, estilos.linha, { padding: 10 }]}>
              <Pressable accessibilityLabel="Ampliar foto" onPress={() => setAmpliada(r.foto)}>
                <Image source={{ uri: r.foto }} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: Cor.ceu }} />
              </Pressable>
              <View style={estilos.duas}>
                <Text style={[estilos.forte, { fontSize: 17 }]}>{i + 1}. {TIPOS[r.tipo].nome}</Text>
                <Text style={estilos.suave}>
                  {r.rua ? `${r.rua}${r.numero ? `, próximo ao nº ${r.numero}` : ''}` : 'Sem endereço: toque em Corrigir'}
                </Text>
                {!!r.antes && <Text style={estilos.hora}>Já mapeado em {data(r.antes)}.</Text>}
                {!!r.obs && <Text style={estilos.hora}>Obs.: {r.obs}</Text>}
                {TIPOS[r.tipo].experimental && !r.manual && (
                  <Text style={estilos.hora}>Detecção experimental. Se não for problema, desmarque.</Text>
                )}
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <Pressable accessibilityRole="button" onPress={() => livre() && setCorrigindo(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <Text style={[estilos.forte, { color: Cor.azul }]}>Corrigir</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => livre() && setBorrando(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <Text style={[estilos.forte, { color: Cor.azul }]}>Borrar área</Text>
                  </Pressable>
                </View>
              </View>
              <Caixa
                rotulo={`Incluir ${TIPOS[r.tipo].nome} no documento`}
                marcada={r.incluir}
                aoMudar={async (v) => {
                  if (!livre()) return;
                  await Mapeamento.atualizarRegistro(r.id, { incluir: v });
                  await mudou();
                }}
              />
            </View>
            </Fragment>
          ))}

          <Botao
            rotulo={marcados ? `Gerar documento com ${plural(marcados, 'foto', 'fotos')}` : 'Marque um problema'}
            apagado={!marcados}
            aoTocar={() => (marcados ? gerar() : avisar('Marque ao menos um problema.'))}
          />
        </View>
      </ScrollView>

      <Folha aberta={!!corrigindo} fechar={() => setCorrigindo(null)}>
        {corrigindo && <Correcao registro={corrigindo} mudou={mudou} fechar={() => setCorrigindo(null)} />}
      </Folha>
      {borrando && (
        <BorrarArea
          foto={borrando.foto}
          fechar={() => setBorrando(null)}
          aplicar={async (areas) => {
            await Mapeamento.borrarAreas(borrando.id, areas);
            await mudou();
          }}
        />
      )}
      <Folha aberta={!!ampliada} fechar={() => setAmpliada(null)}>
        {ampliada && <Image source={{ uri: ampliada }} style={{ width: '100%', height: 460 }} resizeMode="contain" />}
        <Botao rotulo="Fechar" variante="claro" aoTocar={() => setAmpliada(null)} />
      </Folha>
    </View>
  );
}

function Correcao({ registro, mudou, fechar }: { registro: Registro; mudou: () => Promise<void>; fechar: () => void }) {
  const [tipo, setTipo] = useState(registro.tipo);
  const [rua, setRua] = useState(registro.rua);
  const [numero, setNumero] = useState(registro.numero ? String(registro.numero) : '');
  const [cep, setCep] = useState(formatarCep(registro.cep));
  const [bairro, setBairro] = useState(registro.bairro);
  const [obs, setObs] = useState(registro.obs);

  async function salvar() {
    await Mapeamento.atualizarRegistro(registro.id, {
      tipo,
      rua: rua.trim(),
      numero: Number(digitos(numero)) || 0,
      cep: digitos(cep),
      bairro: bairro.trim(),
      obs: obs.trim(),
    });
    fechar();
    await mudou();
  }

  function apagar() {
    Alert.alert('', 'Apagar este registro e a foto?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          fechar();
          await Mapeamento.apagarRegistro(registro.id);
          await mudou();
        },
      },
    ]);
  }

  return (
    <>
      <Text style={estilos.subtitulo}>Corrigir</Text>
      <Opcoes opcoes={Object.entries(TIPOS).map(([k, v]) => [k, v.curto])} valor={tipo} aoEscolher={setTipo} />
      <Campo rotulo="Rua" value={rua} onChangeText={setRua} maxLength={120} />
      <Campo rotulo="Número próximo" value={numero} onChangeText={setNumero} keyboardType="number-pad" maxLength={6} />
      <Campo rotulo="CEP" value={cep} onChangeText={(v) => setCep(formatarCep(v))} keyboardType="number-pad" maxLength={9} />
      <Campo rotulo="Bairro" value={bairro} onChangeText={setBairro} maxLength={100} />
      <Campo rotulo="Observação (opcional)" value={obs} onChangeText={setObs} maxLength={120} />
      {registro.lat !== null && (
        <Botao rotulo="Ver no Google Maps" variante="texto"
          aoTocar={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${registro.lat},${registro.lon}`)} />
      )}
      <Botao rotulo="Salvar" aoTocar={salvar} />
      <Botao rotulo="Apagar este registro" variante="perigo" aoTocar={apagar} />
    </>
  );
}
