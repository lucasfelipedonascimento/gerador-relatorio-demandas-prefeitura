/**
 * Completa a faixa de pedestre de um lado ao outro da rua.
 * A medição do recorte (tinta.js) acha as listras que se veem. Aqui as bordas delas, na foto inteira, dão a passagem
 * foto -> rua: t é o número da listra e s vai de uma ponta à outra (0 a 1), as duas frações com o mesmo divisor.
 * A maior listra é o tamanho de todas. Onde falta tinta para chegar nele, ou uma listra inteira, é pintura que falta.
 * Só há listra em cima de rua, e só se diz que uma sumiu se houver tinta mais adiante ou se a faixa já mostrou falha:
 * aí ela segue até o meio-fio do outro lado (a faixa ocupa a pista inteira, CONTRAN, MBST vol. IV, 5.4).
 * O mesmo cálculo está em FaixaInteira.kt, no app Android: mudou aqui, mude lá.
 */
import { N } from '/js/tinta.js';

const C = (N - 1) / 2;
export const LADO_MINIMO = 960; // foto menor que isso é ampliada antes: as medidas em pontos valem para este tamanho
const LONGE = 17, LONGE_SUMIDA = 16, LONGE_VISTA = 10.2; // px por listra: abaixo disso não se mede, não se diz que falta, não se olha
const RUA = 0.65; // parte da listra que precisa estar sobre asfalto para ela existir do outro lado
const NITIDA = 0.06; // quanto a listra é mais clara que os dois lados
const VAZIA = 0.2, DIFERENCA = 0.27;
const PARTE_BOA = 0.45; // fração do contraste da tinta boa que ainda é tinta

const limitar = (x, a, b) => Math.min(b, Math.max(a, x));
const mediana = (v) => quantil(v, 0.5);
function quantil(v, q) {
  const o = Float64Array.from(v).sort(), p = q * (o.length - 1), i = Math.floor(p);
  return o[i] + (p - i) * ((o[i + 1] ?? o[i]) - o[i]);
}
const soma = (v) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s; };
const mediaDe = (v) => soma(v) / v.length;
const passos = (a, b, n) => Float64Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

// --- matrizes 3 x 3, em linha
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function vezes(a, b) {
  const r = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
function inversa(m) {
  const [a, b, c, d, e, f, g, h, i] = m, det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det);
}
/** Sistema linear pequeno, por eliminação com troca de linhas. m: n x n em linha. */
function resolverSistema(m, y) {
  const n = y.length, a = Float64Array.from(m), b = Float64Array.from(y);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let l = c + 1; l < n; l++) if (Math.abs(a[l * n + c]) > Math.abs(a[p * n + c])) p = l;
    if (Math.abs(a[p * n + c]) < 1e-300) return null;
    if (p !== c) { for (let j = 0; j < n; j++) [a[c * n + j], a[p * n + j]] = [a[p * n + j], a[c * n + j]]; [b[c], b[p]] = [b[p], b[c]]; }
    for (let l = c + 1; l < n; l++) {
      const f = a[l * n + c] / a[c * n + c];
      if (f) { for (let j = c; j < n; j++) a[l * n + j] -= f * a[c * n + j]; b[l] -= f * b[c]; }
    }
  }
  for (let c = n - 1; c >= 0; c--) { for (let j = c + 1; j < n; j++) b[c] -= a[c * n + j] * b[j]; b[c] /= a[c * n + c]; }
  return b;
}
/** Passagem de (s, t) para a foto a partir de pontos conhecidos dos dois lados, por mínimos quadrados. */
function homografia(de, para, w, h) {
  const A = new Float64Array(64), y = new Float64Array(8);
  for (let i = 0; i < de.length; i++) {
    const [s, t] = de[i], X = para[i][0] / w, Y = para[i][1] / h;
    for (const [l, v] of [[[s, t, 1, 0, 0, 0, -s * X, -t * X], X], [[0, 0, 0, s, t, 1, -s * Y, -t * Y], Y]]) {
      for (let a = 0; a < 8; a++) { y[a] += l[a] * v; for (let b = 0; b < 8; b++) A[a * 8 + b] += l[a] * l[b]; }
    }
  }
  const r = resolverSistema(A, y);
  return r && [r[0] * w, r[1] * w, r[2] * w, r[3] * h, r[4] * h, r[5] * h, r[6], r[7], 1];
}

/** Desfoque gaussiano de raio 4 (desvio 1). */
function desfocar(v, w, h) {
  const g = passos(-4, 4, 9).map((x) => Math.exp(-x * x / 2)), total = soma(g), a = new Float32Array(w * h), b = new Float32Array(w * h);
  const dobra = (i, n) => (i < 0 ? -i : i >= n ? 2 * n - 2 - i : i);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    if (x > 3 && x < w - 4) for (let j = -4; j <= 4; j++) s += g[j + 4] * v[y * w + x + j];
    else for (let j = -4; j <= 4; j++) s += g[j + 4] * v[y * w + dobra(x + j, w)];
    a[y * w + x] = s / total;
  }
  for (let y = 0; y < h; y++) for (let j = -4; j <= 4; j++) {
    const l = dobra(y + j, h) * w, p = g[j + 4] / total;
    for (let x = 0; x < w; x++) b[y * w + x] += p * a[l + x];
  }
  return b;
}

/** Cantos das listras medidas no recorte: [s, t] e o ponto na foto. */
function cantos({ vira, s0, s1, e, d, l0, l1, k, T, a, listras }, [x1, y1, x2, y2]) {
  const S = [], D = [];
  for (const l of listras) for (const b of [-a / 2, a / 2]) {
    const u = l.centro + b * T, x = u / (k - (k - 1) * u), L = l0 + x * (l1 - l0);
    [e, d].forEach((lado, s) => {
      let y = L, X = 0;
      for (let i = 0; i < 20; i++) { X = lado.a * y + lado.b; y = (L - (s0 - s1) * (X - C)) / (1 + (s1 * (X - C)) / C); }
      const [px, py] = vira ? [y, X] : [X, y];
      S.push([s, l.n + b]); D.push([x1 + ((px + 0.5) / N) * (x2 - x1), y1 + ((py + 0.5) / N) * (y2 - y1)]);
    });
  }
  return [S, D];
}

