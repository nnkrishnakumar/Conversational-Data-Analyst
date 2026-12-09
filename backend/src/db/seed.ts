import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";

const databasePath = resolve(process.cwd(), "data", "analyst.sqlite");
mkdirSync(resolve(process.cwd(), "data"), { recursive: true });

const db = new Database(databasePath);
const schema = readFileSync(resolve(process.cwd(), "src", "db", "schema.sql"), "utf8");
db.exec(schema);

const branches = [
  ["branch-01", "Harbour Point", "Singapore", "Central"],
  ["branch-02", "Orchard Centre", "Singapore", "Central"],
  ["branch-03", "Jurong Gateway", "Singapore", "West"],
  ["branch-04", "Tampines Central", "Singapore", "East"],
  ["branch-05", "Woodlands North", "Singapore", "North"],
  ["branch-06", "Raffles Place", "Singapore", "Central"],
  ["branch-07", "Bishan Junction", "Singapore", "Central"],
  ["branch-08", "Punggol Vista", "Singapore", "North-East"],
  ["branch-09", "Clementi Mall", "Singapore", "West"],
  ["branch-10", "Bedok Central", "Singapore", "East"],
  ["branch-11", "Toa Payoh Hub", "Singapore", "Central"],
  ["branch-12", "Sengkang Square", "Singapore", "North-East"],
  ["branch-13", "Bukit Merah", "Singapore", "South"],
  ["branch-14", "Ang Mo Kio", "Singapore", "North"],
  ["branch-15", "Pasir Ris", "Singapore", "East"]
] as const;

const segments = ["Retail", "SME", "Corporate"] as const;
const statuses = ["approved", "rejected", "pending"] as const;
const firstNames = ["Alex", "Avery", "Casey", "Drew", "Jamie", "Jordan", "Morgan", "Riley", "Sam", "Taylor"];
const lastNames = ["Chen", "Lim", "Tan", "Wong", "Ng", "Kumar", "Lee", "Singh", "Teo", "Yeo"];
const transactionTypes = ["deposit", "withdrawal", "transfer", "payment"] as const;

let state = 20250601;
function random(): number {
  state = (state * 48271) % 2147483647;
  return (state - 1) / 2147483646;
}

function choose<T>(values: readonly T[]): T {
  const value = values[Math.floor(random() * values.length)];
  if (value === undefined) {
    throw new Error("Cannot select from an empty collection");
  }
  return value;
}

function timestamp(): string {
  const month = Math.floor(random() * 12);
  const day = Math.floor(random() * 28) + 1;
  return new Date(Date.UTC(2025, month, day, 9)).toISOString();
}

const insertBranches = db.prepare(
  "INSERT INTO branches (id, name, city, region) VALUES (?, ?, ?, ?)"
);
const insertCustomer = db.prepare(
  "INSERT INTO customers (id, name, segment, branch_id, created_at) VALUES (?, ?, ?, ?, ?)"
);
const insertApplication = db.prepare(
  "INSERT INTO onboarding_applications (id, customer_id, branch_id, segment, status, submitted_at) VALUES (?, ?, ?, ?, ?, ?)"
);
const insertTransaction = db.prepare(
  "INSERT INTO transactions (id, customer_id, amount, type, created_at) VALUES (?, ?, ?, ?, ?)"
);

const seed = db.transaction(() => {
  db.exec("DELETE FROM transactions; DELETE FROM onboarding_applications; DELETE FROM customers; DELETE FROM branches;");

  for (const branch of branches) {
    insertBranches.run(...branch);
  }

  const customers: Array<{ id: string; branchId: string; segment: (typeof segments)[number] }> = [];
  for (let index = 1; index <= 300; index += 1) {
    const id = `customer-${String(index).padStart(4, "0")}`;
    const branch = choose(branches);
    const segment = choose(segments);
    customers.push({ id, branchId: branch[0], segment });
    insertCustomer.run(
      id,
      `${choose(firstNames)} ${choose(lastNames)} ${String(index).padStart(3, "0")}`,
      segment,
      branch[0],
      timestamp()
    );
  }

  for (let index = 1; index <= 1500; index += 1) {
    const customer = choose(customers);
    const statusRoll = random();
    const status = statusRoll < 0.72 ? statuses[0] : statusRoll < 0.9 ? statuses[1] : statuses[2];
    insertApplication.run(
      `application-${String(index).padStart(5, "0")}`,
      customer.id,
      customer.branchId,
      customer.segment,
      status,
      timestamp()
    );
  }

  for (let index = 1; index <= 5000; index += 1) {
    const customer = choose(customers);
    const amount = Math.round((10 + random() * 49990) * 100) / 100;
    insertTransaction.run(
      `transaction-${String(index).padStart(5, "0")}`,
      customer.id,
      amount,
      choose(transactionTypes),
      timestamp()
    );
  }
});

try {
  seed();
  console.log(`Seeded ${databasePath} with 15 branches, 300 customers, 1500 applications, and 5000 transactions.`);
} finally {
  db.close();
}
