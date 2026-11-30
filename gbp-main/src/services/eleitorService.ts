import { supabaseClient } from '../lib/supabase';
import { Eleitor, EleitorFormData, EleitorFilters } from '../types/eleitor';
import * as XLSX from 'xlsx';
import { RESTRICTED_ACCESS_LEVELS } from '../constants/accessLevels';
import { toAccentInsensitiveRegex, toCpfRegex } from '../components/AppAssistant/utils';
import { createAttendanceMessage, replaceMessageTags } from './attendanceMessages';

interface ListResponse {
  data: Eleitor[];
  total: number;
  totalPages: number;
  currentPage: number;
}

interface ListAllResponse {
  data: Eleitor[];
  total: number;
  pageSize: number;
  currentPage: number;
}

class EleitorService {
  private canUseNormalizedSearch(filters: EleitorFilters = {}) {
    const hasNome = !!(filters.nome && String(filters.nome).trim());
    if (!hasNome) return false;

    const { nome, ...rest } = filters;
    return !Object.values(rest).some((v) => v !== undefined && v !== null && String(v).trim() !== '');
  }

  async list(
    empresa_uid: string, 
    filters: EleitorFilters = {}, 
    page = 1, 
    pageSize = 15,
    usuario_uid?: string | null,
    nivel_acesso?: string | null
  ): Promise<ListResponse> {
    try {
      if (this.canUseNormalizedSearch(filters)) {
        const search = String(filters.nome || '').trim();

        const [{ data: countData, error: countError }, { data: listData, error: listError }] = await Promise.all([
          supabaseClient.rpc('search_eleitores_count', {
            p_empresa_uid: empresa_uid,
            p_search: search,
          }),
          supabaseClient.rpc('search_eleitores_list', {
            p_empresa_uid: empresa_uid,
            p_search: search,
            p_page: page,
            p_page_size: pageSize,
          }),
        ]);

        if (!countError && !listError) {
          const total = Number((countData as any) || 0);
          const totalPages = Math.ceil(total / pageSize);
          return {
            data: (listData as Eleitor[]) || [],
            total,
            totalPages,
            currentPage: page,
          };
        }

        console.warn('[EleitorService.list] Falha ao usar busca normalizada (RPC). Voltando para ilike.', {
          countError,
          listError,
        });
      }

      let query = supabaseClient
        .from('gbp_eleitores')
        .select('*', { count: 'exact' })
        .eq('empresa_uid', empresa_uid);

      // Se o nível de acesso não for restrito e tiver usuario_uid, filtra por ele
      if (nivel_acesso && !RESTRICTED_ACCESS_LEVELS.includes(nivel_acesso) && usuario_uid) {
        query = query.eq('usuario_uid', usuario_uid);
      }

      // Aplica os filtros
      if (filters.inicial) {
        query = query.ilike('nome', `${filters.inicial}%`);
      } else if (filters.nome) {
        query = query.or(`nome.ilike.%${filters.nome}%,cpf.ilike.%${filters.nome}%,whatsapp.ilike.%${filters.nome}%`);
      }
      if (filters.zona) {
        query = query.eq('zona', filters.zona);
      }
      if (filters.secao) {
        query = query.eq('secao', filters.secao);
      }
      if (filters.bairro) {
        query = query.ilike('bairro', `%${filters.bairro}%`);
      }
      if (filters.categoria_uid) {
        query = query.eq('categoria_uid', typeof filters.categoria_uid === 'object' ? filters.categoria_uid.uid : filters.categoria_uid);
      }
      if (filters.logradouro) {
        query = query.ilike('logradouro', `%${filters.logradouro}%`);
      }
      if (filters.indicado) {
        query = query.eq('indicado_uid', filters.indicado);
      }
      if (filters.cep) {
        query = query.eq('cep', filters.cep);
      }
      if (filters.responsavel) {
        console.log('[DEBUG] Aplicando filtro de responsável:', filters.responsavel);
        query = query.eq('usuario_uid', filters.responsavel);
      }
      if (filters.cidade) {
        query = query.ilike('cidade', `%${filters.cidade}%`);
      }
      if (filters.genero) {
        query = query.eq('genero', filters.genero);
      }

      if (filters.mes_nascimento) {
        const month = filters.mes_nascimento;
        // Trata o caso de meses com ou sem zero à esquerda (ex: '7' ou '07')
        if (month.length === 1) {
          query = query.or(`mes_nascimento.eq.${month},mes_nascimento.eq.0${month}`);
        } else {
          query = query.eq('mes_nascimento', month);
        }
      }

      // Filtro por período de cadastro
      if (filters.periodo && filters.periodo !== 'all') {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        if (filters.periodo === 'today') {
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          query = query
            .gte('created_at', today.toISOString())
            .lt('created_at', tomorrow.toISOString());
        } else {
          const days = {
            '7days': 7,
            '30days': 30,
            '60days': 60,
            '90days': 90
          }[filters.periodo];

          if (days) {
            const pastDate = new Date(today);
            pastDate.setDate(pastDate.getDate() - days);
            query = query.gte('created_at', pastDate.toISOString());
          }
        }
      }

      // Aplica ordenação e paginação
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      query = query
        .order('nome', { ascending: true })
        .range(from, to);

      const { data, error, count } = await query;

      if (error) {
        if (error.code === 'PGRST301') {
          throw new Error('Sessão expirada');
        }
        throw new Error(error.message);
      }

      const total = count || 0;
      const totalPages = Math.ceil(total / pageSize);

      return {
        data: data as Eleitor[] || [],
        total,
        totalPages,
        currentPage: page
      };
    } catch (error) {
      console.error('EleitorService.list - Erro:', error);
      throw error;
    }
  }

