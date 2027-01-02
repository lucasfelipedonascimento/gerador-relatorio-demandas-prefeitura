/**
 * Mede a tinta que resta em cada listra de uma faixa de pedestre.
 * A faixa é um retângulo com listras de mesmo tamanho e mesmo espaço. O segmentador (faixa-area.onnx) diz onde ela
 * está. As listras que se veem dão a distância entre elas, já com a perspectiva; conta-se a tinta do retângulo inteiro
 * de cada uma e, onde o espaço mostra que falta uma listra no meio, ela entra como retângulo sem tinta nenhuma.
 * O mesmo cálculo está em Tinta.kt, no app Android: mudou aqui, mude lá.
 */
export const N = 160; // pontos de cada lado do recorte
/** Folga em volta da caixa do detector, a mesma do treino do segmentador. */
export const FOLGA = 0.1;
const NN = N * N, C = (N - 1) / 2;
const MINIMO = 0.3; // contraste mínimo, em fração do contraste forte da própria faixa
const FORA = 3, DENTRO = 0.3; // peso de quem passa da beirada da faixa e de quem fica aquém dela
// contraste atravessando as listras, em fração do asfalto: a vizinhança alta serve às listras de perto, a curta às finas, de longe
const ALTA = 20, CURTA = 4, ESTREITA = 5; // raio de cada uma, em pontos
const PARTE = 0.35, NITIDA = 0.3; // contraste mínimo: na alta, parte do contraste forte da própria faixa; na curta, fixo
const BOA = 0.5; // ao medir, o ponto tem de ter esta fração do contraste da tinta boa da própria listra
const FINA = 3; // altura mínima da listra, em pontos: mais fina que isso, longe, a conta não vale
const ERRO = 0.18; // desvio aceito para a listra estar no lugar, em distâncias entre listras
const LARGURAS = [0.28, 0.7], TIPICA = 0.47; // largura da listra, na mesma medida
const FALTAS = 2; // listras seguidas que podem ter sumido
// para aceitar que falta listra: custo de cada uma, quanto das vistas a grade explica e vantagem sobre a grade sem falta
const PENA = 0.04, EXPLICA = 0.7, VANTAGEM = 0.03, FIRME = 0.5;
const CLARA = 0.06; // ao fundo, a listra tem de ser esta fração mais clara que os vãos dos dois lados
const AJUSTES = [0, -0.05, 0.05, -0.1, 0.1]; // quanto o retângulo pode andar atrás da tinta, em distâncias entre listras
const VAZIA = 0.2; // na ponta, listra quase sem tinta não se distingue de rua sem listra: fica fora
const RESTO = [0.1, 0.75]; // tinta de uma listra quase apagada, que não chega a aparecer no perfil
const LARGURA_MINIMA = 90, ALTURA_MINIMA = 30, ALTURA_EM_PE = 24; // px da faixa na foto: longe demais, a conta não vale; em pé: listras vistas do carro
const LIMITE_MEDIA = 0.65, LIMITE_PIOR = 0.45; // abaixo de um deles, a faixa precisa de pintura
const CERTA_MEDIA = 0.55, CERTA_PIOR = 0.35;
const GASTA = 0.8, GASTA_CERTA = 0.9; // nota do classificador (faixa-estado.onnx)

export const daParaMedir = (largura, altura, andando = false) => largura >= LARGURA_MINIMA && altura >= (andando ? ALTURA_EM_PE : ALTURA_MINIMA);
/** m: a medição e, em `gasta`, a nota do classificador. */
export const precisaPintar = (m) => m.gasta >= GASTA || m.media < LIMITE_MEDIA || m.pior < LIMITE_PIOR;
/** Listras sumidas que bastam para dizer que a faixa está apagada quando a medição do recorte não viu desgaste. */
export const SUMIDAS = 2;
/** A medição sozinha não bastaria: foi o classificador que viu o desgaste. */
export const porAparencia = (m) => m.media >= LIMITE_MEDIA && m.pior >= LIMITE_PIOR;
/** Desgaste tão claro que uma foto só basta. Listra que falta espera a segunda foto. */
export const evidente = (m) => m.gasta >= GASTA_CERTA || m.media < CERTA_MEDIA || (m.pior < CERTA_PIOR && !m.faltam);

