// Analisa as pretensões e propõe a distribuição nas turmas/salas de analise/salas.config.json.
// Uso: node analise/analisar.mjs [arquivo-de-respostas.json] [--turmas=arquivo.csv]
//   padrões: analise/dados/respostas.json e analise/dados/turmas-2026.csv (lista oficial matricula;turma, opcional)
// Saídas em analise/saida/: relatorio.md, alocacao.xlsx, respostas-normalizadas.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import XLSX from 'xlsx';
import { ALUNOS_2026 } from '../src/alunos.js';
import {
  SERIE_ALVO, AREAS, UNIVERSIDADES, FORMAS_INGRESSO, VESTIBULARES, REFORCO, rotulo, areaDoCursoAproximada as areaDoCurso, normalizar,
} from '../src/pretensoes/catalogo.js';

const aqui = dirname(fileURLToPath(import.meta.url));
const arquivo = resolve(process.argv.slice(2).find(x => !x.startsWith('--')) ?? join(aqui, 'dados', 'respostas.json'));
const { respostas, exportadoEm } = JSON.parse(readFileSync(arquivo, 'utf8'));
const config = JSON.parse(readFileSync(join(aqui, 'salas.config.json'), 'utf8'));
const saida = join(aqui, 'saida');
mkdirSync(saida, { recursive: true });

// ---------- 1. Normalização ----------
const naoReconhecidos = { cursos: new Map(), universidades: new Map() };
const contaNaoRec = (mapa, valor) => mapa.set(valor, (mapa.get(valor) ?? 0) + 1);

const normalizarUniversidade = (texto) => {
  const n = normalizar(texto);
  if (!n) return null;
  const achada = UNIVERSIDADES.find(u => normalizar(u.sigla) === n)
    ?? UNIVERSIDADES.find(u => u.aliases.some(a => n.includes(a)))
    ?? UNIVERSIDADES.find(u => n.split(' ').includes(normalizar(u.sigla)));
  if (!achada) contaNaoRec(naoReconhecidos.universidades, texto.trim());
  return achada ? { sigla: achada.sigla, tipo: achada.tipo, original: texto } : { sigla: texto.trim(), tipo: 'desconhecido', original: texto };
};

const alunos = respostas.map(r => {
  const area1 = areaDoCurso(r.curso1);
  if (r.curso1 && !area1) contaNaoRec(naoReconhecidos.cursos, r.curso1.trim());
  const area2 = r.curso2 ? areaDoCurso(r.curso2) : null;
  if (r.curso2 && !area2) contaNaoRec(naoReconhecidos.cursos, r.curso2.trim());
  return {
    matricula: String(r.matricula),
    nome: r.nome,
    turma: r.turma,
    areaDeclarada: r.area,
    // área usada no cálculo: a do curso 1 (se reconhecido); senão, a que o aluno declarou
    areaPrincipal: area1 ?? r.area ?? 'indefinido',
    areaCurso2: area2,
    curso1: r.curso1, curso2: r.curso2 || '',
    universidades: (r.universidades || []).map(normalizarUniversidade).filter(Boolean),
    formasIngresso: r.formasIngresso || [],
    reforco: r.reforco || [],
    fezTreineiro: r.fezTreineiro === 'Sim',
    vestibularesTreineiro: r.vestibularesTreineiro || [],
    outrosTreineiro: r.outrosTreineiro || '',
    observacoes: r.observacoes || '',
  };
});

// Turma atual (2026) de cada aluno. Fonte preferida: analise/dados/turmas-2026.csv (ou --turmas=arquivo),
// lista oficial da secretaria com colunas matricula;turma[;situacao]. situacao = 'transferido' tira o aluno da análise.
// Sem o arquivo, vale a turma que o aluno informou no formulário (quem não respondeu fica sem turma conhecida).
const argTurmas = process.argv.find(x => x.startsWith('--turmas='));
const arquivoTurmas = argTurmas ? resolve(argTurmas.slice(9)) : join(aqui, 'dados', 'turmas-2026.csv');
const turmaOficial = new Map();
const transferidos = new Set();
const nomesOficiais = new Map();
if (existsSync(arquivoTurmas)) {
  readFileSync(arquivoTurmas, 'utf8').split(/\r?\n/).slice(1).forEach(linha => {
    const [mat, turma, situacao, nome] = linha.split(/[;,\t]/).map(x => x?.trim());
    if (mat && nome) nomesOficiais.set(mat, nome);
    if (!mat || !turma) return;
    if (/transferid/i.test(situacao ?? '')) transferidos.add(mat);
    else turmaOficial.set(mat, turma.toUpperCase());
  });
}

