-- Up Migration
-- A member can change only their own display name. Keep the runtime RLS
-- policies for access/roles/memberships unchanged.
CREATE FUNCTION public.update_member_name(next_name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
    actor_id text := nullif(current_setting('app.user_id', true), '');
    member_division uuid;
    normalized_name text := btrim(next_name);
BEGIN
    PERFORM pg_advisory_xact_lock(20261126, 1);
    SELECT access.division_id INTO member_division
    FROM public.account_access access JOIN public.divisions division ON division.id = access.division_id
    WHERE access.user_id = actor_id AND access.role = 'member' AND access.state = 'active'
        AND access.registration_complete AND access.deleted_at IS NULL AND division.status = 'active'
    FOR UPDATE OF access;
    IF member_division IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Akses Anggota Divisi aktif diperlukan.';
    END IF;
    IF normalized_name IS NULL OR length(normalized_name) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'Nama harus berisi 1 sampai 120 karakter.';
    END IF;
    UPDATE public."user" SET name = normalized_name, "updatedAt" = clock_timestamp()
        WHERE id = actor_id AND name IS DISTINCT FROM normalized_name;
    IF FOUND THEN
        UPDATE public.members SET name = normalized_name
            WHERE id = actor_id AND division_id = member_division;
        UPDATE public.account_access SET version = version + 1, updated_at = clock_timestamp()
            WHERE user_id = actor_id;
    END IF;
    RETURN normalized_name;
END $$;
REVOKE ALL ON FUNCTION public.update_member_name(text) FROM PUBLIC;

-- Down Migration
DROP FUNCTION public.update_member_name(text);
