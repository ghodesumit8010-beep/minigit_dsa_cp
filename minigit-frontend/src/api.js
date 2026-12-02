import { supabase, isSessionExpiredByIdle, touchSessionActivity, clearTabAuthStorage } from './supabase.js'

const BASE = "http://localhost:8080";

let activeRepoId = "";

export function setActiveRepoId(id) {
  activeRepoId = id || "";
}

export function getActiveRepoId() {
  return activeRepoId;
}

// ─── Generic fetch wrapper (attaches Supabase JWT + X-Repo-Id) ────────────────
async function apiFetch(url, options = {}, { requireRepo = true } = {}) {
  if (isSessionExpiredByIdle()) {
    clearTabAuthStorage();
    await supabase.auth.signOut({ scope: 'local' });
    throw new Error('Session expired due to inactivity. Please sign in again.');
  }

  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token || "";
  if (token) {
    touchSessionActivity();
  }

  const headers = {
    ...(options.headers || {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  if (requireRepo && activeRepoId) {
    headers["X-Repo-Id"] = activeRepoId;
  }

  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) throw new Error(parsed.error);
    } catch (e) {
      if (e instanceof SyntaxError) {
        throw new Error(`HTTP ${response.status}: ${text}`);
      }
      throw e;
    }
    throw new Error(`HTTP ${response.status}: ${text}`);
  }
  return response.json();
}

// ─── Health & User & Repositories ─────────────────────────────────────────────
export const getHealth = () =>
  fetch(`${BASE}/api/health`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  });

export const postSignup = (username, email, password) =>
  apiFetch(
    `${BASE}/api/auth/signup`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password }),
    },
    { requireRepo: false }
  );

export const getMe = () =>
  apiFetch(`${BASE}/api/me`, {}, { requireRepo: false });

export const getRepos = () =>
  apiFetch(`${BASE}/api/repos`, {}, { requireRepo: false });

export const createRepo = (name, description = "") =>
  apiFetch(
    `${BASE}/api/repos`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    },
    { requireRepo: false }
  );

export const deleteRepo = (repoId) =>
  apiFetch(
    `${BASE}/api/repos/${encodeURIComponent(repoId)}`,
    { method: "DELETE" },
    { requireRepo: false }
  );

// ─── History & commits ────────────────────────────────────────────────────────
export const getHistory = () =>
  apiFetch(`${BASE}/api/history`);

export const getCommitDetail = (commitId) =>
  apiFetch(`${BASE}/api/commit/${commitId}`);

// ─── Workspace / Commit ───────────────────────────────────────────────────────
export const getWorkspace = () =>
  apiFetch(`${BASE}/api/workspace`);

export const saveWorkspaceFile = (path, content) =>
  apiFetch(`${BASE}/api/workspace/file`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, content }),
  });

export const createWorkspaceFolder = (path) =>
  apiFetch(`${BASE}/api/workspace/folder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });

export const deleteWorkspaceEntry = (path, isFolder = false) =>
  apiFetch(`${BASE}/api/workspace/delete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, isFolder }),
  });

export const renameWorkspaceEntry = (oldPath, newPath) =>
  apiFetch(`${BASE}/api/workspace/rename`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ oldPath, newPath }),
  });

export const postCommit = (filename, content, message, deleted = false) =>
  apiFetch(`${BASE}/api/commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, content, message, deleted }),
  });

export const postCommitBatch = (changes, message) =>
  apiFetch(`${BASE}/api/commit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ changes, message }),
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
export const getDiff = (commitA, commitB, filename = "") => {
  const qs = `commitA=${encodeURIComponent(commitA)}&commitB=${encodeURIComponent(commitB)}` +
    (filename ? `&filename=${encodeURIComponent(filename)}` : "");
  return apiFetch(`${BASE}/api/diff?${qs}`);
};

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
