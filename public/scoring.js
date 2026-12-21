/* Discovery Studio questionnaire, scorecard and Approx. ARR.
   One source of truth: the web app loads this file (index.html), and agents/build-intake.mjs
   embeds it in the email-intake flow so ideas from transcripts are scored exactly the same way.
   Plain script, no imports or DOM: it must also run inside a Maestro Flow script step. */
/* ---------- scoring model: same answers, weights and assumptions as the UiPath Discovery Assessment workbook ---------- */
const A={days:260,hours:8,thr:1000,low:.35,med:.65,texec:.9,
  rpaEff:{Low:230.4,Medium:560,High:1536},agEff:{Low:392,Medium:1296,High:2784},tCase:{Low:2,Medium:4,High:8},tSetup:{Low:40,Medium:80,High:160}};
const FREQ=[["Daily",260],["Weekly",52],["Bi-weekly",26],["Monthly",12],["Quarterly",4],["Annually",1]];
const TFREQ=[["Weekly",52],["Bi-weekly",26],["Monthly",12],["Quarterly",4],["Twice a year",2],["Annually",1]];
const FUNCS=["Finance & Accounting","Human Resources","IT & Service Desk","Customer Service","Sales & Marketing","Supply Chain & Procurement","Operations","Legal, Risk & Compliance","Other"];
const STAB=[["No change expected",0],["Very small change",.2],["Some change",.4],["Major change",.8],["Being redesigned / replaced","Postpone"]];
const volQ=(what,unit)=>({k:"vol",t:"nums",h:"Volume",q:"How much of this work is there?",hint:"Rough numbers are enough. They turn into hours per year.",
  f:[{k:"freq",l:"How often does it come in?",o:FREQ},{k:"vol",l:"How many "+what+" each time?",n:1},{k:"aht",l:"Minutes a person spends on one "+unit,n:1}]});
