import React, { useState, useRef, useEffect, Fragment, useCallback, FC } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { 
  ArrowLeft, User, Phone, MapPin, Vote, Calendar, Mail, Edit, MessageCircle, 
  Pencil, Printer, Users, PlusSquare, Trash2, AlertTriangle, Tag, Save, X,
  ChevronDown, FileText, UserCircle, Calendar as CalendarIcon, Users2, UserRound,
  Paperclip, Upload, Camera, SwitchCamera, Plus, Send, Check, MoreVertical
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCompanyStore } from '../../store/useCompanyStore';
import { supabaseClient } from '../../lib/supabase';
import { Menu, Transition, Dialog } from '@headlessui/react';
import { CheckCircle, Clock, Hourglass, XCircle } from 'lucide-react';
import { toast } from "../../components/ui/use-toast";
import { DocumentosAnexados } from './components/DocumentosAnexados';
import PrintPessoa from './PrintPessoa';
import { NestedCategoryDropdown } from '../../components/NestedCategoryDropdown';
import { useAuth } from '../../providers/AuthProvider';
import { categoryService } from '../../services/categories';

interface Eleitor {
  uid: string;
  nome: string;
  cpf: string;
  nascimento: string;
  genero: string;
  nome_mae: string;
  whatsapp: string;
  telefone: string;
  titulo: string;
  zona: string;
  secao: string;
  cep: string;
  logradouro: string;
  cidade: string;
  bairro: string;
  numero: string;
  complemento: string;
  uf: string;
  empresa_uid: string;
  created_at: string;
  indicado_uid?: string;
  categoria_uid: string;
  usuario_uid: string;
  responsavel: string;
  ax_rg_cnh: string | null;
  ax_cpf: string | null;
  ax_cert_nascimento: string | null;
  ax_titulo: string | null;
  ax_comp_residencia: string | null;
  ax_foto_3x4: string | null;
  gbp_indicado?: Indicado;
  gbp_categorias: {
    uid: string;
    nome: string;
  } | null;
  numero_sus?: string;
  instagram?: string;
  numero_do_sus?: string;
  quantidade_adultos_residencia?: string | number;
  responsavel_pelo_eleitor?: string;
  confiabilidade_do_voto?: string;
  colegio_eleitoral?: string;
  foto_url?: string | null;
}

interface Indicado {
  uid: string;
  nome: string;
}

interface Atendimento {
  uid: string;
  eleitor_uid: string;
  empresa_uid: string;
  categoria_uid: string;
  descricao: string;
  data_atendimento: string;
  status: string;
  responsavel_uid: string;
  numero: number;
  created_at: string;
  gbp_categorias: {
    uid: string;
    nome: string;
  } | null;
  responsavel: {
    uid: string;
    nome: string;
  } | null;
  indicado: {
    uid: string;
    nome: string;
  } | null;
  observacoes: Array<{
    uid: string;
    observacao: string;
    created_at: string;
    responsavel: string;
    responsavel_nome?: string;
  }>;
  anexos?: any[];
}

type StatusType = 'Pendente' | 'Em Andamento' | 'Concluído' | 'Cancelado';

interface StatusConfig {
  label: string;
  color: string;
  icon: React.ReactNode;
}

