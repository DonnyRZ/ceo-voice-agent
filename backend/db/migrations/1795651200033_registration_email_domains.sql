-- Up Migration
CREATE TABLE public.registration_email_domains (
    domain text PRIMARY KEY CHECK (
        length(domain) <= 253
        AND domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$'
    ),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    created_by text REFERENCES public."user" (id)
);
INSERT INTO public.registration_email_domains (domain) VALUES ('egiresources.com');

ALTER TABLE public.registration_email_domains ENABLE ROW LEVEL SECURITY;
-- The registration form already publishes the allowed domains publicly.
CREATE POLICY registration_domains_read ON public.registration_email_domains FOR SELECT USING (true);
CREATE POLICY registration_domains_add ON public.registration_email_domains FOR INSERT
    WITH CHECK ((SELECT app_private.is_superadmin())
        AND created_by = nullif(current_setting('app.user_id', true), ''));

-- Down Migration
DROP TABLE public.registration_email_domains;
