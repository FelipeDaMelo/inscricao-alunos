import React, { useState } from 'react';
import { db } from '../firebase';
import { collection, doc, getDoc, getDocs, runTransaction, serverTimestamp } from 'firebase/firestore';
import { ALUNOS_2026 } from '../alunos';
import logo from '../logo-marista.png';
import { CheckCircle, LogIn, Send, Info, GraduationCap, AlertTriangle, Plus, X, Lock } from 'lucide-react';
import * as XLSX from 'xlsx';

import {
  COLECAO, SCHEMA_VERSION, SERIE_ALVO, ANO_DESTINO, TURMAS, AREAS, CURSOS, UNIVERSIDADES,
  FORMAS_INGRESSO, VESTIBULARES, REFORCO, rotulo, areaDoCurso, prazoEncerrado, prazoTexto,
} from './catalogo';

const FORM_VAZIO = {
  turma: '',
  area: '',
  curso1: '',
  curso2: '',
  universidades: [''],
  formasIngresso: [],
  reforco: [],
  fezTreineiro: '',
  vestibularesTreineiro: [],
  outrosTreineiro: '',
  observacoes: '',
};

// Traduz erros de conexão do Firestore para uma mensagem que o aluno entenda.
const mensagemDeErro = (err) => {
  const m = String(err?.message || err);
  if (/offline|unavailable|network|Failed to fetch/i.test(m) || err?.code === 'unavailable') {
    return 'Sem conexão com o servidor. Verifique sua internet (ou troque de rede/desative o bloqueador de anúncios) e tente de novo. Suas respostas NÃO foram enviadas.';
  }
  if (err?.code === 'permission-denied' || /permission/i.test(m)) {
    return 'O servidor recusou a operação (permissão). Avise o prof. Felipe.';
  }
  return m;
};

const inputCls = 'w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none';
const labelCls = 'block text-sm font-bold text-slate-700 mb-2';

