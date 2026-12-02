#pragma once

#include "MiniGit.h"
#include "json.hpp"

#include <chrono>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

struct AuthUser {
    std::string id;
    std::string email;
    std::string username;
    std::string createdAt;
};

struct RepoInfo {
    std::string id;
    std::string name;
    std::string description;
    std::string currentBranch;
    std::string createdAt;
};

class SupabaseClient {
public:
    SupabaseClient();
    ~SupabaseClient();

    SupabaseClient(const SupabaseClient&) = delete;
    SupabaseClient& operator=(const SupabaseClient&) = delete;

    bool isConfigured() const;
    std::string getUrl() const { return url; }

    // Verify Supabase Auth JWT access_token and ensure user profile exists
    bool verifyUser(const std::string& accessToken,
                    AuthUser& outUser,
                    std::string& outError);

    // Create & auto-confirm user via Supabase Auth Admin API
    bool adminCreateUser(const std::string& email,
                         const std::string& password,
                         const std::string& username,
                         AuthUser& outUser,
                         std::string& outError);

    // Repository CRUD
    bool listRepos(const std::string& userId,
                   std::vector<RepoInfo>& outRepos,
                   std::string& outError);

    bool createRepo(const std::string& userId,
                    const std::string& name,
                    const std::string& description,
                    RepoInfo& outRepo,
                    std::string& outError);

    bool deleteRepo(const std::string& userId,
                    const std::string& repoId,
                    std::string& outError);

    bool verifyRepoOwner(const std::string& userId,
                         const std::string& repoId,
                         std::string& outCurrentBranch,
                         std::string& outError);

    // Hydrate MiniGit from PostgreSQL tables for a repo
    bool loadRepoIntoMiniGit(const std::string& repoId,
                             const std::string& currentBranch,
                             MiniGit& git,
                             std::string& outError);

    // Write-through persistence operations
    bool persistCommit(const std::string& repoId,
                       const Commit& commit,
                       const std::string& branchName,
                       const std::vector<std::string>& undoStack,
                       const std::vector<std::string>& redoStack,
                       const ReflogEntry& reflogEntry,
                       const MiniGit& git,
                       std::string& outError);

    bool persistBranchCreate(const std::string& repoId,
                             const std::string& branchName,
                             const std::string& headCommitId,
                             const ReflogEntry& reflogEntry,
                             std::string& outError);

    bool persistBranchCheckout(const std::string& repoId,
                               const std::string& branchName,
                               const ReflogEntry& reflogEntry,
                               const MiniGit& git,
                               std::string& outError);

    bool persistTagCreate(const std::string& repoId,
                          const std::string& tagName,
                          const std::string& commitId,
                          const ReflogEntry& reflogEntry,
                          std::string& outError);

    bool persistTagDelete(const std::string& repoId,
                          const std::string& tagName,
                          const ReflogEntry& reflogEntry,
                          std::string& outError);

    bool persistUndoRedo(const std::string& repoId,
                         const std::string& branchName,
                         const std::string& headCommitId,
                         const std::vector<std::string>& undoStack,
                         const std::vector<std::string>& redoStack,
                         const ReflogEntry& reflogEntry,
                         const MiniGit& git,
                         std::string& outError);

    bool persistReflogOnly(const std::string& repoId,
                           const ReflogEntry& reflogEntry,
                           std::string& outError);

    bool syncWorkspaceEntries(const std::string& repoId,
                              const MiniGit& git,
                              std::string& outError);

    bool upsertWorkspaceEntry(const std::string& repoId,
                              const std::string& path,
                              bool isFolder,
                              const std::string& content,
                              std::string& outError);

    bool deleteSingleWorkspaceFile(const std::string& repoId,
                                   const std::string& path,
                                   std::string& outError);

private:
    struct HttpResponse {
        int         status = 0;
        std::string body;
        std::string error;
    };

    struct CachedAuth {
        AuthUser user;
        std::chrono::steady_clock::time_point expiresAt;
    };

    std::string url;
    std::string host;
    unsigned short port = 443;
    std::string publishableKey;
    std::string secretKey;

    void* hSession = nullptr;
    void* hConnect = nullptr;

    std::mutex cacheMutex;
    std::unordered_map<std::string, CachedAuth> authCache;
    std::unordered_map<std::string, AuthUser> ensuredProfiles;

    void loadEnv();
    void parseHost();
    static std::string urlEncode(const std::string& value);

    HttpResponse request(const std::string& method,
                         const std::string& pathAndQuery,
                         const std::string& body = "",
                         bool useSecretKey = true,
                         const std::string& bearerToken = "",
                         const std::string& preferHeader = "") const;

    bool ensureProfile(const AuthUser& user, std::string& outError);
};
