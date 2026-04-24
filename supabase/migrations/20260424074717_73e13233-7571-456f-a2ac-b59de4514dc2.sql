
-- Employees & Payroll
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'::uuid,
  employee_code text NOT NULL,
  full_name text NOT NULL,
  phone text,
  email text,
  national_id text,
  tin text,
  nssf_number text,
  job_title text,
  department text,
  hire_date date NOT NULL DEFAULT CURRENT_DATE,
  basic_salary numeric(15,2) NOT NULL DEFAULT 0,
  allowances numeric(15,2) NOT NULL DEFAULT 0,
  bank_name text,
  bank_account text,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, employee_code)
);

CREATE TABLE IF NOT EXISTS public.pay_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'::uuid,
  run_number text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  pay_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft',
  total_gross numeric(15,2) NOT NULL DEFAULT 0,
  total_paye numeric(15,2) NOT NULL DEFAULT 0,
  total_nssf numeric(15,2) NOT NULL DEFAULT 0,
  total_net numeric(15,2) NOT NULL DEFAULT 0,
  notes text,
  journal_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pay_run_id uuid NOT NULL REFERENCES public.pay_runs(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  basic numeric(15,2) NOT NULL DEFAULT 0,
  allowances numeric(15,2) NOT NULL DEFAULT 0,
  gross numeric(15,2) NOT NULL DEFAULT 0,
  paye numeric(15,2) NOT NULL DEFAULT 0,
  nssf_employee numeric(15,2) NOT NULL DEFAULT 0,
  nssf_employer numeric(15,2) NOT NULL DEFAULT 0,
  other_deductions numeric(15,2) NOT NULL DEFAULT 0,
  net_pay numeric(15,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pay_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members manage employees" ON public.employees FOR ALL TO authenticated
  USING (public.is_company_member(auth.uid(), company_id))
  WITH CHECK (public.is_company_member(auth.uid(), company_id));

CREATE POLICY "Members manage pay_runs" ON public.pay_runs FOR ALL TO authenticated
  USING (public.is_company_member(auth.uid(), company_id))
  WITH CHECK (public.is_company_member(auth.uid(), company_id));

CREATE POLICY "Members manage payslips" ON public.payslips FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pay_runs pr WHERE pr.id = payslips.pay_run_id AND public.is_company_member(auth.uid(), pr.company_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.pay_runs pr WHERE pr.id = payslips.pay_run_id AND public.is_company_member(auth.uid(), pr.company_id)));

CREATE TRIGGER trg_employees_updated BEFORE UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_pay_runs_updated BEFORE UPDATE ON public.pay_runs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.voucher_sequences (voucher_type, prefix, next_number)
  VALUES ('payrun', 'PAY', 1)
  ON CONFLICT (voucher_type) DO NOTHING;
