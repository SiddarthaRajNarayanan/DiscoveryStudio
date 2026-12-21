// Body of the DiscoveryEmailIntakeFlow "prepare" script step. build-intake.mjs puts public/scoring.js
// in front of it, so TR, score() and arrOf() are the web app's own. Reads the extraction agent's
// output and returns one Data Fabric-ready row per idea, scored exactly as the app scores it.
// Runtime: plain JavaScript, no imports (Maestro Flow script sandbox).
const X = $vars.extract.output || {};
const g = (o, k) => (o == null ? undefined : o[k] !== undefined ? o[k] : o[k.charAt(0).toUpperCase() + k.slice(1)]);
const str = v => (v == null ? '' : String(v)).trim();
const kycIn = g(X, 'kyc') || {};
const kyc = Object.create(null);
for (const k of ['organisation', 'businessUnit', 'contactName', 'contactEmail', 'industry', 'region', 'uipathFootprint', 'dealStage']) kyc[k] = str(g(kycIn, k));
const subject = str($vars.start.output.subject || '');
const stamp = new Date().toISOString().slice(0, 10);

const qList = track => {
  const out = [];
  for (const q of TR[track].qs) {
    if (q.f) for (const f of q.f) out.push({ k: f.k, label: f.l, o: f.o || null });
    else out.push({ k: q.k, label: q.h, o: q.o });
  }
  return out;
};
const r2 = v => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);

const ideas = (g(X, 'ideas') || []).map((idea, n) => {
  const track = TR[str(g(idea, 'track'))] ? str(g(idea, 'track')) : 'rpa';
  const given = {};
  for (const x of g(idea, 'answers') || []) given[str(g(x, 'key'))] = { answer: str(g(x, 'answer')), why: str(g(x, 'justification')) };
  const a = {}, answers = {}, evidence = [];
  let open = 0, assumed = 0;
  const ftes = str(g(idea, 'ftes'));
  if (ftes) answers['FTEs on this work'] = ftes;
  for (const q of qList(track)) {
    const gv = given[q.k] || { answer: '', why: 'Not discussed' };
    let val = gv.answer, why = gv.why || '';
    if (val !== '') {
      if (q.o) {
        const hit = q.o.find(o => o[0] === val) || q.o.find(o => o[0].toLowerCase() === val.toLowerCase());
        if (hit) val = hit[0];
        else { why = 'Answer "' + val + '" is not one of the options, so it was left blank. ' + why; val = ''; }
      } else {
        const num = parseFloat(val.replace(/,/g, ''));
        if (isFinite(num) && num >= 0) val = num;
        else { why = 'Not a number ("' + val + '"), left blank. ' + why; val = ''; }
      }
    }
    if (val !== '' && /^assumed/i.test(why)) assumed++;
    if (val === '') open++;
    else { a[q.k] = val; answers[q.label] = val; }
    evidence.push({ question: q.label, answer: val === '' ? '' : String(val), justification: why });
  }
  const it = { track, a };
  const s = score(it), arr = arrOf(it);
  const rule = {
    verdict: s.verdict, hoursPerYear: typeof s.hrs === 'number' && isFinite(s.hrs) ? Math.round(s.hrs) : null,
    complexityPct: typeof s.cpx === 'number' && isFinite(s.cpx) ? Math.round(s.cpx * 100) : null,
    effortLevel: s.level, pattern: s.pattern || '', capabilities: s.caps || '', why: s.why,
  };
  const ideaName = (str(g(idea, 'ideaName')) || 'Untitled idea').slice(0, 300);
  return {
    open, assumed,
    fields: {
      IdeaKey: ('email-' + $metadata.InstanceId + '-' + (n + 1)).slice(0, 64),
      Source: 'Email',
      SourceEmailSubject: subject.slice(0, 500),
      Track: track,
      IdeaName: ideaName,
      BusinessFunction: str(g(idea, 'businessFunction')).slice(0, 200),
      Description: str(g(idea, 'description')).slice(0, 4000),
      Organisation: kyc.organisation.slice(0, 200),
      BusinessUnit: kyc.businessUnit.slice(0, 200),
      ContactName: kyc.contactName.slice(0, 200),
      ContactEmail: kyc.contactEmail.slice(0, 256),
      Industry: kyc.industry.slice(0, 200),
      Region: kyc.region.slice(0, 200),
      UipathFootprint: kyc.uipathFootprint.slice(0, 2000),
      DealStage: kyc.dealStage.slice(0, 100),
      MeetingSummary: str(g(X, 'meetingSummary')).slice(0, 4000),
      DiscoveryReport: str(g(X, 'discoveryReport')).slice(0, 10000),
      AnswersJson: JSON.stringify(answers).slice(0, 10000),
      AnswerEvidenceJson: JSON.stringify(evidence).slice(0, 10000),
      RuleVerdict: rule.verdict || '',
      HoursPerYear: r2(rule.hoursPerYear),
      ComplexityPct: r2(rule.complexityPct),
      EffortLevel: rule.effortLevel || '',
      RuleAssessmentJson: JSON.stringify(rule).slice(0, 10000),
      EstimatedARR: arr ? arr.value : null,
      ArrBreakdown: arr ? (arr.breakdown || '').slice(0, 2000) : '',
      Status: 'Assessing',
    },
    agentInput: {
      track, ideaName,
      businessFunction: str(g(idea, 'businessFunction')),
      description: str(g(idea, 'description')),
      organisation: kyc.organisation, businessUnit: kyc.businessUnit,
      answers: JSON.stringify(answers), ruleAssessment: JSON.stringify(rule),
    },
  };
});
return { kyc, meetingSummary: str(g(X, 'meetingSummary')), discoveryReport: str(g(X, 'discoveryReport')), count: ideas.length, ideas, stamp };
