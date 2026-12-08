-- Migration: Criar tabela verificacoes_identidade e políticas RLS de segurança e privacidade biométrica

CREATE TABLE IF NOT EXISTS public.verificacoes_identidade (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estudante_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  data_verificacao TIMESTAMPTZ NOT NULL DEFAULT now(),
  resultado TEXT NOT NULL CHECK (resultado IN ('correspondencia', 'nao_correspondencia', 'inconclusivo')),
  pontuacao_similaridade INTEGER,
  limiar_aplicado INTEGER NOT NULL DEFAULT 68,
  motivo TEXT,
  estado_revisao TEXT NOT NULL DEFAULT 'pendente' CHECK (estado_revisao IN ('pendente', 'revista', 'encerrada')),
  revisto_por UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  data_revisao TIMESTAMPTZ,
  notas_revisao TEXT,
  foto_capturada_url TEXT,
  metadados JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices de consulta e paginação
CREATE INDEX IF NOT EXISTS idx_verificacoes_estudante_id ON public.verificacoes_identidade(estudante_id);
CREATE INDEX IF NOT EXISTS idx_verificacoes_data ON public.verificacoes_identidade(data_verificacao DESC);
CREATE INDEX IF NOT EXISTS idx_verificacoes_resultado ON public.verificacoes_identidade(resultado);
CREATE INDEX IF NOT EXISTS idx_verificacoes_estado_revisao ON public.verificacoes_identidade(estado_revisao);

-- Ativar Row Level Security
ALTER TABLE public.verificacoes_identidade ENABLE ROW LEVEL SECURITY;

-- 1. Políticas de Consulta (SELECT):
-- Administradores têm acesso a todas as verificações para auditoria e relatórios
DROP POLICY IF EXISTS "Admins podem ver todas as verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Admins podem ver todas as verificacoes"
  ON public.verificacoes_identidade
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
  );

-- Estudantes podem consultar apenas as suas próprias verificações (nunca as de terceiros)
DROP POLICY IF EXISTS "Estudantes podem ver apenas as proprias verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Estudantes podem ver apenas as proprias verificacoes"
  ON public.verificacoes_identidade
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = estudante_id
  );

-- 2. Políticas de Inserção (INSERT):
-- Estudantes autenticados podem apenas registar tentativas associadas ao seu próprio estudante_id
DROP POLICY IF EXISTS "Estudantes podem inserir as proprias verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Estudantes podem inserir as proprias verificacoes"
  ON public.verificacoes_identidade
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = estudante_id
  );

-- Administradores podem registar verificações manuais/administrativas
DROP POLICY IF EXISTS "Admins podem inserir verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Admins podem inserir verificacoes"
  ON public.verificacoes_identidade
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
  );

-- 3. Políticas de Atualização (UPDATE):
-- APENAS administradores podem rever e atualizar verificações (estudantes NUNCA podem alterar os seus registos!)
DROP POLICY IF EXISTS "Apenas admins podem atualizar revisoes de verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Apenas admins podem atualizar revisoes de verificacoes"
  ON public.verificacoes_identidade
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
  );

-- 4. Políticas de Eliminação (DELETE):
-- Apenas administradores podem eliminar registos respeitando as diretivas de retenção
DROP POLICY IF EXISTS "Apenas admins podem apagar verificacoes" ON public.verificacoes_identidade;
CREATE POLICY "Apenas admins podem apagar verificacoes"
  ON public.verificacoes_identidade
  FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
  );
