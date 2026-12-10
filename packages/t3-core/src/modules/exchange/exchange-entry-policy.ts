/** Navigation and ordinary export presentation only; Kernel grants are unchanged. */
export function exchangeEntryIntent(search: string): "import" | "export" {
  const values = new URLSearchParams(search).getAll("tab");
  return values.length === 1 && values[0] === "import" ? "import" : "export";
}
type WorkspaceChoice = { workspace_id: string; created_at: string };
export function initialOrdinaryExportSelection(rows: readonly WorkspaceChoice[]): string[] {
  return rows.length === 1 ? [rows[0].workspace_id] : [];
}
export function exchangeWorkspaceLabel(row: WorkspaceChoice, active: string | null): string {
  const date = new Date(row.created_at);
  const when = Number.isFinite(date.getTime())
    ? " · " + date.toISOString().slice(0, 10).split("-").reverse().join(".") : "";
  return (row.workspace_id === active ? "Текущая область" : "Рабочая область") + when
    + " · " + row.workspace_id.slice(-8);
}
