# inscricao-alunos

Projeto do Prof. Felipe (Colégio Marista). React + Vite + Tailwind, dados no Firestore (cliente web, config em `.env.local`). Duas páginas:

- `index.html` → `src/App.jsx`: portal de inscrição na FIO (Formação Interdisciplinar Optativa), com fila virtual e limite de vagas.
- `pretensoes/index.html` (endereço `/pretensoes/`) → `src/pretensoes/Pretensoes.jsx`: formulário de pretensões universitárias dos alunos da 2ª série que vão para a 3ª em 2027.

`src/alunos.js` (`ALUNOS_2026`) é a lista oficial de alunos: matrícula, nome, série. Os alunos não têm turma nessa lista.

## Pretensões universitárias: objetivo

**Claude é o responsável por organizar e analisar as respostas e propor a montagem das turmas 3AM/3BM/3CM de 2027**, agrupando os alunos por área de interesse. O professor revisa e decide.

São 103 alunos na 2ª série de 2026, que hoje estão em 2AM/2BM/2CM. **A turma atual (2AM/2BM/2CM) pesa tanto quanto a pretensão.** A análise ajuda, mas a decisão leva em conta a composição atual das turmas. Regras do professor (08/12/2026):
- Quem **ainda não sabe** a área, e quem **não respondeu**, permanece na turma correspondente à de origem (2AM → 3AM, 2BM → 3BM, 2CM → 3CM).
- Quem **não couber** na turma da sua área por falta de vaga volta para a turma de origem.
- Em empate entre turmas, a de origem tem prioridade.

A FIO de terça e quinta é escolhida depois pelos próprios alunos no portal (`src/App.jsx`) e não entra nesta distribuição.

### Fluxo

1. Os alunos respondem em `/pretensoes/`. Entram com a matrícula; só a 2ª série (`SERIE_ALVO`) pode entrar.
   - **O envio é definitivo**: quem já respondeu vê só um resumo, sem editar.
   - O prazo é `PRAZO` em `catalogo.js`: **quarta, 16/12/2026, às 23h59**. Depois dele, ninguém novo consegue enviar.
     - Foi prorrogado em 14/12. O prazo original era domingo, 13/12, e até ele tinham respondido 45 de 97 alunos (46%).
   - As regras do Firestore garantem as duas travas no servidor. Estão em `firestore.rules` e foram publicadas em 08/12/2026 e republicadas em 14/12, com o prazo novo, com `firebase deploy --only firestore:rules`.
     - Na coleção de pretensões: `create` só até o prazo e com `matricula` igual ao id do documento; `update` e `delete` negados.
     - O resto do banco (portal da FIO) continua com acesso livre, como antes.
     - **Cuidado:** a regra curinga exclui a coleção de pretensões de propósito. Se ela voltar a valer para todas as coleções, a trava deixa de funcionar.
     - Mudar o prazo exige alterar dois lugares: `PRAZO` em `catalogo.js` e a data em `firestore.rules`. Depois, publicar as regras de novo.
     - Para corrigir ou apagar uma resposta, use o console do Firebase: pelo código não é mais possível.
2. `node analise/exportar.mjs`: baixa a coleção do Firestore para `analise/dados/respostas.json`.
   - A lista oficial de turmas está em `analise/dados/turmas-2026.csv`, com as colunas `matricula;turma;situacao;nome`. O professor a forneceu em 08/12/2026 e o texto original está em `turmas-2026-bruto.txt`.
     - Alunos com `situacao=transferido` saem da análise.
     - Em 08/12/2026 eram 97 alunos ativos (2AM 32, 2BM 33, 2CM 32) e 8 transferidos.
     - 4 transferidos vieram da lista do professor. Os outros 4 (Maria Luisa Francischini Pecht, Rafael Gimenez Chaia Macul, Vívian Rodrigues Parreira e Gustavo Migliorini) estavam em `src/alunos.js`, e o professor confirmou a transferência. Esses 4 estão no CSV com turma `-`.
   - Sem essa lista, vale a turma que o aluno informou no formulário, e quem não respondeu fica como "DEFINIR MANUALMENTE".
   - Com a lista, o relatório aponta quem informou uma turma diferente da oficial.
