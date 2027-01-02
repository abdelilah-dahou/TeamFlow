"use client";

import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/card";
import { apiErrorDetail, apiFetch } from "@/lib/api";

export function ExportTab() {
  const handleExportData = async () => {
    try {
      const data = await apiFetch<unknown>(`/projects/`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "teamflow-projects.json";
      a.click();
      toast.success("The file is in your downloads");
    } catch (err) {
      toast.error(apiErrorDetail(err, "The file could not be made."));
    }
  };

  return (
    <Panel title="Your projects as a file" description="A JSON file with every project of this workspace. Tickets and comments are not in it.">
      <Button variant="secondary" onClick={handleExportData}>
        <Download className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        <span>Export as JSON</span>
      </Button>
    </Panel>
  );
}
