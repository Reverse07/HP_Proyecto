CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'terra_brasa.reserva'::regclass
          AND conname = 'ex_mesa_periodo_reserva'
    ) THEN
        ALTER TABLE terra_brasa.reserva ADD CONSTRAINT ex_mesa_periodo_reserva
        EXCLUDE USING gist (
            id_mesa public.gist_int4_ops WITH =,
            tsrange(fecha_reserva + hora_reserva,
                    fecha_reserva + hora_reserva + INTERVAL '2 hours', '[)') WITH &&
        ) WHERE (estado_reserva <> 'Cancelada');
    END IF;
END;
$$;

DROP INDEX IF EXISTS terra_brasa.uq_mesa_fecha_hora;
