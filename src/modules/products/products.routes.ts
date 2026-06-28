import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';

interface ProductsQuery {
    categorySlug?: string;
}

export async function productsRoutes(fastify: FastifyInstance) {

    // RF21/RF22 - Rota pública para listar produtos (com filtro opcional por categoria)
    fastify.get('/products', async (request: FastifyRequest<{ Querystring: ProductsQuery }>, reply: FastifyReply) => {
        const { categorySlug } = request.query;

        // Inicia a query na tabela de produtos selecionando também dados da categoria vinculada
        let query = supabase
            .from('products')
            .select(`
        id, name, description, technical_description, price, weight_kg, cubage_m3, images, is_active,
        categories (name, slug)
      `)
            .eq('is_active', true); // Apenas produtos ativos no catálogo (RF21)

        // Se o front-end passar um filtro de categoria (ex: ?categorySlug=paineis-solares)
        if (categorySlug) {
            query = query.eq('categories.slug', categorySlug);
        }

        const { data: products, error } = await query;

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao buscar produtos no catálogo.' });
        }

        // Filtra caso a junção traga nulo devido a um slug inexistente
        const filteredProducts = products.filter(product => product.categories !== null);

        return reply.status(200).send(filteredProducts);
    });
}