  async listAllIds(
    empresa_uid: string, 
    filters: EleitorFilters = {}
  ): Promise<string[]> {
    console.log('[DEBUG] EleitorService.listAllIds - Buscando IDs dos eleitores:', { empresa_uid, filters });
    try {
      if (this.canUseNormalizedSearch(filters)) {
        const search = String(filters.nome || '').trim();
        const { data, error } = await supabaseClient.rpc('search_eleitores_ids', {
          p_empresa_uid: empresa_uid,
          p_search: search,
        });

        if (!error) {
          return (data as any[] | null | undefined)?.map((uid) => String(uid)) || [];
        }

        console.warn('[EleitorService.listAllIds] Falha ao usar busca normalizada (RPC). Voltando para ilike.', error);
      }

      let query = supabaseClient
        .from('gbp_eleitores')
        .select('uid')
        .eq('empresa_uid', empresa_uid);

      // Aplica os filtros
      if (filters.nome) {
        query = query.or(`nome.ilike.%${filters.nome}%,cpf.ilike.%${filters.nome}%,whatsapp.ilike.%${filters.nome}%`);
      }
      if (filters.genero) {
        query = query.eq('genero', filters.genero);
      }
      if (filters.zona) {
        query = query.eq('zona', filters.zona);
      }
      if (filters.secao) {
        query = query.eq('secao', filters.secao);
      }
      if (filters.bairro) {
        query = query.eq('bairro', filters.bairro);
      }
      if (filters.categoria_uid) {
        query = query.eq('categoria_uid', typeof filters.categoria_uid === 'object' ? filters.categoria_uid.uid : filters.categoria_uid);
      }
      if (filters.logradouro) {
        query = query.ilike('logradouro', `%${filters.logradouro}%`);
      }
      if (filters.indicado) {
        query = query.eq('indicado_uid', filters.indicado);
      }
      if (filters.cep) {
        query = query.eq('cep', filters.cep);
      }
      if (filters.responsavel) {
        query = query.eq('usuario_uid', filters.responsavel);
      }
      if (filters.cidade) {
        query = query.eq('cidade', filters.cidade);
      }

      const { data, error } = await query;

      if (error) {
        console.error('[DEBUG] EleitorService.listAllIds - Erro:', error);
        throw new Error(error.message);
      }

      return data.map(eleitor => eleitor.uid);
    } catch (error) {
      console.error('[DEBUG] EleitorService.listAllIds - Erro:', error);
      throw error;
    }
  }

  async listAll(
    empresa_uid: string, 
    filters: EleitorFilters = {}, 
    page = 1,
    pageSize = 15
  ): Promise<ListAllResponse> {
    console.log('[DEBUG] EleitorService.listAll - Buscando eleitores:', { empresa_uid, filters, page, pageSize });
    try {
      // Calcula o range para a paginação
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = supabaseClient
        .from('gbp_eleitores')
        .select(`
          *,
          gbp_categorias!categoria_uid ( uid, nome ),
          gbp_usuarios!usuario_uid ( uid, nome ),
          gbp_indicado!indicado_uid ( uid, nome )
        `, { count: 'exact' })
        .eq('empresa_uid', empresa_uid);

      // Aplica os filtros (idêntico ao list())
      if (filters.inicial) {
        query = query.ilike('nome', `${filters.inicial}%`);
      } else if (filters.nome) {
        query = query.or(`nome.ilike.%${filters.nome}%,cpf.ilike.%${filters.nome}%,whatsapp.ilike.%${filters.nome}%`);
      }
      if (filters.zona) {
        query = query.eq('zona', filters.zona);
      }
      if (filters.secao) {
        query = query.eq('secao', filters.secao);
      }
      if (filters.bairro) {
        query = query.ilike('bairro', `%${filters.bairro}%`);
      }
      if (filters.categoria_uid) {
        query = query.eq('categoria_uid', typeof filters.categoria_uid === 'object' ? filters.categoria_uid.uid : filters.categoria_uid);
      }
      if (filters.logradouro) {
        query = query.ilike('logradouro', `%${filters.logradouro}%`);
      }
      if (filters.indicado) {
        query = query.eq('indicado_uid', filters.indicado);
      }
      if (filters.cep) {
        query = query.eq('cep', filters.cep);
      }
      if (filters.responsavel) {
        query = query.eq('usuario_uid', filters.responsavel);
      }
      if (filters.cidade) {
        query = query.ilike('cidade', `%${filters.cidade}%`);
      }
      if (filters.genero) {
        query = query.eq('genero', filters.genero);
      }
      if (filters.mes_nascimento) {
        const month = filters.mes_nascimento;
        if (month.length === 1) {
          query = query.or(`mes_nascimento.eq.${month},mes_nascimento.eq.0${month}`);
        } else {
          query = query.eq('mes_nascimento', month);
        }
      }
      if (filters.periodo && filters.periodo !== 'all') {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (filters.periodo === 'today') {
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          query = query
            .gte('created_at', today.toISOString())
            .lt('created_at', tomorrow.toISOString());
        } else {
          const days = { '7days': 7, '30days': 30, '60days': 60, '90days': 90 }[filters.periodo];
          if (days) {
            const pastDate = new Date(today);
            pastDate.setDate(pastDate.getDate() - days);
            query = query.gte('created_at', pastDate.toISOString());
          }
        }
      }

      // Aplica ordenação e paginação
      query = query
        .order('nome', { ascending: true })
        .range(from, to);

      const { data, error, count } = await query;

      if (error) {
        console.error('[DEBUG] EleitorService.listAll - Erro:', error);
        throw new Error(error.message);
      }

      const result = {
        data: data as Eleitor[],
        total: count || 0,
        currentPage: page,
        pageSize,
      };

      console.log('[DEBUG] EleitorService.listAll - Sucesso:', result);
      return result;
    } catch (error) {
      console.error('[DEBUG] EleitorService.listAll - Erro:', error);
      throw error;
    }
  }

