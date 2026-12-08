# Production Release Governance

This phase adds a fail-closed release gate to the production deployment workflow. It does not change the Worker runtime, Cloudflare resources, or deployed service.

## Required GitHub configuration

Configure these controls in **Settings** before the production workflow is allowed to deploy.

### 1. Protect `main` with classic branch protection

Open **Settings → Branches → Branch protection rules** and add a rule targeting the branch name `main`.

The current preflight uses GitHub's classic branch-protection API. Repository Rulesets are not accepted by this implementation and must not be treated as satisfying this check.

Require:
- Pull requests before merging (direct pushes blocked).
- The specific `quality` job check produced by the repository CI workflow (GitHub may display it as `CI / quality` with an event suffix).
- Rules enforced for administrators.
- Force pushes blocked.
- Branch deletion blocked.
- No users, teams, or apps listed as pull-request bypass actors.

The deployment preflight queries the classic branch-protection API and fails closed unless pull requests, the exact `quality` CI check, empty user/team/app pull-request bypass lists, administrator enforcement, disabled force pushes, and disabled branch deletion are confirmed. If the token cannot read the settings, deployment is blocked rather than assumed safe.

For a solo-maintained repository, a required PR does not require an approval from a second person. Do not configure an impossible reviewer count unless another eligible reviewer is available.

### 2. Add a read-only governance token

The branch-protection API requires repository **Administration: Read-only** permission. The built-in Actions `GITHUB_TOKEN` does not offer that permission as a workflow permission, so the preflight uses a separate fine-grained personal access token.

Create a fine-grained token with:
- Repository access limited to **Inteligence-layer** only.
- Repository permissions: **Administration — Read-only**.
- No write permissions.

Save it in **Settings → Secrets and variables → Actions** as:

`GOVERNANCE_READ_TOKEN`

This token is used only for the read-only branch-protection API request. Never paste it into chat, source files, workflow logs, or pull-request comments. The workflow intentionally blocks deployment when the secret is missing or cannot read the protection settings.

### 3. Create the `production` environment

Open **Settings → Environments → New environment**, create it with the exact name:

`production`

Configure:
- Required reviewers: select at least one trusted eligible GitHub user or team.
- Prevent self-review, if available and appropriate.
- Do not add bypass actors unless explicitly approved.

The deployment preflight checks that the environment exists and has a non-empty `required_reviewers` protection rule. The actual deploy job also references `environment: production`, so GitHub pauses the job for its configured approval before any Cloudflare deployment step can run.

### 4. Keep deployment credentials scoped

Retain the existing Actions secrets and repository variable:
- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `MCP_ACCESS_TOKEN`
- `CLOUDFLARE_D1_DATABASE_ID` (Actions variable)

Do not put credentials in workflow YAML, repository files, logs, or pull-request comments. This phase does not rotate or print any existing secret.

## Workflow release sequence

1. A push to `main` matching deployment paths, or a manual dispatch from `main`, starts the workflow.
2. `verify-release-governance` verifies classic branch protection with `GOVERNANCE_READ_TOKEN` and the production required-reviewer rule with the built-in `GITHUB_TOKEN` (`Actions: read`).
3. If either control is missing, inaccessible, or malformed, the workflow fails before reaching the deployment job.
4. If preflight passes, GitHub's `production` environment approval gate pauses the deploy job.
5. Only after approval does the job validate Cloudflare configuration, install dependencies, dry-run the Worker, apply remote D1 migrations, deploy, and run the remote smoke test.

A GitHub Actions environment approval is a human authorization gate; it does not mean the user approved a specific deployment in this chat. The repository owner must review the run details before approving it.

## Validation and limitations

- CI tests validate the workflow contract and source syntax. They do not prove that GitHub repository settings or secrets are configured.
- The live preflight validates the actual settings at workflow runtime and intentionally fails closed if it cannot read them.
- Do not merge this change until CI passes and the repository owner has configured and independently verified both protections and the governance token.
- This PR does not modify GitHub Settings, create the token or environment, change branch rules, merge itself, or run a production deployment.
