-- Migração: Permitir admins ver todos os perfis (necessário para logs de acesso)

-- 1. profiles: permitir admins ver todos os perfis
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
  );

-- 2. profiles: permitir professores ver perfis de estudantes (para relatórios)
DROP POLICY IF EXISTS "Professors can view all profiles" ON public.profiles;
CREATE POLICY "Professors can view all profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'professor')
  );
