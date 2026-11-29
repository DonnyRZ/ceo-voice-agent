import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ApiError, parseInput } from '../../../http/api-error.js';
import { registrationEmailDomains } from '../../registration/email-domains.js';
import type { RequireAdmin } from '../access.js';

const domainInput = z.object({
  domain: z.string().trim().toLowerCase().max(253).regex(
    /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
    'Masukkan domain yang valid tanpa @ atau alamat situs, misalnya perusahaan.com.',
  ),
}).strict();

export function registerRegistrationAdminRoutes(app: FastifyInstance, requireAdmin: RequireAdmin) {
  app.delete<{ Params: { domain: string } }>('/api/admin/registration/domains/:domain', async (request, reply) => {
    await requireAdmin(request, async ({ db }) => {
      const { domain } = parseInput(domainInput, request.params);
      // Finish registrations already admitted before removing their domain.
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 20261129))', ['registration-domain:' + domain]);
      await db.query('DELETE FROM registration_email_domains WHERE domain = $1', [domain]);
    });
    return reply.code(204).send();
  });
  app.get('/api/admin/registration/domains', request => requireAdmin(request, async ({ db }) =>
    ({ domains: await registrationEmailDomains(db) }),
  ));
  app.post('/api/admin/registration/domains', async (request, reply) => {
    const record = await requireAdmin(request, async ({ db, actor }) => {
      const { domain } = parseInput(domainInput, request.body);
      const { rows: [created] } = await db.query<{ domain: string }>(`
        INSERT INTO registration_email_domains (domain, created_by) VALUES ($1, $2)
        ON CONFLICT (domain) DO NOTHING RETURNING domain
      `, [domain, actor.id]);
      if (!created) throw new ApiError(409, 'Domain sudah diizinkan.', { domain: 'Domain sudah diizinkan.' });
      return created;
    });
    return reply.code(201).send(record);
  });
}
