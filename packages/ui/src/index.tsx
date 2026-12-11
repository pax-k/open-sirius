/**
 * Shared React components for the console: shadcn/ui primitives (Tailwind v4 through
 * `bun-plugin-tailwind`) and a few console compositions built on them. Browser-safe: no Bun or Node
 * APIs here.
 *
 * Pure: no (browser UI)
 * Contract home for: none
 * Roadmap: R0.8 (sign-in page), R1.2, R1.9, R2.6, R5.3
 *
 * Add primitives with `bunx --bun shadcn@latest add <name>` from packages/ui (components.json), then
 * change the generated `@/` imports to relative ones and re-export them here. Styles:
 * `@open-sirius/ui/globals.css`.
 */
import type { ReactNode } from "react";
import { Badge } from "./components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./components/ui/table";

export { Badge, badgeVariants } from "./components/ui/badge";
export { Button, buttonVariants } from "./components/ui/button";
export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./components/ui/card";
export { Input } from "./components/ui/input";
export { Label } from "./components/ui/label";
export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "./components/ui/table";
export { cn } from "./lib/utils";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-4 flex items-center gap-3">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children}
    </header>
  );
}

/** Up/down status pill. */
export function StatusBadge({ ok, label }: { ok: boolean; label?: string }) {
  return <Badge variant={ok ? "secondary" : "destructive"}>{label ?? (ok ? "up" : "down")}</Badge>;
}

/** Renders rows as a table; columns come from the first row unless given. */
export function DataTable<T extends object>({ rows, columns }: { rows: T[]; columns?: (keyof T & string)[] }) {
  const first = rows[0];
  if (!first) return <p className="text-muted-foreground">No rows.</p>;
  const cols = columns ?? (Object.keys(first) as (keyof T & string)[]);
  return (
    <div className="rounded-md border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            {cols.map((c) => (
              <TableHead key={c}>{c}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {cols.map((c) => (
                <TableCell key={c}>{String(row[c] ?? "")}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Banner on console pages whose data is still mocked. */
export function MockNotice({ children }: { children: ReactNode }) {
  return (
    <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      MOCK: {children}
    </p>
  );
}
