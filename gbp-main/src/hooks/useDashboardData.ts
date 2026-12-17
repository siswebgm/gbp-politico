import { useEffect, useRef } from 'react';
import { supabaseClient } from '../lib/supabase';
import { useCompanyStore } from '../store/useCompanyStore';
import { useDashboardStore } from '../store/useDashboardStore';
import { useAuth } from '../providers/AuthProvider';
import { demandasRuasService } from '../services/demandasRuasService';
import { format, subDays, startOfDay, endOfDay, differenceInMinutes } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface StatsData {
  total: number;
  crescimento: number;
  distribuicaoPorDia: Record<string, number>;
  distribuicaoPorHorario: Record<string, number>;
  mediaDiaria: number;
  melhorDia: {
    dia: string;
    valor: number;
  };
}

interface DashboardData {
  totalAtendimentos: number;
  totalEleitores: number;
  totalOficios: number;
  totalRequerimentos: number;
  totalProjetosLei: number;
  totalAgendamentos: number;
  totalDemandas: number;
  evolucaoEleitores: Record<string, number>;
  evolucaoAtendimentos: Record<string, number>;
  atendimentosPorStatus: Record<string, number>;
  distribuicaoBairro: Array<{ bairro: string; eleitores: number; atendimentos: number }>;
  eleitoresStats: StatsData;
  atendimentosStats: StatsData;
  oficiosStats: StatsData;
  requerimentosStats: StatsData;
  projetosLeiStats: StatsData;
  agendamentosStats: StatsData;
  demandasStats: StatsData;
}

interface CacheData {
  data: DashboardData;
  timestamp: Date;
}

const CACHE_DURATION = 5; // Duração do cache em minutos

function processarEstatisticas(dadosRecentes: any[], totalGeral: number, period: number = 7): StatsData {
  const periodDate = subDays(new Date(), period);
  const dadosFiltrados = dadosRecentes?.filter(
    d => new Date(d.created_at) >= periodDate
  ) || [];

  const distribuicaoPorDia: Record<string, number> = {};
  const distribuicaoPorHorario: Record<string, number> = {
    'Manhã (6h-12h)': 0,
    'Tarde (12h-18h)': 0,
    'Noite (18h-6h)': 0
  };

  let melhorDia = { dia: '', valor: 0 };

  dadosFiltrados.forEach(item => {
    const data = new Date(item.created_at);
    const dia = format(data, 'EEEE', { locale: ptBR });
    const hora = data.getHours();

    // Distribuição por dia
    distribuicaoPorDia[dia] = (distribuicaoPorDia[dia] || 0) + 1;

    // Distribuição por horário
    if (hora >= 6 && hora < 12) {
      distribuicaoPorHorario['Manhã (6h-12h)']++;
    } else if (hora >= 12 && hora < 18) {
      distribuicaoPorHorario['Tarde (12h-18h)']++;
    } else {
      distribuicaoPorHorario['Noite (18h-6h)']++;
    }

    // Atualizar melhor dia
    if (distribuicaoPorDia[dia] > melhorDia.valor) {
      melhorDia = { dia, valor: distribuicaoPorDia[dia] };
    }
  });

  const mediaDiaria = dadosFiltrados.length / period;
  const crescimento = totalGeral ?
    ((dadosFiltrados.length / totalGeral) * 100) : 0;

  return {
    total: dadosFiltrados.length,
    crescimento,
    distribuicaoPorDia,
    distribuicaoPorHorario,
    mediaDiaria,
    melhorDia
  };
}

