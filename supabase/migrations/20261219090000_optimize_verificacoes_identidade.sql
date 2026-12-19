-- Otimizar consultas em public.verificacoes_identidade para eliminar statement timeouts

-- 1. Índice composto para a listagem principal ordenada por data
CREATE INDEX IF NOT EXISTS idx_verificacoes_data_id_desc
  ON public.verificacoes_identidade (data_verificacao DESC, id);

-- 2. Usar public.is_admin_user() (SECURITY DEFINER + STABLE) na política SELECT/ALL de admin para evitar reavaliação custosa por linha
DROP POLICY IF EXISTS "Admins podem ver todas as verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Admins podem ver todas as verificacoes"
  ON public.verificacoes_identidade
  FOR SELECT
  TO authenticated
  USING (public.is_admin_user());

DROP POLICY IF EXISTS "Apenas admins podem atualizar revisoes de verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Apenas admins podem atualizar revisoes de verificacoes"
  ON public.verificacoes_identidade
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- 3. Remover arrays base64 pesados (historico_fotos_sessao) eventualmente armazenados em metadados JSONB
UPDATE public.verificacoes_identidade
SET metadados = metadados - 'historico_fotos_sessao'
WHERE metadados ? 'historico_fotos_sessao';
