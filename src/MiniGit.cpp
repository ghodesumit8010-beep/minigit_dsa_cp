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
#include <cstdio>
#include <direct.h>   // _mkdir on Windows
#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>

// ─────────────────────────────────────────────────────────────────────────────
//  Constructor
// ─────────────────────────────────────────────────────────────────────────────

MiniGit::MiniGit(const std::string& wsRoot, bool resetDisk)
    : currentBranch("main"), workspaceRoot(wsRoot) {
    // "main" branch starts with no commits
    branches["main"] = "";

    // Ensure parent "workspace" directory exists if nested (e.g. workspace/<repoId>)
    _mkdir("workspace");
    if (resetDisk) {
        removeDirRecursive(workspaceRoot);
    }
    _mkdir(workspaceRoot.c_str());
}

void MiniGit::loadFromState(
    const std::vector<Commit>& commits,
    const std::unordered_map<std::string, std::string>& branchMap,
    const std::string& curBranch,
    const std::unordered_map<std::string, std::string>& tagMap,
    const std::vector<ReflogEntry>& reflogEntries,
    const std::vector<std::string>& undoList,
    const std::vector<std::string>& redoList,
    const std::vector<PersistedWorkspaceEntry>& wsEntries) {

    commitMap.clear();
    nextSeq = 1;
    for (const auto& c : commits) {
        commitMap[c.id] = c;
        if (c.seq >= nextSeq) nextSeq = c.seq + 1;
    }

    branches = branchMap;
    if (branches.empty()) branches["main"] = "";
    currentBranch = curBranch.empty() ? "main" : curBranch;
    if (!branches.count(currentBranch)) branches[currentBranch] = "";

    tags      = tagMap;
    reflog    = reflogEntries;
    undoStack = undoList;
    redoStack = redoList;

    // Reconstruct disk workspaceRoot from persisted workspace_entries
    _mkdir("workspace");
    removeDirRecursive(workspaceRoot);
    _mkdir(workspaceRoot.c_str());

    for (const auto& entry : wsEntries) {
        if (entry.isFolder) {
            createWorkspaceFolder(entry.path);
        }
    }
    for (const auto& entry : wsEntries) {
        if (!entry.isFolder) {
            writeWorkspaceFile(entry.path, entry.content);
        }
    }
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
//  Workspace Path & Filesystem Helpers
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::normalizePath(const std::string& rawPath) {
    std::string p = rawPath;
    for (char& c : p) {
        if (c == '\\') c = '/';
    }

    std::vector<std::string> parts;
    std::stringstream ss(p);
    std::string seg;
    while (std::getline(ss, seg, '/')) {
        if (seg.empty()) continue;
        if (seg == "." || seg == "..") return "";
        for (unsigned char ch : seg) {
            if (ch < 32 || ch == ':' || ch == '*' || ch == '?' ||
                ch == '"' || ch == '<' || ch == '>' || ch == '|') {
                return "";
            }
        }
        parts.push_back(seg);
    }

    if (parts.empty()) return "";

    std::string out;
    for (std::size_t i = 0; i < parts.size(); ++i) {
        if (i > 0) out += '/';
        out += parts[i];
    }
    return out;
}

bool MiniGit::ensureDirRecursive(const std::string& relDir) const {
    _mkdir("workspace");
    _mkdir(workspaceRoot.c_str());
    if (relDir.empty()) return true;

    std::string cur = workspaceRoot;
    std::stringstream ss(relDir);
    std::string seg;
    while (std::getline(ss, seg, '/')) {
        if (seg.empty()) continue;
        cur += "/" + seg;
        DWORD attr = GetFileAttributesA(cur.c_str());
        if (attr == INVALID_FILE_ATTRIBUTES) {
            if (_mkdir(cur.c_str()) != 0) return false;
        } else if (!(attr & FILE_ATTRIBUTE_DIRECTORY)) {
            return false;
        }
    }
    return true;
}

bool MiniGit::removeDirRecursive(const std::string& fullPath) {
    DWORD attr = GetFileAttributesA(fullPath.c_str());
    if (attr == INVALID_FILE_ATTRIBUTES) return false;
    if (!(attr & FILE_ATTRIBUTE_DIRECTORY)) {
        return DeleteFileA(fullPath.c_str()) != 0;
    }

    std::string pattern = fullPath + "/*";
    WIN32_FIND_DATAA ffd;
    HANDLE hFind = FindFirstFileA(pattern.c_str(), &ffd);
    if (hFind != INVALID_HANDLE_VALUE) {
        do {
            std::string name = ffd.cFileName;
            if (name == "." || name == "..") continue;
            std::string child = fullPath + "/" + name;
            if (ffd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
                removeDirRecursive(child);
            } else {
                DeleteFileA(child.c_str());
            }
        } while (FindNextFileA(hFind, &ffd) != 0);
        FindClose(hFind);
    }
    return RemoveDirectoryA(fullPath.c_str()) != 0;
}

void MiniGit::scanWorkspaceRecursive(
    const std::string& relPrefix,
    std::vector<std::pair<std::string, std::string>>& outFiles,
    std::vector<std::string>& outFolders) const {

    std::string dirPath = relPrefix.empty() ? workspaceRoot : (workspaceRoot + "/" + relPrefix);
    std::string pattern = dirPath + "/*";

    WIN32_FIND_DATAA ffd;
    HANDLE hFind = FindFirstFileA(pattern.c_str(), &ffd);
    if (hFind == INVALID_HANDLE_VALUE) return;

    std::vector<std::string> subdirs;
    std::vector<std::string> files;
    do {
        std::string name = ffd.cFileName;
        if (name == "." || name == "..") continue;
        std::string rel = relPrefix.empty() ? name : (relPrefix + "/" + name);
        if (ffd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
            subdirs.push_back(rel);
        } else {
            files.push_back(rel);
        }
    } while (FindNextFileA(hFind, &ffd) != 0);
    FindClose(hFind);

    std::sort(subdirs.begin(), subdirs.end());
    std::sort(files.begin(), files.end());

    for (const auto& d : subdirs) {
        outFolders.push_back(d);
        scanWorkspaceRecursive(d, outFiles, outFolders);
    }
    for (const auto& f : files) {
        std::ifstream in(workspaceRoot + "/" + f, std::ios::binary);
        std::ostringstream buf;
        if (in.is_open()) buf << in.rdbuf();
        outFiles.push_back({ f, buf.str() });
    }
}

void MiniGit::writeWorkspaceFile(const std::string& filename,
                                  const std::string& content) const {
    std::string safe = normalizePath(filename);
    if (safe.empty()) return;

    auto slashPos = safe.rfind('/');
    if (slashPos != std::string::npos) {
        ensureDirRecursive(safe.substr(0, slashPos));
    } else {
        _mkdir("workspace");
        _mkdir(workspaceRoot.c_str());
    }

    std::ofstream out(workspaceRoot + "/" + safe, std::ios::binary | std::ios::trunc);
    if (out.is_open()) {
        out.write(content.data(), static_cast<std::streamsize>(content.size()));
    }
}

void MiniGit::deleteWorkspaceFileDisk(const std::string& filename) const {
    std::string safe = normalizePath(filename);
    if (safe.empty()) return;
    DeleteFileA((workspaceRoot + "/" + safe).c_str());
}

void MiniGit::syncWorkspaceWithHead() const {
    _mkdir("workspace");
    _mkdir(workspaceRoot.c_str());

    const std::unordered_map<std::string, std::string>* headFiles = nullptr;
    auto it = branches.find(currentBranch);
    if (it != branches.end() && !it->second.empty()) {
        auto cit = commitMap.find(it->second);
        if (cit != commitMap.end()) headFiles = &cit->second.fileSnapshots;
    }

    // Preserve all folders; remove only files not present in target HEAD
    std::vector<std::pair<std::string, std::string>> diskFiles;
    std::vector<std::string> diskFolders;
    scanWorkspaceRecursive("", diskFiles, diskFolders);

    for (const auto& df : diskFiles) {
        if (!headFiles || !headFiles->count(df.first)) {
            deleteWorkspaceFileDisk(df.first);
        }
    }

    if (headFiles) {
        for (const auto& kv : *headFiles) {
            writeWorkspaceFile(kv.first, kv.second);
        }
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
//  COMMIT (single-file + batch)
// ─────────────────────────────────────────────────────────────────────────────

std::string MiniGit::commit(const std::string& filename,
                             const std::string& content,
                             const std::string& message) {
    FileChange ch;
    ch.filename = filename;
    ch.content  = content;
    ch.deleted  = content.empty();
    return commitBatch({ ch }, message);
}

std::string MiniGit::commitBatch(const std::vector<FileChange>& changes,
                                  const std::string& message) {
    if (changes.empty()) return "";

    std::string hashSeed;
    for (const auto& ch : changes) {
        hashSeed += ch.filename + ":" + ch.content + (ch.deleted ? "D" : "W") + ";";
    }

    Commit c;
    c.id        = generateHash(hashSeed, message);
    c.message   = message;
    c.timestamp = getCurrentTimestamp();
    c.branch    = currentBranch;
    c.seq       = nextSeq++;

    // Inherit current HEAD's file snapshots (copy-on-write)
    std::string headId = branches[currentBranch];
    if (!headId.empty() && commitMap.count(headId)) {
        c.fileSnapshots = commitMap[headId].fileSnapshots;
        c.parentIds.push_back(headId);
    }

    // Apply all file changes
    for (const auto& ch : changes) {
        std::string norm = normalizePath(ch.filename);
        if (norm.empty()) continue;

        if (ch.deleted) {
            c.fileSnapshots.erase(norm);
            deleteWorkspaceFileDisk(norm);
        } else {
            c.fileSnapshots[norm] = ch.content;
            writeWorkspaceFile(norm, ch.content);
        }
    }

    // Persist
    commitMap[c.id] = c;
    branches[currentBranch] = c.id;

    // Push current HEAD onto undo stack and clear redo
    undoStack.push_back(c.id);
    redoStack.clear();

    addReflogEntry("commit: " + message, c.id);
    return c.id;
}

// ─────────────────────────────────────────────────────────────────────────────
//  LIVE WORKSPACE (IDE File & Folder Operations)
// ─────────────────────────────────────────────────────────────────────────────

WorkspaceSnapshot MiniGit::getWorkspaceState() const {
    WorkspaceSnapshot snap;
    snap.currentBranch = currentBranch;
    auto bit = branches.find(currentBranch);
    snap.headCommitId = (bit != branches.end()) ? bit->second : "";

    const std::unordered_map<std::string, std::string>* headFiles = nullptr;
    if (!snap.headCommitId.empty() && commitMap.count(snap.headCommitId)) {
        headFiles = &commitMap.at(snap.headCommitId).fileSnapshots;
    }

    std::vector<std::pair<std::string, std::string>> diskFiles;
    scanWorkspaceRecursive("", diskFiles, snap.folders);

    std::unordered_set<std::string> seenOnDisk;
    for (const auto& df : diskFiles) {
        seenOnDisk.insert(df.first);
        WorkspaceFile wf;
        wf.path    = df.first;
        wf.content = df.second;
        if (!headFiles || !headFiles->count(df.first)) {
            wf.status = "untracked";
        } else if (headFiles->at(df.first) != df.second) {
            wf.status = "modified";
        } else {
            wf.status = "clean";
        }
        snap.files.push_back(std::move(wf));
    }

    if (headFiles) {
        for (const auto& kv : *headFiles) {
            if (!seenOnDisk.count(kv.first)) {
                snap.deletedFromHead.push_back(kv.first);
            }
        }
        std::sort(snap.deletedFromHead.begin(), snap.deletedFromHead.end());
    }

    return snap;
}

bool MiniGit::saveWorkspaceFile(const std::string& path,
                                const std::string& content) {
    std::string norm = normalizePath(path);
    if (norm.empty()) return false;
    writeWorkspaceFile(norm, content);
    return true;
}

bool MiniGit::createWorkspaceFolder(const std::string& path) {
    std::string norm = normalizePath(path);
    if (norm.empty()) return false;
    return ensureDirRecursive(norm);
}

bool MiniGit::deleteWorkspaceEntry(const std::string& path, bool isFolder) {
    std::string norm = normalizePath(path);
    if (norm.empty()) return false;
    std::string full = workspaceRoot + "/" + norm;
    if (isFolder) {
        return removeDirRecursive(full);
    }
    return DeleteFileA(full.c_str()) != 0;
}

bool MiniGit::renameWorkspaceEntry(const std::string& oldPath,
                                   const std::string& newPath) {
    std::string normOld = normalizePath(oldPath);
    std::string normNew = normalizePath(newPath);
    if (normOld.empty() || normNew.empty() || normOld == normNew) return false;

    std::string src = workspaceRoot + "/" + normOld;
    std::string dst = workspaceRoot + "/" + normNew;

    if (GetFileAttributesA(src.c_str()) == INVALID_FILE_ATTRIBUTES) return false;

    auto slashPos = normNew.rfind('/');
    if (slashPos != std::string::npos) {
        if (!ensureDirRecursive(normNew.substr(0, slashPos))) return false;
    }

    return MoveFileExA(src.c_str(), dst.c_str(), MOVEFILE_REPLACE_EXISTING) != 0;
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

    std::string oldHead = branches[currentBranch];
    std::string newHead = branches[branchName];
    currentBranch = branchName;

    if (oldHead != newHead) {
        const std::unordered_map<std::string, std::string> emptyMap;
        const auto& oldFiles = (!oldHead.empty() && commitMap.count(oldHead))
            ? commitMap.at(oldHead).fileSnapshots : emptyMap;
        const auto& newFiles = (!newHead.empty() && commitMap.count(newHead))
            ? commitMap.at(newHead).fileSnapshots : emptyMap;

        std::vector<std::pair<std::string, std::string>> diskFiles;
        std::vector<std::string> diskFolders;
        scanWorkspaceRecursive("", diskFiles, diskFolders);

        std::unordered_map<std::string, std::string> diskMap;
        for (const auto& df : diskFiles) diskMap[df.first] = df.second;

        // Keep all folders & all untracked/uncommitted files common across branches.
        // Only update/remove files that were cleanly tracked in oldHead.
        for (const auto& df : diskFiles) {
            const std::string& path = df.first;
            const std::string& diskContent = df.second;
            if (!oldFiles.count(path)) {
                // Untracked local file: preserve it across branch switches
                continue;
            }
            if (oldFiles.at(path) != diskContent) {
                // Uncommitted local modification: preserve it
                continue;
            }
            if (newFiles.count(path)) {
                if (newFiles.at(path) != diskContent) {
                    writeWorkspaceFile(path, newFiles.at(path));
                }
            } else {
                // File was committed only on oldHead, not in newHead: remove file, keep folder
                deleteWorkspaceFileDisk(path);
            }
        }

        // Materialize files from newHead not currently on disk
        for (const auto& kv : newFiles) {
            if (!diskMap.count(kv.first)) {
                writeWorkspaceFile(kv.first, kv.second);
            }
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
    mergeCommit.seq       = nextSeq++;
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
    syncWorkspaceWithHead();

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
    syncWorkspaceWithHead();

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

    syncWorkspaceWithHead();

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
        if (a.seq != b.seq) return a.seq < b.seq;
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

const std::vector<std::string>& MiniGit::getUndoStack() const { return undoStack; }

const std::vector<std::string>& MiniGit::getRedoStack() const { return redoStack; }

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

std::vector<FileDiffSummary> MiniGit::getCommitDiffSummary(
    const std::string& commitA,
    const std::string& commitB) const {

    const std::unordered_map<std::string, std::string> emptySnap;
    const auto& snapA = (!commitA.empty() && commitMap.count(commitA))
        ? commitMap.at(commitA).fileSnapshots : emptySnap;
    const auto& snapB = (!commitB.empty() && commitMap.count(commitB))
        ? commitMap.at(commitB).fileSnapshots : emptySnap;

    std::unordered_set<std::string> allSet;
    for (const auto& kv : snapA) allSet.insert(kv.first);
    for (const auto& kv : snapB) allSet.insert(kv.first);

    std::vector<std::string> allFiles(allSet.begin(), allSet.end());
    std::sort(allFiles.begin(), allFiles.end());

    std::vector<FileDiffSummary> summaries;
    for (const auto& path : allFiles) {
        bool inA = snapA.count(path) > 0;
        bool inB = snapB.count(path) > 0;
        const std::string contentA = inA ? snapA.at(path) : "";
        const std::string contentB = inB ? snapB.at(path) : "";

        if (inA && inB && contentA == contentB) continue;

        FileDiffSummary item;
        item.filename = path;
        if (!inA && inB) item.status = "added";
        else if (inA && !inB) item.status = "deleted";
        else item.status = "modified";

        auto diffLines = getDiff(commitA, commitB, path);
        for (const auto& dl : diffLines) {
            if (dl.type == "added") ++item.additions;
            else if (dl.type == "removed") ++item.deletions;
        }
        summaries.push_back(std::move(item));
    }
    return summaries;
}