/** px: RGBA do recorte com folga. Reduz para N x N pela média da área: [3 canais, N, N], de 0 a 1, como o segmentador espera. */
export function reduzir(px, largura, altura) {
  const pesos = (n) => Array.from({ length: N }, (_, i) => {
    const a = (i * n) / N, b = ((i + 1) * n) / N, l = [];
    for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b)); k++) l.push([k, (Math.min(b, k + 1) - Math.max(a, k)) / (b - a)]);
    return l;
  });
  const colunas = pesos(largura), linhas = pesos(altura), v = new Float32Array(3 * NN);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let r = 0, g = 0, b = 0;
    for (const [j, pj] of linhas[y]) for (const [i, pi] of colunas[x]) {
      const k = (j * largura + i) * 4, p = pi * pj;
      r += px[k] * p; g += px[k + 1] * p; b += px[k + 2] * p;
    }
    const k = y * N + x;
    v[k] = r / 255; v[NN + k] = g / 255; v[2 * NN + k] = b / 255;
  }
  return v;
}

/** Aplica `conta` nas linhas, com o raio `rx`, e depois nas colunas, com o raio `ry`. */
function porEixo(v, rx, ry, conta) {
  const meio = new Float32Array(NN), s = new Float32Array(NN);
  for (let y = 0; y < N; y++) conta(v, meio, y * N, 1, rx);
  for (let x = 0; x < N; x++) conta(meio, s, x, N, ry);
  return s;
}

const media = (v, rx, ry = rx) => porEixo(v, rx, ry, (a, s, inicio, passo, raio) => {
  const em = (i) => a[inicio + (i < 0 ? -i : i >= N ? 2 * N - 2 - i : i) * passo]; // espelha na borda
  let soma = 0;
  for (let i = -raio; i <= raio; i++) soma += em(i);
  for (let i = 0; i < N; i++) { s[inicio + i * passo] = soma / (2 * raio + 1); soma += em(i + raio + 1) - em(i - raio); }
});

/** Maior (sinal 1) ou menor (sinal -1) valor da vizinhança. A fila guarda só quem ainda pode ser o maior. */
const fila = new Int32Array(N);
const extremo = (v, rx, ry, sinal) => porEixo(v, rx, ry, (a, s, inicio, passo, raio) => {
  let de = 0, ate = 0;
  for (let i = 0; i < N + raio; i++) {
    if (i < N) {
      const x = sinal * a[inicio + i * passo];
      while (ate > de && sinal * a[inicio + fila[ate - 1] * passo] <= x) ate--;
      fila[ate++] = i;
    }
    const c = i - raio;
    if (c < 0) continue;
    if (fila[de] < c - raio) de++;
    s[inicio + c * passo] = a[inicio + fila[de] * passo];
  }
});
const crescer = (v, rx, ry = rx) => extremo(v, rx, ry, 1), encolher = (v, rx, ry = rx) => extremo(v, rx, ry, -1);

function quantil(valores, q) {
  const o = Float64Array.from(valores).sort(), p = q * (o.length - 1), i = Math.floor(p);
  return o[i] + (p - i) * ((o[i + 1] ?? o[i]) - o[i]);
}
const somar = (v) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s; };
const virar = (v) => { const s = new v.constructor(NN); for (let i = 0; i < NN; i++) s[(i % N) * N + Math.floor(i / N)] = v[i]; return s; };

