-- Apply Row-Level Security (RLS) to every tenant-owned table.
-- Must be executed as table owner (`tenanthub_owner`).
-- Runtime role `tenanthub_app` is NOSUPERUSER NOBYPASSRLS.

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'tenant_settings',
    'tenant_memberships',
    'tenant_roles',
    'tenant_role_permissions',
    'membership_roles',
    'tenant_invitations',
    'teams',
    'team_members',
    'projects',
    'project_members',
    'project_statuses',
    'labels',
    'tasks',
    'task_assignees',
    'task_labels',
    'task_comments',
    'task_activity',
    'upload_intents',
    'attachments',
    'subscriptions',
    'invoices',
    'billing_operations',
    'entitlement_overrides',
    'quota_counters',
    'usage_events',
    'notifications',
    'notification_preferences',
    'export_jobs',
    'import_jobs',
    'integration_keys',
    'webhook_endpoints',
    'webhook_deliveries',
    'tenant_audit_logs',
    'outbox_events',
    'processed_events',
    'idempotency_keys'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_app_permissive ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I
         AS PERMISSIVE
         FOR ALL
         TO tenanthub_app
         USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)
         WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
      tbl
    );
  END LOOP;
END
$$;

-- Narrowly allow tenanthub_app to read its own memberships during auth bootstrap (/me/tenants)
-- when app.auth_user_id is set transaction-locally. Never grants write access or other users' rows.
DROP POLICY IF EXISTS auth_bootstrap_membership_read ON tenant_memberships;
CREATE POLICY auth_bootstrap_membership_read ON tenant_memberships
  AS PERMISSIVE
  FOR SELECT
  TO tenanthub_app
  USING (
    user_id = NULLIF(current_setting('app.auth_user_id', true), '')::uuid
  );

-- Narrowly allow tenanthub_app to look up a single invitation by exact token_hash during acceptance
DROP POLICY IF EXISTS invite_token_lookup ON tenant_invitations;
CREATE POLICY invite_token_lookup ON tenant_invitations
  AS PERMISSIVE
  FOR SELECT
  TO tenanthub_app
  USING (
    token_hash = NULLIF(current_setting('app.invite_token_hash', true), '')
  );