class Faixa {
  /** claro: o menor canal de cada ponto; alto: altura da foto inteira; rua(x, y): há asfalto ali. */
  constructor(claro, w, h, grade, recorte, alto, rua) {
    this.v = desfocar(claro, w, h); this.w = w; this.h = h; this.rua = rua;
    [this.S0, this.D0] = cantos(grade, recorte);
    this.a = this.a0 = grade.a; this.reto = 1;
    this.meio = (h - alto / 2) / h - 0.5; this.foco = w / h; // centro da lente e foco (~ largura da foto)
    this.ns = []; this.E = [];
  }
  ler(x, y) {
    const { v, w, h } = this;
    if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) return -1;
    const i = Math.min(w - 2, Math.floor(x)), j = Math.min(h - 2, Math.floor(y)), a = x - i, b = y - j, k = j * w + i;
    return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + w] * (1 - a) + v[k + w + 1] * a) * b;
  }
  dentro(x, y, f = 3) { return x >= f && x <= this.w - 1 - f && y >= f && y <= this.h - 1 - f; }
  /** (s, t) -> ponto da foto */
  foto(s, t) { const H = this.H, d = H[6] * s + H[7] * t + H[8]; return [(H[0] * s + H[1] * t + H[2]) / d, (H[3] * s + H[4] * t + H[5]) / d]; }
  /** ponto da foto -> (s, t) */
  chao(x, y) { const G = this.G, a = x / this.w - 0.5, b = y / this.h - 0.5, d = G[6] * a + G[7] * b + G[8]; return [(G[0] * a + G[1] * b + G[2]) / d, (G[3] * a + G[4] * b + G[5]) / d, d]; }
  lerEm(s, t) { const [x, y] = this.foto(s, t); return this.ler(x, y); }
  naFrente(k) { return this.H[6] * 0.5 + this.H[7] * k + 1 > 0.02; }

  por(x, b) {
    this.x = x; this.b = b; this.a = limitar(x[5], 0.27, 0.6);
    this.G = [b[0], b[1], b[2], x[0], x[1], x[2], x[3], x[4], 1];
    const H = inversa(vezes(this.G, [1 / this.w, 0, -0.5, 0, 1 / this.h, -0.5, 0, 0, 1]));
    this.H = H.map((v) => v / H[8]);
  }
  estado() { return { x: this.x, b: this.b, B: this.B, E: this.E, custo: this.custo, ns: this.ns }; }
  voltar(g) { Object.assign(this, g); this.por(g.x, g.b); }

  /** Beiradas de partida, das listras já medidas no recorte. */
  retas(ns, n = 40) {
    const R = [];
    for (const k of ns) {
      const [A, B] = [-1, 1].map((g) => this.D0.filter((_, i) => Math.abs(this.S0[i][1] - k - (g * this.a0) / 2) < 1e-6));
      const r = [-1, 1].map((g) => ({ k, b: (g * this.a0) / 2, p: new Float64Array(2 * n), d: new Float64Array(2 * n), passo: new Float64Array(n) }));
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, p = [A, B].map(([o, f]) => [o[0] + (f[0] - o[0]) * u, o[1] + (f[1] - o[1]) * u]);
        const dx = p[1][0] - p[0][0], dy = p[1][1] - p[0][1], c = Math.hypot(dx, dy);
        r.forEach((q, j) => { q.p[2 * i] = p[j][0]; q.p[2 * i + 1] = p[j][1]; q.d[2 * i] = dx / c; q.d[2 * i + 1] = dy / c; q.passo[i] = c / this.a0; });
      }
      R.push(...r);
    }
    return R;
  }
  previstas(ns, n = 40) {
    const R = [];
    for (const k of ns) for (const b of [-this.a / 2, this.a / 2]) {
      const q = { k, b, p: new Float64Array(2 * n), d: new Float64Array(2 * n), passo: new Float64Array(n) };
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, [x, y] = this.foto(u, k + b), [x2, y2] = this.foto(u, k + b + 0.05), c = Math.hypot(x2 - x, y2 - y);
        q.p[2 * i] = x; q.p[2 * i + 1] = y; q.d[2 * i] = (x2 - x) / (c + 1e-9); q.d[2 * i + 1] = (y2 - y) / (c + 1e-9); q.passo[i] = c / 0.05;
      }
      R.push(q);
    }
    return R;
  }
  tamanho(k) { return mediana(this.previstas([k])[0].passo); }

  /** Onde a beirada de cada listra aparece de verdade: o maior salto de claro para escuro perto do lugar previsto. [{ k, b, x, y, passo, f }] */
  bordas(R, alcance) {
    const M = 41, W = 4, O = [];
    for (const { k, b, p, d, passo } of R) {
      const n = passo.length, al = typeof alcance === 'number' ? alcance : alcance.get(k), sinal = -Math.sign(b), cru = new Float64Array(n * M), ok = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        ok[i] = this.dentro(p[2 * i], p[2 * i + 1]) && passo[i] > 5 ? 1 : 0;
        for (let j = 0; j < M; j++) {
          const e = (-1 + (2 * j) / (M - 1)) * al * passo[i], c = this.ler(p[2 * i] + d[2 * i] * e, p[2 * i + 1] + d[2 * i + 1] * e);
          cru[i * M + j] = c; if (c < 0) ok[i] = 0;
        }
      }
      const z = new Float64Array(M), g = new Float64Array(M);
      for (let i = 0; i < n; i++) {
        if (!ok[i]) continue;
        const a = Math.max(0, i - 1) * M, c = Math.min(n - 1, i + 1) * M;
        for (let j = 0; j < M; j++) z[j] = (cru[a + j] + cru[i * M + j] + cru[c + j]) / 3;
        const luz = mediana(z) + 8;
        let topo = -9, melhor = W, f = -Infinity;
        for (let j = W; j < M - W; j++) { g[j] = (sinal * (z[j + W] - z[j - W])) / luz; topo = Math.max(topo, g[j]); }
        for (let j = W; j < M - W; j++) { const v = g[j] - 0.1 * Math.abs(-1 + (2 * j) / (M - 1)) * Math.max(topo, 0); if (v > f) { f = v; melhor = j; } }
        if (f <= 0.1) continue;
        const e = (-1 + (2 * melhor) / (M - 1)) * al * passo[i];
        O.push({ k, b, x: p[2 * i] + d[2 * i] * e, y: p[2 * i + 1] + d[2 * i + 1] * e, passo: passo[i], f });
      }
    }
    return O;
  }

  /** Onde cada listra começa e termina, em três alturas dela. cortada: a tinta vai até a beira da foto. */
  pontas(ns) {
    const M = 301, u = passos(-1, 2, M), saida = [];
    for (const k of ns) {
      const vz = Float64Array.from(u, (s) => (this.lerEm(s, k - 0.5) + this.lerEm(s, k + 0.5)) / 2), achadas = [];
      for (const alt of [-0.28, 0, 0.28]) {
        const T = k + alt * this.a, bruto = new Float64Array(M), ok = new Uint8Array(M), P = [];
        for (let i = 0; i < M; i++) {
          const c = (this.lerEm(u[i], T - 0.1 * this.a) + this.lerEm(u[i], T) + this.lerEm(u[i], T + 0.1 * this.a)) / 3, p = this.foto(u[i], T);
          P.push(p); ok[i] = this.dentro(p[0], p[1]) && c > 0 && vz[i] > 0 ? 1 : 0; bruto[i] = ok[i] ? (c - vz[i]) / (vz[i] + 8) : 0;
        }
        const z = bruto.map((_, i) => { let s = 0; for (let j = -2; j <= 2; j++) s += bruto[i + j] ?? 0; return s / 5; });
        const visto = z.filter((_, i) => ok[i]), m = visto.length > 30 ? quantil(visto, 0.7) : 0;
        if (m < 0.12) continue;
        // pedaços de tinta; falha no meio é desgaste, mas só junta se o vão for menor que os pedaços
        let G = [];
        for (let i = 0; i < M; i++) if (z[i] > 0.45 * m) { const g = G.at(-1); if (g && i - g[1] <= 4) { g[1] = i; g[2]++; } else G.push([i, i, 1]); }
        G = G.filter((g) => g[2] >= 8);
        if (!G.length) continue;
        let q = 0;
        G.forEach((g, i) => { if (g[2] > G[q][2]) q = i; });
        let [de, ate] = G[q];
        for (const o of G.slice(q + 1)) if (o[0] - ate < Math.min(25, 2 * o[2])) ate = o[1];
        for (const o of G.slice(0, q).reverse()) if (de - o[1] < Math.min(25, 2 * o[2])) de = o[0];
        for (const [i, lado] of [[de, 0], [ate, 1]]) { const viz = i + (lado ? 6 : -6); achadas.push({ k, s: u[i], lado, x: P[i][0], y: P[i][1], cortada: !(viz >= 0 && viz < M && ok[viz]) }); }
      }
      // em cada lado da listra vale a altura em que a tinta vai mais longe: nas outras, a ponta foi comida
      for (const lado of [0, 1]) {
        const r = achadas.filter((a) => a.lado === lado), v = (a) => (lado ? a.s : -a.s), m = Math.max(...r.map(v));
        saida.push(...r.filter((a) => v(a) > m - 0.05));
      }
    }
    return saida;
  }

  /** Os lados da faixa, com a perspectiva x. Presos às pontas vistas (a mais de fora manda) e ao ângulo reto entre listra e travessia, pela lente da câmera. */
  largo(x, b) {
    const livres = this.E.filter((e) => !e.cortada), E = this.E.length ? livres : [], L = [];
    const juntar = (X, Y, s, w) => { const p = [X / this.w - 0.5, Y / this.h - 0.5, 1], D = p[0] * x[3] + p[1] * x[4] + 1; L.push({ p, y: s * D, w, s }); };
    this.D0.forEach(([X, Y], i) => { if (this.base.includes(Math.round(this.S0[i][1]))) juntar(X, Y, this.S0[i][0], X < 0.035 * this.w || X > 0.965 * this.w ? 0.03 : 0.12); });
    const n0 = L.length;
    for (const e of E) juntar(e.x, e.y, e.lado, 1);
    // ponto de fuga dos lados: no horizonte (divisor zero), a 90 graus do das listras
    const hz = [x[3], x[4], 1], vs = cruz([x[0], x[1], x[2]], hz), f = this.foco, c = this.meio;
    let vt = cruz([vs[0], (vs[1] - c * vs[2]) / (f * f), (-c * (vs[1] - c * vs[2])) / (f * f) + vs[2]], hz);
    const norma = Math.hypot(...vt) + 1e-12;
    vt = vt.map((v) => (v / norma) * this.reto);
    for (let vez = 0; vez < 30; vez++) {
      const A = new Float64Array(9), y = new Float64Array(3);
      const por = (p, v, w) => { for (let i = 0; i < 3; i++) { y[i] += w * p[i] * v; for (let j = 0; j < 3; j++) A[i * 3 + j] += w * p[i] * p[j]; } };
      L.forEach((l, i) => {
        const r = l.p[0] * b[0] + l.p[1] * b[1] + b[2] - l.y;
        por(l.p, l.y, i < n0 ? l.w : (l.w * ((l.s === 0 ? -r : r) > 0 ? 1 : 0.15)) / Math.sqrt(1 + (r / 0.03) ** 2));
      });
      por(vt, 0, 1);
      b = resolverSistema(A, y) || b;
    }
    return b;
  }

  /** Ajusta a perspectiva às bordas. Beirada roída fica para dentro da listra: pesa menos que a que passa. preso: horizonte fixo. nova: listra recém-achada, que precisa conseguir puxar a conta. */
  resolver(B, x0, preso = null, nova = null) {
    const n = B.length, F2 = (nova === null ? 0.5 : 5) ** 2, livres = preso === null ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 5], m = livres.length;
    const P = new Float64Array(2 * n), K = new Float64Array(n), G = new Float64Array(n), W = new Float64Array(n);
    B.forEach((q, i) => {
      P[2 * i] = q.x / this.w - 0.5; P[2 * i + 1] = q.y / this.h - 0.5; K[i] = q.k; G[i] = Math.sign(q.b);
      W[i] = (q.passo * Math.sqrt(Math.min(q.f, 0.6)) * (nova === q.k ? 2 : 1)) / (1 + 0.03 * q.passo);
    });
    const custoDe = (x) => {
      let c = F2 * Math.log(1 + ((x[5] - 0.47) * 6) ** 2 / F2);
      for (let i = 0; i < n; i++) {
        let r = (P[2 * i] * x[0] + P[2 * i + 1] * x[1] + x[2]) / (P[2 * i] * x[3] + P[2 * i + 1] * x[4] + 1) - K[i] - (G[i] * x[5]) / 2;
        r *= W[i] * (G[i] * r < 0 ? 0.3 : 1); c += F2 * Math.log(1 + (r * r) / F2);
      }
      return c / 2;
    };
    let x = Float64Array.from(x0), custo, amorte = 1e-3;
    if (preso !== null) x[4] = preso;
    custo = custoDe(x);
    const J = new Float64Array(6);
    for (let vez = 0; vez < 60; vez++) {
      const A = new Float64Array(m * m), y = new Float64Array(m);
      const somar = (r, w) => { for (let a = 0; a < m; a++) { const ja = J[livres[a]]; y[a] -= w * ja * r; for (let b = 0; b <= a; b++) A[a * m + b] += w * ja * J[livres[b]]; } };
      for (let i = 0; i < n; i++) {
        const a = P[2 * i], b = P[2 * i + 1], D = a * x[3] + b * x[4] + 1, t = (a * x[0] + b * x[1] + x[2]) / D;
        let r = t - K[i] - (G[i] * x[5]) / 2;
        const e = W[i] * (G[i] * r < 0 ? 0.3 : 1);
        r *= e;
        J[0] = (e * a) / D; J[1] = (e * b) / D; J[2] = e / D; J[3] = (-e * t * a) / D; J[4] = (-e * t * b) / D; J[5] = (-e * G[i]) / 2;
        somar(r, 1 / (1 + (r * r) / F2));
      }
      J.fill(0); J[5] = 6;
      const r5 = (x[5] - 0.47) * 6;
      somar(r5, 1 / (1 + (r5 * r5) / F2));
      for (let a = 0; a < m; a++) for (let b = a + 1; b < m; b++) A[a * m + b] = A[b * m + a];
      let andou = false, ganho = 0;
      for (let tenta = 0; tenta < 12; tenta++) {
        const Q = Float64Array.from(A);
        for (let a = 0; a < m; a++) Q[a * m + a] += amorte * (A[a * m + a] + 1e-12);
        const d = resolverSistema(Q, y);
        if (d) {
          const nx = Float64Array.from(x);
          livres.forEach((l, a) => { nx[l] += d[a]; });
          const c = custoDe(nx);
          if (c < custo) { ganho = custo - c; x = nx; custo = c; amorte = Math.max(1e-9, amorte / 5); andou = true; break; }
        }
        amorte *= 4;
      }
      if (!andou || ganho < 1e-9 * (custo + 1e-12)) break;
    }
    return [x, (2 * custo) / n];
  }

  ajustar(ns, { voltas = 4, alcance = 0.2, comeco = false, nova = null } = {}) {
    if (comeco) {
      const i = this.S0.map((_, j) => j).filter((j) => ns.includes(Math.round(this.S0[j][1]))), H = homografia(i.map((j) => this.S0[j]), i.map((j) => this.D0[j]), this.w, this.h);
      if (!H) return false;
      const G = inversa(vezes([1 / this.w, 0, -0.5, 0, 1 / this.h, -0.5, 0, 0, 1], H)), g = G.map((v) => v / G[8]);
      this.base = [...ns]; this.E = []; this.por([g[3], g[4], g[5], g[6], g[7], this.a0], [g[0], g[1], g[2]]);
    }
    for (let it = 0; it < voltas; it++) {
      const primeira = comeco && it === 0, B = this.bordas(primeira ? this.retas(ns) : this.previstas(ns), primeira ? 0.25 : it === 0 ? alcance : 0.18);
      if (B.length < 20) return false;
      const [x, custo] = this.resolver(B, this.x, null, it === 0 ? nova : null);
      this.custo = custo; this.por(x, this.b); this.E = this.pontas(ns); this.por(x, this.largo(x, this.b)); this.B = B;
    }
    return true;
  }

  /** Quanto da listra k tem as duas beiradas perto de onde a conta prevê (0 a 1), entre os pontos que aparecem na foto; e o desvio. */
  certas(k, alcance = 0.3) {
    const R = this.previstas([k]), B = this.bordas(R, alcance), vistos = R.map((r) => { let n = 0; for (let i = 0; i < r.passo.length; i++) n += this.dentro(r.p[2 * i], r.p[2 * i + 1]); return n; });
    if (Math.min(...vistos) < 8 || B.length < 6) return [0, 0];
    const d = B.map((q) => this.chao(q.x, q.y)[1] - k - (Math.sign(q.b) * this.a) / 2);
    let melhor = [0, 0];
    for (let i = 0; i <= 10; i++) {
      const m = -0.4 + 0.08 * i;
      if (Math.abs(m) > alcance - 0.05 + 1e-9) continue;
      const f = [-1, 1].map((g, j) => B.filter((q, l) => Math.sign(q.b) === g && Math.abs(d[l] - m) < 0.08).length / vistos[j]), v = Math.min(...f) > 0.15 ? (f[0] + f[1]) / 2 : 0;
      if (v - 0.1 * Math.abs(m) > melhor[0]) melhor = [v, m];
    }
    return melhor;
  }

  /** Parte da listra k, no que aparece na foto, que está em cima de rua; e a parte que aparece. */
  naRua(k) {
    let vistos = 0, rua = 0;
    for (const s of passos(0.03, 0.97, 30)) for (const t of passos(-0.5, 0.5, 7)) {
      const [x, y] = this.foto(s, k + t * this.a);
      if (this.dentro(x, y, 1)) { vistos++; rua += this.rua(x, y); }
    }
    return [vistos > 10 ? rua / vistos : 0, vistos / 210];
  }

  /** Entre as perspectivas que servem às listras boas, as que combinam com os restos de tinta do outro lado da rua. */
  guiar() {
    const { w, h, v } = this, x0 = this.x, b0 = this.b, k0 = Math.min(...this.ns), pontos = [];
    if (!this.colunas) { // soma acumulada de cada coluna, para a média na vertical
      this.colunas = new Float64Array((h + 1) * w);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.colunas[(y + 1) * w + x] = this.colunas[y * w + x] + v[y * w + x];
    }
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const [s, t, d] = this.chao(x, y);
      if (!(s > -0.05 && s < 1.05 && t < k0 - 0.3 && d > 0) || !this.rua(x, y)) continue;
      const passo = 1 / Math.max(Math.abs(this.chao(x, y + 1)[1] - t), 1e-4);
      if (passo <= 7 || passo >= 400) continue;
      const r = Math.floor(2 ** (Math.round(Math.log2(passo) * 2) / 2) * 0.55) | 1, de = Math.max(0, y - r), ate = Math.min(h, y + r + 1);
      const f = (this.colunas[ate * w + x] - this.colunas[de * w + x]) / (ate - de);
      pontos.push(x / w - 0.5, y / h - 0.5, limitar((v[y * w + x] - f) / (f + 8), -0.25, 0.25), 1 / passo);
    }
    const n = pontos.length / 4;
    if (n < 300) return [];
    const q = Float64Array.from(pontos), L = [], marca = new Float64Array(n);
    let total = 0, mz = 0, zz = 0;
    for (let i = 0; i < n; i++) { total += q[4 * i + 3]; mz += q[4 * i + 3] * q[4 * i + 2]; }
    mz /= total;
    for (let i = 0; i < n; i++) zz += q[4 * i + 3] * (q[4 * i + 2] - mz) ** 2;
    for (const lado of [-1, 1]) {
      let x = x0;
      for (let passo = lado < 0 ? 0 : 1; passo <= 32; passo++) {
        const dc = lado * 0.0125 * passo, r = this.resolver(this.B, x, x0[4] + dc);
        x = r[0];
        if (r[1] > this.custo * 1.6 + 0.02 || !(x[5] > 0.3 && x[5] < 0.6)) continue;
        let mw = 0, ww = 0, wz = 0;
        for (let i = 0; i < n; i++) {
          const a = q[4 * i], b = q[4 * i + 1], t = (a * x[0] + b * x[1] + x[2]) / (a * x[3] + b * x[4] + 1);
          marca[i] = limitar((x[5] / 2 - Math.abs(t - Math.round(t))) / 0.08, -1, 1); mw += q[4 * i + 3] * marca[i];
        }
        mw /= total;
        for (let i = 0; i < n; i++) { const d = marca[i] - mw, p = q[4 * i + 3]; ww += p * d * d; wz += p * d * (q[4 * i + 2] - mz); }
        const combina = wz / total / Math.sqrt((ww / total) * (zz / total) + 1e-9);
        L.push({ combina, dc, x, nota: combina - 0.15 * (r[1] / Math.max(this.custo, 1e-6) - 1) });
      }
    }
    const C = []; // até 8 perspectivas diferentes, as que mais combinam
    for (const l of L.sort((a, b) => b.nota - a.nota)) {
      if (l.combina > 0.12 && l.nota > 0.08 && C.every((c) => Math.abs(c.dc - l.dc) > 0.03)) C.push(l);
      if (C.length === 8) break;
    }
    return C.map((c) => [c.x, this.largo(c.x, b0)]);
  }

  /** Claro da listra k em relação aos vãos dos dois lados, ponto a ponto, só no que aparece na foto. */
  forca(k) {
    const u = passos(0.02, 0.98, 80), T = passos(-0.42, 0.42, 9), V = passos(-0.3, 0.3, 5), z = [];
    for (const s of u) {
      const lados = [-0.5, 0.5].map((m) => { const g = Array.from(V, (d) => this.lerEm(s, k + m + d * (1 - this.a))); return g.every((x) => x >= 0) ? mediana(g) : NaN; }).filter((x) => x >= 0);
      if (!lados.length) continue;
      const chao = mediaDe(lados);
      for (const t of T) { const [x, y] = this.foto(s, k + t * this.a); if (this.dentro(x, y, 1)) z.push((this.ler(x, y) - chao) / (chao + 8)); }
    }
    return z;
  }

  /** A primeira marca de tinta depois das listras achadas tem que ter a grossura delas e cair num lugar de listra (+1). Grossa demais (-1): perspectiva errada. */
  igual() {
    let k0 = this.ns.reduce((a, b) => (this.tamanho(b) > this.tamanho(a) ? b : a));
    while (this.ns.includes(k0 - 1)) k0--; // última listra do grupo de perto, sem falha no meio
    const u = passos(0.03, 0.97, 50), T = [], Q = [];
    for (let i = 0; i < 160; i++) {
      const t = k0 - 0.6 - 0.04 * i;
      if (!this.naFrente(t)) break;
      const vistos = [], larguras = [];
      let rua = 0;
      for (const s of u) { const p = this.foto(s, t), o = this.foto(s, t + 1); larguras.push(Math.hypot(o[0] - p[0], o[1] - p[1])); if (this.dentro(p[0], p[1], 1)) { vistos.push(this.ler(p[0], p[1])); rua += this.rua(p[0], p[1]); } }
      if (vistos.length < 12 || rua / vistos.length < 0.6 || mediana(larguras) < 14) break;
      T.push(t); Q.push(mediana(vistos));
    }
    if (T.length < 20) return 0;
    const ch = quantil(Q, 0.3), firme = this.ns.map((k) => [this.certas(k, 0.15)[0], k]).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
    const alto = mediana(this.forca(firme)), r = Q.map((x) => (x - ch) / (ch + 8));
    for (let i = 0; i < T.length;) {
      if (r[i] < 0.4 * alto) { i++; continue; }
      let j = i, topo = r[i];
      while (j + 1 < T.length && r[j + 1] > 0.5 * topo) { j++; topo = Math.max(topo, r[j]); }
      const p = r.indexOf(topo, i);
      let a = p;
      while (a > 0 && r[a - 1] > 0.5 * r[p]) a--;
      const g = (j - a + 1) * 0.04;
      i = j + 1;
      if (g < 0.15) continue;
      if (j >= T.length - 1 || a === 0) return 0; // cortada pelo fim da rua: não dá para medir
      const m = (T[a] + T[j]) / 2;
      this.longe = Math.round(m);
      return g > 1.3 * this.a ? -1 : g > 0.5 * this.a && Math.abs(m - Math.round(m)) < 0.25 ? 1 : 0;
    }
    return 0;
  }

  /** Acerta a perspectiva pela listra k, do outro lado da rua, e a põe na conta. */
  afinar(k) {
    const x0 = this.x, b0 = this.b;
    let melhor = null;
    for (let i = -6; i <= 6; i++) {
      const [x] = this.resolver(this.B, x0, x0[4] + 0.004 * i);
      this.por(x, b0);
      const [v, m] = this.certas(k, 0.3), nota = v - 2 * Math.abs(m);
      if (v >= 0.5 && (!melhor || nota > melhor.nota)) melhor = { nota, x };
    }
    if (!melhor || melhor.nota < 0.3) { this.por(x0, b0); return; }
    this.por(melhor.x, this.largo(melhor.x, b0));
    this.ns = [...this.ns, k].sort((a, b) => a - b);
  }

  /** Avança uma listra por vez, para os dois lados, refazendo a conta a cada uma confirmada. */
  avancar() {
    for (const passo of [-1, 1]) {
      let k = passo > 0 ? Math.max(...this.ns) : Math.min(...this.ns), falhas = 0;
      while (falhas < (passo < 0 ? 3 : 2) && this.ns.length < 22) {
        k += passo;
        if (this.ns.includes(k)) continue;
        if (this.tamanho(k) < 8 || !this.naFrente(k)) break;
        if (this.naRua(k)[0] < 0.6) break; // acabou a rua: barro, calçada ou meio-fio
        const [v, m] = this.certas(k, 0.45);
        if (v < (Math.abs(m) < 0.17 ? 0.35 : 0.6)) { falhas++; continue; }
        const g = this.estado(), ns = [...this.ns, k].sort((a, b) => a - b);
        const serve = this.ajustar(ns, { voltas: 3, alcance: new Map(ns.map((z) => [z, z === k ? Math.abs(m) + 0.12 : 0.18])), nova: k });
        if (!serve || this.certas(k, 0.2)[0] < 0.3 || this.custo > 2.5 * g.custo + 0.05) { this.voltar(g); falhas++; continue; }
        falhas = 0; this.ns = ns;
      }
    }
  }

  /** Começa pelas listras de perto, as mais nítidas, e leva até o fim cada perspectiva possível; fica a que mais explica. */
  crescer() {
    const tam = new Map(this.ns.map((k) => [k, mediana(this.retas([k])[0].passo)])), o = [...this.ns].sort((a, b) => tam.get(b) - tam.get(a)), feitos = new Set();
    let melhor = null;
    for (const grupo of [o.slice(0, 3), o.slice(0, 4), o.slice(0, 5), o.slice(1, 4), o]) {
      const c = [...grupo].sort((a, b) => a - b), chave = c.join();
      if (feitos.has(chave)) continue;
      feitos.add(chave);
      if (c.length < 2 || !this.ajustar(c, { comeco: true })) continue;
      this.ns = c; this.avancar();
      const g0 = this.estado();
      for (const r of [null, ...this.guiar()]) {
        this.voltar(g0);
        if (r) { this.por(...r); this.avancar(); }
        let igual = this.igual();
        const [v, m] = igual < 0 ? this.certas(this.longe, 0.45) : [0, 0];
        if (v >= 0.7 && Math.abs(m) < 0.1) igual = 1; // as duas beiradas estão no lugar: o borrão é que engrossou a marca
        if (igual > 0 && !this.ns.includes(this.longe)) this.afinar(this.longe);
        const q = new Map(this.ns.map((k) => [k, this.certas(k, 0.15)[0]])), vazias = Math.max(...this.ns) - Math.min(...this.ns) + 1 - this.ns.length;
        const nota = soma([...q.values()]) - 0.2 * vazias - (this.a > 0.3 && this.a < 0.6 ? 0 : 1.5) + igual;
        if (!melhor || nota > melhor.nota) melhor = { nota, estado: this.estado(), q };
      }
    }
    if (!melhor) return false;
    this.voltar(melhor.estado); this.q = melhor.q;
    return true;
  }

  /** A maior listra é o modelo de todas: de onde até onde ela vai e quanto ocupa do espaço, na medida da rua. */
  igualar() {
    const naRua = this.E.map((e) => this.chao(e.x, e.y)[0]), fim = [0, 1].map((lado) => {
      const sinal = lado ? 1 : -1, v = this.ns.flatMap((k) => { const s = naRua.filter((_, i) => this.E[i].k === k && this.E[i].lado === lado); return s.length ? [sinal * mediana(s)] : []; }).sort((a, b) => b - a);
      return v.length ? sinal * (v.length > 1 && v[0] - v[1] > 0.12 ? v[1] : v[0]) : lado;
    });
    const s0 = Math.min(fim[0], 0.05), s1 = Math.max(fim[1], 0.95), A = [], t = this.B.map((q) => this.chao(q.x, q.y)[1]);
    for (const k of this.ns) {
      const cima = [], baixo = [], tam = [];
      this.B.forEach((q, i) => { if (q.k === k) { if (q.b < 0) { cima.push(t[i]); tam.push(q.passo); } else baixo.push(t[i]); } });
      if (Math.min(cima.length, baixo.length) >= 15 && mediana(tam) > 50) A.push(quantil(baixo, 0.6) - quantil(cima, 0.4));
    }
    A.sort((a, b) => b - a);
    const x = Float64Array.from(this.x);
    x[5] = A.length ? limitar(A.length > 1 && A[0] - A[1] > 0.08 ? A[1] : A[0], 0.27, 0.6) : this.a;
    this.por(x, this.lados(s0, s1));
  }
  lados(s0, s1) { const d = [this.x[3], this.x[4], 1]; return Array.from(d, (v, i) => (this.b[i] - s0 * v) / (s1 - s0)); }

  /** Quanto da largura tem tinta em qualquer altura do espaço da listra k: se há tinta ali, não se diz que ela sumiu. */
  coberta(k, c0) {
    const M = 21, m = passos(-0.5, 0.5, M), cheias = new Float64Array(M);
    let n = 0;
    for (const s of passos(0.03, 0.97, 60)) {
      const v = Array.from(m, (t) => this.lerEm(s, k + t));
      if (v.some((x) => x < 0)) continue;
      const ch = quantil(v, 0.2);
      n++; v.forEach((x, i) => { if ((x - ch) / (ch + 8) > PARTE_BOA * c0) cheias[i]++; });
    }
    if (n < 12) return 1;
    return Math.max(...cheias.map((x, i) => (x + (cheias[i - 1] ?? 0) + (cheias[i + 1] ?? 0)) / 3 / n));
  }

  /**
   * Pontos da foto dentro da listra k e quais têm tinta, comparados com a tinta boa da própria listra.
   * { i: índices, s: posição ao longo dela, z: contraste, tem }; nulo se não há o que medir. Carro na frente não conta.
   */
  pontos(k) {
    const { w, h, v } = this, meia = this.a / 2, Q = [[0, -1], [1, -1], [1, 1], [0, 1]].map(([s, g]) => this.foto(s, k + g * meia));
    const x0 = Math.max(0, Math.floor(Math.min(...Q.map((p) => p[0])))), x1 = Math.min(w - 1, Math.ceil(Math.max(...Q.map((p) => p[0]))));
    const y0 = Math.max(0, Math.floor(Math.min(...Q.map((p) => p[1])))), y1 = Math.min(h - 1, Math.ceil(Math.max(...Q.map((p) => p[1]))));
    if (x1 <= x0 || y1 <= y0) return null;
    const idx = [], S = [];
    let total = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const [s, t, d] = this.chao(x, y);
      if (!(d > 0 && s >= 0 && s <= 1 && Math.abs(t - k) <= meia)) continue;
      total++;
      if (this.livre(x, y)) { idx.push(y * w + x); S.push(s); }
    }
    if (idx.length < Math.max(30, 0.4 * total)) return null;
    // chão: o asfalto encostado na listra, do lado mais escuro (no meio do vão pode haver meio-fio claro ou reflexo de farol)
    const M = 64, longe = passos(meia + 0.07, 0.42, 4), g = Array.from(passos(0, 1, M), (s) => {
      const l = [-1, 1].map((d) => Array.from(longe, (e) => this.lerEm(s, k + d * e)).filter((x) => x >= 0)).filter((x) => x.length).map(mediana);
      return l.length ? Math.min(...l) : NaN;
    });
    const bons = g.map((x, i) => i).filter((i) => g[i] >= 0);
    if (bons.length < 5) return null;
    for (let i = 0, j = 0; i < M; i++) { // onde não aparece, vale o vizinho
      if (g[i] >= 0) continue;
      while (j < bons.length - 1 && bons[j + 1] < i) j++;
      const a = bons[j], b = bons[Math.min(j + 1, bons.length - 1)];
      g[i] = i < a || a === b ? g[a] : i > b ? g[b] : g[a] + ((g[b] - g[a]) * (i - a)) / (b - a);
    }
    const dobra = (i) => (i < 0 ? -i : i >= M ? 2 * M - 2 - i : i), liso = g.map((_, i) => { let s = 0; for (let j = -4; j <= 4; j++) s += g[dobra(i + j)]; return s / 9; });
    const entre = (lista, p) => { const q = limitar(p, 0, lista.length - 1), i = Math.min(lista.length - 2, Math.floor(q)); return lista[i] + (q - i) * (lista[i + 1] - lista[i]); };
    const z = idx.map((i, j) => { const ch = entre(liso, S[j] * (M - 1)); return (v[i] - ch) / (ch + 8); }), alto = quantil(z, 0.9), cela = Array.from({ length: 12 }, () => []);
    z.forEach((x, j) => cela[Math.min(11, Math.floor(S[j] * 12))].push(x));
    const local = cela.map((c) => (c.length > 20 ? quantil(c, 0.85) : alto)), suave = local.map((x, i) => ((local[i - 1] ?? x) + x + (local[i + 1] ?? x)) / 3);

    // bem mais escuro que o chão: carro na frente
    const L = x1 - x0 + 17, A = y1 - y0 + 17, lugar = (i) => (Math.floor(i / w) - y0 + 8) * L + (i % w) - x0 + 8;
    let escuro = new Uint8Array(L * A), algum = false;
    idx.forEach((i, j) => { if (z[j] < -0.4) { escuro[lugar(i)] = 1; algum = true; } });
    if (algum) escuro = crescerQuadro(encolherQuadro(escuro, L, A, 1), L, A, 8); // abre com raio 1 e cresce 7
    const fica = idx.map((i) => !escuro[lugar(i)]), ficam = soma(fica.map(Number));
    if (ficam < 0.4 * idx.length) return null;
    const r = { i: [], s: [], z: [], tem: [] };
    idx.forEach((i, j) => {
      if (!fica[j]) return;
      const lim = Math.max(0.5 * limitar(entre(suave, S[j] * 12 - 0.5), 0.4 * alto, alto), 0.12);
      r.i.push(i); r.s.push(S[j]); r.z.push(z[j]); r.tem.push(z[j] > lim ? 1 : 0);
    });
    return r;
  }

  /** O modelo só vai até onde alguma listra vista tem tinta: uma bem nítida, ou duas concordando. */
  aparar(ks) {
    const M = 40, L = [];
    for (const k of ks) {
      const r = this.pontos(k);
      if (!r) continue;
      const n = new Float64Array(M), t = new Float64Array(M);
      r.s.forEach((s, j) => { const q = Math.min(M - 1, Math.floor(s * M)); n[q]++; t[q] += r.tem[j]; });
      L.push({ firme: this.q.get(k) >= 0.9, c: t.map((x, i) => (n[i] > 8 ? x / n[i] : 0)) });
    }
    if (!L.length) return;
    const vale = Array.from({ length: M }, (_, i) => L.some((l) => l.firme && l.c[i] > 0.7) || L.filter((l) => l.c[i] > 0.45).length > 1), bons = vale.map((v, i) => i).filter((i) => vale[i] && (vale[i - 1] || vale[i + 1]));
    if (bons.length < 15) return;
    const a = bons[0] / M, b = (bons.at(-1) + 1) / M;
    if (a >= 0.03 || b <= 0.97) this.por(this.x, this.lados(a, b));
  }

  /** Claro da listra n, no lugar em que a medição do recorte a viu, em relação ao chão logo acima e logo abaixo. */
  nitida(n) {
    const { w, h, v } = this, P = this.D0.filter((_, i) => Math.round(this.S0[i][1]) === n), M = [];
    if (P.length < 4) return 0;
    const Q = [P[0], P[1], P[3], P[2]], liso = (x, y) => { let s = 0, q = 0; for (let j = Math.max(0, x - 4); j <= Math.min(w - 1, x + 4); j++) { s += v[y * w + j]; q++; } return s / q; };
    const menor = (x, a, b) => { let m = Infinity; for (let y = Math.max(0, a); y < Math.min(h, b); y++) m = Math.min(m, liso(x, y)); return m; };
    for (let x = Math.max(0, Math.ceil(Math.min(...Q.map((p) => p[0])))); x <= Math.min(w - 1, Math.max(...Q.map((p) => p[0]))); x += 4) {
      const ys = Q.flatMap((p, i) => { const o = Q[(i + 1) % 4]; return (p[0] - x) * (o[0] - x) <= 0 && p[0] !== o[0] ? [p[1] + ((o[1] - p[1]) * (x - p[0])) / (o[0] - p[0])] : []; });
      if (ys.length < 2) continue;
      const a = Math.max(0, Math.round(Math.min(...ys))), z = Math.min(h - 1, Math.round(Math.max(...ys))) + 1, alt = z - a;
      if (alt < 3) continue;
      const t = Math.max(1, Math.floor(alt / 4)), fora = Math.floor(0.9 * alt);
      let miolo = 0;
      for (let y = a + t; y < z - t; y++) miolo += liso(x, y);
      const g = Math.max(menor(x, a - fora, a + t), menor(x, z - t, z + fora));
      M.push((miolo / (z - t - a - t) - g) / (g + 8));
    }
    return M.length > 5 ? mediana(M) : 0;
  }
  /** Quanto o lugar da listra k, ou um pouco ao lado, é mais claro que os dois vãos vizinhos. */
  relevo(k) {
    const faixa = (t) => { const v = []; for (const s of passos(0.05, 0.95, 40)) for (const d of [-0.1, 0, 0.1]) { const [x, y] = this.foto(s, k + t + d); if (this.dentro(x, y, 1)) v.push(this.ler(x, y)); } return v.length > 30 ? mediana(v) : NaN; };
    let melhor = -1;
    for (const m of [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3]) { const g = Math.max(faixa(m - 0.5), faixa(m + 0.5)), v = (faixa(m) - g) / (g + 8); if (v > melhor) melhor = v; }
    return melhor;
  }
  /** Em que t a listra n da medição do recorte ficou. */
  ondeEsta(n) {
    const P = this.D0.filter((_, i) => Math.round(this.S0[i][1]) === n);
    return this.chao(mediaDe(P.map((p) => p[0])), mediaDe(P.map((p) => p[1])))[1];
  }
}

