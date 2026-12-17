import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { supabaseClient } from '../lib/supabase';
import { useCompanyStore } from '../store/useCompanyStore';
import { useCallback } from 'react';
import { updateAttendance } from '../services/attendance';

export type AtendimentoStatus = 'Pendente' | 'Em Andamento' | 'Concluído' | 'Cancelado';

export function useAtendimentos() {
  const queryClient = useQueryClient();
  const company = useCompanyStore((state) => state.company);
  const companyUid = company?.uid;

  const fetchAtendimentos = useCallback(async () => {
    if (!companyUid) {
      console.log('Company UID is missing');
      throw new Error('Company UID is required');
    }

    console.log('Fetching atendimentos for company:', companyUid);

    try {
      console.log('Iniciando busca de atendimentos...');

      const { data: atendimentosData, error: atendimentosError } = await supabaseClient
        .from('gbp_atendimentos')
        .select(`
          uid,
          eleitor_uid,
          usuario_uid,
          categoria_uid,
          descricao,
          data_atendimento,
          empresa_uid,
          status,
          responsavel,
          indicado,
          tipo_de_atendimento,
          whatsapp,
          numero,
          bairro,
          cidade,
          logradouro,
          uf,
          cep,
          eleitor,
          cpf,
          numero_do_sus,
          gbp_categorias:gbp_categorias!gbp_atendimentos_categoria_uid_fkey (uid, nome, tipo:gbp_categoria_tipos!gbp_categorias_tipo_uid_fkey(uid, nome))
        `)
        .eq('empresa_uid', companyUid)
        // Só atendimentos visíveis (oculto = false ou NULL — coluna nullable)
        .or('oculto.is.null,oculto.eq.false')
        .order('data_atendimento', { ascending: false });

      if (atendimentosError) {
        console.error('Error fetching atendimentos:', atendimentosError);
        throw atendimentosError;
      }

      // Buscar dados relacionados em queries separadas
      const usuarioUids = [...new Set(
        (atendimentosData || [])
          .map(a => a.usuario_uid)
          .filter((uid): uid is string => Boolean(uid))
      )];

      const eleitorUids = [...new Set(
        (atendimentosData || [])
          .map(a => a.eleitor_uid)
          .filter((uid): uid is string => Boolean(uid))
      )] as string[];

      // Eleitores: busca APENAS os referenciados pelos atendimentos (em lotes
      // de 100 uids — .in() com centenas derruba o PostgREST com 502).
      // Antes baixávamos a tabela inteira da empresa paginada — muito lento.
      // Colunas mínimas usadas pela lista/drawer/tabela/PDF.
      const ELEITOR_SELECT = 'uid, nome, zona, foto_url, empresa_uid';

      const buscarEleitoresLotes = async () => {
        // Lote pequeno: .in() com 100 uuids gera URL gigante que falha
        // (ERR_FAILED/CORS) — 30 é o mesmo tamanho usado em buscarPorLotes
        const PAGINA = 30;
        const lotes: string[][] = [];
        for (let i = 0; i < eleitorUids.length; i += PAGINA) {
          lotes.push(eleitorUids.slice(i, i + PAGINA));
        }
        const respostas = await Promise.all(
          lotes.map(lote =>
            supabaseClient.from('gbp_eleitores').select(ELEITOR_SELECT).in('uid', lote)
          )
        );
        const linhas: any[] = [];
        let erro: any = null;
        respostas.forEach((resp, i) => {
          if (resp.error) {
            erro = resp.error;
            console.error(`[gbp_eleitores] lote ${i + 1} falhou:`, resp.error);
            return;
          }
          linhas.push(...(resp.data || []));
        });
        return { data: linhas, error: erro };
      };

      // Fallback: se a busca por lotes falhar, baixa a tabela paginada
      // (só as colunas usadas) — query simples que o servidor aguenta.
      const buscarEleitoresTodos = async () => {
        const PAGINA = 1000;
        const primeira = await supabaseClient
          .from('gbp_eleitores')
          .select(ELEITOR_SELECT, { count: 'exact' })
          .eq('empresa_uid', companyUid)
          .range(0, PAGINA - 1);
        if (primeira.error) {
          console.error('[gbp_eleitores] fallback página 1 falhou:', primeira.error);
          return { data: [] as any[], error: primeira.error };
        }
        const total = primeira.count || 0;
        const offsets: number[] = [];
        for (let offset = PAGINA; offset < total; offset += PAGINA) offsets.push(offset);
        const demais = await Promise.all(
          offsets.map(offset =>
            supabaseClient
              .from('gbp_eleitores')
              .select(ELEITOR_SELECT)
              .eq('empresa_uid', companyUid)
              .range(offset, offset + PAGINA - 1)
          )
        );
        const linhas: any[] = [...(primeira.data || [])];
        let erro: any = null;
        demais.forEach((resp, i) => {
          if (resp.error) {
            erro = resp.error;
            console.error(`[gbp_eleitores] fallback página ${i + 2} falhou:`, resp.error);
            return;
          }
          linhas.push(...(resp.data || []));
        });
        return { data: linhas, error: erro };
      };

      let eleitoresResponse = await buscarEleitoresLotes();
      if (eleitoresResponse.error) {
        console.warn('Busca de eleitores por lotes falhou, usando fallback paginado');
        eleitoresResponse = await buscarEleitoresTodos();
      }
      const eleitoresData = eleitoresResponse.data || [];

      // .in() em listas pequenas (indicados/usuários) é seguro
      const buscarPorLotes = async (tabela: string, select: string, uids: string[], tamanhoLote = 30) => {
        const linhas: any[] = [];
        let erro: any = null;
        const lotes: string[][] = [];
        for (let i = 0; i < uids.length; i += tamanhoLote) lotes.push(uids.slice(i, i + tamanhoLote));
        const respostas = await Promise.all(
          lotes.map(lote => supabaseClient.from(tabela).select(select).in('uid', lote))
        );
        respostas.forEach((resp, i) => {
          if (resp.error) {
            erro = resp.error;
            console.error(`[${tabela}] lote ${i + 1} falhou:`, resp.error);
            return; // continua nos demais lotes — dado parcial > nada
          }
          linhas.push(...(resp.data || []));
        });
        return { data: linhas, error: erro };
      };

      // gbp_atendimentos.indicado é texto: pode guardar o uid do
      // gbp_indicado (relacionamento) ou o nome direto — coleta os uids
      const REGEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const indicadoAtendUids = [...new Set(
        (atendimentosData || [])
          .map((a: any) => a.indicado)
          .filter((v: any): v is string => typeof v === 'string' && REGEX_UUID.test(v))
      )] as string[];

      const [indicadosAtendResponse, usuariosResponse] = await Promise.all([
        buscarPorLotes('gbp_indicado', 'uid, nome', indicadoAtendUids),
        buscarPorLotes('gbp_usuarios', 'uid, nome', usuarioUids),
      ]);

      // Maps para joins O(1) — .find() por atendimento era O(n²) com milhares de linhas
      const eleitoresMap = new Map(eleitoresData.map((e: any) => [e.uid, e]));
      const usuariosMap = new Map((usuariosResponse.data || []).map((u: any) => [u.uid, u]));
      const indicadosMap = new Map((indicadosAtendResponse.data || []).map((i: any) => [i.uid, i]));

      console.log('Atendimentos carregados:', {
        atendimentos: atendimentosData?.length || 0,
        eleitores: eleitoresData.length,
        usuarios: usuariosResponse.data?.length || 0,
        indicados: indicadosAtendResponse.data?.length || 0,
      });

      // Só filtra órfãos quando a busca de eleitores retornou dados.
      // Se eleitoresData estiver vazio (falha na query), mantém os
      // atendimentos — melhor mostrar sem nome do que lista vazia.
      const temEleitores = eleitoresData.length > 0;
      const atendimentosCompletos = (atendimentosData || [])
        .filter(atendimento => !temEleitores || eleitoresMap.has(atendimento.eleitor_uid))
        .map(atendimento => {
          // indicado (texto): uuid → resolve no gbp_indicado; texto → usa direto
          const indicadoNome =
            typeof atendimento.indicado === 'string' && REGEX_UUID.test(atendimento.indicado)
              ? indicadosMap.get(atendimento.indicado)?.nome
                || eleitoresMap.get(atendimento.indicado)?.nome // pode apontar p/ eleitor
                || null
              : atendimento.indicado || null;
          const eleitorRelacionado = eleitoresMap.get(atendimento.eleitor_uid) || null;
          return {
            ...atendimento,
            eleitor: eleitorRelacionado?.nome || atendimento.eleitor || null,
            indicado_nome: indicadoNome,
            gbp_eleitores: eleitorRelacionado,
            gbp_usuarios: usuariosMap.get(atendimento.usuario_uid) || null,
            gbp_categorias: atendimento.gbp_categorias || null
          };
        });

      return atendimentosCompletos;
    } catch (error) {
      console.error('Erro ao buscar atendimentos:', error);
      throw error;
    }
  }, [companyUid]);

  const updateAtendimentoStatus = useMutation({
    mutationFn: async ({ uid, status, user }: { uid: string; status: AtendimentoStatus; user: any }) => {
      if (!companyUid) throw new Error('Company UID is required');
      if (!user) throw new Error('User is required');

      // Usa a função updateAttendance em vez de atualizar diretamente
      await updateAttendance(uid, { 
        status,
        empresa_uid: companyUid,
        updated_by: user.uid,
        updated_by_user: {
          uid: user.uid,
          nome: user.nome,
          email: user.email,
          cargo: user.cargo
        }
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['atendimentos', companyUid] });
    },
  });

  const query = useQuery({
    queryKey: ['atendimentos', companyUid],
    queryFn: fetchAtendimentos,
    enabled: !!companyUid,
    staleTime: 1000 * 60 * 1, // 1 minuto
    refetchInterval: 1000 * 60 * 5, // 5 minutos
  });

  // Log para debug do resultado da query
  console.log('Query result:', {
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    dataLength: query.data?.length || 0,
    companyUid
  });

  return {
    ...query,
    updateAtendimentoStatus
  };
}