3. `node analise/analisar.mjs`: gera os arquivos em `analise/saida/`:
   - `relatorio.md`: participação, áreas, cursos, universidades, formas de ingresso, o que querem aprofundar, treineiros, a distribuição proposta nas turmas (quantos vieram de cada 2X, quantos ficam na mesma turma, quem voltou por lotação, quem precisa de revisão manual, composição por área), textos não reconhecidos, observações e quem falta responder.
   - `alocacao.xlsx`: aba Geral (todos os 103 alunos, com motivo), uma aba por turma (com situação MESMA TURMA / MUDA DE TURMA / REVISAR e o motivo) e aba Sem resposta.
   - `respostas-normalizadas.json`: os dados limpos, para análises sob medida.
4. Ler o relatório e interpretar antes de entregar. Corrigir o catálogo se houver textos não reconhecidos, olhar as observações e conferir lotação e capacidade. Depois propor ajustes ao professor: perfis das turmas, capacidade, pesos.
   - Uma área grande demais pode não caber numa turma só. Exemplo: saúde com 50 alunos para 35 vagas. Nesse caso, sugerir dividir a área em duas turmas ou mudar os perfis.

Para testar sem o Firestore, rode `npm run pretensoes:exemplo`. Ele gera respostas e uma lista de turmas, tudo fictício, e roda a análise. As respostas geradas são fictícias, mas os nomes são da lista real.

`analise/dados/` e `analise/saida/` têm dados pessoais e ficam **fora do git**. Nunca publique esse conteúdo nem mande para serviços externos.

### Peças

- `src/pretensoes/catalogo.js`: fonte única compartilhada pelo formulário e pela análise. Contém áreas, cursos (com a área de cada um), universidades (sigla, tipo e aliases para normalizar), formas de ingresso, vestibulares e `REFORCO` (o que o aluno quer aprofundar).
  - Campos de escolha são gravados **pelo id**. Não troque ids que já têm respostas.
- `analise/salas.config.json`: a estrutura das turmas.
  - Hoje é um grupo `turmas` com 3 salas de capacidade 35. Os perfis foram **confirmados pelo professor em 08/12/2026**: 3AM Exatas e Tecnologia, 3BM Biológicas e Saúde, 3CM Humanas, Linguagens e Negócios.
  - Cada **grupo** é uma divisão independente: o aluno recebe uma sala por grupo.
  - `origem` liga cada turma à de 2026 (3AM ← 2AM).
  - Com `alocarSemResposta: true`, quem não respondeu entra na distribuição, na turma de origem.
  - Para mudar a estrutura, edite só este arquivo.
- Algoritmo de alocação (`analise/analisar.mjs`):
  1. Primeiro, quem ainda não sabe a área e quem não respondeu vão para a turma de origem.
  2. Os demais recebem pontos em cada turma: `3×afinidade(área do curso 1) + 1×afinidade(área do curso 2) + 1×(nº de áreas de "aprofundar" que a turma cobre)`. Os pesos ficam no config.
  3. Quem tem a maior diferença entre a 1ª e a 2ª turma escolhe primeiro. Se a turma da área estiver lotada, o aluno volta para a de origem.
  4. Se a de origem também estiver lotada, o aluno vai para a turma com mais vagas e recebe a marca **REVISAR**.
  - É determinístico, e cada aluno recebe um "motivo" legível.
  - A área do curso vem do catálogo (com correspondência aproximada); se o curso não for reconhecido, usa a área que o aluno declarou.
  - Ao apresentar a proposta, destacar quantos alunos mudam de turma e quem está marcado como REVISAR ou DEFINIR MANUALMENTE. A decisão final é do professor.

### Documento no Firestore (`pretensoes_3em_2027/{matricula}`, schemaVersion 1)

`nome, matricula, turma (2AM|2BM|2CM), area (id), curso1, curso2, universidades[] (texto livre, em ordem de preferência), formasIngresso[] (ids), reforco[] (ids), fezTreineiro ('Sim'|'Não'), vestibularesTreineiro[] (ids), outrosTreineiro, observacoes, serieAtual, anoDestino, schemaVersion, atualizadoEm`

Ao mudar o formato, suba `SCHEMA_VERSION` em `catalogo.js` e faça a análise aceitar as duas versões.

### Exportação rápida pelo navegador

Digitar `VITE_EXPORT_CODE` no campo de matrícula da página de pretensões baixa um Excel com as respostas e a lista de quem falta responder.

### Pendência conhecida

Em `src/App.jsx`, `disciplinasPorTurma` (nos defaults e nos três lugares do SetupPage) só tem `3AM` e `3BM`. Para a FIO de 2027 é preciso:
- incluir `3CM`;
- revisar `LIMITES_POR_SERIE['3']`: 41 vagas × 2 disciplinas = 82 vagas, menos que os 103 alunos.
