import { PermissionsAndroid, Platform, type Permission } from 'react-native';

import Mapeamento from '../modules/mapeamento';
import { avisar } from './ui';

const { CAMERA, ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, POST_NOTIFICATIONS } =
  PermissionsAndroid.PERMISSIONS;

export type Permissoes = { camera: boolean; local: boolean; sobrepor: boolean; avisos: boolean };

export async function lerPermissoes(): Promise<Permissoes> {
  return {
    camera: await PermissionsAndroid.check(CAMERA),
    local: await PermissionsAndroid.check(ACCESS_FINE_LOCATION),
    sobrepor: Mapeamento.podeSobrepor(),
    avisos: Number(Platform.Version) < 33 || (await PermissionsAndroid.check(POST_NOTIFICATIONS)),
  };
}

async function pedir(...nomes: Permission[]) {
  const resposta = await PermissionsAndroid.requestMultiple(nomes);
  // depois de recusar duas vezes o Android não pergunta mais
  if (Object.values(resposta).includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) {
    avisar('Libere a permissão em Ajustes > Apps > Rua em Dia.');
  }
}

export const CARTOES: { chave: keyof Permissoes; nome: string; motivo: string; pedir: () => unknown }[] = [
  { chave: 'camera', nome: 'Câmera', motivo: 'Para ver a rua.', pedir: () => pedir(CAMERA) },
  {
    chave: 'local',
    nome: 'Localização precisa',
    motivo: 'Para saber a rua de cada problema.',
    pedir: () => pedir(ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION),
  },
  {
    chave: 'sobrepor',
    nome: 'Aparecer sobre outros apps',
    motivo: 'Para o botão flutuante.',
    pedir: () => Mapeamento.abrirAjustesDeSobreposicao(),
  },
  {
    chave: 'avisos',
    nome: 'Notificações (recomendado)',
    motivo: 'Para avisar que está gravando e permitir encerrar.',
    pedir: () => pedir(POST_NOTIFICATIONS),
  },
];
