#pragma once

#define _WIN32_WINNT 0x0A00
#include <cstdint>
#include <string>
#include <vector>
#include <unordered_map>
#include <unordered_set>

// ─────────────────────────────────────────────
//  Core Data Structures
// ─────────────────────────────────────────────

struct Commit {
    std::string id;          // 10-char alphanumeric SHA-like hash
    std::string message;
    std::string timestamp;
    std::string branch;
    uint64_t    seq = 0;     // monotonic order for deterministic sorting
    std::vector<std::string> parentIds;                        // supports merge commits (2 parents)
    std::unordered_map<std::string, std::string> fileSnapshots; // filename → full file content
};

struct ReflogEntry {
    std::string action;
    std::string commitId;
    std::string timestamp;
    std::string branch;
};

// ─────────────────────────────────────────────
//  DiffLine: output of LCS diff algorithm
// ─────────────────────────────────────────────

struct DiffLine {
    std::string content;
    std::string type; // "added" | "removed" | "unchanged"
};

struct FileDiffSummary {
    std::string filename;
    std::string status; // "added" | "modified" | "deleted"
    int additions = 0;
    int deletions = 0;
};

struct FileChange {
    std::string filename;
    std::string content;
    bool        deleted = false;
};

struct WorkspaceFile {
    std::string path;
    std::string content;
    std::string status; // "untracked" | "modified" | "clean"
};

struct WorkspaceSnapshot {
    std::vector<WorkspaceFile> files;
    std::vector<std::string>   folders;
    std::vector<std::string>   deletedFromHead;
    std::string                currentBranch;
    std::string                headCommitId;
};

// ─────────────────────────────────────────────
//  MiniGit Engine
// ─────────────────────────────────────────────

class MiniGit {
public:
    explicit MiniGit(const std::string& workspaceRoot = "workspace", bool resetDisk = true);

    // Hydrate entire repository state from external persistence (Supabase)
    struct PersistedWorkspaceEntry {
        std::string path;
        bool        isFolder = false;
        std::string content;
    };

    void loadFromState(
        const std::vector<Commit>& commits,
        const std::unordered_map<std::string, std::string>& branchMap,
        const std::string& curBranch,
        const std::unordered_map<std::string, std::string>& tagMap,
        const std::vector<ReflogEntry>& reflogEntries,
        const std::vector<std::string>& undoList,
        const std::vector<std::string>& redoList,
        const std::vector<PersistedWorkspaceEntry>& wsEntries);

    // ── Mutating Operations ──────────────────
    std::string commit(const std::string& filename,
                       const std::string& content,
                       const std::string& message);

    std::string commitBatch(const std::vector<FileChange>& changes,
                            const std::string& message);

    // ── Live Workspace (IDE File Explorer) ───
    WorkspaceSnapshot getWorkspaceState() const;
    bool saveWorkspaceFile(const std::string& path, const std::string& content);
    bool createWorkspaceFolder(const std::string& path);
    bool deleteWorkspaceEntry(const std::string& path, bool isFolder);
    bool renameWorkspaceEntry(const std::string& oldPath, const std::string& newPath);

    bool createBranch(const std::string& branchName);
    bool checkoutBranch(const std::string& branchName);
    std::string mergeBranch(const std::string& sourceBranch); // returns result message

    bool createTag(const std::string& tagName, const std::string& commitId);
    bool deleteTag(const std::string& tagName);

    bool undoAction();
    bool redoAction();

    // Returns file content or empty string on failure
    std::string restoreFile(const std::string& commitId, const std::string& filename);

    // ── Query Operations ─────────────────────
    std::vector<Commit>       getAllCommits()    const;
    std::string               getCurrentBranch() const;
    std::vector<std::string>  getBranchNames()  const;
    // Returns the full branch→HEAD-commitId map (e.g. {"main":"abc123","feat":"def456"})
    std::unordered_map<std::string, std::string> getBranchHeads() const;
    std::unordered_map<std::string, std::string> getTags() const;
    std::vector<ReflogEntry>  getReflog()        const;
    const std::vector<std::string>& getUndoStack() const;
    const std::vector<std::string>& getRedoStack() const;

    // LCS-based diff between two commit snapshots for a specific file
    std::vector<DiffLine> getDiff(const std::string& commitA,
                                  const std::string& commitB,
                                  const std::string& filename) const;

    // GitHub-style commit-to-commit file change summary using LCS
    std::vector<FileDiffSummary> getCommitDiffSummary(const std::string& commitA,
                                                      const std::string& commitB) const;

    // Returns nullptr if not found
    const Commit* getCommit(const std::string& commitId) const;

    // Normalize & validate relative workspace paths (supports nested folders)
    static std::string normalizePath(const std::string& path);

private:
    // ── Storage ──────────────────────────────
    std::unordered_map<std::string, Commit>      commitMap;  // O(1) lookup by ID
    std::unordered_map<std::string, std::string> branches;   // branch → HEAD commit ID
    std::string                                  currentBranch;
    std::vector<ReflogEntry>                     reflog;
    std::unordered_map<std::string, std::string> tags;       // tag → commit ID
    std::vector<std::string>                     undoStack;  // stack of commit IDs
    std::vector<std::string>                     redoStack;
    std::string                                  workspaceRoot;
    uint64_t                                     nextSeq = 1;

    // ── Internal Helpers ─────────────────────
    std::string generateHash(const std::string& content,
                             const std::string& message) const;

    // BFS-based Lowest Common Ancestor
    std::string findLCA(const std::string& idA, const std::string& idB) const;

    // 3-way merge on file text content
    std::string threeWayMerge(const std::string& base,
                               const std::string& ours,
                               const std::string& theirs) const;

    // LCS DP table
    std::vector<std::vector<int>> computeLCSTable(
        const std::vector<std::string>& a,
        const std::vector<std::string>& b) const;

    // Split text into lines
    std::vector<std::string> splitLines(const std::string& text) const;

    bool ensureDirRecursive(const std::string& relDir) const;
    static bool removeDirRecursive(const std::string& fullPath);
    void scanWorkspaceRecursive(
        const std::string& relPrefix,
        std::vector<std::pair<std::string, std::string>>& outFiles,
        std::vector<std::string>& outFolders) const;

    // Write / delete / sync files in ./workspace/
    void writeWorkspaceFile(const std::string& filename,
                            const std::string& content) const;
    void deleteWorkspaceFileDisk(const std::string& filename) const;
    void syncWorkspaceWithHead() const;

    void addReflogEntry(const std::string& action,
                        const std::string& commitId);

    std::string getCurrentTimestamp() const;
};
