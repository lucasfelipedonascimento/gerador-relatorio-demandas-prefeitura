import { CONTORNOS } from './dados';
import { ORGAOS } from './orgaos';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, ToastAndroid, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Rect, SvgXml } from 'react-native-svg';

// Cores, letras e medidas do PWA (public/css/app.css).
export const Cor = {
  azul: '#1546D6',
  azulEscuro: '#0B2F9E',
  tinta: '#0C1A3A',
  sol: '#FFB81C',
  suave: '#47557A',
  linha: '#CFDAF0',
  borda: '#7383AB',
  ceu: '#DBE7FF',
  branco: '#FFFFFF',
  fundo: '#F3F6FC',
  perigo: '#B3261E',
};

export const Letra = {
  normal: 'Barlow_400Regular',
  media: 'Barlow_500Medium',
  forte: 'Barlow_600SemiBold',
  semi: 'BarlowSemiCondensed_600SemiBold',
  titulo: 'BarlowSemiCondensed_700Bold',
};

export function avisar(mensagem: string) {
  ToastAndroid.show(mensagem, ToastAndroid.LONG);
}

const ICONES = {
  voltar: ['m15 5-7 7 7 7'],
  seguir: ['m9 5 7 7-7 7'],
  camera: ['M4 8h3l2-3h6l2 3h3v11H4z'],
  pino: ['M12 21.5s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z'],
  documento: ['M6 3h8l4 4v14H6z', 'M9 12h6M9 16h6'],
  suporte: ['M12 16.5v4M7 20.5h10'],
  raio: ['M13 3 6 13h5l-1 8 7-11h-5z'],
  mudo: ['M4 10v4h3l4 3V7l-4 3zM15 10l5 5M20 10l-5 5'],
  olho: ['M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z'],
  mais: ['M12 5v14M5 12h14'],
  nao: ['m6 18 12-12'],
};
export type NomeIcone = keyof typeof ICONES;

export function Icone({ nome, tamanho = 24, cor = Cor.tinta, traco = 2.2 }: {
  nome: NomeIcone;
  tamanho?: number;
  cor?: string;
  traco?: number;
}) {
  return (
    <Svg width={tamanho} height={tamanho} viewBox="0 0 24 24">
      <G fill="none" stroke={cor} strokeWidth={traco} strokeLinecap="round" strokeLinejoin="round">
        {ICONES[nome].map((d) => <Path key={d} d={d} />)}
        {nome === 'camera' && <Circle cx={12} cy={13} r={3.4} />}
        {nome === 'pino' && <Circle cx={12} cy={9.5} r={2.5} />}
        {nome === 'nao' && <Circle cx={12} cy={12} r={9} />}
        {nome === 'olho' && <Circle cx={12} cy={12} r={2.8} />}
        {nome === 'suporte' && <Rect x={8} y={2.5} width={8} height={14} rx={1.8} />}
      </G>
    </Svg>
  );
}

/** A rua em forma de "certo" com o sol em cima. */
const LOGO = `<svg viewBox="8 8 80 80"><path d="M14.5 53.2 27.2 40.5 41 54.3 70.6 18.6 82.4 27.8 48.6 77.4Q42.6 84.6 35.6 77.4z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M45 66 74.5 26.5" fill="none" stroke="#1546d6" stroke-width="2.6" stroke-dasharray="7 5.5" stroke-dashoffset="-3"/><path d="M25.5 53.5 36 64" fill="none" stroke="#1546d6" stroke-width="3" stroke-dasharray="6 5"/><circle cx="42" cy="25" r="10.5" fill="#ffb81c"/></svg>`;
export const Logo = ({ tamanho = 40 }) => <SvgXml xml={LOGO} width={tamanho} height={tamanho} />;

type Variante = 'azul' | 'sol' | 'claro' | 'texto' | 'perigo';
const FUNDOS: Record<Variante, string> = { azul: Cor.azul, sol: Cor.sol, claro: Cor.ceu, texto: 'transparent', perigo: 'transparent' };
const TINTAS: Record<Variante, string> = { azul: Cor.branco, sol: Cor.tinta, claro: Cor.azulEscuro, texto: Cor.azul, perigo: Cor.perigo };

