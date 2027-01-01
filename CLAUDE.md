# Rua em Dia: onde o projeto parou

Leia antes de começar. Escrito em 01/01/2027, quando o trabalho mudou de computador.
Atualize a parte "Situação" ao terminar cada etapa. **O repositório é público: não ponha aqui dados
pessoais, fotos do usuário nem endereços.**

O app mapeia problemas das ruas de João Pessoa (carro, moto ou a pé), reconhece-os com IA no próprio
celular e gera o documento para a prefeitura, o DNIT ou o DER-PB. Há duas versões com as mesmas regras:
site instalável (`public/`, com a API em `api/` e `lib/`) e app Android (`mobile/`, Expo com Kotlin em
`mobile/modules/mapeamento`). `android/` é um protótipo antigo.

Instalação e uso: `README.md` e `mobile/README.md`. Modelos, cortes e licenças: `public/modelos/LEIAME.md`.

## Regras do usuário
- Responder sempre em português (pt-BR).
- Commit e push só quando ele pedir. Mensagem em português: uma linha de resumo e itens com "- ".
  Sem linha de coautoria ou atribuição, também em PR.
- Mudança visual grande: mostrar antes no artefato do projeto (usar o que já existe, em página nova)
  e esperar a aprovação.
- Não ligar o emulador Android: travava o computador anterior. Testar no celular.
- Na faixa de pedestre a IA decide sozinha se precisa de pintura; não perguntar à pessoa na revisão.
  Na lombada, a revisão pergunta se a pintura está apagada.
- A leitura tem de ser rápida o bastante para não deixar passar problema visível, e um modelo não pode
  atrapalhar o outro.
- Processador em no máximo 75 °C. Foi pedido para o notebook; manter até ele dizer outra coisa.
- Dados pessoais não vão para serviço externo. Encerrar só programas que o Claude abriu.
- Se ele pedir para mexer o mouse a cada 4 minutos, continuar por 2 horas depois de terminar.

## Situação em 01/01/2027
Branch `app-android-expo`. A `main` ainda não tem a lombada nem nada do que está abaixo. O painel da
prefeitura, protótipo com dados em memória, está na branch `painel-prefeitura`.

**Pronto nos dois apps:**
| O quê | Web | Android |
|---|---|---|
| Medição da tinta da faixa, listra por listra | `tinta.js` | `Tinta.kt` |
| Faixa completada até o outro lado da rua | `faixa-inteira.js`, `faixa-worker.js` | `FaixaInteira.kt`, `FaixaAMedir.kt` |
| Linha, ciclofaixa, lombada e segunda opinião da faixa | `pintura.js` | `Pintura.kt` |
| Contorno de buraco e rachadura (só desenho) | `dano.js` | `Dano.kt` |
| Ordem dos modelos, regras e cortes | `ia-worker.js`, `ia.js` | `Ia.kt`, `MapeamentoService.kt` |
| Foto com a medição na revisão | `telas/revisao.js` | `FotoMedida.tsx`, `Revisao.tsx` |

**As duas colunas têm de dar o mesmo resultado.** Mudou uma, mude a outra e compare.

**Testado:** só no computador. Web no Chrome com câmera simulada; Kotlin comparado com a web (diferenças
só de arredondamento; a foto 107 varia). O APK compila e está assinado, mas **nunca foi aberto**.
Nada desta etapa foi testado em celular nem na rua.

**Como funciona hoje:**
- Toda foto passa por buraco/rachadura, faixa e pintura. Cena, pichação, entulho e placa se revezam, um
  por foto (dois abaixo de 2 m/s). Modelo novo entra no revezamento.
- Achado com certeza abaixo de 0,65 precisa aparecer em 2 das últimas 3 leituras daquele tipo.
- Faixa precisa de pintura se o classificador der 0,8 ou mais, a média de tinta for menor que 65%, a pior
  listra for menor que 45% ou faltar uma listra no meio.
- A maior listra é o padrão de todas. O que falta até chegar nela é tinta faltando (rosa).
- A faixa vai até o outro lado da rua, nunca em calçada, barro ou mato. Essa conta roda à parte e registra
  sozinha só com 2 ou mais listras sumidas.
