import type { Pool } from 'pg';

export async function registrationEmailDomains(db: Pick<Pool, 'query'>) {
  const { rows } = await db.query<{ domain: string }>(
    'SELECT domain FROM registration_email_domains ORDER BY created_at, domain',
  );
  return rows.map(({ domain }) => domain);
}
