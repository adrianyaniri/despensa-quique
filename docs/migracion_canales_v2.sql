-- ==============================================================================
-- Migración v2: Modalidad en Salones (/eventos) y Visibilidad Multi-Canal en Ofertas
-- Despensa Quique
-- ==============================================================================

-- 1. MODALIDAD DE SALÓN EN PRODUCTOS ('none' | 'consignacion' | 'directa')
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS salon_modalidad TEXT;

UPDATE public.productos
SET salon_modalidad = CASE
  WHEN COALESCE(apto_consignacion, mostrar_en_precios, false) = true THEN
    CASE
      WHEN LOWER(COALESCE(categoria, '')) LIKE '%picada%' THEN 'directa'
      ELSE 'consignacion'
    END
  ELSE 'none'
END
WHERE salon_modalidad IS NULL;

ALTER TABLE public.productos
  ALTER COLUMN salon_modalidad SET DEFAULT 'none',
  ALTER COLUMN salon_modalidad SET NOT NULL;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'productos'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%salon_modalidad%'
  LOOP
    EXECUTE format('ALTER TABLE public.productos DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.productos
  ADD CONSTRAINT productos_salon_modalidad_check
  CHECK (salon_modalidad IN ('none', 'consignacion', 'directa'));

CREATE INDEX IF NOT EXISTS idx_productos_salon_modalidad
  ON public.productos (salon_modalidad)
  WHERE salon_modalidad <> 'none';

DROP POLICY IF EXISTS "Lectura pública de productos" ON public.productos;
CREATE POLICY "Lectura pública de productos"
ON public.productos
FOR SELECT
USING (
  visible_tienda = true
  OR apto_consignacion = true
  OR mostrar_en_precios = true
  OR salon_modalidad <> 'none'
);

-- 2. VISIBILIDAD MULTI-CANAL EN OFERTAS ('ofertas', 'catalogo', 'eventos' y combinaciones)
ALTER TABLE public.ofertas
  ADD COLUMN IF NOT EXISTS visibilidad TEXT NOT NULL DEFAULT 'ambas';

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'ofertas'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%visibilidad%'
  LOOP
    EXECUTE format('ALTER TABLE public.ofertas DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.ofertas
  ADD CONSTRAINT ofertas_visibilidad_check
  CHECK (
    visibilidad IN (
      'ambas',
      'todas',
      'ofertas',
      'catalogo',
      'eventos',
      'ofertas,catalogo',
      'ofertas,eventos',
      'catalogo,eventos',
      'ofertas,catalogo,eventos'
    )
  );
