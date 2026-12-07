"use client";
import { useState } from "react";
import { useRequestKey } from "@/app/use-request-key";

export function ExportTools({ digestId }: { digestId: string }) {
  const [template, setTemplate] = useState("executive");
  const [format, setFormat] = useState("html");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const requestKey = useRequestKey(`report-export:${digestId}`);
  async function download() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const payload = JSON.stringify({ template, format });
      const key = await requestKey.getKey(payload);
      const response = await fetch(`/api/reports/${digestId}/export`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": key }, body: payload });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.downloadUrl) throw new Error(result?.error || "导出失败，请重试");
      const file = await fetch(result.downloadUrl);
      if (!file.ok) throw new Error("文件下载失败，请重试");
      const url = URL.createObjectURL(await file.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = file.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] || `zhixian-report.${format === "markdown" ? "md" : format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      requestKey.clear();
      setMessage("报告已准备完成，请查看浏览器下载记录");
    } catch (error) { setMessage(`导出失败，${error instanceof Error ? error.message : "请重试"}。相同选项会继续使用本次导出记录`); }
    finally { setBusy(false); }
  }
  return <aside className="export-tools"><strong>导出报告</strong><label>模板<select disabled={busy} value={template} onChange={(event) => setTemplate(event.target.value)}><option value="executive">决策摘要</option><option value="research">研究报告</option><option value="learning">学习笔记</option></select></label><label>格式<select disabled={busy} value={format} onChange={(event) => setFormat(event.target.value)}><option value="html">HTML / 打印 PDF</option><option value="markdown">Markdown</option><option value="json">JSON 数据</option></select></label><button type="button" disabled={busy} onClick={download}>{busy ? "准备中…" : "下载"}</button>{message && <span className="form-message" role="status">{message}</span>}</aside>;
}
