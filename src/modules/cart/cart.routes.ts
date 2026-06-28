import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';
import { requireAuth } from '../../middlewares/require-auth.js'; // Importa a proteção (RF07)

interface AddToCartBody {
    productId: string;
    quantity: number;
}

export async function cartRoutes(fastify: FastifyInstance) {

    // Aplica o middleware de autenticação obrigatório para todas as rotas deste bloco (RF07)
    fastify.addHook('preHandler', requireAuth);

    // RF06 - Adicionar ou Atualizar item no carrinho
    fastify.post('/cart', async (request: FastifyRequest<{ Body: AddToCartBody }>, reply: FastifyReply) => {
        const { productId, quantity } = request.body;
        const profileId = request.user?.id; // Capturado pelo middleware protegido

        if (!productId || !quantity || quantity <= 0) {
            return reply.status(400).send({ error: 'ID do produto e quantidade válida são obrigatórios.' });
        }

        // Insere ou atualiza caso o produto já esteja no carrinho (UPSERT)
        const { data, error } = await supabase
            .from('cart_items')
            .upsert(
                { profile_id: profileId, product_id: productId, quantity },
                { onConflict: 'profile_id,product_id' }
            )
            .select();

        if (error) {
            fastify.log.error(error);
            console.log('------------------', error)
            return reply.status(500).send({ error: 'Erro ao gerenciar itens do carrinho.' });
        }

        return reply.status(200).send({ message: 'Carrinho atualizado com sucesso!', data });
    });

    // RF06 - Listar itens do carrinho com valores parciais calculados
    fastify.get('/cart', async (request: FastifyRequest, reply: FastifyReply) => {
        const profileId = request.user?.id;

        // Busca os itens trazendo os detalhes do preço do produto relacionado
        const { data: items, error } = await supabase
            .from('cart_items')
            .select(`
        id, quantity,
        product:product_id (id, name, price, weight_kg)
      `)
            .eq('profile_id', profileId);

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao buscar o carrinho.' });
        }

        // Calcula o valor total e as parciais dinamicamente
        const structuredItems = items.map((item: any) => {
            const unitPrice = item.product?.price || 0;
            const subtotal = unitPrice * item.quantity;
            return {
                id: item.id,
                quantity: item.quantity,
                product: item.product,
                subtotal: Number(subtotal.toFixed(2))
            };
        });

        const totalCartPrice = structuredItems.reduce((acc, item) => acc + item.subtotal, 0);

        return reply.status(200).send({
            items: structuredItems,
            totalCartPrice: Number(totalCartPrice.toFixed(2)) // Listagem atualizada com valores parciais (RF06)
        });
    });
}