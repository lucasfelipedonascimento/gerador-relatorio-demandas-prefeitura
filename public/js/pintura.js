/**
 * Lê a saída do modelo de pintura (pintura.onnx): 14 mapas de 256 x 256 sobre o quadrado de baixo da foto.
 * 0 linha, 1 linha amarela, 2 ciclofaixa, 3 lombada, 4 outra pintura, 5 gasta, 6 tinta; 7 a 12, piso (nada, asfalto,
 * paralelepípedo, terra, calçada, meio-fio), vale o maior; 13 faixa de pedestre. Nos demais, maior que zero é da classe.
 * O mesmo cálculo está em Pintura.kt, no app Android: mudou aqui, mude lá.
 */
export const G = 256;
const SINAL_FAIXA = -3, PONTOS_FAIXA = 60;
const ASFALTO_NA_LINHA = 0.05; // parte da linha que precisa ser asfalto para a rua ter começado
const GG = G * G;

/** Maior (1) ou menor (0) valor da vizinhança de um mapa de zeros e uns. */
function vizinhos(v, r, alvo) {
  const meio = new Uint8Array(GG), s = new Uint8Array(GG);
  const passar = (de, para, passo, fora) => {
    for (let l = 0; l < G; l++) for (let c = 0; c < G; c++) {
      let q = 1 - alvo;
      for (let j = Math.max(0, c - r); j <= Math.min(G - 1, c + r); j++) if (de[l * fora + j * passo] === alvo) { q = alvo; break; }
      para[l * fora + c * passo] = q;
    }
  };
  passar(v, meio, 1, G); passar(meio, s, G, 1);
  return s;
}

/** Onde há rua e onde não há carro nem pessoa, para completar a faixa. w x h: o quadrado da foto. */
export function lerPiso(p, w, h) {
  const rua = new Uint8Array(GG), livre = new Uint8Array(GG);
  for (let i = 0; i < GG; i++) {
    let piso = 7;
    for (let c = 8; c < 13; c++) if (p[c * GG + i] > p[piso * GG + i]) piso = c;
    rua[i] = piso === 8 || piso === 9 || p[4 * GG + i] > 0 || p[13 * GG + i] > 0 ? 1 : 0;
    livre[i] = piso > 7 ? 1 : 0;
    for (let c = 0; c < 7 && !livre[i]; c++) if (p[c * GG + i] > 0) livre[i] = 1;
  }
  const r = vizinhos(vizinhos(rua, 3, 1), 3, 0), l = vizinhos(vizinhos(livre, 1, 0), 1, 1); // fecha furos; tira fiapos
  const em = (mapa) => (x, y) => mapa[Math.min(G - 1, Math.floor((y * G) / h)) * G + Math.min(G - 1, Math.floor((x * G) / w))];
  return { rua: em(r), livre: em(l) };
}

const sigma = (x) => 1 / (1 + Math.exp(-x));
// linha: área mínima e a partir de quanto a saída "gasta" vale. A quantidade de tinta não serve: a linha gasta de verdade sai quase cheia
const LINHA_AREA = 150, LINHA_GASTA = 0.7;
// ciclofaixa: tinta que resta (a da saída 6, corrigida pelo desgaste simulado) abaixo da qual está apagada
const CICLO_AREA = 400, CICLO_TINTA = 0.35, CICLO_AJUSTE = [1.37, -0.29];
const LOMBADA_CORTE = Math.log(0.08 / 0.92), LOMBADA_AREA = 160;
const QUASE = 0.64; // nota dos três: nunca basta uma foto só, espera a segunda