export function Botao({ rotulo, aoTocar, variante = 'azul', icone, apagado, estilo }: {
  rotulo: string;
  aoTocar: () => void;
  variante?: Variante;
  icone?: NomeIcone;
  apagado?: boolean;
  estilo?: object;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={aoTocar}
      style={({ pressed }) => [
        estilos.botao,
        { backgroundColor: FUNDOS[variante] },
        estilo,
        (pressed || apagado) && { opacity: apagado ? 0.6 : 0.85 },
      ]}>
      {icone && <Icone nome={icone} cor={TINTAS[variante]} />}
      <Text style={[estilos.botaoTexto, { color: TINTAS[variante] }]}>{rotulo}</Text>
    </Pressable>
  );
}

export function Campo({ rotulo, erro, ajuda, ...props }: TextInputProps & { rotulo: string; erro?: string; ajuda?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={estilos.forte}>{rotulo}</Text>
      <TextInput
        accessibilityLabel={rotulo}
        placeholderTextColor="#8A95B5"
        {...props}
        style={[estilos.entrada, !!erro && { borderColor: Cor.perigo, borderWidth: 2 }, props.multiline && estilos.area]}
      />
      {!!ajuda && <Text style={estilos.hora}>{ajuda}</Text>}
      {!!erro && <Text style={estilos.erro}>{erro}</Text>}
    </View>
  );
}

/** Botões de escolha única lado a lado, quebrando linha. */
export function Opcoes<T extends string>({ opcoes, valor, aoEscolher }: {
  opcoes: [T, string][];
  valor: T | '';
  aoEscolher: (v: T) => void;
}) {
  return (
    <View style={estilos.opcoes}>
      {opcoes.map(([v, nome]) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityState={{ selected: v === valor }}
          onPress={() => aoEscolher(v)}
          style={[estilos.opcao, v === valor && { backgroundColor: Cor.azul }]}>
          <Text style={[estilos.forte, v === valor && { color: Cor.branco }]}>{nome}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Caixa({ marcada, rotulo, aoMudar }: { marcada: boolean; rotulo: string; aoMudar: (v: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: marcada }}
      accessibilityLabel={rotulo}
      onPress={() => aoMudar(!marcada)}
      style={estilos.caixaArea}>
      <View style={[estilos.caixa, marcada && { backgroundColor: Cor.azul, borderColor: Cor.azul }]}>
        {marcada && <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="m5 13 4 4L19 7" fill="none" stroke="#fff" strokeWidth={3.4} /></Svg>}
      </View>
    </Pressable>
  );
}

export function Voltar({ aoTocar, flutua }: { aoTocar: () => void; flutua?: boolean }) {
  const { top } = useSafeAreaInsets();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={aoTocar}
      style={[estilos.voltar, flutua && [estilos.flutua, { top: top + 12 }]]}>
      <Icone nome="voltar" />
    </Pressable>
  );
}

export function Topo({ titulo, voltar }: { titulo: string; voltar: () => void }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: top + 8, paddingHorizontal: 8 }}>
      <Voltar aoTocar={voltar} />
      <Text style={estilos.forte}>{titulo}</Text>
    </View>
  );
}

