import type { PoolClient } from 'pg';
import { ApiError } from '../../../http/api-error.js';
import { requireUser } from './repository.js';

const failures: Record<string, [number, string]> = {
  forbidden: [403, 'Akses ini khusus Superadmin.'],
  self: [409, 'Anda tidak dapat menghapus akun sendiri.'],
  missing: [404, 'Pengguna tidak ditemukan.'],
  version: [409, 'Data pengguna sudah diperbarui. Muat ulang sebelum menghapus akun.'],
  last_admin: [409, 'Superadmin aktif terakhir tidak dapat dihapus.'],
};

export async function deleteAccount(db: PoolClient, id: string, version: number) {
  const user = await requireUser(db, id);
  if (user.kind !== 'account') throw new ApiError(409, 'Hapus akun hanya tersedia untuk akun pengguna.');
  const { rows: [result] } = await db.query<{ outcome: string }>(
    'SELECT public.delete_user_account($1, $2) AS outcome', [id, version],
  );
  if (result.outcome !== 'deleted') {
    const [status, message] = failures[result.outcome] ?? [409, 'Akun belum dapat dihapus. Muat ulang dan coba lagi.'];
    throw new ApiError(status, message);
  }
  return { id, deleted: true };
}
