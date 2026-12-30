# Painel da Prefeitura (protótipo)

Protótipo para apresentação do sistema de gestão do Rua em Dia, com as telas do app do cidadão,
do app da equipe de rua e do mapa público. **Os dados são fictícios e ficam em memória:**
recarregar a página volta ao começo. Não há login nem servidor de dados.

```bash
npm start     # http://localhost:5173
npm test
```
Precisa de Node 20 ou mais novo. Não há dependências para instalar.

## Roteiro de apresentação
Navegue pelo menu, sem recarregar a página.
1. **App do cidadão:** "Preencher sem mapear" e envie um buraco. Para mostrar o mapeamento: "Começar a mapear" (câmera e IA simuladas).
2. **Triagem:** abra o chamado e aceite.
3. **Ver detalhe:** agende para a equipe Asfalto 2, na data de hoje da demonstração (29/12/2026).
4. **App da equipe:** inicie e conclua com uma foto. Fora do local, marque "usar o local do chamado".
5. **App do cidadão:** em "Minhas solicitações", abra o chamado e confirme que o serviço foi feito.

No app da equipe, toque na parada recém-agendada em "Outras paradas" para atendê-la primeiro.

## Organização
```
src/dominio/    regras puras: situações, prioridade, garantia, foto, empresas
src/dados/      repositório em memória e dados de exemplo
src/servicos/   o que o sistema faz; só conhece o repositório
src/ui/         telas (uma por arquivo): carregar, desenhar e ações
tests/
```

## Trocar por um banco real
1. Escreva uma coleção com `listar`, `obter`, `salvar`, `excluir` e `novoId`, todos assíncronos.
2. Rode `testarContratoDoRepositorio` (tests/contrato-repositorio.js) contra ela.
3. Devolva essas coleções em `src/dados/repositorios.js`.

Serviços e telas não mudam para isso. Antes de usar com dados reais ainda é preciso:
- consultas filtradas e paginadas no repositório (hoje os serviços leem tudo);
- transações nas operações que gravam mais de um registro, como unir chamados;
- login, permissões e validação no servidor;
- guardar as fotos em armazenamento de arquivos, não no registro;
- usar a data real no lugar de `DATA_DA_DEMONSTRACAO` e uma previsão do tempo de verdade;
- adequação à LGPD.
