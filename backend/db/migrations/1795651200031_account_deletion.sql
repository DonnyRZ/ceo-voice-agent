-- Up Migration
-- Retain a non-login identity for foreign keys and historical attribution.
ALTER TABLE public.account_access ADD COLUMN deleted_at timestamptz,
    ADD CONSTRAINT deleted_account_is_revoked CHECK (deleted_at IS NULL OR state = 'revoked');

CREATE FUNCTION public.delete_user_account(target_id text, expected_version integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_id text := nullif(current_setting('app.user_id', true), '');
    target public.account_access%ROWTYPE;
    original_email text;
    tombstone_email text;
    registration_ids uuid[];
BEGIN
    -- Serialize with all authenticated authority changes, including in-flight work.
    PERFORM pg_advisory_xact_lock(20261126, 1);
    IF NOT app_private.is_superadmin() THEN RETURN 'forbidden'; END IF;
    IF target_id = actor_id THEN RETURN 'self'; END IF;
    SELECT lower(email) INTO original_email FROM public."user" WHERE id = target_id;
    IF NOT FOUND THEN RETURN 'missing'; END IF;
    -- Use the same email locks as invitations and registration/resume/completion.
    PERFORM pg_advisory_xact_lock(hashtextextended(original_email, 1172026));
    PERFORM pg_advisory_xact_lock(hashtextextended(original_email, 20261128));
    SELECT * INTO target FROM public.account_access WHERE user_id = target_id FOR UPDATE;
    IF NOT FOUND OR target.deleted_at IS NOT NULL THEN RETURN 'missing'; END IF;
    IF target.version IS DISTINCT FROM expected_version THEN RETURN 'version'; END IF;
    IF target.role = 'superadmin' AND target.state = 'active' AND NOT EXISTS (
        SELECT FROM public.account_access WHERE user_id <> target_id AND role = 'superadmin'
            AND state = 'active' AND registration_complete AND deleted_at IS NULL
    ) THEN RETURN 'last_admin'; END IF;

    UPDATE public.account_access SET state = 'revoked', deleted_at = clock_timestamp(),
        version = version + 1, updated_at = clock_timestamp() WHERE user_id = target_id;
    DELETE FROM public.session WHERE "userId" = target_id;
    DELETE FROM public.account WHERE "userId" = target_id;
    DELETE FROM public.verification WHERE value = target_id OR identifier IN (target_id, original_email);
    -- Remove every capability for this email, including completed/competing drafts.
    WITH RECURSIVE retired AS (
        SELECT id FROM app_private.member_registrations WHERE email = original_email OR legacy_user_id = target_id
        UNION
        SELECT child.id FROM app_private.member_registrations child JOIN retired parent ON child.recovery_target_id = parent.id
    ) SELECT array_agg(id) INTO registration_ids FROM retired;
    UPDATE app_private.member_registrations SET recovery_target_id = NULL WHERE id = ANY(registration_ids);
    DELETE FROM app_private.member_registrations WHERE id = ANY(registration_ids);
    UPDATE public.invitations SET status = 'revoked', expires_at = least(expires_at, clock_timestamp()),
        token_hash = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        version = version + 1, updated_at = clock_timestamp()
        WHERE email = original_email AND status <> 'activated';

    tombstone_email := 'deleted-' || gen_random_uuid()::text || '@deleted.invalid';
    UPDATE public."user" SET email = tombstone_email,
        "emailVerified" = false, image = NULL, "updatedAt" = clock_timestamp() WHERE id = target_id;
    UPDATE public.members SET name = name || ' (Akun dihapus)' WHERE id = target_id;
    RETURN 'deleted';
END $$;
REVOKE ALL ON FUNCTION public.delete_user_account(text, integer) FROM PUBLIC;

-- A login admitted just before deletion must not recreate credentials/sessions
-- after the deleting transaction has committed.
CREATE FUNCTION app_private.reject_deleted_identity_auth() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE removed_at timestamptz;
BEGIN
    SELECT deleted_at INTO removed_at FROM public.account_access WHERE user_id = NEW."userId" FOR SHARE;
    IF removed_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Akun telah dihapus.'; END IF;
    RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.reject_deleted_identity_auth() FROM PUBLIC;
CREATE TRIGGER reject_deleted_session BEFORE INSERT OR UPDATE ON public.session
    FOR EACH ROW EXECUTE FUNCTION app_private.reject_deleted_identity_auth();
CREATE TRIGGER reject_deleted_credential BEFORE INSERT OR UPDATE ON public.account
    FOR EACH ROW EXECUTE FUNCTION app_private.reject_deleted_identity_auth();

-- Down Migration
DO $$ BEGIN RAISE EXCEPTION 'Forward-only: deleted credentials and capabilities cannot be restored.'; END $$;
