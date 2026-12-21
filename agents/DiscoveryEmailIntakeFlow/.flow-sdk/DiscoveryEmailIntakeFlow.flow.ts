// Email intake for Discovery Studio.
// An email lands in the Outlook folder "Discovery" with a Zoom/Teams transcript (pasted in the body or attached).
// The DiscoveryTranscriptExtractor agent fills in the questionnaire for every idea discussed, with a justification
// per answer; the web app's own scoring code (public/scoring.js, embedded by agents/build-intake.mjs) scores each
// idea; each idea is saved to DiscoveryIdea and assessed by DiscoveryIdeaAssessor; a summary table is emailed.
// The summary goes to the address in the Orchestrator asset DiscoveryIntakeNotifyTo (kept out of source control).
import {
  flow, onEvent, lookup, script, agent, connector, dataFabricCreate, dataFabricUpdate,
  js, tmpl, v, err, asset, types, type FlowVars,
} from "@uipath/maestro-builder-sdk";
import { PREPARE_JS } from "./intake.generated.ts";

const OUTLOOK = { connection: "outlook365", folder: "shared" };
const cur = (path: string) => v(`eachIdea.currentItem.${path}`);
const FIELDS = [
  "IdeaKey", "Source", "SourceEmailSubject", "Track", "IdeaName", "BusinessFunction", "Description",
  "Organisation", "BusinessUnit", "ContactName", "ContactEmail", "Industry", "Region", "UipathFootprint",
  "DealStage", "MeetingSummary", "DiscoveryReport", "AnswersJson", "AnswerEvidenceJson", "RuleVerdict", "HoursPerYear",
  "ComplexityPct", "EffortLevel", "RuleAssessmentJson", "EstimatedARR", "ArrBreakdown", "Status",
];
const AGENT_INPUTS = ["track", "ideaName", "businessFunction", "description", "organisation", "businessUnit", "answers", "ruleAssessment"];