const TR={
 agentic:{label:"Agentic use case",tag:"AI agents",letter:"A",color:"var(--teal)",title:"Work that needs judgement",
  blurb:"Someone reads emails, documents or chats, weighs things up and decides. The path changes from case to case.",eg:"e.g. triage and answer customer emails",
  about:{func:"Business function",name:"Use case name",ph:"e.g. Customer email triage and reply",desc:"What should the agent achieve?",dph:"What starts it, the key steps, the outcome"},
  qs:[{k:"dec",h:"Decision style",q:"How are decisions made in this work?",hint:"Agents earn their keep where rules alone run out.",o:[["Fixed rules only, no judgement",.1],["Mostly rules, occasional judgement",.5],["Judgement guided by policy / SOP / knowledge",1],["Expert judgement, open-ended reasoning",.7]]},
   {k:"inp",h:"Content type",q:"What does the agent need to read or understand?",o:[["Structured data only (forms, tables, system fields)",.2],["Semi-structured documents (invoices, forms, PDFs)",.6],["Unstructured text (emails, chats, tickets, contracts)",1],["Mixed: text, documents, images or voice",.9]]},
   {k:"var",h:"Path variability",q:"Does the work follow the same path every time?",o:[["Same steps every time",.1],["A few known variations",.5],["Many variations, depends on the case",1],["Unpredictable, every case is different",.8]]},
   volQ("cases","case"),
   {k:"hitl",h:"Human oversight",q:"How much human review is needed?",hint:"This sets how much of the work an agent can really take over.",o:[["Agent can act on its own; people review samples",.8],["Human approves exceptions only",.65],["Human approves every outcome",.4],["Agent only suggests; human does the work",.25]]},
   {k:"imp",h:"Impact of errors",q:"What happens if the agent gets it wrong?",o:[["Low: easily corrected",.1],["Medium: rework or delay",.4],["High: financial or customer impact",.7],["Critical: regulatory, legal or safety",1]]},
   {k:"sens",h:"Data sensitivity",q:"What kind of data is involved?",o:[["Public or internal only",.1],["Confidential business data",.4],["Personal data (PII)",.7],["Highly regulated (health, payment, legal)",1]]},
   {k:"know",h:"Knowledge sources",q:"Is the knowledge needed for this work written down?",hint:"Agents ground their answers in your policies, SOPs and past cases.",o:[["Documented and up to date (SOPs, policies, knowledge base)",0],["Documented but outdated or scattered",.4],["Mostly in people's heads",.8],["No specific knowledge needed",0]]},
   {k:"sys",h:"Number of systems",q:"How many systems must the agent read from or act in?",o:[["1 system",.1],["2-3 systems",.3],["4-5 systems",.6],["More than 5 systems",1]]},
   {k:"acc",h:"System access",q:"How can those systems be accessed?",o:[["APIs available for most systems",.1],["Mix of APIs and screens (UI)",.4],["Screens (UI) only",.6],["Not sure",.5]]}]},
 testing:{label:"Testing scope",tag:"Test automation",letter:"T",color:"var(--purple)",title:"Testing an application",
  blurb:"Test cases are run by hand before each release and you want them automated.",eg:"e.g. SAP order-to-cash regression pack",
  about:{func:"Application area",funcFree:1,name:"Application and test suite",ph:"e.g. SAP S/4HANA: order-to-cash regression",desc:"What is tested?",dph:"Key business flows and when the suite is run"},
  qs:[{k:"app",h:"Application type",q:"What type of application is tested?",o:[["Web application",.1],["Desktop application (Windows / Java)",.3],["Mobile app (iOS / Android)",.5],["API / services (no UI)",.1],["SAP (ECC / S/4HANA / Fiori)",.3],["Packaged / SaaS app (Salesforce, Workday, Oracle, ServiceNow)",.3],["Mainframe / terminal",.6],["Citrix / VDI-hosted application",.8]]},
   {k:"uis",h:"Application stability",q:"How often do the application screens change?",o:[["Rarely changes",0],["Minor changes each release",.2],["Changes frequently",.5],["Being rebuilt or migrated","Postpone"]]},
   {k:"env",h:"Test environment",q:"Is a test environment available?",o:[["Dedicated and stable",0],["Shared, mostly available",.3],["Limited or unstable",.7],["No test environment","Environment First"]]},
   {k:"doc",h:"Test case documentation",q:"How well are the test cases documented?",o:[["Step-by-step test cases documented",0],["High-level scenarios only",.4],["Not documented, in testers' heads",.8]]},
   {k:"typ",h:"Test type",q:"What is the main type of testing?",o:[["Functional regression",.85],["End-to-end business process",.75],["API / integration",.9],["Smoke / sanity",.9],["User acceptance (UAT)",.4],["Performance / load",.7]]},
   {k:"vol",t:"nums",h:"Volume",q:"How big is the test effort?",hint:"Rough numbers are enough.",f:[{k:"cyc",l:"How often is the full set run?",o:TFREQ},{k:"cases",l:"Test cases in scope",n:1},{k:"mins",l:"Minutes to run one test case by hand",n:1}]},
   {k:"cur",h:"Current automation",q:"How much is already automated?",o:[["None",0],["Under 25%",.15],["25-50%",.4],["50-75%",.6],["Over 75%",.85]]},
   {k:"steps",h:"Steps per test",q:"How many steps does a typical test case have?",o:[["Up to 10 steps",.1],["10-25 steps",.3],["25-50 steps",.6],["More than 50 steps",1]]},
   {k:"data",h:"Test data",q:"How easy is it to get test data?",o:[["Readily available and reusable",0],["Needs preparation each cycle",.4],["Hard to get (masked or synthetic data needed)",.8]]},
   {k:"apps",h:"Applications per test",q:"How many applications does one end-to-end test touch?",o:[["1 application",.1],["2-3 applications",.3],["4-5 applications",.6],["More than 5 applications",1]]},
   {k:"tool",h:"Current test tool",q:"What do you test with today?",o:[["None: manual (Excel / Word)"],["UiPath Test Cloud"],["Open source (Selenium, Playwright, etc.)"],["Other commercial test tool"],["Not sure"]]},
   {k:"alm",h:"ALM / DevOps tool",q:"Where are requirements and defects managed?",o:[["Jira"],["Azure DevOps"],["SAP Solution Manager / Cloud ALM"],["ServiceNow"],["Other tool"],["None"]]}]},
 rpa:{label:"RPA process",tag:"Robots",letter:"R",color:"var(--accent)",title:"Repetitive, rule-based work",
  blurb:"The same steps every time, clear rules, data that sits in fields and tables.",eg:"e.g. post vendor invoices in the ERP",
  about:{func:"Business function",name:"Process name",ph:"e.g. Vendor invoice posting",desc:"What happens in this process?",dph:"What starts it, the key steps, the outcome"},
  qs:[{k:"dec",h:"Decision type",q:"Are the decisions rule-based or judgement-based?",o:[["Fully rule-based","Feasible",.1],["Mostly rule-based","Feasible",.2],["Some judgement involved","Feasible",.4],["Mostly judgement-based","Agentic Candidate",.7],["Fully judgement-based","Agentic Candidate",.7]]},
   {k:"inp",h:"Input type",q:"What do most of your inputs look like?",hint:"Structured means fixed fields, like a spreadsheet cell or a form. Unstructured means free text, like an email.",o:[["Digital and Structured","Feasible",1],["Digital and Unstructured","Feasible",1],["Paper / not digital, Structured","Digitize First",.5],["Paper / not digital, Unstructured","Low Feasibility",.3]]},
   {k:"pst",h:"Process stability",q:"How will the process change in the next 6 months?",hint:"Think of new regulation, reorganisation or a redesign.",o:STAB},
   {k:"ast",h:"Application stability",q:"How will the applications change in the next 6 months?",hint:"Upgrades, migrations, new screens or reports.",o:STAB},
   volQ("transactions","transaction"),
   {k:"err",h:"Errors",q:"How often do human errors or rework happen?",o:[["Rarely (under 2%)"],["Sometimes (2-5%)"],["Often (5-10%)"],["Very often (over 10%)"]]},
   {k:"steps",h:"Number of steps",q:"How many steps does the process have?",o:[["Up to 10 steps",.1],["10-15 steps",.2],["15-25 steps",.4],["25-40 steps",.6],["More than 40 steps",1]]},
   {k:"exc",h:"Exceptions",q:"How many cases cannot be completed the standard way?",o:[["Under 5% of cases",.03],["5-15% of cases",.1],["15-30% of cases",.22],["Over 30% of cases",.4]]},
   {k:"apps",h:"Number of applications",q:"How many applications are used in the process?",o:[["1 application",.1],["2-3 applications",.3],["4-5 applications",.6],["More than 5 applications",1]]},
   {k:"acc",h:"Application access",q:"How are the applications accessed?",o:[["Web or desktop apps (browser / installed)",1],["APIs available for most apps",.8],["Mainframe / terminal emulator",1.2],["Citrix / VDI / remote desktop",1.6],["Not sure",1.2]]},
   {k:"scan",h:"Scanned input",q:"Are any inputs scanned or handwritten?",o:[["Yes",1.2],["No",1]]},
   {k:"str",h:"Structured data",q:"What share of your input data is structured?",o:[["80% or more",0],["60-80%",.4],["40-60%",.7],["Under 40%",1]]}]}
};
const optOf=(t,k,f)=>{for(const q of TR[t].qs){if(q.k===k&&q.o)return q.o;if(q.f)for(const x of q.f)if(x.k===k)return x.o}return null};
function sc(it,k,col){const o=optOf(it.track,k),a=it.a[k];if(!o||a==null)return null;const r=o.find(x=>x[0]===a);return r?r[col||1]:null}
const isN=v=>typeof v==="number"&&isFinite(v);
const lvl=c=>!isN(c)?null:c<=A.low?"Low":c<=A.med?"Medium":"High";
const all=(...v)=>v.every(isN);
function score(it){
  const a=it.a,r={verdict:null,hrs:null,cpx:null,level:null,eff:null,prio:null,caps:"",fit:null,extra:[],why:[]};
  const num=k=>{const v=parseFloat(a[k]);return isFinite(v)&&v>=0?v:null};
  if(it.track==="agentic"){
    const d=sc(it,"dec"),i=sc(it,"inp"),v=sc(it,"var"),h=sc(it,"hitl"),im=sc(it,"imp"),se=sc(it,"sens"),kn=sc(it,"know"),sy=sc(it,"sys"),ac=sc(it,"acc");
    const fr=sc(it,"freq"),fte=all(fr,num("vol"),num("aht"))?fr*num("vol")*num("aht")/60/A.hours/A.days:null;
    if(all(d,i,v)){r.fit=.4*d+.3*i+.3*v;r.verdict=r.fit>=.65?"Strong Agentic Fit":r.fit>=.4?"Hybrid: Agent + Automation":"Better Fit for RPA"}
    const risk=all(im,se)?.6*im+.4*se:null,riskL=risk==null?null:risk<=.35?"Low":risk<=.65?"Medium":"High";
    const pot=all(r.fit,h)?r.fit*h:null;r.pot=pot;r.risk=riskL;r.ready=all(kn,ac)?1-(kn+ac)/2:null;
    r.hrs=all(pot,fte)?pot*fte*A.days*A.hours:null;
    r.cpx=all(kn,sy,ac,risk)?Math.min(1,(.25*kn+.2*sy+.15*ac+.25*risk)/.85):null;r.level=lvl(r.cpx);r.eff=r.level?A.agEff[r.level]:null;
    if(r.verdict&&r.verdict!=="Better Fit for RPA"&&all(h,sy)&&riskL){
      r.pattern=(h<=.25?"Assistive agent: suggests, human decides":h<=.4?"Agent prepares, human approves every outcome":riskL==="High"?"Agent with human approval step (high risk)":h<=.65?"Agent acts, human handles exceptions":"Autonomous agent with robot / API tools")+(sy>=.6?", orchestrated across systems":"");
      r.caps="Agent Builder"+(sy>=.6?" + Maestro":"")+(a.know==="No specific knowledge needed"?"":" + context grounding")+(a.inp&&a.inp.startsWith("Structured")?"":" + IXP")+(h<.8?" + Action Center (human in the loop)":"")+(a.acc&&a.acc.startsWith("APIs")?" + Integration Service / API Workflows":a.acc==="Screens (UI) only"?" + UI automation robots":" + Robots + Integration Service")}
    if(r.verdict==="Better Fit for RPA")r.pattern="Rule-based automation: assess as an RPA process";
    r.extra=[["Agentic fit",r.fit,"pct"],["Risk",riskL],["Readiness",r.ready,"pct"]];
    if(r.fit!=null)r.why.push(r.fit>=.65?"The work relies on judgement and varied content, which is where agents add most.":r.fit>=.4?"Part judgement, part routine: an agent for the thinking and automation for the steps.":"The work is mostly fixed rules on structured data, so a robot is the simpler answer.");
    if(riskL)r.why.push(riskL==="High"?"Errors would be costly or the data is sensitive, so a human approval step and guardrails are needed.":riskL==="Medium"?"Moderate risk: keep a human on exceptions.":"Low risk if something goes wrong.");
    if(r.ready!=null)r.why.push(r.ready>=.75?"Knowledge and system access are largely in place.":"Some groundwork first: documented knowledge or system access.");
  }else if(it.track==="testing"){
    const ap=sc(it,"app"),ui=sc(it,"uis"),en=sc(it,"env"),dc=sc(it,"doc"),ty=sc(it,"typ"),cu=sc(it,"cur"),st=sc(it,"steps"),da=sc(it,"data"),ps=sc(it,"apps"),cy=sc(it,"cyc"),n=num("cases"),m=num("mins");
    if(ap!=null&&ui!=null&&en!=null&&dc!=null)r.verdict=ui==="Postpone"?"Postpone":en==="Environment First"?"Environment First":"Feasible";
    const auto=all(ty,da)&&ui!=null?Math.max(0,ty*(1-.5*(isN(ui)?ui:1))*(1-.25*da)):null;r.pot=auto;
    const nc=all(n,cu,auto)?Math.round(n*(1-cu)*auto):null;r.ncase=nc;
    r.hrs=all(nc,m,cy)?nc*m/60*cy*A.texec:null;
    r.cpx=all(ap,st,da,ps,dc)&&en!=null?Math.min(1,.2*ap+.2*st+.2*da+.15*ps+.15*dc+.1*(isN(en)?en:1)):null;r.level=lvl(r.cpx);
    r.eff=r.level&&isN(nc)?A.tSetup[r.level]+nc*A.tCase[r.level]:null;r.pay=all(r.eff,r.hrs)&&r.hrs>0?r.eff/(r.hrs/12):null;
    if(r.verdict&&a.typ&&a.data)r.caps="Test Manager + Studio test automation"+(a.doc&&a.doc.startsWith("Step-by-step")?"":" + Autopilot for Testers (test design)")+(a.app&&a.app.startsWith("SAP")?" + SAP heatmap and change impact analysis":"")+((a.app&&a.app.startsWith("API"))||a.typ==="API / integration"?" + API test automation":"")+(a.app&&a.app.startsWith("Mobile")?" + mobile test automation":"")+(a.typ==="Performance / load"?" + performance testing":"")+(a.uis==="Changes frequently"?" + Healing Agent":"")+(a.data&&a.data.startsWith("Readily")?"":" + test data management")+(!a.alm||a.alm==="None"||a.alm==="Other tool"?"":" + "+a.alm+" integration");
    r.extra=[["Automatable",auto,"pct"],["Test cases to automate",nc,"n"],["Payback",r.pay,"mo"]];
    if(r.verdict)r.why.push(r.verdict==="Feasible"?"The application and environment are stable enough to automate against.":r.verdict==="Postpone"?"The application is being rebuilt, so automated tests would break. Revisit after the change.":"A test environment is needed before automation can start.");
    if(auto!=null)r.why.push("About "+Math.round(auto*100)+"% of the manual test cases look automatable.");
    if(r.pay!=null)r.why.push("The effort pays back in about "+r.pay.toFixed(1)+" months of saved execution time.");
  }else{
    const d=sc(it,"dec"),dl=sc(it,"dec",2),i=sc(it,"inp"),dig=sc(it,"inp",2),p=sc(it,"pst"),s=sc(it,"ast"),st=sc(it,"steps"),ex=sc(it,"exc"),ps=sc(it,"apps"),ac=sc(it,"acc"),sn=sc(it,"scan"),sr=sc(it,"str");
    const fr=sc(it,"freq"),fte=all(fr,num("vol"),num("aht"))?fr*num("vol")*num("aht")/60/A.hours/A.days:null;
    if(d&&i&&p!=null&&s!=null)r.verdict=d==="Agentic Candidate"?d:i==="Low Feasibility"?i:i==="Digitize First"?i:(p==="Postpone"||s==="Postpone")?"Postpone":"Feasible";
    const fs=r.verdict==="Feasible"?.5*p+.5*s:1;
    const auto=all(dig,ex,sr,dl)?Math.max(0,dig*(1-ex-.5*sr-.1*dl)):null;r.pot=auto;
    r.hrs=all(auto,fte)?auto*fte*A.days*A.hours:null;
    r.cpx=r.verdict&&all(st,ps,dl,sr,ac,sn)?Math.min(1,(.1*fs+.1*st+.1*ps+.3*dl+.4*sr)*ac*sn):null;r.level=lvl(r.cpx);r.eff=r.level?A.rpaEff[r.level]:null;
    if(r.verdict&&a.exc&&a.acc&&a.scan)r.caps=r.verdict==="Agentic Candidate"?"Agent Builder + Maestro: assess as an agentic use case":"Studio + Orchestrator + Robots"+(a.scan==="Yes"||a.inp!=="Digital and Structured"?" + IXP / Document Understanding":"")+(a.acc.startsWith("APIs")?" + Integration Service / API Workflows":"")+(a.acc.startsWith("Citrix")?" + AI Computer Vision":"")+(a.dec==="Some judgement involved"||ex>=.2?" + Action Center (human in the loop)":"");
    r.extra=[["Automation potential",auto,"pct"],["Handling time reduction",auto==null?null:auto*2/3,"pct"]];
    if(r.verdict)r.why.push({Feasible:"Rule-based, digital and stable: a good shape for a robot.","Agentic Candidate":"The work leans on judgement, so an AI agent is the better fit than a robot.","Digitize First":"Inputs are still on paper. Digitise them first, then automate.","Low Feasibility":"Paper-based and unstructured inputs make this hard to automate today.",Postpone:"The process or its applications are about to change. Automate after the change."}[r.verdict]);
    if(auto!=null)r.why.push("About "+Math.round(auto*100)+"% of the work could run without a person.");
  }
  if(r.level)r.why.push({Low:"Low effort: few systems, clean inputs.",Medium:"Medium effort: some complexity to design around.",High:"High effort: plan it as a project."}[r.level]);
  return r;
}
const ROUTE={"Agentic Candidate":"agentic","Better Fit for RPA":"rpa"};
const VCLASS={"Feasible":"p-quick","Strong Agentic Fit":"p-quick","Hybrid: Agent + Automation":"p-strat"};
const BLOCK=new Set(["Agentic Candidate","Better Fit for RPA","Postpone","Digitize First","Environment First","Low Feasibility"]);
const plottable=r=>r.verdict&&!BLOCK.has(r.verdict)&&isN(r.cpx)&&isN(r.hrs);
/* ---------- Approx. ARR: potential UiPath licence revenue (delivery team only) ----------
   PLACEHOLDER PRICES. Indicative list prices in USD per year, NOT UiPath's price book.
   Replace with your real figures before quoting, then rebuild and redeploy. */