// Transferidos saem de tudo (lista da série e respostas).
const nomesPorMatricula = new Map(ALUNOS_2026.map(a => [String(a.matricula), a.nome]));
const transferidosExcluidos = [...transferidos].map(m => nomesPorMatricula.get(m) ?? nomesOficiais.get(m) ?? m);
const transferidosQueResponderam = alunos.filter(a => transferidos.has(a.matricula)).map(a => a.nome);
for (let i = alunos.length - 1; i >= 0; i--) if (transferidos.has(alunos[i].matricula)) alunos.splice(i, 1);
const roster = ALUNOS_2026.filter(a => a.serie === SERIE_ALVO && !transferidos.has(String(a.matricula)));
// Alunos da série no sistema que não estão na lista oficial (só faz sentido se a lista existir)
const foraDaListaOficial = turmaOficial.size ? roster.filter(a => !turmaOficial.has(String(a.matricula))) : [];
const divergenciasTurma = [];
alunos.forEach(a => {
  const oficial = turmaOficial.get(a.matricula);
  if (oficial && a.turma && oficial !== a.turma) divergenciasTurma.push({ nome: a.nome, declarada: a.turma, oficial });
  a.turma = oficial ?? a.turma;
});
const origemDe = (matricula, declarada) => turmaOficial.get(String(matricula)) ?? declarada ?? null;
const respondeu = new Set(alunos.map(a => a.matricula));
const semResposta = roster.filter(a => !respondeu.has(String(a.matricula)))
  .sort((a, b) => a.nome.localeCompare(b.nome));

// ---------- 2. Alocação ----------
const pontuar = (aluno, sala) => {
  const p = config.pesos;
  const af = (area) => (area ? sala.afinidade[area] ?? 0 : 0);
  const reforcos = aluno.reforco.filter(r => sala.reforco.includes(r));
  return {
    total: p.areaCurso1 * af(aluno.areaPrincipal) + p.areaCurso2 * af(aluno.areaCurso2) + p.reforcoPorItem * reforcos.length,
    reforcos,
  };
};

