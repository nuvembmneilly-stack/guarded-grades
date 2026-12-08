-- Migration: Adicionar suporte a armazenamento seguro de ambas as fotos, deteção de intrusos e tentativas suspeitas

-- 1. Adicionar colunas adicionais à tabela verificacoes_identidade
ALTER TABLE public.verificacoes_identidade 
  ADD COLUMN IF NOT EXISTS foto_referencia_url TEXT;

ALTER TABLE public.verificacoes_identidade 
  ADD COLUMN IF NOT EXISTS suspeita BOOLEAN DEFAULT false;

ALTER TABLE public.verificacoes_identidade 
  ADD COLUMN IF NOT EXISTS nivel_alerta TEXT DEFAULT 'normal' CHECK (nivel_alerta IN ('normal', 'atencao', 'critico'));

ALTER TABLE public.verificacoes_identidade 
  ADD COLUMN IF NOT EXISTS ip_address TEXT;

ALTER TABLE public.verificacoes_identidade 
  ADD COLUMN IF NOT EXISTS user_agent TEXT;

-- 2. Índice para consultas rápidas de tentativas suspeitas e investigações de intrusos
CREATE INDEX IF NOT EXISTS idx_verificacoes_suspeita ON public.verificacoes_identidade(suspeita);
CREATE INDEX IF NOT EXISTS idx_verificacoes_nivel_alerta ON public.verificacoes_identidade(nivel_alerta);

-- 3. Atualizar registos existentes: tentativas com 'nao_correspondencia' são marcadas automaticamente como suspeitas
UPDATE public.verificacoes_identidade
SET suspeita = true,
    nivel_alerta = CASE 
      WHEN pontuacao_similaridade IS NOT NULL AND pontuacao_similaridade < 48 THEN 'critico'
      ELSE 'atencao'
    END
WHERE resultado = 'nao_correspondencia';

-- 4. Políticas de Storage no bucket exam_photos / materials para pasta identity_verifications
-- Apenas administradores e o próprio estudante podem enviar/aceder fotos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Admins can view all identity photos'
  ) THEN
    EXECUTE $policy$
      CREATE POLICY "Admins can view all identity photos"
        ON storage.objects FOR SELECT
        USING (bucket_id IN ('exam_photos', 'materials') AND public.has_role(auth.uid(), 'admin'))
    $policy$;
  END IF;
END $$;
