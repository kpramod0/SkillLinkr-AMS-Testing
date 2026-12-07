-- admin@kiit.local is the local Global Super Admin alias. Older seeds and the
-- E7.1 migration also gave this account KIIT tenant authority by mistake.
INSERT INTO public.academic_super_admin_profiles (auth_user_id, email, name, status)
SELECT id, email, 'Local Super Administrator', 'active'
FROM auth.users
WHERE lower(email) = 'admin@kiit.local'
ON CONFLICT (auth_user_id) DO UPDATE
SET email = EXCLUDED.email, name = EXCLUDED.name, status = 'active';

-- Historical cycles reference this assignment as owner. Keep the record for
-- referential integrity, but revoke its tenant authority.
UPDATE public.institution_role_assignments
SET status = 'REVOKED', updated_at = now()
WHERE user_id IN (SELECT id FROM auth.users WHERE lower(email) = 'admin@kiit.local')
  AND status <> 'REVOKED';

DELETE FROM public.academic_admin_assignments
WHERE lower(email) = 'admin@kiit.local'
   OR auth_user_id IN (SELECT id FROM auth.users WHERE lower(email) = 'admin@kiit.local');
