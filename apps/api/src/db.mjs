import pg from 'pg';
const { Pool } = pg;
let pool;

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured');
  if (!pool) pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
    max: Number(process.env.PG_POOL_SIZE || 5),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 8000
  });
  return pool;
}

export async function ensureSchema() {
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS studio_jobs (
      id UUID PRIMARY KEY,
      provider TEXT NOT NULL CHECK (provider IN ('kling-motion','seedance')),
      status TEXT NOT NULL CHECK (status IN ('queued','submitting','submitted','processing','succeeded','failed','cancelled')),
      source_key TEXT NOT NULL,
      image_key TEXT NOT NULL,
      prompt TEXT NOT NULL,
      options JSONB NOT NULL DEFAULT '{}'::jsonb,
      provider_task_id TEXT,
      output_key TEXT,
      error_code TEXT,
      error_message TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      error_count INTEGER NOT NULL DEFAULT 0,
      locked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE studio_jobs ADD COLUMN IF NOT EXISTS error_count INTEGER NOT NULL DEFAULT 0;
    CREATE INDEX IF NOT EXISTS studio_jobs_queue_idx ON studio_jobs(status, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS studio_jobs_provider_task_idx ON studio_jobs(provider, provider_task_id) WHERE provider_task_id IS NOT NULL;
  `);
  return true;
}

export async function closePool() {
  if (pool) { await pool.end(); pool = undefined; }
}
