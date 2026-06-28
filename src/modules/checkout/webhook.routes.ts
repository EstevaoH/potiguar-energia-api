import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';

// Interface baseada no payload de webhook enviado pelo AbacatePay
interface AbacatePayWebhookBody {
    event: 'billing.paid' | 'billing.expired' | 'billing.refunded';
    data: {
        id: string; // ID da cobrança gerado no AbacatePay (Metadata transaction_id)
        status: string;
        amount: number;
    };
}

export async function webhookRoutes(fastify: FastifyInstance) {

    // Endpoint público para escutar os eventos de pagamento do gateway (RF08)
    fastify.post('/webhooks/abacatepay', async (request: FastifyRequest<{ Body: AbacatePayWebhookBody }>, reply: FastifyReply) => {
        const { event, data } = request.body;

        // Log preventivo para acompanhar a chegada dos eventos no terminal
        fastify.log.info(`[Webhook AbacatePay] Evento recebido: ${event} para a transação: ${data.id}`);

        if (!data || !data.id) {
            return reply.status(400).send({ error: 'Payload de webhook inválido.' });
        }

        // 1. Buscar a informação do pagamento local usando o ID transacional do AbacatePay
        const { data: paymentInfo, error: paymentError } = await supabase
            .from('payments_info')
            .select('order_id')
            .eq('transaction_id', data.id)
            .single();

        if (paymentError || !paymentInfo) {
            fastify.log.error(`[Webhook Erro] Transação ${data.id} não foi encontrada no Supabase.`);
            // Retornamos 404 para indicar que o registro mapeado não reside nesta base
            return reply.status(404).send({ error: 'Transação correspondente não encontrada.' });
        }

        // 2. Tratar o evento de pagamento concluído com sucesso (RF08, RF23)
        if (event === 'billing.paid') {
            fastify.log.info(`[Webhook] Confirmando pagamento do pedido: ${paymentInfo.order_id}`);

            // Atualiza o status do pedido para 'Pago' (Muda de 'Aguardando pagamento' para 'Pago') (RF23, RF48, RF49)
            const { error: updateOrderError } = await supabase
                .from('orders')
                .update({
                    status: 'Pago',
                    updated_at: new Date().toISOString()
                })
                .eq('id', paymentInfo.order_id);

            if (updateOrderError) {
                fastify.log.error(updateOrderError, `[Webhook Erro] Falha ao atualizar status do pedido ${paymentInfo.order_id}`);
                return reply.status(500).send({ error: 'Erro interno ao atualizar o pedido.' });
            }

            fastify.log.info(`[Webhook Sucesso] Pedido ${paymentInfo.order_id} atualizado com sucesso para PAGO!`);

            // NOTA COMPLEMENTAR: Este é o local ideal para disparar fluxos automatizados pós-venda,
            // como o envio do arquivo PDF do boleto/recibo por e-mail, se aplicável (RF08, RF26).
        }

        // 3. Tratar evento de expiração (Ex: Pix que passou dos 30 minutos sem pagamento) (RF08)
        else if (event === 'billing.expired') {
            fastify.log.warn(`[Webhook] A cobrança ${data.id} passou do prazo limite e expirou.`);
            // Aqui você poderia atualizar o status do pedido para um estado de 'Cancelado' se desejar.
        }

        // O AbacatePay (e qualquer gateway) exige um retorno HTTP 200 (ou 204) 
        // para saber que a sua API recebeu o aviso e parar de reenviar a requisição.
        return reply.status(200).send({ received: true });
    });
}