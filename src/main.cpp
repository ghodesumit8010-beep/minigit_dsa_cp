#define _WIN32_WINNT 0x0A00

#include "httplib.h"
#include "json.hpp"
#include "MiniGit.h"
#include "SupabaseClient.h"

#include <algorithm>
#include <iostream>
#include <memory>
#include <mutex>
#include <queue>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>

using json = nlohmann::json;

// ─────────────────────────────────────────────────────────────────────────────
//  JSON Helpers
// ─────────────────────────────────────────────────────────────────────────────

static void setCORSAndJSON(httplib::Response& res,
                            const json& body,
                            int status = 200) {
    res.set_content(body.dump(), "application/json");
    res.status = status;
}

static json commitToJson(const Commit& c) {
    json j;
    j["id"]        = c.id;
    j["message"]   = c.message;
    j["timestamp"] = c.timestamp;
    j["branch"]    = c.branch;
    j["parentIds"] = c.parentIds;

    std::vector<std::string> files;
    files.reserve(c.fileSnapshots.size());
    for (const auto& kv : c.fileSnapshots) files.push_back(kv.first);
    j["files"] = files;
    return j;
}

static json repoToJson(const RepoInfo& r) {
    return json{
        {"id",            r.id},
        {"name",          r.name},
        {"description",   r.description},
        {"currentBranch", r.currentBranch},
        {"createdAt",     r.createdAt}
    };
}

static std::string extractBearerToken(const httplib::Request& req) {
    if (!req.has_header("Authorization")) return "";
    std::string auth = req.get_header_value("Authorization");
    const std::string prefix = "Bearer ";
    if (auth.size() > prefix.size() &&
        (auth.rfind(prefix, 0) == 0 || auth.rfind("bearer ", 0) == 0)) {
        return auth.substr(prefix.size());
    }
    return "";
}

// ─────────────────────────────────────────────────────────────────────────────
//  main
// ─────────────────────────────────────────────────────────────────────────────

