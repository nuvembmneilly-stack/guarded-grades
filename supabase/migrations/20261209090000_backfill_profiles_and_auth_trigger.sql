-- Backfill missing public.profiles rows for existing auth.users and ensure future users always get a profile row.

-- 1. Backfill missing profiles and missing email values on existing profiles
INSERT INTO public.profiles (id, full_name, email)
SELECT
  u.id,
  COALESCE(NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(u.email, ''), '@', 1), 'Utilizador'),
  u.email
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

UPDATE public.profiles p
SET
  email = COALESCE(p.email, u.email),
  full_name = COALESCE(NULLIF(btrim(p.full_name), ''), NULLIF(btrim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(u.email, ''), '@', 1), 'Utilizador')
FROM auth.users u
WHERE p.id = u.id
  AND (p.email IS NULL OR p.full_name IS NULL OR btrim(p.full_name) = '');

-- 2. Trigger function to keep public.profiles in sync when auth.users is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, ''), '@', 1), 'Utilizador'),
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(public.profiles.email, EXCLUDED.email),
    full_name = COALESCE(NULLIF(btrim(public.profiles.full_name), ''), EXCLUDED.full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- 3. Explicit RLS policy ensuring authenticated users can select, insert, and update their own profile row
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Own profile" ON public.profiles;
CREATE POLICY "Own profile"
  ON public.profiles
  AS PERMISSIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

NOTIFY pgrst, 'reload schema';