export default flow("469f3b03-815e-4d7f-9faa-f09d25e2390e")
  .schemaVersion("1.9")
  .name("DiscoveryEmailIntakeFlow")
  .trigger(onEvent({
    connector: "uipath-microsoft-outlook365",
    event: "email-received",
    where: {
      parentFolderId: lookup({ connector: "uipath-microsoft-outlook365", event: "email-received" }, "parentFolderId")
        .by("displayName", "Discovery"),
    },
    ...OUTLOOK,
  }))
  .asset("notifyTo", { kind: "string", name: "DiscoveryIntakeNotifyTo" })
  .var("files", types.array, [])
  .var("results", types.array, [])
  .step("readEmail", script(readEmail, { returns: { subject: "string", from: "string", bodyText: "string" } }))
  // Transcript files: .vtt, .txt, .docx or .pdf. No matching attachment is not an error for this flow.
  .step("download", connector("uipath-microsoft-outlook365", "download-email-attachment", {
    id: js`$vars.start.output.id`,
    fileName: "*.vtt|*.txt|*.docx|*.pdf|*.md",
    excludeInlineAttachments: true,
  }, OUTLOOK), { updates: { files: js`$vars.download.output.Response ? [$vars.download.output.Response] : []` } })
  .onError((h) => h.stepToRef("archive"))
  // Once read (body captured, attachments downloaded), file the email under Discovery/Archive.
  // Outlook gives a moved message a new id, so this must come after every step that reads it.
  .step("archive", connector("uipath-microsoft-outlook365", "move-email", {
    id: js`$vars.start.output.id`,
    destinationId: lookup("uipath-microsoft-outlook365", "move-email", "destinationId")
      .by("displayName", "Inbox/Discovery/Archive"),
  }, OUTLOOK))
  .onError((h) => h.stepToRef("extract"))
  .step("extract", agent({
    location: "in-solution",
    project: "DiscoveryTranscriptExtractor",
    flavour: "lowcode",
    inputs: {
      emailSubject: js`$vars.readEmail.output.subject`,
      emailFrom: js`$vars.readEmail.output.from`,
      emailBody: js`$vars.readEmail.output.bodyText`,
      attachments: v("files"),
    },
  }))
  .step("prepare", script({ code: PREPARE_JS, returns: "object" }))
  .loop("eachIdea", js`$vars.prepare.output.ideas`, (b) => b
    .step("save", dataFabricCreate({
      entity: "DiscoveryIdea",
      values: Object.fromEntries(FIELDS.map((f) => [f, cur(`fields.${f}`)])),
    }))
    .step("assess", agent({
      location: "in-solution",
      project: "DiscoveryIdeaAssessor",
      flavour: "lowcode",
      inputs: Object.fromEntries(AGENT_INPUTS.map((k) => [k, cur(`agentInput.${k}`)])),
    }))
    .onError((h) => h
      .step("markFailed", dataFabricUpdate({
        entity: "DiscoveryIdea",
        record: { byId: js`$vars.save.output.Id` },
        set: { Status: "Failed", AssessmentError: tmpl`Agent failed: ${err("assess", "message")} ${err("assess", "detail")}` },
      }), { updates: { results: js`[...$vars.results, { idea: $vars.eachIdea.currentItem.fields, open: $vars.eachIdea.currentItem.open, assumed: $vars.eachIdea.currentItem.assumed, status: "Assessment failed", rationale: "" }]` } })
      .continue())
    .step("saveAssessment", dataFabricUpdate({
      entity: "DiscoveryIdea",
      record: { byId: js`$vars.save.output.Id` },
      set: {
        Status: "Assessed",
        AgentClassification: js`$vars.assess.output.classification`,
        AgentPriority: js`$vars.assess.output.priority`,
        AgentValueScore: js`$vars.assess.output.valueScore`,
        AgentFeasibilityScore: js`$vars.assess.output.feasibilityScore`,
        AgentRiskScore: js`$vars.assess.output.riskScore`,
        AgentConfidence: js`$vars.assess.output.confidence`,
        AgentSummary: js`$vars.assess.output.summary`,
        AgentRationale: js`$vars.assess.output.rationale`,
        AgentApproach: js`$vars.assess.output.recommendedApproach`,
        AgentCapabilities: js`$vars.assess.output.uipathCapabilities`,
        AgentBrief: js`$vars.assess.output.brief`,
        AgentOpenQuestions: js`$vars.assess.output.openQuestions`,
        AgentAgrees: js`$vars.assess.output.agreesWithRuleScore`,
        AgentDivergence: js`$vars.assess.output.divergenceNote`,
        AssessedAt: js`new Date().toISOString()`,
        AssessmentError: "",
      },
    }), { updates: { results: js`[...$vars.results, { idea: $vars.eachIdea.currentItem.fields, open: $vars.eachIdea.currentItem.open, assumed: $vars.eachIdea.currentItem.assumed, status: "Assessed", rationale: $vars.assess.output.rationale }]` } }))
  .step("compose", script(compose, { returns: { subject: "string", html: "string" } }))
  .step("notify", connector("uipath-microsoft-outlook365", "send-email", {
    "message.toRecipients": asset("notifyTo"),
    "message.subject": js`$vars.compose.output.subject`,
    "message.body.contentType": "html",
    "message.body.content": js`$vars.compose.output.html`,
    saveAsDraft: false,
    saveToSentItems: true,
  }, OUTLOOK))
  .build();

function readEmail($vars: FlowVars) {
  const raw = String($vars.start.output.body?.content || $vars.start.output.bodyPreview || "");
  const text = raw
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/tr>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
  return {
    subject: String($vars.start.output.subject || ""),
    from: String($vars.start.output.from?.emailAddress?.address || ""),
    bodyText: text.slice(0, 200000),
  };
}

