import { useNavigate, Link } from 'react-router-dom';
import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import { useCompanyStore } from '../../store/useCompanyStore';
import { ExportarModal } from './components/ExportarModal';
import { FiltersModal } from './components/FiltersModal';
import { PessoasTable } from './components/PessoasTable';
import { DeleteConfirmationDialog } from '../../components/DeleteConfirmationDialog';
import { useEleitores } from '../../hooks/useEleitores';
import { useCategories } from '../../hooks/useCategories';
import type { EleitorFilters } from '../../types/eleitor';
import type { Eleitor } from '../../types/eleitor';
import { eleitorService } from '../../services/eleitorService';
import { useAuth } from '../../providers/AuthProvider';
import { CargoEnum } from '../../services/auth';
import { useToast } from '../../hooks/useToast';
import toast from 'react-hot-toast';
import { 
  Filter, 
  Search, 
  X, 
  Plus,
  UserPlus,
  AlertCircle,
  ArrowLeft,
  FileSpreadsheet,
  MoreVertical,
  Upload,
  Trash2,
} from 'lucide-react';
import { InicialDropdown } from './components/InicialDropdown';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu';

interface ActiveFiltersProps {
  filters: EleitorFilters;
  onFilterChange: (newFilters: Partial<EleitorFilters>) => void;
}

