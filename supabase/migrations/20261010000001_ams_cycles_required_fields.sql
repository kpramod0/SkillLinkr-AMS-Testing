
ALTER TABLE public.academic_cycles
ADD COLUMN IF NOT EXISTS academic_module TEXT,
ADD COLUMN IF NOT EXISTS academic_period TEXT;

