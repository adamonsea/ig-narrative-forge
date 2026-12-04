# Admin rules
- Roles: superadmin = platform/money; `has_role('admin')` alias (superadmin passes); agency via `agency_members`; owners via `can_manage_topic`. Money checks use the role server-side, never email. `/admin` = four tabs; retired areas behind `ADMIN_LEGACY`, data via `admin_archive_rows`, customers via read-only `admin_customer_directory`; nothing dropped.
