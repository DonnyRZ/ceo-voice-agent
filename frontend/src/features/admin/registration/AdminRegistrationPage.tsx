import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Plus } from 'lucide-react';
import { api, ApiError } from '../../../shared/api';
import { ManagementAlert, ManagementHeading, ManagementTile } from '../users/management-ui';
import './registration-settings.css';

type DomainList = { domains: string[] };
const domainQuery = {
  queryKey: ['admin', 'registration', 'domains'],
  queryFn: () => api<DomainList>('/api/admin/registration/domains'),
};

export function AdminRegistrationPage() {
  const [domain, setDomain] = useState('');
  const cache = useQueryClient();
  const domains = useQuery(domainQuery);
  const add = useMutation({
    mutationFn: () => api<{ domain: string }>('/api/admin/registration/domains', {
      method: 'POST', body: JSON.stringify({ domain }),
    }),
    onSuccess: async (record) => {
      await cache.cancelQueries({ queryKey: domainQuery.queryKey });
      cache.setQueryData<DomainList>(domainQuery.queryKey, previous => ({
        domains: [...new Set([...(previous?.domains ?? []), record.domain])],
      }));
      setDomain('');
      void cache.invalidateQueries({ queryKey: domainQuery.queryKey });
      void cache.invalidateQueries({ queryKey: ['registration-divisions'] });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!add.isPending && domains.data) add.mutate();
  }
  const error = add.isError ? add.error instanceof ApiError
    ? add.error.fields.domain ?? add.error.message : 'Domain belum berhasil ditambahkan. Coba lagi.' : '';
  return (
    <div className="mgmt-page registration-settings">
      <ManagementHeading title="Registrasi" section="Akun" context="Registrasi" back="/admin/account" />
      <p className="registration-settings-description">Kelola domain email yang dapat digunakan untuk mendaftar.</p>
      <form className="mgmt-panel" onSubmit={submit} noValidate>
        <h2>Tambah domain email</h2>
        <div className="mgmt-field domain-add-grid">
          <label htmlFor="allowed-domain">Domain email</label>
          <input id="allowed-domain" name="domain" autoCapitalize="none" autoComplete="off" spellCheck={false}
            maxLength={253} placeholder="contoh.com" value={domain} disabled={add.isPending}
            aria-invalid={Boolean(error)} aria-describedby={`domain-help${error ? ' domain-error' : ''}`}
            onChange={event => { setDomain(event.target.value); add.reset(); }} />
          <p id="domain-help">Masukkan domain tanpa @, misalnya perusahaan.com.</p>
          <button type="submit" className="mgmt-button mgmt-primary" aria-label="Tambah domain" aria-busy={add.isPending}
            disabled={add.isPending || !domains.data}>
            {add.isPending ? <span className="loading-inline" role="status"><span className="ui-spinner" aria-hidden="true" />Menambahkan domain</span>
              : <><Plus aria-hidden="true" />Tambah domain</>}
          </button>
        </div>
        {error && <p id="domain-error" className="domain-error" role="alert">{error}</p>}
        {add.isSuccess && <p className="domain-success" role="status">Domain berhasil ditambahkan.</p>}
      </form>
      <section className="mgmt-panel" aria-labelledby="domain-list-title">
        <h2 id="domain-list-title">Domain yang diizinkan</h2>
        {domains.isPending && <p className="loading-inline" role="status"><span className="ui-spinner" aria-hidden="true" />Memuat domain</p>}
        {domains.isError && <ManagementAlert>Daftar domain belum dapat dimuat. <button type="button" onClick={() => void domains.refetch()}>Coba lagi</button></ManagementAlert>}
        {domains.data && <>
          <p className="domain-count">{domains.data.domains.length} domain</p>
          {!domains.data.domains.length && <p>Belum ada domain yang diizinkan.</p>}
          <ul className="domain-list">
            {domains.data.domains.map(value => <li key={value}>
              <ManagementTile icon={Globe} />
              <div><strong>{value.split('.').map((part, index) => <Fragment key={index}>{index > 0 && <><wbr />.</>}{part}</Fragment>)}</strong>
                <p>Email dengan domain ini dapat mendaftar.</p></div>
            </li>)}
          </ul>
        </>}
      </section>
    </div>
  );
}