  private applyFilters(query: any, filters: EleitorFilters): any {
    if (filters.inicial) {
      query = query.ilike('nome', `${filters.inicial}%`);
    } else if (filters.nome) {
      query = query.or(`nome.imatch.${toAccentInsensitiveRegex(filters.nome)},cpf.ilike.%${filters.nome}%,whatsapp.ilike.%${filters.nome}%`);
    }
    if (filters.genero) {
      query = query.ilike('genero', `%${filters.genero}%`);
    }
    if (filters.zona) {
      query = query.eq('zona', filters.zona);
    }
    if (filters.secao) {
      query = query.eq('secao', filters.secao);
    }
    if (filters.bairro) {
      query = query.filter('bairro', 'imatch', toAccentInsensitiveRegex(filters.bairro));
    }
    if (filters.categoria_uid) {
      query = query.eq('categoria_uid', typeof filters.categoria_uid === 'object' ? (filters.categoria_uid as any).uid : filters.categoria_uid);
    }
    if (filters.logradouro) {
      query = query.filter('logradouro', 'imatch', toAccentInsensitiveRegex(filters.logradouro));
    }
    if (filters.indicado) {
      query = query.eq('indicado_uid', filters.indicado);
    }
    if (filters.cep) {
      query = query.eq('cep', filters.cep);
    }
    if (filters.responsavel) {
      query = query.eq('usuario_uid', filters.responsavel);
    }
    if (filters.cidade) {
      query = query.filter('cidade', 'imatch', toAccentInsensitiveRegex(filters.cidade));
    }
    if (filters.whatsapp) {
      query = query.ilike('whatsapp', `%${filters.whatsapp}%`);
    }
    if (filters.cpf) {
      const cpfPattern = toCpfRegex(filters.cpf);
      if (cpfPattern) {
        query = query.filter('cpf', 'imatch', cpfPattern);
      } else {
        query = query.ilike('cpf', `%${filters.cpf}%`);
      }
    }
    if (filters.mes_nascimento) {
      const month = filters.mes_nascimento;
      if (month.length === 1) {
        query = query.or(`mes_nascimento.eq.${month},mes_nascimento.eq.0${month}`);
      } else {
        query = query.eq('mes_nascimento', month);
      }
    }
    return query;
  }

  private applyDateFilters(query: any, filters: EleitorFilters): any {
    if (filters.dateFrom) {
      query = query.gte('created_at', filters.dateFrom);
    }
    if (filters.dateTo) {
      // Usa lt para excluir o instante final e evitar duplicatas
      query = query.lt('created_at', filters.dateTo);
    }

    if (filters.periodo && filters.periodo !== 'all') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (filters.periodo === 'today') {
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        query = query.gte('created_at', today.toISOString()).lt('created_at', tomorrow.toISOString());
      } else {
        const days = { '7days': 7, '30days': 30, '60days': 60, '90days': 90 }[filters.periodo];
        if (days) {
          const pastDate = new Date(today);
          pastDate.setDate(pastDate.getDate() - days);
          query = query.gte('created_at', pastDate.toISOString());
        }
      }
    }

