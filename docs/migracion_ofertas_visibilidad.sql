-- Migración para bases existentes: visibilidad por canal ('ambas' | 'ofertas' | 'catalogo')
ALTER TABLE public.ofertas
ADD COLUMN IF NOT EXISTS visibilidad TEXT NOT NULL DEFAULT 'ambas'
CHECK (visibilidad IN ('ambas', 'ofertas', 'catalogo'));
