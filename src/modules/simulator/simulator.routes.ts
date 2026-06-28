import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

// Definição do formato dos dados que a rota espera receber (RF12)
interface SimulatorBody {
    monthlyConsumption: number; // em kWh ou Reais
    location: string;           // Foco em Natal/RN e região
    propertyType: 'Residencial' | 'Comercial' | 'Rural';
    roofType: 'Fibrocimento' | 'Cerâmico' | 'Metálico' | 'Laje';
}

export async function simulatorRoutes(fastify: FastifyInstance) {

    // Rota POST para processar a simulação (RF13)
    fastify.post('/simulate', async (request: FastifyRequest<{ Body: SimulatorBody }>, reply: FastifyReply) => {
        const { monthlyConsumption, location, propertyType, roofType } = request.body;

        // Validação simples dos campos obrigatórios (RF12)
        if (!monthlyConsumption || !location || !propertyType || !roofType) {
            return reply.status(400).send({ error: 'Todos os campos da simulação são obrigatórios.' });
        }

        // Algoritmo de Cálculo Autônomo (RF13) - Simulação de Regra de Negócio Fotovoltaica
        // Na energia solar, a economia estimada na conta de luz chega a até 90% (RF14)
        const reductionFactor = 0.90;
        const monthlySavings = monthlyConsumption * reductionFactor;
        const annualSavings = monthlySavings * 12;

        // Retorno estruturado conforme os requisitos de exibição visual (RF13, RF14)
        return reply.status(200).send({
            inputData: { location, propertyType, roofType },
            metrics: {
                originalConsumption: monthlyConsumption,
                potentialReductionPercentage: '90%', // Destacando a projeção de até 90% (RF14)
                estimatedMonthlySavings: Number(monthlySavings.toFixed(2)), // RF13
                estimatedAnnualSavings: Number(annualSavings.toFixed(2))     // RF13
            }
        });
    });
}