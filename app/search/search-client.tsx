"use client";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";

type SearchItem = { id: string; kind: "event" | "entity"; title: string; summary?: string | null; topic?: string | null; type?: string; href: string };
export function SearchClient({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const active = useRef<AbortController | null>(null);
  const runSearch = useCallback(async (value: string) => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(value)}`, { signal: controller.signal });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(data?.items)) throw new Error("search_failed");
      setItems(data.items); setSearched(true);
    } catch {
      if (controller.signal.aborted) return;
      setItems([]); setError("搜索服务暂时不可用，请稍后重试");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    setQuery(initialQuery);
    if (initialQuery.trim()) void runSearch(initialQuery.trim());
    return () => active.current?.abort();
  }, [initialQuery, runSearch]);
  async function search(event: FormEvent) {
    event.preventDefault();
    if (!query.trim() || loading) return;
    const value = query.trim();
    window.history.replaceState(null, "", `/search?q=${encodeURIComponent(value)}`);
    await runSearch(value);
  }
  return <><form className="search-form" onSubmit={search}><input aria-label="搜索词" maxLength={200} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入公司、人物、技术或事件"/><button disabled={loading || !query.trim()}>{loading ? "搜索中..." : "搜索"}</button></form>{error ? <p className="empty-state" role="alert">{error}</p> : loading ? <p className="empty-state" role="status">正在搜索...</p> : searched && !items.length ? <p className="empty-state" role="status">没有找到相关内容，请调整搜索词后重试。</p> : <section className="library-list">{items.map((item) => <article key={`${item.kind}-${item.id}`}><div><span>{item.kind === "entity" ? "实体" : "事件"}</span><span>{item.type || item.topic}</span></div><h2><Link href={item.href}>{item.title}</Link></h2><p>{item.summary}</p></article>)}</section>}</>;
}