/** Pedaços ligados (oito vizinhos) onde serve(i): [[índices]]. */
export function pedacos(serve, minimo) {
  const visto = new Uint8Array(GG), s = [];
  for (let i = 0; i < GG; i++) {
    if (visto[i] || !serve(i)) continue;
    const l = [i];
    visto[i] = 1;
    for (let q = 0; q < l.length; q++) {
      const x = l[q] % G, y = (l[q] - x) / G;
      for (let b = Math.max(0, y - 1); b <= Math.min(G - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(G - 1, x + 1); a++) {
        const k = b * G + a;
        if (!visto[k] && serve(k)) { visto[k] = 1; l.push(k); }
      }
    }
    if (l.length >= minimo) s.push(l);
  }
  return s;
}

/** Junta os traços da mesma linha: [[índices]]. */
function juntarTracos(p) {
  const t = pedacos((i) => p[i] > 0, 14).map((l) => {
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (const i of l) { mx += i % G; my += Math.floor(i / G); }
    mx /= l.length; my /= l.length;
    for (const i of l) { const a = (i % G) - mx, b = Math.floor(i / G) - my; xx += a * a; yy += b * b; xy += a * b; }
    const giro = 0.5 * Math.atan2(2 * xy, xx - yy), v = [Math.cos(giro), Math.sin(giro)]; // direção em que o traço é mais comprido
    let de = Infinity, ate = -Infinity;
    for (const i of l) { const s = ((i % G) - mx) * v[0] + (Math.floor(i / G) - my) * v[1]; de = Math.min(de, s); ate = Math.max(ate, s); }
    return { l, c: [mx, my], v, pontas: [de, ate].map((s) => [mx + v[0] * s, my + v[1] * s]), tam: ate - de + 1 };
  }).sort((a, b) => b.tam - a.tam);
  const dono = t.map((_, i) => i);
  t.forEach((y, j) => {
    for (let k = 0; k < j; k++) {
      const x = t[k], fora = Math.max(...y.pontas.map((q) => Math.abs(-(q[0] - x.c[0]) * x.v[1] + (q[1] - x.c[1]) * x.v[0])));
      const vao = Math.min(...x.pontas.flatMap((a) => y.pontas.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
      if (fora < 3 + 0.04 * vao + 0.05 * y.tam && vao < 25 + 2.5 * Math.max(y.tam, x.tam) && (y.tam < 8 || Math.abs(x.v[0] * y.v[0] + x.v[1] * y.v[1]) > 0.97)) { dono[j] = dono[k]; break; }
    }
  });
  return [...new Set(dono)].map((g) => {
    const m = t.filter((_, i) => dono[i] === g), s = m.flatMap((x) => x.pontas.map((q) => q[0] * m[0].v[0] + q[1] * m[0].v[1])), vao = Math.max(...s) - Math.min(...s);
    const continua = m.reduce((a, x) => a + x.tam, 0) > 0.8 * vao && vao > 60 && Math.max(...m.map((x) => x.tam)) > 0.5 * vao;
    return { l: m.flatMap((x) => x.l), continua };
  });
}

const mediaEm = (p, canal, l) => l.reduce((a, i) => a + sigma(p[canal * GG + i]), 0) / l.length;
/** [x, y, largura, altura] em fração do quadrado. */
export function caixaDe(l) {
  let x0 = G, y0 = G, x1 = 0, y1 = 0;
  for (const i of l) { const x = i % G, y = Math.floor(i / G); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  return [x0 / G, y0 / G, (x1 - x0) / G, (y1 - y0) / G];
}
/** O desenho para a revisão: por dentro, 1 é a pintura gasta; na borda, 3 é o contorno. Os números são as cores de tinta.js. */
export function mapaDe(lista, dentro = 1, borda = 3) {
  const m = new Uint8Array(GG);
  for (const l of lista) for (const i of l) m[i] = 1;
  const c = vizinhos(m, 1, 1);
  for (let i = 0; i < GG; i++) m[i] = m[i] ? dentro : c[i] ? borda : 0;
  return m;
}

/**
 * Linha gasta, ciclofaixa apagada e lombada que aparecem na foto: [{ tipo, conf, caixas, mapa, detalhe }], um por tipo.
 * A lombada é só achada: se a pintura dela está apagada, quem diz é a pessoa.
 */
export function lerPinturas(p) {
  const s = [], por = (tipo, lista, extra) => {
    if (!lista.length) return;
    lista.sort((a, b) => b.conf - a.conf);
    s.push({ tipo, conf: lista[0].conf, caixas: lista.map((o) => caixaDe(o.l)), ...extra(lista) });
  };
  const linhas = juntarTracos(p).filter((o) => o.l.length >= LINHA_AREA).map((o) => ({ ...o, nota: mediaEm(p, 5, o.l) })).filter((o) => o.nota > LINHA_GASTA);
  por('linha', linhas.map((o) => ({ ...o, conf: Math.min(QUASE, o.nota) })), (L) => {
    const amarela = L[0].l.filter((i) => p[GG + i] > 0).length > 0.35 * L[0].l.length; // a cor é a da linha toda: de longe o amarelo clareia
    return { mapa: mapaDe(L.map((o) => o.l)), detalhe: `Linha ${amarela ? 'amarela' : 'branca'} ${L[0].continua ? 'contínua' : 'tracejada'}` };
  });
  const ciclo = pedacos((i) => p[2 * GG + i] > 0, CICLO_AREA).map((l) => ({ l, conf: 0.6, tinta: CICLO_AJUSTE[0] * mediaEm(p, 6, l) + CICLO_AJUSTE[1] })).filter((o) => o.tinta < CICLO_TINTA);
  por('ciclofaixa', ciclo, (L) => ({ mapa: mapaDe(L.map((o) => o.l)) }));
  // a lombada é listrada: fecha os vãos entre as listras, na horizontal
  const lomb = new Uint8Array(GG), junta = new Uint8Array(GG);
  for (let i = 0; i < GG; i++) lomb[i] = p[3 * GG + i] > LOMBADA_CORTE ? 1 : 0;
  for (let y = 0; y < G; y++) for (let x = 0, ultimo = -99; x < G; x++) if (lomb[y * G + x]) {
    if (x - ultimo <= 15) for (let k = ultimo + 1; k < x; k++) junta[y * G + k] = 1;
    junta[y * G + x] = 1; ultimo = x;
  }
  por('lombada', pedacos((i) => junta[i], LOMBADA_AREA).map((l) => ({ l, conf: Math.min(QUASE, Math.max(...l.map((i) => sigma(p[3 * GG + i])))) })), () => ({}));
  return s;
}

/** Quanto da caixa [x, y, largura, altura], em fração do quadrado, é chão (asfalto, paralelepípedo, terra, calçada ou meio-fio). */
export function parteChao(p, [x, y, l, a]) {
  const ponto = (v) => Math.floor(v * G + 0.5), x0 = ponto(x), y0 = ponto(y), x1 = Math.max(ponto(x + l), x0 + 1), y1 = Math.max(ponto(y + a), y0 + 1);
  let n = 0;
  for (let j = Math.max(0, y0); j < Math.min(G, y1); j++) for (let i = Math.max(0, x0); i < Math.min(G, x1); i++) {
    const k = j * G + i;
    for (let c = 8; c < 13; c++) if (p[c * GG + k] > p[7 * GG + k]) { n++; break; }
  }
  return n / ((x1 - x0) * (y1 - y0));
}

/**
 * Há qualquer sinal de faixa de pedestre? Sem isso o detector de faixa, que é pesado, nem roda. O corte é baixo de
 * propósito: em 379 fotos com faixa achada pelo detector, deixou passar 376.
 */
export function podeTerFaixa(p) {
  let n = 0;
  for (let i = 13 * GG; i < 14 * GG; i++) if (p[i] > SINAL_FAIXA && ++n >= PONTOS_FAIXA) return true;
  return false;
}

/** A altura, em fração do quadrado, em que o asfalto começa a aparecer: a rua ao longe. */
export function comecoDaRua(p) {
  for (let y = 0; y < G; y++) {
    let n = 0;
    for (let i = y * G; i < (y + 1) * G; i++) {
      let maior = 7;
      for (let c = 8; c < 13; c++) if (p[c * GG + i] > p[maior * GG + i]) maior = c;
      if (maior === 8) n++;
    }
    if (n >= ASFALTO_NA_LINHA * G) return y / G;
  }
  return 0;
}

/** Quanto da caixa [x, y, largura, altura], em fração do quadrado, o modelo de pintura também vê como faixa de pedestre. */
export function parteFaixa(p, [x, y, l, a]) {
  const x0 = Math.max(0, Math.round(x * G)), y0 = Math.max(0, Math.round(y * G)), x1 = Math.min(G, Math.max(Math.round((x + l) * G), x0 + 1)), y1 = Math.min(G, Math.max(Math.round((y + a) * G), y0 + 1));
  let n = 0;
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) if (p[13 * GG + j * G + i] > 0) n++;
  return n / Math.max(1, (x1 - x0) * (y1 - y0));
}
