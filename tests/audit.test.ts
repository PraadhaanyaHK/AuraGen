import { describe, expect, it } from "vitest";
import { auditJavaScriptSource } from "../server/audit.js";

describe("Babel static source audit", () => {
  it("returns no findings for ordinary JavaScript and JSX", () => {
    const result = auditJavaScriptSource(
      "function Demo() { return <main><p>Research demo</p></main>; }",
    );

    expect(result).toEqual({
      analysisType: "static-only",
      syntaxValid: true,
      findings: [],
    });
  });

  it("reports selected risky constructs with source locations", () => {
    const result = auditJavaScriptSource(
      [
        'import value from "untrusted";',
        'const remote = globalThis["fetch"]("/data");',
        'const code = globalThis["eval"]("value");',
        'const view = <iframe srcDoc="..." onLoad={() => {}} />;',
      ].join("\n"),
    );
    const codes = result.findings.map(({ code }) => code);

    expect(result.analysisType).toBe("static-only");
    expect(result.syntaxValid).toBe(true);
    expect(codes).toContain("import");
    expect(codes).toContain("network-call");
    expect(codes).toContain("dynamic-evaluation");
    expect(codes).toContain("suspicious-jsx");
    expect(result.findings.every(({ line, column }) => line && column)).toBe(
      true,
    );
  });

  it("reports syntax errors without executing source", () => {
    const result = auditJavaScriptSource(
      "throw new Error('this source must never run');\nconst broken = ;",
    );

    expect(result.analysisType).toBe("static-only");
    expect(result.syntaxValid).toBe(false);
    expect(result.findings[0]).toMatchObject({
      code: "syntax-error",
      line: 2,
    });
  });
});
