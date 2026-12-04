-- ── Branch admins and the owner ───────────────────────────────────
-- admin, branch null   → owner: both branches + the admin panel with every branch
-- admin, branch 'pos1' → Matthew Sports admin: its terminal + an admin panel for it only
-- admin, branch 'pos2' → Vybe Girl admin: likewise for Vybe Girl
-- staff, branch set    → one branch's billing terminal only
-- Everyone signs in through one passcode box; the passcode decides where they land.

alter table pos_accounts drop constraint if exists pos_accounts_branch_matches_role;
alter table pos_accounts add constraint pos_accounts_branch_matches_role check (
  role = 'admin' or (role = 'staff' and branch is not null)
);
