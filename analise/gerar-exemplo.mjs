// Gera respostas FICTÍCIAS para testar a análise sem depender do Firestore.
// Usa matrículas e nomes reais da 2ª série (para o cruzamento "quem não respondeu" funcionar), mas as respostas são aleatórias.
// Saída: analise/dados/respostas-exemplo.json (fora do git). Uso: node analise/gerar-exemplo.mjs
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ALUNOS_2026 } from '../src/alunos.js';
import { SERIE_ALVO, TURMAS, CURSOS, UNIVERSIDADES, FORMAS_INGRESSO, VESTIBULARES, REFORCO } from '../src/pretensoes/catalogo.js';

let semente = 42; // aleatório reprodutível
const rand = () => ((semente = (semente * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const um = (lista) => lista[Math.floor(rand() * lista.length)];
const alguns = (lista, max) => [...new Set(Array.from({ length: 1 + Math.floor(rand() * max) }, () => um(lista)))];

// Se existir a lista oficial (analise/dados/turmas-2026.csv), usa as turmas reais nas respostas fictícias.
const oficialPath = join(dirname(fileURLToPath(import.meta.url)), 'dados', 'turmas-2026.csv');
const turmaReal = new Map(existsSync(oficialPath) ? readFileSync(oficialPath, 'utf8').split(/\r?\n/).slice(1).map(l => l.split(';')).filter(c => c[1]).map(c => [c[0], c[1]]) : []);
const respostas = ALUNOS_2026.filter(a => a.serie === SERIE_ALVO)
  .filter(() => rand() < 0.88) // ~88% de participação
  .map(a => {
    const curso = um(CURSOS);
    const fez = rand() < 0.35;
    return {
      matricula: String(a.matricula), nome: a.nome, turma: turmaReal.get(String(a.matricula)) ?? um(TURMAS), area: curso.area,
      curso1: rand() < 0.1 ? curso.nome.toLowerCase() + ' na federal' : curso.nome, // alguns textos "sujos"
      curso2: rand() < 0.5 ? um(CURSOS).nome : '',
      universidades: alguns(UNIVERSIDADES.map(u => u.sigla), 4).map(u => (rand() < 0.1 ? u.toLowerCase() + ' campinas' : u)),
      formasIngresso: alguns(FORMAS_INGRESSO.map(f => f.id), 2),
      reforco: alguns(REFORCO.map(r => r.id), 3),
      fezTreineiro: fez ? 'Sim' : 'Não',
      vestibularesTreineiro: fez ? alguns(VESTIBULARES.map(v => v.id), 2) : [],
      outrosTreineiro: '', observacoes: rand() < 0.1 ? 'Tenho dúvida entre duas carreiras.' : '',
      serieAtual: SERIE_ALVO, anoDestino: 2027, schemaVersion: 1, atualizadoEm: new Date().toISOString(),
    };
  });

const dir = join(dirname(fileURLToPath(import.meta.url)), 'dados');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'respostas-exemplo.json'), JSON.stringify({ exportadoEm: 'EXEMPLO FICTÍCIO', respostas }, null, 2));
// Lista "oficial" fictícia de turmas: igual à informada, exceto 2 divergências, e com turma para quem não respondeu.
const declarada = new Map(respostas.map(r => [r.matricula, r.turma]));
let divergencias = 2;
const linhas = ALUNOS_2026.filter(a => a.serie === SERIE_ALVO).map(a => {
  const m = String(a.matricula);
  let t = declarada.get(m) ?? um(TURMAS);
  if (declarada.has(m) && divergencias > 0 && rand() < 0.1) { divergencias--; t = TURMAS.find(x => x !== t); }
  return `${m};${t}`;
});
writeFileSync(join(dir, 'turmas-exemplo.csv'), ['matricula;turma', ...linhas].join('\n'));
console.log(`${respostas.length} respostas fictícias em analise/dados/respostas-exemplo.json (+ turmas-exemplo.csv)`);