export function useDashboardData() {
  const company = useCompanyStore((state) => state.company);
  const { user } = useAuth();
  const {
    data,
    lastUpdate,
    isLoading,
    error,
    setData,
    setLoading,
    setError,
    clearData
  } = useDashboardStore();
  const isMountedRef = useRef(true);
  const lastCompanyUidRef = useRef<string | null>(null);

  const shouldRefreshCache = () => {
    if (!lastUpdate) return true;
    
    const minutesSinceLastUpdate = differenceInMinutes(
      new Date(),
      lastUpdate
    );
    
    return minutesSinceLastUpdate >= CACHE_DURATION;
  };

  const fetchData = async (forceRefresh = false) => {
    if (!company?.uid) return;

    // Se temos cache válido e não é forceRefresh, use o cache
    if (!forceRefresh && !shouldRefreshCache()) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      console.log('Buscando dados para empresa:', company.uid);

      const sevenDaysAgo = subDays(new Date(), 7);
      const sevenDaysAgoISO = sevenDaysAgo.toISOString();

      // Busca contagem exata (head) + created_at apenas dos últimos 7 dias.
      // Antes baixávamos todas as linhas das tabelas — lento e limitado a 1000 registros.
      const fetchCountAndRecent = async (
        table: string,
        applyFilters: (query: any) => any
      ): Promise<{ recent: any[]; total: number }> => {
        const [countResult, recentResult] = await Promise.all([
          applyFilters(
            supabaseClient.from(table).select('uid', { count: 'exact', head: true })
          ),
          applyFilters(
            supabaseClient.from(table).select('created_at')
          ).gte('created_at', sevenDaysAgoISO),
        ]);

        if (countResult.error) throw countResult.error;
        if (recentResult.error) throw recentResult.error;

        return {
          recent: recentResult.data || [],
          total: countResult.count || 0,
        };
      };

      const empresaFilter = (q: any) => q.eq('empresa_uid', company.uid);

      const [eleitores, atendimentos, oficios, requerimentos, projetosLei, agendamentos, demandas] = await Promise.all([
        fetchCountAndRecent('gbp_eleitores', empresaFilter),
        fetchCountAndRecent('gbp_atendimentos', (q: any) =>
          empresaFilter(q).or('oculto.is.null,oculto.eq.false')
        ),
        fetchCountAndRecent('gbp_oficios', (q: any) =>
          empresaFilter(q).or('oculto.is.null,oculto.eq.false')
        ),
        fetchCountAndRecent('gbp_requerimentos', (q: any) =>
          empresaFilter(q).is('deleted_at', null)
        ),
        fetchCountAndRecent('gbp_projetos_lei', (q: any) =>
          empresaFilter(q).is('deleted_at', null)
        ),
        fetchCountAndRecent('gbp_agendamentos', empresaFilter),
        // Buscar demandas do usuário
        demandasRuasService.getDemandas(company.uid).catch(() => [])
      ]);

      // Filtrar demandas do usuário logado com as novas regras
      const demandasDoUsuario = (demandas || []).filter(demanda => {
        console.log('Filtrando demanda:', {
          uid: demanda.uid,
          status: demanda.status,
          arquivado: demanda.arquivado,
          excluido: demanda.excluido,
          atribuido_para_uid: demanda.atribuido_para_uid,
          userUid: user?.uid,
          userNivel: user?.nivel_acesso
        });
        
        // Não contar demandas excluídas
        if (demanda.excluido === true) {
          console.log('Demanda excluída, ignorando');
          return false;
        }
        
        // Se não for admin, mostrar apenas demandas atribuídas ao usuário
        if (user?.nivel_acesso?.toLowerCase() !== 'admin') {
          if (!demanda.atribuido_para_uid?.includes(user?.uid || '')) {
            console.log('Demanda não atribuída ao usuário, ignorando');
            return false;
          }
        }
        
        // Para todos os usuários (incluindo admin), filtrar por status e arquivado
        // Não exibir card se status for 'concluido' (protocolado deve ser exibido)
        if (demanda.status === 'concluido') {
          console.log('Demanda com status concluído, ignorando');
          return false;
        }
        
        // Não exibir card se estiver arquivado
        if (demanda.arquivado === true) {
          console.log('Demanda arquivada, ignorando');
          return false;
        }
        
        console.log('Demanda incluída no filtro');
        // Admins podem ver todas as outras demandas
        return true;
      });
      
      console.log('Total de demandas antes do filtro:', demandas?.length || 0);
      console.log('Total de demandas após filtro:', demandasDoUsuario.length);
      console.log('Demandas filtradas:', demandasDoUsuario.map(d => ({ uid: d.uid, status: d.status, arquivado: d.arquivado })));

      const dashboardData = {
        totalAtendimentos: atendimentos.total,
        totalEleitores: eleitores.total,
        totalOficios: oficios.total,
        totalRequerimentos: requerimentos.total,
        totalProjetosLei: projetosLei.total,
        totalAgendamentos: agendamentos.total,
        totalDemandas: demandasDoUsuario.length,
        evolucaoEleitores: {},
        evolucaoAtendimentos: {},
        atendimentosPorStatus: {},
        distribuicaoBairro: [],
        eleitoresStats: processarEstatisticas(eleitores.recent, eleitores.total),
        atendimentosStats: processarEstatisticas(atendimentos.recent, atendimentos.total),
        oficiosStats: processarEstatisticas(oficios.recent, oficios.total),
        requerimentosStats: processarEstatisticas(requerimentos.recent, requerimentos.total),
        projetosLeiStats: processarEstatisticas(projetosLei.recent, projetosLei.total),
        agendamentosStats: processarEstatisticas(agendamentos.recent, agendamentos.total),
        demandasStats: processarEstatisticas(demandasDoUsuario || [], demandasDoUsuario.length)
      };

      if (isMountedRef.current) {
        setData(dashboardData);
      }
    } catch (err) {
      console.error('Erro ao buscar dados do dashboard:', err);
      if (isMountedRef.current) {
        setError(err as Error);
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;

    if (company?.uid && lastCompanyUidRef.current && lastCompanyUidRef.current !== company.uid) {
      clearData();
      fetchData(true);
    } else {
      fetchData();
    }

    lastCompanyUidRef.current = company?.uid || null;

    return () => {
      isMountedRef.current = false;
    };
  }, [company?.uid]);

  return {
    data,
    isLoading,
    error,
    refetch: () => fetchData(true)
  };
}
