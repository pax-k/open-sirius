/**
 * Production build: one compiled binary with the React UI bundled in. The CLI `bun build` ignores
 * bunfig's [serve.static] plugins, so Tailwind is passed here explicitly.
 */
import tailwind from "bun-plugin-tailwind";

const outfile = process.argv[2] ?? "dist/console";
const result = await Bun.build({
  entrypoints: ["src/index.ts"],
  compile: { outfile },
  minify: true,
  target: "bun",
  plugins: [tailwind],
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
console.log(`built ${outfile}`);
