// UiPath bridge for Discovery Studio.
// Signs the visitor in, stores ideas in the Data Fabric "DiscoveryIdea" entity and
// starts the DiscoveryIdeaAssessor agent for each one. The page script (plain JS in
// index.html) talks to this module only through window.dsCloud.
import { UiPath } from '@uipath/uipath-typescript/core';
import { Entities } from '@uipath/uipath-typescript/entities';
import { Processes } from '@uipath/uipath-typescript/processes';
import { Jobs } from '@uipath/uipath-typescript/jobs';

// Per-environment IDs. Production = ILTTrainings / UiPathDefault, staging = ps_india / ProfServ.
const ENVS = {
  production: { entityId: '2fdc8089-1dfd-f111-b1a0-000d3ab35e43', folderPath: 'Shared/DiscoveryStudioAgents', folderId: 561956 },
  staging: { entityId: '0c1e6e88-26fd-f111-98e5-6045bdd87857', folderPath: 'Sid_Test/DiscoveryStudioAgents', folderId: 97525 },
};
const ENV = import.meta.env.MODE === 'staging' ? ENVS.staging : ENVS.production;
const ENTITY_ID = ENV.entityId; // DiscoveryIdea (tenant level)
const FOLDER_PATH = ENV.folderPath; // where the agent solution is deployed
const FOLDER_ID = ENV.folderId;
// Maestro flow: runs the DiscoveryIdeaAssessor agent and writes its result onto the record server-side.
const AGENT_PROCESS = 'DiscoveryIdeaAssessmentFlow';
const DONE_BAD = new Set(['Faulted', 'Stopped', 'Cancelled']);

export interface IdeaPayload {
  ideaKey: string;
  track: string;
  ideaName: string;
  businessFunction: string;
  description: string;
  organisation: string;
  businessUnit: string;
  answers: Record<string, unknown>;
  arr?: { value: number | null; breakdown: string };
  rule: {
    verdict: string | null;
    hoursPerYear: number | null;
    complexityPct: number | null;
    effortLevel: string | null;
    pattern: string;
    capabilities: string;
    why: string[];
  };
}

type Rec = Record<string, any> & { Id: string };

const errText = (e: unknown) => {
  const x = e as any;
  return String(x?.message || x?.error?.message || x || 'Unknown error').slice(0, 1900);
};
export const isForbidden = (e: unknown) => {
  const x = e as any;
  const s = x?.statusCode ?? x?.status ?? x?.response?.status;
  return s === 401 || s === 403 || /403|forbidden|not authori[sz]ed|permission/i.test(errText(e));
};

function recordFields(p: IdeaPayload) {
  const n = (v: number | null) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
  return {
    IdeaKey: p.ideaKey,
    Track: p.track,
    IdeaName: (p.ideaName || 'Untitled idea').slice(0, 300),
    BusinessFunction: (p.businessFunction || '').slice(0, 200),
    Description: (p.description || '').slice(0, 4000),
    Organisation: (p.organisation || '').slice(0, 200),
    BusinessUnit: (p.businessUnit || '').slice(0, 200),
    AnswersJson: JSON.stringify(p.answers).slice(0, 10000),
    RuleVerdict: p.rule.verdict || '',
    HoursPerYear: n(p.rule.hoursPerYear),
    ComplexityPct: n(p.rule.complexityPct),
    EffortLevel: p.rule.effortLevel || '',
    RuleAssessmentJson: JSON.stringify(p.rule).slice(0, 10000),
    EstimatedARR: p.arr ? p.arr.value : null,
    ArrBreakdown: p.arr ? (p.arr.breakdown || '').slice(0, 2000) : '',
  };
}

function agentInput(p: IdeaPayload) {
  return {
    track: p.track,
    ideaName: p.ideaName || 'Untitled idea',
    businessFunction: p.businessFunction || '',
    description: p.description || '',
    organisation: p.organisation || '',
    businessUnit: p.businessUnit || '',
    answers: JSON.stringify(p.answers),
    ruleAssessment: JSON.stringify(p.rule),
  };
}

function agentInputFromRecord(r: Rec) {
  return {
    track: r.Track || '',
    ideaName: r.IdeaName || '',
    businessFunction: r.BusinessFunction || '',
    description: r.Description || '',
    organisation: r.Organisation || '',
    businessUnit: r.BusinessUnit || '',
    answers: r.AnswersJson || '{}',
    ruleAssessment: r.RuleAssessmentJson || '{}',
  };
}

function outputFields(o: Record<string, any>) {
  const s = (v: unknown, max: number) => (v == null ? '' : String(v)).slice(0, max);
  const num = (v: unknown) => {
    const x = Number(v);
    return isFinite(x) ? x : null;
  };
  return {
    Status: 'Assessed',
    AgentClassification: s(o.classification, 100),
    AgentPriority: s(o.priority, 50),
    AgentValueScore: num(o.valueScore),
    AgentFeasibilityScore: num(o.feasibilityScore),
    AgentRiskScore: num(o.riskScore),
    AgentConfidence: s(o.confidence, 20),
    AgentSummary: s(o.summary, 2000),
    AgentRationale: s(o.rationale, 4000),
    AgentApproach: s(o.recommendedApproach, 4000),
    AgentCapabilities: s(o.uipathCapabilities, 2000),
    AgentBrief: s(o.brief, 10000),
    AgentOpenQuestions: s(o.openQuestions, 4000),
    AgentAgrees: typeof o.agreesWithRuleScore === 'boolean' ? o.agreesWithRuleScore : null,
    AgentDivergence: s(o.divergenceNote, 2000),
    AssessedAt: new Date().toISOString(),
    AssessmentError: '',
  };
}

