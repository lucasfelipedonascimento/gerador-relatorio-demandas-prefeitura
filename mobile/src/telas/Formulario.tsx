import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MAX_FOTOS, consultarCep, digitos, duplasDeRuas, formatarCep, porRua, textoDemanda, vaiNoDocumento, type Grupo } from '../dados';
import { guardarSolicitacao } from '../historico';
import { IDS, ORGAOS, orgaoDe, type Orgao } from '../orgaos';
import { gerarDocumento, lembrados, lembrar, semRostos, type Conteudo, type Documento, type Solicitante } from '../documento';
import { Botao, Caixa, Campo, Cor, Folha, Opcoes, Topo, estilos } from '../ui';

const ABERTURA = 'Solicito providências para os problemas abaixo, registrados por fotografia.';
const REGIOES: [string, string][] = Array.from({ length: 14 }, (_, i) => [`${i + 1}ª Região`, `${i + 1}ª`]);
const VAZIO: Solicitante = {
  solicitante: 'cidadao', regiao: '', nome: '', cpf: '', telefone: '', cep: '', endereco: '', bairro: '',
};
// o que foi digitado, para não perder ao voltar de tela
let rascunho: Solicitante | null = null;

const maskCpf = (v: string) =>
  digitos(v).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');

function maskTel(v: string) {
  const d = digitos(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  const corte = d.length <= 10 ? 6 : 7;
  return `(${d.slice(0, 2)}) ${d.slice(2, corte)}-${d.slice(corte)}`;
}

function cpfValido(c: string) {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  return [9, 10].every((n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i);
    return ((s * 10) % 11) % 10 === Number(c[n]);
  });
}

const marcados = (grupos: Grupo[]) =>
  [...grupos].sort((a, b) => a.bairro.localeCompare(b.bairro)).flatMap((g) => g.itens.filter(vaiNoDocumento));

/** Um documento por órgão, com tudo dele ou dividido em até 2 ruas próximas. O mapeamento não tem limite de 10 fotos. */
function emDocumentos(grupos: Grupo[], separados: boolean) {
  const todos = marcados(grupos);
  const porOrgao = IDS.map((orgao) => [orgao, todos.filter((r) => orgaoDe(r) === orgao)] as const).filter(([, i]) => i.length);
  const partes = porOrgao.flatMap(([orgao, itens]) => {
    // mesma rua junta, no texto e nas fotos
    const docs = separados
      ? duplasDeRuas(itens).map((ruas) => ({ ruas: ruas.map((r) => r[0].rua || 'Sem rua identificada').join(' e '), itens: ruas.flat() }))
      : [{ ruas: '', itens: porRua(itens).flat() }];
    return docs.map((d) => ({
      orgao, itens: d.itens,
      nome: [porOrgao.length > 1 && ORGAOS[orgao].curto, docs.length > 1 && d.ruas].filter(Boolean).join(': '),
    }));
  });
  return partes.map((p, i) => ({ orgao: p.orgao, itens: p.itens, titulo: partes.length > 1 ? `${i + 1}. ${p.nome}` : 'Solicitação' }));
}

