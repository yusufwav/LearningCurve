// Certifications per target role: indicative prices (USD list prices,
// Dec 2026, providers change fees; always confirm on the official page),
// honest caveats, and the official ways to take each one.
import { getConcept } from "./profile.js";

const C = (id, name, provider, priceUSD, priceLabel, level, benefit, caveat, concepts, listings) => ({
  id, name, provider, priceUSD, priceLabel, level, benefit, caveat, concepts, listings,
});

export const CERTS_BY_TARGET = {
  sde: [
    C("fcc-js", "JavaScript Algorithms & Data Structures", "freeCodeCamp", 0, "Free", "Beginner", "300 hours of project-based JS + algorithms; portfolio-ready proof for internships.", "Self-paced and unproctored, value comes from the projects in your GitHub, not the certificate itself.", ["dsa", "python"], [
      { provider: "freeCodeCamp (official)", priceNote: "Free, entire course + certificate", url: "https://www.freecodecamp.org/learn/javascript-algorithms-and-data-structures-v8" },
    ]),
    C("hackerrank-core", "HackerRank Skill Certifications", "HackerRank", 0, "Free (limited attempts)", "Core", "Timed skill tests (Problem Solving, Java/Python) recruiters can verify with a link.", "Free attempts are limited per skill; don't burn them unprepared.", ["dsa", "aptitude", "python"], [
      { provider: "HackerRank (official)", priceNote: "Free test, limited retakes", url: "https://www.hackerrank.com/certification" },
    ]),
    C("meta-frontend", "Meta Front-End Developer Certificate", "Meta via Coursera", 49, "~$49/mo Coursera subscription", "Intermediate", "React-focused professional certificate; strong signal for frontend intern roles.", "Subscription math: finishing in 2 months (~$98) vs dragging 7 months (~$343), audit individual courses free first.", ["web-react", "backend-apis"], [
      { provider: "Coursera (official)", priceNote: "~$49/month, financial aid available", url: "https://www.coursera.org/professional-certificates/meta-front-end-developer" },
      { provider: "Audit route", priceNote: "Several modules free to audit (no certificate)", url: "https://www.coursera.org/professional-certificates/meta-front-end-developer" },
    ]),
    C("aws-cp", "AWS Certified Cloud Practitioner", "Amazon Web Services", 100, "$100 exam fee", "Foundational", "Cloud vocabulary every SDE interview now assumes; portable across Indian IT services too.", "Exam fee is the real cost (~₹8,500 in India); training itself can be free on AWS Skill Builder.", ["backend-apis", "os"], [
      { provider: "AWS Certification (exam)", priceNote: "$100 at Pearson VUE centres", url: "https://aws.amazon.com/certification/certified-cloud-practitioner/" },
      { provider: "AWS Skill Builder (prep)", priceNote: "Free tier training", url: "https://skillbuilder.aws/" },
    ]),
    C("oracle-java", "Oracle Certified Java Foundations", "Oracle", 245, "$245 exam fee", "Foundational", "Signals Java + OOP fundamentals for services companies that still run Java stacks.", "Only worth it if targeting Java stacks; Python shops won't weight it.", ["python", "dsa"], [
      { provider: "Oracle University (exam)", priceNote: "$245 exam voucher", url: "https://education.oracle.com/java-certification" },
    ]),
  ],
  "data-analyst": [
    C("kaggle-learn", "Kaggle Learn Micro-courses", "Kaggle", 0, "Free", "Beginner", "Hands-on SQL, Pandas, data viz micro-courses with certificates of completion.", "Certificates are completion badges, not proctored credentials, the notebooks you publish matter more.", ["sql", "python", "ml-basics"], [
      { provider: "Kaggle Learn (official)", priceNote: "Free, whole library", url: "https://www.kaggle.com/learn" },
    ]),
    C("dbt-fundamentals", "dbt Fundamentals", "dbt Learn", 0, "Free", "Beginner", "Analytics-engineering basics (models, tests) free from dbt itself.", "Free badge, not an exam credential, pairs well with a portfolio repo.", ["sql", "dbms"], [
      { provider: "dbt Learn (official)", priceNote: "Free courses + badge", url: "https://www.getdbt.com/learn" },
    ]),
    C("google-da", "Google Data Analytics Certificate", "Google via Coursera", 49, "~$49/mo Coursera subscription", "Beginner", "The most-hired beginner analyst credential; SQL + R + Tableau basics in one path.", "Subscription math applies; audit-for-free exists but assignments then aren't graded.", ["sql", "aptitude", "communication"], [
      { provider: "Coursera (official)", priceNote: "~$49/month, ~6 months at 10h/week", url: "https://www.coursera.org/professional-certificates/google-data-analytics" },
    ]),
    C("pl300", "Microsoft Power BI Data Analyst (PL-300)", "Microsoft", 165, "$165 exam fee", "Associate", "The BI tool most Indian analyst job posts list by name.", "It's a hard exam for beginners, do it after 6+ months of real Power BI work.", ["sql", "communication"], [
      { provider: "Microsoft Learn (prep)", priceNote: "Free learning paths", url: "https://learn.microsoft.com/power-bi/" },
      { provider: "Pearson VUE (exam)", priceNote: "$165 exam fee", url: "https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/" },
    ]),
    C("aws-de", "AWS Certified Data Engineer, Associate", "Amazon Web Services", 300, "$300 exam fee", "Associate", "Serious signal for data-engineering-leaning analyst roles.", "Expensive and technical; overkill for pure analyst applications, cloud practitioner first.", ["backend-apis", "sql", "dbms"], [
      { provider: "AWS Certification (exam)", priceNote: "$300 exam fee", url: "https://aws.amazon.com/certification/certified-data-engineer-associate/" },
      { provider: "AWS Skill Builder (prep)", priceNote: "Free tier training", url: "https://skillbuilder.aws/" },
    ]),
  ],
  "it-services": [
    C("google-it-support", "Google IT Support Certificate", "Google via Coursera", 49, "~$49/mo Coursera subscription", "Beginner", "Networking, OS and security fundamentals in job-ready language.", "Subscription math; the same material is free on Google's own support docs.", ["os", "communication"], [
      { provider: "Coursera (official)", priceNote: "~$49/month, ~6 months at 10h/week", url: "https://www.coursera.org/professional-certificates/google-it-support" },
    ]),
    C("az900", "Microsoft Azure Fundamentals (AZ-900)", "Microsoft", 99, "$99 exam fee", "Foundational", "Cloud basics Indian services clients ask for by name in fresher JDs.", "Cheapest serious cloud credential; don't pay a coaching institute lakhs for it.", ["backend-apis", "os"], [
      { provider: "Microsoft Learn (prep)", priceNote: "Free learning path", url: "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/" },
      { provider: "Pearson VUE (exam)", priceNote: "$99 exam fee", url: "https://learn.microsoft.com/en-us/credentials/certifications/azure-fundamentals/" },
    ]),
    C("aws-cp-its", "AWS Certified Cloud Practitioner", "Amazon Web Services", 100, "$100 exam fee", "Foundational", "Pairs with AZ-900 to cover both big clouds services clients use.", "Pick one cloud first; collecting both without projects adds little.", ["backend-apis", "os"], [
      { provider: "AWS Certification (exam)", priceNote: "$100 at Pearson VUE centres", url: "https://aws.amazon.com/certification/certified-cloud-practitioner/" },
      { provider: "AWS Skill Builder (prep)", priceNote: "Free tier training", url: "https://skillbuilder.aws/" },
    ]),
    C("comptia-a", "CompTIA A+ (Core 1 + Core 2)", "CompTIA", 716, "~$358 per exam × 2", "Core", "The classic hardware/OS support credential; still listed in support job posts.", "Two exams = two fees (~$716 total), the priciest beginner cert here; maths only if aiming at support roles specifically.", ["os", "communication"], [
      { provider: "CompTIA (official)", priceNote: "Two exam vouchers, check regional pricing", url: "https://www.comptia.org/certifications/a" },
    ]),
    C("itil4", "ITIL 4 Foundation", "PeopleCert", 495, "~$495 exam (varies by provider)", "Foundation", "ITSM vocabulary (incident/change/problem) that client interviews assume.", "Prices vary wildly by training partner, buy the exam voucher only, skip bundled courses.", ["communication", "aptitude"], [
      { provider: "PeopleCert (official)", priceNote: "Exam fee varies by region/provider", url: "https://www.peoplecert.org/itil-4-foundation" },
    ]),
  ],
  govt: [
    C("ccc", "CCC, Course on Computer Concepts", "NIELIT", 12, "~₹600-1,000 exam fee", "Foundational", "Government-recognised computer certificate asked for in many clerk/assistant posts.", "Exam fee is small but centres/limited seats, apply early; cheap coaching versions add nothing.", ["communication", "aptitude"], [
      { provider: "NIELIT (official)", priceNote: "Exam fee approx. ₹600 + application charges", url: "https://www.nielit.gov.in/" },
    ]),
    C("swayam", "SWAYAM / NPTEL Certificates", "Govt of India (SWAYAM)", 12, "~₹1,000 per exam", "Varies", "Proctored university certificates (IIT/IIM content) usable in interviews and some govt job qualifications.", "Course is free; only the proctored exam costs. Credit transfer depends on your university's rules.", ["aptitude", "python", "communication"], [
      { provider: "SWAYAM (official)", priceNote: "Free learning, ~₹1,000 proctored exam", url: "https://swayam.gov.in/" },
      { provider: "NPTEL (official)", priceNote: "Free learning, exam fee at centre", url: "https://nptel.ac.in/" },
    ]),
    C("tally-gst", "TallyPrime + GST Certification", "Tally / authorised institutes", 60, "~₹5,000-15,000 (institute-set)", "Skill", "Practical accounting-software skill for clerk/account-assistant posts.", "Institute fees vary hugely for the same content, Tally's own free material covers most of it.", ["aptitude", "communication"], [
      { provider: "Tally Solutions (official)", priceNote: "Free learning resources; certification via partners", url: "https://tallysolutions.com/" },
    ]),
    C("google-da-govt", "Google Data Analytics Certificate", "Google via Coursera", 49, "~$49/mo Coursera subscription", "Beginner", "Useful if pivoting from govt-exam prep to private data roles later.", "Subscription math; not a government-recognised credential for post eligibility.", ["sql", "aptitude"], [
      { provider: "Coursera (official)", priceNote: "~$49/month", url: "https://www.coursera.org/professional-certificates/google-data-analytics" },
    ]),
  ],
};

/** Certifications for a target, cheapest first. */
export function certsForTarget(targetKey) {
  const list = CERTS_BY_TARGET[targetKey] ?? CERTS_BY_TARGET.sde;
  return [...list].sort((a, b) => a.priceUSD - b.priceUSD);
}

export const CERTS_EARNED_KEY = "learningcurve-certs-earned-v1";

export function loadEarnedCerts() {
  try {
    const raw = localStorage.getItem(CERTS_EARNED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveEarnedCerts(set) {
  try {
    localStorage.setItem(CERTS_EARNED_KEY, JSON.stringify([...set]));
  } catch {
    /* private mode — marks last this visit only */
  }
}

/** Readiness for a cert: mean mastery across its related concepts. */
export function readinessForCert(profile, cert) {
  const concepts = cert?.concepts ?? [];
  if (!concepts.length) return null;
  const scores = concepts.map((id) => getConcept(profile, id).mastery);
  return Math.round(scores.reduce((s, v) => s + v, 0) / scores.length);
}