int main() {
    SupabaseClient supabase;
    httplib::Server svr;

    std::mutex engineMutex;
    std::unordered_map<std::string, std::unique_ptr<MiniGit>> repoEngines;
    std::unordered_map<std::string, std::string> repoOwners;

    std::cout << "[MiniGit Studio] Starting C++ HTTP server on port 8080..." << std::endl;
    if (!supabase.isConfigured()) {
        std::cerr << "[MiniGit Studio] WARNING: Supabase credentials missing in .env!" << std::endl;
    } else {
        std::cout << "[MiniGit Studio] Connected to Supabase: " << supabase.getUrl() << std::endl;
    }

    // ── Pre-routing CORS + OPTIONS handler ───────────────────────────────────
    svr.set_pre_routing_handler(
        [](const httplib::Request& req, httplib::Response& res)
        -> httplib::Server::HandlerResponse {
            res.set_header("Access-Control-Allow-Origin",  "*");
            res.set_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE, PUT");
            res.set_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept, X-Repo-Id");
            res.set_header("Access-Control-Max-Age",       "86400");

            if (req.method == "OPTIONS") {
                res.status = 204;
                return httplib::Server::HandlerResponse::Handled;
            }
            return httplib::Server::HandlerResponse::Unhandled;
        }
    );

    // ── Auth + Repo Resolution Helpers ───────────────────────────────────────
    auto authenticate = [&](const httplib::Request& req,
                            httplib::Response& res,
                            AuthUser& outUser) -> bool {
        if (!supabase.isConfigured()) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", "Server Supabase configuration is missing."}}, 500);
            return false;
        }
        std::string token = extractBearerToken(req);
        if (token.empty()) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", "Authentication required."}}, 401);
            return false;
        }
        std::string err;
        if (!supabase.verifyUser(token, outUser, err)) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", "Unauthorized: " + err}}, 401);
            return false;
        }
        return true;
    };

    // Must be called while holding lock on engineMutex
    auto resolveRepoLocked = [&](const httplib::Request& req,
                                 httplib::Response& res,
                                 const AuthUser& user,
                                 std::string& outRepoId,
                                 MiniGit*& outGit) -> bool {
        outRepoId = req.has_header("X-Repo-Id")
            ? req.get_header_value("X-Repo-Id")
            : req.get_param_value("repoId");

        if (outRepoId.empty()) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", "X-Repo-Id header is required."}}, 400);
            return false;
        }

        auto ownerIt = repoOwners.find(outRepoId);
        auto engIt   = repoEngines.find(outRepoId);
        if (engIt != repoEngines.end() && ownerIt != repoOwners.end()) {
            if (ownerIt->second != user.id) {
                setCORSAndJSON(res,
                    json{{"success", false}, {"error", "Forbidden: repository belongs to another user."}}, 403);
                return false;
            }
            outGit = engIt->second.get();
            return true;
        }

        std::string curBranch;
        std::string err;
        if (!supabase.verifyRepoOwner(user.id, outRepoId, curBranch, err)) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", err}}, 403);
            return false;
        }

        auto engine = std::make_unique<MiniGit>("workspace/" + outRepoId, false);
        if (!supabase.loadRepoIntoMiniGit(outRepoId, curBranch, *engine, err)) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", "Failed to load repository: " + err}}, 500);
            return false;
        }

        outGit = engine.get();
        repoEngines[outRepoId] = std::move(engine);
        repoOwners[outRepoId]  = user.id;
        return true;
    };

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/health
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/health", [&](const httplib::Request&, httplib::Response& res) {
        setCORSAndJSON(res, json{
            {"ok", true},
            {"supabaseConfigured", supabase.isConfigured()}
        });
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/auth/signup  (admin-confirmed signup via Supabase secret key)
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/auth/signup", [&](const httplib::Request& req, httplib::Response& res) {
        if (!supabase.isConfigured()) {
            setCORSAndJSON(res, json{{"success", false}, {"error", "Server Supabase configuration is missing."}}, 500);
            return;
        }
        try {
            auto body = json::parse(req.body);
            std::string email    = body.value("email", "");
            std::string password = body.value("password", "");
            std::string username = body.value("username", "");

            if (email.empty() || password.empty() || username.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "username, email, and password are required."}}, 400);
                return;
            }

            AuthUser created;
            std::string err;
            if (!supabase.adminCreateUser(email, password, username, created, err)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", err}}, 400);
                return;
            }
            setCORSAndJSON(res, json{
                {"success", true},
                {"user", {
                    {"id", created.id},
                    {"email", created.email},
                    {"username", created.username}
                }}
            });
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/me
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/me", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;
        setCORSAndJSON(res, json{
            {"id",        user.id},
            {"email",     user.email},
            {"username",  user.username},
            {"createdAt", user.createdAt}
        });
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/repos  |  POST /api/repos  |  DELETE /api/repos/:id
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/repos", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        std::vector<RepoInfo> repos;
        std::string err;
        if (!supabase.listRepos(user.id, repos, err)) {
            setCORSAndJSON(res, json{{"success", false}, {"error", err}}, 500);
            return;
        }

        json arr = json::array();
        for (const auto& r : repos) arr.push_back(repoToJson(r));
        setCORSAndJSON(res, json{{"repos", arr}});
    });

    svr.Post("/api/repos", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            auto body = json::parse(req.body);
            std::string name = body.value("name", "");
            std::string desc = body.value("description", "");

            // Trim name
            auto s = name.find_first_not_of(" \t\r\n");
            auto e = name.find_last_not_of(" \t\r\n");
            name = (s == std::string::npos) ? "" : name.substr(s, e - s + 1);

            if (name.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Repository name is required."}}, 400);
                return;
            }

            RepoInfo created;
            std::string err;
            if (!supabase.createRepo(user.id, name, desc, created, err)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", err}}, 400);
                return;
            }
            setCORSAndJSON(res, json{{"success", true}, {"repo", repoToJson(created)}});
        } catch (const std::exception& ex) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(ex.what())}}, 500);
        }
    });

    svr.Delete("/api/repos/(.*)", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        std::string repoId = req.matches[1];
        if (repoId.empty()) {
            setCORSAndJSON(res, json{{"success", false}, {"error", "repoId is required"}}, 400);
            return;
        }

        std::string err;
        if (!supabase.deleteRepo(user.id, repoId, err)) {
            setCORSAndJSON(res, json{{"success", false}, {"error", err}}, 404);
            return;
        }

        {
            std::lock_guard<std::mutex> lock(engineMutex);
            repoEngines.erase(repoId);
            repoOwners.erase(repoId);
        }

        setCORSAndJSON(res, json{{"success", true}});
    });

    // ════════════════════════════════════════════════════════════════════════
    //  LIVE WORKSPACE (IDE File & Folder Endpoints)
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/workspace", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto ws = git->getWorkspaceState();
            json filesArr = json::array();
            for (const auto& f : ws.files) {
                filesArr.push_back({
                    {"path",    f.path},
                    {"content", f.content},
                    {"status",  f.status}
                });
            }
            setCORSAndJSON(res, json{
                {"files",           filesArr},
                {"folders",         ws.folders},
                {"deletedFromHead", ws.deletedFromHead},
                {"currentBranch",   ws.currentBranch},
                {"headCommitId",    ws.headCommitId}
            });
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    svr.Post("/api/workspace/file", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body = json::parse(req.body);
            std::string path    = body.value("path", "");
            std::string content = body.value("content", "");
            if (path.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "path is required"}}, 400);
                return;
            }
            std::string norm = MiniGit::normalizePath(path);
            if (!git->saveWorkspaceFile(path, content) || norm.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Invalid file path"}}, 400);
                return;
            }
            std::string syncErr;
            if (!supabase.upsertWorkspaceEntry(repoId, norm, false, content, syncErr)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Saved locally but DB sync failed: " + syncErr}}, 500);
                return;
            }
            setCORSAndJSON(res, json{{"success", true}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    svr.Post("/api/workspace/folder", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body = json::parse(req.body);
            std::string path = body.value("path", "");
            if (path.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "path is required"}}, 400);
                return;
            }
            std::string norm = MiniGit::normalizePath(path);
            if (!git->createWorkspaceFolder(path) || norm.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Invalid folder path or already exists as file"}}, 400);
                return;
            }
            std::string syncErr;
            if (!supabase.upsertWorkspaceEntry(repoId, norm, true, "", syncErr)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Created locally but DB sync failed: " + syncErr}}, 500);
                return;
            }
            setCORSAndJSON(res, json{{"success", true}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    svr.Post("/api/workspace/delete", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body = json::parse(req.body);
            std::string path = body.value("path", "");
            bool isFolder    = body.value("isFolder", false);
            if (path.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "path is required"}}, 400);
                return;
            }
            std::string norm = MiniGit::normalizePath(path);
            if (!git->deleteWorkspaceEntry(path, isFolder) || norm.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Could not delete entry"}}, 404);
                return;
            }
            std::string syncErr;
            bool okSync = isFolder
                ? supabase.syncWorkspaceEntries(repoId, *git, syncErr)
                : supabase.deleteSingleWorkspaceFile(repoId, norm, syncErr);
            if (!okSync) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Deleted locally but DB sync failed: " + syncErr}}, 500);
                return;
            }
            setCORSAndJSON(res, json{{"success", true}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    svr.Post("/api/workspace/rename", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body = json::parse(req.body);
            std::string oldPath = body.value("oldPath", "");
            std::string newPath = body.value("newPath", "");
            if (oldPath.empty() || newPath.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "oldPath and newPath are required"}}, 400);
                return;
            }
            if (!git->renameWorkspaceEntry(oldPath, newPath)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Rename failed"}}, 400);
                return;
            }
            std::string syncErr;
            if (!supabase.syncWorkspaceEntries(repoId, *git, syncErr)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Renamed locally but DB sync failed: " + syncErr}}, 500);
                return;
            }
            setCORSAndJSON(res, json{{"success", true}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/history
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/history", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto commits = git->getAllCommits();

            json commitArr = json::array();
            for (const auto& c : commits) {
                commitArr.push_back(commitToJson(c));
            }

            for (auto& commitJson : commitArr) {
                std::string cid = commitJson["id"];
                const Commit* c = git->getCommit(cid);
                if (!c) { commitJson["changedFiles"] = commitJson["files"]; continue; }

                json changedArr = json::array();

                if (c->parentIds.empty()) {
                    changedArr = commitJson["files"];
                } else {
                    const Commit* parent = git->getCommit(c->parentIds[0]);
                    if (!parent) {
                        changedArr = commitJson["files"];
                    } else {
                        for (const auto& kv : c->fileSnapshots) {
                            bool isNew = !parent->fileSnapshots.count(kv.first);
                            bool isMod = !isNew &&
                                parent->fileSnapshots.at(kv.first) != kv.second;
                            if (isNew || isMod) changedArr.push_back(kv.first);
                        }
                        for (const auto& kv : parent->fileSnapshots) {
                            if (!c->fileSnapshots.count(kv.first))
                                changedArr.push_back("~" + kv.first);
                        }
                        if (c->parentIds.size() > 1) {
                            const Commit* p2 = git->getCommit(c->parentIds[1]);
                            if (p2) {
                                for (const auto& kv : c->fileSnapshots) {
                                    bool inP2 = p2->fileSnapshots.count(kv.first) &&
                                                p2->fileSnapshots.at(kv.first) == kv.second;
                                    bool already = false;
                                    for (const auto& f : changedArr)
                                        if (f == kv.first) { already = true; break; }
                                    if (!inP2 && !already) changedArr.push_back(kv.first);
                                }
                            }
                        }
                    }
                }
                commitJson["changedFiles"] = changedArr;
            }

            json edgeArr = json::array();
            for (const auto& c : commits) {
                for (const auto& pid : c.parentIds) {
                    json edge;
                    edge["from"] = c.id;
                    edge["to"]   = pid;
                    edgeArr.push_back(edge);
                }
            }

            json body;
            body["commits"]       = commitArr;
            body["edges"]         = edgeArr;
            body["currentBranch"] = git->getCurrentBranch();
            body["branches"]      = git->getBranchNames();
            body["tags"]          = git->getTags();
            body["branchHeads"]   = git->getBranchHeads();

            {
                auto bheads = git->getBranchHeads();
                std::string curHead;
                std::string curBranch = git->getCurrentBranch();
                if (bheads.count(curBranch)) curHead = bheads.at(curBranch);

                json ancestorArr = json::array();
                if (!curHead.empty()) {
                    std::unordered_set<std::string> seen;
                    std::queue<std::string> aq;
                    aq.push(curHead);
                    while (!aq.empty()) {
                        std::string c = aq.front(); aq.pop();
                        if (c.empty() || seen.count(c)) continue;
                        seen.insert(c);
                        ancestorArr.push_back(c);
                        const Commit* com = git->getCommit(c);
                        if (com) {
                            for (const auto& p : com->parentIds) aq.push(p);
                        }
                    }
                }
                body["currentBranchAncestors"] = ancestorArr;
            }

            setCORSAndJSON(res, body);
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/commit  (supports single-file or multi-file batch changes)
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/commit", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body = json::parse(req.body);
            std::string message = body.value("message", "");
            if (message.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "message is required"}}, 400);
                return;
            }

            std::string id;
            if (body.contains("changes") && body["changes"].is_array()) {
                std::vector<FileChange> changes;
                for (const auto& item : body["changes"]) {
                    FileChange fc;
                    fc.filename = item.value("filename", "");
                    fc.content  = item.value("content",  "");
                    fc.deleted  = item.value("deleted",  false);
                    if (!fc.filename.empty()) changes.push_back(std::move(fc));
                }
                if (changes.empty()) {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "at least one file change is required"}}, 400);
                    return;
                }
                id = git->commitBatch(changes, message);
            } else {
                std::string filename = body.value("filename", "");
                std::string content  = body.value("content",  "");
                if (filename.empty()) {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "filename and message are required"}}, 400);
                    return;
                }
                if (body.contains("deleted")) {
                    FileChange fc{ filename, content, body.value("deleted", false) };
                    id = git->commitBatch({ fc }, message);
                } else {
                    id = git->commit(filename, content, message);
                }
            }

            const Commit* c = git->getCommit(id);
            const auto& reflog = git->getReflog();
            if (c && !reflog.empty()) {
                std::string dbErr;
                if (!supabase.persistCommit(
                        repoId, *c, git->getCurrentBranch(),
                        git->getUndoStack(), git->getRedoStack(),
                        reflog.back(), *git, dbErr)) {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "Database save failed: " + dbErr}}, 500);
                    return;
                }
            }

            setCORSAndJSON(res, json{{"success", true}, {"commitId", id}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/branch
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/branch", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body   = json::parse(req.body);
            std::string action     = body.value("action",     "");
            std::string branchName = body.value("branchName", "");

            if (action.empty() || branchName.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "action and branchName are required"}}, 400);
                return;
            }

            if (action == "create") {
                bool ok = git->createBranch(branchName);
                if (ok) {
                    auto bheads = git->getBranchHeads();
                    std::string dbErr;
                    if (!git->getReflog().empty() &&
                        !supabase.persistBranchCreate(repoId, branchName, bheads[branchName], git->getReflog().back(), dbErr)) {
                        setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                        return;
                    }
                    setCORSAndJSON(res, json{{"success", true}, {"message", "Branch '" + branchName + "' created."}});
                } else {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "Branch '" + branchName + "' already exists."}});
                }
            } else if (action == "checkout") {
                bool ok = git->checkoutBranch(branchName);
                if (ok) {
                    std::string dbErr;
                    if (!git->getReflog().empty() &&
                        !supabase.persistBranchCheckout(repoId, branchName, git->getReflog().back(), *git, dbErr)) {
                        setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                        return;
                    }
                    setCORSAndJSON(res, json{{"success", true}, {"message", "Switched to branch '" + branchName + "'."}});
                } else {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "Branch '" + branchName + "' not found."}});
                }
            } else if (action == "merge") {
                std::string result = git->mergeBranch(branchName);
                bool ok = (result.rfind("ERROR", 0) != 0);
                const std::string prefix = "Merge successful. Commit: ";
                if (ok && result.rfind(prefix, 0) == 0) {
                    std::string mergeId = result.substr(prefix.size());
                    const Commit* mc = git->getCommit(mergeId);
                    if (mc && !git->getReflog().empty()) {
                        std::string dbErr;
                        if (!supabase.persistCommit(
                                repoId, *mc, git->getCurrentBranch(),
                                git->getUndoStack(), git->getRedoStack(),
                                git->getReflog().back(), *git, dbErr)) {
                            setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                            return;
                        }
                    }
                }
                setCORSAndJSON(res, json{{"success", ok}, {"message", result}});
            } else {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Unknown action: " + action}}, 400);
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/tag
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/tag", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body    = json::parse(req.body);
            std::string action   = body.value("action",   "");
            std::string tagName  = body.value("tagName",  "");
            std::string commitId = body.value("commitId", "");

            if (action == "create") {
                bool ok = git->createTag(tagName, commitId);
                if (ok) {
                    std::string dbErr;
                    if (!git->getReflog().empty() &&
                        !supabase.persistTagCreate(repoId, tagName, commitId, git->getReflog().back(), dbErr)) {
                        setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                        return;
                    }
                    setCORSAndJSON(res, json{{"success", true}, {"message", "Tag '" + tagName + "' created."}});
                } else {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "Tag already exists or commit not found."}});
                }
            } else if (action == "delete") {
                bool ok = git->deleteTag(tagName);
                if (ok) {
                    std::string dbErr;
                    if (!git->getReflog().empty() &&
                        !supabase.persistTagDelete(repoId, tagName, git->getReflog().back(), dbErr)) {
                        setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                        return;
                    }
                    setCORSAndJSON(res, json{{"success", true}, {"message", "Tag '" + tagName + "' deleted."}});
                } else {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "Tag '" + tagName + "' not found."}});
                }
            } else {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Unknown action"}}, 400);
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/diff?commitA=xxx&commitB=yyy[&filename=...]
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/diff", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            std::string commitA  = req.get_param_value("commitA");
            std::string commitB  = req.get_param_value("commitB");
            std::string filename = req.get_param_value("filename");

            if (commitA.empty() || commitB.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "commitA and commitB are required"}}, 400);
                return;
            }

            if (!filename.empty()) {
                auto diffLines = git->getDiff(commitA, commitB, filename);
                json lines = json::array();
                for (const auto& dl : diffLines) {
                    lines.push_back({{"content", dl.content}, {"type", dl.type}});
                }
                setCORSAndJSON(res, json{{"lines", lines}});
                return;
            }

            auto summaries = git->getCommitDiffSummary(commitA, commitB);
            json filesArr = json::array();
            int totalAdd = 0;
            int totalDel = 0;
            for (const auto& s : summaries) {
                totalAdd += s.additions;
                totalDel += s.deletions;
                filesArr.push_back({
                    {"filename",  s.filename},
                    {"status",    s.status},
                    {"additions", s.additions},
                    {"deletions", s.deletions}
                });
            }
            setCORSAndJSON(res, json{
                {"files",          filesArr},
                {"totalFiles",     static_cast<int>(summaries.size())},
                {"totalAdditions", totalAdd},
                {"totalDeletions", totalDel}
            });
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/reflog
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/reflog", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto entries = git->getReflog();
            json arr = json::array();
            for (const auto& e : entries) {
                arr.push_back({
                    {"action",    e.action},
                    {"commitId",  e.commitId},
                    {"timestamp", e.timestamp},
                    {"branch",    e.branch}
                });
            }
            std::reverse(arr.begin(), arr.end());
            setCORSAndJSON(res, json{{"entries", arr}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/restore
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/restore", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            auto body    = json::parse(req.body);
            std::string commitId = body.value("commitId", "");
            std::string filename = body.value("filename", "");

            if (commitId.empty() || filename.empty()) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "commitId and filename are required"}}, 400);
                return;
            }

            const Commit* c = git->getCommit(commitId);
            if (!c || !c->fileSnapshots.count(filename)) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Commit or file not found"}}, 404);
                return;
            }

            std::string content = git->restoreFile(commitId, filename);
            if (!git->getReflog().empty()) {
                std::string dbErr;
                supabase.persistReflogOnly(repoId, git->getReflog().back(), dbErr);
            }
            setCORSAndJSON(res, json{{"success", true}, {"content", content}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/undo  |  POST /api/redo
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/undo", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            bool ok = git->undoAction();
            if (ok) {
                auto bheads = git->getBranchHeads();
                std::string curBranch = git->getCurrentBranch();
                std::string dbErr;
                if (!git->getReflog().empty() &&
                    !supabase.persistUndoRedo(
                        repoId, curBranch, bheads[curBranch],
                        git->getUndoStack(), git->getRedoStack(),
                        git->getReflog().back(), *git, dbErr)) {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                    return;
                }
                setCORSAndJSON(res, json{{"success", true}, {"message", "Undo successful."}});
            } else {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Nothing to undo."}});
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    svr.Post("/api/redo", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            bool ok = git->redoAction();
            if (ok) {
                auto bheads = git->getBranchHeads();
                std::string curBranch = git->getCurrentBranch();
                std::string dbErr;
                if (!git->getReflog().empty() &&
                    !supabase.persistUndoRedo(
                        repoId, curBranch, bheads[curBranch],
                        git->getUndoStack(), git->getRedoStack(),
                        git->getReflog().back(), *git, dbErr)) {
                    setCORSAndJSON(res, json{{"success", false}, {"error", "DB save failed: " + dbErr}}, 500);
                    return;
                }
                setCORSAndJSON(res, json{{"success", true}, {"message", "Redo successful."}});
            } else {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Nothing to redo."}});
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/commit/:id — full commit with file content
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/commit/(.*)", [&](const httplib::Request& req, httplib::Response& res) {
        AuthUser user;
        if (!authenticate(req, res, user)) return;

        try {
            std::lock_guard<std::mutex> lock(engineMutex);
            std::string repoId;
            MiniGit* git = nullptr;
            if (!resolveRepoLocked(req, res, user, repoId, git)) return;

            std::string commitId = req.matches[1];
            const Commit* c = git->getCommit(commitId);
            if (!c) {
                setCORSAndJSON(res, json{{"success", false}, {"error", "Commit not found"}}, 404);
                return;
            }
            json j = commitToJson(*c);
            json snaps = json::object();
            for (const auto& kv : c->fileSnapshots) {
                snaps[kv.first] = kv.second;
            }
            j["fileSnapshots"] = snaps;
            setCORSAndJSON(res, j);
        } catch (const std::exception& e) {
            setCORSAndJSON(res, json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    std::cout << "[MiniGit Studio] Listening on http://localhost:8080" << std::endl;
    std::cout << "[MiniGit Studio] CORS enabled for all origins (development mode)" << std::endl;
    std::cout << "[MiniGit Studio] Workspace files -> ./workspace/<repoId>/" << std::endl;

    svr.listen("0.0.0.0", 8080);
    return 0;
}
