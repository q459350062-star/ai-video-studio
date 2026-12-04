import { randomUUID } from 'node:crypto';
import { getPool, ensureSchema, closePool } from './db.mjs';
import { createDownloadUrl, saveRemoteResult } from './storage.mjs';
import { createKlingMotionControlTask, getKlingMotionControlTask } from './providers/kling.mjs';
import { createSeedanceReferenceTask, getSeedanceTask } from './providers/seedance.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const terminal = new Set(['succeeded','failed','cancelled','expired']);
const normalized = value => ({ submitted:'submitted',queued:'submitted',processing:'processing',running:'processing',succeeded:'succeeded',completed:'succeeded',failed:'failed',cancelled:'cancelled',expired:'failed' })[String(value || '').toLowerCase()] || 'processing';

async function claimJob() {
  const db = getPool();
  await db.query(`UPDATE studio_jobs SET status='failed',error_code='SUBMISSION_UNKNOWN',error_message='Worker stopped during provider submission; automatic resubmission is blocked to prevent duplicate paid requests',updated_at=NOW() WHERE status='submitting' AND updated_at < NOW() - INTERVAL '10 minutes'`);
  const result = await db.query(`
    WITH candidate AS (
      SELECT id FROM studio_jobs
      WHERE status='queued' OR (status IN ('submitted','processing') AND updated_at < NOW() - INTERVAL '15 seconds')
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE studio_jobs j SET status=CASE WHEN j.provider_task_id IS NULL THEN 'submitting' ELSE j.status END,
      locked_at=NOW(), attempts=j.attempts + CASE WHEN j.provider_task_id IS NULL THEN 1 ELSE 0 END, updated_at=NOW()
    FROM candidate WHERE j.id=candidate.id
    RETURNING j.*
  `);
  return result.rows[0] || null;
}

async function processJob(job) {
  const db = getPool();
  try {
    if (!job.provider_task_id) {
      const videoUrl = await createDownloadUrl(job.source_key);
      const imageUrl = await createDownloadUrl(job.image_key);
      const target = job.options.targetFace;
      const targetNote = target ? ' Target only the person whose face is near normalized frame position x=' + target.x.toFixed(3) + ', y=' + target.y.toFixed(3) + ' at approximately ' + target.time.toFixed(2) + ' seconds; keep other people unchanged. This is a visual hint, not a guaranteed subject ID lock.' : '';
      const prompt = job.prompt + targetNote;
      const result = job.provider === 'kling-motion'
        ? await createKlingMotionControlTask({ videoUrl, imageUrl, prompt, resolution:job.options.resolution, characterOrientation:job.options.characterOrientation, audio:job.options.audio, externalTaskId:job.id })
        : await createSeedanceReferenceTask({ videoUrl, imageUrl, prompt, model:job.options.model });
      await db.query('UPDATE studio_jobs SET provider_task_id=$2,status=$3,updated_at=NOW(),locked_at=NULL WHERE id=$1', [job.id,result.providerTaskId,normalized(result.status)]);
      return;
    }
    const status = job.provider === 'kling-motion'
      ? await getKlingMotionControlTask({ taskId:job.provider_task_id })
      : await getSeedanceTask({ taskId:job.provider_task_id });
    const state = normalized(status.status);
    if (state === 'succeeded') {
      if (!status.videoUrl) throw new Error('Provider marked the task successful but returned no video URL');
      const key = 'studio/results/' + randomUUID() + '.mp4';
      await saveRemoteResult(status.videoUrl,key);
      await db.query('UPDATE studio_jobs SET status=$2,output_key=$3,error_code=NULL,error_message=NULL,error_count=0,updated_at=NOW(),locked_at=NULL WHERE id=$1', [job.id,'succeeded',key]);
    } else if (terminal.has(state)) {
      await db.query('UPDATE studio_jobs SET status=$2,error_code=$3,error_message=$4,updated_at=NOW(),locked_at=NULL WHERE id=$1', [job.id,state,'PROVIDER_TASK_FAILED',String(status.message || 'Provider task failed').slice(0,1000)]);
    } else {
      await db.query('UPDATE studio_jobs SET status=$2,error_count=0,updated_at=NOW(),locked_at=NULL WHERE id=$1', [job.id,state]);
    }
  } catch (error) {
    const failed = job.provider_task_id ? (Number(job.error_count || 0) + 1 >= 8) : job.attempts >= 3;
    await db.query('UPDATE studio_jobs SET status=$2,error_code=$3,error_message=$4,error_count=CASE WHEN $5 THEN error_count+1 ELSE error_count END,updated_at=NOW(),locked_at=NULL WHERE id=$1', [
      job.id, failed ? 'failed' : (job.provider_task_id ? 'processing' : 'queued'),
      error.code || 'WORKER_ERROR', String(error.message || error).slice(0,1000), Boolean(job.provider_task_id)
    ]);
    process.stderr.write('Job ' + job.id + ': ' + String(error.message || error) + '\n');
  }
}

export async function startWorker() {
  await ensureSchema();
  process.stdout.write('AI Video Studio worker started\\n');
  while (true) {
    const job = await claimJob();
    if (job) await processJob(job);
    else await sleep(3000);
  }
}

if (process.env.RUN_WORKER === 'true') {
  startWorker().catch(error => {
    process.stderr.write(String(error.stack || error) + '\\n');
    process.exitCode = 1;
  });
}
