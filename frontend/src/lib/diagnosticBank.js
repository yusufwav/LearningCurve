// Diagnostic MCQ bank: 3 per concept x 10 concepts. Used by the Admission
// diagnostic (and later Academics quizzes). Fact-verified during curation.

// Diagnostic placement bank: 3 MCQs per concept (10 concepts = 30 questions)
// Interview bank: 2 prompts per concept (10 concepts = 20 prompts)

export const DIAGNOSTIC_BANK = [
  // ---------------- python ----------------
  {
    id: "python-1",
    conceptId: "python",
    prompt: "What is the output of `print(type(3 / 2).__name__)` in Python 3?",
    choices: ["int", "float", "str", "double"],
    answerIndex: 1,
    explanation: "The `/` operator always performs true division in Python 3, so 3 / 2 produces a float.",
  },
  {
    id: "python-2",
    conceptId: "python",
    prompt: "Which of these creates a list of the squares of numbers 0 to 4?",
    choices: [
      "[x * x for x in range(5)]",
      "[x * x in range(5)]",
      "(x * x for x in range(5))",
      "[x * x for range(5)]",
    ],
    answerIndex: 0,
    explanation: "`[x * x for x in range(5)]` is a list comprehension that iterates x from 0 to 4.",
  },
  {
    id: "python-3",
    conceptId: "python",
    prompt: "What does `len({1, 1, 2, 3})` return?",
    choices: ["4", "3", "2", "1"],
    answerIndex: 1,
    explanation: "A set stores unique elements, so the duplicate 1 is removed and the length is 3.",
  },

  // ---------------- aptitude ----------------
  {
    id: "aptitude-1",
    conceptId: "aptitude",
    prompt: "A train travels 120 km in 2 hours. What is its average speed?",
    choices: ["40 km/h", "50 km/h", "60 km/h", "80 km/h"],
    answerIndex: 2,
    explanation: "Average speed = distance / time = 120 / 2 = 60 km/h.",
  },
  {
    id: "aptitude-2",
    conceptId: "aptitude",
    prompt: "Find the next number in the series: 2, 6, 12, 20, 30, ?",
    choices: ["36", "40", "42", "48"],
    answerIndex: 2,
    explanation: "The differences are 4, 6, 8, 10, 12, so 30 + 12 = 42.",
  },
  {
    id: "aptitude-3",
    conceptId: "aptitude",
    prompt: "If 5 workers build a wall in 12 days, how many days will 6 workers take at the same rate?",
    choices: ["8", "10", "12", "15"],
    answerIndex: 1,
    explanation: "Work is constant: 5 x 12 = 60 worker-days, so 60 / 6 = 10 days.",
  },

  // ---------------- communication ----------------
  {
    id: "communication-1",
    conceptId: "communication",
    prompt: "In a team meeting, a teammate presents an idea you believe has a serious flaw. What is the best response?",
    choices: [
      "Stay silent and complain about it to other teammates afterwards.",
      "Interrupt immediately and tell them the idea will never work.",
      "Ask a clarifying question, then explain your concern respectfully with a suggestion.",
      "Agree in the meeting and fix their work yourself later without telling anyone.",
    ],
    answerIndex: 2,
    explanation: "Raising the concern constructively in the meeting keeps the discussion respectful and productive.",
  },
  {
    id: "communication-2",
    conceptId: "communication",
    prompt: "You realise you will miss a deadline your manager is expecting. What should you do?",
    choices: [
      "Inform your manager early with the reason and a revised plan.",
      "Wait until the deadline passes and hope nobody notices.",
      "Submit incomplete work without mentioning the gaps.",
      "Blame another teammate for the delay in the team chat.",
    ],
    answerIndex: 0,
    explanation: "Early, honest communication with a plan lets the team adjust and keeps trust intact.",
  },
  {
    id: "communication-3",
    conceptId: "communication",
    prompt: "A client sends a long, unclear email about a feature they want. What is the most professional next step?",
    choices: [
      "Guess what they mean and start building it right away.",
      "Reply asking specific questions to confirm the requirements before starting.",
      "Ignore the email until they send a clearer one.",
      "Forward it to a teammate and let them deal with the client.",
    ],
    answerIndex: 1,
    explanation: "Confirming requirements with targeted questions prevents wasted work and misunderstandings.",
  },

  // ---------------- dsa ----------------
  {
    id: "dsa-1",
    conceptId: "dsa",
    prompt: "What is the average time complexity of binary search on a sorted array of n elements?",
    choices: ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
    answerIndex: 1,
    explanation: "Binary search halves the search space each step, giving O(log n) time.",
  },
  {
    id: "dsa-2",
    conceptId: "dsa",
    prompt: "Which data structure works on the Last-In-First-Out (LIFO) principle?",
    choices: ["Queue", "Stack", "Linked list", "Binary heap"],
    answerIndex: 1,
    explanation: "A stack removes the most recently added element first, which is LIFO.",
  },
  {
    id: "dsa-3",
    conceptId: "dsa",
    prompt: "Which sorting algorithm has O(n log n) worst-case time complexity?",
    choices: ["Bubble sort", "Insertion sort", "Merge sort", "Selection sort"],
    answerIndex: 2,
    explanation: "Merge sort always splits and merges in O(n log n) time, even in the worst case.",
  },

  // ---------------- dbms ----------------
  {
    id: "dbms-1",
    conceptId: "dbms",
    prompt: "In a relational database, what does a primary key guarantee?",
    choices: [
      "Every row is stored on a separate disk.",
      "Each row is uniquely identified and the key is not null.",
      "Queries always run in constant time.",
      "The table has no foreign keys.",
    ],
    answerIndex: 1,
    explanation: "A primary key uniquely identifies each row and cannot contain null values.",
  },
  {
    id: "dbms-2",
    conceptId: "dbms",
    prompt: "Which normal form removes partial dependency of non-key attributes on part of a composite key?",
    choices: ["1NF", "2NF", "3NF", "BCNF"],
    answerIndex: 1,
    explanation: "Second normal form (2NF) removes partial dependencies on a composite primary key.",
  },
  {
    id: "dbms-3",
    conceptId: "dbms",
    prompt: "What does the ACID property 'Atomicity' mean for a transaction?",
    choices: [
      "The transaction executes faster than a normal query.",
      "The transaction either fully completes or has no effect at all.",
      "The transaction can be split into independent parts.",
      "The transaction is stored in a single table.",
    ],
    answerIndex: 1,
    explanation: "Atomicity means a transaction is all-or-nothing: it fully commits or fully rolls back.",
  },

  // ---------------- os ----------------
  {
    id: "os-1",
    conceptId: "os",
    prompt: "Which CPU scheduling algorithm can cause starvation of long processes?",
    choices: [
      "First-Come-First-Serve",
      "Shortest Job First",
      "Round Robin",
      "Least Recently Used (LRU)",
    ],
    answerIndex: 1,
    explanation: "Shortest Job First keeps preferring short jobs, so long jobs may wait indefinitely.",
  },
  {
    id: "os-2",
    conceptId: "os",
    prompt: "What is the main purpose of virtual memory?",
    choices: [
      "To make the CPU run at a higher clock speed.",
      "To let programs use more memory than physically available by paging to disk.",
      "To permanently store files after shutdown.",
      "To encrypt data in RAM.",
    ],
    answerIndex: 1,
    explanation: "Virtual memory uses paging to give each process an address space larger than physical RAM.",
  },
  {
    id: "os-3",
    conceptId: "os",
    prompt: "A deadlock requires four conditions. Which of these is one of them?",
    choices: [
      "Preemption of all resources",
      "Circular wait",
      "Unlimited memory",
      "Single-threaded execution",
    ],
    answerIndex: 1,
    explanation: "Circular wait is one of the four Coffman conditions required for deadlock.",
  },

  // ---------------- sql ----------------
  {
    id: "sql-1",
    conceptId: "sql",
    prompt: "Which SQL JOIN returns only rows with matching values in both tables?",
    choices: ["LEFT JOIN", "RIGHT JOIN", "INNER JOIN", "FULL OUTER JOIN"],
    answerIndex: 2,
    explanation: "INNER JOIN returns only the rows where the join condition matches in both tables.",
  },
  {
    id: "sql-2",
    conceptId: "sql",
    prompt: "Which clause is used to filter groups after aggregation with GROUP BY?",
    choices: ["WHERE", "HAVING", "ORDER BY", "LIMIT"],
    answerIndex: 1,
    explanation: "HAVING filters aggregated groups, while WHERE filters individual rows before grouping.",
  },
  {
    id: "sql-3",
    conceptId: "sql",
    prompt: "What does `SELECT COUNT(*) FROM students;` return?",
    choices: [
      "The number of columns in the students table.",
      "The number of rows in the students table.",
      "The sum of all numeric columns.",
      "The distinct values in the first column.",
    ],
    answerIndex: 1,
    explanation: "COUNT(*) counts all rows in the result set of the students table.",
  },

  // ---------------- web-react ----------------
  {
    id: "web-react-1",
    conceptId: "web-react",
    prompt: "Which React hook is used to store local component state?",
    choices: ["useEffect", "useState", "useContext", "useRef"],
    answerIndex: 1,
    explanation: "useState declares a state variable and a setter for a function component.",
  },
  {
    id: "web-react-2",
    conceptId: "web-react",
    prompt: "When does the cleanup function returned by `useEffect` run?",
    choices: [
      "Only on the first render.",
      "Before the component unmounts and before the effect re-runs.",
      "Only when the browser tab is closed.",
      "Never, unless you call it manually.",
    ],
    answerIndex: 1,
    explanation: "React runs the cleanup before re-running the effect and when the component unmounts.",
  },
  {
    id: "web-react-3",
    conceptId: "web-react",
    prompt: "In JSX, what is the correct way to render a list of items without warnings?",
    choices: [
      "Give each item a unique `key` prop.",
      "Wrap each item in a `<div>` with no attributes.",
      "Render the array directly without mapping.",
      "Use `index` as the only identifier for all lists always.",
    ],
    answerIndex: 0,
    explanation: "React needs a stable `key` prop on each list item to track elements efficiently.",
  },

  // ---------------- backend-apis ----------------
  {
    id: "backend-apis-1",
    conceptId: "backend-apis",
    prompt: "Which HTTP method is conventionally used to create a new resource in a REST API?",
    choices: ["GET", "POST", "DELETE", "HEAD"],
    answerIndex: 1,
    explanation: "POST is the standard method for creating a new resource on the server.",
  },
  {
    id: "backend-apis-2",
    conceptId: "backend-apis",
    prompt: "Which HTTP status code means 'the request was successful'?",
    choices: ["200", "301", "404", "500"],
    answerIndex: 0,
    explanation: "200 OK indicates the request succeeded and the response contains the result.",
  },
  {
    id: "backend-apis-3",
    conceptId: "backend-apis",
    prompt: "What is the main purpose of JSON Web Tokens (JWT) in an API?",
    choices: [
      "To compress large response bodies.",
      "To carry signed authentication claims between client and server.",
      "To store the database schema.",
      "To cache static images on a CDN.",
    ],
    answerIndex: 1,
    explanation: "A JWT is a signed token that carries authentication claims so the server can verify the user.",
  },

  // ---------------- ml-basics ----------------
  {
    id: "ml-basics-1",
    conceptId: "ml-basics",
    prompt: "Why is a dataset split into training and test sets?",
    choices: [
      "To reduce the size of the dataset on disk.",
      "To evaluate how well the model generalises to unseen data.",
      "To make training faster by using fewer features.",
      "To remove duplicate rows automatically.",
    ],
    answerIndex: 1,
    explanation: "The test set measures performance on unseen data, which estimates generalisation.",
  },
  {
    id: "ml-basics-2",
    conceptId: "ml-basics",
    prompt: "A model performs very well on training data but poorly on test data. What is this called?",
    choices: ["Underfitting", "Overfitting", "Regularisation", "Normalisation"],
    answerIndex: 1,
    explanation: "Overfitting is when a model memorises training data and fails to generalise.",
  },
  {
    id: "ml-basics-3",
    conceptId: "ml-basics",
    prompt: "Which task is an example of supervised learning?",
    choices: [
      "Clustering customers into groups without labels.",
      "Predicting house prices from labelled examples.",
      "Reducing dimensions of unlabelled data.",
      "Finding frequent itemsets in transactions.",
    ],
    answerIndex: 1,
    explanation: "Predicting house prices uses labelled input-output pairs, which is supervised learning.",
  },
];
