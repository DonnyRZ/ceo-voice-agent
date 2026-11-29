import { Fragment } from 'react';
import { Trash2 } from 'lucide-react';
import { ManagementConfirm } from '../users/management-ui';

export function DeleteDomainDialog({ domain, busy, onClose, onConfirm }: {
  domain: string; busy: boolean; onClose: () => void; onConfirm: () => void;
}) {
  return <ManagementConfirm className="mgmt-domain-delete" title="Hapus domain?" icon={Trash2} warning
    description={<>
      <strong className="domain-delete-name">{domain.split('.').map((part, index) => <Fragment key={index}>{index > 0 && <><wbr />.</>}{part}</Fragment>)}</strong>
      <span>Pendaftaran baru dengan domain ini tidak lagi diizinkan.</span>
      <small className="domain-delete-note">Akun yang sudah ada tetap dapat digunakan.</small>
    </>}
    confirm="Hapus domain" busy={busy} onClose={onClose} onConfirm={onConfirm} />;
}
