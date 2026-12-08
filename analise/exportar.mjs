// Baixa todas as respostas do Firestore para analise/dados/respostas.json (dados pessoais: pasta fora do git).
// Uso: node analise/exportar.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, getDocs } from 'firebase/firestore';
import { COLECAO } from '../src/pretensoes/catalogo.js';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(
  readFileSync(join(raiz, '.env.local'), 'utf8').split(/\r?\n/)
    .filter(l => l.includes('=') && !l.trim().startsWith('#'))
    .map(l => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')])
);

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const db = getFirestore(app);

const snap = await getDocs(collection(db, COLECAO));
const respostas = snap.docs.map(d => {
  const r = d.data();
  return { ...r, atualizadoEm: r.atualizadoEm?.toDate?.().toISOString() ?? null };
});

mkdirSync(join(raiz, 'analise', 'dados'), { recursive: true });
const destino = join(raiz, 'analise', 'dados', 'respostas.json');
writeFileSync(destino, JSON.stringify({ exportadoEm: new Date().toISOString(), colecao: COLECAO, respostas }, null, 2));
console.log(`${respostas.length} respostas salvas em ${destino}`);
process.exit(0);
