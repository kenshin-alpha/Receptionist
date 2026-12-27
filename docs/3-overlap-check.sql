-- Read-only query. Run before deploying the @Exclusion change to find any
-- booked appointments that already overlap each other for the same
-- practitioner. If this returns rows, resolve them manually (or expect
-- the exclusion-constraint ADD to fail with 23505 on those rows) BEFORE
-- the next deploy.
--
-- Safe to run on production; no writes, no locks beyond a short share.

SELECT
    a.id AS appointment_id_a,
    b.id AS appointment_id_b,
    a.practitioner_id,
    tstzrange(a.starts_at, a.ends_at, '[)') AS range_a,
    tstzrange(b.starts_at, b.ends_at, '[)') AS range_b
FROM appointments a
JOIN appointments b
  ON a.practitioner_id = b.practitioner_id
 AND a.id < b.id
 AND a.status = 'booked'
 AND b.status = 'booked'
 AND tstzrange(a.starts_at, a.ends_at, '[)') && tstzrange(b.starts_at, b.ends_at, '[)')
ORDER BY a.practitioner_id, a.starts_at;
