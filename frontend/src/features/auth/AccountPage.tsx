import { Fragment } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Globe, LogOut, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api';
import { sessionQuery, useCurrentSessionUser } from '../../shared/session';
import { EditName } from './EditName';
import './auth.css';

export function AccountPage() {
  const user = useCurrentSessionUser();
  const role = user.role === 'member' ? `Anggota Divisi ${user.divisionName}` : user.role === 'ceo' ? 'CEO' : 'Superadmin';
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api('/api/auth/sign-out', { method: 'POST', body: '{}' }),
    onSuccess: async () => {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
      queryClient.setQueryData(sessionQuery.queryKey, null);
    },
  });

  return (
    <section className="account-page" aria-labelledby="account-title">
      <h1 id="account-title" className="page-title">Akun</h1>
      <div className="account-heading">
        <span className="account-icon" aria-hidden="true">{initials}</span>
        <div>
          <h2>{user.name}</h2>
          <p>{role}</p>
          <p className="account-email"><Mail aria-hidden="true" /><span>{user.email.split(/(?=[@.])/).map((part, index) => <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>)}</span></p>
        </div>
      </div>
      {user.role === 'member' && <EditName key={user.id} user={user} />}
      {user.role === 'superadmin' && <section className="account-settings" aria-labelledby="account-settings-title">
        <h2 id="account-settings-title">Pengaturan</h2>
        <Link className="account-settings-link" to="/admin/registration">
          <span className="account-settings-tile"><Globe aria-hidden="true" /></span>
          <span><strong>Registrasi</strong><span>Kelola domain email pendaftaran</span></span>
          <ChevronRight aria-hidden="true" />
        </Link>
      </section>}
      <div className="account-panel">
        {logout.isError && <p className="auth-error" role="alert">Tidak dapat keluar sekarang. Coba lagi.</p>}
        <button type="button" className="account-logout" onClick={() => logout.mutate()} disabled={logout.isPending}>
          <LogOut aria-hidden="true" />
          {logout.isPending ? <span className="loading-inline" aria-live="polite"><span className="ui-spinner" aria-hidden="true" />Sedang keluar</span> : 'Keluar'}
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
