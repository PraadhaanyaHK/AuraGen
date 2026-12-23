import { auditJavaScriptSource } from "../server/audit.js";

const sample = `
import { readFile } from "node:fs";

export function Demo() {
  const response = fetch("/private-data");
  return <iframe srcDoc={String(response)} />;
}
`;

console.log(
  JSON.stringify(
    {
      notice:
        "Static analysis only: the sample is parsed, never executed. Findings are not a security guarantee.",
      result: auditJavaScriptSource(sample),
    },
    null,
    2,
  ),
);