// "Josuel Mendes Queiroz" → "Josuel Queiroz"
const nomeCurto = (nome?: string | null) => {
  const partes = (nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'Sistema';
  return partes.length === 1 ? partes[0] : `${partes[0]} ${partes[partes.length - 1]}`;
};

const statusConfigs: Record<StatusType, StatusConfig> = {
  'Pendente': {
    label: 'Pendente',
    color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    icon: <Clock className="w-4 h-4" />
  },
  'Em Andamento': {
    label: 'Em Andamento',
    color: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
    icon: <Hourglass className="w-4 h-4" />
  },
  'Concluído': {
    label: 'Concluído',
    color: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    icon: <CheckCircle className="w-4 h-4" />
  },
  'Cancelado': {
    label: 'Cancelado',
    color: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
    icon: <XCircle className="w-4 h-4" />
  }
};

type QueryKey = ['eleitor', string] | ['atendimentos', string] | ['eleitores'];

interface ModalState {
  personalOpen: boolean;
  contactOpen: boolean;
  titleOpen: boolean;
  addressOpen: boolean;
  deleteOpen: boolean;
}

interface Categoria {
  uid: string;
  nome: string;
}

export const PessoaDetalhes: FC = () => {
  // 1. Hooks básicos
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const company = useCompanyStore((state) => state.company);
  const { user } = useAuth();
  const contentRef = useRef<HTMLDivElement>(null);

  // 2. Estados
  const [atendimentoToDelete, setAtendimentoToDelete] = useState<Atendimento | null>(null);
  const [modalState, setModalState] = useState<ModalState>({
    personalOpen: false,
    contactOpen: false,
    titleOpen: false,
    addressOpen: false,
    deleteOpen: false
  });
  const [editingAtendimento, setEditingAtendimento] = useState<Atendimento | null>(null);
  const [descricaoTemp, setDescricaoTemp] = useState('');
  const [formData, setFormData] = useState({
    nome: '',
    cpf: '',
    nascimento: '',
    genero: '',
    nome_mae: '',
    whatsapp: '',
    telefone: '',
    titulo: '',
    zona: '',
    secao: '',
    cep: '',
    logradouro: '',
    cidade: '',
    bairro: '',
    numero: '',
    complemento: '',
    uf: '',
    instagram: '',
    numero_do_sus: '',
    quantidade_adultos_residencia: '',
    responsavel_pelo_eleitor: '',
    confiabilidade_do_voto: '',
    colegio_eleitoral: ''
  });
  const [atendimentos, setAtendimentos] = useState<Atendimento[]>([]);
  const [expandedObservations, setExpandedObservations] = useState<{ [key: string]: boolean }>({});
  const [expandedAnexos, setExpandedAnexos] = useState<{ [key: string]: boolean }>({});
  const [uploadingAnexo, setUploadingAnexo] = useState<{ [key: string]: boolean }>({});
  const [deleteAnexoModalOpen, setDeleteAnexoModalOpen] = useState(false);
  const [anexoToDelete, setAnexoToDelete] = useState<{ atendimentoUid: string; anexo: any; index: number } | null>(null);
  const [novaObservacao, setNovaObservacao] = useState<{ [key: string]: string }>({});
  const [obsComposerOpen, setObsComposerOpen] = useState<{ [key: string]: boolean }>({});
  const [savingObservacao, setSavingObservacao] = useState<{ [key: string]: boolean }>({});
  const [editingObservacaoUid, setEditingObservacaoUid] = useState<string | null>(null);
  const [observacaoEditTemp, setObservacaoEditTemp] = useState('');
  const [observacaoToDelete, setObservacaoToDelete] = useState<{ atendimentoUid: string; observacaoUid: string; texto: string } | null>(null);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfOptions, setPdfOptions] = useState({ incluirAtendimentos: true, incluirDemandas: true });
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [indicados, setIndicados] = useState<Indicado[]>([]);
  const [editandoCategoria, setEditandoCategoria] = useState(false);
  const [editandoIndicado, setEditandoIndicado] = useState(false);
  const [editandoCamposAdicionais, setEditandoCamposAdicionais] = useState(false);
  const [oficios, setOficios] = useState<Array<{
    uid: string;
    titulo: string;
    descricao: string;
    data_solicitacao: string;
    descricao_do_problema: string | null;
    status_solicitacao: string | null;
    tipo_de_demanda: string | null;
    responsavel_nome: string | null;
    created_at: string;
    numero_oficio: string | null;
    status: string | null;
    url_oficio_protocolado: string | null;
    fotos_do_problema: string[] | null;
  }>>([]);
  const [loadingOficios, setLoadingOficios] = useState(false);
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [showFotoModal, setShowFotoModal] = useState(false);
  const fotoInputRef = useRef<HTMLInputElement>(null);
  const [showFotoOptions, setShowFotoOptions] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // 3. Extrair uid da URL
  const extractedUid = window.location.pathname.match(/\/(?:pessoas|eleitores)\/([^/]+)/)?.[1];
  const effectiveUid = id || extractedUid;

  // 4. Função para carregar ofícios (demandas de rua) do eleitor
  // Vínculo: eleitor.cpf -> gbp_requerentes_demanda_rua.cpf -> gbp_demandas_ruas.requerente_uid
  // Sempre filtrado por empresa_uid (mesma empresa do eleitor)
  const carregarOficios = useCallback(async (cpfEleitor?: string) => {
    const cpf = (cpfEleitor || '').replace(/\D/g, '');
    if (!cpf || !company?.uid) {
      setOficios([]);
      return;
    }

    try {
      setLoadingOficios(true);

      // 1) Requerente pelo CPF (aceita CPF com ou sem máscara) na mesma empresa
      const cpfMascarado = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
      const { data: requerentes, error: reqError } = await supabaseClient
        .from('gbp_requerentes_demanda_rua')
        .select('uid, nome')
        .eq('empresa_uid', company.uid)
        .in('cpf', [cpf, cpfMascarado]);

      if (reqError) throw reqError;

      if (!requerentes || requerentes.length === 0) {
        setOficios([]);
        return;
      }

      // 2) Demandas de rua do requerente, da mesma empresa e não excluídas
      const { data, error } = await supabaseClient
        .from('gbp_demandas_ruas')
        .select('uid, numero_protocolo, tipo_de_demanda, descricao_do_problema, status, criado_em, documento_protocolado, link_da_demanda, fotos_do_problema')
        .eq('empresa_uid', company.uid)
        .eq('excluido', false)
        .in('requerente_uid', requerentes.map((r) => r.uid))
        .order('criado_em', { ascending: false });

      if (error) throw error;

      const statusLabel: Record<string, string> = {
        recebido: 'Recebido',
        feito_oficio: 'Feito Ofício',
        protocolado: 'Protocolado',
        aguardando: 'Aguardando',
        concluido: 'Concluído',
        cancelado: 'Cancelado'
      };

      // Mapeia para o shape já usado pela lista, impressão e PDF
      setOficios((data || []).map((d: any) => ({
        uid: d.uid,
        titulo: d.tipo_de_demanda || '',
        descricao: d.descricao_do_problema || '',
        data_solicitacao: d.criado_em,
        descricao_do_problema: null,
        status_solicitacao: null,
        tipo_de_demanda: d.tipo_de_demanda,
        responsavel_nome: requerentes.length === 1 ? null : (requerentes.find(r => r.uid === d.requerente_uid)?.nome || null),
        created_at: d.criado_em,
        numero_oficio: d.numero_protocolo ? `Nº ${d.numero_protocolo}` : null,
        status: statusLabel[d.status] || d.status,
        url_oficio_protocolado: d.documento_protocolado || d.link_da_demanda || null,
        fotos_do_problema: Array.isArray(d.fotos_do_problema) ? d.fotos_do_problema : null
      })));
    } catch (error) {
      console.error('Erro ao carregar ofícios:', error);
      toast({
        variant: 'destructive',
        title: 'Erro',
        description: 'Não foi possível carregar os ofícios desta pessoa.',
      });
    } finally {
      setLoadingOficios(false);
    }
  }, [company?.uid]);

  // Função para fazer upload/troca da foto de perfil
  const uploadFoto = async (file: File) => {
    if (!file || !effectiveUid || !company?.uid) return;

    // Validar tamanho (máximo 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'Arquivo muito grande',
        description: 'A foto deve ter no máximo 5MB',
      });
      return;
    }

    // Validar tipo
    if (!file.type.startsWith('image/')) {
      toast({
        variant: 'destructive',
        title: 'Tipo inválido',
        description: 'Selecione apenas arquivos de imagem',
      });
      return;
    }

    try {
      setUploadingFoto(true);

      // Buscar o bucket de storage da empresa
      const { data: empresaData } = await supabaseClient
        .from('gbp_empresas')
        .select('storage')
        .eq('uid', company.uid)
        .single();

      const bucketName = empresaData?.storage?.toLowerCase() || 'fotos-perfil';
      const fileName = `${Date.now()}_${file.name}`;
      const filePath = `pessoas/${fileName}`;

      const { error: uploadError } = await supabaseClient.storage
        .from(bucketName)
        .upload(filePath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabaseClient.storage
        .from(bucketName)
        .getPublicUrl(filePath);

      // Atualizar foto_url no banco
      const { error: updateError } = await supabaseClient
        .from('gbp_eleitores')
        .update({ foto_url: publicUrl })
        .eq('uid', effectiveUid)
        .eq('empresa_uid', company.uid);

      if (updateError) throw updateError;

      // Recarregar dados
      await queryClient.invalidateQueries({ queryKey: ['eleitor', effectiveUid, company.uid] });

      toast({
        title: 'Foto atualizada!',
        description: 'A foto de perfil foi atualizada com sucesso.',
      });
    } catch (error: any) {
      console.error('Erro ao atualizar foto:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar foto',
        description: error?.message || 'Não foi possível atualizar a foto.',
      });
    } finally {
      setUploadingFoto(false);
    }
  };

  // Handler do input de arquivo (galeria)
  const handleFotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Limpar o input para permitir selecionar o mesmo arquivo novamente
    if (fotoInputRef.current) fotoInputRef.current.value = '';
    if (file) {
      await uploadFoto(file);
    }
  };

  // Funções da câmera
  const startCameraStream = async (mode: 'user' | 'environment') => {
    // Encerra stream anterior, se houver
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: mode, width: { ideal: 640 }, height: { ideal: 640 } },
      audio: false,
    });
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
  };

  const openCamera = async () => {
    setShowFotoOptions(false);
    try {
      setShowCameraModal(true);
      // Aguarda o modal renderizar para anexar o stream ao vídeo
      setTimeout(async () => {
        try {
          await startCameraStream(facingMode);
        } catch (err) {
          console.error('Erro ao acessar a câmera:', err);
          setShowCameraModal(false);
          toast({
            variant: 'destructive',
            title: 'Câmera indisponível',
            description: 'Não foi possível acessar a câmera. Verifique as permissões do navegador.',
          });
        }
      }, 100);
    } catch (err) {
      console.error('Erro ao abrir a câmera:', err);
    }
  };

  const toggleCamera = async () => {
    const newMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(newMode);
    try {
      await startCameraStream(newMode);
    } catch (err) {
      console.error('Erro ao alternar câmera:', err);
      toast({
        variant: 'destructive',
        title: 'Erro ao alternar câmera',
        description: 'Este dispositivo pode não ter outra câmera disponível.',
      });
      // Tenta voltar para o modo anterior
      setFacingMode(facingMode);
      try {
        await startCameraStream(facingMode);
      } catch { /* ignora */ }
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setShowCameraModal(false);
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(async (blob) => {
      closeCamera();
      if (blob) {
        const file = new File([blob], `foto_${Date.now()}.jpg`, { type: 'image/jpeg' });
        await uploadFoto(file);
      }
    }, 'image/jpeg', 0.9);
  };

  // Encerra a câmera ao desmontar o componente
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Função para remover a foto de perfil
  const removerFoto = async () => {
    if (!effectiveUid || !company?.uid) return;
    try {
      setUploadingFoto(true);
      const { error: updateError } = await supabaseClient
        .from('gbp_eleitores')
        .update({ foto_url: null })
        .eq('uid', effectiveUid)
        .eq('empresa_uid', company.uid);

      if (updateError) throw updateError;

      await queryClient.invalidateQueries({ queryKey: ['eleitor', effectiveUid, company.uid] });
      setShowFotoModal(false);

      toast({
        title: 'Foto removida',
        description: 'A foto de perfil foi removida.',
      });
    } catch (error: any) {
      console.error('Erro ao remover foto:', error);
      toast({
        variant: 'destructive',
        title: 'Erro ao remover foto',
        description: error?.message || 'Não foi possível remover a foto.',
      });
    } finally {
      setUploadingFoto(false);
    }
  };

  // 5. Query para buscar os dados do eleitor
  const { data: eleitor, isLoading, error } = useQuery({
    queryKey: ['eleitor', effectiveUid || '', company?.uid || ''] as const,
    queryFn: async () => {
      if (!effectiveUid || !company?.uid) {
        throw new Error('Parâmetros inválidos');
      }

      try {
        console.log('Buscando eleitor:', effectiveUid);
        const { data: eleitorData, error: eleitorError } = await supabaseClient
          .from('gbp_eleitores')
          .select(`
            *,
            gbp_indicado!indicado_uid (
              uid,
              nome
            ),
            gbp_categorias!categoria_uid (
              uid,
              nome
            ),
            numero_do_sus,
            instagram,
            responsavel_pelo_eleitor,
            confiabilidade_do_voto,
            quantidade_adultos_residencia,
            colegio_eleitoral
          `)
          .eq('uid', effectiveUid)
          .eq('empresa_uid', company.uid)
          .single();

        if (eleitorError) {
          console.error('Erro na query do eleitor:', eleitorError);
          throw eleitorError;
        }
        if (!eleitorData) {
          console.log('Nenhum eleitor encontrado');
          return null;
        }

        // Buscar dados do responsável
        if (eleitorData.usuario_uid) {
          const { data: responsavelData, error: responsavelError } = await supabaseClient
            .from('gbp_usuarios')
            .select('uid, nome')
            .eq('uid', eleitorData.usuario_uid)
            .single();

          if (responsavelError) {
            console.error('Erro ao buscar responsável:', responsavelError);
          } else if (responsavelData) {
            eleitorData.responsavel = responsavelData.nome;
          }
        }
        
        console.log('Eleitor encontrado:', eleitorData);
        return eleitorData as Eleitor;
      } catch (error) {
        console.error('Erro na query:', error);
        throw error;
      }
    },
    enabled: Boolean(effectiveUid && company?.uid)
  });

  // 6. Efeito para carregar ofícios quando o eleitor for carregado
  useEffect(() => {
    if (eleitor?.uid) {
      carregarOficios(eleitor.cpf);
    }
  }, [eleitor?.uid, eleitor?.cpf, carregarOficios]);

  // Query para buscar os atendimentos
  const { data: atendimentosData, isLoading: loadingAtendimentos } = useQuery({
    queryKey: ['atendimentos', effectiveUid || '', company?.uid || ''] as const,
    queryFn: async () => {
      if (!effectiveUid || !company?.uid) {
        throw new Error('Parâmetros inválidos');
      }

      try {
        console.log('Buscando atendimentos do eleitor:', effectiveUid);
        const { data: atendimentosData, error: atendimentosError } = await supabaseClient
          .from('gbp_atendimentos')
          .select(`
            *,
            gbp_categorias!categoria_uid (
              uid,
              nome
            ),
            anexos
          `)
          .eq('eleitor_uid', effectiveUid)
          .eq('empresa_uid', company.uid)
          .order('created_at', { ascending: false });

        if (atendimentosError) {
          console.error('Erro ao buscar atendimentos:', atendimentosError);
          throw atendimentosError;
        }

        // Buscar dados dos responsáveis, indicados e observações
        const atendimentosCompletos = await Promise.all(atendimentosData.map(async (atendimento) => {
          const atendimentoCompleto = { ...atendimento };

          // Buscar responsável
          if (atendimento.responsavel_uid) {
            const { data: responsavelData, error: responsavelError } = await supabaseClient
              .from('gbp_usuarios')
              .select('uid, nome')
              .eq('uid', atendimento.responsavel_uid)
              .single();

            if (responsavelError) {
              console.error('Erro ao buscar responsável:', responsavelError);
            } else if (responsavelData) {
              atendimentoCompleto.responsavel = responsavelData;
            }
          }

          // Buscar indicado
          if (atendimento.indicado_uid) {
            const { data: indicadoData, error: indicadoError } = await supabaseClient
              .from('gbp_indicado')
              .select('uid, nome')
              .eq('uid', atendimento.indicado_uid)
              .single();

            if (indicadoError) {
              console.error('Erro ao buscar indicado:', indicadoError);
            } else if (indicadoData) {
              atendimentoCompleto.indicado = indicadoData;
            }
          }

          // Buscar observações
          const { data: observacoesData, error: observacoesError } = await supabaseClient
            .from('gbp_observacoes')
            .select(`
              uid,
              observacao,
              created_at,
              responsavel,
              gbp_usuarios!responsavel (
                uid,
                nome
              )
            `)
            .eq('atendimento_uid', atendimento.uid)
            .eq('empresa_uid', company.uid)
            .order('created_at', { ascending: true });

          if (observacoesError) {
            console.error('Erro ao buscar observações:', observacoesError);
            atendimentoCompleto.observacoes = [];
          } else {
            atendimentoCompleto.observacoes = observacoesData.map(obs => ({
              ...obs,
              responsavel_nome: obs.gbp_usuarios?.nome || 'Sistema'
            })) || [];
          }

          return atendimentoCompleto;
        }));

        console.log('Atendimentos encontrados:', atendimentosCompletos);
        return atendimentosCompletos || [];
      } catch (error) {
        console.error('Erro na query de atendimentos:', error);
        throw error;
      }
    },
    enabled: Boolean(effectiveUid && company?.uid)
  });

  // Atualizar o estado local quando os dados chegarem
  useEffect(() => {
    if (atendimentosData) {
      // Normalizar anexos: converter strings para objetos se necessário
      const atendimentosNormalizados = atendimentosData.map(atendimento => {
        if (atendimento.anexos) {
          const anexosNormalizados = atendimento.anexos.map((anexo: any) => {
            if (typeof anexo === 'string') {
              const urlParts = anexo.split('/');
              const fileName = urlParts[urlParts.length - 1];
              return {
                nome: fileName,
                url: anexo,
                tipo: 'application/octet-stream',
                tamanho: 0,
                data_upload: null
              };
            }
            return anexo;
          });
          return { ...atendimento, anexos: anexosNormalizados };
        }
        return atendimento;
      });
      setAtendimentos(atendimentosNormalizados);
    }
  }, [atendimentosData]);

  // Buscar categorias disponíveis (com tipo + grupo para o dropdown hierárquico)
  const fetchCategorias = async () => {
    try {
      const data = await categoryService.list(company?.uid || '');
      setCategorias(data || []);
    } catch (error) {
      console.error('Erro ao buscar categorias:', error);
      toast({
        title: "Erro ao carregar categorias",
        description: "Não foi possível carregar as categorias disponíveis.",
        variant: "destructive",
      });
    }
  };

  // Buscar indicados disponíveis
  const fetchIndicados = async () => {
    try {
      const { data, error } = await supabaseClient
        .from('gbp_indicado')
        .select('uid, nome')
        .eq('empresa_uid', company?.uid)
        .order('nome');

      if (error) throw error;
      setIndicados(data || []);
    } catch (error) {
      console.error('Erro ao buscar indicados:', error);
      toast({
        title: "Erro ao carregar indicados",
        description: "Não foi possível carregar a lista de indicados.",
        variant: "destructive",
      });
    }
  };

  // Carregar categorias quando o componente montar
  useEffect(() => {
    fetchCategorias();
  }, [company?.uid]);

  // Carregar indicados quando iniciar edição
  useEffect(() => {
    if (editandoIndicado) {
      fetchIndicados();
    }
  }, [editandoIndicado, company?.uid]);

  // Atualizar formData quando o modal for aberto
  useEffect(() => {
    if (modalState.personalOpen && eleitor) {
      setFormData(prev => ({
        ...prev,
        nome: eleitor.nome || '',
        cpf: eleitor.cpf || '',
        nascimento: eleitor.nascimento ? eleitor.nascimento.split('T')[0].split('-').reverse().join('-') : '',
        genero: eleitor.genero || '',
        nome_mae: eleitor.nome_mae || '',
        whatsapp: eleitor.whatsapp || '',
        telefone: eleitor.telefone || '',
        titulo: eleitor.titulo || '',
        zona: eleitor.zona || '',
        secao: eleitor.secao || '',
        cep: eleitor.cep || '',
        logradouro: eleitor.logradouro || '',
        cidade: eleitor.cidade || '',
        bairro: eleitor.bairro || '',
        numero: eleitor.numero || '',
        complemento: eleitor.complemento || '',
        uf: eleitor.uf || ''
      }));
    }
  }, [modalState.personalOpen, eleitor]);

  // Atualizar dados de contato quando o modal de contato for aberto
  useEffect(() => {
    if (modalState.contactOpen && eleitor) {
      setFormData(prev => ({
        ...prev,
        whatsapp: eleitor.whatsapp || '',
        telefone: eleitor.telefone || '',
        instagram: eleitor.instagram || '',
        numero_do_sus: eleitor.numero_do_sus || '',
        quantidade_adultos_residencia: eleitor.quantidade_adultos_residencia || '',
        responsavel_pelo_eleitor: eleitor.responsavel_pelo_eleitor || '',
        confiabilidade_do_voto: eleitor.confiabilidade_do_voto || '',
        colegio_eleitoral: eleitor.colegio_eleitoral || ''
      }));
    }
  }, [modalState.contactOpen, eleitor]);

  // Função para atualizar a categoria do eleitor
  const atualizarCategoria = async (categoriaUid: string) => {
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update({ categoria_uid: categoriaUid })
        .eq('uid', effectiveUid);

      if (error) throw error;

      // Atualizar cache do React Query
      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        title: "Categoria atualizada",
        description: "A categoria da pessoa foi atualizada com sucesso.",
        variant: "success"
      });

      setEditandoCategoria(false);
    } catch (error) {
      console.error('Erro ao atualizar categoria:', error);
      toast({
        title: "Erro ao atualizar categoria",
        description: "Não foi possível atualizar a categoria da pessoa.",
        variant: "destructive",
      });
    }
  };

  // Função para atualizar o indicado do eleitor
  const atualizarIndicado = async (indicadoUid: string) => {
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update({ indicado_uid: indicadoUid })
        .eq('uid', effectiveUid);

      if (error) throw error;

      // Atualizar cache do React Query
      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        title: "Indicado atualizado",
        description: "O indicado da pessoa foi atualizado com sucesso.",
        variant: "success"
      });

      setEditandoIndicado(false);
    } catch (error) {
      console.error('Erro ao atualizar indicado:', error);
      toast({
        title: "Erro ao atualizar indicado",
        description: "Não foi possível atualizar o indicado da pessoa.",
        variant: "destructive",
      });
    }
  };

  // Função para atualizar campos adicionais
  const atualizarCamposAdicionais = async (dados: { 
    numero_sus?: string;
    instagram?: string;
    responsavel?: string;
  }) => {
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update(dados)
        .eq('uid', effectiveUid);

      if (error) throw error;

      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        title: "Campos atualizados",
        description: "Os campos adicionais foram atualizados com sucesso.",
        variant: "success"
      });
      
      setEditandoCamposAdicionais(false);
    } catch (error) {
      toast({
        title: "Erro ao atualizar",
        description: "Não foi possível atualizar os campos adicionais.",
        variant: "destructive"
      });
    }
  };

  // Função auxiliar para formatar a data
  const formatarData = (data: string) => {
    if (!data) return '';
    // Adiciona 'T00:00:00' para garantir que a data seja interpretada no fuso horário local
    const [year, month, day] = data.split('-');
    return format(new Date(Number(year), Number(month) - 1, Number(day)), 'dd-MM-yyyy', { locale: ptBR });
  };

  // Função para validar e formatar a data digitada
  const formatarDataInput = (value: string) => {
    // Remove tudo que não é número
    const numbers = value.replace(/\D/g, '');
    
    // Aplica a máscara DD-MM-YYYY
    if (numbers.length <= 2) return numbers;
    if (numbers.length <= 4) return `${numbers.slice(0, 2)}-${numbers.slice(2)}`;
    return `${numbers.slice(0, 2)}-${numbers.slice(2, 4)}-${numbers.slice(4, 8)}`;
  };

  // Função para converter data para formato ISO
  const converterParaFormatoISO = useCallback((data: string) => {
    if (!data) return null;
    const [dia, mes, ano] = data.split(/[-/]/);
    if (!dia || !mes || !ano) return null;
    
    const dataISO = `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
    console.log('Data convertida:', { original: data, convertida: dataISO });
    return dataISO;
  }, []);

  // 5. Effects
  useEffect(() => {
    console.log('Parâmetros da rota:', {
      id,
      pathname: window.location.pathname,
      paramString: window.location.pathname.split('/').pop(),
      routeMatch: window.location.pathname.match(/\/(?:pessoas|eleitores)\/([^/]+)/)?.[1]
    });
  }, [id]);

  useEffect(() => {
    if (!eleitor) return;
    setFormData(prev => ({
      ...prev,
      nome: eleitor?.nome || '',
      cpf: eleitor?.cpf || '',
      nascimento: eleitor?.nascimento || '',
      genero: eleitor?.genero || '',
      nome_mae: eleitor?.nome_mae || '',
      whatsapp: eleitor?.whatsapp || '',
      telefone: eleitor?.telefone || '',
      titulo: eleitor?.titulo || '',
      zona: eleitor?.zona || '',
      secao: eleitor?.secao || '',
      cep: eleitor?.cep || '',
      logradouro: eleitor?.logradouro || '',
      cidade: eleitor?.cidade || '',
      bairro: eleitor?.bairro || '',
      numero: eleitor?.numero || '',
      complemento: eleitor?.complemento || '',
      uf: eleitor?.uf || '',
      // Campos de contato
      instagram: eleitor?.instagram || '',
      numero_do_sus: eleitor?.numero_do_sus || '',
      quantidade_adultos_residencia: eleitor?.quantidade_adultos_residencia || '',
      responsavel_pelo_eleitor: eleitor?.responsavel_pelo_eleitor || '',
      confiabilidade_do_voto: eleitor?.confiabilidade_do_voto || '',
      colegio_eleitoral: eleitor?.colegio_eleitoral || ''
    }));
  }, [eleitor]);

  // 6. Handlers
  const handleBack = () => {
    if (location.state?.fromPessoasList) {
      navigate(-1);
    } else if (location.state?.fromAttendanceList) {
      navigate('/app/atendimentos');
    } else {
      navigate('/app/pessoas');
    }
  };
  const toggleModal = (modalKey: keyof ModalState) => {
    setModalState(prev => ({ ...prev, [modalKey]: !prev[modalKey] }));
  };

  const handlePrint = useCallback(async (options: { incluirAtendimentos: boolean; incluirDemandas: boolean }) => {
    if (!eleitor) return;
    
    try {
      setGeneratingPdf(true);
      // Importar jsPDF e jspdf-autotable dinamicamente
      const { default: jsPDF } = await import('jspdf');
      await import('jspdf-autotable');
      
      const doc = new jsPDF();
      let yPosition = 20;
      const pageHeight = doc.internal.pageSize.height;
      const margin = 20;
      const lineHeight = 7;
      
      // Função auxiliar para verificar se precisa de nova página
      const checkNewPage = (neededSpace: number) => {
        if (yPosition + neededSpace > pageHeight - margin) {
          doc.addPage();
          yPosition = margin;
          return true;
        }
        return false;
      };
      
      // Carregar a foto de perfil (se houver) como base64
      let fotoDataUrl: string | null = null;
      if (eleitor.foto_url) {
        try {
          const response = await fetch(eleitor.foto_url);
          const blob = await response.blob();
          fotoDataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch (err) {
          console.warn('Não foi possível carregar a foto para o PDF:', err);
        }
      }
      
      // Cabeçalho
      // Foto de perfil no canto superior direito
      if (fotoDataUrl) {
        try {
          const imgFormat = fotoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
          doc.addImage(fotoDataUrl, imgFormat, 160, 12, 30, 30);
          // Borda sutil ao redor da foto
          doc.setDrawColor(229, 231, 235);
          doc.setLineWidth(0.5);
          doc.rect(160, 12, 30, 30);
        } catch (err) {
          console.warn('Não foi possível adicionar a foto ao PDF:', err);
        }
      }
      
      doc.setFontSize(20);
      doc.setTextColor(30, 64, 175);
      doc.text(eleitor.nome, margin, yPosition, { maxWidth: fotoDataUrl ? 135 : 170 });
      yPosition += 8;
      
      doc.setFontSize(9);
      doc.setTextColor(107, 114, 128);
      doc.text(`Cadastrado em ${eleitor.created_at ? new Date(eleitor.created_at).toLocaleDateString('pt-BR') : '-'}${eleitor.responsavel ? ` • por ${eleitor.responsavel}` : ''}`, margin, yPosition);
      yPosition += 10;
      
      // Garante que o conteúdo comece abaixo da foto
      if (fotoDataUrl && yPosition < 46) {
        yPosition = 46;
      }
      
      // Linha separadora
      doc.setDrawColor(59, 130, 246);
      doc.setLineWidth(1);
      doc.line(margin, yPosition, 190, yPosition);
      yPosition += 10;
      
      // Dados Pessoais
      checkNewPage(40);
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text('Dados Pessoais', margin, yPosition);
      yPosition += 8;
      
      doc.setFontSize(10);
      doc.setTextColor(55, 65, 81);
      doc.text(`CPF: ${eleitor.cpf || '-'}`, margin, yPosition);
      doc.text(`Nascimento: ${eleitor.nascimento ? new Date(eleitor.nascimento).toLocaleDateString('pt-BR') : '-'}`, 110, yPosition);
      yPosition += lineHeight;
      doc.text(`Gênero: ${eleitor.genero || '-'}`, margin, yPosition);
      doc.text(`Nome da Mãe: ${eleitor.nome_mae || '-'}`, 110, yPosition);
      yPosition += 12;
      
      // Contato
      checkNewPage(30);
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text('Contato', margin, yPosition);
      yPosition += 8;
      
      doc.setFontSize(10);
      doc.setTextColor(55, 65, 81);
      doc.text(`WhatsApp: ${eleitor.whatsapp || '-'}`, margin, yPosition);
      doc.text(`Telefone: ${eleitor.telefone || '-'}`, 110, yPosition);
      yPosition += 12;
      
      // Endereço
      checkNewPage(35);
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text('Endereco', margin, yPosition);
      yPosition += 8;
      
      doc.setFontSize(10);
      doc.setTextColor(55, 65, 81);
      doc.text(`Logradouro: ${eleitor.logradouro || '-'}, ${eleitor.numero || 'S/N'}${eleitor.complemento ? ` - ${eleitor.complemento}` : ''}`, margin, yPosition);
      doc.text(`CEP: ${eleitor.cep || '-'}`, 140, yPosition);
      yPosition += lineHeight;
      doc.text(`Bairro: ${eleitor.bairro || '-'}`, margin, yPosition);
      doc.text(`Cidade/UF: ${eleitor.cidade || '-'}/${eleitor.uf || '-'}`, 110, yPosition);
      yPosition += 12;
      
      // Dados Eleitorais
      checkNewPage(40);
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text('Dados Eleitorais', margin, yPosition);
      yPosition += 8;
      
      doc.setFontSize(10);
      doc.setTextColor(55, 65, 81);
      doc.text(`Título: ${eleitor.titulo || '-'}`, margin, yPosition);
      doc.text(`Zona: ${eleitor.zona || '-'}`, 80, yPosition);
      doc.text(`Seção: ${eleitor.secao || '-'}`, 140, yPosition);
      yPosition += lineHeight;
      doc.text(`Colégio Eleitoral: ${eleitor.colegio_eleitoral || '-'}`, margin, yPosition);
      yPosition += lineHeight;
      doc.text(`Categoria: ${eleitor.gbp_categorias?.nome || '-'}`, margin, yPosition);
      doc.text(`Indicado por: ${eleitor.gbp_indicado?.nome || '-'}`, 110, yPosition);
      yPosition += 12;
      
      // Informações Adicionais
      checkNewPage(35);
      doc.setFontSize(12);
      doc.setTextColor(30, 64, 175);
      doc.text('Informacoes Adicionais', margin, yPosition);
      yPosition += 8;
      
      doc.setFontSize(10);
      doc.setTextColor(55, 65, 81);
      doc.text(`Número do SUS: ${eleitor.numero_do_sus || '-'}`, margin, yPosition);
      doc.text(`Instagram: ${eleitor.instagram || '-'}`, 110, yPosition);
      yPosition += lineHeight;
      doc.text(`Confiabilidade: ${eleitor.confiabilidade_do_voto || '-'}`, margin, yPosition);
      yPosition += lineHeight;
      doc.text(`Responsável pelo Eleitor: ${eleitor.responsavel_pelo_eleitor || '-'}`, margin, yPosition);
      yPosition += lineHeight;
      doc.text(`Qtd Adultos na Residência: ${eleitor.quantidade_adultos_residencia || '-'}`, margin, yPosition);
      yPosition += 12;
      
      // Atendimentos
      if (options.incluirAtendimentos && atendimentos && atendimentos.length > 0) {
        checkNewPage(50);
        doc.setFontSize(12);
        doc.setTextColor(30, 64, 175);
        doc.text(`Historico de Atendimentos (${atendimentos.length})`, margin, yPosition);
        yPosition += 8;
        
        (doc as any).autoTable({
          startY: yPosition,
          head: [['Nº', 'Data', 'Categoria', 'Descrição', 'Status']],
          body: atendimentos.map(a => {
            let descricaoCompleta = a.descricao || '-';
            if (a.observacoes && a.observacoes.length > 0) {
              const obsTexto = a.observacoes
                .map(o => `• ${o.created_at ? new Date(o.created_at).toLocaleDateString('pt-BR') : ''} ${o.responsavel_nome || ''}: ${o.observacao}`)
                .join('\n');
              descricaoCompleta += `\n\nObservações:\n${obsTexto}`;
            }
            return [
              `#${a.numero}`,
              a.data_atendimento ? new Date(a.data_atendimento).toLocaleDateString('pt-BR') : '-',
              a.gbp_categorias?.nome || '-',
              descricaoCompleta,
              a.status
            ];
          }),
          styles: { 
            fontSize: 8, 
            cellPadding: 3,
            overflow: 'linebreak',
            cellWidth: 'wrap'
          },
          headStyles: { 
            fillColor: [59, 130, 246], 
            textColor: 255,
            fontStyle: 'bold'
          },
          columnStyles: {
            0: { cellWidth: 15 },  // Nº
            1: { cellWidth: 22 },  // Data
            2: { cellWidth: 30 },  // Categoria
            3: { cellWidth: 70 },  // Descrição (maior)
            4: { cellWidth: 25 }   // Status
          },
          margin: { left: margin, right: margin }
        });
        
        yPosition = (doc as any).lastAutoTable.finalY + 10;
      }
      
      // Ofícios (Demandas) — blocos detalhados com fotos
      if (options.incluirDemandas && oficios && oficios.length > 0) {
        // Pré-carrega as fotos das demandas como base64 (máx. 8 por demanda)
        const fotosCarregadas: Record<string, string[]> = {};
        await Promise.all(oficios.map(async (o) => {
          const urls = (Array.isArray(o.fotos_do_problema) ? o.fotos_do_problema : [])
            .filter((u): u is string => typeof u === 'string' && !!u)
            .slice(0, 8);
          const carregadas: string[] = [];
          for (const url of urls) {
            try {
              const resp = await fetch(url);
              const blob = await resp.blob();
              const dataUrl = await new Promise<string>((res, rej) => {
                const reader = new FileReader();
                reader.onloadend = () => res(reader.result as string);
                reader.onerror = rej;
                reader.readAsDataURL(blob);
              });
              carregadas.push(dataUrl);
            } catch {
              // foto indisponível — ignora
            }
          }
          if (carregadas.length) fotosCarregadas[o.uid] = carregadas;
        }));

        checkNewPage(40);
        doc.setFontSize(12);
        doc.setTextColor(30, 64, 175);
        doc.text(`Demandas Relacionadas (${oficios.length})`, margin, yPosition);
        yPosition += 10;

        const thumbW = 40;
        const thumbH = 30;
        const thumbGap = 4;
        const fotosPorLinha = 4;

        for (const o of oficios) {
          const fotos = fotosCarregadas[o.uid] || [];
          const descricao = o.descricao || o.titulo || '-';
          const descricaoLines = doc.splitTextToSize(descricao, 170);
          const linhasFotos = Math.ceil(fotos.length / fotosPorLinha);
          const espacoNecessario = 14 + (descricaoLines.length * 4.2) + (o.url_oficio_protocolado ? 6 : 0) + (linhasFotos * (thumbH + thumbGap)) + 10;
          checkNewPage(Math.min(espacoNecessario, pageHeight - 2 * margin));

          // Título: protocolo + tipo
          doc.setFontSize(10);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(17, 24, 39);
          doc.text(`${o.numero_oficio || 'Sem protocolo'} — ${o.tipo_de_demanda || 'Demanda'}`, margin, yPosition, { maxWidth: 140 });

          // Status à direita
          doc.setFontSize(8);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(30, 64, 175);
          doc.text(o.status_solicitacao || o.status || '-', 190, yPosition, { align: 'right' });
          yPosition += 5;

          // Data
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(107, 114, 128);
          doc.text(`Data: ${o.data_solicitacao ? new Date(o.data_solicitacao).toLocaleDateString('pt-BR') : '-'}${o.responsavel_nome ? `   •   ${o.responsavel_nome}` : ''}`, margin, yPosition);
          yPosition += 5;

          // Descrição
          doc.setFontSize(9);
          doc.setTextColor(55, 65, 81);
          doc.text(descricaoLines, margin, yPosition);
          yPosition += descricaoLines.length * 4.2 + 2;

          // Link do documento protocolado
          if (o.url_oficio_protocolado) {
            doc.setFontSize(8);
            doc.setTextColor(37, 99, 235);
            (doc as any).textWithLink('Ver documento protocolado', margin, yPosition, { url: o.url_oficio_protocolado });
            yPosition += 6;
          }

          // Fotos em grade (4 por linha, mantendo proporção)
          if (fotos.length) {
            yPosition += 2;
            for (let idx = 0; idx < fotos.length; idx++) {
              if (idx > 0 && idx % fotosPorLinha === 0) {
                yPosition += thumbH + thumbGap;
              }
              if (idx % fotosPorLinha === 0) {
                checkNewPage(thumbH + thumbGap + 6);
              }
              const x = margin + (idx % fotosPorLinha) * (thumbW + thumbGap);
              try {
                const props = (doc as any).getImageProperties(fotos[idx]);
                const ratio = Math.min(thumbW / props.width, thumbH / props.height);
                const w = props.width * ratio;
                const h = props.height * ratio;
                const fmt = fotos[idx].includes('image/png') ? 'PNG' : 'JPEG';
                doc.addImage(fotos[idx], fmt, x + (thumbW - w) / 2, yPosition + (thumbH - h) / 2, w, h);
                doc.setDrawColor(229, 231, 235);
                doc.setLineWidth(0.3);
                doc.rect(x, yPosition, thumbW, thumbH);
              } catch {
                // imagem inválida — ignora
              }
            }
            yPosition += thumbH + 6;
          }

          // Divisor entre demandas
          doc.setDrawColor(229, 231, 235);
          doc.setLineWidth(0.3);
          doc.line(margin, yPosition, 190, yPosition);
          yPosition += 8;
        }
      }
      
      // Rodapé em todas as páginas
      const totalPages = (doc as any).internal.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(107, 114, 128);
        doc.text(
          `Documento gerado em ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR')} - Página ${i} de ${totalPages}`,
          doc.internal.pageSize.width / 2,
          pageHeight - 10,
          { align: 'center' }
        );
      }
      
      // Salvar PDF
      doc.save(`eleitor_${eleitor.nome.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`);
      
      setPdfModalOpen(false);
      toast({
        title: "PDF gerado com sucesso!",
        description: "O arquivo foi baixado para o seu computador.",
        className: "bg-green-50 border-green-200",
      });
    } catch (error) {
      console.error('Erro ao gerar PDF:', error);
      toast({
        title: "Erro ao gerar PDF",
        description: "Não foi possível gerar o arquivo PDF.",
        variant: "destructive",
      });
    } finally {
      setGeneratingPdf(false);
    }
  }, [eleitor, atendimentos, oficios, toast]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    if (name === 'nascimento') {
      const apenasNumeros = value.replace(/\D/g, '');
      let dataFormatada = '';
      
      if (apenasNumeros.length === 0) {
        dataFormatada = ''; // Permite valor vazio
      } else if (apenasNumeros.length <= 2) {
        dataFormatada = apenasNumeros;
      } else if (apenasNumeros.length <= 4) {
        dataFormatada = `${apenasNumeros.slice(0, 2)}-${apenasNumeros.slice(2)}`;
      } else {
        const dia = apenasNumeros.slice(0, 2);
        const mes = apenasNumeros.slice(2, 4);
        const ano = apenasNumeros.slice(4, 8);
        dataFormatada = `${dia}-${mes}-${ano}`;
      }
      
      setFormData(prev => ({
        ...prev,
        [name]: dataFormatada
      }));
      return;
    }

    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  }, []);

  const handleStatusChange = useCallback(async (atendimentoUid: string, newStatus: string) => {
    try {
      await supabaseClient
        .from('gbp_atendimentos')
        .update({ status: newStatus })
        .eq('uid', atendimentoUid);
      
      // Atualiza a lista de atendimentos
      const updatedAtendimentos = atendimentos.map(atendimento => 
        atendimento.uid === atendimentoUid 
          ? { ...atendimento, status: newStatus }
          : atendimento
      );
      setAtendimentos(updatedAtendimentos);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
    }
  }, [atendimentos]);

  const handleSaveChanges = useCallback(async () => {
    if (!eleitor?.uid || !company?.uid) {
      toast({
        variant: "warning",
        description: "Dados inválidos"
      });
      return;
    }
    
    try {
      const dadosAtualizados = {
        ...formData,
        nascimento: formData.nascimento ? converterParaFormatoISO(formData.nascimento) : null
      };

      console.log('Dados a serem enviados:', dadosAtualizados);

      const { data, error } = await supabaseClient
        .from('gbp_eleitores')
        .update(dadosAtualizados)
        .eq('uid', eleitor.uid)
        .select();

      if (error) {
        console.error('Erro detalhado:', error);
        throw error;
      }

      console.log('Resposta do servidor:', data);
      
      toggleModal('personalOpen');
      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        description: "Alterações salvas ✓",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro completo:', error);
      toast({
        variant: "destructive",
        description: error.message || "Erro ao salvar alterações. Verifique os dados e tente novamente."
      });
    }
  }, [eleitor?.uid, formData, company?.uid, toggleModal, effectiveUid]);

  const handleSaveContact = useCallback(async () => {
    if (!eleitor?.uid || !company?.uid) {
      toast({
        variant: "warning",
        description: "Dados inválidos"
      });
      return;
    }
    
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update({
          whatsapp: formData.whatsapp,
          telefone: formData.telefone,
          instagram: formData.instagram || null,
          numero_do_sus: formData.numero_do_sus || null,
          quantidade_adultos_residencia: formData.quantidade_adultos_residencia || null,
          responsavel_pelo_eleitor: formData.responsavel_pelo_eleitor || null,
          confiabilidade_do_voto: formData.confiabilidade_do_voto || null,
          colegio_eleitoral: formData.colegio_eleitoral || null,
          empresa_uid: company.uid
        })
        .eq('uid', eleitor.uid);

      if (error) throw error;
      
      toggleModal('contactOpen');
      await queryClient.invalidateQueries({ queryKey: ['eleitor', effectiveUid] });
      
      toast({
        description: "Contato atualizado com sucesso ✓",
        variant: "success"
      });
    } catch (error: any) {
      console.error('Erro ao salvar contato:', error);
      toast({
        variant: "warning",
        description: "Erro ao salvar: " + (error.message || 'Tente novamente')
      });
    }
  }, [eleitor?.uid, formData.whatsapp, formData.telefone, company?.uid, toggleModal, effectiveUid]);

  const handleCepBlur = useCallback(async (e: React.FocusEvent<HTMLInputElement>) => {
    const cep = e.target.value.replace(/\D/g, '');
    if (cep.length !== 8) return;

    try {
      const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await response.json();
      
      if (!data.erro) {
        setFormData(prev => ({
          ...prev,
          logradouro: data.logradouro,
          bairro: data.bairro,
          cidade: data.localidade,
          uf: data.uf
        }));
      }
    } catch (error) {
      console.error('Erro ao buscar CEP:', error);
    }
  }, []);

  const closeDeleteModal = useCallback(() => {
    setModalState(prev => ({ ...prev, deleteOpen: false }));
    setAtendimentoToDelete(null);
  }, []);

  const handleDeleteAtendimento = async () => {
    if (!atendimentoToDelete) return;

    try {
      const { error } = await supabaseClient
        .from('gbp_atendimentos')
        .delete()
        .eq('uid', atendimentoToDelete.uid);

      if (error) throw error;

      // Atualizar lista de atendimentos localmente
      setAtendimentos(prev => prev.filter(a => a.uid !== atendimentoToDelete.uid));
      toggleModal('deleteOpen');
      toast({
        description: "Atendimento excluído",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao excluir atendimento:', error);
      toast({
        variant: "destructive",
        description: "Erro ao excluir"
      });
    }
  };

  const handleDeleteObservation = async (atendimentoUid: string, observationUid: string) => {
    try {
      if (!company?.uid) {
        throw new Error('Empresa não encontrada');
      }

      const { error } = await supabaseClient
        .from('gbp_observacoes')
        .delete()
        .match({ 
          uid: observationUid,
          empresa_uid: company.uid 
        });

      if (error) {
        console.error('Erro detalhado:', error);
        throw error;
      }

      // Atualizar a lista de atendimentos localmente
      setAtendimentos(prev => prev.map(atendimento => {
        if (atendimento.uid === atendimentoUid) {
          return {
            ...atendimento,
            observacoes: atendimento.observacoes.filter(obs => obs.uid !== observationUid)
          };
        }
        return atendimento;
      }));

      setObservacaoToDelete(null);
      toast({
        description: "Observação excluída",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao excluir observação:', error);
      toast({
        variant: "destructive",
        description: "Erro ao excluir"
      });
    }
  };

  const handleAddObservacao = async (atendimentoUid: string) => {
    const texto = (novaObservacao[atendimentoUid] || '').trim();
    if (!texto || !company?.uid) return;

    const responsavelUid = user?.uid || (user?.id != null ? String(user.id) : '');
    if (!responsavelUid) {
      toast({ variant: 'destructive', description: 'Usuário não identificado' });
      return;
    }

    try {
      setSavingObservacao(prev => ({ ...prev, [atendimentoUid]: true }));

      const { data: created, error } = await supabaseClient
        .from('gbp_observacoes')
        .insert({
          atendimento_uid: atendimentoUid,
          observacao: texto,
          responsavel: responsavelUid,
          empresa_uid: company.uid,
        })
        .select('uid, observacao, created_at, responsavel')
        .single();

      if (error) throw error;

      const nova = { ...created, responsavel_nome: user?.nome || 'Você' };
      setAtendimentos(prev => prev.map(a =>
        a.uid === atendimentoUid
          ? { ...a, observacoes: [...(a.observacoes || []), nova] }
          : a
      ));
      setNovaObservacao(prev => ({ ...prev, [atendimentoUid]: '' }));
      toast({ description: 'Observação adicionada', variant: 'success' });
    } catch (error) {
      console.error('Erro ao adicionar observação:', error);
      toast({ variant: 'destructive', description: 'Erro ao salvar observação' });
    } finally {
      setSavingObservacao(prev => ({ ...prev, [atendimentoUid]: false }));
    }
  };

  const handleSaveObservacaoEdit = async (atendimentoUid: string, observacaoUid: string) => {
    const texto = observacaoEditTemp.trim();
    if (!texto || !company?.uid) return;

    try {
      setSavingObservacao(prev => ({ ...prev, [atendimentoUid]: true }));
      const { error } = await supabaseClient
        .from('gbp_observacoes')
        .update({ observacao: texto })
        .match({ uid: observacaoUid, empresa_uid: company.uid });

      if (error) throw error;

      setAtendimentos(prev => prev.map(a =>
        a.uid === atendimentoUid
          ? { ...a, observacoes: a.observacoes.map(o => o.uid === observacaoUid ? { ...o, observacao: texto } : o) }
          : a
      ));
      setEditingObservacaoUid(null);
      setObservacaoEditTemp('');
      toast({ description: 'Observação atualizada', variant: 'success' });
    } catch (error) {
      console.error('Erro ao editar observação:', error);
      toast({ variant: 'destructive', description: 'Erro ao editar observação' });
    } finally {
      setSavingObservacao(prev => ({ ...prev, [atendimentoUid]: false }));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, atendimentoUid: string) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploadingAnexo(prev => ({ ...prev, [atendimentoUid]: true }));

    try {
      const file = files[0];
      
      // Usar o bucket configurado na empresa ou padrão
      const bucketName = (company as any)?.storage || 'gbp_oficios';
      
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `${company?.uid || 'default'}/atendimentos/${atendimentoUid}/${fileName}`;

      // Upload para o storage
      const { error: uploadError } = await supabaseClient.storage
        .from(bucketName)
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // Obter URL pública
      const { data: { publicUrl } } = supabaseClient.storage
        .from(bucketName)
        .getPublicUrl(filePath);

      // Adicionar ao array de anexos
      const novoAnexo = {
        nome: file.name,
        url: publicUrl,
        tipo: file.type,
        tamanho: file.size,
        data_upload: new Date().toISOString()
      };

      // Atualizar no banco
      const atendimento = atendimentos.find(a => a.uid === atendimentoUid);
      const novosAnexos = [...(atendimento?.anexos || []), novoAnexo];

      const { error: updateError } = await supabaseClient
        .from('gbp_atendimentos')
        .update({ anexos: novosAnexos })
        .eq('uid', atendimentoUid);

      if (updateError) throw updateError;

      // Atualizar estado local
      setAtendimentos(prev => prev.map(a => {
        if (a.uid === atendimentoUid) {
          return { ...a, anexos: novosAnexos };
        }
        return a;
      }));

      toast({
        description: "Arquivo anexado com sucesso!",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao fazer upload:', error);
      toast({
        variant: "destructive",
        description: "Erro ao anexar arquivo"
      });
    } finally {
      setUploadingAnexo(prev => ({ ...prev, [atendimentoUid]: false }));
      e.target.value = '';
    }
  };

  const handleDeleteAnexo = async (atendimentoUid: string, index: number) => {
    try {
      const atendimento = atendimentos.find(a => a.uid === atendimentoUid);
      if (!atendimento?.anexos) return;

      const anexo = atendimento.anexos[index];
      
      // Remover do storage se possível
      if (anexo.url) {
        const urlParts = anexo.url.split('/');
        const filePath = urlParts.slice(urlParts.indexOf(company?.uid || '')).join('/');
        
        const bucketName = (company as any)?.storage || 'gbp_oficios';
        
        await supabaseClient.storage
          .from(bucketName)
          .remove([filePath]);
      }

      // Remover do array
      const novosAnexos = atendimento.anexos.filter((_, i) => i !== index);

      // Atualizar no banco
      const { error } = await supabaseClient
        .from('gbp_atendimentos')
        .update({ anexos: novosAnexos })
        .eq('uid', atendimentoUid);

      if (error) throw error;

      // Atualizar estado local
      setAtendimentos(prev => prev.map(a => {
        if (a.uid === atendimentoUid) {
          return { ...a, anexos: novosAnexos };
        }
        return a;
      }));

      toast({
        description: "Anexo removido com sucesso!",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao remover anexo:', error);
      toast({
        variant: "destructive",
        description: "Erro ao remover anexo"
      });
    }
  };

  const openDeleteAnexoModal = (atendimentoUid: string, anexo: any, index: number) => {
    setAnexoToDelete({ atendimentoUid, anexo, index });
    setDeleteAnexoModalOpen(true);
  };

  const confirmDeleteAnexo = async () => {
    if (anexoToDelete) {
      await handleDeleteAnexo(anexoToDelete.atendimentoUid, anexoToDelete.index);
      setDeleteAnexoModalOpen(false);
      setAnexoToDelete(null);
    }
  };

  const formatFileSize = (bytes: number | undefined) => {
    if (!bytes || isNaN(bytes) || bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const handleSaveAddress = useCallback(async () => {
    if (!eleitor?.uid || !company?.uid) {
      toast({
        variant: "warning",
        description: "Dados inválidos"
      });
      return;
    }
    
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update({
          cep: formData.cep,
          logradouro: formData.logradouro,
          cidade: formData.cidade,
          bairro: formData.bairro,
          numero: formData.numero,
          complemento: formData.complemento,
          uf: formData.uf,
          empresa_uid: company.uid
        })
        .eq('uid', eleitor.uid);

      if (error) throw error;
      
      toggleModal('addressOpen');
      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        description: "Endereço atualizado ✓",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao salvar endereço:', error);
      toast({
        variant: "destructive",
        description: "Erro ao salvar"
      });
    }
  }, [eleitor?.uid, formData, company?.uid, toggleModal, effectiveUid]);

  const handleSaveTitle = useCallback(async () => {
    if (!eleitor?.uid || !company?.uid) {
      toast({
        variant: "warning",
        description: "Dados inválidos"
      });
      return;
    }
    
    try {
      const { error } = await supabaseClient
        .from('gbp_eleitores')
        .update({
          titulo: formData.titulo,
          zona: formData.zona,
          secao: formData.secao,
          empresa_uid: company.uid
        })
        .eq('uid', eleitor.uid);

      if (error) throw error;
      
      toggleModal('titleOpen');
      queryClient.invalidateQueries(['eleitor', effectiveUid]);
      
      toast({
        description: "Título atualizado ✓",
        variant: "success"
      });
    } catch (error) {
      console.error('Erro ao salvar título:', error);
      toast({
        variant: "destructive",
        description: "Erro ao salvar"
      });
    }
  }, [eleitor?.uid, formData.titulo, formData.zona, formData.secao, company?.uid, toggleModal, effectiveUid]);

  const handleEditDescricao = (atendimento: Atendimento) => {
    setEditingAtendimento(atendimento);
    setDescricaoTemp(atendimento.descricao || '');
  };

  const handleSaveDescricao = async () => {
    if (!editingAtendimento) return;
    
    try {
      await supabaseClient
        .from('gbp_atendimentos')
        .update({ descricao: descricaoTemp })
        .eq('uid', editingAtendimento.uid);
      
      // Atualiza o atendimento na lista
      const updatedAtendimentos = atendimentos.map(a => 
        a.uid === editingAtendimento.uid 
          ? { ...a, descricao: descricaoTemp }
          : a
      );
      setAtendimentos(updatedAtendimentos);
      
      setEditingAtendimento(null);
      toast({
        title: 'Sucesso',
        description: 'Descrição atualizada com sucesso',
        variant: 'default'
      });
    } catch (error) {
      console.error('Erro ao atualizar descrição:', error);
      toast({
        title: 'Erro',
        description: 'Erro ao atualizar descrição',
        variant: 'destructive'
      });
    }
  };

  // 7. Renderização condicional
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Erro ao carregar dados da pessoa</h2>
          <p className="mt-2 text-gray-500 dark:text-gray-400">Tente novamente mais tarde</p>
          <button
            onClick={handleBack}
            className="mt-4 inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Voltar para lista
          </button>
        </div>
      </div>
    );
  }

  if (!eleitor) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Pessoa não encontrada</h2>
          <p className="mt-2 text-gray-500 dark:text-gray-400">A pessoa solicitada não foi encontrada</p>
          <button
            onClick={handleBack}
            className="mt-4 inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Voltar para lista
          </button>
        </div>
      </div>
    );
  }

  // 8. Renderização principal
  return (
    <div className="h-full bg-gray-50 dark:bg-gray-900 flex flex-col">
      <div className="flex-1 min-h-0 w-full p-2 sm:p-4 lg:p-6 overflow-y-auto">
        {/* Componente de impressão */}
        <div className="print-content" style={{ display: 'none' }}>
          <div style={{ padding: '10px', fontFamily: 'Arial, sans-serif', width: '100%', margin: '0 auto' }}>
            {/* Cabeçalho */}
            <div style={{ textAlign: 'center', marginBottom: '10px', borderBottom: '1px solid #000', paddingBottom: '5px' }}>
              <h1 style={{ fontSize: '20px', fontWeight: 'bold', margin: 0 }}>{eleitor?.nome || 'Eleitor não encontrado'}</h1>
            </div>
          </div>
        </div>

        <div className="print-container w-full">
          <div className="content w-full">
            {/* Header com nome e data de cadastro */}
            <div className="bg-white dark:bg-gray-800 shadow-sm border-b border-gray-200 dark:border-gray-700 w-full">
              <div className="w-full mx-auto px-3 md:px-4 py-3 md:py-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-2 md:gap-4 min-w-0">
                    <button
                      onClick={handleBack}
                      className="p-1.5 md:p-2 -ml-1 md:ml-0 flex-shrink-0 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 transition-colors"
                      title="Voltar"
                      aria-label="Voltar"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>

                    {/* Foto de perfil */}
                    <div className="flex-shrink-0 relative">
                      <input
                        ref={fotoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFotoChange}
                        className="hidden"
                      />
                      <div className="relative w-12 h-12 md:w-14 md:h-14 rounded-xl">
                        {uploadingFoto ? (
                          <div className="w-full h-full rounded-xl bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                            <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-600 border-t-transparent"></div>
                          </div>
                        ) : eleitor?.foto_url ? (
                          <img
                            src={eleitor.foto_url}
                            alt={`Foto de ${eleitor?.nome || 'pessoa'}`}
                            className="w-full h-full object-cover rounded-xl shadow-md ring-1 ring-gray-200 dark:ring-gray-700 cursor-pointer transition-transform duration-300 hover:scale-[1.03]"
                            onClick={() => setShowFotoModal(true)}
                          />
                        ) : (
                          <div
                            className="w-full h-full rounded-xl bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-700 dark:to-gray-800 ring-1 ring-gray-200 dark:ring-gray-600 flex items-center justify-center cursor-pointer hover:from-blue-100 hover:to-indigo-200 dark:hover:from-gray-600 dark:hover:to-gray-700 transition-all duration-300"
                            onClick={() => setShowFotoOptions(!showFotoOptions)}
                            title="Adicionar foto"
                          >
                            <User className="w-5 h-5 md:w-6 md:h-6 text-blue-300 dark:text-gray-500" />
                          </div>
                        )}

                        {/* Botão de câmera - badge flutuante */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowFotoOptions(!showFotoOptions);
                          }}
                          disabled={uploadingFoto}
                          className="absolute -bottom-1 -right-1 w-5 h-5 md:w-6 md:h-6 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white flex items-center justify-center shadow-lg ring-2 ring-white dark:ring-gray-800 transition-all hover:scale-110"
                          title={eleitor?.foto_url ? 'Trocar foto' : 'Adicionar foto'}
                        >
                          <Camera className="w-2.5 h-2.5 md:w-3 md:h-3" />
                        </button>
                      </div>

                      {/* Menu de opções de foto */}
                      {showFotoOptions && (
                        <>
                          <div
                            className="fixed inset-0 z-40"
                            onClick={() => setShowFotoOptions(false)}
                          />
                          <div className="absolute left-0 top-full mt-2 z-50 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-700 py-1">
                            <button
                              type="button"
                              onClick={() => {
                                setShowFotoOptions(false);
                                fotoInputRef.current?.click();
                              }}
                              className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                            >
                              <FileText className="w-4 h-4" />
                              Escolher da galeria
                            </button>
                            <button
                              type="button"
                              onClick={openCamera}
                              className="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                            >
                              <Camera className="w-4 h-4" />
                              Tirar foto
                            </button>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h1 className="text-base md:text-2xl font-bold text-gray-900 dark:text-white truncate" title={eleitor?.nome || ''}>
                        {eleitor?.nome || 'Carregando...'}
                      </h1>
                      <div className="flex flex-col md:flex-row md:items-center gap-0.5 md:gap-2 mt-0.5 md:mt-1">
                        <span className="text-xs md:text-sm font-medium text-gray-500 dark:text-gray-400 truncate">
                          Cadastrado em {eleitor?.created_at ? format(new Date(eleitor.created_at), "dd/MM/yyyy", { locale: ptBR }) : '-'}
                        </span>
                        <span className="hidden md:inline text-gray-300 dark:text-gray-600">•</span>
                        <span className="hidden md:inline text-sm text-gray-500 dark:text-gray-400">
                          por {eleitor?.responsavel || 'Nenhum'}
                        </span>
                      </div>
                    </div>
                  </div>
                  
                  {/* Botões de Ação - Visíveis apenas em desktop */}
                  <div className="hidden md:flex flex-col md:flex-row items-stretch md:items-center gap-3">
                    {eleitor && (
                      <button
                        onClick={() => navigate(`/app/atendimentos/novo?eleitor=${effectiveUid}`)}
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors"
                      >
                        <PlusSquare className="w-5 h-5 mr-2" />
                        Novo Atendimento
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setPdfOptions({ incluirAtendimentos: true, incluirDemandas: true });
                        setPdfModalOpen(true);
                      }}
                      className="hidden md:inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                    >
                      <FileText className="w-4 h-4 mr-2" />
                      PDF
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Content */}
            <div ref={contentRef} className="w-full mx-auto px-4 mt-6">
              {/* Grid Principal - Ajustado para usar todo o espaço */}
              <div className="grid grid-cols-1 gap-8 w-full">
                {/* Cards de Status - Ajustado para 4 colunas em telas grandes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
                  {/* Card - Categoria */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
                    <div className="flex items-center justify-between">
                      <div className="flex-grow min-w-0">
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Categoria</p>
                        {editandoCategoria ? (
                          <div className="mt-2 flex items-start gap-2">
                            <NestedCategoryDropdown
                              value={eleitor?.categoria_uid || ''}
                              onChange={(uid) => atualizarCategoria(uid)}
                              categories={categorias as any}
                              placeholder="Selecione uma categoria"
                            />
                            <button
                              onClick={() => setEditandoCategoria(false)}
                              className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                            >
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                        ) : (
                          <div className="mt-1 flex items-center gap-2 min-w-0">
                            <p
                              className="text-xl font-semibold text-gray-900 dark:text-white truncate"
                              title={eleitor?.gbp_categorias?.nome || 'Sem categoria'}
                            >
                              {eleitor?.gbp_categorias?.nome || 'Sem categoria'}
                            </p>
                            <button
                              onClick={() => setEditandoCategoria(true)}
                              className="p-1 flex-shrink-0 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="p-2 bg-blue-50 dark:bg-blue-900/50 rounded-lg flex-shrink-0">
                        <User className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      </div>
                    </div>
                  </div>

                  {/* Card - Atendimentos */}
                  <div 
                    onClick={() => {
                      navigate('/app/atendimentos', { 
                        state: { 
                          searchTerm: eleitor.uid,
                          autoSearch: true 
                        }
                      });
                    }}
                    className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Atendimentos</p>
                        <p className="mt-1 text-xl font-semibold text-gray-900 dark:text-white">
                          {atendimentos?.length || 0}
                        </p>
                      </div>
                      <div className="p-2 bg-blue-50 dark:bg-blue-900/50 rounded-lg flex-shrink-0">
                        <MessageCircle className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      </div>
                    </div>
                  </div>

                  {/* Card - Indicação */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
                    <div className="flex items-center justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Indicado por</p>
                        {editandoIndicado ? (
                          <div className="mt-2 flex items-center gap-2">
                            <select
                              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white py-1.5 px-3 focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                              value={eleitor?.indicado_uid || ''}
                              onChange={(e) => atualizarIndicado(e.target.value)}
                            >
                              <option value="">Selecione um indicado</option>
                              {Array.isArray(indicados) && indicados.map((ind) => (
                                <option key={ind.uid} value={ind.uid}>
                                  {ind.nome}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() => setEditandoIndicado(false)}
                              className="p-2 flex-shrink-0 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                            >
                              <X className="w-5 h-5" />
                            </button>
                          </div>
                        ) : (
                          <div className="mt-1 flex items-center gap-2 min-w-0">
                            <p
                              className="text-xl font-semibold text-gray-900 dark:text-white truncate"
                              title={eleitor?.gbp_indicado?.nome ?? 'Sem indicado'}
                            >
                              {eleitor?.gbp_indicado?.nome ?? 'Sem indicado'}
                            </p>
                            <button
                              onClick={() => setEditandoIndicado(true)}
                              className="p-1 flex-shrink-0 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="p-2 bg-purple-50 dark:bg-purple-900/50 rounded-lg flex-shrink-0">
                        <Users className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                      </div>
                    </div>
                  </div>

                  {/* Card - Responsável */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 p-6">
                    <div className="flex items-center justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-500 dark:text-gray-400">Responsável</p>
                        <p
                          className="mt-1 text-xl font-semibold text-gray-900 dark:text-white truncate"
                          title={eleitor.responsavel || 'Nenhum'}
                        >
                          {/* Primeiro + segundo nome apenas — não quebra linha */}
                          {eleitor.responsavel
                            ? eleitor.responsavel.trim().split(/\s+/).slice(0, 2).join(' ')
                            : 'Nenhum'}
                        </p>
                      </div>
                      <div className="p-2 bg-yellow-50 dark:bg-yellow-900/50 rounded-lg flex-shrink-0">
                        <User className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
                      </div>
                    </div>
                  </div>

                </div>

                {/* Informações Pessoais */}
                <div className="space-y-8 w-full">
                  {/* Dados Pessoais */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 w-full">
                    <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="p-1.5 bg-blue-50 dark:bg-blue-900/50 rounded-lg">
                            <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          </div>
                          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Dados Pessoais</h2>
                        </div>
                        <button
                          onClick={() => toggleModal('personalOpen')}
                          className="p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                          title="Editar dados pessoais"
                        >
                          <Pencil className="w-5 h-5" />
                        </button>
                      </div>
                    </div>
                    {/* Reduzindo padding em mobile */}
                    <div className="p-3 sm:p-6">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Nome Completo</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.nome}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">CPF</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.cpf || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Nascimento</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">
                              {formatarData(eleitor.nascimento)}
                            </span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Gênero</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.genero || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Nome da Mãe</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.nome_mae || '-'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Contato */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 w-full">
                    <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="p-1.5 bg-green-50 dark:bg-green-900/50 rounded-lg">
                            <Phone className="w-4 h-4 text-green-600 dark:text-green-400" />
                          </div>
                          <h2 className="text-base font-semibold text-gray-900 dark:text-white">Contato</h2>
                        </div>
                        <button
                          onClick={() => toggleModal('contactOpen')}
                          className="p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                          title="Editar contato"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {/* Reduzindo padding em mobile */}
                    <div className="p-3 sm:p-6">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">WhatsApp</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.whatsapp || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Telefone</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.telefone || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Instagram</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.instagram || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Número do SUS</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.numero_do_sus || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Qtd. Adultos na Residência</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.quantidade_adultos_residencia || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Responsável pela Pessoa</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.responsavel_pelo_eleitor || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Confiabilidade do Voto</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.confiabilidade_do_voto || '-'}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Colégio Eleitoral</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.colegio_eleitoral || '-'}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Título de Eleitor */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 w-full">
                    <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                            Título de Eleitor
                          </h2>
                        </div>
                        <button
                          onClick={() => toggleModal('titleOpen')}
                          className="ml-2 p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                          title="Editar título de eleitor"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Reduzindo padding em mobile */}
                    <div className="p-3 sm:p-6 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-x-4 md:gap-y-1">
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Título de Eleitor</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.titulo}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Zona</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.zona}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Seção</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.secao}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Endereço */}
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 w-full">
                    <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/50 rounded-lg">
                            <MapPin className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                          </div>
                          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
                            Endereço
                          </h2>
                        </div>
                        <button
                          onClick={() => toggleModal('addressOpen')}
                          className="ml-2 p-1.5 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                          title="Editar endereço"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Reduzindo padding em mobile */}
                    <div className="p-3 sm:p-6">
                      <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
                        <div className="col-span-2 md:col-span-2 lg:col-span-3">
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Logradouro</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.logradouro}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Número</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.numero}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Complemento</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.complemento}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Bairro</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.bairro}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">CEP</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.cep}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">Cidade</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.cidade}</span>
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-gray-500 dark:text-gray-400 text-left">UF</label>
                          <div className="mt-1">
                            <span className="text-base text-gray-900 dark:text-white">{eleitor.uf}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <DocumentosAnexados
                    ax_rg_cnh={eleitor?.ax_rg_cnh}
                    ax_cpf={eleitor?.ax_cpf}
                    ax_cert_nascimento={eleitor?.ax_cert_nascimento}
                    ax_titulo={eleitor?.ax_titulo}
                    ax_comp_residencia={eleitor?.ax_comp_residencia}
                    ax_foto_3x4={eleitor?.ax_foto_3x4}
                  />

                </div>

                {/* Histórico Completo de Atendimentos */}
                <div className="space-y-8">
                  <div className="w-full">
                    <div className="px-6 py-5 border-t border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
                      <div className="flex items-center space-x-3">
                        <div className="p-2 bg-indigo-50 dark:bg-indigo-900/50 rounded-lg">
                          <MessageCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Histórico de Atendimentos</h2>
                        {atendimentos.length > 0 && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            {atendimentos.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {loadingAtendimentos ? (
                      <div className="p-8 text-center">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto" />
                      </div>
                    ) : atendimentos.length === 0 ? (
                      <div className="p-8 text-center bg-white dark:bg-gray-800 rounded-lg">
                        <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-indigo-100 dark:bg-indigo-900">
                          <MessageCircle className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-white">Nenhum atendimento</h3>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          Comece registrando o primeiro atendimento para este eleitor.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-hidden">
                        <ul className="space-y-4">
                          {atendimentos.map((atendimento) => (
                            <li key={atendimento.uid} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm hover:shadow-md transition-shadow">
                              <div className="px-4 md:px-6 py-5">
                                <div className="flex items-start space-x-4">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-3 md:space-y-0">
                                      <div className="flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2.5 flex-wrap">
                                            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-sm font-bold tracking-wide">
                                              #{atendimento.numero}
                                            </span>
                                            <Menu as="div" className="relative inline-block text-left">
                                              <Menu.Button 
                                                className={`inline-flex items-center px-3 py-1.5 rounded-full text-sm font-medium ${statusConfigs[atendimento.status as StatusType]?.color} transition-colors duration-150 ease-in-out hover:opacity-80`}
                                              >
                                                {statusConfigs[atendimento.status as StatusType]?.icon}
                                                <span className="ml-2">{atendimento.status}</span>
                                              </Menu.Button>
                                              <Menu.Items className="absolute left-0 z-10 mt-2 w-40 rounded-md bg-white dark:bg-gray-800 shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none">
                                                <div className="py-1">
                                                  {Object.entries(statusConfigs).map(([status, config]) => (
                                                    <Menu.Item key={status}>
                                                      {({ active }) => (
                                                        <button
                                                          onClick={() => handleStatusChange(atendimento.uid, status)}
                                                          className={`${active ? 'bg-gray-100 dark:bg-gray-700' : ''} ${status === atendimento.status ? 'bg-blue-50 dark:bg-blue-900' : ''} w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 flex items-center space-x-2`}
                                                        >
                                                          {config.icon}
                                                          <span>{status}</span>
                                                        </button>
                                                      )}
                                                    </Menu.Item>
                                                  ))}
                                                </div>
                                              </Menu.Items>
                                            </Menu>
                                          </div>
                                          <button
                                            onClick={() => {
                                              setAtendimentoToDelete(atendimento);
                                              toggleModal('deleteOpen');
                                            }}
                                            className="flex-shrink-0 p-1.5 text-gray-300 hover:text-red-500 dark:text-gray-600 dark:hover:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md"
                                            title="Excluir atendimento"
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </button>
                                        </div>
                                        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5">
                                          <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                                            <Calendar className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                                            {format(new Date(atendimento.data_atendimento), "dd 'de' MMMM 'às' HH:mm", { locale: ptBR })}
                                          </span>
                                          <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                                            <Tag className="w-3.5 h-3.5 text-purple-500 dark:text-purple-400" />
                                            {atendimento.gbp_categorias?.nome || '-'}
                                          </span>
                                          <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                                            <Users className="w-3.5 h-3.5 text-green-500 dark:text-green-400" />
                                            Indicado: {atendimento.indicado || 'Nenhum'}
                                          </span>
                                          <span className="inline-flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                                            <User className="w-3.5 h-3.5 text-orange-500 dark:text-orange-400" />
                                            Resp.: {atendimento.responsavel || 'Nenhum'}
                                          </span>
                                        </div>
                                        {/* Descrição do Atendimento */}
                                        <div className="mt-4">
                                          <span className="block text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-1.5">
                                            Descrição
                                          </span>
                                          <div className="relative rounded-lg border-l-4 border-indigo-300 dark:border-indigo-600 bg-gray-50 dark:bg-gray-700/30 px-4 py-3">
                                            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap pr-8">
                                              {atendimento.descricao || 'Sem descrição'}
                                            </p>
                                            <button
                                              onClick={() => handleEditDescricao(atendimento)}
                                              className="absolute top-2 right-2 p-1.5 rounded-md text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors"
                                              title="Editar descrição"
                                            >
                                              <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </div>
                                        {/* Observações do Atendimento */}
                                        <div className="mt-5 border-t border-gray-100 dark:border-gray-700 pt-4">
                                          <div className="flex items-center justify-between">
                                            <div className="flex items-center space-x-2">
                                              <div className="p-1.5 bg-amber-100 dark:bg-amber-900/40 rounded-lg">
                                                <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                                              </div>
                                              <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                                                Observações
                                              </span>
                                              <span className="inline-flex items-center justify-center min-w-[1.5rem] px-1.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                                                {atendimento.observacoes?.length || 0}
                                              </span>
                                            </div>
                                            <button
                                              onClick={() => setObsComposerOpen(prev => ({ ...prev, [atendimento.uid]: !prev[atendimento.uid] }))}
                                              className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors"
                                            >
                                              <Plus className="w-3.5 h-3.5" />
                                              <span>Adicionar</span>
                                            </button>
                                          </div>

                                          {/* Nova observação */}
                                          {obsComposerOpen[atendimento.uid] && (
                                            <div className="flex items-start space-x-2 mt-3">
                                              <textarea
                                                rows={2}
                                                value={novaObservacao[atendimento.uid] || ''}
                                                onChange={(e) => setNovaObservacao(prev => ({ ...prev, [atendimento.uid]: e.target.value }))}
                                                placeholder="Escreva uma nova observação..."
                                                autoFocus
                                                className="flex-1 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-800 dark:text-gray-200 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
                                              />
                                              <button
                                                onClick={() => handleAddObservacao(atendimento.uid)}
                                                disabled={!(novaObservacao[atendimento.uid] || '').trim() || savingObservacao[atendimento.uid]}
                                                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-600 text-white text-sm font-medium transition-colors disabled:cursor-not-allowed"
                                              >
                                                {savingObservacao[atendimento.uid] ? (
                                                  <div className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                                ) : (
                                                  <Send className="w-4 h-4" />
                                                )}
                                                <span className="hidden sm:inline">Salvar</span>
                                              </button>
                                            </div>
                                          )}

                                          {/* Lista de observações — 3 mais recentes sempre visíveis */}
                                          {atendimento.observacoes && atendimento.observacoes.length > 0 ? (
                                            <div className="mt-3">
                                              <div className="space-y-2.5">
                                                {(expandedObservations[atendimento.uid]
                                                  ? atendimento.observacoes
                                                  : atendimento.observacoes.slice(-3)
                                                ).map((obs) => (
                                                  <div key={obs.uid} className="rounded-lg border border-gray-100 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-700/40 px-3.5 py-3">
                                                    <div className="flex items-center justify-between gap-2">
                                                      <div className="flex items-center gap-2 min-w-0">
                                                        <div className="h-6 w-6 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center flex-shrink-0">
                                                          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                                                            {nomeCurto(obs.responsavel_nome).split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()}
                                                          </span>
                                                        </div>
                                                        <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                                                          {nomeCurto(obs.responsavel_nome)}
                                                        </span>
                                                        <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0">
                                                          {format(new Date(obs.created_at), "dd/MM/yy 'às' HH:mm", { locale: ptBR })}
                                                        </span>
                                                      </div>
                                                        {editingObservacaoUid !== obs.uid && (
                                                          <Menu as="div" className="relative inline-block text-left flex-shrink-0">
                                                            <Menu.Button
                                                              className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 rounded-md transition-colors"
                                                              title="Opções"
                                                            >
                                                              <MoreVertical className="w-4 h-4" />
                                                            </Menu.Button>
                                                            <Menu.Items className="absolute right-0 z-10 mt-1 w-36 origin-top-right rounded-lg bg-white dark:bg-gray-800 shadow-lg ring-1 ring-black ring-opacity-5 dark:ring-gray-600 focus:outline-none overflow-hidden">
                                                              <div className="py-1">
                                                                <Menu.Item>
                                                                  {({ active }) => (
                                                                    <button
                                                                      onClick={() => { setEditingObservacaoUid(obs.uid); setObservacaoEditTemp(obs.observacao); }}
                                                                      className={`${active ? 'bg-gray-100 dark:bg-gray-700' : ''} w-full text-left px-3.5 py-2 text-sm text-gray-700 dark:text-gray-200 flex items-center space-x-2`}
                                                                    >
                                                                      <Pencil className="w-3.5 h-3.5" />
                                                                      <span>Editar</span>
                                                                    </button>
                                                                  )}
                                                                </Menu.Item>
                                                                <Menu.Item>
                                                                  {({ active }) => (
                                                                    <button
                                                                      onClick={() => setObservacaoToDelete({ atendimentoUid: atendimento.uid, observacaoUid: obs.uid, texto: obs.observacao })}
                                                                      className={`${active ? 'bg-red-50 dark:bg-red-900/20' : ''} w-full text-left px-3.5 py-2 text-sm text-red-600 dark:text-red-400 flex items-center space-x-2`}
                                                                    >
                                                                      <Trash2 className="w-3.5 h-3.5" />
                                                                      <span>Excluir</span>
                                                                    </button>
                                                                  )}
                                                                </Menu.Item>
                                                              </div>
                                                            </Menu.Items>
                                                          </Menu>
                                                        )}
                                                      </div>
                                                      {editingObservacaoUid === obs.uid ? (
                                                        <div className="mt-2.5 space-y-2">
                                                          <textarea
                                                            rows={2}
                                                            value={observacaoEditTemp}
                                                            onChange={(e) => setObservacaoEditTemp(e.target.value)}
                                                            autoFocus
                                                            className="w-full rounded-lg border border-indigo-300 dark:border-indigo-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
                                                          />
                                                          <div className="flex items-center justify-end space-x-2">
                                                            <button
                                                              onClick={() => { setEditingObservacaoUid(null); setObservacaoEditTemp(''); }}
                                                              className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                                                            >
                                                              <X className="w-3.5 h-3.5" />
                                                              <span>Cancelar</span>
                                                            </button>
                                                            <button
                                                              onClick={() => handleSaveObservacaoEdit(atendimento.uid, obs.uid)}
                                                              disabled={!observacaoEditTemp.trim() || savingObservacao[atendimento.uid]}
                                                              className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 dark:disabled:bg-gray-600 text-white text-xs font-medium transition-colors disabled:cursor-not-allowed"
                                                            >
                                                              <Check className="w-3.5 h-3.5" />
                                                              <span>Salvar</span>
                                                            </button>
                                                          </div>
                                                        </div>
                                                      ) : (
                                                        <p className="mt-2 text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap pl-8">
                                                          {obs.observacao}
                                                        </p>
                                                      )}
                                                    </div>
                                                  ))}
                                                </div>
                                                {atendimento.observacoes.length > 3 && (
                                                  <button
                                                    onClick={() => setExpandedObservations(prev => ({ ...prev, [atendimento.uid]: !prev[atendimento.uid] }))}
                                                    className="mt-2.5 inline-flex items-center space-x-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
                                                  >
                                                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expandedObservations[atendimento.uid] ? 'rotate-180' : ''}`} />
                                                    <span>
                                                      {expandedObservations[atendimento.uid]
                                                        ? 'Ver menos'
                                                        : `Ver mais ${atendimento.observacoes.length - 3} ${atendimento.observacoes.length - 3 === 1 ? 'observação' : 'observações'}`}
                                                    </span>
                                                  </button>
                                                )}
                                              </div>
                                          ) : (
                                            <p className="mt-3 text-sm text-gray-400 dark:text-gray-500 pl-1">
                                              Nenhuma observação registrada ainda.
                                            </p>
                                          )}
                                        </div>
                                        {/* Anexos do Atendimento */}
                                        <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-4">
                                          <div className="flex items-start space-x-3">
                                            <div className={`flex-shrink-0 p-2 rounded-lg ${atendimento.anexos && atendimento.anexos.length > 0 ? 'bg-blue-100 dark:bg-blue-900/50' : 'bg-gray-100 dark:bg-gray-700'}`}>
                                              <Paperclip className={`w-5 h-5 ${atendimento.anexos && atendimento.anexos.length > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400 dark:text-gray-500'}`} />
                                            </div>
                                            <div className="flex-1">
                                              <button
                                                onClick={() => setExpandedAnexos(prev => ({
                                                  ...prev,
                                                  [atendimento.uid]: !prev[atendimento.uid]
                                                }))}
                                                className="w-full flex items-center justify-between p-2 hover:bg-gray-50 dark:hover:bg-gray-700/50 rounded-lg group transition-colors"
                                              >
                                                <div className="flex items-center space-x-2">
                                                  <span className={`text-base font-semibold ${atendimento.anexos && atendimento.anexos.length > 0 ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}>
                                                    Anexos
                                                  </span>
                                                  {atendimento.anexos && atendimento.anexos.length > 0 && (
                                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300">
                                                      {atendimento.anexos.length}
                                                    </span>
                                                  )}
                                                </div>
                                                <div className={`p-1 rounded-full bg-gray-100 dark:bg-gray-700 transform transition-transform ${
                                                  expandedAnexos[atendimento.uid] ? 'rotate-180' : ''
                                                }`}>
                                                  <ChevronDown className="w-5 h-5 text-gray-600 dark:text-gray-300" />
                                                </div>
                                              </button>
                                              {expandedAnexos[atendimento.uid] ? (
                                                <div className="mt-3 space-y-2">
                                                  {/* Upload de arquivo */}
                                                  <div>
                                                    <label className="relative flex items-center justify-center w-full h-12 px-4 transition bg-white border-2 border-blue-300 border-dashed rounded-lg appearance-none cursor-pointer hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 focus:outline-none">
                                                      <span className="flex items-center space-x-2">
                                                        <Upload className="w-5 h-5 text-blue-500" />
                                                        <span className="text-sm font-medium text-blue-600 dark:text-blue-400">
                                                          {uploadingAnexo[atendimento.uid] ? 'Enviando...' : 'Adicionar anexo'}
                                                        </span>
                                                      </span>
                                                      <input
                                                        type="file"
                                                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                        onChange={(e) => handleFileUpload(e, atendimento.uid)}
                                                        disabled={uploadingAnexo[atendimento.uid]}
                                                      />
                                                    </label>
                                                  </div>
                                                  {/* Lista de anexos */}
                                                  {atendimento.anexos && atendimento.anexos.length > 0 ? (
                                                    <div className="space-y-2">
                                                      {atendimento.anexos.map((anexo, index) => (
                                                        <div
                                                          key={index}
                                                          className="flex items-center justify-between p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                                                        >
                                                          <div className="flex items-center space-x-3 flex-1 min-w-0">
                                                            <div className="flex-shrink-0 p-1.5 bg-blue-100 dark:bg-blue-900/50 rounded">
                                                              <Paperclip className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                              <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                                                                {anexo.nome || 'Arquivo sem nome'}
                                                              </p>
                                                              <p className="text-xs text-gray-500 dark:text-gray-400">
                                                                {anexo.tamanho ? formatFileSize(anexo.tamanho) : 'Tamanho desconhecido'}
                                                              </p>
                                                            </div>
                                                          </div>
                                                          <div className="flex items-center space-x-2 flex-shrink-0">
                                                            <a
                                                              href={anexo.url}
                                                              target="_blank"
                                                              rel="noopener noreferrer"
                                                              className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                                                            >
                                                              Abrir
                                                            </a>
                                                            <button
                                                              onClick={() => openDeleteAnexoModal(atendimento.uid, anexo, index)}
                                                              className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                                              title="Remover anexo"
                                                            >
                                                              <Trash2 className="h-4 w-4" />
                                                            </button>
                                                          </div>
                                                        </div>
                                                      ))}
                                                    </div>
                                                  ) : (
                                                    <div className="text-center py-4 bg-gray-50 dark:bg-gray-700/30 rounded-lg">
                                                      <Paperclip className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                                                      <p className="text-sm text-gray-500 dark:text-gray-400">
                                                        Nenhum anexo registrado
                                                      </p>
                                                    </div>
                                                  )}
                                                </div>
                                              ) : atendimento.anexos && atendimento.anexos.length > 0 ? (
                                                <div className="mt-2 flex items-center space-x-2 text-sm text-blue-600 dark:text-blue-400">
                                                  <Paperclip className="w-4 h-4" />
                                                  <span>Clique para ver {atendimento.anexos.length} anexo{atendimento.anexos.length > 1 ? 's' : ''}</span>
                                                </div>
                                              ) : null}
                                            </div>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {/* Seção de Demandas de Rua */}
                <div className="space-y-8">
                  <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 w-full">
                    <div className="px-6 py-5 border-b border-gray-200 dark:border-gray-700">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center space-x-3">
                          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/50 rounded-lg">
                            <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                          </div>
                          <h3 className="text-lg font-medium text-gray-900 dark:text-white">Demandas</h3>
                        </div>
                      </div>
                    </div>

                    {loadingOficios ? (
                      <div className="p-8 text-center">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600 mx-auto" />
                      </div>
                    ) : oficios.length === 0 ? (
                      <div className="p-8 text-center">
                        <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-indigo-100 dark:bg-indigo-900">
                          <FileText className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
                        </div>
                        <h3 className="mt-2 text-sm font-medium text-gray-900 dark:text-white">Nenhuma demanda encontrada</h3>
                        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                          {eleitor?.cpf
                            ? 'Nenhuma demanda de rua encontrada para o CPF desta pessoa.'
                            : 'Esta pessoa não possui CPF cadastrado para vincular demandas.'}
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-hidden">
                        <ul className="divide-y divide-gray-200 dark:divide-gray-700">
                          {oficios.map((oficio) => (
                            <li key={oficio.uid} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                              <div className="px-4 md:px-6 py-4">
                                <div className="flex items-start space-x-3">
                                  <div className="flex-shrink-0 hidden md:block">
                                    <div className="h-10 w-10 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
                                      <FileText className="h-6 w-6 text-gray-500 dark:text-gray-400" />
                                    </div>
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-2 md:space-y-0">
                                      <div className="flex-1">
                                        <div className="flex items-center justify-between">
                                          <div className="flex flex-col md:flex-row md:items-center space-y-2 md:space-y-0 md:space-x-3">
                                            <span className="text-sm font-medium text-gray-900 dark:text-white">
                                              {oficio.numero_oficio || 'Sem número'}
                                            </span>
                                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                                              oficio.status === 'Concluído' ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300' :
                                              oficio.status === 'Em Andamento' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300' :
                                              'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300'
                                            }`}>
                                              {oficio.status || 'Pendente'}
                                            </span>
                                          </div>
                                        </div>
                                        <div className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                                          <p className="whitespace-pre-line">{oficio.descricao || 'Sem descrição'}</p>
                                        </div>
                                        
                                        {oficio.descricao_do_problema && (
                                          <div className="mt-2">
                                            <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Descrição do Problema:</h4>
                                            <div className="bg-gray-50 dark:bg-gray-700 p-3 rounded-md">
                                              <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-line">
                                                {oficio.descricao_do_problema}
                                              </p>
                                            </div>
                                          </div>
                                        )}
                                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500 dark:text-gray-400">
                                          <div className="flex items-center">
                                            <Calendar className="flex-shrink-0 mr-1.5 h-4 w-4" />
                                            <span>
                                              {oficio.data_solicitacao ? 
                                                new Date(oficio.data_solicitacao).toLocaleDateString('pt-BR') : 
                                                'Data não informada'}
                                            </span>
                                          </div>
                                          {oficio.responsavel_nome && (
                                            <div className="flex items-center">
                                              <UserCircle className="flex-shrink-0 mr-1.5 h-4 w-4" />
                                              <span>{oficio.responsavel_nome}</span>
                                            </div>
                                          )}
                                          {oficio.tipo_de_demanda && (
                                            <div className="flex items-center">
                                              <Tag className="flex-shrink-0 mr-1.5 h-4 w-4" />
                                              <span>{oficio.tipo_de_demanda}</span>
                                            </div>
                                          )}
                                        </div>
                                        
                                        {/* Campos adicionais */}
                                        <div className="mt-3 space-y-2 text-xs">
                                          {oficio.url_oficio_protocolado && (
                                            <div className="flex items-start">
                                              <span className="font-medium text-gray-700 dark:text-gray-300 w-32 flex-shrink-0">Ofício:</span>
                                              <a 
                                                href={oficio.url_oficio_protocolado} 
                                                target="_blank" 
                                                rel="noopener noreferrer"
                                                className="text-blue-600 dark:text-blue-400 hover:underline break-all"
                                              >
                                                {oficio.url_oficio_protocolado}
                                              </a>
                                            </div>
                                          )}
                                          
                                          {oficio.fotos_do_problema && (
                                            <div className="flex flex-col">
                                              <span className="font-medium text-gray-700 dark:text-gray-300 mb-1">Fotos:</span>
                                              <div className="flex flex-wrap gap-2">
                                                {Array.isArray(oficio.fotos_do_problema) ? (
                                                  oficio.fotos_do_problema.map((foto, index) => (
                                                    <a 
                                                      key={index} 
                                                      href={foto} 
                                                      target="_blank" 
                                                      rel="noopener noreferrer"
                                                      className="inline-block"
                                                    >
                                                      <img 
                                                        src={foto} 
                                                        alt={`Foto do problema ${index + 1}`}
                                                        className="h-16 w-16 object-cover rounded border border-gray-200 dark:border-gray-600"
                                                      />
                                                    </a>
                                                  ))
                                                ) : (
                                                  <a 
                                                    href={oficio.fotos_do_problema} 
                                                    target="_blank" 
                                                    rel="noopener noreferrer"
                                                    className="inline-block"
                                                  >
                                                    <img 
                                                      src={oficio.fotos_do_problema} 
                                                      alt="Foto do problema"
                                                      className="h-16 w-16 object-cover rounded border border-gray-200 dark:border-gray-600"
                                                    />
                                                  </a>
                                                )}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Botão flutuante de novo atendimento (apenas mobile) */}
      <div className="fixed bottom-6 right-6 md:hidden">
        <button
          onClick={() => navigate(`/app/atendimentos/novo?eleitor=${effectiveUid}`)}
          className="w-14 h-14 bg-primary-600 hover:bg-primary-700 text-white rounded-full shadow-lg flex items-center justify-center transition-colors duration-200"
          aria-label="Novo Atendimento"
        >
          <PlusSquare className="h-6 w-6" />
        </button>
      </div>

      {/* Modal de edição de dados pessoais */}
      <Transition appear show={modalState.personalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => toggleModal('personalOpen')}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-xl transform overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-xl transition-all">
                  {/* Header */}
                  <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700">
                    <Dialog.Title
                      as="h3"
                      className="text-xl font-semibold text-gray-900 dark:text-white flex items-center"
                    >
                      <UserCircle className="w-6 h-6 mr-2.5 text-blue-500 flex-shrink-0" />
                      <span>Editar Dados Pessoais</span>
                    </Dialog.Title>
                    <button
                      onClick={() => toggleModal('personalOpen')}
                      className="flex items-center justify-center w-8 h-8 rounded-lg text-gray-400 hover:text-gray-500 dark:hover:text-gray-300"
                    >
                      <span className="sr-only">Fechar</span>
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Content */}
                  <div className="px-6 py-5">
                    <form className="flex flex-col space-y-4">
                      {/* Nome Completo */}
                      <div className="flex flex-col">
                        <label htmlFor="nome" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Nome Completo
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <UserCircle className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="nome"
                            name="nome"
                            value={formData.nome}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o nome completo"
                          />
                        </div>
                      </div>

                      {/* CPF e Nascimento */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col">
                          <label htmlFor="cpf" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            CPF
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <FileText className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="cpf"
                              name="cpf"
                              value={formData.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')}
                              onChange={(e) => {
                                const valor = e.target.value.replace(/\D/g, '');
                                handleInputChange({
                                  target: {
                                    name: 'cpf',
                                    value: valor
                                  }
                                });
                              }}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite o CPF"
                              maxLength={14}
                            />
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label htmlFor="nascimento" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Nascimento
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <CalendarIcon className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              id="nascimento"
                              name="nascimento"
                              placeholder="DD-MM-AAAA"
                              maxLength={10}
                              value={formData.nascimento}
                              onChange={(e) => {
                                const valor = e.target.value;
                                const apenasNumeros = valor.replace(/\D/g, '');
                                
                                let dataFormatada = '';
                                
                                if (apenasNumeros.length <= 2) {
                                  dataFormatada = apenasNumeros;
                                } else if (apenasNumeros.length <= 4) {
                                  dataFormatada = `${apenasNumeros.slice(0, 2)}-${apenasNumeros.slice(2)}`;
                                } else {
                                  const dia = apenasNumeros.slice(0, 2);
                                  const mes = apenasNumeros.slice(2, 4);
                                  const ano = apenasNumeros.slice(4, 8);
                                  dataFormatada = `${dia}-${mes}-${ano}`;
                                }
                                
                                handleInputChange({
                                  target: {
                                    name: 'nascimento',
                                    value: dataFormatada
                                  }
                                });
                              }}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Gênero e Nome da Mãe */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col">
                          <label htmlFor="genero" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Gênero
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <Users2 className="h-5 w-5 text-gray-400" />
                            </div>
                            <select
                              id="genero"
                              name="genero"
                              value={formData.genero}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-10 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out appearance-none"
                            >
                              <option value="">Selecione o gênero</option>
                              <option value="Masculino">Masculino</option>
                              <option value="Feminino">Feminino</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                              <ChevronDown className="h-5 w-5 text-gray-400" />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label htmlFor="nome_mae" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Nome da Mãe
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <UserRound className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="nome_mae"
                              name="nome_mae"
                              value={formData.nome_mae}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite o nome da mãe"
                            />
                          </div>
                        </div>
                      </div>
                    </form>
                  </div>

                  {/* Footer */}
                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-800/50 border-t border-gray-200 dark:border-gray-700 gap-3">
                    <button
                      type="button"
                      className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                      onClick={() => toggleModal('personalOpen')}
                    >
                      <X className="w-4 h-4 mr-2" />
                      Cancelar
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                      onClick={handleSaveChanges}
                    >
                      <Save className="w-4 h-4 mr-2" />
                      Salvar alterações
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de edição de contato */}
      <Transition appear show={modalState.contactOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => toggleModal('contactOpen')}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-xl transform overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-xl transition-all">
                  {/* Header */}
                  <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700">
                    <Dialog.Title
                      as="h3"
                      className="text-xl font-semibold text-gray-900 dark:text-white flex items-center"
                    >
                      <Phone className="h-6 w-6 mr-2" />
                      Editar Contato
                    </Dialog.Title>
                    <button
                      type="button"
                      className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300"
                      onClick={() => toggleModal('contactOpen')}
                    >
                      <span className="sr-only">Fechar</span>
                      <X className="h-6 w-6" />
                    </button>
                  </div>

                  {/* Content */}
                  <div className="px-6 py-5">
                    <form className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* WhatsApp */}
                      <div className="flex flex-col">
                        <label htmlFor="whatsapp" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          WhatsApp
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <MessageCircle className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="whatsapp"
                            name="whatsapp"
                            value={formData.whatsapp}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o WhatsApp"
                          />
                        </div>
                      </div>

                      {/* Telefone */}
                      <div className="flex flex-col">
                        <label htmlFor="telefone" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Telefone
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Phone className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="telefone"
                            name="telefone"
                            value={formData.telefone}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o telefone"
                          />
                        </div>
                      </div>

                      {/* Instagram */}
                      <div className="flex flex-col">
                        <label htmlFor="instagram" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Instagram
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <svg className="h-5 w-5 text-gray-400" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                              <path fillRule="evenodd" d="M12.315 2c2.43 0 2.784.013 3.808.06 1.064.049 1.791.218 2.427.465a4.902 4.902 0 011.772 1.153 4.902 4.902 0 011.153 1.772c.247.636.416 1.363.465 2.427.048 1.067.06 1.407.06 4.123v.08c0 2.643-.012 2.987-.06 4.043-.049 1.064-.218 1.791-.465 2.427a4.902 4.902 0 01-1.153 1.772 4.902 4.902 0 01-1.772 1.153c-.636.247-1.363.415-2.427.465-1.067.048-1.407.06-4.123.06h-.08c-2.643 0-2.987-.012-4.043-.06-1.064-.049-1.791-.218-2.427-.465a4.902 4.902 0 01-1.772-1.153 4.902 4.902 0 01-1.153-1.772c-.247-.636-.415-1.363-.465-2.427-.047-1.024-.06-1.379-.06-3.808v-.63c0-2.43.013-2.784.06-3.808.049-1.064.218-1.791.465-2.427a4.902 4.902 0 011.153-1.772A4.902 4.902 0 015.45 2.525c.636-.247 1.363-.416 2.427-.465C8.901 2.013 9.256 2 11.685 2h.63zm-.081 1.802h-.468c-2.456 0-2.784.011-3.807.058-.975.045-1.504.207-1.857.344-.467.182-.8.398-1.15.748-.35.35-.566.683-.748 1.15-.137.353-.3.882-.344 1.857-.047 1.023-.058 1.351-.058 3.807v.468c0 2.456.011 2.784.058 3.807.045.975.207 1.504.344 1.857.182.466.399.8.749 1.15.35.35.683.566 1.15.748.353.137.882.3 1.857.344 1.054.048 1.37.058 4.041.058h.08c2.597 0 2.917-.01 3.96-.058.976-.045 1.505-.207 1.858-.344.466-.182.8-.398 1.15-.748.35-.35.566-.683.748-1.15.137-.353.3-.882.344-1.857.048-1.055.058-1.37.058-4.041v-.08c0-2.597-.01-2.917-.058-3.96-.045-.976-.207-1.505-.344-1.858a3.097 3.097 0 00-.748-1.15 3.098 3.098 0 00-1.15-.748c-.353-.137-.882-.3-1.857-.344-1.023-.047-1.351-.058-3.807-.058zM12 6.865a5.135 5.135 0 110 10.27 5.135 5.135 0 010-10.27zm0 1.802a3.333 3.333 0 100 6.666 3.333 3.333 0 000-6.666zm5.338-3.205a1.2 1.2 0 110 2.4 1.2 1.2 0 010-2.4z" clipRule="evenodd" />
                            </svg>
                          </div>
                          <input
                            type="text"
                            id="instagram"
                            name="instagram"
                            value={formData.instagram || ''}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="@usuario"
                          />
                        </div>
                      </div>

                      {/* Número do SUS */}
                      <div className="flex flex-col">
                        <label htmlFor="numero_do_sus" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Número do SUS
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                          </div>
                          <input
                            type="text"
                            id="numero_do_sus"
                            name="numero_do_sus"
                            value={formData.numero_do_sus || ''}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="000 0000 0000 0000"
                          />
                        </div>
                      </div>

                      {/* Quantidade de Adultos na Residência */}
                      <div className="flex flex-col">
                        <label htmlFor="quantidade_adultos_residencia" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Qtd. Adultos na Residência
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Users className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="number"
                            id="quantidade_adultos_residencia"
                            name="quantidade_adultos_residencia"
                            value={formData.quantidade_adultos_residencia || ''}
                            onChange={handleInputChange}
                            min="0"
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="0"
                          />
                        </div>
                      </div>

                      {/* Responsável pelo Eleitor */}
                      <div className="flex flex-col">
                        <label htmlFor="responsavel_pelo_eleitor" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Responsável pelo Eleitor
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <User className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="responsavel_pelo_eleitor"
                            name="responsavel_pelo_eleitor"
                            value={formData.responsavel_pelo_eleitor || ''}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Nome do responsável"
                          />
                        </div>
                      </div>

                      {/* Confiabilidade do Voto */}
                      <div className="flex flex-col">
                        <label htmlFor="confiabilidade_do_voto" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Confiabilidade do Voto
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          </div>
                          <select
                            id="confiabilidade_do_voto"
                            name="confiabilidade_do_voto"
                            value={formData.confiabilidade_do_voto || ''}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                          >
                            <option value="">Selecione uma opção</option>
                            <option value="Frio">Frio</option>
                            <option value="Indeciso">Indeciso</option>
                            <option value="Morno">Morno</option>
                            <option value="Quente">Quente</option>
                            <option value="Convicto">Convicto</option>
                            <option value="Fiel">Fiel</option>
                            <option value="Multiplicador">Multiplicador</option>
                          </select>
                        </div>
                      </div>

                      {/* Colégio Eleitoral */}
                      <div className="flex flex-col">
                        <label htmlFor="colegio_eleitoral" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Colégio Eleitoral
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <svg className="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                            </svg>
                          </div>
                          <input
                            type="text"
                            id="colegio_eleitoral"
                            name="colegio_eleitoral"
                            value={formData.colegio_eleitoral || ''}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Nome do colégio eleitoral"
                          />
                        </div>
                      </div>
                    </form>
                  </div>

                  {/* Footer */}
                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 border-t border-gray-200 dark:border-gray-700">
                    <div className="flex flex-row-reverse gap-3">
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={handleSaveContact}
                      >
                        Salvar alterações
                      </button>
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 rounded-lg border border-gray-300 dark:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={() => toggleModal('contactOpen')}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de edição de título de eleitor */}
      <Transition appear show={modalState.titleOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => toggleModal('titleOpen')}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-xl transform overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-xl transition-all">
                  {/* Header */}
                  <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700">
                    <Dialog.Title
                      as="h3"
                      className="text-xl font-semibold text-gray-900 dark:text-white flex items-center"
                    >
                      <Vote className="h-6 w-6 mr-2" />
                      Editar Título de Eleitor
                    </Dialog.Title>
                    <button
                      type="button"
                      className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300"
                      onClick={() => toggleModal('titleOpen')}
                    >
                      <span className="sr-only">Fechar</span>
                      <X className="h-6 w-6" />
                    </button>
                  </div>

                  {/* Content */}
                  <div className="px-6 py-5">
                    <form className="flex flex-col space-y-4">
                      {/* Título de Eleitor */}
                      <div className="flex flex-col">
                        <label htmlFor="titulo" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Título de Eleitor
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Vote className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="titulo"
                            name="titulo"
                            value={formData.titulo}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o título de eleitor"
                          />
                        </div>
                      </div>

                      {/* Zona e Seção */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col">
                          <label htmlFor="zona" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Zona
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="zona"
                              name="zona"
                              value={formData.zona}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite a zona"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label htmlFor="secao" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Seção
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="secao"
                              name="secao"
                              value={formData.secao}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite a seção"
                            />
                          </div>
                        </div>
                      </div>
                    </form>
                  </div>

                  {/* Footer */}
                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 border-t border-gray-200 dark:border-gray-700">
                    <div className="flex flex-row-reverse gap-3">
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={handleSaveTitle}
                      >
                        Salvar alterações
                      </button>
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 rounded-lg border border-gray-300 dark:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={() => toggleModal('titleOpen')}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de edição de endereço */}
      <Transition appear show={modalState.addressOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => toggleModal('addressOpen')}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-xl transform overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-xl transition-all">
                  {/* Header */}
                  <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200 dark:border-gray-700">
                    <Dialog.Title
                      as="h3"
                      className="text-xl font-semibold text-gray-900 dark:text-white flex items-center"
                    >
                      <MapPin className="h-6 w-6 mr-2" />
                      Editar Endereço
                    </Dialog.Title>
                    <button
                      type="button"
                      className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300"
                      onClick={() => toggleModal('addressOpen')}
                    >
                      <span className="sr-only">Fechar</span>
                      <X className="h-6 w-6" />
                    </button>
                  </div>

                  {/* Content */}
                  <div className="px-6 py-5">
                    <form className="flex flex-col space-y-4">
                      {/* CEP */}
                      <div className="flex flex-col">
                        <label htmlFor="cep" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          CEP
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <MapPin className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="cep"
                            name="cep"
                            value={formData.cep}
                            onChange={handleInputChange}
                            onBlur={handleCepBlur}
                            maxLength={9}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o CEP"
                          />
                        </div>
                      </div>

                      {/* Logradouro */}
                      <div className="flex flex-col">
                        <label htmlFor="logradouro" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Logradouro
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <MapPin className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="logradouro"
                            name="logradouro"
                            value={formData.logradouro}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o logradouro"
                          />
                        </div>
                      </div>

                      {/* Número e Complemento */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col">
                          <label htmlFor="numero" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Número
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="numero"
                              name="numero"
                              value={formData.numero}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite o número"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label htmlFor="complemento" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Complemento
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="complemento"
                              name="complemento"
                              value={formData.complemento}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite o complemento"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Bairro */}
                      <div className="flex flex-col">
                        <label htmlFor="bairro" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                          Bairro
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <MapPin className="h-5 w-5 text-gray-400" />
                          </div>
                          <input
                            type="text"
                            id="bairro"
                            name="bairro"
                            value={formData.bairro}
                            onChange={handleInputChange}
                            className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                            placeholder="Digite o bairro"
                          />
                        </div>
                      </div>

                      {/* Cidade e UF */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col">
                          <label htmlFor="cidade" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            Cidade
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="cidade"
                              name="cidade"
                              value={formData.cidade}
                              onChange={handleInputChange}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="Digite a cidade"
                            />
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label htmlFor="uf" className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1 text-left block">
                            UF
                          </label>
                          <div className="relative">
                            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                              <MapPin className="h-5 w-5 text-gray-400" />
                            </div>
                            <input
                              type="text"
                              id="uf"
                              name="uf"
                              value={formData.uf}
                              onChange={handleInputChange}
                              maxLength={2}
                              className="block w-full pl-10 pr-3 py-2.5 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                              placeholder="UF"
                            />
                          </div>
                        </div>
                      </div>
                    </form>
                  </div>

                  {/* Footer */}
                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 border-t border-gray-200 dark:border-gray-700">
                    <div className="flex flex-row-reverse gap-3">
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={handleSaveAddress}
                      >
                        Salvar alterações
                      </button>
                      <button
                        type="button"
                        className="inline-flex justify-center items-center px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 rounded-lg border border-gray-300 dark:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-150 ease-in-out"
                        onClick={() => toggleModal('addressOpen')}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de Confirmação de Exclusão */}
      <Transition appear show={modalState.deleteOpen} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => toggleModal('deleteOpen')}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="relative">
                    {/* Cabeçalho */}
                    <div className="px-6 pt-6">
                      <div className="flex items-center justify-center w-12 h-12 mx-auto bg-red-100 dark:bg-red-900/20 rounded-full">
                        <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                      </div>
                      
                      <Dialog.Title className="mt-4 text-lg font-semibold text-gray-900 dark:text-white text-center">
                        Excluir Atendimento
                      </Dialog.Title>
                    </div>

                    {/* Detalhes do Atendimento */}
                    <div className="px-6 mt-4">
                      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <Tag className="w-4 h-4 text-gray-400" />
                            <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Categoria
                            </span>
                          </div>
                          <span className="text-sm font-medium text-gray-900 dark:text-white">
                            {atendimentoToDelete?.gbp_categorias?.nome}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <Calendar className="w-4 h-4 text-gray-400" />
                            <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Data
                            </span>
                          </div>
                          <span className="text-sm font-medium text-gray-900 dark:text-white">
                            {atendimentoToDelete?.data_atendimento && format(new Date(atendimentoToDelete.data_atendimento), "dd 'de' MMM 'às' HH:mm", { locale: ptBR })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <Clock className="w-4 h-4 text-gray-400" />
                            <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Status
                            </span>
                          </div>
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusConfigs[atendimentoToDelete?.status as StatusType]?.color} transition-colors duration-150 ease-in-out`}>
                            {statusConfigs[atendimentoToDelete?.status as StatusType]?.icon}
                            <span className="ml-1">{atendimentoToDelete?.status}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Mensagem de Confirmação */}
                    <div className="px-6 py-4 mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
                        Tem certeza que deseja excluir este atendimento?
                        <br />
                        <span className="font-medium">Esta ação não pode ser desfeita.</span>
                      </p>
                    </div>

                    {/* Botões */}
                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex justify-end space-x-3">
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={() => toggleModal('deleteOpen')}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={handleDeleteAtendimento}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de confirmação de exclusão de anexo */}
      <Transition appear show={deleteAnexoModalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-[10000]" onClose={() => setDeleteAnexoModalOpen(false)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="relative">
                    {/* Cabeçalho */}
                    <div className="px-6 pt-6">
                      <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/50">
                        <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                      </div>
                      
                      <Dialog.Title className="mt-4 text-lg font-semibold text-gray-900 dark:text-white text-center">
                        Excluir Anexo
                      </Dialog.Title>
                    </div>

                    {/* Mensagem de Confirmação */}
                    <div className="px-6 py-4 mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
                        Tem certeza que deseja excluir o anexo <strong>"{anexoToDelete?.anexo?.nome || 'Arquivo sem nome'}"</strong>?
                        <br />
                        <span className="font-medium">Esta ação não pode ser desfeita.</span>
                      </p>
                    </div>

                    {/* Botões */}
                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex justify-end space-x-3">
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={() => setDeleteAnexoModalOpen(false)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={confirmDeleteAnexo}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de confirmação de exclusão de observação */}
      <Transition appear show={!!observacaoToDelete} as={Fragment}>
        <Dialog as="div" className="relative z-[10000]" onClose={() => setObservacaoToDelete(null)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="relative">
                    {/* Cabeçalho */}
                    <div className="px-6 pt-6">
                      <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/50">
                        <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                      </div>
                      <Dialog.Title className="mt-4 text-lg font-semibold text-gray-900 dark:text-white text-center">
                        Excluir Observação
                      </Dialog.Title>
                    </div>

                    {/* Prévia da observação */}
                    <div className="px-6 mt-4">
                      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4">
                        <p className="text-sm text-gray-600 dark:text-gray-300 line-clamp-3 break-words">
                          "{observacaoToDelete?.texto}"
                        </p>
                      </div>
                    </div>

                    {/* Mensagem de Confirmação */}
                    <div className="px-6 py-4 mt-2">
                      <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
                        Tem certeza que deseja excluir esta observação?
                        <br />
                        <span className="font-medium">Esta ação não pode ser desfeita.</span>
                      </p>
                    </div>

                    {/* Botões */}
                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex justify-end space-x-3">
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={() => setObservacaoToDelete(null)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={() => {
                          if (observacaoToDelete) {
                            handleDeleteObservation(observacaoToDelete.atendimentoUid, observacaoToDelete.observacaoUid);
                          }
                        }}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Excluir
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de opções do PDF */}
      <Transition appear show={pdfModalOpen} as={Fragment}>
        <Dialog as="div" className="relative z-[10000]" onClose={() => !generatingPdf && setPdfModalOpen(false)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="relative">
                    {/* Cabeçalho */}
                    <div className="px-6 pt-6">
                      <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-blue-100 dark:bg-blue-900/50">
                        <FileText className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                      </div>
                      <Dialog.Title className="mt-4 text-lg font-semibold text-gray-900 dark:text-white text-center">
                        Baixar PDF
                      </Dialog.Title>
                    </div>

                    {/* Opções */}
                    <div className="px-6 mt-4 space-y-3">
                      <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
                        Os dados pessoais sempre serão incluídos. Escolha o que mais deseja no relatório:
                      </p>

                      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4 space-y-3">
                        <label className="flex items-center space-x-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={pdfOptions.incluirAtendimentos}
                            onChange={(e) => setPdfOptions(prev => ({ ...prev, incluirAtendimentos: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 dark:bg-gray-700"
                          />
                          <div>
                            <span className="text-sm font-medium text-gray-900 dark:text-white">
                              Histórico de Atendimentos
                            </span>
                            <p className="text-xs text-gray-400 dark:text-gray-500">
                              Inclui as observações de cada atendimento
                            </p>
                          </div>
                        </label>

                        <label className="flex items-center space-x-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={pdfOptions.incluirDemandas}
                            onChange={(e) => setPdfOptions(prev => ({ ...prev, incluirDemandas: e.target.checked }))}
                            className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500 dark:bg-gray-700"
                          />
                          <div>
                            <span className="text-sm font-medium text-gray-900 dark:text-white">
                              Demandas
                            </span>
                            <p className="text-xs text-gray-400 dark:text-gray-500">
                              Demandas de rua vinculadas a esta pessoa
                            </p>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Botões */}
                    <div className="px-6 py-4 mt-4 bg-gray-50 dark:bg-gray-700/30 flex justify-end space-x-3">
                      <button
                        type="button"
                        disabled={generatingPdf}
                        className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200 disabled:opacity-50"
                        onClick={() => setPdfModalOpen(false)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={generatingPdf}
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200 disabled:opacity-50"
                        onClick={() => handlePrint(pdfOptions)}
                      >
                        {generatingPdf ? 'Gerando...' : 'Baixar PDF'}
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de edição de descrição */}
      <Transition appear show={!!editingAtendimento} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setEditingAtendimento(null)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black bg-opacity-25" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="relative">
                    {/* Cabeçalho */}
                    <div className="px-6 pt-6">
                      <div className="flex items-center justify-center w-12 h-12 mx-auto bg-blue-100 dark:bg-blue-900/20 rounded-full">
                        <MessageCircle className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                      </div>
                      
                      <Dialog.Title className="mt-4 text-lg font-semibold text-gray-900 dark:text-white text-center">
                        Editar Descrição
                      </Dialog.Title>
                    </div>

                    {/* Descrição */}
                    <div className="px-6 mt-4">
                      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-2">
                            <MessageCircle className="w-4 h-4 text-gray-400" />
                            <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Descrição
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-col">
                          <textarea
                            value={descricaoTemp}
                            onChange={(e) => setDescricaoTemp(e.target.value)}
                            className="block w-full p-3 text-gray-900 dark:text-white bg-white dark:bg-gray-800 rounded-lg border border-gray-300 dark:border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:focus:border-transparent transition duration-150 ease-in-out"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Botões */}
                    <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex justify-end space-x-3">
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={() => setEditingAtendimento(null)}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 transition-colors duration-200"
                        onClick={handleSaveDescricao}
                      >
                        Salvar alterações
                      </button>
                    </div>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal de visualização da foto de perfil */}
      <Transition appear show={showFotoModal} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={() => setShowFotoModal(false)}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-lg transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="px-6 pt-6 flex items-center justify-between">
                    <Dialog.Title className="text-lg font-semibold text-gray-900 dark:text-white">
                      Foto de Perfil
                    </Dialog.Title>
                    <button
                      type="button"
                      onClick={() => setShowFotoModal(false)}
                      className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="px-6 py-4">
                    <div className="flex items-center justify-center py-2 bg-gray-50 dark:bg-gray-900 rounded-lg">
                      {eleitor?.foto_url && (
                        <img
                          src={eleitor.foto_url}
                          alt={`Foto de ${eleitor?.nome || 'pessoa'}`}
                          className="max-w-full max-h-[50vh] rounded-lg object-contain shadow-lg"
                        />
                      )}
                    </div>
                  </div>

                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex flex-row gap-3">
                    <button
                      type="button"
                      onClick={removerFoto}
                      disabled={uploadingFoto}
                      className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-red-300 dark:border-red-800 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 bg-white dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Remover
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFotoModal(false);
                        fotoInputRef.current?.click();
                      }}
                      disabled={uploadingFoto}
                      className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 transition-colors"
                    >
                      <Camera className="w-4 h-4 mr-2" />
                      Trocar Foto
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Modal da câmera */}
      <Transition appear show={showCameraModal} as={Fragment}>
        <Dialog as="div" className="relative z-50" onClose={closeCamera}>
          <Transition.Child
            as={Fragment}
            enter="ease-out duration-300"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-200"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
          >
            <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
          </Transition.Child>

          <div className="fixed inset-0 overflow-y-auto">
            <div className="flex min-h-full items-center justify-center p-4 text-center">
              <Transition.Child
                as={Fragment}
                enter="ease-out duration-300"
                enterFrom="opacity-0 scale-95"
                enterTo="opacity-100 scale-100"
                leave="ease-in duration-200"
                leaveFrom="opacity-100 scale-100"
                leaveTo="opacity-0 scale-95"
              >
                <Dialog.Panel className="w-full max-w-lg transform overflow-hidden rounded-2xl bg-white dark:bg-gray-800 text-left align-middle shadow-xl transition-all">
                  <div className="px-6 pt-6 flex items-center justify-between">
                    <Dialog.Title className="text-lg font-semibold text-gray-900 dark:text-white">
                      Tirar Foto
                    </Dialog.Title>
                    <button
                      type="button"
                      onClick={closeCamera}
                      className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="px-6 py-4">
                    <div className="relative flex items-center justify-center bg-black rounded-lg overflow-hidden">
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full max-h-[50vh] object-contain"
                      />
                      {/* Botão para alternar câmera frontal/traseira */}
                      <button
                        type="button"
                        onClick={toggleCamera}
                        className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center transition-colors"
                        title={facingMode === 'user' ? 'Usar câmera traseira' : 'Usar câmera frontal'}
                      >
                        <SwitchCamera className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  <div className="px-6 py-4 bg-gray-50 dark:bg-gray-700/30 flex flex-row gap-3">
                    <button
                      type="button"
                      onClick={closeCamera}
                      className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="flex-1 inline-flex items-center justify-center px-4 py-2 border border-transparent rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors"
                    >
                      <Camera className="w-4 h-4 mr-2" />
                      Capturar
                    </button>
                  </div>
                </Dialog.Panel>
              </Transition.Child>
            </div>
          </div>
        </Dialog>
      </Transition>

      {/* Componente de Impressão */}
      {eleitor && (
        <PrintPessoa 
          eleitor={eleitor} 
          atendimentos={atendimentos || []} 
          oficios={oficios || []}
        />
      )}
    </div>
  );
};
