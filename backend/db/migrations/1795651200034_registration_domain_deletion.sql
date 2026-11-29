-- Up Migration
CREATE POLICY registration_domains_remove ON public.registration_email_domains FOR DELETE
    USING ((SELECT app_private.is_superadmin()));

-- Down Migration
DROP POLICY registration_domains_remove ON public.registration_email_domains;
