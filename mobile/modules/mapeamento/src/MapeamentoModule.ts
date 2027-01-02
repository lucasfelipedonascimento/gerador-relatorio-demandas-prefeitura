import { NativeModule, requireNativeModule, requireNativeView } from 'expo';
import type { ViewProps } from 'react-native';

export type Estado = {
  rodando: boolean;
  situacao: string;
  rua: string | null;
  analises: number;
  foraDaTela: number;
  msUltima: number;
  temperatura: number | null;
  pausado: boolean;
  gpsBom: boolean;
  problemas: number;
  bairro: string | null;
  cep: string | null;
  /** Um por tipo de problema à vista; sem caixas quando a IA só classifica a cena. */
  destaques: { tipo: string; proporcao: number; caixas: [number, number, number, number][]; marca: string | null }[]; // marca: o contorno colorido
};

export type Registro = {
  id: string;
  tipo: string;
  confianca: number;
  quando: number;
  lat: number | null;
  lon: number | null;
  /** Para onde a pessoa ia, em graus a partir do norte; null = parada, sem certeza ou ponto arrastado no mapa. */
  rumo: number | null;
  rua: string;
  numero: number;
  bairro: string;
  cep: string;
  /**
   * A rua é divisa entre dois bairros e o GPS não deu certeza do lado: o bairro da calçada da frente,
   * com CEP e número de lá. Vazio quando não há dúvida.
   */
  outroBairro: string;
  outroCep: string;
  outroNumero: number;
  manual: boolean;
  obs: string;
  incluir: boolean;
  foto: string;
  /**
   * Tinta que resta na faixa de pedestre medida pela IA (0 a 1): média das listras e a pior; com várias, a mais gasta.
   * faltam: listras que sumiram inteiras; longe: há listra distante demais para medir.
   */
  tinta: { media: number; pior: number; faixas: number; faltam: number; longe: boolean } | null;
  /** O desenho dessa medição ou do contorno do problema: transparente, para pôr por cima da foto. */
  marca: string | null;
  /** Data do primeiro registro do mesmo problema em um dia anterior; calculada na tela. */
  antes?: number;
  urgente: boolean;
  /** Perto de escola ou hospital. */
  escola: boolean;
  /** Quando foi marcado como resolvido; 0 enquanto está em aberto. */
  resolvido: number;
  /** Id do registro principal, quando é mais uma foto do mesmo problema. */
  junto: string;
  /** Destino escolhido na revisão ('dnit', 'der' ou 'mun'); vazio = o sugerido pelo GPS. */
  orgao: string;
  /** Lombada achada pela IA: 'conferir' até a pessoa dizer se a pintura está 'apagada' ou 'boa'. */
  pintura: string;
  /** A pessoa disse que a IA errou e que não é problema: 'material' (de obra) ou 'nada'. */
  naoE: string;
  /** O que a IA disse, antes de qualquer correção. */
  tipoIA: string | null;
  /** As outras fotos do problema; montada na tela. */
  mais?: Registro[];
};

/** Tempos em milissegundos; `noventaMs`: 9 em cada 10 leituras levam até isso. */
export type ResumoLeituras = { leituras: number; mediaMs: number; noventaMs: number; metrosEntreLeituras: number | null };

export type Correcao = Partial<Pick<Registro, 'tipo' | 'obs' | 'incluir' | 'urgente' | 'escola' | 'resolvido' | 'junto' | 'orgao' | 'pintura' | 'naoE' | 'lat' | 'lon' | 'rua' | 'numero' | 'bairro' | 'cep' | 'outroBairro'>>;

declare class MapeamentoModule extends NativeModule {
  podeSobrepor(): boolean;
  abrirAjustesDeSobreposicao(): void;
  iniciar(): Promise<void>;
  encerrar(): void;
  estado(): Promise<Estado>;
  registros(): Promise<Registro[]>;
  atualizarRegistro(id: string, correcao: Correcao): Promise<void>;
  apagarRegistro(id: string): Promise<void>;
  apagarRegistros(): Promise<void>;
  borrarAreas(id: string, areas: number[][]): Promise<void>;
  borrarRostos(uri: string): Promise<string>;
  pausar(valor: boolean): void;
  marcar(tipo: string): void;
  percurso(dia: string): Promise<[number, number][][]>;
  /** Zip com as fotos do dia e as correções; devolve o endereço do arquivo. */
  exportar(dia: string): Promise<string>;
  /** O tempo das leituras da IA no dia; nulo se não houve mapeamento. */
  leituras(dia: string): Promise<ResumoLeituras | null>;
  enderecoEm(lat: number, lon: number): Promise<{ rua: string; numero: number; bairro: string; cep: string; outroBairro: string } | null>;
}

export default requireNativeModule<MapeamentoModule>('Mapeamento');

/** A câmera do mapeamento em tela cheia. Só mostra imagem com o serviço ligado. */
export const Visor = requireNativeView<ViewProps>('Mapeamento');
