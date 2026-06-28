
interface PaymentCustomer {
    id: string;
    name: string;
    email: string;
    phone: string;
}

interface ProcessPaymentInput {
    orderId: string;
    paymentMethod: 'Pix' | 'Boleto Bancário' | 'Cartão de Crédito' | 'Cartão de Débito';
    totalOrder: number;
    customer: PaymentCustomer;
    cardData?: {
        number: string;
        holderName: string;
        expiration: string;
        cvv: string;
    } | undefined;
}

export class PaymentService {

    static async process(input: ProcessPaymentInput) {
        const { orderId, paymentMethod, totalOrder, customer, cardData } = input;
        const transactionId = `TRX-${Math.floor(Math.random() * 900000 + 100000)}`;

        // ==========================================
        // REGRA 1: PROCESSAMENTO VIA PIX (AbacatePay)
        // ==========================================
        if (paymentMethod === 'Pix') {
            const abacateResponse = await fetch('https://api.abacatepay.com/v1/billing/create', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.ABACATEPAY_API_KEY}`
                },
                body: JSON.stringify({
                    frequency: 'ONE_TIME',
                    methods: ['PIX'],
                    amount: Math.round(totalOrder * 100), // Centavos
                    returnUrl: 'http://localhost:3000/painel/pedidos',
                    completionUrl: 'http://localhost:3000/painel/pedidos',
                    customerId: customer.id,
                    customer: {
                        name: customer.name,
                        email: customer.email,
                        cellphone: customer.phone
                    }
                })
            });

            const abacateData = await abacateResponse.json() as any;
            if (!abacateResponse.ok || !abacateData.data) {
                throw new Error(abacateData.message || 'Falha ao gerar cobrança no AbacatePay.');
            }

            const billing = abacateData.data;
            return {
                transactionId: billing.id,
                pix_copy_paste: billing.pix?.code || '',
                pix_qr_code: billing.pix?.qrCodeUrl || '',
                pix_expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString() // Rigoroso de 30 min (RF08)
            };
        }

        // ==========================================
        // REGRA 2: PROCESSAMENTO VIA BOLETO BANCÁRIO
        // ==========================================
        if (paymentMethod === 'Boleto Bancário') {
            // RF08 - Geração do título em tela e simulação da URL do PDF estruturado
            const pdfBoletoUrl = `https://api.potiguar.com/v1/boletos/download/${orderId}.pdf`;

            return {
                transactionId,
                pdf_boleto_url: pdfBoletoUrl,
                message: 'Boleto bancário gerado com sucesso. O arquivo PDF foi encaminhado ao e-mail cadastrado.'
            };
        }

        // ==========================================
        // REGRA 3: PROCESSAMENTO VIA CARTÃO DE CRÉDITO/DÉBITO
        // ==========================================
        if (paymentMethod === 'Cartão de Crédito' || paymentMethod === 'Cartão de Débito') {
            // RF08 - Validação obrigatória dos campos do formulário seguro do cartão antes do envio
            if (!cardData || !cardData.number || !cardData.holderName || !cardData.expiration || !cardData.cvv) {
                throw new Error('Dados do cartão de crédito/débito estão incompletos ou são inválidos.');
            }

            // Aqui integraria com a adquirente (ex: Pagar.me, Asaas, Cielo) passando os tokens protegidos do cartão
            return {
                transactionId,
                card_last_digits: cardData.number.slice(-4),
                status: 'Pago' // Cartão costuma aprovar na hora (Transparente)
            };
        }

        throw new Error('Método de pagamento não suportado pela plataforma.');
    }
}