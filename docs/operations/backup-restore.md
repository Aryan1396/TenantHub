# Backup, Restore & Disaster Recovery Guide

## 1. Full-Database Backup (Logical)
Run as `tenanthub_owner` (never expose backup storage to `tenanthub_app`):
```bash
pg_dump "$DATABASE_OWNER_URL" --format=custom --file="tenanthub_$(date +%Y%m%d_%H%M%S).dump"
```

## 2. Isolated Restore Drill
Always restore into an isolated target database first—never overwrite a shared multi-tenant database to recover a single tenant.
```bash
createdb -U tenanthub_owner tenanthub_restore_drill
pg_restore -U tenanthub_owner -d tenanthub_restore_drill tenanthub_backup.dump
DATABASE_OWNER_URL=postgresql://tenanthub_owner:tenanthub_owner_dev_pw@localhost:5432/tenanthub_restore_drill pnpm --filter @tenanthub/database verify:rls
```

## 3. Notes on Tenant-Level Recovery
- Restoring an entire database rolls back **all** tenants to the snapshot timestamp.
- For single-tenant recovery, restore to an isolated database and export the target tenant's rows scoped by `tenant_id`.
- RPO/RTO baselines must be measured on your target hardware during an actual restore drill.
