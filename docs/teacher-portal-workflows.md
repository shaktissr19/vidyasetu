# Teacher Portal workflows

Teachers can save a draft, submit original text or PDF/audio/video for review, preview it, and correct rejected submissions. Platform reviewers need the Teacher review permission or Super Admin access. Approval publishes a public Learning resource and records its canonical asset and review. Rejection requires a reason. Content must be distribution-authorized.

Students and school administrators can request a subject connection. School requests are restricted to current school assignments. Activation requires student, teacher and platform approval, school approval for enrolled students, and guardian consent for minors or unknown ages. Platform reviewers must verify independent guardian relationships before a parent can consent. Connections can be revoked. Teachers can share their published public lessons with active connections.

## Release requirements

Apply migration 067 using the reviewed release preparation script before deploying the application. The script takes a database backup. The native deploy script checks the schema and does not run migrations.

Teacher binary uploads use the configured learning S3 bucket and server-side ClamAV `clamscan` with current signatures. Verify bucket permissions, storage credentials and scanner availability before enabling uploads. Failed scans or storage requests do not publish content.

The database-backed workflow tests mock authentication, object storage and malware scanning. Run browser tests with real role accounts and verify media playback, notifications and mobile layouts in the target environment.
