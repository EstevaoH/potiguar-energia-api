import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';

// Interface para o cadastro obrigatório (RF02)
interface SignUpBody {
    fullName: string;
    email: string;
    phone: string;
    password?: string;
}

// Interface para o Login (RF04)
interface SignInBody {
    email: string;
    password?: string;
}

interface ResetPasswordBody {
    email: string
    password: string;
    newPassword: string;
}

interface ForgotPasswordBody {
    email: string;
}

export async function authRoutes(fastify: FastifyInstance) {

    // RF02 - Cadastro de Usuário Comum
    fastify.post('/auth/signup', async (request: FastifyRequest<{ Body: SignUpBody }>, reply: FastifyReply) => {
        const { fullName, email, phone, password } = request.body;

        if (!fullName || !email || !phone || !password) {
            return reply.status(400).send({ error: 'Nome, e-mail, telefone e senha são obrigatórios.' });
        }

        // Registra o usuário no microsserviço de autenticação do Supabase
        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                // Passamos os dados extras no metadata para o Gatilho do SQL salvar no perfil público
                data: {
                    full_name: fullName,
                    phone: phone
                }
            }
        });

        if (error) {
            return reply.status(400).send({ error: error.message });
        }

        return reply.status(201).send({
            message: 'Usuário cadastrado com sucesso!',
            user: {
                id: data.user?.id,
                email: data.user?.email
            }
        });
    });

    // RF04 - Login de Usuário (Gera o Token de Autenticação)
    fastify.post('/auth/signin', async (request: FastifyRequest<{ Body: SignInBody }>, reply: FastifyReply) => {
        const { email, password } = request.body;

        if (!email || !password) {
            return reply.status(400).send({ error: 'E-mail e senha são obrigatórios.' });
        }

        const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password
        });

        if (error) {
            return reply.status(401).send({ error: 'Credenciais inválidas ou incorretas.' });
        }

        // Retorna o access_token que o front-end usará para operações protegidas
        return reply.status(200).send({
            message: 'Autenticado com sucesso!',
            session: {
                access_token: data.session.access_token,
                expires_at: data.session.expires_at,
                user: {
                    id: data.user.id,
                    email: data.user.email
                }
            }
        });
    });

    fastify.post('/auth/logout', async (request: FastifyRequest, reply: FastifyReply) => {
        const { error } = await supabase.auth.signOut();

        if (error) {
            return reply.status(400).send({ error: error.message });
        }

        return reply.status(200).send({
            message: 'Logout realizado com sucesso!',
        });
    });

    fastify.put('auth/forgot-password', async (request: FastifyRequest<{ Body: ForgotPasswordBody }>, reply: FastifyReply) => {
        const { email } = request.body;

        if (!email) {
            return reply.status(400).send({ error: 'E-mail é obrigatório.' });
        }

        const { error } = await supabase.auth.resetPasswordForEmail(email);

        if (error) {
            return reply.status(400).send({ error: error.message });
        }

        return reply.status(200).send({
            message: 'E-mail de redefinição de senha enviado com sucesso!',
        });
    });

    fastify.put('/auth/reset-password', async (request: FastifyRequest<{ Body: ResetPasswordBody }>, reply: FastifyReply) => {
        const { password, newPassword, email } = request.body;

        if (!password || !newPassword || !email) {
            return reply.status(400).send({ error: 'Senha atual e nova senha são obrigatórios.' });
        }

        // Verifica a senha atual
        const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
            email,
            password,
        });

        if (signInError || !authData.user) {
            return reply.status(400).send({ error: 'A senha atual está incorreta.' });
        }

        // Atualiza para a nova senha
        const { error: updateError } = await supabase.auth.admin.updateUserById(
            authData.user.id,
            { password: newPassword }
        );

        if (updateError) {
            return reply.status(400).send({ error: updateError.message });
        }

        return reply.status(200).send({
            message: 'Senha alterada com sucesso!',
        });
    });
}