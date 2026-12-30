# Admin release certification

After deploying main, run:

```bash
cd /var/www/vidyasetu
bash scripts/admin-release-certify.sh
```

The default target is the live HTTPS API. Enter an existing Super Admin,
Platform Admin and Student account when prompted; passwords are hidden.
Alternatively provide access tokens through the SUPER_TOKEN, PLATFORM_TOKEN
and STUDENT_TOKEN environment variables using a secure local mechanism.
Never paste passwords or tokens into tickets, command history or shared logs.
The script exits nonzero on any required check failure, including failed or
missing authentication. It only reads domain data; normal login sessions may
be created. Run against a quiet environment when comparing aggregate counts.

The existing deployment smoke checks route reachability and unauthenticated
access. This additional check exercises actual authenticated admin reads,
capability-based access, syllabus options/coverage, Library filters and
pagination, and the learner boundary. It does not certify browser rendering,
real uploads, provider discovery, or publication.

## Final release acceptance (staging or disposable test data)

- Desktop, tablet and phone: open all admin sections with both admin roles,
  including dialogs, filters, keyboard navigation, English and Hindi; verify
  text contrast, aligned buttons, no overflow or invisible controls.
- Factory: select a playable source; verify rights, preview, save a single
  Library draft, edit, then review. Retry selection without creating duplicates.
- Upload: use a small original MP4, PDF or DOCX and confirm preview, persistence,
  and actionable errors for unsupported files and storage configuration.
  Learning media still uses the configured S3-compatible AWS bucket. Verify its
  credentials, browser CORS and object write/read permissions separately from
  homepage storage. A URL being signed is not proof of bucket permission.
- Publish an eligible resource publicly and verify anonymous Learn visibility;
  publish another with registered or class-restricted access and verify it is
  absent from public Learn and available only to eligible learners.
- Syllabus: fetch a supported official board/year/class, import the selected
  document index as a draft, review topic structure, publish, verify the
  matching learner's My Syllabus; also test unsupported scopes and PDF upload.
- Review Question Bank, diagnostics, bulk import, governance, community,
  competition, grievance, support and public-page draft/publish flows.
- Validate real login and permissions for an owner, restricted Platform Admin
  and ordinary learner, including attempts to bypass UI restrictions via API.

Do not run destructive fixture suites against production. Preserve existing
records and use a staging environment with the disposable E2E suites for
mutation coverage. Record deployment SHA, check output and unresolved items
before closing the release.