// Regras (definidas pelo professor):
//  1. Quem ainda não sabe a área, e quem não respondeu, permanece na turma correspondente à de origem (2AM → 3AM...).
//     Esses alunos são colocados primeiro, porque a regra é fixa.
//  2. Os demais vão para a turma de maior afinidade; quem tem preferência mais forte escolhe primeiro.
//  3. Se a turma da área estiver lotada, o aluno volta para a turma de origem.
//  4. Empates entre turmas: a de origem tem preferência; depois, a com mais vagas.
const alocacao = config.grupos.map(grupo => {
  const vagas = Object.fromEntries(grupo.salas.map(s => [s.id, s.capacidade]));
  const salaDeOrigem = (turma) => grupo.salas.find(s => s.origem === turma) ?? null;
  const resultado = [];
  const naoAlocados = [];
  const colocar = (aluno, sala, extra) => { vagas[sala.id]--; resultado.push({ aluno, sala, ...extra }); };
  const maisVagas = () => [...grupo.salas].sort((x, y) => vagas[y.id] - vagas[x.id])[0];

  const fixos = [
    ...alunos.filter(a => a.areaPrincipal === 'indefinido').map(a => ({ aluno: a, tipo: 'indeciso' })),
    ...(grupo.alocarSemResposta ? semResposta.map(r => ({
      aluno: { matricula: String(r.matricula), nome: r.nome, turma: origemDe(r.matricula, null), areaPrincipal: null, curso1: '', semResposta: true },
      tipo: 'semResposta',
    })) : []),
  ];
  for (const { aluno, tipo } of fixos) {
    const rotuloTipo = tipo === 'indeciso' ? 'ainda não sabe a área' : 'NÃO RESPONDEU';
    const origem = salaDeOrigem(aluno.turma);
    if (!origem) { naoAlocados.push({ aluno, motivo: `${rotuloTipo} e a turma atual é desconhecida: DEFINIR MANUALMENTE` }); continue; }
    if (vagas[origem.id] > 0) { colocar(aluno, origem, { foiPrimeiraOpcao: null, mudou: false, motivo: `${rotuloTipo}: permanece na turma de origem (${aluno.turma} → ${origem.id})` }); continue; }
    const alt = maisVagas();
    if (vagas[alt.id] <= 0) { naoAlocados.push({ aluno, motivo: `${rotuloTipo}: sem vaga em nenhuma turma` }); continue; }
    colocar(aluno, alt, { foiPrimeiraOpcao: null, mudou: true, revisar: true, motivo: `${rotuloTipo}: turma de origem lotada, REVISAR` });
  }

  const comArea = alunos.filter(a => a.areaPrincipal !== 'indefinido');
  const preferencias = comArea.map(aluno => {
    const ranking = grupo.salas.map(sala => ({ sala, ...pontuar(aluno, sala) })).sort((a, b) => b.total - a.total);
    return { aluno, ranking, margem: ranking[0].total - (ranking[1]?.total ?? 0) };
  });
  preferencias.sort((a, b) => b.margem - a.margem || a.aluno.nome.localeCompare(b.aluno.nome));

  for (const { aluno, ranking, margem } of preferencias) {
    const origem = salaDeOrigem(aluno.turma);
    const melhor = ranking[0].total;
    const empatadas = ranking.filter(r => r.total === melhor);
    const area = `área ${rotulo(AREAS, aluno.areaPrincipal)}`;
    const desempate = (lista) => [...lista].sort((x, y) => (y.sala === origem) - (x.sala === origem) || vagas[y.sala.id] - vagas[x.sala.id]);
    const livre = desempate(empatadas).find(r => vagas[r.sala.id] > 0);
    if (livre) {
      const reforco = livre.reforcos.length ? `; quer aprofundar ${livre.reforcos.map(r => rotulo(REFORCO, r)).join(', ')}` : '';
      const empate = empatadas.length > 1 ? `; empate entre ${empatadas.map(r => r.sala.id).join('/')}${livre.sala === origem ? ', ficou na de origem' : ''}` : '';
      colocar(aluno, livre.sala, { foiPrimeiraOpcao: true, mudou: livre.sala !== origem, motivo: area + reforco + empate });
      continue;
    }
    const lotada = empatadas.map(r => r.sala.id).join('/');
    if (origem && vagas[origem.id] > 0) {
      colocar(aluno, origem, { foiPrimeiraOpcao: false, mudou: false, motivo: `${area}; turma da área (${lotada}) lotada: volta para a turma de origem (${aluno.turma} → ${origem.id})` });
      continue;
    }
    const alt = maisVagas();
    if (vagas[alt.id] <= 0) { naoAlocados.push({ aluno, motivo: 'sem vaga em nenhuma turma' }); continue; }
    colocar(aluno, alt, { foiPrimeiraOpcao: false, mudou: alt !== origem, revisar: true,
      motivo: `${area}; turma da área (${lotada}) ${origem ? 'e turma de origem lotadas' : 'lotada e turma de origem desconhecida'}: REVISAR` });
  }
  return { grupo, resultado, naoAlocados };
});

