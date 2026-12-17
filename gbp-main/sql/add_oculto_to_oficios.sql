-- Soft-delete para ofícios: marca como oculto em vez de deletar
-- Permite reverter depois direto no banco (UPDATE gbp_oficios SET oculto = false)
ALTER TABLE public.gbp_oficios
  ADD COLUMN IF NOT EXISTS oculto boolean NULL DEFAULT false;

-- Índice parcial para queries que filtram ocultos (padrão usado em gbp_atendimentos)
CREATE INDEX IF NOT EXISTS idx_gbp_oficios_oculto
  ON public.gbp_oficios (empresa_uid)
  WHERE oculto IS NULL OR oculto = false;

-- Amplia numero_oficio: varchar(20) estourava com "numero/ano" longos (erro 22001)
ALTER TABLE public.gbp_oficios
  ALTER COLUMN numero_oficio TYPE varchar(50);
