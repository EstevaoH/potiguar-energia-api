import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { supabase } from '../../config/supabase.js';
import { requireAuth } from '../../middlewares/require-auth.js'; // Proteção de login (RF04)

interface AddressBody {
    label: string;
    cep: string;
    logradouro: string;
    numero: string;
    complemento?: string;
    bairro: string;
    cidade: string;
    estado: string;
}

export async function addressRoutes(fastify: FastifyInstance) {

    // Exige autenticação para gerenciar dados cadastrais e pessoais (RF04, RF27)
    fastify.addHook('preHandler', requireAuth);

    // RF27 - Cadastrar um novo endereço a partir do Painel do Cliente / Perfil
    fastify.post('/addresses', async (request: FastifyRequest<{ Body: AddressBody }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const addressData = request.body;

        // Validação de campos obrigatórios mínimos para localização
        if (!addressData.label || !addressData.cep || !addressData.logradouro || !addressData.numero || !addressData.bairro || !addressData.cidade || !addressData.estado) {
            return reply.status(400).send({ error: 'Campos obrigatórios do endereço estão ausentes.' });
        }

        const { data, error } = await supabase
            .from('addresses')
            .insert({
                profile_id: profileId,
                ...addressData
            })
            .select()
            .single();

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao salvar o endereço no perfil.' });
        }

        return reply.status(201).send({ message: 'Endereço cadastrado com sucesso no seu perfil!', address: data });
    });

    // RF27 - Listar múltiplos endereços salvos na Área Restrita do Cliente
    fastify.get('/addresses', async (request: FastifyRequest, reply: FastifyReply) => {
        const profileId = request.user?.id;

        const { data: addresses, error } = await supabase
            .from('addresses')
            .select('*')
            .eq('profile_id', profileId);

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao buscar endereços do perfil.' });
        }

        return reply.status(200).send(addresses);
    });

    // Deletar um endereço
    fastify.delete('/addresses/:id', async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
        const profileId = request.user?.id;
        const addressId = request.params.id;
        const { error } = await supabase
            .from('addresses')
            .delete()
            .eq('id', addressId)
            .eq('profile_id', profileId);

        if (error) {
            fastify.log.error(error);
            return reply.status(500).send({ error: 'Erro ao deletar o endereço.' });
        }

        return reply.status(200).send({ message: 'Endereço deletado com sucesso.' });
    });
}