/** `grupos` vazio é o preenchimento sem mapear: texto e fotos da galeria. */
export function Formulario({ grupos, aberturaInicial, voltar, pronto }: {
  grupos: Grupo[] | null;
  aberturaInicial?: string;
  voltar: () => void;
  pronto: (documentos: Documento[]) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [guardado] = useState(lembrados);
  const [quem, setQuem] = useState<Solicitante>(rascunho ?? guardado ?? VAZIO);
  const [lembrarDados, setLembrarDados] = useState(!!guardado);
  const [abertura, setAbertura] = useState(aberturaInicial ?? ABERTURA);
  const [demanda, setDemanda] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [protocolo, setProtocolo] = useState('');
  const [print, setPrint] = useState<string | null>(null);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [falha, setFalha] = useState('');
  const [situacao, setSituacao] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const cepAtual = useRef('');
  const manual = !grupos;
  rascunho = quem;
  const [modo, setModo] = useState<'unico' | 'separados'>('unico');
  const variasRuas = !!grupos && porRua(marcados(grupos)).length > 2;
  const orgaos = grupos ? [...new Set(marcados(grupos).map(orgaoDe))] : [];

  const mudar = (campo: keyof Solicitante, valor: string) => {
    setQuem((q) => ({ ...q, [campo]: valor }));
    setErros((e) => ({ ...e, [campo]: '' }));
  };

  async function mudarCep(texto: string) {
    mudar('cep', formatarCep(texto));
    const cep = digitos(texto);
    cepAtual.current = cep;
    if (cep.length !== 8) return;
    const d = await consultarCep(cep);
    if (!d || cepAtual.current !== cep) return;
    setQuem((q) => ({ ...q, endereco: d.logradouro || q.endereco, bairro: d.bairro || q.bairro }));
  }

  function validar() {
    const e: Record<string, string> = {};
    if (quem.solicitante === 'conselheiro' && !quem.regiao) e.regiao = 'Selecione a sua região.';
    const nome = quem.nome.trim();
    if (nome.length < 5 || !nome.includes(' ')) e.nome = 'Informe o nome completo.';
    if (!cpfValido(digitos(quem.cpf))) e.cpf = 'CPF inválido.';
    const t = digitos(quem.telefone);
    if (![10, 11].includes(t.length) || (t.length === 11 && t[2] !== '9')) e.telefone = 'Use DDD + número.';
    if (digitos(quem.cep).length !== 8) e.cep = 'CEP inválido.';
    if (quem.endereco.trim().length < 3) e.endereco = 'Informe o endereço.';
    if (quem.bairro.trim().length < 2) e.bairro = 'Informe o bairro.';
    if (manual) {
      if (demanda.trim().length < 10) e.demanda = 'Descreva a demanda (mínimo de 10 letras).';
      if (!fotos.length) e.fotos = 'Adicione ao menos uma foto.';
    } else if (emDocumentos(grupos, modo === 'separados').some((p) => textoDemanda(abertura, p.itens).length > 40000)) {
      e.abertura = 'O texto passou do limite. Gere documentos separados ou encurte as observações.';
    }
    return e;
  }

  async function escolher(multiplas: boolean) {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsMultipleSelection: multiplas, selectionLimit: MAX_FOTOS, quality: 0.7,
    });
    return r.canceled ? [] : r.assets.map((a) => a.uri);
  }

  function enviar() {
    if (situacao) return;
    setFalha('');
    const e = validar();
    setErros(e);
    if (Object.keys(e).length) {
      setFalha(Object.values(e).join(' '));
      return;
    }
    setConfirmando(true); // só gera depois de a pessoa declarar que conferiu
  }

  async function gerar() {
    setConfirmando(false);
    try {
      lembrar(lembrarDados ? quem : null);
      const dados = { ...quem, regiao: quem.solicitante === 'conselheiro' ? quem.regiao : '' };
      const partes: { titulo: string; orgao: Orgao; conteudo: Conteudo }[] = manual
        ? [{ titulo: 'Solicitação', orgao: 'mun', conteudo: { fotos, demanda } }]
        : emDocumentos(grupos, modo === 'separados').map((p) => ({ titulo: p.titulo, orgao: p.orgao, conteudo: { itens: p.itens } }));
      const prontos: Documento[] = [];
      for (const [i, p] of partes.entries()) {
        setSituacao(partes.length > 1 ? `Gerando ${i + 1} de ${partes.length}…` : 'Gerando documento…');
        // o protocolo e o print são do app da prefeitura
        const daPrefeitura = p.orgao === 'mun' ? { protocolo, print } : { protocolo: '', print: null };
        prontos.push(await gerarDocumento(p.titulo, p.conteudo, dados, { abertura, ...daPrefeitura }, p.orgao));
        const itens = 'itens' in p.conteudo ? p.conteudo.itens : [];
        guardarSolicitacao({
          id: `${Date.now()}-${i}`, quando: Date.now(), orgao: p.orgao, protocolo: daPrefeitura.protocolo.trim(),
          ruas: porRua(itens).map((r) => r[0].rua || 'Sem rua identificada'), registros: itens.map((r) => r.id), total: itens.length,
        });
      }
      pronto(prontos);
    } catch (erro) {
      console.warn(erro);
      setFalha(erro instanceof Error ? erro.message : 'Erro inesperado.');
    } finally {
      setSituacao('');
    }
  }

  // o preenchimento sem mapear é um pedido só
  const quantos = manual ? 1 : marcados(grupos).length;

  return (
    <View style={{ flex: 1 }}>
      <Topo titulo={manual ? 'Preencher sem mapear' : 'Gerar documento'} voltar={voltar} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bottom + 24 }}>
        <View style={{ margin: 12, padding: 14, gap: 14, borderWidth: 1.5, borderColor: Cor.borda, borderRadius: 22 }}>
          <Text style={estilos.titulo}>Quem está solicitando?</Text>
          <Opcoes
            opcoes={[['cidadao', 'Cidadão'], ['conselheiro', 'Conselheiro']]}
            valor={quem.solicitante}
            aoEscolher={(v) => mudar('solicitante', v)}
          />
          {quem.solicitante === 'conselheiro' && (
            <View style={estilos.cartao}>
              <Text style={estilos.forte}>Região do Conselho de Participação Popular</Text>
              <Opcoes opcoes={REGIOES} valor={quem.regiao} aoEscolher={(v) => mudar('regiao', v)} />
              {!!erros.regiao && <Text style={estilos.erro}>{erros.regiao}</Text>}
            </View>
          )}

          <Campo rotulo="Nome completo" value={quem.nome} erro={erros.nome} maxLength={120} autoComplete="name" onChangeText={(v) => mudar('nome', v)} />
          <Campo rotulo="CPF" value={quem.cpf} erro={erros.cpf} keyboardType="number-pad" placeholder="000.000.000-00" onChangeText={(v) => mudar('cpf', maskCpf(v))} />
          <Campo rotulo="WhatsApp" value={quem.telefone} erro={erros.telefone} keyboardType="phone-pad" placeholder="(83) 90000-0000" onChangeText={(v) => mudar('telefone', maskTel(v))} />
          <Campo rotulo="CEP da sua casa" value={quem.cep} erro={erros.cep} ajuda="Preenche o endereço e o bairro." keyboardType="number-pad" placeholder="58000-000" onChangeText={mudarCep} />
          <Campo rotulo="Endereço com número" value={quem.endereco} erro={erros.endereco} maxLength={200} onChangeText={(v) => mudar('endereco', v)} />
          <Campo rotulo="Bairro" value={quem.bairro} erro={erros.bairro} maxLength={100} onChangeText={(v) => mudar('bairro', v)} />

          {manual ? (
            <>
              <Campo rotulo="Descreva sua demanda" value={demanda} erro={erros.demanda} maxLength={5000} multiline onChangeText={setDemanda} />
              <Text style={estilos.forte}>Fotos do problema</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {fotos.map((f) => (
                  <Pressable key={f} accessibilityLabel="Remover foto" onPress={() => setFotos((l) => l.filter((x) => x !== f))}>
                    <Image source={{ uri: f }} style={{ width: 88, height: 88, borderRadius: 12 }} />
                    <Text style={{ position: 'absolute', right: 4, top: 4, width: 28, height: 28, borderRadius: 14, textAlign: 'center', fontSize: 18, lineHeight: 26, color: Cor.branco, backgroundColor: Cor.tinta }}>×</Text>
                  </Pressable>
                ))}
              </View>
              <Botao rotulo={`Adicionar fotos (até ${MAX_FOTOS})`} variante="claro"
                aoTocar={async () => {
                  const novas = await escolher(true);
                  setErros((e) => ({ ...e, fotos: '' }));
                  try {
                    for (const nova of novas) {
                      const limpa = await semRostos(nova);
                      setFotos((l) => [...l, limpa].slice(0, MAX_FOTOS));
                    }
                  } catch (e) {
                    console.warn(e);
                    setErros((e) => ({ ...e, fotos: 'Não foi possível preparar uma das fotos.' }));
                  }
                }} />
              {!!erros.fotos && <Text style={estilos.erro}>{erros.fotos}</Text>}
            </>
          ) : (
            <Campo rotulo="Texto de abertura" value={abertura} erro={erros.abertura} maxLength={1000} multiline
              ajuda="A lista dos problemas, com os endereços, entra logo abaixo." onChangeText={setAbertura} />
          )}
          {orgaos.length > 1 && (
            <Text style={[estilos.normal, { backgroundColor: Cor.ceu, padding: 12, borderRadius: 14 }]}>
              Sai um documento para cada órgão: {orgaos.map((o) => ORGAOS[o].curto).join(', ')}.
            </Text>
          )}
          {variasRuas && (
            <View style={{ gap: 6 }}>
              <Text style={estilos.forte}>Documentos</Text>
              <Opcoes opcoes={[['unico', 'Um só'], ['separados', 'Separados']]} valor={modo} aoEscolher={setModo} />
              <Text style={estilos.suave}>
                {modo === 'separados' ? `${emDocumentos(grupos!, true).length} documentos, com até 2 ruas próximas em cada.`
                  : orgaos.length > 1 ? 'Todas as ruas de cada órgão no mesmo documento.' : 'Todas as ruas no mesmo documento.'}
              </Text>
            </View>
          )}
          <Campo rotulo="Protocolo no app “João Pessoa na Palma da Mão” (opcional)" value={protocolo} maxLength={60} onChangeText={setProtocolo} />
          <Botao rotulo={print ? 'Print adicionado (trocar)' : 'Adicionar print (opcional)'} variante="claro"
            aoTocar={async () => {
              const [novo] = await escolher(false);
              if (novo) setPrint(novo);
            }} />

          <View style={estilos.linha}>
            <Caixa rotulo="Lembrar meus dados" marcada={lembrarDados} aoMudar={(v) => {
              setLembrarDados(v);
              if (!v) lembrar(null);
            }} />
            <Text style={[estilos.normal, { flex: 1 }]}>Lembrar meus dados neste celular</Text>
          </View>

          {!!falha && <Text style={[estilos.erro, { backgroundColor: '#FDECEA', padding: 12, borderRadius: 14 }]}>{falha}</Text>}
          <Botao rotulo={situacao || 'Gerar Word e PDF'} apagado={!!situacao} aoTocar={enviar} />
          <Text style={[estilos.hora, { textAlign: 'center' }]}>Seus dados servem só para montar o documento. O servidor não guarda nada.</Text>
        </View>
      </ScrollView>
      <Folha aberta={confirmando} fechar={() => setConfirmando(false)}>
        <Text style={estilos.subtitulo}>Confirme antes de gerar</Text>
        <Text style={estilos.normal}>
          {quantos === 1
            ? 'Declaro que verifiquei e analisei a solicitação e que ela realmente procede.'
            : `Declaro que verifiquei e analisei todas as ${quantos} solicitações e que todas realmente procedem.`}
        </Text>
        <Botao rotulo="Confirmo e quero gerar" aoTocar={gerar} />
        <Botao rotulo="Voltar e revisar" variante="texto" aoTocar={() => setConfirmando(false)} />
      </Folha>
    </View>
  );
}
