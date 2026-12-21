# UiPath Discovery Studio: Coded App

Source: `index.html` (page + plain JS) and `src/cloud.ts` (UiPath SDK bridge). `npm run build` writes `dist/`; never edit `dist/` by hand.

## Agentic back end (since 1.1.0)
- **Data Fabric** entity `DiscoveryIdea` (tenant level, record-level access on), id `2fdc8089-1dfd-f111-b1a0-000d3ab35e43`. Status: Submitted → Assessing → Assessed / Failed / Withdrawn.
- **Agent** `DiscoveryIdeaAssessor` (low-code, Claude Sonnet 5.5), solution in `~/discovery-studio-agents`, deployed to folder `Shared/DiscoveryStudioAgents` (key 12cde8d0-11dd-44e4-b2b7-7b7e6fb6b04d, id 561956).
- **Maestro flow** `DiscoveryIdeaAssessmentFlow` (same solution and folder, source in `agents/DiscoveryIdeaAssessmentFlow/`): runs the agent and writes the result onto the record (or Status Failed + AssessmentError). Inputs: `recordId` + the 8 agent inputs, all strings. Rebuilding it needs Node 22.6 or newer.
- **Runtime flow**: on save the app inserts/updates the record and starts the flow as the signed-in user; the result lands in Data Fabric with no one opening the app. The Inbox (shown only to people who can read the entity) re-reads records still marked Assessing, marks dead jobs Failed, and offers Run / Re-run agent.
- **OAuth client** "Discovery Studio (coded app)", id `83ea7f2d-8799-4c2a-83a7-24b4eb9154d4`, scopes DataFabric.Data.Read/Write, OR.Jobs, OR.Execution.Read, OR.Folders.Read.
- **Access needed**: contributors need DF create/update on DiscoveryIdea + folder role **Discovery Agent Runner** (Jobs.Create, Jobs.View, Processes.View; key efbc6b0b-fa15-4fc8-9360-1360fcd1a256) in Shared/DiscoveryStudioAgents; the delivery team also needs DF read. Data Fabric roles are set in the portal (Data Fabric → Manage access).

## Approx. ARR (since 1.2.0)
Potential UiPath licence revenue per idea, computed by fixed rules in `index.html` (`arrOf`) from the answers and scorecard, saved as `EstimatedARR` + `ArrBreakdown` on the record, and shown only in the Inbox and CSV (never to customers).
- RPA: unattended robots (hours automated ÷ 2 speed-up ÷ 4,000 robot hours) + document pages if IXP is suggested + Action Center users for exceptions.
- Agentic: agent runs (cases per year) + robots for UI steps + document pages + Action Center reviewers.
- Testing: test robots (executions × minutes ÷ 3 ÷ 2,000) + Test Manager users.
- **The prices in the `PRICE` block are placeholders, not UiPath's price book.** Edit `PRICE` / `SIZE` at the top of the ARR section, then build and redeploy. Ideas keep the ARR they were saved with until they are saved again.

## Staging (ps_india / ProfServ on staging.uipath.com)
- CLI profile `staging`: `uip login --profile staging --authority https://staging.uipath.com --organization ps_india --tenant ProfServ`
- Data Fabric `DiscoveryIdea` id `0c1e6e88-26fd-f111-98e5-6045bdd87857`; agents solution deployed to `Sid_Test/DiscoveryStudioAgents` (key 39d27dfe-728d-4498-a696-33152c384fd0, id 97525).
- OAuth client "Discovery Studio (coded app)" id `6663490a-0060-42e2-bc6a-7e258e3113e3`; config in `uipath.staging.json`. IDs per environment live in `ENVS` in `src/cloud.ts`.
- Ship staging (use the same version as production):
```
npm run build:staging
uip codedapp pack ./dist-staging --name discovery-studio --display-name "UiPath Discovery Studio" --version <v> --output-dir ./.uipath-staging --profile staging
uip codedapp publish --name discovery-studio --version <v> --type Web --folder-key d7f56794-62c1-4613-bcf5-0fe24ecb7f47 --uipath-dir ./.uipath-staging --profile staging
uip codedapp deploy --name discovery-studio --display-name "UiPath Discovery Studio" --path-name discovery-studio --version <v> --folder-key d7f56794-62c1-4613-bcf5-0fe24ecb7f47 --client-id 6663490a-0060-42e2-bc6a-7e258e3113e3 --profile staging
```
- Caution: `publish` writes `.uipath/app.config.json` even with `--uipath-dir`, and `deploy` reads it. Ship one environment at a time: publish then deploy, and after a staging deploy move `.uipath/app.config.json` into `.uipath-staging/`.
- Agents solution: `uip solution publish agents/dist/<zip> --wait --profile staging`, then `uip solution deploy run ... --parent-folder-key d7f56794-62c1-4613-bcf5-0fe24ecb7f47 --profile staging` (first install) or upgrade the existing deployment.