/** Só o maior pedaço da área, sem fiapos. */
function maiorPedaco(area) {
  const de = new Int32Array(NN), pilha = [], tamanhos = [0];
  for (let i = 0; i < NN; i++) {
    if (!area[i] || de[i]) continue;
    const r = tamanhos.push(0) - 1;
    de[i] = r; pilha.push(i);
    while (pilha.length) {
      const k = pilha.pop(), x = k % N, y = (k - x) / N;
      tamanhos[r]++;
      for (let b = Math.max(0, y - 1); b <= Math.min(N - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a++) {
        const o = b * N + a;
        if (area[o] && !de[o]) { de[o] = r; pilha.push(o); }
      }
    }
  }
  const maior = tamanhos.indexOf(Math.max(...tamanhos)), s = Uint8Array.from(de, (r) => (r && r === maior ? 1 : 0));
  const lisa = Uint8Array.from(crescer(encolher(s, 7), 7));
  return somar(lisa) > 0.7 * somar(s) ? lisa : s;
}

/** Branco sobre o asfalto, só dentro da área: compara cada ponto com o claro e o escuro da vizinhança (sombra e farol mudam o brilho). */
function separarTinta(v, area) {
  const liso = media(v, 1), chao = media(encolher(liso, 20), 20), topo = media(crescer(liso, 20), 20);
  const contraste = topo.map((t, i) => t - chao[i]), minimo = Math.max(12, MINIMO * quantil(contraste.filter((_, i) => area[i]), 0.8));
  return Uint8Array.from(v, (x, i) => (area[i] && x - chao[i] > Math.max(0.5 * contraste[i], minimo) ? 1 : 0));
}

/**
 * Compara cada ponto só com o que vem antes e depois dele, atravessando as listras (deitadas em `v`), e em proporção à luz
 * do lugar: na sombra, tinta e asfalto escurecem juntos. Devolve os pontos com tinta e o contraste de cada um.
 */
function separarAtravessado(v, area) {
  const liso = media(v, 1), t = new Uint8Array(NN);
  let salto = null;
  for (const raio of [ALTA, CURTA]) {
    const chao = media(encolher(liso, ESTREITA, raio), ESTREITA, raio), topo = media(crescer(liso, ESTREITA, raio), ESTREITA, raio);
    if (raio === ALTA) salto = v.map((x, i) => (x - chao[i]) / (chao[i] + 8));
    const ponto = raio === ALTA ? v : media(v, 3, 0);
    const minimo = raio === ALTA ? Math.max(0.12, PARTE * quantil(topo.map((x, i) => (x - chao[i]) / (chao[i] + 8)).filter((_, i) => area[i]), 0.8)) : NITIDA;
    for (let i = 0; i < NN; i++) if (area[i] && ponto[i] - chao[i] > Math.max(0.5 * (topo[i] - chao[i]), 6, minimo * (chao[i] + 8))) t[i] = 1;
  }
  return { t, salto };
}

/** Direção das listras: a que mais separa linhas com tinta de linhas sem tinta. A inclinação muda de uma ponta à outra (perspectiva). */
function ajustar(t, area) {
  let melhor = { nota: -1, s0: 0, s1: 0 };
  const f = new Float64Array(N), q = new Float64Array(N);
  const testar = (s0, s1) => {
    f.fill(0); q.fill(0);
    for (let y = 0; y < N; y++) {
      const s = s0 + (s1 * (y - C)) / C;
      for (let x = 0; x < N; x++) {
        if (!area[y * N + x]) continue;
        const i = Math.min(N - 1, Math.max(0, Math.floor(y + s * (x - C) + 0.5)));
        q[i]++; f[i] += t[y * N + x];
      }
    }
    const total = somar(q), m = somar(f) / total;
    let dif = 0;
    for (let i = 0; i < N; i++) if (q[i]) dif += q[i] * (f[i] / q[i] - m) ** 2;
    if (dif / total > melhor.nota) melhor = { nota: dif / total, s0, s1 };
  };
  for (let i = -8; i <= 8; i++) for (let j = -4; j <= 4; j++) testar(i / 10, j / 5);
  for (const passo of [0.05, 0.025]) {
    const { s0, s1 } = melhor;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) testar(s0 + i * passo, s1 + 2 * j * passo);
  }
  return melhor;
}

