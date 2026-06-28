import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';
import { requireAuth } from '../../middlewares/require-auth.js'; // RF04

interface OrderDetailsParams {
    orderId: string;
}

interface ProfileUpdateBody {
    full_name?: string;
    phone?: string;
    cpf?: string;
    email?: string;
}

export async function customerRoutes(fastify: FastifyInstance) {

    // Garante que apenas o cliente dono da conta acesse o painel (RF04, RF27)
    fastify.addHook('preHandler', requireAuth);

    // RF27 - Histórico Completo de Pedidos do Cliente
    fastify.get('/customer/orders', async (request: FastifyRequest, reply: FastifyReply) => {
        const profileId = request.user?.id;

        const { data: orders, error } = await supabase
            .from('orders')
            .select('id, status, payment_method, total_order, created_at')
            .eq('profile_id', profileId)
            .order('created_at', { ascending: false }); // Exibe do mais recente para o mais antigo

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao carregar o histórico de pedidos.' });
        }

        return reply.status(200).send(orders);
    });

    // RF27 - Detalhes de um Pedido Específico e Status de Acompanhamento
    fastify.get('/customer/orders/:orderId', async (request: FastifyRequest<{ Params: OrderDetailsParams }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const { orderId } = request.params;

        // Busca o pedido, garantindo que pertença ao usuário logado pelas regras de RLS
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select(`
        id, status, payment_method, total_products, total_freight, total_order, 
        billing_address, delivery_address, created_at,
        order_items (
          id, quantity, unit_price, total_price,
          product:product_id (name, images)
        )
      `)
            .eq('id', orderId)
            .eq('profile_id', profileId)
            .single();

        if (orderError || !order) {
            return reply.status(404).send({ error: 'Pedido não encontrado ou acesso negado.' });
        }

        // Busca os dados complementares de pagamento (Pix ou Boleto) criados no checkout
        const { data: paymentInfo } = await supabase
            .from('payments_info')
            .select('pix_copy_paste, pix_expires_at, pdf_boleto_url')
            .eq('order_id', orderId)
            .single();

        // Retorna o painel consolidado do pedido com o status do produto (RF27)
        return reply.status(200).send({
            order,
            payment: paymentInfo || null
        });
    });

    // RF04/RF27 - Buscar dados do perfil do cliente logado
    fastify.get('/customer/profile', async (request: FastifyRequest, reply: FastifyReply) => {
        const profileId = request.user?.id;

        const { data: profile, error } = await supabase
            .from('profiles')
            .select('id, full_name, phone, email')
            .eq('id', profileId)
            .single();

        if (error || !profile) {
            fastify.log.error(error);
            return reply.status(404).send({ error: 'Perfil não encontrado.' });
        }

        return reply.status(200).send(profile);
    });

    // RF04/RF27 - Atualizar informações da conta do cliente
    fastify.patch('/customer/profile', async (request: FastifyRequest<{ Body: ProfileUpdateBody }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const { full_name, phone, cpf, email } = request.body;

        const profileUpdates: Record<string, string> = {};
        if (full_name !== undefined) profileUpdates.full_name = full_name.trim();
        if (phone !== undefined) profileUpdates.phone = phone.trim();
        if (cpf !== undefined) profileUpdates.cpf = cpf.trim();

        // 1. Atualiza os campos de perfil na tabela `profiles` (se houver alterações)
        if (Object.keys(profileUpdates).length > 0) {
            const { error: profileError } = await supabase
                .from('profiles')
                .update(profileUpdates)
                .eq('id', profileId);

            if (profileError) {
                fastify.log.error(profileError);
                return reply.status(500).send({ error: 'Erro ao atualizar os dados do perfil.' });
            }
        }

        // 2. Atualiza o e-mail no Supabase Auth (se foi informado)
        if (email !== undefined && email.trim()) {
            const { error: authError } = await supabase.auth.admin.updateUserById(profileId!, {
                email: email.trim(),
            });

            if (authError) {
                fastify.log.error(authError);
                return reply.status(500).send({ error: 'Erro ao atualizar o e-mail da conta.' });
            }
        }

        return reply.status(200).send({ message: 'Perfil atualizado com sucesso.' });
    });
}