## Email intake (since 1.3.0, solution 1.2.1)
Drop an email into the Outlook folder **Inbox/Discovery** of the connected mailbox: a Zoom/Teams transcript (pasted or attached as .vtt, .txt, .docx, .pdf, .md) or just a written summary of the opportunity.
- `DiscoveryEmailIntakeFlow` (Maestro Flow, Outlook 365 "email received" trigger, runs as robot account `discovery-robot`): reads the email, downloads transcript attachments, moves the email to **Inbox/Discovery/Archive**, then runs `DiscoveryTranscriptExtractor`.
- `DiscoveryTranscriptExtractor` (low-code agent, Analyze Files tool) returns customer details (KYC), every idea with an answer to every questionnaire question labelled Stated / Inferred / Assumed with a justification, a meeting summary and a Markdown discovery report. When only FTEs are known it derives volume and handling time from them, labelled as assumptions.
- Each idea is scored with the web app's own code (`public/scoring.js`, embedded in the flow by `agents/build-intake.mjs`), saved to DiscoveryIdea (`Source` = Email), assessed by `DiscoveryIdeaAssessor`, and a summary email (table plus discovery report) is sent to the address in the Orchestrator asset `DiscoveryIntakeNotifyTo`.
- After changing the questionnaire or scoring in `public/scoring.js`, or `agents/intake/prepare.js`, run `node agents/build-intake.mjs`, recompile the flow (Node 22: `uip maestro flow compile .flow-sdk/DiscoveryEmailIntakeFlow.flow.ts -o DiscoveryEmailIntakeFlow.flow`), then pack, publish and upgrade the solution.
- Setup per tenant: an Outlook 365 connection in the solution folder (made by the mailbox owner), the robot account in the folder with Automation User plus the tenant role Allow to be Automation User, and Data Fabric access (Read, Create, Update on DiscoveryIdea) granted in Data Fabric. Folder roles alone do not grant access to a tenant-level entity.
- Deploy with `uip solution deploy config get` → `config link` the existing Outlook connection (otherwise a new unauthenticated copy is created) → set `DiscoveryIntakeNotifyTo` and enable the trigger → `deploy upgrade --config-file`. Upgrades keep the trigger's robot target.
- Pinning the trigger to a robot: Orchestrator's `ApiTriggers(<id>)/UiPath.Server.Configuration.OData.UpdateEventTrigger` action. Always send `eventParams` (connection, operation, object, filter, parentFolderId parameter) together with `jobParams`, because sending `jobParams` alone clears the trigger's mailbox filter.
- Moving an email back into Discovery does not retrigger it (the trigger looks at the received time): forward it to yourself instead.

## Repo layout
- `index.html`, `src/cloud.ts`: the coded app (Vite). `npm install && npm run build`.
- `agents/`: UiPath solution DiscoveryStudioAgents (agent + flow). Ship with `uip solution pack/publish/deploy` from that folder.

## Troubleshooting

- The app starts the flow with `runAsMe: true`. The flow's Data Fabric save runs as the job's identity. Without RunAsMe, Orchestrator may pick another robot in the folder (for example one inherited from Shared) that has no DiscoveryIdea access, and the save then fails with 403 (incident 300208).

## Live deployments
| Where | Org / Tenant / Folder | URL |
|---|---|---|
| Cloud (main) | ILTTrainings / UiPathDefault / Shared (key baef009e-689d-4ef9-8325-58bc17a5c8a1) | https://ILTTrainings.uipath.host/discovery-studio |
| Staging | ps_india / ProfServ / Sid_Test (key d7f56794-62c1-4613-bcf5-0fe24ecb7f47) | https://ps-india.staging.uipath.host/discovery-studio |

Both environments run the same version (1.2.0) with their own Data Fabric table, agent + flow and OAuth client.

Package name `discovery-studio`, display name "UiPath Discovery Studio", current version 1.3.0 (deployed 2026-12-21 to ILTTrainings and to staging).

## Access (ILTTrainings)
Custom folder role **App Viewer** (key e5fc89d1-1a56-461c-ad4b-64ab10095385, only `Apps.View`), granted on Shared to:
- two delivery-team colleagues (see Orchestrator → Shared → Assign accounts)

Add someone:
```
uip admin users invite --email "<email>"
uip or users import --username <email> --type DirectoryUser \
  --folder-key baef009e-689d-4ef9-8325-58bc17a5c8a1 --role-keys e5fc89d1-1a56-461c-ad4b-64ab10095385
```

## Ship an update (bump the version each time)
```
cd ~/discovery-studio
uip login --authority https://cloud.uipath.com --organization ilttrainings --tenant UiPathDefault
npm run build
uip codedapp pack ./dist --name discovery-studio --display-name "UiPath Discovery Studio" --version <v> --output-dir ./.uipath
uip codedapp publish --name discovery-studio --version <v> --type Web --folder-key baef009e-689d-4ef9-8325-58bc17a5c8a1 --uipath-dir ./.uipath
uip codedapp deploy --name discovery-studio --display-name "UiPath Discovery Studio" --path-name discovery-studio --version <v> --folder-key baef009e-689d-4ef9-8325-58bc17a5c8a1
```

## Notes
- The page is a standalone HTML file built as a Claude artifact. Outside Claude, `window.claude` is missing, so answers stay in each browser's localStorage and are shared through Download CSV or Copy as text. The team inbox only works inside Claude.
- Your account lacks publish rights in psindiacoe (Development). A leftover 1.0.0 package sits in your Personal Workspace feed there.
