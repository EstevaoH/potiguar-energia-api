import Fastify from 'fastify';
import cors from '@fastify/cors';
import 'dotenv/config';
import { simulatorRoutes } from './modules/simulator/simulator.routes.js';
import { productsRoutes } from './modules/products/products.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { cartRoutes } from './modules/cart/cart.routes.js';
import { checkoutRoutes } from './modules/checkout/checkout.routes.js';
import { addressRoutes } from './modules/auth/address.routes.js';
import { customerRoutes } from './modules/auth/customer.routes.js';
import { webhookRoutes } from './modules/checkout/webhook.routes.js';

const fastify = Fastify({
    logger: true // Mantém logs detalhados das requisições no terminal
});

fastify.register(cors, {
    origin: '*', // Permitir de qualquer origem (em prod usar a URL do frontend)
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
});

// Rota de teste inicial
fastify.get('/health', async (request, reply) => {
    return { status: 'OK', message: 'API Potiguar Energia Solar operando perfeitamente.' };
});

fastify.register(authRoutes, { prefix: '/api' });

fastify.register(simulatorRoutes, { prefix: '/api' });
fastify.register(productsRoutes, { prefix: '/api' });
fastify.register(addressRoutes, { prefix: '/api' });
fastify.register(cartRoutes, { prefix: '/api' });
fastify.register(checkoutRoutes, { prefix: '/api' });
fastify.register(customerRoutes, { prefix: '/api' });
fastify.register(webhookRoutes, { prefix: '/api' });

// Inicialização do servidor
const start = async () => {
    try {
        const port = Number(process.env.PORT) || 3333;
        await fastify.listen({ port, host: '0.0.0.0' });
        console.log(`🚀 Servidor rodando em http://localhost:${port}`);
    } catch (err) {
        fastify.log.error(err);
        process.exit(1);
    }
};

start();