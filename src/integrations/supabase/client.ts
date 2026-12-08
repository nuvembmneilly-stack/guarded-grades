import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "http://127.0.0.1:54321";
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

if (import.meta.env.PROD && (SUPABASE_URL.includes("127.0.0.1") || SUPABASE_URL.includes("localhost"))) {
  console.error(
    "⚠️ AVISO DE CONFIGURAÇÃO SUPABASE:\n" +
    "A aplicação está em produção mas a VITE_SUPABASE_URL aponta para 127.0.0.1/localhost.\n" +
    "Dispositivos móveis (celulares) e outros computadores não conseguirão conectar ao Supabase local.\n" +
    "Por favor, configure as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no painel da Vercel."
  );
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);