import { Container, Button, IconButton, Tooltip, Dialog } from '@mui/material';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { Filter, FileSpreadsheet, FileText, ArrowLeft, X, Search, Calendar, MoreVertical } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useState, useEffect } from 'react';
import { AttendanceFilters, AttendanceFilters as IAttendanceFilters } from './components/AttendanceFilters';
import { useAtendimentos } from '../../hooks/useAtendimentos';
import { useCompanyStore } from '../../store/useCompanyStore';
import { AttendanceTable } from './components/AttendanceTable';
import { useNavigate } from 'react-router-dom';
import { useCategories } from '../../hooks/useCategories';
import { NestedCategoryDropdown } from '../../components/NestedCategoryDropdown';
import { carregarFotosAtendimentos, desenharBlocoAtendimento, estimarAlturaBloco } from '../../utils/atendimentoPdf';
import { useToast } from '../../hooks/useToast';

type AtendimentoStatus = 'Pendente' | 'Em Andamento' | 'Concluído' | 'Cancelado';

export function AttendanceList() {
  const { company } = useCompanyStore();
  const navigate = useNavigate();

  // Espera os dados da empresa estarem carregados
  if (!company) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }
  const { data: atendimentos = [], isLoading, isFetching } = useAtendimentos();
  const toast = useToast();
  const { data: categorias } = useCategories();
  const { user } = useAuth();
  
  // Get user from localStorage as fallback
  const localStorageUser = localStorage.getItem('gbp_user');
  const currentUser = user || (localStorageUser ? JSON.parse(localStorageUser) : null);
  
  // Verificação estrita de permissão de admin
  const hasAdminAccess = currentUser?.nivel_acesso === 'admin';
  
  // Debug logs
  console.log('[DEBUG] User object:', currentUser);
  console.log('[DEBUG] User cargo:', currentUser?.cargo);
  console.log('[DEBUG] User nivel_acesso:', currentUser?.nivel_acesso);
  console.log('[DEBUG] Has admin access:', hasAdminAccess);

  const handleExportExcel = () => {
    console.log('Dados para exportação:', filteredAtendimentos);
    const data = filteredAtendimentos.map(atendimento => ({
      'Descrição': atendimento.descricao || '-',
      'Data do Atendimento': atendimento.data_atendimento ? new Date(atendimento.data_atendimento).toLocaleDateString('pt-BR') : '-',
      'Responsável': atendimento.gbp_usuarios?.nome || '-',
      'Indicado por': atendimento.indicado || '-',
      'Categoria': atendimento.gbp_categorias?.nome || '-',
      'Status': atendimento.status || '-',
      'Eleitor': atendimento.gbp_eleitores?.nome || atendimento.eleitor || '-',
      'CPF': atendimento.cpf || '-',
      'Número do SUS': atendimento.numero_do_sus || '-',
      'WhatsApp': atendimento.whatsapp || '-',
      'Logradouro': atendimento.logradouro || '-',
      'Bairro': atendimento.bairro || '-',
      'Cidade': atendimento.cidade || '-',
      'UF': atendimento.uf || '-',
      'CEP': atendimento.cep || '-'
    }));

    // Criar planilha
    const worksheet = XLSX.utils.json_to_sheet(data);

    // Ajustar largura das colunas
    const maxWidth = Object.keys(data[0] || {}).reduce((acc, key) => {
      const maxLength = Math.max(
        key.length,
        ...data.map(row => String(row[key] || '').length)
      );
      acc[key] = maxLength + 2; // +2 para dar um espaço extra
      return acc;
    }, {} as { [key: string]: number });

    worksheet['!cols'] = Object.values(maxWidth).map(width => ({ width }));

    // Adicionar filtros
    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    worksheet['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(range.e.c)}1` };

    // Criar e salvar workbook
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Atendimentos');
    XLSX.writeFile(workbook, `atendimentos_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportPDF = async () => {
    // Não permite gerar PDF antes dos dados carregarem — evita relatório vazio
    if (isLoading || isFetching) {
      toast.showToast({
        title: 'Aguarde o carregamento',
        description: 'Os atendimentos ainda estão sendo carregados. Tente novamente em alguns segundos.',
        type: 'warning',
      });
      return;
    }
    if (filteredAtendimentos.length === 0) {
      toast.showToast({
        title: 'Nada para exportar',
        description: 'Nenhum atendimento encontrado com os filtros atuais.',
        type: 'warning',
      });
      return;
    }
    const semEleitor = filteredAtendimentos.filter((a) => !a.gbp_eleitores).length;
    if (semEleitor > 0) {
      console.warn(`[PDF] ${semEleitor}/${filteredAtendimentos.length} atendimentos sem gbp_eleitores carregado`);
    }

    const doc = new jsPDF();
    // Cabeçalho com nome do sistema
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(128, 128, 128); // Cinza
    doc.text('GBP Político', 15, 10);

    // Data e hora atual no canto superior direito
    const now = new Date();
    const dataHora = now.toLocaleDateString('pt-BR') + ' ' + now.toLocaleTimeString('pt-BR');
    doc.text(dataHora, 195, 10, { align: 'right' });

    // Título do relatório
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0); // Preto
    doc.text('Relatório de Atendimentos', 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Total: ${filteredAtendimentos.length} atendimento(s)`, 105, 27, { align: 'center' });

    // Pré-carrega as fotos dos eleitores (gbp_eleitores.foto_url)
    const fotos = await carregarFotosAtendimentos(filteredAtendimentos);

    const cabecalhoPagina = () => {
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(128, 128, 128);
      doc.text('GBP Político', 15, 10);
      doc.text(dataHora, 195, 10, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    };

    const rodapePagina = () => {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(128, 128, 128);
      doc.text(`Página ${doc.getCurrentPageInfo().pageNumber}`, 105, 290, { align: 'center' });
      doc.setTextColor(0, 0, 0);
    };

    // Quebra de página dentro de um bloco: fecha a página atual e abre outra
    const novaPagina = () => {
      rodapePagina();
      doc.addPage();
      cabecalhoPagina();
      return 35;
    };

    let yPos = 35;

    for (const [index, atendimento] of filteredAtendimentos.entries()) {
      // O bloco pode quebrar no meio (garantirEspaco cuida) — só pula de
      // página quando sobrar pouco espaço, senão a folha fica vazia embaixo
      const alturaBloco = estimarAlturaBloco(doc, atendimento, fotos.has(atendimento.uid));
      const espacoRestante = 275 - yPos;
      if (alturaBloco > espacoRestante && espacoRestante < 45) {
        yPos = novaPagina();
      }

      yPos = desenharBlocoAtendimento(
        doc,
        atendimento,
        yPos,
        `Atendimento Nº ${atendimento.numero || index + 1}`,
        fotos.get(atendimento.uid) || null,
        novaPagina
      );
    }

    // Rodapé na última página
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(128, 128, 128);
    doc.text(`Página ${doc.getCurrentPageInfo().pageNumber}`, 105, 290, { align: 'center' });

    doc.save(`atendimentos_${new Date().toISOString().split('T')[0]}.pdf`);
  };
  const [statusFilter, setStatusFilter] = useState<AtendimentoStatus | 'all'>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<IAttendanceFilters>({});
  const [quickSearch, setQuickSearch] = useState('');
  const [quickPeriod, setQuickPeriod] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [showExportMenu, setShowExportMenu] = useState(false);

  // Persistir filtros no localStorage para restaurar ao voltar da página de pessoa
  const STORAGE_KEY = `attendance_filters_${company.uid}`;

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.statusFilter) setStatusFilter(parsed.statusFilter);
        if (parsed.filters) setFilters(parsed.filters);
        if (parsed.quickSearch) setQuickSearch(parsed.quickSearch);
        if (parsed.quickPeriod) setQuickPeriod(parsed.quickPeriod);
      } catch (e) {
        console.error('Erro ao restaurar filtros:', e);
      }
    }
  }, [STORAGE_KEY]);

  useEffect(() => {
    const state = { statusFilter, filters, quickSearch, quickPeriod };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [statusFilter, filters, quickSearch, quickPeriod, STORAGE_KEY]);

  // Fechar menu de exportação ao clicar fora
  useEffect(() => {
    const handleClickOutside = () => setShowExportMenu(false);
    if (showExportMenu) {
      document.addEventListener('click', handleClickOutside);
      return () => document.removeEventListener('click', handleClickOutside);
    }
  }, [showExportMenu]);

  // Função para calcular tempo decorrido
  const calculateElapsedTime = (dataAtendimento: string) => {
    const agora = new Date();
    const data = new Date(dataAtendimento);
    const diffMs = agora.getTime() - data.getTime();
    const diffDias = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffDias === 0) return 'Hoje';
    if (diffDias === 1) return '1 dia';
    if (diffDias < 7) return `${diffDias} dias`;
    if (diffDias < 30) {
      const semanas = Math.floor(diffDias / 7);
      return semanas === 1 ? '1 semana' : `${semanas} semanas`;
    }
    if (diffDias < 365) {
      const meses = Math.floor(diffDias / 30);
      return meses === 1 ? '1 mês' : `${meses} meses`;
    }
    const anos = Math.floor(diffDias / 365);
    return anos === 1 ? '1 ano' : `${anos} anos`;
  };

  // Função para verificar se o texto contém o filtro (case insensitive)
  const matchesText = (text: string | undefined | null, filter: string) => {
    if (!filter) return true;
    if (!text) return false;
    return text.toLowerCase().includes(filter.toLowerCase());
  };

  // Função para verificar se a data está no intervalo
  const matchesDate = (date: string | undefined | null, start: string | undefined, end: string | undefined) => {
    if (!date) return true;
    if (!start && !end) return true;
    
    // Normalizar datas para comparar apenas dia/mês/ano (ignorando horas)
    const dataAtendimento = new Date(date);
    dataAtendimento.setHours(0, 0, 0, 0);
    
    if (start) {
      const dataInicio = new Date(start);
      dataInicio.setHours(0, 0, 0, 0);
      if (dataAtendimento < dataInicio) return false;
    }
    if (end) {
      const dataFim = new Date(end);
      dataFim.setHours(23, 59, 59, 999); // Incluir todo o dia final
      if (dataAtendimento > dataFim) return false;
    }
    return true;
  };

  const filteredAtendimentos = atendimentos.filter(atendimento => {
    // Filtro de busca rápida
    if (quickSearch) {
      const searchLower = quickSearch.toLowerCase();
      const matchesSearch = 
        atendimento.eleitor?.toLowerCase().includes(searchLower) ||
        atendimento.gbp_eleitores?.nome?.toLowerCase().includes(searchLower) ||
        atendimento.descricao?.toLowerCase().includes(searchLower) ||
        atendimento.gbp_categorias?.nome?.toLowerCase().includes(searchLower) ||
        atendimento.cidade?.toLowerCase().includes(searchLower);
      if (!matchesSearch) return false;
    }

    // Filtro de período rápido
    if (quickPeriod !== 'all' && atendimento.data_atendimento) {
      const agora = new Date();
      const data = new Date(atendimento.data_atendimento);
      const diffDias = Math.floor((agora.getTime() - data.getTime()) / (1000 * 60 * 60 * 24));
      
      if (quickPeriod === 'today' && diffDias > 0) return false;
      if (quickPeriod === 'week' && diffDias > 7) return false;
      if (quickPeriod === 'month' && diffDias > 30) return false;
    }
    // Filtros de texto - só aplica se o filtro não estiver vazio
    if (filters.cidade && !matchesText(atendimento.cidade, filters.cidade)) return false;
    if (filters.bairro && !matchesText(atendimento.bairro, filters.bairro)) return false;
    if (filters.logradouro && !matchesText(atendimento.logradouro, filters.logradouro)) return false;
    if (filters.indicado && !matchesText(atendimento.indicado, filters.indicado)) return false;
    if (filters.responsavel && !matchesText(atendimento.gbp_usuarios?.nome, filters.responsavel)) return false;

    // Filtro de categoria e tipo de categoria - só aplica se os filtros não estiverem vazios
    if (filters.categoriaTipo && !matchesText(atendimento.gbp_categorias?.tipo?.nome, filters.categoriaTipo)) return false;
    if (filters.categoria && !matchesText(atendimento.gbp_categorias?.nome, filters.categoria)) return false;

    // Filtro de status - só aplica se houver um status selecionado
    if (statusFilter && statusFilter !== 'all' && atendimento.status !== statusFilter) return false;

    // Filtros de data - só aplica se as datas estiverem preenchidas
    if ((filters.dataInicio || filters.dataFim) && !matchesDate(atendimento.data_atendimento, filters.dataInicio, filters.dataFim)) return false;

    return true;
  });

  const statusCounts = {
    total: atendimentos.length,
    pendentes: atendimentos.filter(a => a.status === 'Pendente').length,
    emAndamento: atendimentos.filter(a => a.status === 'Em Andamento').length,
    concluidos: atendimentos.filter(a => a.status === 'Concluído').length,
    cancelados: atendimentos.filter(a => a.status === 'Cancelado').length
  };

  return (
    <div className="bg-gray-50 dark:bg-gray-900 pb-24 md:pb-6">
      <div className="w-full">
        <div className="space-y-3 sm:space-y-4">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-4 px-5 md:px-4">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => navigate('/app')}
                  className="inline-flex items-center justify-center w-10 h-10 text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                <div>
                  <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Atendimentos</h1>
                </div>
              </div>
              <div className="hidden md:flex items-center gap-2">
                <div className="relative">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowExportMenu(!showExportMenu);
                    }}
                    className="p-2 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors relative"
                    aria-label="Mais opções"
                  >
                    <MoreVertical className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                    {/* Badge: filtros avançados ativos */}
                    {Object.keys(filters).filter(k => k !== 'categoria').length > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[1rem] h-4 px-0.5 bg-blue-600 text-white text-[10px] font-semibold rounded-full flex items-center justify-center">
                        {Object.keys(filters).filter(k => k !== 'categoria').length}
                      </span>
                    )}
                  </button>

                  {showExportMenu && (
                    <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-50 overflow-hidden">
                      <button
                        onClick={() => {
                          setShowFilters(!showFilters);
                          setShowExportMenu(false);
                        }}
                        className="w-full text-left px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center space-x-2"
                      >
                        <Filter className="w-4 h-4 text-blue-600" />
                        <span>Filtros avançados</span>
                        {Object.keys(filters).filter(k => k !== 'categoria').length > 0 && (
                          <span className="ml-auto text-xs font-medium text-blue-600 dark:text-blue-400">
                            {Object.keys(filters).filter(k => k !== 'categoria').length} ativo{Object.keys(filters).filter(k => k !== 'categoria').length > 1 ? 's' : ''}
                          </span>
                        )}
                      </button>
                      {hasAdminAccess && (
                        <>
                          <div className="border-t border-gray-200 dark:border-gray-700" />
                          <button
                            onClick={() => {
                              handleExportExcel();
                              setShowExportMenu(false);
                            }}
                            className="w-full text-left px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center space-x-2"
                          >
                            <FileSpreadsheet className="w-4 h-4 text-green-600" />
                            <span>Exportar Excel</span>
                          </button>
                          <button
                            onClick={() => {
                              handleExportPDF();
                              setShowExportMenu(false);
                            }}
                            disabled={isLoading || isFetching}
                            className="w-full text-left px-4 py-2.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <FileText className="w-4 h-4 text-red-600" />
                            <span>Exportar PDF</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

        <div className="px-2 sm:px-5 pb-4">

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3 cursor-pointer">
          {[
            { key: 'all', label: 'Total', count: statusCounts.total, ring: 'ring-blue-500', textColor: 'text-blue-600 dark:text-blue-400', bar: 'bg-blue-600', pct: 100 },
            { key: 'Pendente', label: 'Pendentes', count: statusCounts.pendentes, ring: 'ring-yellow-500', textColor: 'text-yellow-600 dark:text-yellow-400', bar: 'bg-yellow-500', pct: (statusCounts.pendentes / statusCounts.total) * 100 },
            { key: 'Em Andamento', label: 'Em Andamento', count: statusCounts.emAndamento, ring: 'ring-blue-500', textColor: 'text-blue-600 dark:text-blue-400', bar: 'bg-blue-500', pct: (statusCounts.emAndamento / statusCounts.total) * 100 },
            { key: 'Concluído', label: 'Concluídos', count: statusCounts.concluidos, ring: 'ring-green-500', textColor: 'text-green-600 dark:text-green-400', bar: 'bg-green-500', pct: (statusCounts.concluidos / statusCounts.total) * 100 },
            { key: 'Cancelado', label: 'Cancelados', count: statusCounts.cancelados, ring: 'ring-red-500', textColor: 'text-red-600 dark:text-red-400', bar: 'bg-red-500', pct: (statusCounts.cancelados / statusCounts.total) * 100 },
          ].map(({ key, label, count, ring, textColor, bar, pct }, index) => (
            <div
              key={key}
              onClick={() => setStatusFilter(key as AtendimentoStatus | 'all')}
              className={`bg-white dark:bg-gray-800 px-3 py-2.5 sm:px-4 sm:py-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:shadow-sm transition-all ${statusFilter === key ? `ring-2 ${ring} border-transparent` : ''} ${index === 0 ? 'col-span-2 sm:col-span-1' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] sm:text-xs font-medium text-gray-500 dark:text-gray-400 truncate">{label}</p>
                </div>
                <p className="flex-shrink-0 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">{count}</p>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1 flex-1 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                  <div className={`h-full ${bar} rounded-full transition-all`} style={{ width: `${Math.min(pct, 100)}%` }} />
                </div>
                <span className={`flex-shrink-0 text-[10px] sm:text-[11px] font-medium ${textColor}`}>{Math.round(pct)}%</span>
              </div>
            </div>
          ))}
        </div>

        {/* Filtros Rápidos */}
        <div className="bg-white dark:bg-gray-800 p-3 sm:p-4 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 space-y-3 sm:space-y-4 mt-4">
          <div className="flex flex-col gap-3 sm:gap-4">
            {/* Busca Rápida */}
            <div className="w-full">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar por eleitor, categoria, cidade..."
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  className="w-full pl-10 pr-10 py-2 border border-gray-300 dark:border-gray-600 rounded-lg dark:bg-gray-700 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                {quickSearch && (
                  <button
                    onClick={() => setQuickSearch('')}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Consulta rápida: lê como uma frase — "atendimentos [status] da categoria [X] em [período]" */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AtendimentoStatus | 'all')}
                className="px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                <option value="Pendente">Pendentes</option>
                <option value="Em Andamento">Em Andamento</option>
                <option value="Concluído">Concluídos</option>
                <option value="Cancelado">Cancelados</option>
              </select>

              <NestedCategoryDropdown
                value={categorias?.find(c => c.nome === filters.categoria)?.uid || ''}
                onChange={(uid) => {
                  setFilters(prev => {
                    const next = { ...prev };
                    const cat = categorias?.find(c => c.uid === uid);
                    if (cat) next.categoria = cat.nome;
                    else delete next.categoria;
                    return next;
                  });
                }}
                categories={categorias || []}
                placeholder="Todas as categorias"
                className="text-sm"
              />

              <select
                value={quickPeriod}
                onChange={(e) => setQuickPeriod(e.target.value as 'all' | 'today' | 'week' | 'month')}
                className="px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                aria-label="Filtrar por período"
              >
                <option value="all">Todo o período</option>
                <option value="today">Hoje</option>
                <option value="week">Últimos 7 dias</option>
                <option value="month">Últimos 30 dias</option>
              </select>
            </div>
          </div>

          {/* Indicador de Filtros Ativos */}
          {(quickSearch || quickPeriod !== 'all' || statusFilter !== 'all' || Object.keys(filters).length > 0) && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-600 dark:text-gray-400">Filtros ativos:</span>
              {statusFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-md">
                  Status: {statusFilter}
                  <button onClick={() => setStatusFilter('all')} className="hover:text-blue-900 dark:hover:text-blue-100">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {quickSearch && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-md">
                  Busca: "{quickSearch}"
                  <button onClick={() => setQuickSearch('')} className="hover:text-blue-900 dark:hover:text-blue-100">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {quickPeriod !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-md">
                  Período: {quickPeriod === 'today' ? 'Hoje' : quickPeriod === 'week' ? '7 dias' : '30 dias'}
                  <button onClick={() => setQuickPeriod('all')} className="hover:text-blue-900 dark:hover:text-blue-100">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {filters.categoria && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-md">
                  Categoria: {filters.categoria}
                  <button
                    onClick={() => setFilters(prev => { const next = { ...prev }; delete next.categoria; return next; })}
                    className="hover:text-blue-900 dark:hover:text-blue-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              {Object.keys(filters).filter(k => k !== 'categoria').length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-md">
                  Filtros avançados: {Object.keys(filters).filter(k => k !== 'categoria').length}
                  <button onClick={() => setFilters({})} className="hover:text-blue-900 dark:hover:text-blue-100">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          )}
        </div>

          <div className={`transition-all duration-200 overflow-hidden ${showFilters ? 'max-h-[1000px] opacity-100 mb-4' : 'max-h-0 opacity-0'}`}>
            <div className="bg-white dark:bg-gray-800 p-6 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700">
              <AttendanceFilters
                filters={filters}
                onClose={() => setShowFilters(false)}
                onApplyFilters={setFilters}
              />
            </div>
          </div>
          <AttendanceTable 
            atendimentos={filteredAtendimentos} 
            isLoading={isLoading} 
            calculateElapsedTime={calculateElapsedTime}
            hasActiveFilters={!!(quickSearch || quickPeriod !== 'all' || statusFilter !== 'all' || Object.keys(filters).length > 0)}
            onClearFilters={() => { setQuickSearch(''); setQuickPeriod('all'); setStatusFilter('all'); setFilters({}); localStorage.removeItem(STORAGE_KEY); }}
            onNavigateToPerson={(eleitorUid) => navigate(`/app/pessoas/${eleitorUid}`, { state: { fromAttendanceList: true } })}
          />
        </div>
        </div>
      </div>

      {/* Botão flutuante de filtros para mobile */}
      <div className="fixed bottom-6 right-4 md:hidden z-50">
        <button
          onClick={() => setShowFilters(!showFilters)}
          className="h-14 w-14 bg-primary-600 text-white rounded-full shadow-lg hover:bg-primary-700 transition-all duration-200 flex items-center justify-center"
          aria-label="Filtros"
        >
          <Filter className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
}