async function init() {
  const sdk = new UiPath();
  const params = new URLSearchParams(location.search);
  const oauthError = params.get('error');
  if (oauthError) {
    history.replaceState({}, document.title, location.pathname + location.hash);
    throw new Error(params.get('error_description') || oauthError);
  }
  if (sdk.isInOAuthCallback()) {
    let ok = false;
    try {
      ok = await sdk.completeOAuth();
    } finally {
      history.replaceState({}, document.title, location.pathname + location.hash);
    }
    if (!ok || !sdk.isAuthenticated()) throw new Error('Sign-in did not complete');
  }
  await sdk.initialize(); // returns at once with a stored token, otherwise redirects to UiPath
  if (!sdk.isAuthenticated()) return new Promise<never>(() => {}); // browser is leaving for sign-in

  const entities = new Entities(sdk);
  const processes = new Processes(sdk);
  const jobs = new Jobs(sdk);

  async function startAgent(input: Record<string, string>) {
    const started = await processes.start({ name: AGENT_PROCESS }, {
      folderPath: FOLDER_PATH,
      inputArguments: JSON.stringify(input),
      // Run as the signed-in user, never as some other robot in the folder: the flow's
      // Data Fabric save uses the job's identity, and only users with the DiscoveryIdea role may write.
      runAsMe: true,
    });
    const key = started?.[0]?.key;
    if (!key) throw new Error('The agent did not start');
    return key;
  }

  async function assess(recordId: string, input: Record<string, string>) {
    try {
      const key = await startAgent({ recordId, ...input });
      await entities.updateRecord({ id: ENTITY_ID }, recordId, { Status: 'Assessing', AgentJobKey: key, AssessmentError: '' });
      return { status: 'Assessing', jobKey: key };
    } catch (e) {
      await entities.updateRecord({ id: ENTITY_ID }, recordId, { Status: 'Failed', AssessmentError: 'Could not start the agent: ' + errText(e) }).catch(() => {});
      return { status: 'Failed', error: errText(e) };
    }
  }

  return {
    /** Save (insert or update) an idea, then start the agent on it. */
    async saveIdea(p: IdeaPayload, recordId?: string | null) {
      const data = recordFields(p);
      let id = recordId || null;
      if (id) {
        try {
          await entities.updateRecord({ id: ENTITY_ID }, id, { ...data, Status: 'Submitted' });
        } catch (e) {
          id = null; // record gone or not ours any more: insert a fresh one
        }
      }
      if (!id) {
        const res = await entities.insertRecord({ id: ENTITY_ID }, { ...data, Status: 'Submitted' });
        id = res.Id;
      }
      const a = await assess(id, agentInput(p));
      return { recordId: id, ...a };
    },

    /** Mark an idea withdrawn when the customer removes it. */
    async withdraw(recordId: string) {
      await entities.updateRecord({ id: ENTITY_ID }, recordId, { Status: 'Withdrawn' });
    },

    /** Every idea in the entity (all pages). Throws a forbidden error for people without read access. */
    async listIdeas(): Promise<Rec[]> {
      const out: Rec[] = [];
      let page: any = await entities.getAllRecords(ENTITY_ID, { pageSize: 200, expansionLevel: 1 });
      out.push(...page.items);
      let guard = 0;
      while (page.hasNextPage && page.nextCursor && guard++ < 50) {
        page = await entities.getAllRecords(ENTITY_ID, { pageSize: 200, expansionLevel: 1, cursor: page.nextCursor });
        out.push(...page.items);
      }
      return out;
    },

    /** For records still shown as Assessing: pick up the flow's result, or mark the record Failed if the job died. */
    async collect(r: Rec): Promise<Rec> {
      if (r.Status !== 'Assessing' || !r.AgentJobKey) return r;
      let job: any;
      try {
        job = await jobs.getById(r.AgentJobKey, FOLDER_ID);
      } catch (e) {
        return r; // cannot see the job (yet); leave it
      }
      let patch: Record<string, any> | null = null;
      if (job.state === 'Successful') {
        // The flow saves the result itself; just re-read the record.
        const fresh = await entities.getRecordById(ENTITY_ID, r.Id, { expansionLevel: 1 }).catch(() => null);
        if (fresh && fresh.Status !== 'Assessing') return { ...r, ...fresh };
        // Older jobs started the agent directly: fall back to its output.
        let out: any = await jobs.getOutput(r.AgentJobKey, FOLDER_ID);
        if (typeof out === 'string') { try { out = JSON.parse(out); } catch { out = null; } }
        patch = out ? outputFields(out as Record<string, any>) : { Status: 'Failed', AssessmentError: 'The agent finished without output.' };
      } else if (DONE_BAD.has(job.state)) {
        patch = { Status: 'Failed', AssessmentError: ('Agent job ' + job.state + (job.info ? ': ' + job.info : '')).slice(0, 1900) };
      }
      if (!patch) return r;
      await entities.updateRecord({ id: ENTITY_ID }, r.Id, patch);
      return { ...r, ...patch };
    },

    /** Start the agent again for a record (inbox). */
    async reassess(r: Rec) {
      return assess(r.Id, agentInputFromRecord(r));
    },
  };
}

export type DsCloud = Awaited<ReturnType<typeof init>>;

declare global {
  interface Window {
    __dsCloudResolve?: (v: DsCloud | null, err?: string) => void;
  }
}

init()
  .then((api) => window.__dsCloudResolve?.(api))
  .catch((e) => {
    console.error('UiPath connection failed:', e);
    window.__dsCloudResolve?.(null, errText(e));
  });
