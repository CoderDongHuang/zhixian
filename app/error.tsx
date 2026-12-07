"use client";

export default function PageError() {
  return (
    <main
      className="auth-page"
      data-page-error="true"
      style={{
        minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24,
        boxSizing: "border-box", background: "#f5f6f7", color: "#202824",
        fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
      }}
    >
      <section
        className="auth-panel"
        aria-labelledby="page-error-title"
        style={{
          width: "min(420px, 100%)", boxSizing: "border-box", padding: 28,
          border: "1px solid #dce2de", borderRadius: 12, background: "#ffffff", lineHeight: 1.65,
        }}
      >
        <h1 id="page-error-title" style={{ fontSize: 26 }}>页面暂时无法打开</h1>
        <p role="status">连接或服务出现异常，请稍后重新加载页面。</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            width: "100%", minHeight: 44, border: 0, borderRadius: 6, padding: "11px 18px",
            background: "#21634b", color: "#ffffff", font: "inherit", cursor: "pointer",
          }}
        >
          重新加载页面
        </button>
      </section>
    </main>
  );
}
