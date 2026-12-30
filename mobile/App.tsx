import { Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold } from '@expo-google-fonts/barlow';
import { BarlowSemiCondensed_600SemiBold, BarlowSemiCondensed_700Bold } from '@expo-google-fonts/barlow-semi-condensed';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AppState, BackHandler, KeyboardAvoidingView, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Mapeamento, { type Estado, type Registro } from './modules/mapeamento';
import { agrupar, diaDe, marcarAnteriores, unir, type Grupo } from './src/dados';
import type { Documento } from './src/documento';
import { listarSolicitacoes } from './src/historico';
import { lerPermissoes, type Permissoes } from './src/permissoes';
import { Formulario } from './src/telas/Formulario';
import { Inicio } from './src/telas/Inicio';
import { Mapear } from './src/telas/Mapear';
import { Preparar } from './src/telas/Preparar';
import { Pronto } from './src/telas/Pronto';
import { Resumo } from './src/telas/Resumo';
import { Revisao } from './src/telas/Revisao';
import { Pedido, Solicitacoes } from './src/telas/Solicitacoes';
import { avisar, estilos } from './src/ui';

// Início → preparar → mapear → resumo do dia → revisão → formulário → documento.
// A câmera, a IA, o GPS e o botão flutuante ficam no módulo nativo (modules/mapeamento).

type Rota =
  | { nome: 'inicio' | 'preparar' | 'mapear' | 'manual' | 'solicitacoes' }
  | { nome: 'solicitacao'; id: string }
  | { nome: 'resumo'; dia: string }
  | { nome: 'revisao'; chave: string }
  | { nome: 'dados'; chaves: string[] }
  | { nome: 'reiterar'; itens: Registro[]; abertura: string }
  | { nome: 'pronto'; documentos: Documento[] };

