/** Monta HTML escapando tudo o que não veio de outro `html`. */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Html {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}

function converter(valor) {
  if (valor instanceof Html) return valor.texto;
  if (Array.isArray(valor)) return valor.map(converter).join('');
  if (valor == null || valor === false) return '';
  return String(valor).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export const html = (partes, ...valores) =>
  new Html(partes.reduce((saida, parte, i) => saida + converter(valores[i - 1]) + parte));
