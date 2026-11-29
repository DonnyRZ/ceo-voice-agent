import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../shared/api';
import { ManagementConfirm } from './management-ui';
import { userDisplayName, type AdminUser } from './user-data';

export function DeleteAccount({ user, disabled, onError }: { user: AdminUser; disabled: boolean; onError: (message: string | null) => void }) {
  const [confirm, setConfirm] = useState(false);
  const cache = useQueryClient();
  const navigate = useNavigate();
  const deletion = useMutation({
    mutationFn: () => api<{ id: string; deleted: true }>(`/api/admin/users/${encodeURIComponent(user.id)}/account`, {
      method: 'DELETE', body: JSON.stringify({ version: user.version }),
    }),
    onSuccess: () => {
      cache.removeQueries({ queryKey: ['admin', 'users', 'detail', user.id], exact: true });
      void cache.invalidateQueries({ queryKey: ['admin'] });
      navigate('/admin/users', { replace: true });
    },
    onError: (error) => { setConfirm(false); onError(error.message); },
  });
  return <>
    <button className="mgmt-button mgmt-delete-outline" type="button" disabled={disabled || deletion.isPending}
      onClick={() => { deletion.reset(); onError(null); setConfirm(true); }}>Hapus akun</button>
    {confirm && <ManagementConfirm className="mgmt-account-delete" title={`Hapus akun ${userDisplayName(user)}?`}
      icon={Trash2} description={<>Akses login akan dihapus. Timesheet, pekerjaan, dan riwayat perubahan tetap tersimpan.
        <span className="mgmt-delete-note">Email dapat dipakai untuk akun baru tanpa membawa riwayat lama.</span></>}
      confirm="Hapus akun" warning busy={deletion.isPending} onClose={() => setConfirm(false)}
      onConfirm={() => deletion.mutate()} />}
  </>;
}
