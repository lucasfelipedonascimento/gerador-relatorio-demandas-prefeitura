/** O que só existe no navegador: formulários, foto, GPS e download. */
export function lerFoto(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result);
    leitor.onerror = () => rejeitar(new Error('Não foi possível ler a foto.'));
    leitor.readAsDataURL(arquivo);
  });
}

export function lerPosicao() {
  return new Promise((resolver) => {
    if (!navigator.geolocation) return resolver({});
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolver({ lat: coords.latitude, lon: coords.longitude, precisao: coords.accuracy }),
      () => resolver({}), { enableHighAccuracy: true, timeout: 10_000 });
  });
}

/** Reúne os campos do formulário; a foto vira texto e vem com a posição. */
export async function lerFormulario(formulario, repositorios) {
  const campos = Object.fromEntries(new FormData(formulario));
  // Foto do cidadão: só o conteúdo, sem pedir a posição.
  if (campos.imagem instanceof File) campos.imagem = campos.imagem.size ? await lerFoto(campos.imagem) : null;
  if (!(campos.foto instanceof File)) return campos;
  campos.foto = campos.foto.size ? await lerFoto(campos.foto) : null;
  if (!campos.simular) return { ...campos, ...(await lerPosicao()) };
  const { lat, lon } = await repositorios.solicitacoes.obter(campos.id);
  return { ...campos, lat, lon, precisao: 5 };
}

export function baixarCsv({ nome, linhas }) {
  const celula = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
  const texto = linhas.map((l) => l.map(celula).join(';')).join('\n');
  const endereco = URL.createObjectURL(new Blob([`﻿${texto}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: endereco, download: nome }).click();
  URL.revokeObjectURL(endereco);
}
