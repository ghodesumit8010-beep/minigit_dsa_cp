#pragma once

#define _WIN32_WINNT 0x0A00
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

// ─────────────────────────────────────────────
//  MiniGit Engine
// ─────────────────────────────────────────────

class MiniGit {
public:
    MiniGit();

    // ── Mutating Operations ──────────────────
    std::string commit(const std::string& filename,
                       const std::string& content,
                       const std::string& message);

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

    // LCS-based diff between two commit snapshots for a specific file
    std::vector<DiffLine> getDiff(const std::string& commitA,
                                  const std::string& commitB,
                                  const std::string& filename) const;

    // Returns nullptr if not found
    const Commit* getCommit(const std::string& commitId) const;

private:
    // ── Storage ──────────────────────────────
    std::unordered_map<std::string, Commit>      commitMap;  // O(1) lookup by ID
    std::unordered_map<std::string, std::string> branches;   // branch → HEAD commit ID
    std::string                                  currentBranch;
    std::vector<ReflogEntry>                     reflog;
    std::unordered_map<std::string, std::string> tags;       // tag → commit ID
    std::vector<std::string>                     undoStack;  // stack of commit IDs
    std::vector<std::string>                     redoStack;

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

    // Write a file to the ./workspace/ directory
    void writeWorkspaceFile(const std::string& filename,
                            const std::string& content) const;

    void addReflogEntry(const std::string& action,
                        const std::string& commitId);

    std::string getCurrentTimestamp() const;
};
