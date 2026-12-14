import pkg from "../../package.json" with { type: "json" };

export function buildDiagnosticExportFileName(includeDetails: boolean) {
  return `BB-CoLive-${pkg.version}-${includeDetails ? "detailed" : "diagnostic"}.zip`;
}
