import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api';
import { sessionQuery } from '../../shared/session';
import type { MemberSessionUser } from '../../shared/types';

export function EditName({ user }: { user: MemberSessionUser }) {
  const [name, setName] = useState(user.name);
  const [validation, setValidation] = useState('');
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: () => api<{ user: MemberSessionUser }>('/api/account/profile', {
      method: 'PATCH', body: JSON.stringify({ name: name.trim() }),
    }),
    onSuccess: async ({ user: updated }) => {
      await cache.cancelQueries({ queryKey: sessionQuery.queryKey });
      cache.setQueryData(sessionQuery.queryKey, updated);
      setName(updated.name);
      void cache.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'session' });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    if (!name.trim()) { setValidation('Masukkan nama lengkap.'); return; }
    if (name.trim().length > 120) { setValidation('Nama maksimal 120 karakter.'); return; }
    if (name.trim() !== user.name) save.mutate();
  }
  const error = validation || (save.isError ? save.error.message : '');
  return (
    <form className="account-name-form" aria-labelledby="edit-name-title" onSubmit={submit} noValidate>
      <h2 id="edit-name-title">Edit nama</h2>
      <label htmlFor="account-name">Nama lengkap</label>
      <input id="account-name" name="name" autoComplete="name" value={name} maxLength={120}
        disabled={save.isPending} aria-invalid={Boolean(error)} aria-describedby={error ? 'account-name-error' : 'account-name-help'}
        onChange={(event) => { setName(event.target.value); setValidation(''); save.reset(); }} />
      <p id="account-name-help">Email dan divisi dikelola oleh Superadmin.</p>
      {error && <p id="account-name-error" className="auth-error" role="alert">{error}</p>}
      {save.isSuccess && <p role="status">Nama berhasil diperbarui.</p>}
      <button className="ui-button" type="submit" aria-label="Simpan nama" aria-busy={save.isPending} disabled={save.isPending || name.trim() === user.name}>
        {save.isPending ? <span className="loading-inline" role="status"><span className="ui-spinner" aria-hidden="true" />Menyimpan nama</span> : 'Simpan nama'}
      </button>
    </form>
  );
}
