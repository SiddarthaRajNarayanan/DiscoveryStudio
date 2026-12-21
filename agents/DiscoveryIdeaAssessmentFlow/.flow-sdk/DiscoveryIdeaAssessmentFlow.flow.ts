// @decompiled-from DiscoveryIdeaAssessmentFlow.flow sha256:f4846cbc66cc0189841cd33d02e7a74ce83aaee61b84edbe4b20ceaf0888012b scripts=function fetch
import { flow, manual, agent, dataFabricUpdate, input, out, err, lit, js, tmpl, types } from "@uipath/maestro-builder-sdk";

// Runs the DiscoveryIdeaAssessor agent on one Discovery Studio idea and writes the
// assessment onto its DiscoveryIdea record, so results land without anyone opening the Inbox.
export default flow("f441c8b7-9ca4-4fc7-baab-7a934c531d17")
  .schemaVersion("1.9")
  .name("DiscoveryIdeaAssessmentFlow")
  .trigger(manual(), { version: "1.0" })
  .input({
    recordId: types.string,
    track: types.string,
    ideaName: types.string,
    businessFunction: types.string,
    description: types.string,
    organisation: types.string,
    businessUnit: types.string,
    answers: types.string,
    ruleAssessment: types.string,
  })
  .output({ status: types.string })
  .step("assess", agent({
    location: "in-solution",
    project: "DiscoveryIdeaAssessor",
    flavour: "lowcode",
    inputs: {
      track: input("track"),
      ideaName: input("ideaName"),
      businessFunction: input("businessFunction"),
      description: input("description"),
      organisation: input("organisation"),
      businessUnit: input("businessUnit"),
      answers: input("answers"),
      ruleAssessment: input("ruleAssessment"),
    },
  }))
  .onError((h) => h
    .step("markFailed", dataFabricUpdate({
      entity: "DiscoveryIdea",
      record: { byId: input("recordId") },
      set: {
        Status: "Failed",
        AssessmentError: tmpl`Agent failed: ${err("assess", "message")} ${err("assess", "detail")}`,
      },
    }))
    .return({ status: lit("Failed") }))
  .step("saveAssessment", dataFabricUpdate({
    entity: "DiscoveryIdea",
    record: { byId: input("recordId") },
    set: {
      Status: "Assessed",
      AgentClassification: out("assess", "classification"),
      AgentPriority: out("assess", "priority"),
      AgentValueScore: out("assess", "valueScore"),
      AgentFeasibilityScore: out("assess", "feasibilityScore"),
      AgentRiskScore: out("assess", "riskScore"),
      AgentConfidence: out("assess", "confidence"),
      AgentSummary: out("assess", "summary"),
      AgentRationale: out("assess", "rationale"),
      AgentApproach: out("assess", "recommendedApproach"),
      AgentCapabilities: out("assess", "uipathCapabilities"),
      AgentBrief: out("assess", "brief"),
      AgentOpenQuestions: out("assess", "openQuestions"),
      AgentAgrees: out("assess", "agreesWithRuleScore"),
      AgentDivergence: out("assess", "divergenceNote"),
      AssessedAt: js`new Date().toISOString()`,
      AssessmentError: "",
    },
  }))
  .return({ status: lit("Assessed") })
  .build();
