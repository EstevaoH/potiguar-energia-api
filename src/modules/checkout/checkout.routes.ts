import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';
import { requireAuth } from '../../middlewares/require-auth.js'; // RF04
import { PaymentService } from './services/payment.service.js';

interface CreateOrderBody {
    paymentMethod: 'Pix' | 'Boleto Bancário' | 'Cartão de Crédito' | 'Cartão de Débito';
    billingAddressId: string;
    deliveryAddressId: string;
    totalFreight: number;
    cardData?: { // <-- Certifique-se de adicionar este bloco com a interrogação (?) de opcional
        number: string;
        holderName: string;
        expiration: string;
        cvv: string;
    };

}

interface FreightQuery {
    cep: string;
}

export async function checkoutRoutes(fastify: FastifyInstance) {

    // Bloqueia fluxo de checkout para não autenticados (RF04, RF07)
    fastify.addHook('preHandler', requireAuth);

    // RF10 - Cálculo de Frete por Cubagem e Peso
    fastify.get('/checkout/shipping-quote', async (request: FastifyRequest<{ Querystring: FreightQuery }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const { cep } = request.query;

        if (!cep) {
            return reply.status(400).send({ error: 'O CEP de destino é obrigatório.' });
        }

        const { data: items, error } = await supabase
            .from('cart_items')
            .select('quantity, product:product_id (weight_kg, cubage_m3)')
            .eq('profile_id', profileId);

        if (error || !items || items.length === 0) {
            return reply.status(400).send({ error: 'Carrinho vazio.' });
        }

        let totalWeight = 0;
        let totalCubage = 0;

        items.forEach((item: any) => {
            if (item.product) {
                totalWeight += item.product.weight_kg * item.quantity;
                totalCubage += item.product.cubage_m3 * item.quantity;
            }
        });

        const baseRate = 150.00;
        const weightFactor = totalWeight * 0.50;
        const cubageFactor = totalCubage * 300.00;
        const shippingCost = baseRate + weightFactor + cubageFactor;

        return reply.status(200).send({
            destinationCep: cep,
            cargoMetrics: { totalItemsWeightKg: totalWeight, totalItemsCubageM3: totalCubage },
            shippingCost: Number(shippingCost.toFixed(2))
        });
    });

    // RF08/RF09 - Finalização do Pedido Integrado ao AbacatePay
    fastify.post('/checkout/order', async (request: FastifyRequest<{ Body: CreateOrderBody }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const { paymentMethod, billingAddressId, deliveryAddressId, totalFreight, cardData } = request.body;
        console.log(request.user)
        if (!paymentMethod || !billingAddressId || !deliveryAddressId || totalFreight === undefined) {
            return reply.status(400).send({ error: 'Dados insuficientes para processar o pedido.' });
        }

        // 1. Busca dados do Cliente
        const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', profileId).single();
        console.log('CONTEÚDO DO PROFILE:', profile);
        console.log('ERRO DO SUPABASE:', profileError);

        if (profileError || !profile) {
            return reply.status(404).send({
                error: 'Perfil do usuário não encontrado.',
                details: profileError?.message
            });
        }
        if (!profile) return reply.status(404).send({ error: 'Perfil do usuário não encontrado.' });

        // 2. Busca Endereços salvos
        const { data: addresses } = await supabase.from('addresses').select('*').in('id', [billingAddressId, deliveryAddressId]);
        const billingAddress = addresses?.find(a => a.id === billingAddressId);
        const deliveryAddress = addresses?.find(a => a.id === deliveryAddressId);

        if (!billingAddress || !deliveryAddress) {
            return reply.status(400).send({ error: 'Endereços de cobrança ou entrega inválidos.' });
        }

        // 3. Busca itens do Carrinho
        const { data: cartItems } = await supabase.from('cart_items').select('quantity, product:product_id (id, name, price)').eq('profile_id', profileId);
        if (!cartItems || cartItems.length === 0) {
            return reply.status(400).send({ error: 'Não há itens no seu carrinho.' });
        }

        // 4. Cálculos Totais
        let totalProducts = 0;
        cartItems.forEach((item: any) => { totalProducts += (item.product.price * item.quantity); });
        const totalOrder = totalProducts + totalFreight;

        // 5. Inserir Pedido Principal no Banco de Dados
        // Se o método for Cartão, podemos opcionalmente inicializar como 'Aguardando pagamento' ou tratar o fluxo direto
        const initialStatus = (paymentMethod === 'Cartão de Crédito' || paymentMethod === 'Cartão de Débito') ? 'Aguardando pagamento' : 'Aguardando pagamento';

        const { data: order, error: orderError } = await supabase
            .from('orders')
            .insert({
                profile_id: profileId,
                payment_method: paymentMethod,
                status: initialStatus,
                total_products: totalProducts,
                total_freight: totalFreight,
                total_order: totalOrder,
                billing_address: billingAddress,
                delivery_address: deliveryAddress
            }).select().single();

        if (orderError) return reply.status(500).send({ error: 'Falha ao registrar o pedido.' });

        // 6. Inserir os Itens do Pedido no Banco
        const orderItemsPayload = cartItems.map((item: any) => ({
            order_id: order.id,
            product_id: item.product.id,
            quantity: item.quantity,
            unit_price: item.product.price,
            total_price: item.product.price * item.quantity
        }));
        await supabase.from('order_items').insert(orderItemsPayload);

        // 7. Chamada ao Serviço de Pagamento Isolado (RF11)
        try {
            const gatewayResult = await PaymentService.process({
                orderId: order.id,
                paymentMethod,
                totalOrder,
                customer: {
                    id: profile.id,
                    name: profile.full_name,
                    email: profile.email,
                    phone: profile.phone
                },
                cardData: cardData ? cardData : undefined
            });

            // Se o gateway aprovou o cartão instantaneamente, atualiza o status do pedido
            if ('status' in gatewayResult && gatewayResult.status === 'Pago') {
                await supabase.from('orders').update({ status: 'Pago' }).eq('id', order.id);
                order.status = 'Pago';
            }

            // 8. Grava o Histórico de Pagamento Gerado no Supabase
            await supabase.from('payments_info').insert({
                order_id: order.id,
                transaction_id: gatewayResult.transactionId,
                pix_copy_paste: 'pix_copy_paste' in gatewayResult ? gatewayResult.pix_copy_paste : null,
                pix_qr_code: 'pix_qr_code' in gatewayResult ? gatewayResult.pix_qr_code : null,
                pix_expires_at: 'pix_expires_at' in gatewayResult ? gatewayResult.pix_expires_at : null,
                pdf_boleto_url: 'pdf_boleto_url' in gatewayResult ? gatewayResult.pdf_boleto_url : null
            });

            // 9. Esvaziar carrinho do cliente após sucesso completo
            await supabase.from('cart_items').delete().eq('profile_id', profileId);

            return reply.status(201).send({
                message: 'Pedido gerado com sucesso!',
                orderId: order.id,
                status: order.status,
                financials: { totalProducts, totalFreight, totalOrder },
                payment: gatewayResult
            });

        } catch (paymentError: any) {
            fastify.log.error(paymentError);
            // Se der erro no gateway, remove o pedido para não gerar falsos registros
            await supabase.from('orders').delete().eq('id', order.id);
            return reply.status(422).send({ error: paymentError.message });
        }
    });
}