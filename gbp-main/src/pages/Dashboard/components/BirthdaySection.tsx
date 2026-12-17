import { useState, useEffect } from 'react';
import { Gift, ChevronLeft, ChevronRight, ChevronUp, Download, Eye, X, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../providers/AuthProvider';
import { useCompanyStore } from '../../../store/useCompanyStore';
import ExcelJS from 'exceljs';
import { supabaseClient } from '../../../lib/supabase';

interface BirthdayPerson {
  uid: string;
  eleitor_uid: string;
  created_at: string;
  eleitor_nome: string;
  eleitor_whatsapp: string | null;
  eleitor_bairro: string | null;
  eleitor_cidade: string | null;
  eleitor_uf: string | null;
  categoria: string | null;
  mensagem_tipo: string | null;
  mensagem_comentario: string | null;
  mensagem_perdida: string | null;
  indicado: string | null;
  responsavel: string | null;
  nascimento: string | null;
  data_envio: string | null;
  status_whatsapp: string | null;
  lote: number | null;
  data_enviada: string | null;
  data_entregue: string | null;
  data_lida: string | null;
}

interface BirthdaySectionProps {
  aniversariantes: BirthdayPerson[];
  isLoading: boolean;
  periodoSelecionado: string;
  onPeriodoChange: (periodo: string) => void;
}

export function BirthdaySection({ 
  aniversariantes, 
  isLoading, 
  periodoSelecionado, 
  onPeriodoChange 
}: BirthdaySectionProps) {
  const { user } = useAuth();
  const company = useCompanyStore((state) => state.company);
  const isAdmin = user?.nivel_acesso?.toLowerCase() === 'admin';

  const [currentPage, setCurrentPage] = useState(1);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc'); 
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [selectedPessoa, setSelectedPessoa] = useState<BirthdayPerson | null>(null);
  const [categoriasMap, setCategoriasMap] = useState<Record<string, string>>({});
  const itemsPerPage = 7;

  // Carrega mapa uid -> nome das categorias para o modal
  useEffect(() => {
    if (!company?.uid) return;
    const fetchCategorias = async () => {
      const { data } = await supabaseClient
        .from('gbp_categorias')
        .select('uid, nome')
        .eq('empresa_uid', company.uid);
      if (data) {
        setCategoriasMap(
          data.reduce((acc, cat) => {
            if (cat.uid) acc[cat.uid] = cat.nome || cat.uid;
            return acc;
          }, {} as Record<string, string>)
        );
      }
    };
    fetchCategorias();
  }, [company?.uid]);

  // Generate year options (from 2022 to current year)
  const currentYear = new Date().getFullYear();
  const startYear = 2022;
  const yearOptions = [];
  for (let year = currentYear; year >= startYear; year--) {
    yearOptions.push(year);
  } // 2026, 2025, 2024, 2023, 2022
  
  // Extract year from periodoSelecionado if it's a year format
  const getYearFromPeriodo = () => {
    if (periodoSelecionado.startsWith('ano_')) {
      return periodoSelecionado.replace('ano_', '');
    }
    return currentYear.toString();
  };
  
  // Se não for admin, força o período para 'dia'
  useEffect(() => {
    if (!isAdmin && periodoSelecionado !== 'dia') {
      onPeriodoChange('dia');
    }
  }, [isAdmin, periodoSelecionado, onPeriodoChange]);

  // Normaliza status_whatsapp para um dos 4 status oficiais
  const getStatusWA = (status: string | null): 'lida' | 'entregue' | 'enviada' | 'pendente' | 'nao_enviado' => {
    const s = (status || '').toLowerCase().trim();
    if (s === 'lida' || s === 'read') return 'lida';
    if (s === 'entregue' || s === 'delivered') return 'entregue';
    if (s === 'enviada' || s === 'sent' || s === 'server_ack' || s === 'device_ack') return 'enviada';
    if (s === 'pendente' || s === 'pending') return 'pendente';
    return 'nao_enviado';
  };

  const STATUS_WA_CONFIG = {
    lida: {
      label: 'Lida',
      badge: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
      dot: 'bg-green-500',
      row: 'bg-green-50 dark:bg-green-900/20 hover:bg-green-100 dark:hover:bg-green-900/30',
      text: 'text-green-700 dark:text-green-400',
      stat: 'bg-green-500',
      rank: 4,
      border: 'border-green-400 dark:border-green-500',
      bgSoft: 'bg-green-50 dark:bg-green-900/20',
    },
    entregue: {
      label: 'Entregue',
      badge: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
      dot: 'bg-purple-500',
      row: 'bg-purple-50 dark:bg-purple-900/20 hover:bg-purple-100 dark:hover:bg-purple-900/30',
      text: 'text-purple-700 dark:text-purple-400',
      stat: 'bg-purple-500',
      rank: 3,
      border: 'border-purple-400 dark:border-purple-500',
      bgSoft: 'bg-purple-50 dark:bg-purple-900/20',
    },
    enviada: {
      label: 'Enviada',
      badge: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
      dot: 'bg-orange-500',
      row: 'bg-orange-50 dark:bg-orange-900/20 hover:bg-orange-100 dark:hover:bg-orange-900/30',
      text: 'text-orange-700 dark:text-orange-400',
      stat: 'bg-orange-500',
      rank: 2,
      border: 'border-orange-400 dark:border-orange-500',
      bgSoft: 'bg-orange-50 dark:bg-orange-900/20',
    },
    pendente: {
      label: 'Pendente',
      badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
      dot: 'bg-amber-500',
      row: 'bg-amber-50 dark:bg-amber-900/20 hover:bg-amber-100 dark:hover:bg-amber-900/30',
      text: 'text-amber-700 dark:text-amber-400',
      stat: 'bg-amber-500',
      rank: 1,
      border: 'border-amber-400 dark:border-amber-500',
      bgSoft: 'bg-amber-50 dark:bg-amber-900/20',
    },
    nao_enviado: {
      label: 'Não enviado',
      badge: 'bg-red-200 text-red-800 dark:bg-red-900/50 dark:text-red-200',
      dot: 'bg-red-600',
      row: 'bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/40',
      text: 'text-red-800 dark:text-red-300',
      stat: 'bg-red-600',
      rank: 0,
      border: 'border-red-400 dark:border-red-500',
      bgSoft: 'bg-red-50 dark:bg-red-900/20',
    },
  } as const;

  // Ordenar aniversariantes por status_whatsapp (lida > entregue > enviada > não enviado)
  const sortedAniversariantes = [...aniversariantes].sort((a, b) => {
    const rankA = STATUS_WA_CONFIG[getStatusWA(a.status_whatsapp)].rank;
    const rankB = STATUS_WA_CONFIG[getStatusWA(b.status_whatsapp)].rank;
    return sortOrder === 'asc' ? rankA - rankB : rankB - rankA; 
  });

  // Função para exportar aniversariantes para Excel
  const handleExportExcel = async () => {
    if (!aniversariantes.length) return;

    try {
      // Buscar todas as categorias para mapear UID -> nome
      const categoriaUids = [...new Set(aniversariantes.map(a => a.categoria).filter(Boolean))];
      let categoriaMap: Record<string, string> = {};
      
      if (categoriaUids.length > 0) {
        const { data: categorias } = await supabaseClient
          .from('gbp_categorias')
          .select('uid, nome')
          .in('uid', categoriaUids);
        
        categoriaMap = (categorias || []).reduce((acc, cat) => {
          if (cat.uid) acc[cat.uid] = cat.nome || cat.uid;
          return acc;
        }, {} as Record<string, string>);
      }

      const periodoLabels = {
        dia: 'Hoje',
        ultimos7dias: 'Ultimos_7_Dias',
        mes: 'Este_Mes',
        ano: 'Este_Ano'
      };
      let periodoLabel;
      if (periodoSelecionado.startsWith('ano_')) {
        periodoLabel = `Ano_${getYearFromPeriodo()}`;
      } else {
        periodoLabel = periodoLabels[periodoSelecionado as keyof typeof periodoLabels] || periodoSelecionado;
      }
      const today = new Date();
      const fileName = `aniversariantes_${periodoLabel}_${today.getFullYear()}_${today.getMonth() + 1}_${today.getDate()}.xlsx`;

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(`Aniversariantes ${periodoLabel}`);

      sheet.columns = [
        { header: 'Nome', key: 'nome', width: 35 },
        { header: 'WhatsApp', key: 'whatsapp', width: 16 },
        { header: 'Data de Nascimento', key: 'nascimento', width: 18 },
        { header: 'Idade', key: 'idade', width: 8 },
        { header: 'Cidade', key: 'cidade', width: 20 },
        { header: 'Bairro', key: 'bairro', width: 20 },
        { header: 'Status WhatsApp', key: 'status_whatsapp', width: 15 },
        { header: 'Data Enviada', key: 'data_enviada', width: 18 },
        { header: 'Data Entregue', key: 'data_entregue', width: 18 },
        { header: 'Data Lida', key: 'data_lida', width: 18 },
        { header: 'Categoria', key: 'categoria', width: 15 }
      ];

      sortedAniversariantes.forEach(pessoa => {
        const idade = calcularIdade(pessoa.nascimento);
        const nascimentoFormatado = pessoa.nascimento ? new Date(pessoa.nascimento + 'T12:00:00Z').toLocaleDateString('pt-BR') : '-';
        const categoriaNome = pessoa.categoria ? categoriaMap[pessoa.categoria] || pessoa.categoria : '-';
        
        sheet.addRow({
          nome: pessoa.eleitor_nome || '',
          whatsapp: pessoa.eleitor_whatsapp || '',
          nascimento: nascimentoFormatado,
          idade: idade !== null ? idade : '-',
          cidade: pessoa.eleitor_cidade || '',
          bairro: pessoa.eleitor_bairro || '',
          status_whatsapp: STATUS_WA_CONFIG[getStatusWA(pessoa.status_whatsapp)].label,
          data_enviada: formatDateTime(pessoa.data_enviada) || '-',
          data_entregue: formatDateTime(pessoa.data_entregue) || '-',
          data_lida: formatDateTime(pessoa.data_lida) || '-',
          categoria: categoriaNome
        });
      });

      // Estilo para o cabeçalho
      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true };
      headerRow.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE6F0FF' }
      };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Erro ao exportar aniversariantes Excel:', error);
      alert('Erro ao gerar o arquivo Excel');
    }
  };

  // Filtrar por status_whatsapp quando um filtro específico estiver ativo
  const filteredAniversariantes = statusFilter === 'todos'
    ? sortedAniversariantes
    : sortedAniversariantes.filter(p => getStatusWA(p.status_whatsapp) === statusFilter);

  // Resetar página ao trocar filtro
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter]);

  const totalPages = Math.ceil(filteredAniversariantes.length / itemsPerPage);
  
  // Calcular totais e porcentagens por status_whatsapp
  const totais = sortedAniversariantes.reduce((acc, pessoa) => {
    acc[getStatusWA(pessoa.status_whatsapp)]++;
    return acc;
  }, { lida: 0, entregue: 0, enviada: 0, pendente: 0, nao_enviado: 0 });

  const formatDate = (dateString: string | null | undefined) => {
    if (!dateString) return 'Data inválida';
    try {
      // Criar a data usando UTC para evitar ajustes de timezone
      const date = new Date(dateString + 'T12:00:00Z');

      // Extrair os componentes da data diretamente
      const dia = date.getUTCDate().toString().padStart(2, '0');
      const mes = (date.getUTCMonth() + 1).toString().padStart(2, '0');
      const ano = date.getUTCFullYear();

      return `${dia}/${mes}/${ano}`;
    } catch {
      return 'Data inválida';
    }
  };

  const calcularIdade = (nascimento: string | null | undefined): number | null => {
    if (!nascimento) return null;
    try {
      const hoje = new Date();
      const date = new Date(nascimento + 'T12:00:00Z');
      let idade = hoje.getFullYear() - date.getUTCFullYear();
      const mesAtual = hoje.getMonth();
      const diaAtual = hoje.getDate();
      const mesNasc = date.getUTCMonth();
      const diaNasc = date.getUTCDate();
      // Ajusta se o aniversário ainda não ocorreu este ano
      if (mesAtual < mesNasc || (mesAtual === mesNasc && diaAtual < diaNasc)) {
        idade--;
      }
      return idade;
    } catch {
      return null;
    }
  };

  const formatDateTime = (dateString: string | null | undefined) => {
    if (!dateString) return null;
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return null;
      return date.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return null;
    }
  };

  const formatNome = (nomeCompleto: string) => {
    const partes = nomeCompleto.split(' ');
    if (partes.length >= 2) {
      return `${partes[0]} ${partes[partes.length - 1]}`;
    }
    return nomeCompleto;
  };

  const formatWhatsAppLink = (phone: string | null): string | undefined => {
    if (!phone) return undefined;
    // Remove caracteres não numéricos
    const cleanPhone = phone.replace(/\D/g, '');
    // Adiciona o código do país se não existir
    const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`;
    return `https://wa.me/${fullPhone}`;
  };

  const paginatedData = filteredAniversariantes.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="space-y-4 pb-2">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md border-l-4 border-l-pink-400">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between p-4 gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-pink-500 flex-shrink-0" />
              <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 truncate">
                Aniversariantes
                <span className="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400">
                  ({aniversariantes.length})
                </span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-shrink-0">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-7 px-2 text-xs font-medium border border-gray-200 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer outline-none flex-1 sm:flex-none min-w-0"
              title="Filtrar por status"
            >
              <option value="todos">Todos os status</option>
              <option value="lida">Lida</option>
              <option value="entregue">Entregue</option>
              <option value="enviada">Enviada</option>
              <option value="pendente">Pendente</option>
              <option value="nao_enviado">Não enviado</option>
            </select>
            {isAdmin && (
              <select
                value={periodoSelecionado}
                onChange={(e) => onPeriodoChange(e.target.value)}
                className="h-7 px-2 text-xs font-medium border border-gray-200 dark:border-gray-700 rounded-md bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 cursor-pointer outline-none flex-1 sm:flex-none min-w-0"
                title="Filtrar por período"
              >
                <option value="dia">Hoje</option>
                <option value="ultimos7dias">7 dias</option>
                <option value="mes">Mês</option>
                {yearOptions.map(year => (
                  <option key={year} value={`ano_${year}`}>Ano {year}</option>
                ))}
              </select>
            )}
            {isAdmin && (
              <button
                onClick={handleExportExcel}
                disabled={!aniversariantes.length}
                className="flex items-center justify-center h-7 w-7 bg-green-600 hover:bg-green-700 text-white rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex-shrink-0"
                title="Exportar Excel"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-2 border-t border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700">
          <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-x-4 gap-y-1.5 sm:gap-x-6">
            {(['lida', 'entregue', 'enviada', 'pendente', 'nao_enviado'] as const).map((key) => {
              const cfg = STATUS_WA_CONFIG[key];
              return (
                <div key={key} className="flex items-center gap-1.5 text-xs leading-tight min-w-0">
                  <div className={`w-2 h-2 rounded-full ${cfg.stat} flex-shrink-0`}></div>
                  <span className="text-gray-500 dark:text-gray-400 truncate">{cfg.label}</span>
                  <span className="font-semibold text-gray-800 dark:text-gray-200 whitespace-nowrap">
                    {totais[key]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center h-48">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
          </div>
        ) : aniversariantes.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <Gift className="w-12 h-12 mx-auto mb-3 text-gray-400" />
            <p>Nenhum aniversariante {periodoSelecionado === 'dia' ? 'hoje' :
              periodoSelecionado === 'ultimos7dias' ? 'nos últimos 7 dias' :
              periodoSelecionado === 'mes' ? 'este mês' : 
              periodoSelecionado.startsWith('ano_') ? `em ${getYearFromPeriodo()}` : 'este ano'}</p>
          </div>
        ) : (
          <>
            <div 
              ref={(el) => {
                if (el) {
                  el.style.cssText = 'overflow-x: scroll; overflow-y: visible; -webkit-overflow-scrolling: touch; width: 100%; position: relative;';
                  
                  // Touch event handlers for mobile scroll
                  let startX = 0;
                  let startY = 0;
                  let scrollLeft = 0;
                  let isHorizontalScroll = false;
                  
                  el.addEventListener('touchstart', (e) => {
                    startX = e.touches[0].pageX - el.offsetLeft;
                    startY = e.touches[0].pageY;
                    scrollLeft = el.scrollLeft;
                    isHorizontalScroll = false;
                  });
                  
                  el.addEventListener('touchmove', (e) => {
                    const x = e.touches[0].pageX - el.offsetLeft;
                    const y = e.touches[0].pageY;
                    const deltaX = Math.abs(x - startX);
                    const deltaY = Math.abs(y - startY);
                    
                    if (!isHorizontalScroll && deltaX < 10 && deltaY < 10) {
                      return;
                    }
                    
                    if (!isHorizontalScroll) {
                      isHorizontalScroll = deltaX > deltaY;
                    }
                    
                    if (isHorizontalScroll) {
                      if (e.cancelable) e.preventDefault();
                      const walk = (x - startX) * 2;
                      el.scrollLeft = scrollLeft - walk;
                    }
                  }, { passive: false });115
                }
              }}
            >
              <table style={{ minWidth: '700px', width: '100%', borderCollapse: 'collapse', userSelect: 'none' }}>
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-700 border-b border-gray-200 dark:border-gray-600">
                    <th className="px-4 py-3 text-center text-sm font-medium text-gray-500 dark:text-gray-300 w-12"></th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-500 dark:text-gray-300">Nome</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-500 dark:text-gray-300">WhatsApp</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-gray-500 dark:text-gray-300">
                      <span className="hidden sm:inline">Nascimento</span>
                      <span className="sm:hidden">Data</span>
                    </th>
                    <th 
                      className="px-4 py-3 text-left text-sm font-medium text-gray-500 dark:text-gray-300 cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none"
                      onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                      title="Clique para ordenar"
                    >
                      <div className="flex items-center gap-1">
                        <span>Status</span>
                        <ChevronUp 
                          className={`w-4 h-4 transition-transform ${
                            sortOrder === 'desc' ? '' : 'transform rotate-180'
                          }`}
                        />
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {paginatedData.map((pessoa) => {
                    const statusKey = getStatusWA(pessoa.status_whatsapp);
                    const cfg = STATUS_WA_CONFIG[statusKey];
                    return (
                    <tr 
                      key={pessoa.uid}
                      className={`${cfg.row} transition-colors`}
                    >
                      <td className="px-4 py-3 text-sm dark:text-gray-300 text-center">
                        <button
                          onClick={() => setSelectedPessoa(pessoa)}
                          className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                          title="Ver detalhes"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                      <td className="px-4 py-3 text-sm font-medium dark:text-gray-200">
                        <Link
                          to={`/app/pessoas/${pessoa.eleitor_uid}`}
                          className="truncate max-w-[150px] sm:max-w-none hover:underline"
                        >
                          {formatNome(pessoa.eleitor_nome)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-sm dark:text-gray-300">
                        {pessoa.eleitor_whatsapp ? (
                          <a
                            href={formatWhatsAppLink(pessoa.eleitor_whatsapp)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {pessoa.eleitor_whatsapp}
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm whitespace-nowrap dark:text-gray-300">
                        <div className="flex items-center gap-1.5">
                          <span>{formatDate(pessoa.nascimento)}</span>
                          {(() => {
                            const idade = calcularIdade(pessoa.nascimento);
                            if (idade !== null) {
                              return (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300">
                                  {idade} anos
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm dark:text-gray-300">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${cfg.badge}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`}></span>
                          {cfg.label}
                        </span>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-start px-4 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 gap-1">
                {/* Previous button */}
                <button
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={currentPage === 1}
                  className={`w-7 h-7 flex items-center justify-center rounded-md border transition-colors ${
                    currentPage === 1
                      ? 'bg-gray-100 dark:bg-gray-700 border-gray-200 dark:border-gray-600 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                      : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
                  }`}
                  title="Anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                
                {/* Page numbers with ellipsis */}
                <div className="flex items-center gap-0.5 mx-1">
                  {(() => {
                    const pages = [];
                    const showEllipsis = totalPages > 7;
                    
                    if (!showEllipsis) {
                      // Show all pages if 7 or fewer
                      for (let i = 1; i <= totalPages; i++) {
                        pages.push(i);
                      }
                    } else {
                      // Smart pagination with ellipsis
                      if (currentPage <= 4) {
                        // Show 1,2,3,4,5,...,last
                        for (let i = 1; i <= 5; i++) {
                          pages.push(i);
                        }
                        pages.push('...');
                        pages.push(totalPages);
                      } else if (currentPage >= totalPages - 3) {
                        // Show 1,...,last-4,last-3,last-2,last-1,last
                        pages.push(1);
                        pages.push('...');
                        for (let i = totalPages - 4; i <= totalPages; i++) {
                          pages.push(i);
                        }
                      } else {
                        // Show 1,...,current-1,current,current+1,...,last
                        pages.push(1);
                        pages.push('...');
                        for (let i = currentPage - 1; i <= currentPage + 1; i++) {
                          pages.push(i);
                        }
                        pages.push('...');
                        pages.push(totalPages);
                      }
                    }
                    
                    return pages.map((page, index) => (
                      page === '...' ? (
                        <span key={`ellipsis-${index}`} className="px-1.5 text-gray-400 dark:text-gray-500 text-xs">
                          ...
                        </span>
                      ) : (
                        <button
                          key={page}
                          onClick={() => setCurrentPage(page as number)}
                          className={`w-7 h-7 flex items-center justify-center text-xs font-medium border transition-colors ${
                            currentPage === page
                              ? 'bg-blue-500 dark:bg-blue-600 border-blue-500 dark:border-blue-600 text-white'
                              : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 hover:border-blue-300 dark:hover:border-blue-600 hover:text-blue-600 dark:hover:text-blue-400'
                          }`}
                        >
                          {page}
                        </button>
                      )
                    ));
                  })()}
                </div>
                
                {/* Next button */}
                <button
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className={`w-7 h-7 flex items-center justify-center rounded-md border transition-colors ${
                    currentPage === totalPages
                      ? 'bg-gray-100 dark:bg-gray-700 border-gray-200 dark:border-gray-600 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                      : 'bg-white dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-600 hover:border-gray-400 dark:hover:border-gray-500'
                  }`}
                  title="Próxima"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Modal de Detalhes */}
      {selectedPessoa && (() => {
        const cfg = STATUS_WA_CONFIG[getStatusWA(selectedPessoa.status_whatsapp)];
        const idade = calcularIdade(selectedPessoa.nascimento);
        const localidade = [selectedPessoa.eleitor_bairro, selectedPessoa.eleitor_cidade, selectedPessoa.eleitor_uf]
          .filter(Boolean).join(' - ');
        return (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onClick={() => setSelectedPessoa(null)}
          >
            <div 
              className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-lg w-full max-h-[85vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
                <div className="flex items-center gap-2 min-w-0">
                  <Eye className="w-5 h-5 text-blue-500 flex-shrink-0" />
                  <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                    {selectedPessoa.eleitor_nome}
                  </h3>
                </div>
                <button
                  onClick={() => setSelectedPessoa(null)}
                  className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors flex-shrink-0"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex-1 space-y-4">
                {/* Status e datas do WhatsApp */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">Entrega da Mensagem</h4>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ${cfg.badge}`}>
                      <span className={`w-2 h-2 rounded-full ${cfg.dot}`}></span>
                      {cfg.label}
                    </span>
                  </div>
                  {getStatusWA(selectedPessoa.status_whatsapp) === 'pendente' && selectedPessoa.lote != null && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5 mt-2">
                      <Clock className="w-3.5 h-3.5 flex-shrink-0" />
                      Aguardando lote #{selectedPessoa.lote} para envio
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { label: 'Enviada', value: selectedPessoa.data_enviada, key: 'enviada' as const },
                      { label: 'Entregue', value: selectedPessoa.data_entregue, key: 'entregue' as const },
                      { label: 'Lida', value: selectedPessoa.data_lida, key: 'lida' as const },
                    ].map((item) => {
                      const isCurrentStage = STATUS_WA_CONFIG[getStatusWA(selectedPessoa.status_whatsapp)].rank === STATUS_WA_CONFIG[item.key].rank;
                      const stageCfg = STATUS_WA_CONFIG[item.key];
                      return (
                        <div key={item.label} className={`rounded-lg p-2.5 border ${isCurrentStage ? `border-2 ${stageCfg.border} ${stageCfg.bgSoft}` : 'bg-gray-50 dark:bg-gray-700/50 border-transparent'}`}>
                          <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1">
                            <span className={`w-1.5 h-1.5 rounded-full ${stageCfg.dot}`}></span>
                            {item.label}
                          </p>
                          <p className="text-sm font-medium text-gray-800 dark:text-gray-200 mt-0.5">
                            {item.value ? formatDateTime(item.value) : '—'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Comentário */}
                {selectedPessoa.mensagem_comentario && (
                  <div>
                    <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Comentário</h4>
                    <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap break-words bg-gray-50 dark:bg-gray-700/50 rounded-lg p-3">
                      {selectedPessoa.mensagem_comentario}
                    </p>
                  </div>
                )}

                {/* Dados complementares */}
                <div>
                  <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Informações</h4>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    {[
                      { label: 'Nascimento', value: selectedPessoa.nascimento ? `${formatDate(selectedPessoa.nascimento)}${idade !== null ? ` (${idade} anos)` : ''}` : null },
                      { label: 'Localidade', value: localidade || null },
                      { label: 'Categoria', value: selectedPessoa.categoria ? (categoriasMap[selectedPessoa.categoria] || selectedPessoa.categoria) : null },
                      { label: 'Indicado por', value: selectedPessoa.indicado },
                      { label: 'Responsável', value: selectedPessoa.responsavel },
                      { label: 'Tipo de mensagem', value: selectedPessoa.mensagem_tipo },
                      { label: 'Mensagem perdida', value: selectedPessoa.mensagem_perdida },
                      { label: 'Lote', value: selectedPessoa.lote != null ? `#${selectedPessoa.lote}` : null },
                    ].filter(item => item.value).map((item) => (
                      <div key={item.label} className="flex flex-col">
                        <dt className="text-xs text-gray-500 dark:text-gray-400">{item.label}</dt>
                        <dd className="text-gray-800 dark:text-gray-200 break-words">{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
