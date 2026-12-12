// Interview bank: 2 prompts per concept x 10 concepts, each with rubric keywords
// for coverage scoring. Fact-verified during curation.

export const INTERVIEW_BANK = [
  // ---------------- python ----------------
  {
    id: "python-i1",
    conceptId: "python",
    prompt: "Explain the difference between a Python list and a tuple, and when you would use each.",
    keywords: ["immutable", "mutable", "list", "tuple", "hashable", "performance"],
  },
  {
    id: "python-i2",
    conceptId: "python",
    prompt: "What are Python decorators and why are they useful? Give one example.",
    keywords: ["decorator", "function", "wrapper", "higher-order", "logging", "authentication"],
  },

  // ---------------- aptitude ----------------
  {
    id: "aptitude-i1",
    conceptId: "aptitude",
    prompt: "A shop offers a 20% discount and then adds 10% tax on the discounted price. Walk me through the final price of a 1000-rupee item.",
    keywords: ["discount", "tax", "percentage", "800", "880", "order"],
  },
  {
    id: "aptitude-i2",
    conceptId: "aptitude",
    prompt: "How would you approach a work-rate problem where two people working together finish a job in fewer days than either alone?",
    keywords: ["rate", "work", "together", "reciprocal", "lcm", "days"],
  },

  // ---------------- communication ----------------
  {
    id: "communication-i1",
    conceptId: "communication",
    prompt: "Tell me about a time you disagreed with a teammate. How did you handle it?",
    keywords: ["listen", "respect", "disagree", "compromise", "evidence", "outcome"],
  },
  {
    id: "communication-i2",
    conceptId: "communication",
    prompt: "Tell me about a time you had to explain a technical idea to someone non-technical.",
    keywords: ["audience", "analogy", "simple", "example", "clarify", "feedback"],
  },

  // ---------------- dsa ----------------
  {
    id: "dsa-i1",
    conceptId: "dsa",
    prompt: "Compare an array and a linked list in terms of access, insertion and deletion.",
    keywords: ["array", "linked list", "index", "contiguous", "pointer", "complexity"],
  },
  {
    id: "dsa-i2",
    conceptId: "dsa",
    prompt: "How does a hash table handle collisions, and what is the average lookup complexity?",
    keywords: ["hash", "collision", "chaining", "open addressing", "load factor", "constant"],
  },

  // ---------------- dbms ----------------
  {
    id: "dbms-i1",
    conceptId: "dbms",
    prompt: "Explain the difference between a primary key and a foreign key with a small example.",
    keywords: ["primary key", "foreign key", "unique", "reference", "table", "integrity"],
  },
  {
    id: "dbms-i2",
    conceptId: "dbms",
    prompt: "What is database normalisation and why does it matter? Mention one trade-off.",
    keywords: ["normalisation", "redundancy", "anomaly", "normal form", "join", "performance"],
  },

  // ---------------- os ----------------
  {
    id: "os-i1",
    conceptId: "os",
    prompt: "Explain the difference between a process and a thread.",
    keywords: ["process", "thread", "memory", "shared", "context switch", "isolation"],
  },
  {
    id: "os-i2",
    conceptId: "os",
    prompt: "What is paging and how does it help the operating system manage memory?",
    keywords: ["paging", "page", "frame", "virtual memory", "page fault", "fragmentation"],
  },

  // ---------------- sql ----------------
  {
    id: "sql-i1",
    conceptId: "sql",
    prompt: "Explain the difference between INNER JOIN and LEFT JOIN with an example.",
    keywords: ["inner join", "left join", "matching", "null", "rows", "example"],
  },
  {
    id: "sql-i2",
    conceptId: "sql",
    prompt: "How would you find the second-highest salary in an employees table?",
    keywords: ["subquery", "order by", "desc", "limit", "offset", "distinct"],
  },

  // ---------------- web-react ----------------
  {
    id: "web-react-i1",
    conceptId: "web-react",
    prompt: "Explain how useState and useEffect work together in a React component.",
    keywords: ["usestate", "useeffect", "render", "dependency", "side effect", "state"],
  },
  {
    id: "web-react-i2",
    conceptId: "web-react",
    prompt: "When would you use props instead of state, and vice versa?",
    keywords: ["props", "state", "parent", "read-only", "component", "re-render"],
  },

  // ---------------- backend-apis ----------------
  {
    id: "backend-apis-i1",
    conceptId: "backend-apis",
    prompt: "Walk me through what happens when a browser sends a GET request to a REST API.",
    keywords: ["request", "url", "routing", "response", "json", "status"],
  },
  {
    id: "backend-apis-i2",
    conceptId: "backend-apis",
    prompt: "How would you secure a REST API that only logged-in users should access?",
    keywords: ["authentication", "token", "jwt", "middleware", "authorization", "https"],
  },

  // ---------------- ml-basics ----------------
  {
    id: "ml-basics-i1",
    conceptId: "ml-basics",
    prompt: "Explain overfitting and describe one way to reduce it.",
    keywords: ["overfitting", "training", "generalisation", "regularisation", "validation", "data"],
  },
  {
    id: "ml-basics-i2",
    conceptId: "ml-basics",
    prompt: "What is the difference between supervised and unsupervised learning? Give an example of each.",
    keywords: ["supervised", "unsupervised", "labels", "classification", "clustering", "example"],
  },
];