const Pretensoes = () => {
  const [screen, setScreen] = useState('login');
  const [matricula, setMatricula] = useState('');
  const [aluno, setAluno] = useState(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [enviado, setEnviado] = useState(null); // resposta já gravada (somente leitura)
  const [msg, setMsg] = useState('');
  const [processando, setProcessando] = useState(false);

  const set = (campo, valor) => setForm(f => ({ ...f, [campo]: valor }));
  const toggle = (campo, valor) => setForm(f => ({
    ...f,
    [campo]: f[campo].includes(valor) ? f[campo].filter(v => v !== valor) : [...f[campo], valor],
  }));

  // --- EXPORTAÇÃO (admin digita o código de exportação no campo de matrícula) ---
  const exportarExcel = async () => {
    const snap = await getDocs(collection(db, COLECAO));
    if (snap.empty) throw new Error('Nenhuma resposta encontrada.');

    const respostas = snap.docs.map(d => d.data());
    const maxUnis = Math.max(1, ...respostas.map(r => (r.universidades || []).length));
    const linhas = respostas.map(r => ({
      'NOME COMPLETO': (r.nome || '').toUpperCase(),
      'TURMA': r.turma || '',
      'MATRÍCULA': r.matricula,
      'ÁREA': rotulo(AREAS, r.area) || '',
      'CURSO (1ª OPÇÃO)': r.curso1 || '',
      'CURSO (2ª OPÇÃO)': r.curso2 || '',
      ...Object.fromEntries(Array.from({ length: maxUnis }, (_, i) => [`UNIVERSIDADE ${i + 1}`, (r.universidades || [])[i] || ''])),
      'FORMA DE INGRESSO': (r.formasIngresso || []).map(id => rotulo(FORMAS_INGRESSO, id)).join('; '),
      'QUER APROFUNDAR': (r.reforco || []).map(id => rotulo(REFORCO, id)).join('; '),
      'JÁ FEZ TREINEIRO?': r.fezTreineiro || '',
      'VESTIBULARES COMO TREINEIRO': [...(r.vestibularesTreineiro || []).map(id => rotulo(VESTIBULARES, id)), r.outrosTreineiro].filter(Boolean).join('; '),
      'OBSERVAÇÕES': r.observacoes || '',
      'ÚLTIMA ATUALIZAÇÃO': r.atualizadoEm?.toDate().toLocaleString('pt-BR') || '',
    })).sort((a, b) => a['TURMA'].localeCompare(b['TURMA']) || a['NOME COMPLETO'].localeCompare(b['NOME COMPLETO']));

    // Quem ainda não respondeu
    const respondidos = new Set(snap.docs.map(d => d.id));
    const pendentes = ALUNOS_2026
      .filter(a => a.serie === SERIE_ALVO && !respondidos.has(a.matricula.toString()))
      .map(a => ({ 'NOME COMPLETO': a.nome.toUpperCase(), 'MATRÍCULA': a.matricula }))
      .sort((a, b) => a['NOME COMPLETO'].localeCompare(b['NOME COMPLETO']));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(linhas);
    ws['!cols'] = [{ wch: 40 }, { wch: 8 }, { wch: 14 }, { wch: 30 }, { wch: 28 }, { wch: 28 }, ...Array(maxUnis).fill({ wch: 18 }), { wch: 45 }, { wch: 40 }, { wch: 12 }, { wch: 40 }, { wch: 40 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Respostas');
    const wsP = XLSX.utils.json_to_sheet(pendentes.length ? pendentes : [{ 'NOME COMPLETO': 'Todos responderam!' }]);
    wsP['!cols'] = [{ wch: 40 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, wsP, 'Não responderam');
    XLSX.writeFile(wb, 'Pretensoes_Universitarias_3EM_2027.xlsx');
    return { total: linhas.length, pendentes: pendentes.length };
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setMsg('');
    const codigo = matricula.trim();
    const exportCode = import.meta.env.VITE_EXPORT_CODE;

    setProcessando(true);
    try {
      if (exportCode && codigo === exportCode) {
        const r = await exportarExcel();
        setMsg(`Planilha exportada: ${r.total} respostas, ${r.pendentes} pendentes.`);
        setMatricula('');
        return;
      }

      const encontrado = ALUNOS_2026.find(a => a.matricula.toString() === codigo);
      if (!encontrado) throw new Error('Matrícula não encontrada.');
      if (encontrado.serie !== SERIE_ALVO) throw new Error('Este formulário é apenas para os alunos da 2ª série.');

      const snap = await getDoc(doc(db, COLECAO, codigo));
      setAluno(encontrado);
      if (snap.exists()) {
        // Envio é definitivo: quem já respondeu só vê o resumo.
        setEnviado(snap.data());
        setScreen('resumo');
      } else if (prazoEncerrado()) {
        throw new Error(`O prazo para responder terminou (${prazoTexto()}). Procure o prof. Felipe.`);
      } else {
        setForm(FORM_VAZIO);
        setScreen('form');
      }
    } catch (err) {
      setMsg(mensagemDeErro(err));
    } finally {
      setProcessando(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg('');
    if (!form.universidades.some(u => u.trim())) return setMsg('Indique pelo menos uma universidade.');
    if (form.formasIngresso.length === 0) return setMsg('Marque pelo menos uma forma de ingresso (ou "Ainda não sei").');
    if (form.reforco.length === 0) return setMsg('Marque pelo menos uma área que quer aprofundar no 3º ano.');
    if (!form.fezTreineiro) return setMsg('Responda se já fez algum vestibular como treineiro.');
    if (form.fezTreineiro === 'Sim' && form.vestibularesTreineiro.length === 0 && !form.outrosTreineiro.trim()) {
      return setMsg('Indique qual(is) vestibular(es) você fez como treineiro.');
    }

    const dados = { ...form };
    if (dados.fezTreineiro !== 'Sim') {
      dados.vestibularesTreineiro = [];
      dados.outrosTreineiro = '';
    }
    Object.keys(dados).forEach(k => { if (typeof dados[k] === 'string') dados[k] = dados[k].trim(); });
    dados.universidades = dados.universidades.map(u => u.trim()).filter(Boolean);

    if (prazoEncerrado()) return setMsg(`O prazo para responder terminou (${prazoTexto()}).`);
    if (!window.confirm('Confirma o envio? Depois de enviar, NÃO será possível alterar as respostas.')) return;

    setProcessando(true);
    try {
      const registro = {
        ...dados,
        nome: aluno.nome,
        matricula: aluno.matricula.toString(),
        serieAtual: SERIE_ALVO,
        anoDestino: ANO_DESTINO,
        schemaVersion: SCHEMA_VERSION,
        atualizadoEm: serverTimestamp(),
      };
      const ref = doc(db, COLECAO, aluno.matricula.toString());
      // Transação: só grava se ainda não existir resposta (evita sobrescrever em duas abas ao mesmo tempo).
      await runTransaction(db, async (t) => {
        const atual = await t.get(ref);
        if (atual.exists()) throw new Error('JA_ENVIADO');
        t.set(ref, registro);
      });
      setEnviado({ ...registro, atualizadoEm: null });
      setScreen('success');
    } catch (err) {
      if (err.message === 'JA_ENVIADO') {
        const snap = await getDoc(doc(db, COLECAO, aluno.matricula.toString()));
        setEnviado(snap.data());
        setScreen('resumo');
      } else {
        setMsg('Erro ao enviar: ' + mensagemDeErro(err));
      }
    } finally {
      setProcessando(false);
    }
  };

  const Erro = () => msg ? (
    <div className="flex items-center justify-center gap-2 text-red-600 text-sm bg-red-50 p-3 rounded-xl w-full">
      <AlertTriangle size={16} /><span>{msg}</span>
    </div>
  ) : null;

  const Resumo = ({ r }) => {
    const Linha = ({ titulo, valor }) => valor ? (
      <div className="py-2 border-b border-slate-100 last:border-0">
        <p className="text-xs uppercase font-bold tracking-wide text-slate-400">{titulo}</p>
        <p className="text-slate-700">{valor}</p>
      </div>
    ) : null;
    return (
      <div className="w-full bg-slate-50 rounded-2xl p-5 border border-slate-100 text-left">
        <Linha titulo="Turma atual" valor={r.turma} />
        <Linha titulo="Área de interesse" valor={rotulo(AREAS, r.area)} />
        <Linha titulo="Curso" valor={[r.curso1, r.curso2].filter(Boolean).join(' • 2ª opção: ')} />
        <Linha titulo="Universidades" valor={(r.universidades || []).map((u, i) => `${i + 1}ª ${u}`).join('  ·  ')} />
        <Linha titulo="Forma de ingresso" valor={(r.formasIngresso || []).map(id => rotulo(FORMAS_INGRESSO, id)).join(', ')} />
        <Linha titulo="Quer aprofundar" valor={(r.reforco || []).map(id => rotulo(REFORCO, id)).join(', ')} />
        <Linha titulo="Já fez vestibular como treineiro" valor={r.fezTreineiro === 'Sim'
          ? `Sim: ${[...(r.vestibularesTreineiro || []).map(id => rotulo(VESTIBULARES, id)), r.outrosTreineiro].filter(Boolean).join(', ')}`
          : r.fezTreineiro} />
        <Linha titulo="Observações" valor={r.observacoes} />
      </div>
    );
  };

  const Chip = ({ ativo, onClick, children }) => (
    <button type="button" onClick={onClick}
      className={`px-4 py-2 rounded-full border text-sm font-medium transition-all ${ativo ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-blue-400'}`}>
      {children}
    </button>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <div className="flex-grow flex flex-col items-center justify-center p-4 md:p-8">

        {screen === 'login' && (
          <div className="w-full max-w-lg bg-white shadow-2xl rounded-3xl p-8 md:p-12 border border-slate-100 flex flex-col items-center text-center">
            <img src={logo} alt="Logo" className="mb-6 w-40 mx-auto" />
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-800 mb-2">Pretensões Universitárias</h1>
            <p className="text-blue-600 font-semibold mb-6">2ª Série → 3ª Série • 2027</p>
            <div className="bg-blue-50 border-l-4 border-blue-500 p-4 mb-8 rounded-r-xl text-sm text-blue-900 text-left leading-relaxed">
              Conte para a gente qual curso e universidade você pretende e se já fez algum vestibular como treineiro.
              Isso ajuda a escola a planejar o seu 3º ano. <strong>Atenção: o envio é definitivo, não dá para alterar depois.</strong>
            </div>
            <div className={`w-full mb-6 px-4 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${prazoEncerrado() ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
              <AlertTriangle size={16} />
              {prazoEncerrado() ? `Prazo encerrado em ${prazoTexto()}` : `Prazo: até ${prazoTexto()}`}
            </div>
            <form onSubmit={handleLogin} className="w-full space-y-4">
              <label className={labelCls}>Número de Matrícula</label>
              <input type="tel" value={matricula} onChange={e => setMatricula(e.target.value)} placeholder="Digite sua matrícula"
                className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-lg text-center focus:ring-2 focus:ring-blue-500 outline-none" required />
              <button type="submit" disabled={processando}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-4 rounded-2xl shadow-xl flex items-center justify-center gap-2 disabled:bg-slate-300">
                <LogIn size={20} /> {processando ? 'VALIDANDO...' : 'ENTRAR'}
              </button>
              <Erro />
            </form>
          </div>
        )}

        {screen === 'form' && aluno && (
          <div className="w-full max-w-3xl">
            <header className="flex flex-col items-center mb-6">
              <img src={logo} alt="Logo" className="w-32 mb-4" />
              <div className="bg-white px-6 py-2 rounded-full shadow-sm border border-slate-100 text-slate-700">
                Olá, <strong className="text-blue-700">{aluno.nome}</strong>
              </div>
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 px-4 py-2 rounded-xl mt-3 flex items-center gap-2">
                <AlertTriangle size={16} /> Responda com calma: depois de enviar, não será possível alterar. Prazo: até {prazoTexto()}.
              </p>
            </header>

            <form onSubmit={handleSubmit} className="bg-white shadow-2xl rounded-3xl p-6 md:p-10 border border-slate-100 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Sua turma atual</label>
                  <select value={form.turma} onChange={e => set('turma', e.target.value)} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {TURMAS.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Área de interesse</label>
                  <select value={form.area} onChange={e => set('area', e.target.value)} className={inputCls} required>
                    <option value="">Selecione...</option>
                    {AREAS.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
                  </select>
                </div>
              </div>

              <section className="space-y-4">
                <datalist id="cursos">{CURSOS.map(c => <option key={c.nome} value={c.nome} />)}</datalist>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2"><GraduationCap size={20} className="text-blue-600" /> Curso</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>1ª opção de curso</label>
                    <input list="cursos" value={form.curso1} className={inputCls} placeholder="Ex.: Medicina" required maxLength={100}
                      onChange={e => {
                        const v = e.target.value;
                        const area = areaDoCurso(v);
                        setForm(f => ({ ...f, curso1: v, area: area && !f.area ? area : f.area }));
                      }} />
                  </div>
                  <div>
                    <label className={labelCls}>2ª opção de curso <span className="font-normal text-slate-400">(opcional)</span></label>
                    <input list="cursos" value={form.curso2} onChange={e => set('curso2', e.target.value)} className={inputCls} placeholder="Ex.: Biomedicina" maxLength={100} />
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <h3 className="text-lg font-bold text-slate-800">Universidades pretendidas</h3>
                <datalist id="universidades">{UNIVERSIDADES.map(u => <option key={u.sigla} value={u.sigla} />)}</datalist>
                <p className="text-sm text-slate-500 -mt-2">Em ordem de preferência. Digite o nome ou escolha uma das sugestões que aparecem.</p>
                <div className="space-y-3">
                  {form.universidades.map((u, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-8 text-sm font-bold text-slate-500 text-right shrink-0">{i + 1}ª</span>
                      <input list="universidades" value={u} maxLength={100} required={i === 0}
                        onChange={e => setForm(f => ({ ...f, universidades: f.universidades.map((x, j) => j === i ? e.target.value : x) }))}
                        className={inputCls} placeholder="Digite ou escolha" />
                      {form.universidades.length > 1 && (
                        <button type="button" aria-label="Remover universidade" title="Remover"
                          onClick={() => setForm(f => ({ ...f, universidades: f.universidades.filter((_, j) => j !== i) }))}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"><X size={18} /></button>
                      )}
                    </div>
                  ))}
                  {form.universidades.length < 10 && (
                    <button type="button" onClick={() => setForm(f => ({ ...f, universidades: [...f.universidades, ''] }))}
                      className="ml-10 flex items-center gap-1 text-sm font-bold text-blue-600 hover:text-blue-800">
                      <Plus size={16} /> Adicionar outra universidade
                    </button>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Como pretende ingressar? <span className="font-normal text-slate-400">(marque quantas quiser)</span></label>
                  <div className="flex flex-wrap gap-2">
                    {FORMAS_INGRESSO.map(f => <Chip key={f.id} ativo={form.formasIngresso.includes(f.id)} onClick={() => toggle('formasIngresso', f.id)}>{f.nome}</Chip>)}
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <h3 className="text-lg font-bold text-slate-800">O que você quer aprofundar no 3º ano?</h3>
                <p className="text-sm text-slate-500 -mt-1">Pensando no vestibular que você vai prestar. Marque quantas quiser.</p>
                <div className="flex flex-wrap gap-2">
                  {REFORCO.map(r => <Chip key={r.id} ativo={form.reforco.includes(r.id)} onClick={() => toggle('reforco', r.id)}>{r.nome}</Chip>)}
                </div>
              </section>

              <section className="space-y-4 p-5 bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                <h3 className="text-lg font-bold text-slate-800">Vestibular como treineiro</h3>
                <div>
                  <label className={labelCls}>Você já fez algum vestibular como treineiro?</label>
                  <div className="flex gap-2">
                    {['Sim', 'Não'].map(v => <Chip key={v} ativo={form.fezTreineiro === v} onClick={() => set('fezTreineiro', v)}>{v}</Chip>)}
                  </div>
                </div>
                {form.fezTreineiro === 'Sim' && (
                  <div className="space-y-3">
                    <label className={labelCls}>Quais?</label>
                    <div className="flex flex-wrap gap-2">
                      {VESTIBULARES.map(v => <Chip key={v.id} ativo={form.vestibularesTreineiro.includes(v.id)} onClick={() => toggle('vestibularesTreineiro', v.id)}>{v.nome}</Chip>)}
                    </div>
                    <input value={form.outrosTreineiro} onChange={e => set('outrosTreineiro', e.target.value)} className={inputCls} placeholder="Outros (escreva aqui)" maxLength={200} />
                  </div>
                )}
              </section>

              <div>
                <label className={labelCls}>Algo mais que queira contar? <span className="font-normal text-slate-400">(opcional)</span></label>
                <textarea value={form.observacoes} onChange={e => set('observacoes', e.target.value)} rows={3} className={inputCls} maxLength={1000}
                  placeholder="Dúvidas sobre carreira, interesse em estudar fora, cursinho..." />
              </div>

              <div className="flex flex-col items-center gap-4">
                <button disabled={processando}
                  className="w-full max-w-sm bg-green-600 hover:bg-green-700 text-white font-black py-4 rounded-2xl shadow-xl flex items-center justify-center gap-3 disabled:bg-slate-300">
                  <Send size={20} /> {processando ? 'ENVIANDO...' : 'ENVIAR RESPOSTAS (DEFINITIVO)'}
                </button>
                <Erro />
              </div>
            </form>
          </div>
        )}

        {(screen === 'success' || screen === 'resumo') && enviado && (
          <div className="w-full max-w-xl bg-white shadow-2xl rounded-3xl p-8 md:p-12 border border-slate-100 flex flex-col items-center text-center">
            <img src={logo} alt="Logo" className="w-32 mb-6" />
            {screen === 'success' ? (
              <>
                <div className="w-20 h-20 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-6"><CheckCircle size={48} /></div>
                <h2 className="text-2xl font-black text-slate-800 mb-2">Respostas enviadas!</h2>
                <p className="text-slate-500 mb-6">Obrigado, {aluno?.nome?.split(' ')[0]}. Estas são as suas respostas:</p>
              </>
            ) : (
              <>
                <div className="w-20 h-20 bg-slate-100 text-slate-500 rounded-full flex items-center justify-center mb-6"><Lock size={40} /></div>
                <h2 className="text-2xl font-black text-slate-800 mb-2">Você já respondeu</h2>
                <p className="text-slate-500 mb-6">{aluno?.nome}, o envio é definitivo e não pode ser alterado. Estas são as respostas registradas:</p>
              </>
            )}
            <Resumo r={enviado} />
            <div className="flex items-center gap-2 text-slate-600 bg-slate-100 px-4 py-2 rounded-full text-sm font-bold mt-6">
              <Info size={16} /> Em caso de erro, procure o prof. Felipe.
            </div>
            <button onClick={() => window.location.reload()} className="mt-6 text-slate-400 hover:text-slate-600 text-sm">Voltar ao início</button>
          </div>
        )}
      </div>

      <footer className="text-center text-sm text-slate-400 py-4">Desenvolvido por Prof. Dr. Felipe Damas Melo</footer>
    </div>
  );
};

export default Pretensoes;