/** Folha que sobe do rodapé. */
export function Folha({ aberta, fechar, children }: { aberta: boolean; fechar: () => void; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={aberta} transparent animationType="slide" onRequestClose={fechar}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(12,26,58,.55)' }}>
        <Pressable style={{ flex: 1 }} onPress={fechar} accessibilityLabel="Fechar" />
        <ScrollView style={estilos.folha} contentContainerStyle={{ padding: 20, paddingBottom: bottom + 20, gap: 14 }}
          keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

/** Abre a lista de cores. */
export function LinkDeCores({ aoTocar }: { aoTocar: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={aoTocar} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={[estilos.forte, { color: Cor.azul }]}>O que cada cor significa</Text>
    </Pressable>
  );
}

/** O que cada cor do contorno significa, por cima da tela aberta. */
export function FolhaDeCores({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  const cores = Object.values(CONTORNOS);
  return (
    <Folha aberta={aberta} fechar={fechar}>
      <Text style={estilos.subtitulo}>O que cada cor significa</Text>
      <View>
        {cores.map((c, i) => (
          <View key={c.nome} style={[estilos.linha, { paddingVertical: 10, borderBottomWidth: i < cores.length - 1 ? 1 : 0, borderColor: Cor.linha }]}>
            <View style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: c.cor }} />
            <View style={estilos.duas}>
              <Text style={estilos.forte}>{c.nome}</Text>
              <Text style={estilos.suave}>{c.oque}</Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={estilos.forte}>O que a IA não deve marcar</Text>
      {['Areia, brita e tijolo de obra', 'Galho na árvore e jardim cuidado', 'Desenho de placa e letreiro de loja', 'Tatuagem em pessoas'].map((t) => (
        <View key={t} style={estilos.linha}>
          <Icone nome="nao" tamanho={22} cor={Cor.suave} traco={2} />
          <Text style={[estilos.normal, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
      <Text style={estilos.suave}>Se ela marcar por engano, corrija na revisão.</Text>
      <Botao rotulo="Fechar" aoTocar={fechar} />
    </Folha>
  );
}

const SELOS = {
  dnit: [Cor.azulEscuro, Cor.branco, Cor.azulEscuro],
  der: [Cor.sol, Cor.tinta, Cor.sol],
  mun: [Cor.branco, Cor.azulEscuro, Cor.linha],
} as const;

/** Os selos diferem no texto e na claridade, não só na cor. */
export function Selo({ orgao }: { orgao: keyof typeof SELOS }) {
  const [fundo, tinta, borda] = SELOS[orgao];
  return (
    <Text style={{
      alignSelf: 'flex-start', overflow: 'hidden', borderRadius: 8, borderWidth: 2, borderColor: borda,
      backgroundColor: fundo, color: tinta, paddingHorizontal: 8, paddingVertical: 2, fontSize: 13, fontFamily: Letra.forte,
    }}>
      {ORGAOS[orgao].selo}
    </Text>
  );
}

export const estilos = StyleSheet.create({
  tela: { flex: 1, backgroundColor: Cor.fundo },
  corpo: { paddingHorizontal: 20, paddingTop: 12, gap: 14 },
  titulo: { fontFamily: Letra.titulo, fontSize: 30, lineHeight: 33, color: Cor.tinta },
  subtitulo: { fontFamily: Letra.semi, fontSize: 24, color: Cor.tinta },
  normal: { fontFamily: Letra.normal, fontSize: 16, lineHeight: 23, color: Cor.tinta },
  forte: { fontFamily: Letra.forte, fontSize: 16, color: Cor.tinta },
  suave: { fontFamily: Letra.normal, fontSize: 15, lineHeight: 21, color: Cor.suave },
  hora: { fontFamily: Letra.normal, fontSize: 14, color: Cor.suave },
  erro: { fontFamily: Letra.media, fontSize: 14, color: Cor.perigo },
  botao: {
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  botaoTexto: { fontFamily: Letra.forte, fontSize: 18, textAlign: 'center' },
  cartao: { backgroundColor: Cor.branco, borderRadius: 18, padding: 14, gap: 10, elevation: 2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  duas: { flex: 1, gap: 2 },
  selo: { width: 42, height: 42, borderRadius: 13, backgroundColor: Cor.ceu, alignItems: 'center', justifyContent: 'center' },
  entrada: {
    minHeight: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Cor.borda,
    backgroundColor: Cor.branco,
    paddingHorizontal: 15,
    fontFamily: Letra.normal,
    fontSize: 17,
    color: Cor.tinta,
  },
  area: { minHeight: 120, textAlignVertical: 'top', paddingTop: 12 },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcao: { minHeight: 48, justifyContent: 'center', borderRadius: 14, backgroundColor: Cor.ceu, paddingHorizontal: 16 },
  caixaArea: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  caixa: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: Cor.borda, alignItems: 'center', justifyContent: 'center' },
  voltar: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  flutua: { position: 'absolute', left: 14, zIndex: 3, backgroundColor: Cor.branco, borderRadius: 14, elevation: 6 },
  folha: { flexGrow: 0, maxHeight: '88%', backgroundColor: Cor.branco, borderTopLeftRadius: 26, borderTopRightRadius: 26 },
});