const ActiveFilters: React.FC<ActiveFiltersProps> = ({ filters, onFilterChange }) => {
  const labels: { [key: string]: string } = {
    genero: 'Gênero',
    zona: 'Zona',
    secao: 'Seção',
    bairro: 'Bairro',
    categoria_uid: 'Categoria',
    logradouro: 'Logradouro',
    indicado: 'Indicado por',
    cep: 'CEP',
    responsavel: 'Responsável',
    cidade: 'Cidade',
    whatsapp: 'WhatsApp',
    cpf: 'CPF'
  };

  return (
    <div className="flex flex-wrap gap-2 items-center">
      {Object.entries(filters).map(([key, value]) => {
        if (!value) return null;

        const label = labels[key] || key;
        const displayValue = typeof value === 'number' ? value.toString() : value;

        return (
          <div
            key={key}
            className="flex items-center gap-2 px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded-lg text-sm"
          >
            <span className="text-gray-700 dark:text-gray-300">
              {label}: {displayValue}
            </span>
            <button
              onClick={() => {
                onFilterChange({
                  ...filters,
                  [key]: undefined
                });
              }}
              className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}

      {Object.values(filters).some(value => value) && (
        <button
          onClick={() => {
            onFilterChange({
              nome: '',
              genero: '',
              zona: undefined,
              secao: undefined,
              bairro: '',
              categoria_uid: undefined,
              logradouro: '',
              indicado: '',
              cep: '',
              responsavel: '',
              cidade: '',
              whatsapp: '',
              cpf: '',
              mes_nascimento: ''
            });
          }}
          className="text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 transition-colors hover:underline"
        >
          Limpar todos
        </button>
      )}
    </div>
  );
};





export function Pessoas() {
  const navigate = useNavigate();
  const company = useCompanyStore((state: { company: any }) => state.company);
  const { user } = useAuth();
  const isAdmin = user?.cargo === CargoEnum.ADMIN;
  const canExport = isAdmin || user?.nivel_acesso === 'admin';
  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);
  const { showToast } = useToast();
  const [filters, setFilters] = useState<EleitorFilters>({
    periodo: '',
    nome: '',
    inicial: '',
    genero: '',
    zona: undefined,
    secao: undefined,
    bairro: '',
    categoria_uid: undefined,
    logradouro: '',
    indicado: '',
    cep: '',
    responsavel: '',
    cidade: '',
    whatsapp: '',
    cpf: '',
    mes_nascimento: ''
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize] = useState(15);
  const [isExportarModalOpen, setIsExportarModalOpen] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [selectedEleitores, setSelectedEleitores] = useState<string[]>([]);
  const [selectAll, setSelectAll] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [periodFilter, setPeriodFilter] = useState<EleitorFilters['periodo']>('');

  const [searchTerm, setSearchTerm] = useState('');
  const { data: categorias } = useCategories();
  
  // Verifica se é visitante
  const isVisitante = user?.nivel_acesso === 'visitante';

  // Persistência de filtros/página/busca por empresa (sessionStorage)
  const storageKey = company?.uid ? `pessoas_state_${company.uid}` : null;
  const [stateRestored, setStateRestored] = useState(false);

  // Restaura estado salvo uma única vez quando a empresa estiver disponível
  useEffect(() => {
    if (!storageKey || stateRestored) return;
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.filters) {
          setFilters(prev => ({ ...prev, ...parsed.filters }));
        }
        if (parsed.page) setCurrentPage(parsed.page);
        if (parsed.searchTerm !== undefined) setSearchTerm(parsed.searchTerm);
        if (parsed.periodFilter !== undefined) setPeriodFilter(parsed.periodFilter);
      }
    } catch (e) {
      console.error('Erro ao restaurar estado de pessoas:', e);
    }
    setStateRestored(true);
  }, [storageKey, stateRestored]);

  // Salva estado sempre que algo mudar (após restauração inicial)
  useEffect(() => {
    if (!storageKey || !stateRestored) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({
        filters,
        page: currentPage,
        searchTerm,
        periodFilter
      }));
    } catch (e) {
      console.error('Erro ao salvar estado de pessoas:', e);
    }
  }, [storageKey, stateRestored, filters, currentPage, searchTerm, periodFilter]);

  // Para visitantes, adiciona automaticamente o filtro de responsável
  // EXCETO quando há uma busca ativa (permite buscar eleitores de outros usuários)
  const effectiveFilters = useMemo(() => {
    const hasSearch = filters.nome && filters.nome.trim() !== '';

    if (isVisitante && user?.uid && !hasSearch) {
      return {
        ...filters,
        responsavel: user.uid
      };
    }
    return filters;
  }, [filters, isVisitante, user?.uid]);

  const {
    eleitores,
    isLoading: isLoadingEleitores,
    error: eleitoresError,
    softDeleteEleitor,
    total: totalEleitores
  } = useEleitores({
    filters: effectiveFilters,
    page: currentPage,
    pageSize
  });

  // Restaura posição de scroll ao voltar do detalhe; acesso fresco vai ao topo
  const scrollRestoredRef = useRef(false);
  useEffect(() => {
    if (!storageKey || !stateRestored || scrollRestoredRef.current) return;
    if (isLoadingEleitores) return;
    scrollRestoredRef.current = true;
    const saved = sessionStorage.getItem(`${storageKey}_scroll`);
    sessionStorage.removeItem(`${storageKey}_scroll`);
    requestAnimationFrame(() => {
      const mainEl = document.querySelector('main');
      const tableEl = document.getElementById('pessoas-table-scroll');
      if (saved) {
        try {
          const { main, table } = JSON.parse(saved);
          if (mainEl && main) mainEl.scrollTop = main;
          if (tableEl && table) (tableEl as HTMLElement).scrollTop = table;
        } catch {}
      } else {
        if (mainEl) mainEl.scrollTop = 0;
        if (tableEl) (tableEl as HTMLElement).scrollTop = 0;
      }
    });
  }, [storageKey, stateRestored, isLoadingEleitores]);

  const filteredEleitores = useMemo(() => {
    return eleitores || [];
  }, [eleitores]);

  // Handlers
  // Corrige a página quando ela excede o total (ex.: após deletes ou restauração
  // de sessionStorage) — evita erro 416 do Supabase
  useEffect(() => {
    if (isLoadingEleitores) return;
    const totalPages = Math.ceil(totalEleitores / pageSize);
    if (totalPages === 0) {
      if (currentPage !== 1) setCurrentPage(1);
    } else if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [isLoadingEleitores, totalEleitores, currentPage, pageSize]);

  const handlePageChange = useCallback((page: number) => {
    setCurrentPage(page);
  }, []);

  const handleFilterChange = useCallback((newFilters: Partial<EleitorFilters>) => {
    setFilters(prev => {
      // Remove o tipo_categoria_uid dos filtros para não ser renderizado
      const { categoria_tipo_uid, ...rest } = { ...prev, ...newFilters };
      return rest;
    });
    setCurrentPage(1); // Volta para a primeira página ao filtrar
  }, []);

  const handleSelectAllPages = useCallback(async () => {
    if (!company?.uid) return;

    try {
      const allIds = await eleitorService.listAllIds(company.uid, filters);
      setSelectedEleitores(allIds);
      setSelectAll(true);
    } catch (error) {
      console.error('Erro ao buscar todos os eleitores:', error);
      showToast({ title: 'Erro ao selecionar todos os eleitores', type: 'error' });
    }
  }, [company?.uid, filters, showToast]);

  const handleSelectAll = useCallback((checked: boolean) => {
    if (!eleitores) return;

    if (checked) {
      setSelectedEleitores(eleitores.map(e => e.uid || ''));
      setSelectAll(true);
    } else {
      setSelectedEleitores([]);
      setSelectAll(false);
    }
  }, [eleitores]);

  const handleSelectEleitor = useCallback((uid: string) => {
    if (!uid) return;
    
    setSelectedEleitores(prev => {
      const isSelected = prev.includes(uid);
      if (isSelected) {
          setSelectAll(false);
        return prev.filter(selectedId => selectedId !== uid);
      } else {
        return [...prev, uid];
      }
    });
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (selectedEleitores.length === 0) return;
    let successCount = 0;
    let errorCount = 0;
    for (const uid of selectedEleitores) {
      try {
        await softDeleteEleitor(uid);
        successCount++;
      } catch {
        errorCount++;
      }
    }
    setSelectedEleitores([]);
    setSelectAll(false);
    setIsBulkDeleteOpen(false);
    if (errorCount === 0) {
      toast.success(`${successCount} pessoa(s) excluída(s) com sucesso`);
    } else {
      toast.error(`${successCount} excluída(s), ${errorCount} com erro`);
    }
  }, [selectedEleitores, softDeleteEleitor, showToast]);

  const handleViewDetails = useCallback((eleitor: Eleitor) => {
    if (!eleitor?.uid) return;
    // Salva posição de scroll antes de navegar
    try {
      const mainEl = document.querySelector('main');
      const tableEl = document.getElementById('pessoas-table-scroll');
      sessionStorage.setItem(`${storageKey || 'pessoas'}_scroll`, JSON.stringify({
        main: mainEl?.scrollTop ?? 0,
        table: (tableEl as HTMLElement | null)?.scrollTop ?? 0,
      }));
    } catch {}
    navigate(`/app/pessoas/${eleitor.uid}`, { state: { fromPessoasList: true } });
  }, [navigate, storageKey]);

  // Effects
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (eleitoresError) {
      setConnectionError('Erro ao carregar eleitores. Por favor, tente novamente.');
    } else {
      setConnectionError(null);
    }
  }, [eleitoresError]);

  // Render
  if (connectionError) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <AlertCircle className="mx-auto h-12 w-12 text-red-500" />
          <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-white">
            Erro de conexão
          </h3>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{connectionError}</p>
          <div className="mt-6">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary-600 hover:bg-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 focus:border-primary-600 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-600"
            >
              Tentar novamente
            </button>
          </div>
        </div>
    </div>
    );
  }

  const renderFilterChips = () => {
    return Object.entries(filters).map(([key, value]) => {
      if (!value || key === 'categoria_tipo_uid') return null;

      let label = '';
      if (key === 'categoria_uid' && categorias) {
        const categoria = categorias.find(cat => cat.uid === value);
        label = `Categoria: ${categoria?.nome || 'Carregando...'}`;
      } else {
        const fieldName = {
          zona: 'Zona',
          secao: 'Seção',
          bairro: 'Bairro',
          cidade: 'Cidade',
          logradouro: 'Logradouro',
          indicado: 'Indicado por',
          responsavel: 'Responsável'
        }[key] || key;
        
        label = `${fieldName}: ${value}`;
      }

      return (
        <div
          key={key}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-primary-700 bg-primary-50 border border-primary-200 rounded-full transition-colors hover:bg-primary-100 dark:bg-primary-900/20 dark:text-primary-300 dark:border-primary-800"
        >
          <span className="flex items-center gap-1.5">
            {key === 'periodo' ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <polyline points="12 6 12 12 16 14"/>
              </svg>
            ) : key === 'inicial' ? (
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>
              </svg>
            ) : null}
            {label}
          </span>
          <button
            onClick={() => handleFilterChange({ [key]: undefined })}
            className="p-0.5 hover:bg-primary-100 rounded-full dark:hover:bg-primary-800/50 transition-colors"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      );
    }).filter(Boolean);
  };

  // Para visitantes, sempre mostra o grid (com seus próprios eleitores)
  const hasActiveSearch = searchTerm.trim() !== '' || Object.values(filters).some(value => value && value !== '');

  return (
    <div className="bg-white dark:bg-gray-900 sm:bg-gray-50 h-full flex flex-col">
      <div className="shrink-0">
        <div className="contents">
          <div className="pb-4 sm:pb-6">
            <div className="mx-auto sm:px-0 md:px-0">
              {/* Filtros e Ações */}
              <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm">
                <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 p-3 sm:gap-4 sm:p-4">
                  {/* Título e Descrição */}
                  <div className="flex items-center gap-4">
                    {/* Botão Voltar */}
                    <Link
                      to="/app"
                      className="inline-flex items-center justify-center w-10 h-10 text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
                    >
                      <ArrowLeft className="h-5 w-5" />
                    </Link>

                    {/* Título e Subtítulo */}
                    <div>
                      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
                        Pessoas
                        {!isVisitante && (
                          <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">
                            {totalEleitores}
                          </span>
                        )}
                      </h1>
                      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                        {isVisitante ? 'Minhas pessoas cadastradas' : 'Gerenciar base de pessoas'}
                      </p>
                    </div>
                  </div>

                  {/* Grupo de Botões */}
                  <div className="hidden md:flex items-center gap-3">
                    {/* Botão Nova Pessoa */}
                    <button
                      onClick={() => navigate('/app/pessoas/novo')}
                      className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-transparent text-sm font-medium text-white bg-primary-600 shadow-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary-500 transition-colors duration-200"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Nova Pessoa
                    </button>

                    {/* Menu de opções (3 pontinhos) - Filtros e Exportar */}
                    {(!isVisitante || user?.nivel_acesso === 'admin') && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-gray-700 hover:bg-gray-100 focus:outline-none dark:text-gray-200 dark:hover:bg-gray-700"
                            aria-label="Mais opções"
                          >
                            <MoreVertical className="h-5 w-5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          {/* Filtros - oculto para visitantes */}
                          {!isVisitante && (
                            <DropdownMenuItem
                              onSelect={() => setShowFilters(true)}
                              className="cursor-pointer gap-2"
                            >
                              <Filter className="h-4 w-4" />
                              Filtros
                              {Object.values(filters).some(value => value) && (
                                <span className="ml-auto inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-800">
                                  Ativos
                                </span>
                              )}
                            </DropdownMenuItem>
                          )}

                          {/* Importar - para nao-visitantes */}
                          {!isVisitante && (
                            <DropdownMenuItem
                              onSelect={() => navigate('/app/pessoas/importar')}
                              className="cursor-pointer gap-2"
                            >
                              <Upload className="h-4 w-4" />
                              Importar
                            </DropdownMenuItem>
                          )}

                          {/* Exportar - apenas para admin */}
                          {user?.nivel_acesso === 'admin' && (
                            <DropdownMenuItem
                              onSelect={() => setIsExportarModalOpen(true)}
                              className="cursor-pointer gap-2"
                            >
                              <FileSpreadsheet className="h-4 w-4" />
                              Exportar
                              {selectedEleitores.length > 0 && (
                                <span className="ml-auto rounded-full bg-primary-100 px-2 py-0.5 text-xs text-primary-800">
                                  {selectedEleitores.length}
                                </span>
                              )}
                            </DropdownMenuItem>
                          )}
                          {user?.nivel_acesso === 'admin' && selectedEleitores.length > 0 && (
                            <DropdownMenuItem
                              onSelect={() => setIsBulkDeleteOpen(true)}
                              className="cursor-pointer gap-2 text-red-600 dark:text-red-400"
                            >
                              <Trash2 className="h-4 w-4" />
                              Excluir
                              <span className="ml-auto rounded-full bg-red-100 px-2 py-0.5 text-xs text-red-800 dark:bg-red-900/50 dark:text-red-200">
                                {selectedEleitores.length}
                              </span>
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                  </div>
                </div>
              </div>

              {/* Filtros Ativos */}
              {Object.values(filters).some(value => value) && (
                <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-4 px-3 sm:px-4">
                  {renderFilterChips()}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Conteúdo principal */}
      <div className="flex-1 min-h-0 flex flex-col w-full">
        <div className="mb-4 px-3 sm:mb-6 sm:px-4 shrink-0">
          <div className="flex-1 flex items-center gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="search"
                className="block w-full pl-10 pr-3 py-2 text-sm border border-gray-300 rounded-lg bg-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-primary-500 focus:border-primary-500 dark:bg-gray-800 dark:border-gray-600 dark:placeholder-gray-400 dark:text-white"
                placeholder="Buscar pessoas..."
                value={searchTerm}
                onChange={(e) => {
                  const value = e.target.value;
                  setSearchTerm(value);
                  // Aguarda um pouco antes de fazer a busca para evitar muitas requisições
                  const timeoutId = setTimeout(() => {
                    setFilters(prev => ({ ...prev, nome: value }));
                    setCurrentPage(1); // Volta para a primeira página ao buscar
                  }, 300);
                  return () => clearTimeout(timeoutId);
                }}
              />
            </div>
            {!isVisitante && (
              <>
                <div className="hidden md:block w-16">
                  <InicialDropdown
                    onSelect={(letra) => {
                      setFilters(prev => ({ ...prev, inicial: letra }));
                      setCurrentPage(1); // Volta para a primeira página ao mudar o filtro
                    }}
                    letraSelecionada={filters.inicial}
                  />
                </div>

                {/* Dropdown de filtro por data */}
                <select
                  value={periodFilter}
                  onChange={(e) => {
                    const newPeriod = e.target.value as EleitorFilters['periodo'];
                    setFilters(prev => ({ ...prev, periodo: newPeriod }));
                    setPeriodFilter(newPeriod);
                    setCurrentPage(1); // Volta para a primeira página ao mudar o filtro
                  }}
                  className="w-24 appearance-none px-2 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-600 rounded-lg text-sm text-gray-900 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ WebkitAppearance: 'none', MozAppearance: 'none' }}
                >
                  <option value="" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">Período</option>
                  <option value="all" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">Todos</option>
                  <option value="today" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">Hoje</option>
                  <option value="7days" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">7 dias</option>
                  <option value="30days" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">30 dias</option>
                  <option value="60days" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">60 dias</option>
                  <option value="90days" className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">90 dias</option>
                </select>
              </>
            )}

            {/* Botão de IA - Oculto */}
          </div>
        </div>

        <div className="flex-1 min-h-0 px-3 sm:px-0">
          <PessoasTable
            eleitores={eleitores || []}
            isLoading={isLoadingEleitores}
            selectedEleitores={selectedEleitores}
            selectAll={selectAll}
            onSelectAll={handleSelectAll}
            onSelectAllPages={handleSelectAllPages}
            onSelectEleitor={handleSelectEleitor}
            onRowClick={handleViewDetails}
            totalEleitores={totalEleitores}
            setSelectedEleitores={setSelectedEleitores}
            onPageChange={handlePageChange}
            currentPage={currentPage}
            totalPages={Math.ceil(totalEleitores / pageSize)}
            isPaginationDisabled={user?.nivel_acesso === 'visitante'}
          />

          <FiltersModal
            isOpen={showFilters}
            onClose={() => setShowFilters(false)}
            filters={filters}
            onFilterChange={handleFilterChange}
          />

          <ExportarModal
            isOpen={isExportarModalOpen}
            onClose={() => setIsExportarModalOpen(false)}
            selectedIds={selectedEleitores}
            filteredData={eleitores || []}
          filters={effectiveFilters}
          />

          <DeleteConfirmationDialog
            isOpen={isBulkDeleteOpen}
            onClose={() => setIsBulkDeleteOpen(false)}
            onConfirm={handleBulkDelete}
            title="Mover para Deletados"
            description={`Você está prestes a mover ${selectedEleitores.length} pessoa(s) para a lista de deletados. Esta ação pode ser revertida depois.`}
          />

          {/* Botão flutuante para novo atendimento (apenas mobile) */}
          <div className="hidden">
            <button
              onClick={() => navigate('/app/pessoas/novo')}
              className="w-14 h-14 bg-primary-600 hover:bg-primary-700 text-white rounded-full shadow-lg flex items-center justify-center transition-colors duration-200"
            >
              <Plus className="h-6 w-6" />
            </button>
          </div>

          {/* Botão flutuante para mobile */}
          <div className="fixed bottom-4 right-4 md:bottom-6 md:right-6 md:hidden flex flex-col items-end">
            {isMobileMenuOpen && (
              <div className="flex flex-col gap-3 mb-3 animate-slide-up">

                {!isVisitante && (
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setShowFilters(true);
                    }}
                    className="h-10 pl-4 pr-5 bg-indigo-500 text-white rounded-full shadow-lg hover:bg-indigo-600 transition-all duration-200 flex items-center gap-2 group"
                  >
                    <Filter className="h-4 w-4" />
                    <span className="text-sm font-medium">Filtros</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    navigate('/app/pessoas/novo');
                  }}
                  className="h-10 pl-4 pr-5 bg-sky-500 text-white rounded-full shadow-lg hover:bg-sky-600 transition-all duration-200 flex items-center gap-2 group"
                >
                  <UserPlus className="h-4 w-4" />
                  <span className="text-sm font-medium">Nova Pessoa</span>
                </button>
                {user?.nivel_acesso === 'admin' && (
                  <button
                    onClick={() => setIsExportarModalOpen(true)}
                    className="h-10 pl-4 pr-5 bg-emerald-500 text-white rounded-full shadow-lg hover:bg-emerald-600 transition-all duration-200 flex items-center gap-2 group"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>
                      Exportar
                    </span>
                  </button>
                )}
              </div>
            )}
            <button
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="h-14 w-14 bg-primary-600 text-white rounded-full shadow-lg hover:bg-primary-700 transition-all duration-200 flex items-center justify-center"
            >
              {isMobileMenuOpen ? (
                <X className="h-6 w-6" />
              ) : (
                <Plus className="h-6 w-6" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}