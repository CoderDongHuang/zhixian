"use client";

import { useState } from "react";

export function RegenerateButton({ stale }: { stale: boolean }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  async function regenerate() {
    if (loading) return;
    setLoading(true); setMessage("");
    try {
      const response = await fetch("/api/learning/path/regenerate", { method: "POST" });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) return setMessage(result?.error || "重新规划失败，请重试");
      setMessage("路线已更新"); window.location.reload();
    } catch { setMessage("重新规划失败，请重试"); }
    finally { setLoading(false); }
  }
  return <div className="regenerate-control"><button type="button" className={stale ? "" : "secondary"} disabled={loading} onClick={regenerate}>{loading ? "规划中..." : stale ? "根据新目标重新规划" : "重新规划路线"}</button>{message && <small role="status">{message}</small>}</div>;
}
