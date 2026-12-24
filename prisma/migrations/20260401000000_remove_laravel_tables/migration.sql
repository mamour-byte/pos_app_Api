-- Drop Laravel orphan tables (created by a previous migration, not part of the Prisma schema)
DROP TABLE IF EXISTS "job_batches";
DROP TABLE IF EXISTS "jobs";
DROP TABLE IF EXISTS "failed_jobs";
DROP TABLE IF EXISTS "sessions";
DROP TABLE IF EXISTS "cache_locks";
DROP TABLE IF EXISTS "cache";
DROP TABLE IF EXISTS "migrations";
