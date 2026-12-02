-- The Pagila dump assigns every object to the standard "postgres" role.
-- The container's superuser is POSTGRES_USER (usually "app"), so make sure
-- the role exists before the schema loads. Init scripts run once, on an
-- empty data volume, in alphabetical order — hence the 00- prefix.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
        CREATE ROLE postgres NOLOGIN;
    END IF;
END
$$;