/** Lado da faixa: reta x = a * y + b que passa rente às pontas mais de fora. lado: 1 direita, -1 esquerda. */
function beirada(pontas, lado) {
  const maior = Math.max(...pontas.map((p) => p.peso));
  let melhor = null;
  pontas.forEach((p, i) => pontas.slice(i).forEach((o) => {
    const mesma = p === o;
    if (!mesma && Math.abs(o.y - p.y) < 8) return;
    const a = mesma ? 0 : (o.x - p.x) / (o.y - p.y);
    if (Math.abs(a) > 2) return;
    let custo = mesma ? 2 * maior : 0; // sem inclinação só se nenhuma outra servir
    for (const k of pontas) {
      const r = lado * (k.x - (p.x + a * (k.y - p.y))); // positivo: a ponta passa da reta
      custo += k.peso * Math.min(30, r > 0 ? FORA * r : -DENTRO * r);
    }
    if (!melhor || custo < melhor.custo) melhor = { custo, a, b: p.x - a * p.y };
  }));
  return melhor;
}

// --- listras iguais e à mesma distância: x é a posição na foto (0 a 1), u a posição na rua, k a perspectiva entre as duas
const PERSPECTIVAS = Array.from({ length: 93 }, (_, i) => Math.exp(-2.3 + 0.05 * i));
const paraU = (x, k) => (k * x) / (1 + (k - 1) * x);

/** Listras que se veem no perfil (tinta e pontos em cada altura): [{ de, ate, forca }]. */
function acharBandas(tinta, pontos) {
  const juntar = (v) => v.map((x, i) => 0.6 * (v[i - 1] ?? 0) + x + 0.6 * (v[i + 1] ?? 0));
  const c = juntar(pontos), g = juntar(tinta).map((x, i) => x / Math.max(c[i], 1)), pouco = 0.2 * quantil(c.filter((x) => x > 0), 0.9);
  for (let i = 0; i < 256; i++) if (c[i] < pouco) g[i] = 0;
  const cheias = g.filter((x) => x > 0);
  if (!cheias.length) return [];
  const alto = quantil(cheias, 0.92), corte = Math.max(0.12, 0.33 * alto), bandas = [];
  const maior = (a, b) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, g[i]); return m; };
  const menor = (a, b) => { let m = Infinity; for (let i = a; i < b; i++) m = Math.min(m, g[i]); return m; };
  /** Carro ou sombra podem emendar duas listras: separa no vale entre dois picos. */
  const vale = (a, b) => {
    for (let v = a + 4; v < b - 4; v++) if (g[v] < 0.72 * Math.min(maior(a, v), maior(v, b)) && g[v] === menor(Math.max(a, v - 4), Math.min(b, v + 5))) return v;
    return -1;
  };
  for (let i = 0; i < 256; i++) {
    let fim = i;
    while (fim < 256 && g[fim] > corte) fim++;
    for (let a = i; a < fim;) {
      const v = vale(a, fim), b = v < 0 ? fim : v;
      if (b - a >= 3) bandas.push({ de: a / 256, ate: b / 256, forca: somar(g.slice(a, b)) / (b - a) / alto });
      a = b;
    }
    i = Math.max(fim, i);
  }
  return bandas;
}

/**
 * A perspectiva e a distância que dão um número inteiro a cada listra vista. Número pulado é listra que falta.
 * Devolve { k, T, o, a, dono }: o centro da listra n fica em o + n * T, a largura é a * T; dono: número -> banda.
 */
