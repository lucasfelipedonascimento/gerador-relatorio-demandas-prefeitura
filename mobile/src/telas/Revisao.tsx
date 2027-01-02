import { Fragment, useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Mapeamento, { type Registro } from '../../modules/mapeamento';
import { BorrarArea } from '../BorrarArea';
import { FotoMedida, Tinta, corDe, temMarcacao } from '../FotoMedida';
import { Mapa } from '../Mapa';
import { IDS, ORGAOS, indicado, notaDaVia, orgaoDe, viaEmDuvida, type Orgao } from '../orgaos';
import { NAO_E, TIPOS, data, plural, acentuar, digitos, formatarCep, resolver, textoGravidade, vaiNoDocumento, juntar, separar as desjuntar, tudo, escolherLado, nomeDe, opcoesDe, type Grupo } from '../dados';
import { Botao, Caixa, Campo, Cor, Folha, FolhaDeCores, LinkDeCores, Opcoes, Selo, Voltar, avisar, estilos } from '../ui';

/** Confere as fotos de um dia em um bairro antes de gerar o documento. */
export function Revisao({ grupo, registros, rodando, mudou, voltar, gerar }: {
  grupo: Grupo;
  registros: Registro[];
  rodando: boolean;
  mudou: () => Promise<void>;
  voltar: () => void;
  gerar: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [corrigindo, setCorrigindo] = useState<Registro | null>(null);
  const [ampliada, setAmpliada] = useState<Registro | null>(null);
  const [cores, setCores] = useState(false);
  const [borrando, setBorrando] = useState<Registro | null>(null);
  // ids escolhidos para virar um problema só, na ordem do toque; null fora desse modo
  const [juntando, setJuntando] = useState<string[] | null>(null);
  const [percursos, setPercursos] = useState<[number, number][][]>([]);
  const marcados = grupo.itens.filter(vaiNoDocumento).flatMap(tudo).length;
  const documentos = new Set(grupo.itens.filter(vaiNoDocumento).map(orgaoDe)).size; // um por órgão
  const [filtro, setFiltro] = useState<Orgao | null>(null);
  // os novos primeiro; depois os já mapeados em outro dia e, no fim, os resolvidos
  const parte = (r: Registro) => (r.resolvido ? 2 : r.antes ? 1 : 0);
  const itens = [...grupo.itens].sort((a, b) => parte(a) - parte(b));
  const separar = itens.some(parte);
  const contagem = IDS.map((id) => [id, itens.filter((r) => orgaoDe(r) === id).length] as const).filter(([, n]) => n);
  const ativo = !juntando && contagem.some(([id]) => id === filtro) ? filtro : null;
  // a numeração continua a da lista inteira, que é a do mapa
  const visiveis = itens.map((r, i) => [r, i] as const).filter(([r]) => !ativo || orgaoDe(r) === ativo);
  const secao = (n: number) => `${['Novos', 'Já mapeados antes', 'Resolvidos'][n]} (${itens.filter((r) => parte(r) === n).length})`;

  // o serviço ainda usa os registros enquanto mapeia
  const livre = () => {
    if (rodando) avisar('Encerre o mapeamento para revisar.');
    return !rodando;
  };

  const escolher = (id: string) => setJuntando((j) => j && (j.includes(id) ? j.filter((x) => x !== id) : [...j, id]));

  async function confirmarJuncao() {
    const escolhidos = (juntando ?? []).flatMap((id) => itens.find((r) => r.id === id) ?? []);
    if (escolhidos.length < 2) return avisar('Escolha ao menos duas fotos.');
    if (!livre()) return;
    await juntar(escolhidos);
    setJuntando(null);
    await mudou();
  }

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

          {contagem.length > 1 && !juntando && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[[null, `Todos · ${itens.length}`] as const, ...contagem.map(([id, n]) => [id, `${ORGAOS[id].curto} · ${n}`] as const)]
                .map(([id, texto]) => (
                  <Pressable key={texto} accessibilityRole="button" accessibilityState={{ selected: ativo === id }} onPress={() => setFiltro(id)}
                    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 2,
                      borderColor: ativo === id ? Cor.azul : Cor.linha, backgroundColor: ativo === id ? Cor.azul : Cor.branco }}>
                    <Text style={[estilos.forte, { fontSize: 14, color: ativo === id ? Cor.branco : Cor.tinta }]}>{texto}</Text>
                  </Pressable>
                ))}
            </View>
          )}

          {itens.some(corDe) && <LinkDeCores aoTocar={() => setCores(true)} />}

          {visiveis.map(([r, i], k) => (
            <Fragment key={r.id}>
            {separar && (k === 0 || parte(r) !== parte(visiveis[k - 1][0])) && <Text style={estilos.subtitulo}>{secao(parte(r))}</Text>}
            <View style={[estilos.cartao, estilos.linha, { padding: 10 }]}>
              <Pressable accessibilityLabel={juntando ? 'Escolher esta foto' : 'Ampliar foto'}
                onPress={() => (juntando ? escolher(r.id) : setAmpliada(r))}>
                <Image source={{ uri: r.foto }} style={{ width: 84, height: 84, borderRadius: 12, backgroundColor: Cor.ceu }} />
                {!!corDe(r) && <Image source={{ uri: r.marca! }} tintColor={corDe(r)} style={{ position: 'absolute', width: 84, height: 84, borderRadius: 12 }} />}
              </Pressable>
              <View style={estilos.duas}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {!!corDe(r) && <View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: corDe(r) }} />}
                  <Text style={[estilos.forte, { fontSize: 17, flexShrink: 1 }]}>{i + 1}. {nomeDe(r)}</Text>
                </View>
                <Text style={estilos.suave}>
                  {r.rua ? `${r.rua}${r.numero ? `, próximo ao nº ${r.numero}` : ''}` : 'Sem endereço: toque em Corrigir'}
                </Text>
                <Tinta registro={r} />
                {r.pintura === 'conferir' && !juntando && !r.resolvido && <Pintura responder={async (pintura) => {
                  if (!livre()) return;
                  await Mapeamento.atualizarRegistro(r.id, { pintura, incluir: pintura === 'apagada' });
                  await mudou();
                }} />}
                {!!r.outroBairro && !juntando && <Divisa registro={r} escolher={async (bairro) => {
                  if (!livre()) return;
                  const n = await escolherLado(registros, r, bairro);
                  if (n) avisar(`${bairro} também em ${plural(n, 'outro problema', 'outros problemas')} deste trecho da rua.`);
                  await mudou();
                }} />}
                {viaEmDuvida(r) && !juntando ? <Via registro={r} responder={async (orgao) => {
                  if (!livre()) return;
                  await Mapeamento.atualizarRegistro(r.id, { orgao });
                  await mudou();
                }} /> : <Selo orgao={orgaoDe(r)} />}
                {!!textoGravidade(r) && <Text style={estilos.erro}>{textoGravidade(r)}</Text>}
                {r.resolvido ? <Text style={estilos.hora}>Resolvido em {data(r.resolvido)}. Fica fora do documento.</Text>
                  : !!r.antes && <Text style={estilos.hora}>Já mapeado em {data(r.antes)}.</Text>}
                {!!r.obs && <Text style={estilos.hora}>Obs.: {r.obs}</Text>}
                {TIPOS[r.tipo].experimental && !r.manual && !r.pintura && (
                  <Text style={estilos.hora}>Detecção experimental. Se não for problema, desmarque.</Text>
                )}
                {!!r.mais && (
                  <>
                    <Text style={estilos.hora}>Mesmo problema em {tudo(r).length} fotos:</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {r.mais.map((m) => (
                        <Pressable key={m.id} accessibilityLabel="Ampliar foto" onPress={() => setAmpliada(m)}>
                          <Image source={{ uri: m.foto }} style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: Cor.ceu }} />
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}
                {!juntando && <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                  {opcoesDe(r).length > 0 && (
                    <Pressable accessibilityRole="button" onPress={() => setAmpliada(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                      <Text style={[estilos.forte, { color: Cor.azul }]}>Ver foto</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" onPress={() => livre() && setCorrigindo(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <Text style={[estilos.forte, { color: Cor.azul }]}>Corrigir</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => livre() && setBorrando(r)} style={{ minHeight: 40, justifyContent: 'center' }}>
                    <Text style={[estilos.forte, { color: Cor.azul }]}>Borrar área</Text>
                  </Pressable>
                  {itens.length > 1 && (
                    <Pressable accessibilityRole="button" onPress={() => livre() && setJuntando([r.id])} style={{ minHeight: 40, justifyContent: 'center' }}>
                      <Text style={[estilos.forte, { color: Cor.azul }]}>Juntar</Text>
                    </Pressable>
                  )}
                  {!!r.mais && (
                    <Pressable accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}
                      onPress={async () => {
                        if (!livre()) return;
                        await desjuntar(r);
                        await mudou();
                      }}>
                      <Text style={[estilos.forte, { color: Cor.azul }]}>Separar</Text>
                    </Pressable>
                  )}
                </View>}
              </View>
              {juntando && (
                <Caixa rotulo={`Juntar ${nomeDe(r)}`} marcada={juntando.includes(r.id)} aoMudar={() => escolher(r.id)} />
              )}
              {!juntando && !r.resolvido && r.pintura !== 'conferir' && <Caixa
                rotulo={`Incluir ${nomeDe(r)} no documento`}
                marcada={r.incluir}
                aoMudar={async (v) => {
                  if (!livre()) return;
                  await Mapeamento.atualizarRegistro(r.id, {
                    incluir: v,
                    ...(v && r.pintura === 'boa' ? { pintura: 'apagada' } : {}), // marcou de novo: está apagada, sim
                    ...(v && r.naoE ? { naoE: '' } : {}), // marcou de novo: é problema, sim
                  });
                  await mudou();
                }}
              />}
            </View>
            </Fragment>
          ))}

          {!juntando && <Botao
            rotulo={!marcados ? 'Marque um problema'
              : `Gerar ${documentos > 1 ? `${documentos} documentos` : 'documento'} com ${plural(marcados, 'foto', 'fotos')}`}
            apagado={!marcados}
            aoTocar={() => (marcados ? gerar() : avisar('Marque ao menos um problema.'))}
          />}
        </View>
      </ScrollView>

      {juntando && (
        <View style={[estilos.corpo, { paddingBottom: bottom + 12 }]}>
          <Text style={estilos.suave}>Toque nas outras fotos do mesmo problema. Valem o tipo e o endereço da primeira.</Text>
          <Botao rotulo={`Juntar ${plural(juntando.length, 'foto escolhida', 'fotos escolhidas')}`} apagado={juntando.length < 2} aoTocar={confirmarJuncao} />
          <Botao rotulo="Cancelar" variante="claro" aoTocar={() => setJuntando(null)} />
        </View>
      )}

      <FolhaDeCores aberta={cores} fechar={() => setCores(false)} />
      <Folha aberta={!!corrigindo} fechar={() => setCorrigindo(null)}>
        {corrigindo && <Correcao registro={corrigindo} registros={registros} mudou={mudou} fechar={() => setCorrigindo(null)} />}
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
        {ampliada && (temMarcacao(ampliada) || opcoesDe(ampliada).length > 0) && <Text style={estilos.subtitulo}>{nomeDe(ampliada)}</Text>}
        {ampliada && (temMarcacao(ampliada)
          ? <FotoMedida registro={ampliada} />
          : <Image source={{ uri: ampliada.foto }} style={{ width: '100%', height: 460 }} resizeMode="contain" />)}
        <Botao rotulo="Borrar área" variante="texto" aoTocar={() => {
          if (!livre()) return;
          setBorrando(ampliada);
          setAmpliada(null);
        }} />
        {ampliada && <Escolha key={ampliada.id} registro={ampliada} fechar={() => setAmpliada(null)} salvar={async (valor) => {
          if (!livre()) return;
          await Mapeamento.atualizarRegistro(ampliada.id, NAO_E[valor] ? { naoE: valor, incluir: false } : { tipo: valor, naoE: '', incluir: true });
          setAmpliada(null);
          await mudou();
        }} />}
      </Folha>
    </View>
  );
}

/** A IA errou? A pessoa troca o tipo do problema, ou diz que não é nenhum, sem passar por Corrigir. */
function Escolha({ registro: r, fechar, salvar }: { registro: Registro; fechar: () => void; salvar: (valor: string) => Promise<void> }) {
  const atual = r.naoE || r.tipo;
  const [escolha, setEscolha] = useState(atual);
  const opcoes = opcoesDe(r);
  const mudou = escolha !== atual;
  const vai = mudou ? !NAO_E[escolha] && !r.resolvido : vaiNoDocumento(r);
  return (
    <>
      {opcoes.length > 0 && (
        <>
          <Text style={estilos.forte}>A IA errou? Escolha o certo</Text>
          <Opcoes opcoes={opcoes} valor={escolha} aoEscolher={setEscolha} />
          <Text style={estilos.hora}>
            Esta foto {vai ? '' : 'não '}vai para o documento.{escolha === 'material' ? ' Areia, brita e tijolo de obra não são descarte.' : ''}
          </Text>
        </>
      )}
      <Botao rotulo={mudou ? 'Salvar' : 'Fechar'} variante={mudou ? 'azul' : 'claro'} aoTocar={() => (mudou ? salvar(escolha) : fechar())} />
    </>
  );
}

/** A rua divide dois bairros e o GPS não deu certeza do lado: a pessoa escolhe. */
function Divisa({ registro: r, escolher }: { registro: Registro; escolher: (bairro: string) => void }) {
  return (
    <View style={{ backgroundColor: Cor.ceu, borderRadius: 12, padding: 10, gap: 8 }}>
      <Text style={estilos.normal}>O GPS não deu certeza do lado da rua. Qual é o bairro?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[r.bairro, r.outroBairro].map((bairro) => (
          <Pressable key={bairro} accessibilityRole="button" accessibilityLabel={`O bairro é ${bairro}`} onPress={() => escolher(bairro)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 2, borderColor: Cor.azul, backgroundColor: Cor.branco }}>
            <Text style={[estilos.forte, { fontSize: 14, color: Cor.azul }]}>{bairro}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** O ponto fica junto de uma rodovia e a direção não deu certeza da via: a pessoa escolhe. */
function Via({ registro: r, responder }: { registro: Registro; responder: (orgao: Orgao) => void }) {
  const { orgao, rodovia } = indicado(r);
  return (
    <View style={{ backgroundColor: Cor.ceu, borderRadius: 12, padding: 10, gap: 8 }}>
      <Text style={estilos.normal}>O GPS não deu certeza da via. Onde está o problema?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([['mun', r.rua || 'Rua da cidade'], [orgao, rodovia?.r]] as const).map(([id, texto]) => (
          <Pressable key={id} accessibilityRole="button" onPress={() => responder(id)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 2, borderColor: Cor.azul, backgroundColor: Cor.branco }}>
            <Text style={[estilos.forte, { fontSize: 14, color: Cor.azul }]}>{texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A IA achou uma lombada: só vira solicitação se a pessoa disser que a pintura está apagada. */
function Pintura({ responder }: { responder: (pintura: 'apagada' | 'boa') => void }) {
  return (
    <View style={{ backgroundColor: Cor.ceu, borderRadius: 12, padding: 10, gap: 8 }}>
      <Text style={estilos.normal}>A pintura desta lombada está apagada?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {([['apagada', 'Sim, apagada'], ['boa', 'Não, está boa']] as const).map(([pintura, texto]) => (
          <Pressable key={pintura} accessibilityRole="button" onPress={() => responder(pintura)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 2, borderColor: Cor.azul, backgroundColor: Cor.branco }}>
            <Text style={[estilos.forte, { fontSize: 14, color: Cor.azul }]}>{texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Correcao({ registro, registros, mudou, fechar }: {
  registro: Registro;
  registros: Registro[];
  mudou: () => Promise<void>;
  fechar: () => void;
}) {
  const [urgente, setUrgente] = useState(registro.urgente);
  const [escola, setEscola] = useState(registro.escola);
  const [tipo, setTipo] = useState(registro.tipo);
  const [rua, setRua] = useState(registro.rua);
  const [numero, setNumero] = useState(registro.numero ? String(registro.numero) : '');
  const [cep, setCep] = useState(formatarCep(registro.cep));
  const [bairro, setBairro] = useState(registro.bairro);
  const [obs, setObs] = useState(registro.obs);
  const [orgao, setOrgao] = useState(orgaoDe(registro));
  const gps = indicado(registro);
  const nota = notaDaVia(gps);

  async function salvar() {
    const agora = indicado({ ...registro, rua: rua.trim() });
    await Mapeamento.atualizarRegistro(registro.id, {
      tipo,
      // não era lombada: a pergunta sobre a pintura perde o sentido
      ...(tipo !== registro.tipo && registro.pintura ? { pintura: '', incluir: registro.incluir || registro.pintura !== 'apagada' } : {}),
      ...(tipo !== registro.tipo && registro.naoE ? { naoE: '', incluir: true } : {}),
      rua: rua.trim(),
      numero: Number(digitos(numero)) || 0,
      cep: digitos(cep),
      bairro: bairro.trim(),
      obs: obs.trim(),
      urgente,
      escola,
      // só guarda a escolha quando ela contraria o GPS; na dúvida, quem não mexeu no destino ainda vê a pergunta
      orgao: orgao === agora.orgao && !(agora.duvida && registro.orgao) ? '' : orgao,
      outroBairro: '', // quem salvou a correção já conferiu o bairro
    });
    fechar();
    await mudou();
  }

  async function marcarResolvido() {
    fechar();
    await resolver(registros, registro, registro.resolvido ? 0 : Date.now());
    await mudou();
  }

  function apagar() {
    Alert.alert('', registro.mais ? `Apagar este problema e as ${tudo(registro).length} fotos?` : 'Apagar este registro e a foto?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          fechar();
          for (const r of tudo(registro)) await Mapeamento.apagarRegistro(r.id);
          await mudou();
        },
      },
    ]);
  }

  return (
    <>
      <Text style={estilos.subtitulo}>Corrigir</Text>
      {temMarcacao(registro) && <FotoMedida registro={registro} />}
      <Opcoes opcoes={Object.entries(TIPOS).map(([k, v]) => [k, v.curto])} valor={tipo} aoEscolher={setTipo} />
      <Campo rotulo="Rua" value={rua} onChangeText={setRua} maxLength={120} />
      <Campo rotulo="Número próximo" value={numero} onChangeText={setNumero} keyboardType="number-pad" maxLength={6} />
      <Campo rotulo="CEP" value={cep} onChangeText={(v) => setCep(formatarCep(v))} keyboardType="number-pad" maxLength={9} />
      <Campo rotulo="Bairro" value={bairro} onChangeText={setBairro} maxLength={100} />
      <Campo rotulo="Observação (opcional)" value={obs} onChangeText={setObs} maxLength={120} />
      <Text style={estilos.forte}>Para quem vai</Text>
      {IDS.map((id) => (
        <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: orgao === id }} onPress={() => setOrgao(id)}
          style={[estilos.linha, { minHeight: 60, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 2,
            borderColor: orgao === id ? Cor.azul : Cor.linha, backgroundColor: orgao === id ? Cor.ceu : Cor.branco }]}>
          <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: orgao === id ? 7 : 2, borderColor: orgao === id ? Cor.azul : Cor.suave, backgroundColor: Cor.branco }} />
          <View style={estilos.duas}>
            <Text style={estilos.forte}>{ORGAOS[id].curto}</Text>
            <Text style={estilos.hora}>{ORGAOS[id].detalhe}</Text>
          </View>
          {!!gps.rodovia && !gps.duvida && id === gps.orgao && (
            <Text style={[estilos.forte, { fontSize: 12, color: Cor.branco, backgroundColor: Cor.tinta, borderRadius: 6, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 1 }]}>Sugerido</Text>
          )}
        </Pressable>
      ))}
      {!!nota && (
        <Text style={[estilos.normal, { backgroundColor: Cor.ceu, padding: 12, borderRadius: 14 }]}>
          {nota}
        </Text>
      )}
      {([['É urgente', urgente, setUrgente], ['Perto de escola ou hospital', escola, setEscola]] as const).map(([rotulo, valor, mudar]) => (
        <View key={rotulo} style={estilos.linha}>
          <Caixa rotulo={rotulo} marcada={valor} aoMudar={mudar} />
          <Text style={[estilos.normal, { flex: 1 }]}>{rotulo}</Text>
        </View>
      ))}
      {registro.lat !== null && (
        <Botao rotulo="Ver no Google Maps" variante="texto"
          aoTocar={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${registro.lat},${registro.lon}`)} />
      )}
      <Botao rotulo="Salvar" aoTocar={salvar} />
      <Botao rotulo={registro.resolvido ? 'Reabrir: não foi resolvido' : 'Marcar como resolvido'} variante="claro" aoTocar={marcarResolvido} />
      <Botao rotulo="Apagar este registro" variante="perigo" aoTocar={apagar} />
    </>
  );
}
