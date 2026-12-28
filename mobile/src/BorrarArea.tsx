import { useEffect, useRef, useState } from 'react';
import { Image, Modal, PanResponder, Text, View, useWindowDimensions } from 'react-native';

import { Botao, Cor, estilos } from './ui';

export type Area = [x: number, y: number, largura: number, altura: number];

const entre = (v: number) => Math.min(1, Math.max(0, v));

/** Marcar com o dedo o que a detecção deixou passar: rosto, placa de carro, documento. */
export function BorrarArea({ foto, fechar, aplicar }: {
  foto: string;
  fechar: () => void;
  aplicar: (areas: Area[]) => Promise<void>;
}) {
  const janela = useWindowDimensions();
  const [proporcao, setProporcao] = useState(0);
  const [areas, setAreas] = useState<Area[]>([]);
  const [atual, setAtual] = useState<Area | null>(null);
  const [aplicando, setAplicando] = useState(false);

  useEffect(() => {
    Image.getSize(foto).then(({ width, height }) => setProporcao(width / height)).catch(console.warn);
  }, [foto]);

  const L = Math.min(janela.width - 32, janela.height * 0.55 * proporcao);
  const A = proporcao ? L / proporcao : 0;
  const tamanho = useRef({ L, A });
  tamanho.current = { L, A };
  const inicio = useRef({ x: 0, y: 0 });
  const desenho = useRef<Area | null>(null);

  const soltar = () => {
    const d = desenho.current;
    desenho.current = null;
    setAtual(null);
    if (d && d[2] > 0.02 && d[3] > 0.02) setAreas((l) => [...l, d]);
  };

  const [gesto] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      inicio.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
    },
    onPanResponderMove: (_, g) => {
      const { L, A } = tamanho.current;
      const x0 = entre(inicio.current.x / L);
      const y0 = entre(inicio.current.y / A);
      const x1 = entre((inicio.current.x + g.dx) / L);
      const y1 = entre((inicio.current.y + g.dy) / A);
      desenho.current = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
      setAtual(desenho.current);
    },
    onPanResponderRelease: soltar,
    onPanResponderTerminate: soltar,
  }));

  return (
    <Modal visible animationType="slide" onRequestClose={fechar}>
      <View style={[estilos.tela, { justifyContent: 'center', padding: 16, gap: 14 }]}>
        <Text style={estilos.subtitulo}>Borrar área</Text>
        <Text style={estilos.suave}>Arraste o dedo sobre rostos ou placas. Depois de borrar, não dá para desfazer.</Text>
        {!!proporcao && (
          <View style={{ width: L, height: A, alignSelf: 'center' }}>
            <Image source={{ uri: foto }} style={{ width: L, height: A }} />
            {(atual ? [...areas, atual] : areas).map(([x, y, w, h], i) => (
              <View key={i} style={{ position: 'absolute', left: x * L, top: y * A, width: w * L, height: h * A, borderWidth: 3, borderColor: Cor.sol }} />
            ))}
            {/* camada por cima de tudo: o toque sai sempre em coordenadas da foto */}
            <View {...gesto.panHandlers} style={{ position: 'absolute', left: 0, top: 0, width: L, height: A }} />
          </View>
        )}
        <Botao
          rotulo={aplicando ? 'Borrando…' : 'Borrar'}
          apagado={!areas.length || aplicando}
          aoTocar={async () => {
            if (!areas.length || aplicando) return;
            setAplicando(true);
            try {
              await aplicar(areas);
              fechar();
            } catch (e) {
              console.warn(e);
              setAplicando(false);
            }
          }}
        />
        <Botao rotulo="Cancelar" variante="texto" aoTocar={fechar} />
      </View>
    </Modal>
  );
}