function compose($vars: FlowVars) {
  const esc = (s: unknown) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const num = (n: unknown) => (typeof n === "number" && isFinite(n) ? Math.round(n).toLocaleString("en-US") : "–");
  const k = $vars.prepare.output.kyc || {};
  const rows = $vars.results || [];
  const trackName: Record<string, string> = { agentic: "Agentic", rpa: "RPA", testing: "Testing" };
  const td = 'style="border:1px solid #d0d7de;padding:6px 8px;vertical-align:top"';
  const th = 'style="border:1px solid #d0d7de;padding:6px 8px;background:#f3f4f6;text-align:left"';
  const total = rows.reduce((t: number, r: any) => t + (typeof r.idea.EstimatedARR === "number" ? r.idea.EstimatedARR : 0), 0);
  const kycRows = [["Organisation", k.organisation], ["Business unit", k.businessUnit], ["Contact", [k.contactName, k.contactEmail].filter(Boolean).join(" · ")],
    ["Industry", k.industry], ["Region", k.region], ["UiPath today", k.uipathFootprint], ["Deal stage", k.dealStage]]
    .filter((r) => r[1]).map((r) => `<tr><th ${th}>${esc(r[0])}</th><td ${td}>${esc(r[1])}</td></tr>`).join("");
  const ideaRows = rows.map((r: any) => `<tr>
<td ${td}><strong>${esc(r.idea.IdeaName)}</strong><br><span style="color:#57606a">${esc(r.idea.BusinessFunction)}</span></td>
<td ${td}>${esc(trackName[r.idea.Track] || r.idea.Track)}</td>
<td ${td} align="right">${num(r.idea.HoursPerYear)}</td>
<td ${td} align="right">${r.idea.ComplexityPct == null ? "–" : esc(r.idea.ComplexityPct) + "%"}</td>
<td ${td}>${esc(r.idea.EffortLevel || "–")}</td>
<td ${td} align="right">${typeof r.idea.EstimatedARR === "number" ? "$" + num(r.idea.EstimatedARR) : "–"}</td>
<td ${td} align="right">${esc(r.assumed || 0)} / ${esc(r.open)}</td>
<td ${td}>${esc(r.status)}</td></tr>`).join("");
  const inline = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  const md = (src: string) => {
    let out = "", list = "";
    const close = () => { if (list) { out += `</${list}>`; list = ""; } };
    for (const line of String(src || "").split(/\r?\n/)) {
      const l = line.trim();
      let m;
      if (!l) { close(); continue; }
      if ((m = l.match(/^#{1,4}\s+(.*)$/))) { close(); out += `<h3 style="font-size:15px;margin:16px 0 6px">${inline(m[1])}</h3>`; continue; }
      if ((m = l.match(/^[-*]\s+(.*)$/))) { if (list !== "ul") { close(); out += '<ul style="margin:4px 0 8px 18px;padding:0">'; list = "ul"; } out += `<li>${inline(m[1])}</li>`; continue; }
      if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); out += '<ol style="margin:4px 0 8px 18px;padding:0">'; list = "ol"; } out += `<li>${inline(m[1])}</li>`; continue; }
      close(); out += `<p style="margin:6px 0">${inline(l)}</p>`;
    }
    close();
    return out;
  };
  const org = k.organisation || "Unknown customer";
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1f2328">
<p>Discovery Studio processed <strong>${esc($vars.readEmail.output.subject)}</strong>: ${rows.length} idea${rows.length === 1 ? "" : "s"} saved to the Inbox.</p>
${$vars.prepare.output.meetingSummary ? `<p>${esc($vars.prepare.output.meetingSummary)}</p>` : ""}
${kycRows ? `<table style="border-collapse:collapse;margin:12px 0">${kycRows}</table>` : ""}
${rows.length ? `<table style="border-collapse:collapse;margin:12px 0">
<tr><th ${th}>Idea</th><th ${th}>Track</th><th ${th}>Hours / yr</th><th ${th}>Complexity</th><th ${th}>Effort</th><th ${th}>Approx. ARR*</th><th ${th}>Assumed / unanswered</th><th ${th}>Status</th></tr>
${ideaRows}
<tr><td ${td} colspan="5"><strong>Total</strong></td><td ${td} align="right"><strong>$${num(total)}</strong></td><td ${td} colspan="2"></td></tr>
</table>` : "<p>No automation ideas were found in the email.</p>"}
${$vars.prepare.output.discoveryReport ? `<h2 style="font-size:17px;margin:20px 0 4px">Discovery report</h2>${md($vars.prepare.output.discoveryReport)}` : ""}
<p style="color:#57606a;font-size:12px">Each answer and its justification from the call, the scorecard reasons and the agent's assessment are in the Discovery Studio Inbox. "Assumed" answers are typical values the agent chose so the idea can be sized; "unanswered" questions had no basis at all. Both need confirming with the customer. *Approx. ARR uses placeholder list prices: indicative only.</p>
</div>`;
  return { subject: `Discovery Studio: ${org}, ${rows.length} idea${rows.length === 1 ? "" : "s"} captured`, html };
}
