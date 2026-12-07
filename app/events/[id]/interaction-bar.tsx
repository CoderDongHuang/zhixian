"use client";

import { type FormEvent, useCallback, useState } from "react";

export function InteractionBar({ feedItemId, eventId, topic, speechText, initialBookmarked }: { feedItemId: string; eventId: string; topic: string; speechText: string; initialBookmarked: boolean }) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [message, setMessage] = useState("");
  const [reporting, setReporting] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [read, setRead] = useState(false);
  const [reading, setReading] = useState(false);
  const [bookmarkPending, setBookmarkPending] = useState(false);
  const [feedbackPending, setFeedbackPending] = useState(false);

  const track = useCallback((action: string) => { fetch("/api/behavior", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, feedItemId, eventId, topic }) }).catch(() => undefined); }, [eventId, feedItemId, topic]);
  async function markRead() {
    setReading(true);
    try {
      const response = await fetch("/api/behavior", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read", feedItemId, eventId }) });
      if (!response.ok) throw new Error("read_failed");
      setRead(true); setMessage("已记录阅读");
    } catch { setMessage("阅读记录保存失败，请重试"); }
    finally { setReading(false); }
  }

  async function toggleBookmark() {
    if (bookmarkPending) return;
    setBookmarkPending(true); setMessage("");
    try {
      const response = await fetch(`/api/feed/${feedItemId}/bookmark`, { method: bookmarked ? "DELETE" : "POST" });
      if (response.ok) { setBookmarked(!bookmarked); if (!bookmarked) track("bookmark"); } else setMessage("收藏操作失败");
    } catch { setMessage("收藏操作失败，请重试"); }
    finally { setBookmarkPending(false); }
  }
  async function sendHelpful(helpful: boolean) {
    if (feedbackPending) return;
    setFeedbackPending(true); setMessage("");
    try {
      const response = await fetch(`/api/feed/${feedItemId}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ helpful }) });
      setMessage(response.ok ? "反馈已记录" : "反馈提交失败"); if (response.ok) track(helpful ? "helpful" : "not_helpful");
    } catch { setMessage("反馈提交失败，请重试"); }
    finally { setFeedbackPending(false); }
  }
  async function sendReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (feedbackPending) return;
    const formData = new FormData(event.currentTarget);
    const report = String(formData.get("report") || "");
    setFeedbackPending(true); setMessage("");
    try {
      const response = await fetch(`/api/feed/${feedItemId}/feedback`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ report }) });
      if (response.ok) { setMessage("问题已记录"); setReporting(false); } else setMessage("问题提交失败");
    } catch { setMessage("问题提交失败，请重试"); }
    finally { setFeedbackPending(false); }
  }
  function toggleSpeech() {
    if (!("speechSynthesis" in window)) return setMessage("当前设备不支持语音播报");
    if (speaking) { speechSynthesis.cancel(); setSpeaking(false); return; }
    const utterance = new SpeechSynthesisUtterance(speechText); utterance.lang = "zh-CN"; utterance.rate = 1;
    utterance.onend = () => setSpeaking(false); speechSynthesis.speak(utterance); setSpeaking(true); track("listen");
  }
  async function saveOffline() {
    const registration = await navigator.serviceWorker?.ready;
    registration?.active?.postMessage({ type: "CACHE_URL", url: window.location.pathname }); setMessage("已加入离线阅读");
  }
  async function share() {
    try {
      const data = { title: document.title, text: speechText.slice(0, 120), url: window.location.href };
      if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(window.location.href); setMessage("链接已复制"); }
      track("share");
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("分享失败，请重试或复制地址栏链接"); }
  }

  return <aside className="interaction-bar"><button className="secondary" disabled={reading || read} onClick={markRead}>{read ? "已读" : reading ? "记录中..." : "标记已读"}</button><button className="secondary" disabled={bookmarkPending} onClick={toggleBookmark}>{bookmarked ? "已收藏" : "收藏"}</button><button className="secondary" onClick={saveOffline}>离线阅读</button><button className="secondary" onClick={toggleSpeech}>{speaking ? "停止播报" : "语音播报"}</button><button className="secondary" onClick={share}>分享</button><span>这条分析有帮助吗？</span><button className="secondary" disabled={feedbackPending} onClick={() => sendHelpful(true)}>有帮助</button><button className="secondary" disabled={feedbackPending} onClick={() => sendHelpful(false)}>没帮助</button><button className="text-button" disabled={feedbackPending} onClick={() => setReporting(!reporting)}>报告问题</button>
    {reporting && <form onSubmit={sendReport}><textarea name="report" required maxLength={1000} disabled={feedbackPending} placeholder="请描述事实错误、翻译问题或不相关内容" /><button type="submit" disabled={feedbackPending}>提交</button></form>}{message && <small role="status">{message}</small>}</aside>;
}