    return query;
  }

  async count(
    empresa_uid: string,
    filters: EleitorFilters = {}
  ): Promise<{ count: number; error?: string }> {
    try {
      let query = supabaseClient
        .from('gbp_eleitores')
        .select('*', { count: 'exact', head: true })
        .eq('empresa_uid', empresa_uid);

      query = this.applyFilters(query, filters);
      query = this.applyDateFilters(query, filters);

      const { count, error } = await query;

      if (error) {
        console.error('[DEBUG] EleitorService.count - Erro:', error);
        throw new Error(error.message);
      }

      return { count: count || 0 };
    } catch (error) {
      console.error('[DEBUG] EleitorService.count - Erro:', error);
      return { count: 0, error: error instanceof Error ? error.message : 'Erro ao contar cadastros' };
    }
  }

  async listAllForExport(
    empresa_uid: string,
    filters: EleitorFilters = {}
  ): Promise<Eleitor[]> {
    try {
      let query = supabaseClient
        .from('gbp_eleitores')
        .select(`
          *,
          gbp_categorias!categoria_uid ( uid, nome ),
          gbp_usuarios!usuario_uid ( uid, nome ),
          gbp_indicado!indicado_uid ( uid, nome )
        `)
        .eq('empresa_uid', empresa_uid);

      query = this.applyFilters(query, filters);
      query = this.applyDateFilters(query, filters);

      const { data, error } = await query
        .order('nome', { ascending: true })
        .limit(10000);

      if (error) {
        console.error('[DEBUG] EleitorService.listAllForExport - Erro:', error);
        throw new Error(error.message);
      }

      return (data as Eleitor[]) || [];
    } catch (error) {
      console.error('[DEBUG] EleitorService.listAllForExport - Erro:', error);
      throw error;
    }
  }

  async getBirthdays(
    empresa_uid: string,
    dateFrom: Date,
    dateToExclusive?: Date
  ): Promise<Eleitor[]> {
    try {
      const { data, error } = await supabaseClient
        .from('gbp_eleitores')
        .select(`
          *,
          gbp_categorias!categoria_uid ( uid, nome ),
          gbp_usuarios!usuario_uid ( uid, nome ),
          gbp_indicado!indicado_uid ( uid, nome )
        `)
        .eq('empresa_uid', empresa_uid)
        .not('nascimento', 'is', null)
        .order('nome', { ascending: true })
        .limit(10000);

      if (error) {
        console.error('[DEBUG] EleitorService.getBirthdays - Erro:', error);
        throw new Error(error.message);
      }

      const end = dateToExclusive ? new Date(dateToExclusive) : new Date(dateFrom);
      if (!dateToExclusive) {
        end.setDate(end.getDate() + 1);
      }

      const targetDates = new Set<string>();
      const current = new Date(dateFrom);
      while (current < end) {
        targetDates.add(`${current.getMonth() + 1}-${current.getDate()}`);
        current.setDate(current.getDate() + 1);
      }

      return ((data as Eleitor[]) || []).filter((row) => {
        if (!row.nascimento) return false;
        const datePart = row.nascimento.split('T')[0];
        const [year, month, day] = datePart.split('-').map(Number);
        if (!year || !month || !day) return false;
        const birthDate = new Date(year, month - 1, day);
        return targetDates.has(`${birthDate.getMonth() + 1}-${birthDate.getDate()}`);
      });
    } catch (error) {
      console.error('[DEBUG] EleitorService.getBirthdays - Erro:', error);
      throw error;
    }
  }

  async getById(id: number) {
    try {
      if (!id || isNaN(id)) {
        throw new Error('ID inválido');
      }

      console.log('EleitorService.getById - Buscando eleitor por ID:', id);
      const { data, error } = await supabaseClient
        .from('gbp_eleitores')
        .select('*')
        .eq('id', id)
        .single();

      if (error) {
        console.error('EleitorService.getById - Erro:', error);
        throw new Error(error.message);
      }

      if (!data) {
        throw new Error('Eleitor não encontrado');
      }

      console.log('EleitorService.getById - Sucesso:', data);
      return data as Eleitor;
    } catch (error) {
      console.error('EleitorService.getById - Erro:', error);
      throw error;
    }
  }

  async getByIds(empresa_uid: string, uids: string[]) {
    try {
      console.log('[DEBUG] getByIds - empresa_uid:', empresa_uid);
      console.log('[DEBUG] getByIds - uids:', uids);

      // Divide os UIDs em lotes de 50 para evitar URLs muito longas
      const tamanhoDosLotes = 50;
      const lotes = [];
      for (let i = 0; i < uids.length; i += tamanhoDosLotes) {
        lotes.push(uids.slice(i, i + tamanhoDosLotes));
      }

      let eleitores = [];

      // Busca os dados em lotes
      for (const lote of lotes) {
        console.log('[DEBUG] getByIds - Buscando lote:', lote);

        const { data, error } = await supabaseClient
          .from('gbp_eleitores')
          .select(`
            id,
            uid,
            nome,
            cpf,
            nascimento,
            genero,
            nome_mae,
            whatsapp,
            telefone,
            titulo,
            zona,
            secao,
            cep,
            logradouro,
            numero,
            complemento,
            bairro,
            cidade,
            uf,
            latitude,
            longitude,
            created_at,
            categoria_uid,
            indicado_uid,
            responsavel,
            usuario_uid,
            gbp_categorias!categoria_uid (
              uid,
              nome
            ),
            gbp_usuarios!usuario_uid (
              uid,
              nome
            ),
            gbp_indicado!indicado_uid (
              uid,
              nome
            )
          `)
          .eq('empresa_uid', empresa_uid)
          .in('uid', lote);

        if (error) {
          console.error('[DEBUG] getByIds - Erro ao buscar lote:', error);
          throw error;
        }

        if (data) {
          console.log('[DEBUG] getByIds - Dados do lote:', data);
          eleitores = [...eleitores, ...data];
        }
      }

      console.log('[DEBUG] getByIds - Total de eleitores encontrados:', eleitores.length);
      return { data: eleitores };
    } catch (error) {
      console.error('[DEBUG] getByIds - Erro:', error);
      throw error;
    }
  }

  async create(data: EleitorFormData): Promise<Eleitor> {
    try {
      const { data: eleitor, error } = await supabaseClient
        .from('gbp_eleitores')
        .insert([data])
        .select()
        .single();

      if (error) throw error;
      return eleitor;
    } catch (error) {
      console.error('EleitorService.create - Erro:', error);
      throw error;
    }
  }

  async update(uid: string, data: Partial<EleitorFormData>): Promise<Eleitor> {
    try {
      const { data: eleitor, error } = await supabaseClient
        .from('gbp_eleitores')
        .update(data)
        .eq('uid', uid)
        .select()
        .single();

      if (error) throw error;
      return eleitor;
    } catch (error) {
      console.error('EleitorService.update - Erro:', error);
      throw error;
    }
  }

  async softDelete(uid: string): Promise<void> {
    try {
      // 1. Buscar dados do eleitor
      const { data: eleitor, error: getError } = await supabaseClient
        .from('gbp_eleitores')
        .select('*')
        .eq('uid', uid)
        .single();

      if (getError) throw getError;
      if (!eleitor) throw new Error('Eleitor não encontrado');

      // 2. Verificar se já foi movido para deletados (evita erro 409 em re-exclusão)
      const { data: existingDeleted } = await supabaseClient
        .from('gbp_deletados')
        .select('deletados_uid')
        .eq('deletados_uid', uid)
        .maybeSingle();

      console.log('[softDelete] uid:', uid, '| nome:', eleitor.nome, '| já em deletados:', !!existingDeleted, '| existingDeleted:', existingDeleted);
      // 3. Inserir na tabela de deletados (somente se ainda não existir)
      if (!existingDeleted) {
      const { error: insertError } = await supabaseClient
        .from('gbp_deletados')
        .insert([{
          deletados_uid: eleitor.uid,
          nome: eleitor.nome,
          cpf: eleitor.cpf,
          nascimento: eleitor.nascimento,
          whatsapp: eleitor.whatsapp,
          telefone: eleitor.telefone,
          genero: eleitor.genero,
          titulo: eleitor.titulo,
          zona: eleitor.zona,
          secao: eleitor.secao,
          cep: eleitor.cep,
          logradouro: eleitor.logradouro,
          cidade: eleitor.cidade,
          bairro: eleitor.bairro,
          numero: eleitor.numero,
          complemento: eleitor.complemento,
          empresa_uid: eleitor.empresa_uid,
          indicado: eleitor.indicado_uid,
          uf: eleitor.uf,
          categoria: eleitor.categoria_uid,
          responsavel: eleitor.usuario_uid,
          latitude: eleitor.latitude,
          longitude: eleitor.longitude,
          nome_mae: eleitor.nome_mae,
          upload_id: eleitor.upload_id,
          mes_nascimento: eleitor.mes_nascimento,
          extract: eleitor.extract,
          ax_rg_cnh: eleitor.ax_rg_cnh,
          ax_cpf: eleitor.ax_cpf,
          ax_cert_nascimento: eleitor.ax_cert_nascimento,
          ax_titulo: eleitor.ax_titulo,
          ax_comp_residencia: eleitor.ax_comp_residencia,
          ax_foto_3x4: eleitor.ax_foto_3x4,
          instagram: eleitor.instagram,
          numero_do_sus: eleitor.numero_do_sus,
          responsavel_pelo_eleitor: eleitor.responsavel_pelo_eleitor,
          categoria_uid: eleitor.categoria_uid
        }]);

      if (insertError) throw insertError;
      console.log('[softDelete] inserido em gbp_deletados:', uid);
      }

      // 4. Ocultar atendimentos do eleitor — sem o "dono" na tabela de
      //    eleitores eles não ficam visíveis, mas podem ser restaurados depois
      const { error: atendimentosError } = await supabaseClient
        .from('gbp_atendimentos')
        .update({ oculto: true })
        .eq('eleitor_uid', uid);

      if (atendimentosError) throw atendimentosError;

      // 4b. Remover da fila de disparo WhatsApp — a FK lista_disparo_w_eleitor_id_fkey
      //     bloqueia o delete. A tabela tem RLS (só service_role escreve), então
      //     usamos a função security definer remover_eleitor_disparos.
      const { error: disparoError } = await supabaseClient
        .rpc('remover_eleitor_disparos', { p_uid: uid });

      if (disparoError) throw disparoError;

      // 5. Remover da tabela de eleitores
      const { error: deleteError } = await supabaseClient
        .from('gbp_eleitores')
        .delete()
        .eq('uid', uid);

      if (deleteError) throw deleteError;
    } catch (error) {
      console.error('EleitorService.softDelete - Erro:', error);
      if (error && typeof error === 'object') {
        const e = error as { code?: string; message?: string; details?: string; hint?: string };
        console.error('Detalhes Supabase:', { code: e.code, message: e.message, details: e.details, hint: e.hint });
      }
      throw error;
    }
  }

  async delete(uid: string): Promise<void> {
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .delete()
        .eq('uid', uid);

      if (error) throw error;
    } catch (error) {
      console.error('EleitorService.delete - Erro:', error);
      throw error;
    }
  }


  async export(empresa_uid: string, filters: EleitorFilters = {}) {
    console.log('EleitorService.export - Exportando eleitores:', empresa_uid, filters);
    const eleitores = await this.listAll(empresa_uid, filters);

    // Preparar dados para exportação
    const data = eleitores.data.map(eleitor => ({
      Nome: eleitor.nome,
      CPF: eleitor.cpf,
      WhatsApp: eleitor.whatsapp,
      Telefone: eleitor.telefone || '',
      Gênero: eleitor.genero || '',
      Zona: eleitor.zona || '',
      Seção: eleitor.secao || '',
      CEP: eleitor.cep || '',
      Logradouro: eleitor.logradouro || '',
      Número: eleitor.numero || '',
      Complemento: eleitor.complemento || '',
      Bairro: eleitor.bairro || '',
      Cidade: eleitor.cidade || '',
      Categoria: eleitor.categoria_id || '',
      Indicação: eleitor.indicacao || '',
    }));

    // Criar planilha
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Eleitores');

    // Gerar arquivo
    XLSX.writeFile(wb, 'eleitores.xlsx');
    console.log('EleitorService.export - Arquivo gerado com sucesso');
  }

  async sendWhatsAppMessage(message: string, empresa_uid: string, filters: EleitorFilters = {}) {
    console.log('EleitorService.sendWhatsAppMessage - Enviando mensagem para eleitores:', empresa_uid, filters);
    const eleitores = await this.listAll(empresa_uid, filters);
    const phoneNumbers = eleitores.data
      .filter(eleitor => eleitor.whatsapp)
      .map(eleitor => eleitor.whatsapp);

    // TODO: Integrar com API do WhatsApp
    console.log('Enviando mensagem para:', phoneNumbers);
    console.log('Mensagem:', message);

    return {
      total: phoneNumbers.length,
      enviados: phoneNumbers.length,
      falhas: 0,
    };
  }

  async getCategoriasOptions(empresa_uid: string) {
    try {
      console.log('[DEBUG] Buscando categorias para empresa:', empresa_uid);
      const { data, error } = await supabaseClient
        .from('gbp_categorias')
        .select('uid, nome')
        .eq('empresa_uid', empresa_uid)
        .order('nome');

      if (error) {
        console.error('[DEBUG] Erro ao buscar categorias:', error);
        throw error;
      }
      console.log('[DEBUG] Categorias encontradas:', data);
      return data || [];
    } catch (error) {
      console.error('Erro ao buscar categorias:', error);
      return [];
    }
  }

  async getIndicadoresOptions(empresa_uid: string) {
    try {
      console.log('[DEBUG] Buscando indicadores para empresa:', empresa_uid);
      const { data, error } = await supabaseClient
        .from('gbp_indicado')
        .select('uid, nome')
        .eq('empresa_uid', empresa_uid)
        .order('nome');

      if (error) {
        console.error('[DEBUG] Erro ao buscar indicadores:', error);
        throw error;
      }
      console.log('[DEBUG] Indicadores encontrados:', data);
      return data || [];
    } catch (error) {
      console.error('Erro ao buscar indicadores:', error);
      return [];
    }
  }

  async getBairrosOptions(empresa_uid: string): Promise<string[]> {
    try {
      const { data, error } = await supabaseClient
        .from('gbp_eleitores')
        .select('bairro')
        .eq('empresa_uid', empresa_uid)
        .not('bairro', 'is', null)
        .limit(50000);

      if (error) {
        console.error('[DEBUG] Erro ao buscar bairros:', error);
        throw error;
      }

      const set = new Set<string>();
      (data || []).forEach((row: { bairro: string | null }) => {
        const value = (row.bairro || '').trim();
        if (value) set.add(value);
      });

      return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    } catch (error) {
      console.error('Erro ao buscar bairros:', error);
      return [];
    }
  }

  async getResponsaveisOptions(empresa_uid: string) {
    try {
      console.log('[DEBUG] Service - Buscando responsáveis para empresa:', empresa_uid);

      // Query com os filtros
      const { data, error } = await supabaseClient
        .from('gbp_usuarios')
        .select('uid, nome')
        .eq('empresa_uid', empresa_uid)
        .order('nome');

      if (error) {
        console.error('[DEBUG] Service - Erro ao buscar responsáveis:', error);
        throw error;
      }

      console.log('[DEBUG] Service - Query responsáveis:', {
        empresa_uid,
        total: data?.length || 0
      });
      
      if (!data || data.length === 0) {
        console.log('[DEBUG] Service - Nenhum usuário encontrado para a empresa');
      } else {
        console.log('[DEBUG] Service - Responsáveis encontrados:', JSON.stringify(data, null, 2));
      }

      return data || [];
    } catch (error) {
      console.error('[DEBUG] Service - Erro ao buscar responsáveis:', error);
      return [];
    }
  }

  async getAllIds(empresa_uid: string, filters: EleitorFilters = {}): Promise<number[]> {
    try {
      let query = supabaseClient
        .from('gbp_eleitores')
        .select('id')
        .eq('empresa_uid', empresa_uid);

      // Aplica os filtros
      if (filters.nome) {
        query = query.or(`nome.ilike.%${filters.nome}%,cpf.ilike.%${filters.nome}%,whatsapp.ilike.%${filters.nome}%`);
      }
      if (filters.zona) {
        query = query.eq('zona', filters.zona);
      }
      if (filters.secao) {
        query = query.eq('secao', filters.secao);
      }
      if (filters.bairro) {
        query = query.ilike('bairro', `%${filters.bairro}%`);
      }
      if (filters.categoria_uid) {
        query = query.eq('categoria_uid', typeof filters.categoria_uid === 'object' ? filters.categoria_uid.uid : filters.categoria_uid);
      }
      if (filters.logradouro) {
        query = query.ilike('logradouro', `%${filters.logradouro}%`);
      }
      if (filters.indicado) {
        query = query.eq('indicado_uid', filters.indicado);
      }
      if (filters.cep) {
        query = query.eq('cep', filters.cep);
      }
      if (filters.responsavel) {
        console.log('[DEBUG] Aplicando filtro de responsável:', filters.responsavel);
        query = query.eq('usuario_uid', filters.responsavel);
      }
      if (filters.cidade) {
        query = query.ilike('cidade', `%${filters.cidade}%`);
      }
      if (filters.genero) {
        query = query.eq('genero', filters.genero);
      }

      // Adiciona ordenação por nome A-Z
      query = query.order('nome', { ascending: true });

      const { data, error } = await query;

      if (error) {
        if (error.code === 'PGRST301') {
          throw new Error('Sessão expirada');
        }
        throw new Error(error.message);
      }

      return (data || []).map(item => item.id);
    } catch (error) {
      console.error('Erro ao buscar IDs dos eleitores:', error);
      throw error;
    }
  }

  async checkCpfExists(cpf: string, empresa_uid: string): Promise<boolean> {
    console.log('EleitorService.checkCpfExists - Iniciando com:', { cpf, empresa_uid });
    
    try {
      // Remove caracteres especiais do CPF
      const cleanCpf = cpf.replace(/[^\d]/g, '');
      console.log('EleitorService.checkCpfExists - CPF limpo:', cleanCpf);
      
      // Valida o tamanho do CPF
      if (cleanCpf.length !== 11) {
        console.log('EleitorService.checkCpfExists - CPF inválido:', cleanCpf);
        return false;
      }

      const { data, error } = await supabaseClient
        .from('gbp_eleitores')
        .select('id, cpf')
        .eq('cpf', cleanCpf)
        .eq('empresa_uid', empresa_uid)
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('EleitorService.checkCpfExists - Erro na consulta:', error);
        return false;
      }

      console.log('EleitorService.checkCpfExists - Resultado da consulta:', data);
      return !!data;
    } catch (error) {
      console.error('EleitorService.checkCpfExists - Erro inesperado:', error);
      return false;
    }
  }

  async getNextAtendimentoNumber(empresa_uid: string): Promise<number> {
    try {
      console.log('[DEBUG] Buscando próximo número de atendimento para empresa:', empresa_uid);
      
      // Busca o último número de atendimento para a empresa
      const { data, error } = await supabaseClient
        .from('gbp_atendimentos')
        .select('numero')
        .eq('empresa_uid', empresa_uid)
        .order('numero', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('[DEBUG] Erro ao buscar último número de atendimento:', error);
        throw new Error(error.message);
      }

      // Se não houver atendimentos ou o número for null, começa do 1
      const lastNumber = data?.numero ?? 0;
      const nextNumber = lastNumber + 1;
      
      console.log('[DEBUG] Último número encontrado:', lastNumber);
      console.log('[DEBUG] Próximo número será:', nextNumber);
      
      return nextNumber;
    } catch (error) {
      console.error('[DEBUG] Erro ao gerar próximo número de atendimento:', error);
      throw error;
    }
  }

  async createAtendimento(data: any, empresa_uid: string) {
    try {
      console.log('[DEBUG] Iniciando criação de atendimento para empresa:', empresa_uid);
      console.log('[DEBUG] Dados recebidos:', data);

      // Obtém o próximo número de atendimento
      const numero = await this.getNextAtendimentoNumber(empresa_uid);
      console.log('[DEBUG] Número gerado para o atendimento:', numero);

      const atendimentoData = {
        ...data,
        empresa_uid,
        numero,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      console.log('[DEBUG] Dados completos do atendimento:', atendimentoData);

      // Cria o atendimento com o número sequencial
      const { data: newAtendimento, error } = await supabaseClient
        .from('gbp_atendimentos')
        .insert([atendimentoData])
        .select()
        .single();

      if (error) {
        console.error('[DEBUG] Erro ao criar atendimento:', error);
        throw new Error(error.message);
      }

      console.log('[DEBUG] Atendimento criado com sucesso:', newAtendimento);

      // Buscar configurações da empresa para mensagens automáticas
      const { data: empresaConfig } = await supabaseClient
        .from('gbp_empresas')
        .select('mensagens_ativadas, mensagem_padrao_atendimento, mensagem_delay_minutos')
        .eq('uid', empresa_uid)
        .single();

      // Se mensagens estiverem ativadas, criar registro em gbp_mensagens_atendimentos
      if (empresaConfig?.mensagens_ativadas && empresaConfig?.mensagem_padrao_atendimento) {
        // Usar configuração da empresa para delay
        const delayMinutos = empresaConfig.mensagem_delay_minutos ?? 30;
        const dataProgramada = delayMinutos === 0 
          ? new Date().toISOString() 
          : new Date(Date.now() + delayMinutos * 60 * 1000).toISOString();

        // Buscar dados do eleitor para substituir tags
        const { data: eleitorData } = await supabaseClient
          .from('gbp_eleitores')
          .select('nome')
          .eq('uid', data.eleitor_uid)
          .single();

        // Buscar nome da categoria se fornecido
        let categoriaNome = '';
        if (data.categoria_uid) {
          const { data: categoriaData } = await supabaseClient
            .from('gbp_categoria_tipos')
            .select('nome')
            .eq('uid', data.categoria_uid)
            .single();
          categoriaNome = categoriaData?.nome || '';
        }

        // Buscar nome da empresa
        const { data: empresaNomeData } = await supabaseClient
          .from('gbp_empresas')
          .select('nome')
          .eq('uid', empresa_uid)
          .single();

        // Substituir tags na mensagem
        const mensagemProcessada = replaceMessageTags(empresaConfig.mensagem_padrao_atendimento, {
          nome: eleitorData?.nome || '',
          categoria: categoriaNome,
          cliente: empresaNomeData?.nome || '',
          empresa_uid: empresa_uid,
          eleitor_uid: data.eleitor_uid,
        });

        try {
          await createAttendanceMessage({
            atendimento_uid: newAtendimento.uid,
            eleitor_uid: data.eleitor_uid,
            mensagem_texto: mensagemProcessada,
            empresa_uid: empresa_uid,
            data_programada_envio: dataProgramada,
          });
          console.log('[DEBUG] Mensagem de atendimento criada para:', newAtendimento.uid, 'com delay:', delayMinutos, 'minutos');
        } catch (msgError) {
          console.error('[DEBUG] Erro ao criar mensagem de atendimento:', msgError);
          // Não interromper o fluxo principal se falhar a criação da mensagem
        }
      }

      return newAtendimento;
    } catch (error) {
      console.error('[DEBUG] Erro ao criar atendimento:', error);
      throw error;
    }
  }

  async processImportFile(data: any[], empresa_uid: string, uploadId: string) {
    try {
      // Processar os dados em lotes
      const batchSize = 100;
      const totalBatches = Math.ceil(data.length / batchSize);

      for (let i = 0; i < totalBatches; i++) {
        const start = i * batchSize;
        const end = start + batchSize;
        const batch = data.slice(start, end);

        const formattedBatch = batch.map(row => ({
          ...row,
          empresa_uid,
          upload_id: uploadId,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }));

        const { error } = await supabaseClient
          .from('gbp_eleitores')
          .insert(formattedBatch);

        if (error) throw error;
      }

      // Atualizar o status do upload
      const { error: updateError } = await supabaseClient
        .from('gbp_upload_history')
        .update({
          status: 'success',
          total_registros: data.length,
          updated_at: new Date().toISOString()
        })
        .eq('id', uploadId)
        .eq('empresa_uid', empresa_uid);

      if (updateError) throw updateError;

    } catch (error) {
      console.error('Erro ao processar arquivo:', error);
      // Atualizar o status do upload para erro
      await supabaseClient
        .from('gbp_upload_history')
        .update({
          status: 'error',
          updated_at: new Date().toISOString()
        })
        .eq('id', uploadId)
        .eq('empresa_uid', empresa_uid);

      throw error;
    }
  }

  async createPublic(data: {
    nome: string;
    cpf: string;
    data_nascimento: string;
    whatsapp: string;
    telefone: string;
    genero: string;
    titulo_eleitor: string;
    zona: string;
    secao: string;
    cep: string;
    logradouro: string;
    cidade: string;
    bairro: string;
    numero: string;
    complemento: string;
    upload_url: string;
    categoriaId: string;
    empresaUid: string;
  }) {
    try {
      const { data: result, error } = await supabaseClient
        .from('gbp_eleitores')
        .insert([
          {
            nome: data.nome,
            cpf: data.cpf,
            nascimento: data.data_nascimento,
            whatsapp: data.whatsapp,
            telefone: data.telefone,
            genero: data.genero,
            titulo: data.titulo_eleitor,
            zona: data.zona,
            secao: data.secao,
            cep: data.cep,
            logradouro: data.logradouro,
            cidade: data.cidade,
            bairro: data.bairro,
            numero: data.numero,
            complemento: data.complemento,
            upload_url: data.upload_url,
            empresa_uid: data.empresaUid,
            categoria: data.categoriaId
          }
        ])
        .select()
        .single();

      if (error) throw error;
      return result;
    } catch (error) {
      console.error('Erro ao cadastrar eleitor:', error);
      throw error;
    }
  }
}

export const eleitorService = new EleitorService();
