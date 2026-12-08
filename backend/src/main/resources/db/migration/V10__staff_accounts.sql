-- Staff accounts (role STAFF, created by the admin). role is VARCHAR, so the new value needs no change here.
-- enabled: the admin can switch a staff account off when someone leaves (a disabled account can't log in).
-- Customers and the admin are never disabled; the column is simply TRUE for them.
ALTER TABLE users ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE;