function quadro(v, L, A, r, serve) {
  const meio = new Uint8Array(L * A), s = new Uint8Array(L * A);
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) { let q = serve; for (let j = Math.max(0, x - r); j <= Math.min(L - 1, x + r); j++) if (v[y * L + j] !== serve) { q = 1 - serve; break; } meio[y * L + x] = q; }
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) { let q = serve; for (let j = Math.max(0, y - r); j <= Math.min(A - 1, y + r); j++) if (meio[j * L + x] !== serve) { q = 1 - serve; break; } s[y * L + x] = q; }
  return s;
}
const crescerQuadro = (v, L, A, r) => quadro(v, L, A, r, 0), encolherQuadro = (v, L, A, r) => quadro(v, L, A, r, 1);

/**
 * claro: menor canal (0 a 255) do quadrado de baixo da foto, w x h; grade e recorte ([x1, y1, x2, y2] nesse quadrado):
 * da medição; alto: altura da foto inteira na mesma escala; escala: quanto a foto foi ampliada; rua e livre: (x, y) -> há
 * asfalto, não há carro nem pessoa. Devolve [{ n, tinta, sumiu, i, tem, cantos }] ou nulo: aí vale a medição do recorte.
 */
export function completarFaixa({ claro, w, h, grade, recorte, alto, escala = 1, rua, livre }) {
  const F = new Faixa(claro, w, h, grade, recorte, alto, rua), med = new Map(grade.listras.map((l) => [l.n, l]));
  F.livre = livre;
  const vistas = grade.listras.filter((l) => !l.sumiu && l.tinta !== null).map((l) => l.n), claras = vistas.filter((k) => F.nitida(k) > NITIDA);
  F.ns = claras.length >= 2 ? claras : vistas; // só começa pelas que são mesmo mais claras que o chão
  if (F.ns.length < 2 || !F.crescer()) return null;
  const boas = F.ns.filter((k) => med.has(k) && F.q.get(k) >= 0.35);
  if (boas.length < 2) return null;
  F.igualar();
  const firmes = F.ns.filter((k) => F.q.get(k) >= 0.7);
  F.aparar(firmes.length >= 3 ? firmes : F.ns.filter((k) => F.q.get(k) >= 0.35));
  const doRecorte = F.ns.filter((k) => med.has(k) && (claras.includes(k) || claras.length < 2));
  if (!doRecorte.length || mediana(doRecorte.map((k) => F.certas(k, 0.15)[0])) < 0.5) return null; // a perspectiva não assentou nas listras vistas
  const c0 = mediana(boas.map((k) => { const z = F.forca(k); return z.length ? quantil(z, 0.75) : 0; }));

  let R = [];
  for (let k = Math.min(...doRecorte); k <= Math.max(...doRecorte); k++) {
    const l = med.get(k);
    let m = 0;
    if (l && !l.sumiu && F.certas(k, 0.15)[0] < 0.35) m = limitar(F.ondeEsta(k) - k, -0.45, 0.45); // a conta não assentou nesta: vale o lugar em que o recorte a viu
    const r = F.pontos(k + m);
    if (!r) continue;
    const sumiu = l?.sumiu || (!F.ns.includes(k) && F.certas(k, 0.3)[0] < 0.35 && F.coberta(k, c0) < 0.45 && F.relevo(k) <= NITIDA);
    R.push({ k, m, r, sumiu: !!sumiu, tinta: sumiu ? 0 : mediaDe(r.tem) });
  }
  if (!grade.vira) for (const passo of [-1, 1]) {
    const L = [];
    for (let k = (passo < 0 ? Math.min(...doRecorte) : Math.max(...doRecorte)) + passo; L.length < 14; k += passo) {
      if (!F.naFrente(k)) break;
      const px = F.tamanho(k), [naRua, aparece] = F.naRua(k), minha = F.ns.includes(k);
      if (px < LONGE_VISTA || aparece < 0.25 || naRua < 0.6) break;
      let [v, m] = F.certas(k, 0.3);
      const [v2, m2] = F.certas(k, 0.5);
      if (v < 0.45 && v2 >= 0.55) [v, m] = [v2, m2]; // um pouco fora do lugar, mas com as duas beiradas bem marcadas
      const viu = minha || v >= 0.5;
      if (minha || !viu) m = 0;
      const coberta = F.coberta(k + m, c0), r = F.pontos(k + m);
      if (!r || (px / escala < LONGE_SUMIDA && !viu)) break; // longe demais para dizer que falta; a que aparece continua marcada
      const t = mediaDe(r.tem), tipo = viu ? (coberta - t < 0.35 ? 'vista' : 'duvida') : coberta < 0.33 ? 'sumida' : 'duvida';
      L.push({ k, m, r, px: px / escala, v, coberta, minha, tipo, naRua: Math.min(naRua, F.naRua(k + 0.55 * passo)[0]), tinta: tipo === 'vista' ? t : 0, resto: mediaDe(r.z.map((z) => (z > PARTE_BOA * c0 ? 1 : 0))) });
    }
    let fim = -1; // só vai até a última listra confirmada
    L.forEach((l, n) => {
      if (l.tipo === 'vista' && n - fim <= 4 && ((l.coberta >= 0.45 && l.v >= (l.minha ? 0.3 : 0.45)) || (l.coberta >= (l.minha ? 0.1 : 0.25) && l.v >= (l.minha ? 0.45 : 0.6))) && (n - fim === 1 || l.px >= 18)) fim = n;
    });
    for (const l of L.slice(0, fim + 1)) if (l.tipo !== 'vista') { // no meio, sem beiradas claras mas com algum resto: mede contra a tinta boa das outras
      const existe = (l.tipo === 'duvida' && l.resto >= 0.1) || F.relevo(l.k) > NITIDA;
      l.tipo = existe ? 'vista' : 'sumida';
      l.tinta = existe ? l.resto : 0;
      l.r.tem = l.r.z.map((z) => (z > PARTE_BOA * c0 ? 1 : 0));
    }
    while (fim >= 0 && L[fim].px < LONGE && L[fim].tinta < 0.4) fim--; // longe e borrada: não dá para medir
    const novas = L.slice(0, fim + 1).map((l) => ({ ...l, sumiu: l.tipo === 'sumida' })), extra = [];
    if (passo < 0) for (const l of L.slice(fim + 1)) { // do outro lado, segue até o meio-fio
      if (l.naRua < RUA || l.px < LONGE_SUMIDA || l.coberta >= (extra.length < 2 ? 0.4 : 0.6) || l.resto > 0.3 || l.v >= 0.45 || F.relevo(l.k) > NITIDA) break;
      extra.push({ ...l, sumiu: true, tinta: 0 });
    }
    const falhou = [...R, ...novas].some((l) => l.sumiu);
    R.push(...novas, ...(falhou ? extra : [])); // só se a faixa já mostra que perdeu listra
  }
  // não pode dizer que sumiu uma listra que a medição do recorte está vendo: aí a perspectiva está errada
  for (const r of R) if (r.sumiu) for (const l of med.values()) {
    if (!l.sumiu && l.tinta >= 0.3 && Math.abs(F.ondeEsta(l.n) - r.k) < 0.3 && F.nitida(l.n) > NITIDA) return null;
  }
  R.sort((a, b) => a.k - b.k);
  const vazia = (r) => !r.sumiu && r.tinta < VAZIA; // na ponta, quase sem tinta: não se distingue de rua sem listra
  while (R.length && vazia(R[0])) R.shift();
  while (R.length && vazia(R.at(-1))) R.pop();
  // as listras vistas saíram bem mais vazias que no recorte: o tamanho tirado da maior está errado
  const nosDois = R.filter((r) => !r.sumiu && med.get(r.k)?.tinta >= 0);
  if (nosDois.length && mediaDe(nosDois.map((r) => med.get(r.k).tinta - r.tinta)) > DIFERENCA) return null;
  if (!R.length || R.length < claras.length) return null; // nunca marca menos listras que a medição do recorte
  return R.map(({ k, m, r, sumiu, tinta }) => ({
    n: k, tinta, sumiu, i: r.i, tem: sumiu ? null : r.tem,
    cantos: [[0, -1], [1, -1], [1, 1], [0, 1]].map(([s, g]) => F.foto(s, k + m + (g * F.a) / 2)),
  }));
}
