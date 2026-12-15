// Catálogo compartilhado entre o formulário (navegador) e os scripts de análise (Node, pasta analise/).
// Os campos de múltipla escolha são gravados no Firestore pelo `id`, nunca pelo rótulo:
// assim dá para mudar o texto exibido sem quebrar respostas antigas.
// Se mudar um `id`, as respostas já gravadas com o id antigo deixam de ser reconhecidas.

export const COLECAO = 'pretensoes_3em_2027';
export const SCHEMA_VERSION = 1;
export const SERIE_ALVO = 2; // alunos na 2ª série agora, que vão para a 3ª em 2027
export const ANO_DESTINO = 2027;
export const TURMAS = ['2AM', '2BM', '2CM'];

// Prazo para responder (horário de Brasília). Depois disso ninguém envia; quem já respondeu ainda vê o resumo.
export const PRAZO = '2026-12-16T23:59:59-03:00'; // prorrogado em 14/12 (era domingo 13/12)
export const prazoEncerrado = () => Date.now() > new Date(PRAZO).getTime();
export const prazoTexto = () => new Date(PRAZO).toLocaleString('pt-BR', {
  weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
});

export const AREAS = [
  { id: 'exatas', nome: 'Ciências Exatas e Engenharias' },
  { id: 'saude', nome: 'Ciências Biológicas e da Saúde' },
  { id: 'humanas', nome: 'Ciências Humanas e Sociais' },
  { id: 'linguagens', nome: 'Linguagens, Letras e Artes' },
  { id: 'negocios', nome: 'Negócios, Gestão e Economia' },
  { id: 'computacao', nome: 'Computação e Tecnologia' },
  { id: 'indefinido', nome: 'Ainda não sei' },
];

// Usado para sugerir cursos no formulário e para deduzir a área na análise.
export const CURSOS = [
  // exatas
  ['Engenharia Civil', 'exatas'], ['Engenharia Mecânica', 'exatas'], ['Engenharia Elétrica', 'exatas'],
  ['Engenharia Química', 'exatas'], ['Engenharia de Produção', 'exatas'], ['Engenharia Aeronáutica', 'exatas'],
  ['Engenharia Ambiental', 'exatas'], ['Engenharia (ainda não sei qual)', 'exatas'], ['Arquitetura e Urbanismo', 'exatas'],
  ['Matemática', 'exatas'], ['Física', 'exatas'], ['Química', 'exatas'], ['Estatística', 'exatas'],
  // computação
  ['Ciência da Computação', 'computacao'], ['Engenharia de Computação', 'computacao'], ['Engenharia de Software', 'computacao'],
  ['Sistemas de Informação', 'computacao'], ['Análise e Desenvolvimento de Sistemas', 'computacao'], ['Design de Games / Jogos Digitais', 'computacao'],
  ['Ciência de Dados / Inteligência Artificial', 'computacao'],
  // saúde
  ['Medicina', 'saude'], ['Odontologia', 'saude'], ['Enfermagem', 'saude'], ['Farmácia', 'saude'], ['Biomedicina', 'saude'],
  ['Fisioterapia', 'saude'], ['Nutrição', 'saude'], ['Psicologia', 'saude'], ['Medicina Veterinária', 'saude'],
  ['Ciências Biológicas', 'saude'], ['Educação Física', 'saude'], ['Fonoaudiologia', 'saude'], ['Terapia Ocupacional', 'saude'],
  ['Agronomia', 'saude'], ['Zootecnia', 'saude'],
  // humanas
  ['Direito', 'humanas'], ['Relações Internacionais', 'humanas'], ['História', 'humanas'], ['Geografia', 'humanas'],
  ['Ciências Sociais', 'humanas'], ['Filosofia', 'humanas'], ['Pedagogia', 'humanas'], ['Serviço Social', 'humanas'],
  ['Jornalismo', 'humanas'], ['Publicidade e Propaganda', 'humanas'], ['Ciência Política', 'humanas'],
  // linguagens
  ['Letras', 'linguagens'], ['Tradução', 'linguagens'], ['Artes Visuais', 'linguagens'], ['Música', 'linguagens'],
  ['Artes Cênicas / Teatro', 'linguagens'], ['Cinema e Audiovisual', 'linguagens'], ['Design', 'linguagens'],
  ['Moda', 'linguagens'], ['Dança', 'linguagens'],
  // negócios
  ['Administração', 'negocios'], ['Economia', 'negocios'], ['Ciências Contábeis', 'negocios'], ['Marketing', 'negocios'],
  ['Comércio Exterior', 'negocios'], ['Gestão de Negócios / Empreendedorismo', 'negocios'],
  // outros
  ['Carreira militar', 'indefinido'], ['Ainda não sei', 'indefinido'],
].map(([nome, area]) => ({ nome, area }));