- Medidas da faixa: CONTRAN, Manual de Sinalização, vol. IV, item 5.4 (linha de 0,30 a 0,40 m, vão de 0,30
  a 0,80 m, no mínimo 3 m). Vale só no Brasil: foto de fora serve para medir alarme falso.
- Linha gasta não mostra porcentagem, porque a linha gasta também sai com 98%.

**Limites conhecidos:**
- Listra sumida do outro lado só foi confirmada em uma rua (fotos 120 a 123). Vista de carro, com as
  listras em pé na foto, a faixa não é completada.
- Ciclofaixa quase sem validação (8 fotos). Linha sem nenhuma foto de João Pessoa.
- Buraco em paralelepípedo e terra falha. Pichação às vezes é confundida com sombra à noite.
- Há licenças de fotos de treino a confirmar antes de publicar (`public/modelos/LEIAME.md`).

## Próximos passos
1. Gerar o APK e testar no celular e na rua, de dia e de noite. Anotar o tempo que a tela mostra
   ("leitura 0,4 s"), se o aparelho esquenta e os erros.
2. Contorno de entulho, lixo, pichação e galhos, pedido pelo usuário. Sugestão ainda não decidida: um
   modelo só para os quatro. Hoje lixo vem da cena inteira, sem caixa.
3. Fotos de linhas e ciclofaixas de João Pessoa, e de faixas falhadas em outras ruas.
4. Depois: bueiro, alagamento e calçada.
5. Gravidade do buraco (leve, média, grave): os limites quem define é o usuário.
6. Antes de publicar: licenças, iPhone, Vercel e assinatura própria do APK (hoje é a de depuração).

## O que não está no Git
Copiar à mão do computador antigo. Se faltar, peça ao usuário; não tente refazer.
- **Pasta de treino `treino-rua-em-dia`**, ao lado deste repositório (cerca de 65 GB). Não copiar `venv`
  (6 GB). `downloads` (12 GB) são os originais baixados. Para treinar de novo é preciso `dados` (43 GB).
  Sem `dados` e `downloads` ficam uns 2,5 GB: scripts, modelos treinados e fotos do usuário.
- **Memórias do Claude:** `~/.claude/projects/<caminho do projeto com "-" no lugar de "/">/memory/`.
  Têm os números e as lições de cada treino. Se o caminho do projeto mudar, o nome da pasta muda junto.
- **APK:** ignorado pelo Git; gerar de novo.

Depois de copiar a pasta de treino:
- Python 3.12: `python3 -m venv venv && venv/bin/pip install -r requisitos-venv.txt`.
- Se o caminho mudar, trocar o antigo em `dados/conjuntos/*.json` e nos scripts (`grep -rl "/home/"`).
- Ela não tem Git: confira se o arquivo existe antes de gravar um script.

## Comandos
- Site: `python dev.py` (porta 5000), no `.venv` do `README.md`.
- APK: `mobile/android` não vai para o Git. Na primeira vez, em `mobile`, rodar `npm install` e
  `npx expo prebuild -p android`; depois, em `mobile/android`:
  `./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=2`.
  Precisa de JDK 21 e do Android SDK. Os modelos vêm direto de `public/modelos`.
- Conferir: `npx tsc --noEmit` em `mobile`; `node --check` nos arquivos de `public/js`.
- Mudou modelo: aumentar `PESADOS` em `public/sw.js`. Mudou o resto do site: aumentar `APP`.
- Teste ou treino demorado: `venv/bin/python scripts/frio.py comando`, na pasta de treino. Pausa em 75 °C;
  para navegador e Gradle, usar `LIMITE=68` e no máximo 2 processos. Só lê sensor Intel (`coretemp`): em
  AMD, adaptar antes. Treino importa `temperatura.py` antes do `torch`.
- Provas da faixa: `scripts/completar_faixa/provas-app/LEIAME.md`, na pasta de treino.

## Lições
- Validar com o quadro real da câmera (720 px, comprimido) e com a caixa do detector. Foto de 960 px e
  caixa desenhada à mão esconderam falhas.
- Olhar as imagens, não só os números: notas boas já esconderam céu e calçada pintados como rua.
- As fotos do usuário são prova: não entram no treino da faixa, da pintura nem do contorno de dano.
- Foto sem o objeto precisa dizer "aqui não tem", senão o modelo inventa.
- Bairro em rua de divisa: decidir pelo eixo da rua foi testado e errava mais; não voltar a isso.