function numerar(bandas, deitada) {
  const n = bandas.length, borda = bandas.map((b) => b.de < 0.012 || b.ate > 0.988);
  let peso = bandas.map((b, i) => ((b.ate - b.de) * 256) ** 0.25 * b.forca * (borda[i] ? 0.5 : 1));
  const total = somar(peso);
  peso = peso.map((p) => p / total);
  let inteira = null, comFalta = null;
  const c = new Float64Array(n), l = new Float64Array(n), r = new Float64Array(n);
  /** Um número para cada banda; duas no mesmo número: fica a mais forte. */
  const usar = (o, T) => {
    const dono = new Map();
    for (let q = 0; q < n; q++) {
      const x = (c[q] - o) / T, m = Math.round(x), s = l[q] / T;
      r[q] = Math.abs(x - m) * (borda[q] ? 0.6 : 1);
      if (r[q] < ERRO && s < LARGURAS[1] + 0.1 && (s > LARGURAS[0] * 0.5 || borda[q]) && !(peso[dono.get(m)] >= peso[q])) dono.set(m, q);
    }
    return dono;
  };
  for (const k of PERSPECTIVAS) {
    if (deitada && k < 0.95) continue; // listra deitada na foto: a de baixo está sempre mais perto
    bandas.forEach((b, i) => { const x = paraU(b.de, k), y = paraU(b.ate, k); c[i] = (x + y) / 2; l[i] = y - x; });
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < Math.min(i + 3, n); j++) for (let salto = 1; salto <= FALTAS + 1; salto++) {
      let o = c[i], T = (c[j] - c[i]) / salto, dono = new Map();
      for (let vez = 0; vez < 3; vez++) { // numera, ajusta a reta centro = o + n * T por mínimos quadrados e numera de novo
        dono = usar(o, T);
        if (dono.size < 2) break;
        let w = 0, nm = 0, cm = 0, a = 0, b = 0;
        for (const [m, q] of dono) { w += peso[q]; nm += peso[q] * m; cm += peso[q] * c[q]; }
        nm /= w; cm /= w;
        for (const [m, q] of dono) { a += peso[q] * (m - nm) * (c[q] - cm); b += peso[q] * (m - nm) ** 2; }
        T = a / b; o = cm - nm * T;
        if (T <= 0.01) break;
      }
      if (dono.size < 2 || T <= 0.01) continue;
      dono = usar(o, T);
      if (dono.size < 2) continue;
      const v = [...dono.values()], ns = [...dono.keys()].sort((x, y) => x - y), cheias = v.some((q) => !borda[q]) ? v.filter((q) => !borda[q]) : v;
      const a = somar(cheias.map((q) => (peso[q] * l[q]) / T)) / somar(cheias.map((q) => peso[q]));
      if (a < LARGURAS[0] || a > LARGURAS[1]) continue;
      const faltam = ns.at(-1) - ns[0] + 1 - ns.length;
      if (faltam && (ns.some((x, q) => q && x - ns[q - 1] > FALTAS + 1) || somar(v.map((q) => peso[q])) < EXPLICA || faltam > Math.floor(ns.length / 2))) continue;
      let nota = -PENA * faltam - 0.012 * Math.abs(Math.log(k)) - 2 * (a - TIPICA) ** 2;
      for (const q of v) {
        const s = l[q] / T;
        nota += peso[q] * (1 - (r[q] / ERRO) ** 2 - (borda[q] ? 0 : Math.min(1, (s < a ? 0.5 : 1.6) * ((s - a) / a) ** 2)));
      }
      // listra bem visível no meio e sem número: a grade está errada
      const c0 = Math.min(...v.map((q) => c[q])), c1 = Math.max(...v.map((q) => c[q]));
      for (let q = 0; q < n; q++) if (!v.includes(q) && r[q] >= ERRO && bandas[q].forca >= FIRME && c[q] > c0 && c[q] < c1) nota -= peso[q];
      const grade = { nota, k, T, o, a, dono };
      if (faltam) { if (!comFalta || nota > comFalta.nota) comFalta = grade; } else if (!inteira || nota > inteira.nota) inteira = grade;
    }
  }
  return comFalta && (!inteira || comFalta.nota > inteira.nota + VANTAGEM) ? comFalta : inteira;
}

/** Casco convexo dos pontos da área: tapa os buracos deixados pela tinta que sumiu. */
function casco(area) {
  const p = [];
  for (let x = 0; x < N; x++) {
    let a = -1, b = -1;
    for (let y = 0; y < N; y++) if (area[y * N + x]) { if (a < 0) a = y; b = y; }
    if (a >= 0) { p.push([x, a]); if (b > a) p.push([x, b]); }
  }
  const lado = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const meio = (l) => { const h = []; for (const k of l) { while (h.length > 1 && lado(h.at(-2), h.at(-1), k) <= 0) h.pop(); h.push(k); } return h.slice(0, -1); };
  const h = [...meio(p), ...meio([...p].reverse())], s = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) {
    const k = [i % N, Math.floor(i / N)];
    s[i] = h.every((a, j) => lado(a, h[(j + 1) % h.length], k) >= 0) ? 1 : 0;
  }
  return s;
}

