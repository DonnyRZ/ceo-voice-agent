import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Folder,
  Pencil,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { PageResult } from "../../shared/types";

export function WorkHeading({
  title,
  back,
  backLabel = "Timesheet",
  children,
}: {
  title: string;
  back?: string;
  backLabel?: string;
  children?: ReactNode;
}) {
  return (
    <header className="work-heading">
      {back && (
        <Link className="work-back" to={back}>
          <ArrowLeft aria-hidden="true" />
          {backLabel}
        </Link>
      )}
      <h1 className="page-title">{title}</h1>
      {children}
    </header>
  );
}
export function WorkState({
  pending,
  error,
  retry,
}: {
  pending?: boolean;
  error?: string;
  retry?: () => void;
}) {
  if (pending)
    return (
      <div className="work-panel loading-inline" role="status">
        <span className="ui-spinner" aria-hidden="true" />
        Memuat data
      </div>
    );
  return (
    <div className="work-panel work-error" role="alert">
      <p>{error}</p>
      {retry && (
        <button className="ui-button" onClick={retry}>
          Coba lagi
        </button>
      )}
    </div>
  );
}
export function WorkEmpty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="work-empty">
      <Folder aria-hidden="true" />
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function Pagination({
  data,
  onPage,
}: {
  data: Pick<PageResult<unknown>, "page" | "pageCount">;
  onPage: (page: number) => void;
}) {
  return (
    <nav className="work-pagination" aria-label="Pagination">
      <button
        type="button"
        aria-label="Halaman sebelumnya"
        disabled={data.page <= 1}
        onClick={() => onPage(data.page - 1)}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <span
        aria-live="polite"
        aria-label={`Halaman ${data.page} dari ${data.pageCount}`}
      >
        {data.page}/{data.pageCount}
      </span>
      <button
        type="button"
        aria-label="Halaman berikutnya"
        disabled={data.page >= data.pageCount}
        onClick={() => onPage(data.page + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </nav>
  );
}
export function EditTaskIcon({ id, title }: { id: string; title: string }) {
  return (
    <Link
      className="work-icon-button"
      to={`/timesheet/tasks/${id}/edit`}
      aria-label={`Edit tugas ${title}`}
      title="Edit tugas"
    >
      <Pencil aria-hidden="true" />
    </Link>
  );
}
export function WorkField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const generatedId = useId();
  const id = children.props.id ?? generatedId;
  return (
    <div className={`work-field ${error ? "work-field-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        "aria-describedby": error
          ? id + "-error"
          : children.props["aria-describedby"],
      })}
      {error && (
        <small id={id + "-error"} className="work-field-message" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
export function SaveActions({
  pending,
  label,
  back,
}: {
  pending: boolean;
  label: string;
  back: string;
}) {
  return (
    <div className="work-actions">
      {pending ? (
        <button type="button" className="ui-button work-outline" disabled>
          Batal
        </button>
      ) : (
        <Link className="ui-button work-outline" to={back}>
          Batal
        </Link>
      )}
      <button
        className="ui-button"
        type="submit"
        disabled={pending}
        aria-busy={pending}
        aria-label={pending ? "Menyimpan" : label}
      >
        {pending && <span className="ui-spinner" aria-hidden="true" />}
        <span className="work-save-full">{pending ? "Menyimpan" : label}</span>
        {!pending && <span className="work-save-short">Simpan</span>}
      </button>
    </div>
  );
}
