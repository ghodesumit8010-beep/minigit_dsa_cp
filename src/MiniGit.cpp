#define _WIN32_WINNT 0x0A00

#include "MiniGit.h"

#include <algorithm>
#include <chrono>
#include <ctime>
#include <fstream>
#include <functional>
#include <iomanip>
#include <queue>
#include <sstream>
#include <stdexcept>
#include <direct.h>   // _mkdir on Windows

// ─────────────────────────────────────────────────────────────────────────────
//  Constructor
// ─────────────────────────────────────────────────────────────────────────────

MiniGit::MiniGit() : currentBranch("main") {
    // "main" branch starts with no commits
    branches["main"] = "";

    // Ensure workspace directory exists
    _mkdir("workspace");
}

// ─────────────────────────────────────────────────────────────────────────────
//  Timestamp
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::getCurrentTimestamp() const {
    auto now = std::chrono::system_clock::now();
    std::time_t t = std::chrono::system_clock::to_time_t(now);
    struct tm tm_info;
    localtime_s(&tm_info, &t);
    char buf[32];
    std::strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M:%S", &tm_info);
    return std::string(buf);
}

// ─────────────────────────────────────────────────────────────────────────────
//  Hash Generation  (std::hash of content+message+timestamp → 10-char alphanum)
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::generateHash(const std::string& content,
                                   const std::string& message) const {
    // Grab current epoch in nanoseconds for uniqueness
    auto ns = std::chrono::high_resolution_clock::now()
                  .time_since_epoch()
                  .count();
    std::string raw = content + message + std::to_string(ns);
    std::size_t h = std::hash<std::string>{}(raw);

    // Convert to a 10-character alphanumeric string
    const std::string charset = "abcdefghijklmnopqrstuvwxyz0123456789";
    std::string result;
    result.reserve(10);
    for (int i = 0; i < 10; ++i) {
        result += charset[h % charset.size()];
        h /= charset.size();
    }
    return result;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Line Splitting
// ─────────────────────────────────────────────────────────────────────────────

std::vector<std::string> MiniGit::splitLines(const std::string& text) const {
    std::vector<std::string> lines;
    std::istringstream ss(text);
    std::string line;
    while (std::getline(ss, line)) {
        lines.push_back(line);
    }
    return lines;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Workspace File Writer
// ─────────────────────────────────────────────────────────────────────────────

void MiniGit::writeWorkspaceFile(const std::string& filename,
                                  const std::string& content) const {
    // Sanitise filename — strip any directory traversal
    std::string safe = filename;
    for (char& c : safe) {
        if (c == '/' || c == '\\') c = '_';
    }
    std::ofstream out("workspace/" + safe, std::ios::binary);
    if (out.is_open()) {
        out << content;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Reflog
// ─────────────────────────────────────────────────────────────────────────────

void MiniGit::addReflogEntry(const std::string& action,
                              const std::string& commitId) {
    ReflogEntry e;
    e.action    = action;
    e.commitId  = commitId;
    e.timestamp = getCurrentTimestamp();
    e.branch    = currentBranch;
    reflog.push_back(e);
}

// ─────────────────────────────────────────────────────────────────────────────
//  COMMIT
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::commit(const std::string& filename,
                             const std::string& content,
                             const std::string& message) {
    Commit c;
    c.id        = generateHash(content, message);
    c.message   = message;
    c.timestamp = getCurrentTimestamp();
    c.branch    = currentBranch;

    // Inherit current HEAD's file snapshots (copy-on-write)
    std::string headId = branches[currentBranch];
    if (!headId.empty() && commitMap.count(headId)) {
        c.fileSnapshots = commitMap[headId].fileSnapshots;
        c.parentIds.push_back(headId);
    }

    // Apply this file's change
    if (content.empty()) {
        // Treat empty content as deletion
        c.fileSnapshots.erase(filename);
    } else {
        c.fileSnapshots[filename] = content;
    }

    // Persist
    commitMap[c.id] = c;
    branches[currentBranch] = c.id;

    // Push current HEAD onto undo stack and clear redo
    undoStack.push_back(c.id);
    redoStack.clear();

    // Write to workspace
    writeWorkspaceFile(filename, content);

    addReflogEntry("commit: " + message, c.id);
    return c.id;
}

// ─────────────────────────────────────────────────────────────────────────────
//  BRANCH — Create
// ─────────────────────────────────────────────────────────────────────────────

bool MiniGit::createBranch(const std::string& branchName) {
    if (branches.count(branchName)) return false; // already exists
    branches[branchName] = branches[currentBranch]; // point at current HEAD
    addReflogEntry("branch-create: " + branchName, branches[currentBranch]);
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
//  BRANCH — Checkout
// ─────────────────────────────────────────────────────────────────────────────

bool MiniGit::checkoutBranch(const std::string& branchName) {
    if (!branches.count(branchName)) return false;

    currentBranch = branchName;

    // Restore workspace from that branch's HEAD snapshot
    std::string headId = branches[branchName];
    if (!headId.empty() && commitMap.count(headId)) {
        const auto& snap = commitMap[headId].fileSnapshots;
        for (const auto& kv : snap) {
            writeWorkspaceFile(kv.first, kv.second);
        }
    }

    addReflogEntry("checkout: " + branchName, branches[branchName]);
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
//  BFS — Lowest Common Ancestor
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::findLCA(const std::string& idA,
                              const std::string& idB) const {
    // Collect all ancestors of A (including A itself) via BFS
    std::unordered_set<std::string> ancestorsA;
    std::queue<std::string> q;
    if (!idA.empty()) q.push(idA);
    while (!q.empty()) {
        std::string cur = q.front(); q.pop();
        if (cur.empty() || !commitMap.count(cur)) continue;
        if (ancestorsA.count(cur)) continue;
        ancestorsA.insert(cur);
        for (const auto& p : commitMap.at(cur).parentIds) {
            q.push(p);
        }
    }

    // BFS from B, return first node that is in ancestorsA
    std::queue<std::string> q2;
    std::unordered_set<std::string> visited;
    if (!idB.empty()) q2.push(idB);
    while (!q2.empty()) {
        std::string cur = q2.front(); q2.pop();
        if (cur.empty() || !commitMap.count(cur)) continue;
        if (visited.count(cur)) continue;
        visited.insert(cur);
        if (ancestorsA.count(cur)) return cur;
        for (const auto& p : commitMap.at(cur).parentIds) {
            q2.push(p);
        }
    }
    return ""; // no common ancestor
}

// ─────────────────────────────────────────────────────────────────────────────
//  3-Way Merge  (line-based)
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::threeWayMerge(const std::string& base,
                                    const std::string& ours,
                                    const std::string& theirs) const {
    auto baseLines  = splitLines(base);
    auto ourLines   = splitLines(ours);
    auto theirLines = splitLines(theirs);

    // Build lookup sets for quick conflict detection
    std::unordered_set<std::string> ourSet(ourLines.begin(), ourLines.end());
    std::unordered_set<std::string> baseSet(baseLines.begin(), baseLines.end());

    std::ostringstream result;

    // Simple heuristic: prefer ours for lines not in base, add theirs additions
    for (const auto& line : ourLines) {
        result << line << "\n";
    }

    // Add lines from theirs that are not in base (i.e., newly added by them)
    for (const auto& line : theirLines) {
        if (!baseSet.count(line) && !ourSet.count(line)) {
            result << line << "\n";
        }
    }

    return result.str();
}

// ─────────────────────────────────────────────────────────────────────────────
//  BRANCH — Merge
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::mergeBranch(const std::string& sourceBranch) {
    if (!branches.count(sourceBranch)) {
        return "ERROR: branch '" + sourceBranch + "' does not exist";
    }
    if (sourceBranch == currentBranch) {
        return "ERROR: cannot merge a branch into itself";
    }

    std::string ourHead   = branches[currentBranch];
    std::string theirHead = branches[sourceBranch];

    if (theirHead.empty()) {
        return "ERROR: source branch has no commits";
    }
    if (ourHead == theirHead) {
        return "Already up-to-date.";
    }

    std::string lcaId = findLCA(ourHead, theirHead);

    // Gather all file names across both HEADs and LCA
    std::unordered_set<std::string> allFiles;
    auto addFiles = [&](const std::string& id) {
        if (!id.empty() && commitMap.count(id)) {
            for (const auto& kv : commitMap.at(id).fileSnapshots) {
                allFiles.insert(kv.first);
            }
        }
    };
    addFiles(ourHead);
    addFiles(theirHead);
    addFiles(lcaId);

    // Build merged snapshot
    Commit mergeCommit;
    mergeCommit.id        = generateHash(sourceBranch + ourHead + theirHead,
                                         "merge " + sourceBranch);
    mergeCommit.message   = "Merge branch '" + sourceBranch
                            + "' into " + currentBranch;
    mergeCommit.timestamp = getCurrentTimestamp();
    mergeCommit.branch    = currentBranch;
    mergeCommit.parentIds = { ourHead, theirHead };

    // Inherit our HEAD snapshot first
    if (!ourHead.empty() && commitMap.count(ourHead)) {
        mergeCommit.fileSnapshots = commitMap[ourHead].fileSnapshots;
    }

    for (const auto& file : allFiles) {
        std::string base   = (lcaId.empty() || !commitMap.count(lcaId))    ? "" :
                             (commitMap.at(lcaId).fileSnapshots.count(file)  ?
                              commitMap.at(lcaId).fileSnapshots.at(file) : "");
        std::string ours   = commitMap.count(ourHead) && commitMap.at(ourHead).fileSnapshots.count(file)
                             ? commitMap.at(ourHead).fileSnapshots.at(file) : "";
        std::string theirs = commitMap.count(theirHead) && commitMap.at(theirHead).fileSnapshots.count(file)
                             ? commitMap.at(theirHead).fileSnapshots.at(file) : "";

        if (ours == theirs) {
            if (!ours.empty()) mergeCommit.fileSnapshots[file] = ours;
        } else if (ours == base) {
            if (!theirs.empty()) mergeCommit.fileSnapshots[file] = theirs;
        } else if (theirs == base) {
            if (!ours.empty()) mergeCommit.fileSnapshots[file] = ours;
        } else {
            // True conflict — do 3-way merge
            mergeCommit.fileSnapshots[file] = threeWayMerge(base, ours, theirs);
        }
    }

    commitMap[mergeCommit.id] = mergeCommit;
    branches[currentBranch]   = mergeCommit.id;
    undoStack.push_back(mergeCommit.id);
    redoStack.clear();

    // Write merged workspace
    for (const auto& kv : mergeCommit.fileSnapshots) {
        writeWorkspaceFile(kv.first, kv.second);
    }

    addReflogEntry("merge: " + sourceBranch + " → " + currentBranch,
                   mergeCommit.id);
    return "Merge successful. Commit: " + mergeCommit.id;
}

// ─────────────────────────────────────────────────────────────────────────────
//  TAGS
// ─────────────────────────────────────────────────────────────────────────────

bool MiniGit::createTag(const std::string& tagName,
                         const std::string& commitId) {
    if (tags.count(tagName)) return false;
    if (!commitMap.count(commitId)) return false;
    tags[tagName] = commitId;
    addReflogEntry("tag-create: " + tagName, commitId);
    return true;
}

bool MiniGit::deleteTag(const std::string& tagName) {
    if (!tags.count(tagName)) return false;
    tags.erase(tagName);
    addReflogEntry("tag-delete: " + tagName, "");
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
//  UNDO / REDO  (commit-level)
// ─────────────────────────────────────────────────────────────────────────────

bool MiniGit::undoAction() {
    // Allow undo even if only 1 commit exists (branch reverts to empty state)
    if (undoStack.empty()) return false;

    std::string current = undoStack.back();
    undoStack.pop_back();
    redoStack.push_back(current);

    // Look up the message BEFORE moving the HEAD (commit is still in commitMap)
    std::string undoneMsg = commitMap.count(current)
        ? commitMap.at(current).message
        : current.substr(0, 6);

    // Move branch HEAD back (may be empty string if no previous commit)
    std::string prev = undoStack.empty() ? "" : undoStack.back();
    branches[currentBranch] = prev;

    // Restore workspace from the previous snapshot
    if (!prev.empty() && commitMap.count(prev)) {
        for (const auto& kv : commitMap.at(prev).fileSnapshots) {
            writeWorkspaceFile(kv.first, kv.second);
        }
    }

    // Embed message so reflog stays readable even after commit becomes unreachable
    addReflogEntry("undo: reverted \"" + undoneMsg + "\"", prev);
    return true;
}

bool MiniGit::redoAction() {
    if (redoStack.empty()) return false;

    std::string next = redoStack.back();
    redoStack.pop_back();
    undoStack.push_back(next);

    // Look up the message
    std::string redoneMsg = commitMap.count(next)
        ? commitMap.at(next).message
        : next.substr(0, 6);

    branches[currentBranch] = next;

    if (!next.empty() && commitMap.count(next)) {
        for (const auto& kv : commitMap.at(next).fileSnapshots) {
            writeWorkspaceFile(kv.first, kv.second);
        }
    }

    addReflogEntry("redo: restored \"" + redoneMsg + "\"", next);
    return true;
}

// ─────────────────────────────────────────────────────────────────────────────
//  RESTORE
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::restoreFile(const std::string& commitId,
                                  const std::string& filename) {
    if (!commitMap.count(commitId)) return "";
    const auto& snap = commitMap.at(commitId).fileSnapshots;
    if (!snap.count(filename)) return "";
    addReflogEntry("restore: " + filename + " from " + commitId, commitId);
    return snap.at(filename);
}

// ─────────────────────────────────────────────────────────────────────────────
//  QUERY: getAllCommits
// ─────────────────────────────────────────────────────────────────────────────

std::vector<Commit> MiniGit::getAllCommits() const {
    // ── BFS from every branch head (and tag target) ──────────────────────────
    // Only commits REACHABLE from a current branch head are returned.
    // This means:
    //   • After undo  → the "undone" commit has no branch pointing to it → disappears
    //   • After redo  → the commit is reachable again → reappears
    // This is identical to how real Git works (orphan commits are invisible).
    std::unordered_set<std::string> visited;
    std::queue<std::string>         q;

    // Seed from all branch heads
    for (const auto& kv : branches) {
        if (!kv.second.empty()) q.push(kv.second);
    }
    // Also include tag targets so tagged commits stay visible even if orphaned
    for (const auto& kv : tags) {
        if (!kv.second.empty()) q.push(kv.second);
    }

    std::vector<Commit> result;
    while (!q.empty()) {
        std::string cur = q.front(); q.pop();
        if (cur.empty() || !commitMap.count(cur) || visited.count(cur)) continue;
        visited.insert(cur);
        result.push_back(commitMap.at(cur));
        for (const auto& pid : commitMap.at(cur).parentIds) {
            q.push(pid);
        }
    }

    // Sort chronologically (oldest first) for stable graph layout
    std::sort(result.begin(), result.end(), [](const Commit& a, const Commit& b) {
        return a.timestamp < b.timestamp;
    });
    return result;
}

std::string MiniGit::getCurrentBranch() const { return currentBranch; }

std::vector<std::string> MiniGit::getBranchNames() const {
    std::vector<std::string> names;
    for (const auto& kv : branches) names.push_back(kv.first);
    return names;
}

// Returns the full branch→HEAD-commitId map
std::unordered_map<std::string, std::string> MiniGit::getBranchHeads() const {
    return branches;
}

std::unordered_map<std::string, std::string> MiniGit::getTags() const {
    return tags;
}

std::vector<ReflogEntry> MiniGit::getReflog() const { return reflog; }

const Commit* MiniGit::getCommit(const std::string& commitId) const {
    auto it = commitMap.find(commitId);
    if (it == commitMap.end()) return nullptr;
    return &it->second;
}

// ─────────────────────────────────────────────────────────────────────────────
//  LCS Diff Algorithm
// ─────────────────────────────────────────────────────────────────────────────

std::vector<std::vector<int>> MiniGit::computeLCSTable(
    const std::vector<std::string>& a,
    const std::vector<std::string>& b) const {

    int m = (int)a.size(), n = (int)b.size();
    std::vector<std::vector<int>> dp(m + 1, std::vector<int>(n + 1, 0));
    for (int i = 1; i <= m; ++i) {
        for (int j = 1; j <= n; ++j) {
            if (a[i - 1] == b[j - 1])
                dp[i][j] = dp[i - 1][j - 1] + 1;
            else
                dp[i][j] = std::max(dp[i - 1][j], dp[i][j - 1]);
        }
    }
    return dp;
}

std::vector<DiffLine> MiniGit::getDiff(const std::string& commitA,
                                        const std::string& commitB,
                                        const std::string& filename) const {
    auto getContent = [&](const std::string& cid) -> std::string {
        if (cid.empty() || !commitMap.count(cid)) return "";
        const auto& snap = commitMap.at(cid).fileSnapshots;
        auto it = snap.find(filename);
        return (it != snap.end()) ? it->second : "";
    };

    auto linesA = splitLines(getContent(commitA));
    auto linesB = splitLines(getContent(commitB));

    auto dp = computeLCSTable(linesA, linesB);

    // Back-track to build diff
    std::vector<DiffLine> diffResult;
    int i = (int)linesA.size(), j = (int)linesB.size();

    // We'll build in reverse then flip
    std::vector<DiffLine> rev;
    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && linesA[i - 1] == linesB[j - 1]) {
            rev.push_back({ linesA[i - 1], "unchanged" });
            --i; --j;
        } else if (j > 0 && (i == 0 || dp[i][j - 1] >= dp[i - 1][j])) {
            rev.push_back({ linesB[j - 1], "added" });
            --j;
        } else {
            rev.push_back({ linesA[i - 1], "removed" });
            --i;
        }
    }

    std::reverse(rev.begin(), rev.end());
    return rev;
}