/**
 * rgb: saída de reduzir(); area: saída do segmentador, maior que 0 onde é faixa.
 * Devolve { media, pior, listras, faltam, longe, mapa } ou null se não dá para medir. media e pior: tinta que resta, de 0 a 1;
 * faltam: listras que sumiram inteiras; longe: há listra distante demais para medir.
 * mapa, N x N: 1 falta tinta, 2 tem tinta, 3 contorno da listra, 4 longe demais. grade: as contas, para completar a faixa (faixa-inteira.js).
 */
export function medirTinta(rgb, area) {
  const bruta = Uint8Array.from(area, (v) => (v > 0 ? 1 : 0));
  if (somar(bruta) < 0.08 * NN) return null;
  const faixa = maiorPedaco(bruta), larga = Uint8Array.from(crescer(faixa, 6));
  const brilho = Float32Array.from({ length: NN }, (_, i) => 255 * Math.min(rgb[i], rgb[NN + i], rgb[2 * NN + i])); // tinta branca é clara nos três canais
  const perto = separarTinta(brilho, faixa), deitada = ajustar(perto, faixa), emPe = ajustar(virar(perto), virar(faixa)), vira = emPe.nota > deitada.nota;
  const { s0, s1 } = vira ? emPe : deitada, girar = (v) => (vira ? virar(v) : v), w = girar(faixa), claro = girar(brilho);
  const certa = girar(separarTinta(brilho, larga)), { t, salto } = separarAtravessado(claro, girar(larga));
  for (let i = 0; i < NN; i++) t[i] |= certa[i];
  const linha = new Float64Array(NN); // em que linha do centro cai cada ponto
  for (let i = 0; i < NN; i++) { const x = i % N, y = Math.floor(i / N); linha[i] = y + (s0 + (s1 * (y - C)) / C) * (x - C); }

  // lados: em cada altura, onde a área começa e termina
  const andares = Array.from({ length: N / 4 }, () => []);
  for (let i = 0; i < NN; i++) if (w[i]) andares[Math.floor(linha[i] / 4)]?.push(i);
  const esquerda = [], direita = [];
  for (const a of andares) {
    if (a.length < 60) continue;
    const xs = a.map((i) => i % N), peso = Math.sqrt(a.length);
    for (const [q, lista] of [[0.02, esquerda], [0.98, direita]]) {
      const x = quantil(xs, q), ys = a.filter((i) => Math.abs((i % N) - x) < 4).map((i) => Math.floor(i / N));
      if (ys.length) lista.push({ x, y: quantil(ys, 0.5), peso }); // vazio quando a área tem um vão bem na ponta
    }
  }
  if (Math.min(esquerda.length, direita.length) < 5) return null;
  const e = beirada(esquerda, -1), d = beirada(direita, 1);

  const alturas = linha.filter((_, i) => w[i]), l0 = quantil(alturas, 0.004), l1 = quantil(alturas, 0.996);
  const limite = crescer(casco(w), 4), dentro = new Uint8Array(NN), f = new Float64Array(256), q = new Float64Array(256);
  for (let i = 0; i < NN; i++) {
    const x = i % N, y = Math.floor(i / N), de = e.a * y + e.b, ate = d.a * y + d.b, sobra = 0.03 * (ate - de), l = linha[i];
    if (!limite[i] || x < de + sobra || x > ate - sobra) continue;
    dentro[i] = 1;
    if (l < l0 || l >= l1) continue;
    const k = Math.floor(((l - l0) / (l1 - l0)) * 256);
    q[k]++; f[k] += t[i];
  }
  const bandas = acharBandas(f, q), g = bandas.length > 1 ? numerar(bandas, !vira) : null;
  if (!g) return null;

  const largura = g.a * g.T, u = new Float64Array(NN).fill(NaN), ordem = [];
  for (let i = 0; i < NN; i++) {
    const x = (linha[i] - l0) / (l1 - l0);
    if (dentro[i] && x >= -0.08 && x <= 1.08) { u[i] = paraU(x, g.k); ordem.push(i); }
  }
  ordem.sort((a, b) => u[a] - u[b]);
  /** Quantos pontos vêm antes de `x`. */
  const ate = (x) => { let a = 0, b = ordem.length; while (a < b) { const m = (a + b) >> 1; if (u[ordem[m]] < x) a = m + 1; else b = m; } return a; };
  /** Pontos do retângulo centrado em `centro`, com `parte` da largura da listra. */
  const pontos = (centro, parte, tamanho = largura) => ordem.slice(ate(centro - (parte * tamanho) / 2), ate(centro + (parte * tamanho) / 2));
  const fracao = (p) => (p.length ? p.reduce((a, i) => a + t[i], 0) / p.length : 0);
  const fina = (p) => { // longe demais: a conta não vale
    let x0 = N, x1 = 0;
    for (const i of p) { x0 = Math.min(x0, i % N); x1 = Math.max(x1, i % N); }
    return p.length < Math.max(40, FINA * (x1 - x0));
  };
  const desvio = new Map(); // de cada listra vista em relação ao lugar previsto
  for (const n of g.dono.keys()) { const b = bandas[g.dono.get(n)]; desvio.set(n, (paraU(b.de, g.k) + paraU(b.ate, g.k)) / 2 - (g.o + n * g.T)); }
  // ao fundo as listras se emendam no perfil: segue a contagem até onde o lugar previsto for mais claro que os vãos dos dois lados
  const brilhoEm = (centro) => { const p = pontos(centro, 0.3, g.T); return p.length < 12 ? NaN : p.reduce((a, i) => a + claro[i], 0) / p.length; };
  const passo = g.k > 1 ? -1 : 1;
  for (let n = (g.k > 1 ? Math.min : Math.max)(...desvio.keys()); desvio.size < 20; n += passo) {
    let ganho = 0, achado = 0;
    for (const i of [0, -0.08, 0.08, -0.16, 0.16, -0.24, 0.24]) {
      const c = desvio.get(n) + i * g.T, lugar = g.o + (n + passo) * g.T + c;
      const v = brilhoEm(lugar) / Math.max(brilhoEm(lugar - g.T / 2), brilhoEm(lugar + g.T / 2)) - 1;
      if (v > ganho + 0.01) { ganho = v; achado = c; }
    }
    if (ganho < CLARA) break;
    desvio.set(n + passo, achado);
  }
  const ns = [...desvio.keys()].sort((a, b) => a - b), listras = [];
  const longe = [];
  for (let n = ns[0]; n <= ns.at(-1); n++) {
    const lugar = g.o + n * g.T;
    if (desvio.has(n)) {
      // o centro visto escorrega quando a tinta some de um lado: procura em volta o lugar com mais tinta
      let centro = lugar, melhor = -1;
      for (const i of AJUSTES) for (const j of [0, 0.25, 0.5, 0.75, 1]) {
        const c = lugar + desvio.get(n) * j + i * g.T, v = fracao(pontos(c, 0.85));
        if (v > melhor) { melhor = v; centro = c; }
      }
      const p = pontos(centro, 0.8);
      if (p.length < 12) continue;
      if (fina(p)) { longe.push({ n, centro }); continue; }
      // resto fraco de tinta não conta: compara com a tinta boa da própria listra
      const boa = BOA * quantil(p.map((i) => salto[i]), 0.9);
      for (const i of pontos(centro, 1)) if (!certa[i] && salto[i] < boa) t[i] = 0;
      listras.push({ n, centro, tinta: fracao(p) });
      continue;
    }
    // falta uma listra aqui: só conta se houver asfalto no lugar, com o tom dos vãos ao lado, e não um carro ou uma pessoa
    const antes = ns.filter((x) => x < n).at(-1), depois = ns.find((x) => x > n);
    const c = desvio.get(antes) + ((desvio.get(depois) - desvio.get(antes)) * (n - antes)) / (depois - antes), centro = lugar + c, p = pontos(centro, 0.8);
    if (fina(p)) continue;
    const vao = [-0.5, 0.5].flatMap((m) => pontos(lugar + m * g.T + c, (0.8 * (1 - g.a)) / g.a)), tons = (v) => v.map((i) => claro[i]);
    const pintados = [antes, depois].flatMap((x) => pontos(g.o + x * g.T + desvio.get(x), 0.7)).filter((i) => t[i]);
    if (vao.length < 30 || pintados.length < 10) continue;
    const chao = quantil(tons(vao), 0.5), contraste = Math.max(8, quantil(tons(pintados), 0.5) - chao), varia = (v) => quantil(tons(v), 0.9) - quantil(tons(v), 0.1);
    if (Math.abs(quantil(tons(p), 0.5) - chao) < 0.35 * contraste && varia(p) < 1.8 * Math.max(6, varia(vao)) && fracao(p) < 0.25) { listras.push({ n, centro, tinta: 0, sumiu: true }); continue; }
    // quase apagada: sobra um resto de tinta, e no que não é tinta se vê o asfalto, com uma ou outra mancha mais clara
    const resto = AJUSTES.map((i) => { const q = pontos(centro + i * g.T, 0.8); return { centro: centro + i * g.T, q, tinta: fracao(q) }; }).reduce((a, b) => (b.tinta > a.tinta ? b : a));
    const nua = resto.q.filter((i) => !t[i]);
    if (resto.tinta >= RESTO[0] && resto.tinta < RESTO[1] && Math.abs(quantil(tons(nua), 0.5) - chao) < 0.35 * contraste && varia(nua) < Math.max(1.8 * Math.max(6, varia(vao)), 0.6 * contraste)) listras.push({ n, centro: resto.centro, tinta: resto.tinta });
  }
  while (listras.length && listras[0].tinta < VAZIA && !listras[0].sumiu) listras.shift();
  while (listras.length && listras.at(-1).tinta < VAZIA && !listras.at(-1).sumiu) listras.pop();
  if (listras.length < 2) return null;

  let mapa = new Uint8Array(NN);
  const dona = new Int8Array(NN).fill(-1);
  const todas = [...listras, ...longe];
  for (let i = 0; i < NN; i++) {
    dona[i] = todas.findIndex((l) => u[i] >= l.centro - largura / 2 && u[i] < l.centro + largura / 2);
    if (dona[i] >= listras.length) mapa[i] = 4;
    else if (dona[i] >= 0) mapa[i] = todas[dona[i]].sumiu ? 1 : 1 + t[i];
  }
  for (let i = 0; i < NN; i++) {
    if (dona[i] < 0) continue;
    const x = i % N, y = Math.floor(i / N);
    if ((x > 0 && dona[i - 1] !== dona[i]) || (x < N - 1 && dona[i + 1] !== dona[i]) || (y > 0 && dona[i - N] !== dona[i]) || (y < N - 1 && dona[i + N] !== dona[i])) mapa[i] = 3;
  }
  if (vira) mapa = virar(mapa);
  return {
    media: somar(listras.map((l) => l.tinta)) / listras.length, pior: Math.min(...listras.map((l) => l.tinta)), listras: listras.length,
    faltam: listras.filter((l) => l.sumiu).length, longe: longe.length > 0, mapa,
    grade: { vira, s0, s1, e, d, l0, l1, k: g.k, T: g.T, a: g.a, listras: todas.map((l) => ({ n: l.n, centro: l.centro, tinta: l.tinta ?? null, sumiu: !!l.sumiu })) },
  };
}

const CORES = [[0, 0, 0, 0], [192, 23, 155, 165], [95, 207, 106, 165], [0, 90, 255, 255], [225, 229, 238, 150],
  // por dentro e na borda: entulho, lixo, galhos, pichação e mato (descarte.js; as mesmas cores em CONTORNOS, util.js)
  [255, 138, 31, 56], [255, 138, 31, 255], [255, 80, 216, 56], [255, 80, 216, 255], [53, 208, 255, 56], [53, 208, 255, 255],
  [169, 139, 255, 56], [169, 139, 255, 255], [166, 240, 60, 56], [166, 240, 60, 255]]; // antes delas: nada, falta tinta, tem tinta, contorno, longe demais
/** O mapa da medição em RGBA, para desenhar por cima da foto. */
export function pintar(mapa) {
  const px = new Uint8ClampedArray(4 * mapa.length);
  for (let i = 0; i < mapa.length; i++) px.set(CORES[mapa[i]], 4 * i);
  return px;
}
