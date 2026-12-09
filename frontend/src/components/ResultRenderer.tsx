import {
  Bar,
  BarChart as RechartsBarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart as RechartsLineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { ChatSuccessResponse, QueryRow, QueryRowValue, Visualization } from "@cda/shared";
import { CopyButton } from "./CopyButton.js";

type ResultData = ChatSuccessResponse["data"];
type NumericColumn = { name: string; color: string };

const chartColors = ["#4c67f5", "#13a88a", "#f0a43b", "#e36c83", "#8067d9"];

interface ResultRendererProps {
  result: ResultData;
}

export function ResultRenderer({ result }: ResultRendererProps) {
  const csv = toCsv(result.columns, result.rows);
  const json = JSON.stringify(result.rows, null, 2);

  return (
    <section className="result-card" aria-label="Query result">
      <div className="result-heading">
        <span className="result-label">ANALYSIS</span>
        <div className="copy-actions">
          <CopyButton label="Copy answer" value={result.answer} />
          <CopyButton label="Copy CSV" value={csv} />
          <CopyButton label="Copy JSON" value={json} />
        </div>
      </div>
      <TextAnswer answer={result.answer} />
      {result.rows.length > 0 && <VisualizationView result={result} />}
      <details className="sql-details">
        <summary>View generated SQL</summary>
        <code>{result.sql}</code>
      </details>
    </section>
  );
}

export function TextAnswer({ answer }: { answer: string }) {
  return <p className="answer-text">{answer}</p>;
}

function VisualizationView({ result }: { result: ResultData }) {
  switch (result.visualization) {
    case "text":
      return null;
    case "table":
      return <DataTable columns={result.columns} rows={result.rows} />;
    case "kpi":
      return <KpiCard columns={result.columns} rows={result.rows} />;
    case "bar":
      return <BarChart columns={result.columns} rows={result.rows} />;
    case "line":
      return <LineChart columns={result.columns} rows={result.rows} />;
    default:
      return assertNever(result.visualization);
  }
}

export function DataTable({ columns, rows }: { columns: string[]; rows: QueryRow[] }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>{columns.map((column) => <th key={column}>{formatLabel(column)}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => <td key={column}>{formatValue(row[column])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function KpiCard({ columns, rows }: { columns: string[]; rows: QueryRow[] }) {
  const row = rows[0];
  if (row === undefined) {
    return <p className="empty-result">No KPI values are available.</p>;
  }
  const values = columns.filter((column) => typeof row[column] === "number");

  return (
    <div className="kpi-grid">
      {values.map((column) => (
        <div className="kpi-tile" key={column}>
          <span className="kpi-value">{formatValue(row[column])}</span>
          <span className="kpi-label">{formatLabel(column)}</span>
        </div>
      ))}
    </div>
  );
}

export function BarChart({ columns, rows }: { columns: string[]; rows: QueryRow[] }) {
  const category = findCategoryColumn(columns, rows);
  const metric = findMetricColumns(columns, rows)[0];
  if (category === undefined || metric === undefined) {
    return <DataTable columns={columns} rows={rows} />;
  }
  return (
    <div className="chart-frame">
      <ResponsiveContainer width="100%" height="100%">
        <RechartsBarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#e9edf4" vertical={false} />
          <XAxis dataKey={category} tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <Tooltip />
          <Bar dataKey={metric.name} fill={metric.color} radius={[5, 5, 0, 0]} />
        </RechartsBarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineChart({ columns, rows }: { columns: string[]; rows: QueryRow[] }) {
  const timeColumn = columns.find((column) => column === "month" || column === "week");
  const metrics = findMetricColumns(columns, rows);
  if (timeColumn === undefined || metrics.length === 0) {
    return <DataTable columns={columns} rows={rows} />;
  }
  const seriesColumn = columns.find((column) => column === "segment" || column === "branch" || column === "type");
  const chartData = pivotTimeSeries(rows, timeColumn, seriesColumn, metrics[0]?.name);
  const seriesNames = seriesColumn === undefined
    ? [metrics[0]?.name].filter((name): name is string => name !== undefined)
    : [...new Set(rows.map((row) => stringValue(row[seriesColumn])).filter(Boolean))];

  return (
    <div className="chart-frame">
      <ResponsiveContainer width="100%" height="100%">
        <RechartsLineChart data={chartData} margin={{ top: 8, right: 20, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#e9edf4" vertical={false} />
          <XAxis dataKey={timeColumn} tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <Tooltip />
          {seriesNames.length > 1 && <Legend />}
          {seriesNames.map((name, index) => (
            <Line
              key={name}
              type="monotone"
              dataKey={name}
              stroke={chartColor(index)}
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4 }}
            />
          ))}
        </RechartsLineChart>
      </ResponsiveContainer>
    </div>
  );
}

function pivotTimeSeries(
  rows: QueryRow[],
  timeColumn: string,
  seriesColumn: string | undefined,
  metricColumn: string | undefined
): Array<Record<string, string | number | null>> {
  const grouped = new Map<string, Record<string, string | number | null>>();
  for (const row of rows) {
    const time = stringValue(row[timeColumn]);
    if (time === "") {
      continue;
    }
    const seriesName = seriesColumn === undefined
      ? metricColumn ?? "value"
      : stringValue(row[seriesColumn]);
    const current = grouped.get(time) ?? { [timeColumn]: time };
    current[seriesName] = metricColumn === undefined ? null : numericValue(row[metricColumn]);
    grouped.set(time, current);
  }
  return [...grouped.values()].sort((left, right) =>
    String(left[timeColumn]).localeCompare(String(right[timeColumn]))
  );
}

function findCategoryColumn(columns: string[], rows: QueryRow[]): string | undefined {
  const preferred = columns.find((column) => column === "segment" || column === "branch" || column === "customer" || column === "type");
  if (preferred !== undefined) {
    return preferred;
  }
  return columns.find((column) => rows.some((row) => typeof row[column] === "string"));
}

function findMetricColumns(columns: string[], rows: QueryRow[]): NumericColumn[] {
  const numeric = columns.filter((column) => rows.some((row) => typeof row[column] === "number"));
  const preferred = numeric.find((column) => column === "rejection_rate") ?? numeric.find((column) => column !== "count");
  const names = preferred === undefined ? numeric : [preferred];
  return names.map((name, index) => ({ name, color: chartColor(index) }));
}

function chartColor(index: number): string {
  return chartColors[index % chartColors.length] ?? "#4c67f5";
}

function toCsv(columns: string[], rows: QueryRow[]): string {
  const escape = (value: QueryRowValue): string => {
    const text = value === null ? "" : String(value);
    return `"${text.replaceAll("\"", "\"\"")}"`;
  };
  return [columns.map((column) => escape(column)).join(","), ...rows.map((row) =>
    columns.map((column) => escape(row[column] ?? null)).join(",")
  )].join("\n");
}

function formatValue(value: QueryRowValue | undefined): string {
  if (value === undefined || value === null) {
    return "—";
  }
  return typeof value === "number"
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
    : value;
}

function formatLabel(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/gu, (character) => character.toUpperCase());
}

function stringValue(value: QueryRowValue | undefined): string {
  return typeof value === "string" ? value : "";
}

function numericValue(value: QueryRowValue | undefined): number | null {
  return typeof value === "number" ? value : null;
}

function assertNever(value: never): never {
  throw new Error(`Unknown visualization: ${value satisfies Visualization}`);
}
