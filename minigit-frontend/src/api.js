const BASE = "http://localhost:8080";

// ─── Generic fetch wrapper ────────────────────────────────────────────────────
async function apiFetch(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`HTTP ${response.status}: ${text}`);
  }
  return response.json();
}

// ─── History & commits ────────────────────────────────────────────────────────
export const getHistory = () =>
  apiFetch(`${BASE}/api/history`);

export const getCommitDetail = (commitId) =>
  apiFetch(`${BASE}/api/commit/${commitId}`);

// ─── Workspace / Commit ───────────────────────────────────────────────────────
export const postCommit = (filename, content, message) =>
  apiFetch(`${BASE}/api/commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, content, message }),
  });

// ─── Branches ─────────────────────────────────────────────────────────────────
export const postBranch = (action, branchName) =>
  apiFetch(`${BASE}/api/branch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, branchName }),
  });

// ─── Tags ─────────────────────────────────────────────────────────────────────
export const postTag = (action, tagName, commitId = "") =>
  apiFetch(`${BASE}/api/tag`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, tagName, commitId }),
  });

// ─── Diff ─────────────────────────────────────────────────────────────────────
export const getDiff = (commitA, commitB, filename) =>
  apiFetch(
    `${BASE}/api/diff?commitA=${encodeURIComponent(commitA)}&commitB=${encodeURIComponent(commitB)}&filename=${encodeURIComponent(filename)}`
  );

// ─── Reflog ───────────────────────────────────────────────────────────────────
export const getReflog = () =>
  apiFetch(`${BASE}/api/reflog`);

// ─── Restore ──────────────────────────────────────────────────────────────────
export const postRestore = (commitId, filename) =>
  apiFetch(`${BASE}/api/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commitId, filename }),
  });

// ─── Undo / Redo ─────────────────────────────────────────────────────────────
export const postUndo = () =>
  apiFetch(`${BASE}/api/undo`, { method: "POST" });

export const postRedo = () =>
  apiFetch(`${BASE}/api/redo`, { method: "POST" });
