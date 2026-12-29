import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';

import type { Registro } from '../../modules/mapeamento';
import { agrupar, diaDe, plural, textoDia } from '../dados';
import type { Solicitacao } from '../historico';
import { RUA } from '../ilustracao';
import { Botao, Cor, Icone, Letra, Logo, estilos, type NomeIcone } from '../ui';

function Linha({ icone, titulo, sub, aoTocar }: { icone: NomeIcone; titulo: string; sub: string; aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={[estilos.linha, { minHeight: 60, paddingVertical: 6 }]}>
      <View style={estilos.selo}><Icone nome={icone} tamanho={23} cor={Cor.azul} /></View>
      <View style={estilos.duas}>
        <Text style={estilos.forte}>{titulo}</Text>
        <Text style={estilos.hora}>{sub}</Text>
      </View>
      <Icone nome="seguir" tamanho={20} />
    </Pressable>
  );
}

export function Inicio({ registros, solicitacoes, rodando, comecar, abrirDia, abrirSolicitacoes, manual }: {
  registros: Registro[];
  solicitacoes: Solicitacao[];
  abrirSolicitacoes: () => void;
  rodando: boolean;
  comecar: () => void;
  abrirDia: (dia: string) => void;
  manual: () => void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const hoje = diaDe(Date.now());
  const dias = [...new Set(registros.map((r) => diaDe(r.quando)))].sort().reverse();
  const branco = { color: Cor.branco };

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottom + 24 }}>
      <StatusBar style="light" />
      <View style={{ backgroundColor: Cor.azul, paddingTop: top }}>
        <View style={[estilos.linha, { gap: 9, paddingHorizontal: 20, paddingTop: 18 }]}>
          <Logo />
          <Text style={[estilos.subtitulo, branco, { fontFamily: Letra.titulo }]}>Rua em Dia</Text>
        </View>
        <Text style={[estilos.titulo, branco, { fontSize: 36, lineHeight: 39, padding: 20, paddingBottom: 10 }]}>
          Mostre à prefeitura o que a sua rua precisa
        </Text>
        <Text style={[estilos.normal, branco, { fontSize: 17, paddingHorizontal: 20 }]}>
          O celular olha a rua, encontra os problemas e monta o documento.
        </Text>
        <View style={{ width: '100%', aspectRatio: 390 / 284 }} accessibilityLabel="Rua ao nascer do sol, com casas, coqueiros e um buraco destacado">
          <SvgXml xml={RUA} width="100%" height="100%" />
        </View>
      </View>
      <View style={[estilos.corpo, { paddingTop: 0, marginTop: -30 }]}>
        <Botao
          rotulo={rodando ? 'Voltar ao mapeamento' : 'Começar a mapear'}
          icone="camera"
          variante="sol"
          aoTocar={comecar}
          estilo={{ minHeight: 62, elevation: 6 }}
        />
        <View style={[estilos.cartao, { paddingVertical: 6, gap: 0 }]}>
          {dias.map((dia) => {
            const lista = registros.filter((r) => diaDe(r.quando) === dia);
            return (
              <Linha
                key={dia}
                icone="pino"
                titulo={dia === hoje ? 'Mapeamento de hoje' : `Mapeamento de ${textoDia(dia)}`}
                sub={`${plural(lista.length, 'problema', 'problemas')} em ${plural(agrupar(lista).length, 'bairro', 'bairros')}`}
                aoTocar={() => abrirDia(dia)}
              />
            );
          })}
          {!!solicitacoes.length && (
            <Linha icone="documento" titulo="Minhas solicitações" aoTocar={abrirSolicitacoes}
              sub={`${plural(solicitacoes.length, 'gerada', 'geradas')} · ${solicitacoes.filter((s) => !s.protocolo).length} sem protocolo`} />
          )}
          <Linha icone="documento" titulo="Preencher sem mapear" sub="Use fotos que você já tem" aoTocar={manual} />
        </View>
        <Text style={[estilos.hora, { textAlign: 'center' }]}>As fotos e os mapeamentos ficam só neste celular.</Text>
      </View>
    </ScrollView>
  );
}
