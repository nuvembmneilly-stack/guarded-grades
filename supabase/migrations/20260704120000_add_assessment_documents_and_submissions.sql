create table if not exists public.assessment_documents (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests(id) on delete cascade,
  file_name text not null,
  file_url text not null,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.assessment_documents enable row level security;

create policy "Students can view assessment documents"
  on public.assessment_documents for select
  using (auth.uid() is not null);

create policy "Professors and admins can manage assessment documents"
  on public.assessment_documents for all
  using (public.has_role(auth.uid(), 'professor') or public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'professor') or public.has_role(auth.uid(), 'admin'));

create table if not exists public.assessment_submissions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  test_id uuid not null references public.tests(id) on delete cascade,
  file_name text not null,
  file_url text not null,
  status text not null default 'submitted',
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(student_id, test_id)
);

alter table public.assessment_submissions enable row level security;

create policy "Students can manage own submissions"
  on public.assessment_submissions for all
  using (auth.uid() = student_id)
  with check (auth.uid() = student_id);

create policy "Professors and admins can view submissions"
  on public.assessment_submissions for select
  using (public.has_role(auth.uid(), 'professor') or public.has_role(auth.uid(), 'admin'));
