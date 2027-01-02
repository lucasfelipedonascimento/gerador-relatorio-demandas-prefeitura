# Rua em Dia

Aplicativo web (PWA) em que qualquer pessoa prende o celular no carro, percorre a rua e gera o
documento de solicitação à prefeitura de João Pessoa, em **Word + PDF**, com fotos e endereços.

- A câmera é analisada **no próprio celular** (buraco, lixo, entulho, galhos, mato alto); bueiro,
  iluminação e os pedidos de semáforo ou sinalização nova são marcados à mão.
  Faixa de pedestre apagada, rachadura, pichação e placa vandalizada ou danificada são detectadas em caráter
  **experimental** e também podem ser marcadas à mão.
- A faixa de pedestre só é registrada quando precisa de pintura, e quem decide é a IA: um classificador julga a
  pintura e uma medição conta a tinta que resta em cada listra. Listra que sumiu no meio das outras é achada pelo espaço entre elas e
  conta como zero de tinta. A faixa em bom estado é ignorada.
  Quando há listra sumida, a conta segue até o outro lado da rua: o tamanho é o da maior listra visível, e nenhuma
  listra é posta fora da pista. Ela roda à parte e chega alguns segundos depois do registro.
- Linha da rua gasta (amarela ou branca) e ciclofaixa apagada também são registradas, em caráter experimental, só
  quando vistas em duas fotos. Nelas o app não mostra a porcentagem de tinta: na linha, esse número não separa a gasta da boa.
- Entulho, lixo, galhos no chão, pichação (e grafite) e mato alto ganham um contorno colorido, na câmera e na revisão, uma
  cor para cada. Areia, brita e tijolo de obra, galho na árvore, jardim, desenho de placa, letreiro de loja e tatuagem
  não devem ser marcados; se forem, a revisão troca o tipo ou tira a foto do documento em um toque.
- O que está no chão (buraco, faixa, linhas, lixo, entulho, galhos, mato) é procurado em toda foto; a cena, a pichação e a placa
  se revezam, para a leitura não demorar. A tela mostra quantos milissegundos a última levou, e o arquivo de "Exportar fotos e
  correções" traz o tempo de cada leitura e de cada modelo (`leituras.json`).
  Na revisão, a medição aparece por cima da foto, que não é alterada; o documento leva a foto sem ela.
- Buraco e rachadura ganham um contorno da área danificada na revisão, também por cima da foto e fora do
  documento. É experimental e não indica a gravidade.
- Vários problemas na mesma foto são marcados juntos; os do mesmo tipo no mesmo ponto viram um registro só.
- A lombada amarela e preta também é detectada, em caráter experimental, mas a IA não sabe se a pintura está
  gasta: ela fica fora do documento até a pessoa responder, na revisão, se está apagada.
- Rua, número próximo, bairro e CEP vêm do GPS e de uma base do IBGE guardada no aparelho.
- Fotos e mapeamentos ficam só no celular (IndexedDB). O servidor não guarda nada.
- Depois do primeiro uso, o mapeamento funciona sem internet. Gerar o documento precisa dela.
- Também dá para preencher o formulário sem mapear, com fotos da galeria.

## Estrutura
```
api/gerar.py          função serverless (Flask): POST /api/gerar
lib/                  validação e montagem do Word e do PDF
assets/               logo e fontes Barlow do PDF
public/index.html     entrada do app
public/js/telas/      início/instalação, mapeamento, revisão e documento
public/js/            IA (worker), endereços, banco local, mapa
public/sw.js          modo offline
public/modelos/       modelos de IA (origem e licenças no LEIAME.md)
public/dados/         endereços de João Pessoa
scripts/              gerar_enderecos.py (refaz a base de endereços)
dev.py                servidor local
vercel.json
```

## Rodar localmente
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python dev.py          # http://localhost:5000
```

Para testar no celular, na mesma rede Wi-Fi (câmera e GPS exigem HTTPS):
```bash
pip install -r requirements-dev.txt
python dev.py --celular
```
O navegador avisa sobre o certificado temporário; é preciso aceitar. A instalação como app e o
modo sem internet só funcionam com certificado válido (na Vercel).

## Publicar na Vercel
```bash
npm i -g vercel
vercel            # primeira vez (preview): confira antes de publicar
vercel --prod
```
A pasta `public/` é servida como arquivos estáticos (os modelos de IA passam do limite de
resposta da função). Os cabeçalhos COOP/COEP do `vercel.json` liberam a IA em várias threads.

## Ao alterar
- **Visual do documento:** textos e cores ficam em `lib/documento.py`; o desenho, em
  `lib/pdf_builder.py` (PDF) e `lib/docx_builder.py` (Word). Mude os dois juntos.
- **Regiões do Conselho Popular:** são 14. A lista fica em `REGIOES_PERMITIDAS`
  (`lib/validators.py`) e em `REGIOES` (`public/js/telas/documento.js`).
- **Modelos, endereços, fontes ou bibliotecas:** aumente o número de `PESADOS` em `public/sw.js`,
  senão quem já usou o app continua com os arquivos antigos.
- **Arquivo novo em `public/js`:** acrescente em `CASCA`, no `public/sw.js`.

## Limites conhecidos
- Com o app fora da tela, o navegador para a câmera. O botão flutuante fica para um futuro
  aplicativo Android.
- A IA erra: confira as fotos antes de gerar o documento. Chão de terra ou com folha seca às vezes vira mato alto, e a
  pichação em muro distante passa sem ser vista.
- Os endereços cobrem só João Pessoa.
- As licenças das fotos usadas no treino precisam ser confirmadas antes de publicar (ver `public/modelos/LEIAME.md`).
- A Vercel limita requisição e resposta a 4,5 MB. Do mapeamento, um documento leva até 200 fotos
  (menores quanto mais forem); sem mapear, até 10. O plano gratuito (Hobby) não permite uso comercial.
