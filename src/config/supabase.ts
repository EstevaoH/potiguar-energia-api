import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';


const supabaseUrl = process.env.SUPABASE_URL;
// Usar a service_role key no backend (servidor confiável) para bypassar o RLS do Supabase.
// A anon key respeita RLS e bloquearia operações sem policy de DELETE configurada.
const supabaseServiceKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('As variáveis SUPABASE_URL e SUPABASE_SECRET_KEY são obrigatórias no .env');
}

export const supabase = createClient(supabaseUrl, supabaseServiceKey);