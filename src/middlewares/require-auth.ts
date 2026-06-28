import type { FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../config/supabase.js';

export async function requireAuth(request: FastifyRequest, reply: FastifyReply) {
    try {
        const authHeader = request.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return reply.status(401).send({ error: 'Acesso negado. Token de autenticação não fornecido.' });
        }

        const token = authHeader.split(' ')[1];

        // Valida o JWT enviado diretamente com o serviço de Autenticação do Supabase (RF04)
        const { data: { user }, error } = await supabase.auth.getUser(token);

        if (error || !user) {
            return reply.status(401).send({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
        }

        // Injeta o ID do usuário autenticado dentro da requisição para as rotas usarem
        request.user = { id: user.id };
    } catch (err) {
        return reply.status(401).send({ error: 'Falha na autenticação do usuário.' });
    }
}

// Tipagem do Fastify para reconhecer a nova propriedade 'user' injetada no request
declare module 'fastify' {
    interface FastifyRequest {
        user?: { id: string };
    }
}