-- Up Migration
ALTER TABLE public.tasks ADD CONSTRAINT tasks_division_id_id_key UNIQUE (division_id, id);
-- Retained reporting projection for existing readonly CEO/admin consumers; member forms do not edit this date.
ALTER TABLE public.tasks ALTER COLUMN date SET DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date;

CREATE TABLE public.task_updates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    division_id uuid NOT NULL REFERENCES public.divisions(id),
    task_id uuid NOT NULL,
    date date NOT NULL,
    description text NOT NULL,
    status public.work_status NOT NULL,
    author_id text REFERENCES public."user"(id) ON DELETE SET NULL,
    author_name text NOT NULL,
    kind text NOT NULL DEFAULT 'work' CHECK (kind IN ('work', 'status', 'imported')),
    request_id uuid,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (division_id, task_id) REFERENCES public.tasks(division_id, id),
    UNIQUE (division_id, task_id, request_id),
    CHECK (kind <> 'work' OR btrim(description) <> '')
);
CREATE INDEX task_updates_task_date_idx
    ON public.task_updates(division_id, task_id, date DESC, created_at DESC, id);

-- Preserve existing work dates and descriptions once, without fabricating authorship.
INSERT INTO public.task_updates
    (division_id, task_id, date, description, status, author_id, author_name, kind, created_at)
SELECT t.division_id, t.id, t.date, t.description, t.status, NULL,
    coalesce(actor.actor_name, 'Catatan sebelumnya'), 'imported', t.updated_at
FROM public.tasks t
LEFT JOIN LATERAL (
    SELECT a.actor_name FROM public.audit_log a
    WHERE a.record_table = 'tasks' AND a.record_id = t.id::text
    ORDER BY a.id DESC LIMIT 1
) actor ON true;

-- Keep earlier status transitions visible in the new table as well as the immutable audit log.
INSERT INTO public.task_updates
    (division_id, task_id, date, description, status, author_name, kind, created_at)
SELECT a.division_id, t.id, (a.changed_at AT TIME ZONE 'Asia/Jakarta')::date,
    'Status tugas diubah dari ' ||
    CASE a.old_row->>'status' WHEN 'done' THEN 'Done' WHEN 'on_progress' THEN 'On Progress' ELSE 'Pending' END ||
    ' menjadi ' || CASE a.new_row->>'status' WHEN 'done' THEN 'Done' WHEN 'on_progress' THEN 'On Progress' ELSE 'Pending' END || '.',
    (a.new_row->>'status')::public.work_status, coalesce(a.actor_name, 'Catatan sebelumnya'), 'status', a.changed_at
FROM public.audit_log a JOIN public.tasks t ON t.id::text=a.record_id AND t.division_id=a.division_id
WHERE a.record_table='tasks' AND a.action='UPDATE'
    AND a.old_row->>'status' IS DISTINCT FROM a.new_row->>'status';

ALTER TABLE public.task_updates ENABLE ROW LEVEL SECURITY;
CREATE POLICY task_updates_member_read ON public.task_updates FOR SELECT
    USING (division_id = (SELECT app_private.active_division_id()));
CREATE POLICY task_updates_member_insert ON public.task_updates FOR INSERT
    WITH CHECK (division_id = (SELECT app_private.active_division_id())
        AND author_id = nullif(current_setting('app.user_id', true), ''));
CREATE POLICY task_updates_reporting_read ON public.task_updates FOR SELECT
    USING ((SELECT app_private.is_superadmin()) OR (SELECT app_private.is_ceo()));
CREATE TRIGGER audit_task_updates_change AFTER INSERT ON public.task_updates
    FOR EACH ROW EXECUTE FUNCTION app_private.audit_work_change();

-- Stored status remains a reporting projection, never an independently editable project field.
CREATE FUNCTION app_private.refresh_project_task_status() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE project_ids uuid[];
BEGIN
    IF TG_OP = 'INSERT' THEN project_ids := ARRAY[NEW.project_id];
    ELSIF TG_OP = 'DELETE' THEN project_ids := ARRAY[OLD.project_id];
    ELSE project_ids := ARRAY[OLD.project_id, NEW.project_id]; END IF;
    -- Serialize the aggregate per project. The following statement gets a fresh snapshot
    -- after waiting, so concurrent edits of different tasks cannot leave a stale status.
    -- NO KEY UPDATE remains compatible with the task foreign-key KEY SHARE lock.
    PERFORM id FROM public.projects WHERE id = ANY(project_ids) ORDER BY id FOR NO KEY UPDATE;
    UPDATE public.projects p
    SET status = counts.status, version = p.version + 1, updated_at = clock_timestamp()
    FROM (
        SELECT parent.id, CASE
            WHEN count(t.id) > 0 AND bool_and(t.status = 'done') THEN 'done'
            WHEN bool_or(t.status <> 'pending') THEN 'on_progress'
            ELSE 'pending' END::public.work_status AS status
        FROM public.projects parent LEFT JOIN public.tasks t ON t.project_id = parent.id
        WHERE parent.id = ANY(project_ids) GROUP BY parent.id
    ) counts
    WHERE p.id = counts.id AND p.status IS DISTINCT FROM counts.status;
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION app_private.refresh_project_task_status() FROM PUBLIC;
CREATE TRIGGER refresh_project_task_status AFTER INSERT OR UPDATE OF status, project_id OR DELETE
    ON public.tasks FOR EACH ROW EXECUTE FUNCTION app_private.refresh_project_task_status();
UPDATE public.projects p SET status = counts.status
FROM (
    SELECT parent.id, CASE
        WHEN count(t.id) > 0 AND bool_and(t.status = 'done') THEN 'done'
        WHEN bool_or(t.status <> 'pending') THEN 'on_progress'
        ELSE 'pending' END::public.work_status AS status
    FROM public.projects parent LEFT JOIN public.tasks t ON t.project_id = parent.id GROUP BY parent.id
) counts WHERE p.id = counts.id AND p.status IS DISTINCT FROM counts.status;

-- Down Migration
DROP TRIGGER refresh_project_task_status ON public.tasks;
DROP FUNCTION app_private.refresh_project_task_status();
DROP TABLE public.task_updates;
ALTER TABLE public.tasks ALTER COLUMN date DROP DEFAULT;
ALTER TABLE public.tasks DROP CONSTRAINT tasks_division_id_id_key;