// ---------- 3. Estatísticas ----------
const contar = (itens) => {
  const m = new Map();
  itens.forEach(i => m.set(i, (m.get(i) ?? 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};
const pct = (n, total) => total ? `${Math.round((100 * n) / total)}%` : '-';
const tabela = (cabecalho, linhas) =>
  [`| ${cabecalho.join(' | ')} |`, `|${cabecalho.map(() => '---').join('|')}|`, ...linhas.map(l => `| ${l.join(' | ')} |`)].join('\n');
const N = alunos.length;

const md = [];
md.push(`# Pretensões universitárias: 2ª série → 3ª série ${config.anoLetivo}`);
md.push(`Dados exportados em ${exportadoEm ?? '?'}; relatório gerado em ${new Date().toISOString()}.`);
md.push(`\n## Participação\n`);
md.push(tabela(['', 'Alunos'], [
  ['Na lista da 2ª série', roster.length],
  ['Responderam', `${N} (${pct(N, roster.length)})`],
  ['Faltam responder', semResposta.length],
]));
md.push('\n' + tabela(['Turma', 'Respostas'], contar(alunos.map(a => a.turma || '(sem turma)'))));

md.push(`\n## Áreas (pelo curso de 1ª opção)\n`);
md.push(tabela(['Área', 'Alunos', '%'], contar(alunos.map(a => a.areaPrincipal)).map(([a, n]) => [rotulo(AREAS, a), n, pct(n, N)])));
const divergentes = alunos.filter(a => a.areaDeclarada && a.areaDeclarada !== a.areaPrincipal);
if (divergentes.length) {
  md.push(`\n${divergentes.length} aluno(s) declararam uma área diferente da área do curso escolhido (vale olhar):`);
  divergentes.forEach(a => md.push(`- ${a.nome}: curso "${a.curso1}" (${rotulo(AREAS, a.areaPrincipal)}), declarou ${rotulo(AREAS, a.areaDeclarada)}`));
}

md.push(`\n## Cursos mais citados (1ª opção)\n`);
md.push(tabela(['Curso', 'Alunos'], contar(alunos.map(a => a.curso1)).slice(0, 20)));

md.push(`\n## Universidades\n`);
md.push(tabela(['Universidade', 'Citações', 'Como 1ª opção'], contar(alunos.flatMap(a => a.universidades.map(u => u.sigla)))
  .map(([u, n]) => [u, n, alunos.filter(a => a.universidades[0]?.sigla === u).length]).slice(0, 25)));
const tipo1 = contar(alunos.map(a => a.universidades[0]?.tipo ?? 'nenhuma'));
md.push('\n' + tabela(['Tipo da 1ª opção', 'Alunos'], tipo1));

md.push(`\n## Forma de ingresso\n`);
md.push(tabela(['Forma', 'Alunos', '%'], contar(alunos.flatMap(a => a.formasIngresso)).map(([f, n]) => [rotulo(FORMAS_INGRESSO, f), n, pct(n, N)])));

md.push(`\n## O que querem aprofundar no 3º ano\n`);
md.push(tabela(['Área', 'Alunos', '%'], contar(alunos.flatMap(a => a.reforco)).map(([r, n]) => [rotulo(REFORCO, r), n, pct(n, N)])));

const treineiros = alunos.filter(a => a.fezTreineiro);
md.push(`\n## Treineiros\n`);
md.push(`${treineiros.length} de ${N} (${pct(treineiros.length, N)}) já fizeram vestibular como treineiro.\n`);
md.push(tabela(['Vestibular', 'Alunos'], contar(treineiros.flatMap(a => a.vestibularesTreineiro)).map(([v, n]) => [rotulo(VESTIBULARES, v), n])));
const outros = treineiros.filter(a => a.outrosTreineiro).map(a => a.outrosTreineiro);
if (outros.length) md.push(`\nOutros citados: ${outros.join('; ')}`);

md.push(`\n## Proposta de distribuição\n`);
md.push(`Regra: cada aluno pontua cada sala por afinidade da área do curso 1 (peso ${config.pesos.areaCurso1}), do curso 2 (peso ${config.pesos.areaCurso2}) e por cada área que quer aprofundar e que a sala cobre (peso ${config.pesos.reforcoPorItem}). Regras do professor: (1) quem ainda não sabe a área e quem não respondeu **permanecem na turma de origem** (2X → 3X); (2) os demais vão para a turma de maior afinidade, quem tem preferência mais forte primeiro; (3) se a turma da área lotar, o aluno **volta para a turma de origem**; (4) em empate, a turma de origem tem prioridade. Pesos, perfis e capacidades ficam em \`analise/salas.config.json\`.`);
for (const { grupo, resultado, naoAlocados } of alocacao) {
  const capacidade = grupo.salas.reduce((s, x) => s + x.capacidade, 0);
  md.push(`\n### ${grupo.nome}\n`);
  md.push(tabela(['Turma', 'Total', 'Capacidade', 'Pela área', 'Indecisos (ficaram)', 'Sem resposta (ficaram)', 'Voltaram por lotação', 'A revisar'], grupo.salas.map(s => {
    const nela = resultado.filter(r => r.sala.id === s.id);
    return [s.nome, nela.length, s.capacidade,
      nela.filter(r => r.foiPrimeiraOpcao === true).length,
      nela.filter(r => r.foiPrimeiraOpcao === null && !r.aluno.semResposta).length,
      nela.filter(r => r.aluno.semResposta).length,
      nela.filter(r => r.foiPrimeiraOpcao === false && !r.revisar).length,
      nela.filter(r => r.revisar).length];
  })));
  const totalPrevisto = roster.length;
  if (capacidade < totalPrevisto) {
    md.push(`\n⚠️ Capacidade total (${capacidade}) é menor que o número de alunos da série (${totalPrevisto}).`);
  }
  const voltaram = resultado.filter(r => r.foiPrimeiraOpcao === false && !r.revisar);
  if (voltaram.length) md.push(`\n${voltaram.length} aluno(s) não couberam na turma da área e voltaram para a de origem: ${voltaram.map(r => `${r.aluno.nome} (${r.sala.id})`).join(', ')}.`);
  const revisar = resultado.filter(r => r.revisar);
  if (revisar.length) md.push(`\n⚠️ **Revisar manualmente** (${revisar.length}): ${revisar.map(r => `${r.aluno.nome} → ${r.sala.id} (${r.motivo})`).join('; ')}.`);
  if (naoAlocados.length) md.push(`\n⚠️ **Sem turma definida** (${naoAlocados.length}): ${naoAlocados.map(x => `${x.aluno.nome} (${x.motivo})`).join('; ')}.`);

  const origens = [...new Set(resultado.map(r => r.aluno.turma).filter(Boolean))].sort();
  const permaneceram = resultado.filter(r => r.aluno.turma && !r.mudou).length;
  md.push(`\n**De onde vem cada turma** (todos os alunos, inclusive sem resposta)\n`);
  md.push(tabela(['Turma 2027', ...origens.map(o => `vindos da ${o}`), 'Total'], grupo.salas.map(s => [s.nome,
    ...origens.map(o => resultado.filter(r => r.sala.id === s.id && r.aluno.turma === o).length),
    resultado.filter(r => r.sala.id === s.id).length])));
  md.push(`\n${permaneceram} aluno(s) seguem na mesma turma (2X → 3X); ${resultado.filter(r => r.mudou).length} mudam de turma.`);

  // Composição: por área e por turma de origem (mistura das turmas atuais)
  const areasUsadas = AREAS.filter(ar => resultado.some(r => r.aluno.areaPrincipal === ar.id));
  md.push(`\n**Composição por área** (só quem respondeu; sem resposta à parte)\n`);
  md.push(tabela(['Turma', ...areasUsadas.map(a => a.nome), 'Sem resposta'], grupo.salas.map(s => [s.nome,
    ...areasUsadas.map(ar => resultado.filter(r => r.sala.id === s.id && r.aluno.areaPrincipal === ar.id).length),
    resultado.filter(r => r.sala.id === s.id && r.aluno.semResposta).length])));
}

if (!turmaOficial.size) {
  md.push(`\n> Turma atual: usada a que o aluno informou no formulário (não há \`analise/dados/turmas-2026.csv\`). Quem não respondeu fica sem turma conhecida.`);
}
if (transferidosExcluidos.length || foraDaListaOficial.length) {
  md.push(`\n## Conferência com a lista oficial de turmas\n`);
  if (transferidosExcluidos.length) md.push(`Transferidos, fora da análise (${transferidosExcluidos.length}): ${transferidosExcluidos.join(', ')}.`);
  if (transferidosQueResponderam.length) md.push(`\n⚠️ Responderam o formulário mas constam como transferidos: ${transferidosQueResponderam.join(', ')}.`);
  if (foraDaListaOficial.length) md.push(`\n⚠️ Estão na 2ª série do sistema (src/alunos.js) mas **não aparecem na lista oficial** (${foraDaListaOficial.length}): ${foraDaListaOficial.map(a => `${a.nome} (${a.matricula})`).join(', ')}. Confirmar com o professor se ainda são alunos e de qual turma.`);
}
if (divergenciasTurma.length) {
  md.push(`\n## Turma informada diferente da lista oficial (valeu a oficial)\n`);
  divergenciasTurma.forEach(d => md.push(`- ${d.nome}: informou ${d.declarada}, oficial ${d.oficial}`));
}

if (naoReconhecidos.cursos.size || naoReconhecidos.universidades.size) {
  md.push(`\n## Textos não reconhecidos (revisar e, se for o caso, acrescentar em src/pretensoes/catalogo.js)\n`);
  if (naoReconhecidos.cursos.size) md.push(`Cursos: ${[...naoReconhecidos.cursos].map(([t, n]) => `"${t}" (${n})`).join(', ')}`);
  if (naoReconhecidos.universidades.size) md.push(`\nUniversidades: ${[...naoReconhecidos.universidades].map(([t, n]) => `"${t}" (${n})`).join(', ')}`);
}

const comObs = alunos.filter(a => a.observacoes);
if (comObs.length) {
  md.push(`\n## Observações dos alunos\n`);
  comObs.forEach(a => md.push(`- **${a.nome}** (${a.turma}): ${a.observacoes.replace(/\n+/g, ' ')}`));
}

if (semResposta.length) {
  md.push(`\n## Ainda não responderam (${semResposta.length})\n`);
  md.push(semResposta.map(a => `- ${a.nome} (${a.matricula})`).join('\n'));
}

writeFileSync(join(saida, 'relatorio.md'), md.join('\n') + '\n');

// ---------- 4. Planilha ----------
const wb = XLSX.utils.book_new();
const salaDe = (aluno, grupo) => alocacao.find(x => x.grupo.id === grupo.id).resultado.find(r => r.aluno.matricula === aluno.matricula);
const geral = [...alunos, ...semResposta.map(a => ({
  matricula: String(a.matricula), nome: a.nome, turma: origemDe(a.matricula, '') ?? '', areaPrincipal: null, curso1: '(não respondeu)', curso2: '', universidades: [], reforco: [], fezTreineiro: null,
}))].map(a => ({
  'NOME': a.nome.toUpperCase(), 'TURMA ATUAL': a.turma, 'MATRÍCULA': a.matricula,
  'ÁREA': a.areaPrincipal ? rotulo(AREAS, a.areaPrincipal) : '', 'CURSO 1': a.curso1, 'CURSO 2': a.curso2,
  'UNIVERSIDADES': a.universidades.map(u => u.sigla).join('; '),
  'APROFUNDAR': a.reforco.map(r => rotulo(REFORCO, r)).join('; '),
  'TREINEIRO': a.fezTreineiro === null ? '' : a.fezTreineiro ? 'Sim' : 'Não',
  ...Object.fromEntries(config.grupos.map(g => [g.nome.toUpperCase(), salaDe(a, g)?.sala.id ?? 'A DEFINIR'])),
  'MOTIVO': config.grupos.map(g => salaDe(a, g)?.motivo ?? alocacao.find(x => x.grupo.id === g.id).naoAlocados.find(x => x.aluno.matricula === a.matricula)?.motivo ?? '').join(' | '),
})).sort((x, y) => x['NOME'].localeCompare(y['NOME']));
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(geral), 'Geral');

for (const { grupo, resultado } of alocacao) {
  for (const sala of grupo.salas) {
    const linhas = resultado.filter(r => r.sala.id === sala.id)
      .map(r => ({ 'NOME': r.aluno.nome.toUpperCase(), 'TURMA ATUAL': r.aluno.turma, 'MATRÍCULA': r.aluno.matricula, 'SITUAÇÃO': r.revisar ? 'REVISAR' : r.mudou ? 'MUDA DE TURMA' : 'MESMA TURMA', 'ÁREA': r.aluno.areaPrincipal ? rotulo(AREAS, r.aluno.areaPrincipal) : '', 'CURSO 1': r.aluno.curso1, 'MOTIVO': r.motivo }))
      .sort((x, y) => x['NOME'].localeCompare(y['NOME']));
    const ws = XLSX.utils.json_to_sheet(linhas.length ? linhas : [{ 'NOME': '(vazia)' }]);
    ws['!cols'] = [{ wch: 40 }, { wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 30 }, { wch: 28 }, { wch: 80 }];
    XLSX.utils.book_append_sheet(wb, ws, (config.grupos.length === 1 ? sala.nome : `${grupo.id} - ${sala.nome}`).slice(0, 31));
  }
}
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(
  semResposta.length ? semResposta.map(a => ({ 'NOME': a.nome, 'MATRÍCULA': a.matricula })) : [{ 'NOME': 'Todos responderam' }]
), 'Sem resposta');
XLSX.writeFile(wb, join(saida, 'alocacao.xlsx'));

writeFileSync(join(saida, 'respostas-normalizadas.json'), JSON.stringify(alunos, null, 2));

console.log(`Respostas: ${N}/${roster.length}. Saídas em ${saida}:`);
console.log('  relatorio.md, alocacao.xlsx, respostas-normalizadas.json');
for (const { grupo, resultado, naoAlocados } of alocacao) {
  console.log(`  ${grupo.nome}: ` + grupo.salas.map(s => `${s.nome} ${resultado.filter(r => r.sala.id === s.id).length}/${s.capacidade}`).join(', ') + (naoAlocados.length ? `, SEM VAGA ${naoAlocados.length}` : ''));
}
