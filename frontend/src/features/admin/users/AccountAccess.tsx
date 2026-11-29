import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LockKeyhole, UsersRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../../../shared/api';
import { adminDivisionsQuery } from '../divisions/division-data';
import { AccessFields, FieldError, accessPayload, type AccessDraft } from './AccessFields';
import { DeleteAccount } from './DeleteAccount';
import { ManagementAlert, ManagementConfirm } from './management-ui';
import { roleNames, userDisplayName, type AdminUser } from './user-data';

type AccountAction = 'update' | 'revoke';

export function AccountAccess({ user }: { user: AdminUser }) {
  const [base, setBase] = useState(user);
  const [name, setName] = useState(user.name ?? '');
  const [draft, setDraft] = useState<AccessDraft>({ role: user.role, divisionId: user.divisionId ?? '' });
  const [action, setAction] = useState<AccountAction>();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const cache = useQueryClient();
  const divisions = useQuery(adminDivisionsQuery({ status: 'active' }));
  const access = accessPayload(draft);
  const changed = name.trim() !== base.name || access.role !== base.role || access.divisionId !== base.divisionId;
  const endpoint = `/api/admin/users/${encodeURIComponent(user.id)}`;
  const write = useMutation({
    mutationFn: (requested: AccountAction) => api<AdminUser>(endpoint, {
      method: requested === 'revoke' ? 'DELETE' : 'PATCH',
      body: JSON.stringify(requested === 'revoke' ? { version: base.version } : { ...access, name: name.trim(), version: base.version }),
    }),
    onSuccess: (record) => {
      setBase(record);
      setName(record.name ?? '');
      setDraft({ role: record.role, divisionId: record.divisionId ?? '' });
      cache.setQueryData(['admin', 'users', 'detail', record.id], record);
      void cache.invalidateQueries({ queryKey: ['admin'] });
      void cache.invalidateQueries({ queryKey: ['session'] });
      setAction(undefined);
    },
    onError: (error) => {
      if (error instanceof ApiError) setFields(error.fields);
      setAction(undefined);
    },
  });

  function confirmUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || write.isPending) return;
    if (!name.trim() || name.trim().length > 120) {
      setFields({ name: 'Nama lengkap harus berisi 1 sampai 120 karakter.' });
      return;
    }
    if (access.role === 'member' && !access.divisionId) {
      setFields({ divisionId: 'Pilih divisi pengguna.' });
      return;
    }
    write.reset();
    setDeleteError(null);
    setAction('update');
  }

  const chosenDivision = divisions.data?.find(({ id }) => id === access.divisionId)?.name;
  const revoked = base.status === 'revoked';
  return (
    <form className="mgmt-panel mgmt-access-form" onSubmit={confirmUpdate} noValidate>
      <h2>Profil dan hak akses</h2>
      <div className="mgmt-form-fields">
        <div className="mgmt-field">
          <label htmlFor="admin-user-name">Nama lengkap</label>
          <div>
            <input id="admin-user-name" autoComplete="name" value={name} maxLength={120} disabled={revoked || write.isPending}
              aria-invalid={Boolean(fields.name)} aria-describedby={fields.name ? 'admin-user-name-error' : undefined}
              onChange={(event) => { setName(event.target.value); setFields({}); }} />
            <FieldError id="admin-user-name-error" message={fields.name} />
          </div>
        </div>
        <AccessFields value={draft} divisions={divisions.data ?? []} errors={fields} disabled={revoked || write.isPending}
          onChange={(value) => { setDraft(value); setFields({}); }} />
      </div>
      {write.isError && <ManagementAlert>{write.error.message}</ManagementAlert>}
      {deleteError && <ManagementAlert>{deleteError}</ManagementAlert>}
      {revoked && <p className="mgmt-access-note" role="status">Akses pengguna telah dicabut.</p>}
        <div className="mgmt-actions">
        {!revoked && <>
          <button className="mgmt-button mgmt-primary" type="submit" disabled={!changed || write.isPending}>Simpan perubahan</button>
          <button className="mgmt-button mgmt-outline" type="button" disabled={write.isPending} onClick={() => { write.reset(); setDeleteError(null); setAction('revoke'); }}>Cabut akses</button>
        </>}
          <DeleteAccount user={base} disabled={write.isPending} onError={setDeleteError} />
        </div>
      {action && (
        <ManagementConfirm
          title={action === 'revoke' ? `Cabut akses ${userDisplayName(user)}?` : 'Simpan perubahan akses?'}
          description={action === 'revoke' ? 'Sesi aktif akan ditutup.' : `${userDisplayName(base)} → ${name.trim()}. ${roleNames[base.role]}${base.divisionName ? ` · ${base.divisionName}` : ''} → ${roleNames[draft.role]}${chosenDivision ? ` · ${chosenDivision}` : ''}.`}
          icon={action === 'revoke' ? LockKeyhole : UsersRound}
          confirm={action === 'revoke' ? 'Cabut akses' : 'Konfirmasi perubahan'} warning={action === 'revoke'}
          busy={write.isPending} onClose={() => setAction(undefined)} onConfirm={() => write.mutate(action)} />
      )}
    </form>
  );
}