// `aliases` em minúsculas e sem acento: usados pela análise para normalizar o que o aluno digitou.
export const UNIVERSIDADES = [
  { sigla: 'USP', tipo: 'publica', vestibular: 'fuvest', aliases: ['universidade de sao paulo', 'fuvest'] },
  { sigla: 'UNICAMP', tipo: 'publica', vestibular: 'unicamp', aliases: ['universidade estadual de campinas', 'comvest'] },
  { sigla: 'UNESP', tipo: 'publica', vestibular: 'vunesp', aliases: ['universidade estadual paulista', 'vunesp'] },
  { sigla: 'UFSCar', tipo: 'publica', vestibular: 'enem', aliases: ['federal de sao carlos'] },
  { sigla: 'UNIFESP', tipo: 'publica', vestibular: 'enem', aliases: ['federal de sao paulo', 'escola paulista de medicina'] },
  { sigla: 'UFABC', tipo: 'publica', vestibular: 'enem', aliases: ['federal do abc'] },
  { sigla: 'ITA', tipo: 'publica', vestibular: 'proprio', aliases: ['instituto tecnologico de aeronautica'] },
  { sigla: 'IME', tipo: 'publica', vestibular: 'proprio', aliases: ['instituto militar de engenharia'] },
  { sigla: 'UFMG', tipo: 'publica', vestibular: 'enem', aliases: ['federal de minas gerais'] },
  { sigla: 'UFRJ', tipo: 'publica', vestibular: 'enem', aliases: ['federal do rio de janeiro'] },
  { sigla: 'UFPR', tipo: 'publica', vestibular: 'proprio', aliases: ['federal do parana'] },
  { sigla: 'UFSC', tipo: 'publica', vestibular: 'proprio', aliases: ['federal de santa catarina'] },
  { sigla: 'UFRGS', tipo: 'publica', vestibular: 'proprio', aliases: ['federal do rio grande do sul'] },
  { sigla: 'UnB', tipo: 'publica', vestibular: 'proprio', aliases: ['universidade de brasilia'] },
  { sigla: 'UERJ', tipo: 'publica', vestibular: 'uerj', aliases: ['estadual do rio de janeiro'] },
  { sigla: 'PUC-SP', tipo: 'particular', vestibular: 'particular', aliases: ['puc sp', 'pucsp', 'puc sao paulo'] },
  { sigla: 'PUC-Campinas', tipo: 'particular', vestibular: 'particular', aliases: ['puc campinas', 'puccamp'] },
  { sigla: 'PUC-PR', tipo: 'particular', vestibular: 'particular', aliases: ['puc pr', 'pucpr', 'puc parana'] },
  { sigla: 'PUC-Rio', tipo: 'particular', vestibular: 'particular', aliases: ['puc rio', 'pucrio'] },
  { sigla: 'Mackenzie', tipo: 'particular', vestibular: 'particular', aliases: ['mackenzie', 'mack'] },
  { sigla: 'Insper', tipo: 'particular', vestibular: 'particular', aliases: [] },
  { sigla: 'FGV', tipo: 'particular', vestibular: 'particular', aliases: ['getulio vargas'] },
  { sigla: 'ESPM', tipo: 'particular', vestibular: 'particular', aliases: [] },
  { sigla: 'FAAP', tipo: 'particular', vestibular: 'particular', aliases: [] },
  { sigla: 'Einstein', tipo: 'particular', vestibular: 'particular', aliases: ['albert einstein', 'faculdade israelita'] },
  { sigla: 'Santa Casa', tipo: 'particular', vestibular: 'particular', aliases: ['santa casa de sao paulo'] },
  { sigla: 'FEI', tipo: 'particular', vestibular: 'particular', aliases: [] },
  { sigla: 'Mauá', tipo: 'particular', vestibular: 'particular', aliases: ['maua', 'instituto maua'] },
  { sigla: 'Exterior', tipo: 'exterior', vestibular: 'exterior', aliases: ['exterior', 'fora do brasil', 'eua', 'estados unidos', 'europa', 'portugal', 'canada'] },
];

export const FORMAS_INGRESSO = [
  { id: 'vestibular_publico', nome: 'Vestibular próprio (FUVEST, UNICAMP, VUNESP...)' },
  { id: 'enem_sisu', nome: 'ENEM / SISU' },
  { id: 'enem_prouni_fies', nome: 'ENEM / ProUni ou FIES' },
  { id: 'particular', nome: 'Universidade particular (vestibular próprio)' },
  { id: 'exterior', nome: 'Universidade no exterior' },
  { id: 'indefinido', nome: 'Ainda não sei' },
];

export const VESTIBULARES = [
  { id: 'enem', nome: 'ENEM' },
  { id: 'fuvest', nome: 'FUVEST (USP)' },
  { id: 'unicamp', nome: 'UNICAMP (Comvest)' },
  { id: 'vunesp', nome: 'VUNESP (UNESP)' },
  { id: 'ufscar', nome: 'UFSCar' },
  { id: 'uerj', nome: 'UERJ' },
  { id: 'particular', nome: 'Particular (PUC, Mackenzie, Insper...)' },
];

// Áreas de aprofundamento no 3º ano. Os ids casam com o campo `reforco` das salas em analise/salas.config.json.
export const REFORCO = [
  { id: 'matematica', nome: 'Matemática' },
  { id: 'natureza', nome: 'Ciências da Natureza (Física, Química, Biologia)' },
  { id: 'humanas', nome: 'Ciências Humanas (História, Geografia, Filosofia, Sociologia)' },
  { id: 'linguagens', nome: 'Linguagens (Português, Literatura, Inglês)' },
  { id: 'redacao', nome: 'Redação' },
];

export const rotulo = (lista, id) => lista.find(x => x.id === id)?.nome ?? id;
export const areaDoCurso = (nomeCurso) => {
  const n = normalizar(nomeCurso);
  return CURSOS.find(c => normalizar(c.nome) === n)?.area ?? null;
};
// Versão tolerante para a análise: aceita "direito na federal", "medicina usp" etc. (pega o nome de curso mais longo contido no texto).
export const areaDoCursoAproximada = (texto) => {
  const exata = areaDoCurso(texto);
  if (exata) return exata;
  const n = ` ${normalizar(texto)} `;
  const candidatos = CURSOS.filter(c => n.includes(` ${normalizar(c.nome)} `))
    .sort((a, b) => normalizar(b.nome).length - normalizar(a.nome).length);
  return candidatos[0]?.area ?? null;
};
export const normalizar = (s = '') => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