function Telas() {
  const [pilha, setPilha] = useState<Rota[]>([{ nome: 'inicio' }]);
  const [permissoes, setPermissoes] = useState<Permissoes | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [registros, setRegistros] = useState<Registro[] | null>(null);

  const rota = pilha[pilha.length - 1];
  const ir = (nova: Rota) => setPilha((p) => [...p, nova]);
  const voltar = useCallback(() => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);
  const inicio = useCallback(() => setPilha([{ nome: 'inicio' }]), []);

  const atualizar = useCallback(async () => {
    const [p, e, r] = await Promise.all([lerPermissoes(), Mapeamento.estado(), Mapeamento.registros()]);
    setPermissoes(p);
    setEstado(e);
    setRegistros(r);
  }, []);

  // consulta o serviço só com o app na tela; mais depressa na câmera, por causa da moldura
  const intervalo = rota.nome === 'mapear' ? 400 : 1500;
  useEffect(() => {
    let relogio: ReturnType<typeof setInterval> | undefined;
    const ligar = () => {
      clearInterval(relogio);
      atualizar().catch(console.warn);
      relogio = setInterval(() => atualizar().catch(console.warn), intervalo);
    };
    const assinatura = AppState.addEventListener('change', (s) => {
      if (s === 'active') ligar();
      else clearInterval(relogio);
    });
    ligar();
    return () => {
      clearInterval(relogio);
      assinatura.remove();
    };
  }, [atualizar, intervalo]);

  // botão voltar do Android
  useEffect(() => {
    const assinatura = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pilha.length === 1) return false;
      voltar();
      return true;
    });
    return () => assinatura.remove();
  }, [pilha.length, voltar]);

  // encerrado pelo botão flutuante ou pela notificação enquanto a câmera estava na tela
  const [ligou, setLigou] = useState(false);
  useEffect(() => {
    if (rota.nome !== 'mapear') {
      setLigou(false);
    } else if (estado?.rodando) {
      setLigou(true);
    } else if (ligou) {
      terminar();
    }
  }, [estado?.rodando, rota.nome]);

  const rodando = estado?.rodando ?? false;
  const lista = marcarAnteriores(unir(registros ?? []));
  const grupos = agrupar(lista);
  const doDia = rota.nome === 'resumo' ? lista.filter((r) => diaDe(r.quando) === rota.dia) : [];
  const grupo = rota.nome === 'revisao' ? grupos.find((g) => g.chave === rota.chave) : undefined;

  // a tela some quando o último registro dela é apagado ou muda de bairro
  const vazia = !!registros && ((rota.nome === 'resumo' && !doDia.length) || (rota.nome === 'revisao' && !grupo));
  useEffect(() => {
    if (vazia) voltar();
  }, [vazia, voltar]);

  function terminar() {
    const hoje = diaDe(Date.now());
    const tem = (registros ?? []).some((r) => diaDe(r.quando) === hoje);
    setPilha(tem ? [{ nome: 'inicio' }, { nome: 'resumo', dia: hoje }] : [{ nome: 'inicio' }]);
    if (!tem) avisar('Nenhum problema registrado hoje.');
  }

  async function iniciar() {
    await Mapeamento.iniciar();
    setPilha([{ nome: 'inicio' }, { nome: 'mapear' }]);
  }

  const chaves = (lista: Grupo[]) => lista.map((g) => g.chave);
  const solicitacoes = listarSolicitacoes();

  switch (rota.nome) {
    case 'preparar':
      return <Preparar permissoes={permissoes} voltar={voltar} iniciar={iniciar} />;
    case 'mapear':
      return <Mapear estado={estado} voltar={inicio} encerrar={() => Mapeamento.encerrar()} />;
    case 'resumo':
      return (
        <Resumo
          dia={rota.dia}
          registros={doDia}
          rodando={rodando}
          mudou={atualizar}
          voltar={voltar}
          abrir={(chave) => ir({ nome: 'revisao', chave })}
          gerar={(g) => ir({ nome: 'dados', chaves: chaves(g) })}
        />
      );
    case 'revisao':
      return grupo ? (
        <Revisao
          key={grupo.chave}
          grupo={grupo}
          registros={lista}
          rodando={rodando}
          mudou={atualizar}
          voltar={voltar}
          gerar={() => ir({ nome: 'dados', chaves: [grupo.chave] })}
        />
      ) : null;
    case 'dados':
    case 'manual':
      return (
        <Formulario
          grupos={rota.nome === 'dados' ? grupos.filter((g) => rota.chaves.includes(g.chave)) : null}
          voltar={voltar}
          pronto={(documentos) => ir({ nome: 'pronto', documentos })}
        />
      );
    case 'reiterar':
      return (
        <Formulario
          grupos={agrupar(rota.itens)}
          aberturaInicial={rota.abertura}
          voltar={voltar}
          pronto={(documentos) => ir({ nome: 'pronto', documentos })}
        />
      );
    case 'solicitacoes':
      return <Solicitacoes lista={solicitacoes} voltar={voltar} abrir={(id) => ir({ nome: 'solicitacao', id })} />;
    case 'solicitacao': {
      const pedido = solicitacoes.find((s) => s.id === rota.id);
      return pedido ? (
        <Pedido
          key={pedido.id}
          solicitacao={pedido}
          registros={lista}
          rodando={rodando}
          mudou={atualizar}
          voltar={voltar}
          reiterar={(itens, abertura) => ir({ nome: 'reiterar', itens, abertura })}
        />
      ) : null;
    }
    case 'pronto':
      return <Pronto documentos={rota.documentos} voltar={inicio} />;
    default:
      return (
        <Inicio
          registros={lista}
          solicitacoes={solicitacoes}
          abrirSolicitacoes={() => ir({ nome: 'solicitacoes' })}
          rodando={rodando}
          comecar={() => ir({ nome: rodando ? 'mapear' : 'preparar' })}
          abrirDia={(dia) => ir({ nome: 'resumo', dia })}
          manual={() => ir({ nome: 'manual' })}
        />
      );
  }
}

export default function App() {
  const [fontes, erro] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    BarlowSemiCondensed_600SemiBold,
    BarlowSemiCondensed_700Bold,
  });
  if (!fontes && !erro) return <View style={estilos.tela} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={estilos.tela} behavior="padding">
        <Telas />
      </KeyboardAvoidingView>
    </SafeAreaProvider>
  );
}