const PRICE={
  unattendedRobot:8000,     // per unattended robot / year
  testRobot:6000,           // per test robot / year
  actionCenterUser:1200,    // per Action Center (human-in-the-loop) user / year
  testManagerUser:1500,     // per Test Manager user / year
  agentRun:0.40,            // per agent run (agent units consumed per case)
  ixpPer1000Pages:120,      // document / IXP processing per 1,000 pages
  minArr:5000               // floor: smallest deal worth quoting
};
const SIZE={robotHoursPerYear:4000,robotSpeedup:2,testRobotHoursPerYear:2000,testSpeedup:3,pagesPerDoc:2,reviewMinutes:3,reviewerHoursPerYear:1500};
const usd=n=>"$"+Math.round(n).toLocaleString("en-US");
function arrOf(it){const r=score(it),a=it.a,lines=[];let t=0;
  const num=k=>{const v=parseFloat(a[k]);return isFinite(v)&&v>=0?v:null};
  const add=(qty,unit,price,label)=>{if(!(qty>0))return;const c=qty*price;t+=c;lines.push(label+": "+(Number.isInteger(qty)?qty.toLocaleString("en-US"):qty.toFixed(1))+" "+(qty===1&&/s$/.test(unit)&&!/pages$/.test(unit)?unit.slice(0,-1):unit)+" × "+(price<1?"$"+price.toFixed(2):usd(price))+" = "+usd(c))};
  const robotsFor=h=>Math.max(1,Math.ceil(h/SIZE.robotSpeedup/SIZE.robotHoursPerYear));
  if(!plottable(r))return {value:null,breakdown:r.verdict?"Not sized: scorecard verdict is "+r.verdict+".":"Not sized: answers incomplete."};
  const caps=r.caps||"";
  if(it.track==="rpa"){const fr=sc(it,"freq"),tx=all(fr,num("vol"))?fr*num("vol"):0;
    add(robotsFor(r.hrs),"unattended robots",PRICE.unattendedRobot,"Robots");
    if(/IXP|Document Understanding/.test(caps)&&tx)add(Math.ceil(tx*SIZE.pagesPerDoc/1000),"× 1,000 pages",PRICE.ixpPer1000Pages,"Document processing");
    if(/Action Center/.test(caps))add(Math.max(1,Math.ceil(tx*(sc(it,"exc")||.1)*SIZE.reviewMinutes/60/SIZE.reviewerHoursPerYear)),"users",PRICE.actionCenterUser,"Action Center");
  }else if(it.track==="agentic"){const fr=sc(it,"freq"),cases=all(fr,num("vol"))?fr*num("vol"):0,h=sc(it,"hitl")??.65;
    add(Math.round(cases),"agent runs",PRICE.agentRun,"Agent");
    if(/robots/i.test(caps))add(robotsFor(r.hrs||0),"unattended robots",PRICE.unattendedRobot,"Robots for UI steps");
    if(/IXP/.test(caps)&&cases)add(Math.ceil(cases*SIZE.pagesPerDoc/1000),"× 1,000 pages",PRICE.ixpPer1000Pages,"Document processing");
    if(/Action Center/.test(caps))add(Math.max(1,Math.ceil(cases*(1-h)*SIZE.reviewMinutes/60/SIZE.reviewerHoursPerYear)),"users",PRICE.actionCenterUser,"Action Center");
  }else{const nc=r.ncase||0,cy=sc(it,"cyc")||12,m=num("mins")||10;
    add(Math.max(1,Math.ceil(nc*cy*m/60/SIZE.testSpeedup/SIZE.testRobotHoursPerYear)),"test robots",PRICE.testRobot,"Test robots");
    add(2+Math.ceil(nc/250),"users",PRICE.testManagerUser,"Test Manager");
  }
  if(t<PRICE.minArr){lines.push("Raised to the "+usd(PRICE.minArr)+" minimum");t=PRICE.minArr}
  const v=Math.round(t/1000)*1000;
  return {value:v,breakdown:lines.join("\n")+"\nTotal ≈ "+usd(v)+" / year (indicative placeholder prices)"}}
