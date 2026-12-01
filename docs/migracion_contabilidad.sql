-- Migración para Contabilidad y Medios de Pago en Consignaciones
-- Ejecutar una vez en Supabase -> SQL Editor

ALTER TABLE public.consignaciones
  ADD COLUMN IF NOT EXISTS medio_pago TEXT;

ALTER TABLE public.consignaciones
  ADD COLUMN IF NOT EXISTS liquidado_at TIMESTAMPTZ;

-- Completar fecha de cobro en consignaciones que ya estaban liquidadas
UPDATE public.consignaciones
SET liquidado_at = COALESCE(updated_at, created_at, now())
WHERE estado = 'liquidado'
  AND liquidado_at IS NULL;

-- Valores esperados para medio_pago: 'efectivo', 'transferencia' o NULL
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'consignaciones_medio_pago_check'
      AND conrelid = 'public.consignaciones'::regclass
  ) THEN
    ALTER TABLE public.consignaciones
      ADD CONSTRAINT consignaciones_medio_pago_check
      CHECK (medio_pago IS NULL OR medio_pago IN ('efectivo', 'transferencia'));
  END IF;
END $$;
