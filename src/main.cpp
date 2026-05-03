#define _WIN32_WINNT 0x0A00

// ── Single-header dependencies ───────────────────────────────────────────────
// Place httplib.h  → src/httplib.h   (https://github.com/yhirose/cpp-httplib)
// Place json.hpp   → src/json.hpp    (https://github.com/nlohmann/json)
#include "httplib.h"
#include "json.hpp"
#include "MiniGit.h"

#include <iostream>
#include <string>
#include <sstream>
#include <queue>
#include <unordered_set>

using json = nlohmann::json;

// ─────────────────────────────────────────────────────────────────────────────
//  CORS — injected by pre_routing_handler on EVERY request.
//  This is the correct approach for cpp-httplib; svr.Options(".*") is unreliable.
// ─────────────────────────────────────────────────────────────────────────────

static void addCORSHeaders(httplib::Response& res) {
    res.set_header("Access-Control-Allow-Origin",  "*");
    res.set_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE, PUT");
    res.set_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
    res.set_header("Access-Control-Max-Age",       "86400");
}

// Convenience: set JSON body + status.
// NOTE: CORS headers are already injected by set_pre_routing_handler on every
// response, so we must NOT call addCORSHeaders here — doing so would produce
// a doubled "*, *" value that browsers reject.
static void setCORSAndJSON(httplib::Response& res,
                            const json& body,
                            int status = 200) {
    res.set_content(body.dump(), "application/json");
    res.status = status;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Serialise a Commit to JSON
// ─────────────────────────────────────────────────────────────────────────────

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

// ─────────────────────────────────────────────────────────────────────────────
//  main
// ─────────────────────────────────────────────────────────────────────────────

int main() {
    MiniGit git;
    httplib::Server svr;

    std::cout << "[MiniGit Studio] Starting C++ HTTP server on port 8080...\n";

    // ── Pre-routing handler ──────────────────────────────────────────────────
    // Fires BEFORE route matching on every single request.
    // Returns Handled for OPTIONS (preflight) so the browser is satisfied.
    // Returns Unhandled for everything else so normal routes execute.
    svr.set_pre_routing_handler(
        [](const httplib::Request& req, httplib::Response& res)
        -> httplib::Server::HandlerResponse {
            // Inject CORS headers on every response
            res.set_header("Access-Control-Allow-Origin",  "*");
            res.set_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE, PUT");
            res.set_header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
            res.set_header("Access-Control-Max-Age",       "86400");

            // Handle OPTIONS preflight immediately — no route needed
            if (req.method == "OPTIONS") {
                res.status = 204;
                return httplib::Server::HandlerResponse::Handled;
            }
            return httplib::Server::HandlerResponse::Unhandled;
        }
    );

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/history
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/history", [&](const httplib::Request&, httplib::Response& res) {
        try {
            auto commits = git.getAllCommits();

            json commitArr = json::array();
            for (const auto& c : commits) {
                commitArr.push_back(commitToJson(c));
            }

            // ── Add changedFiles to each commit ──────────────────────────────
            // changedFiles = files that were ADDED or MODIFIED vs the parent.
            // This is what the graph should show per node (not the full snapshot).
            for (auto& commitJson : commitArr) {
                std::string cid = commitJson["id"];
                const Commit* c = git.getCommit(cid);
                if (!c) { commitJson["changedFiles"] = commitJson["files"]; continue; }

                json changedArr = json::array();

                if (c->parentIds.empty()) {
                    // Root commit — every file is new
                    changedArr = commitJson["files"];
                } else {
                    const Commit* parent = git.getCommit(c->parentIds[0]);
                    if (!parent) {
                        changedArr = commitJson["files"];
                    } else {
                        // Added or modified
                        for (const auto& kv : c->fileSnapshots) {
                            bool isNew = !parent->fileSnapshots.count(kv.first);
                            bool isMod = !isNew &&
                                parent->fileSnapshots.at(kv.first) != kv.second;
                            if (isNew || isMod) changedArr.push_back(kv.first);
                        }
                        // Deleted files
                        for (const auto& kv : parent->fileSnapshots) {
                            if (!c->fileSnapshots.count(kv.first))
                                changedArr.push_back("~" + kv.first);
                        }
                        // Merge commits with two parents: also check 2nd parent
                        if (c->parentIds.size() > 1) {
                            const Commit* p2 = git.getCommit(c->parentIds[1]);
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

            // Edge list: child → parent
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
            body["currentBranch"] = git.getCurrentBranch();
            body["branches"]      = git.getBranchNames();
            body["tags"]          = git.getTags();
            body["branchHeads"]   = git.getBranchHeads();

            // ── Ancestor chain of current branch HEAD ────────────────────────
            // After undo, the undone commit is no longer in this set even if
            // it remains reachable via merge history on another branch.
            // The frontend dims commits NOT in this set → clear undo visual.
            {
                auto bheads = git.getBranchHeads();
                std::string curHead;
                std::string curBranch = git.getCurrentBranch();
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
                        const Commit* com = git.getCommit(c);
                        if (com) {
                            for (const auto& p : com->parentIds) aq.push(p);
                        }
                    }
                }
                body["currentBranchAncestors"] = ancestorArr;
            }

            setCORSAndJSON(res, body);
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/commit
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/commit", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            auto body    = json::parse(req.body);
            std::string filename = body.value("filename", "");
            std::string content  = body.value("content",  "");
            std::string message  = body.value("message",  "");

            if (filename.empty() || message.empty()) {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "filename and message are required"}}, 400);
                return;
            }

            std::string id = git.commit(filename, content, message);
            setCORSAndJSON(res, json{{"success", true}, {"commitId", id}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/branch
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/branch", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            auto body   = json::parse(req.body);
            std::string action     = body.value("action",     "");
            std::string branchName = body.value("branchName", "");

            if (action.empty() || branchName.empty()) {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "action and branchName are required"}}, 400);
                return;
            }

            if (action == "create") {
                bool ok = git.createBranch(branchName);
                if (ok) {
                    setCORSAndJSON(res,
                        json{{"success", true},
                             {"message", "Branch '" + branchName + "' created."}});
                } else {
                    setCORSAndJSON(res,
                        json{{"success", false},
                             {"error", "Branch '" + branchName + "' already exists."}});
                }
            } else if (action == "checkout") {
                bool ok = git.checkoutBranch(branchName);
                if (ok) {
                    setCORSAndJSON(res,
                        json{{"success", true},
                             {"message", "Switched to branch '" + branchName + "'."}});
                } else {
                    setCORSAndJSON(res,
                        json{{"success", false},
                             {"error", "Branch '" + branchName + "' not found."}});
                }
            } else if (action == "merge") {
                std::string result = git.mergeBranch(branchName);
                bool ok = (result.rfind("ERROR", 0) != 0);
                setCORSAndJSON(res,
                    json{{"success", ok}, {"message", result}});
            } else {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "Unknown action: " + action}}, 400);
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/tag
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/tag", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            auto body    = json::parse(req.body);
            std::string action   = body.value("action",   "");
            std::string tagName  = body.value("tagName",  "");
            std::string commitId = body.value("commitId", "");

            if (action == "create") {
                bool ok = git.createTag(tagName, commitId);
                if (ok) {
                    setCORSAndJSON(res,
                        json{{"success", true},
                             {"message", "Tag '" + tagName + "' created."}});
                } else {
                    setCORSAndJSON(res,
                        json{{"success", false},
                             {"error", "Tag already exists or commit not found."}});
                }
            } else if (action == "delete") {
                bool ok = git.deleteTag(tagName);
                if (ok) {
                    setCORSAndJSON(res,
                        json{{"success", true},
                             {"message", "Tag '" + tagName + "' deleted."}});
                } else {
                    setCORSAndJSON(res,
                        json{{"success", false},
                             {"error", "Tag '" + tagName + "' not found."}});
                }
            } else {
                setCORSAndJSON(res,
                    json{{"success", false}, {"error", "Unknown action"}}, 400);
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/diff?commitA=xxx&commitB=yyy&filename=...
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/diff", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            std::string commitA  = req.get_param_value("commitA");
            std::string commitB  = req.get_param_value("commitB");
            std::string filename = req.get_param_value("filename");

            if (commitA.empty() || commitB.empty() || filename.empty()) {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "commitA, commitB and filename are required"}}, 400);
                return;
            }

            auto diffLines = git.getDiff(commitA, commitB, filename);
            json lines = json::array();
            for (const auto& dl : diffLines) {
                lines.push_back({{"content", dl.content}, {"type", dl.type}});
            }
            setCORSAndJSON(res, json{{"lines", lines}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/reflog
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/reflog", [&](const httplib::Request&, httplib::Response& res) {
        try {
            auto entries = git.getReflog();
            json arr = json::array();
            for (const auto& e : entries) {
                arr.push_back({
                    {"action",    e.action},
                    {"commitId",  e.commitId},
                    {"timestamp", e.timestamp},
                    {"branch",    e.branch}
                });
            }
            // Return newest first
            std::reverse(arr.begin(), arr.end());
            setCORSAndJSON(res, json{{"entries", arr}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/restore
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/restore", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            auto body    = json::parse(req.body);
            std::string commitId = body.value("commitId", "");
            std::string filename = body.value("filename", "");

            if (commitId.empty() || filename.empty()) {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "commitId and filename are required"}}, 400);
                return;
            }

            std::string content = git.restoreFile(commitId, filename);
            if (content.empty() && git.getCommit(commitId) == nullptr) {
                setCORSAndJSON(res,
                    json{{"success", false},
                         {"error", "Commit or file not found"}}, 404);
                return;
            }
            setCORSAndJSON(res,
                json{{"success", true}, {"content", content}});
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/undo
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/undo", [&](const httplib::Request&, httplib::Response& res) {
        try {
            bool ok = git.undoAction();
            if (ok) {
                setCORSAndJSON(res, json{{"success", true}, {"message", "Undo successful."}});
            } else {
                setCORSAndJSON(res,
                    json{{"success", false}, {"error", "Nothing to undo."}});
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  POST /api/redo
    // ════════════════════════════════════════════════════════════════════════
    svr.Post("/api/redo", [&](const httplib::Request&, httplib::Response& res) {
        try {
            bool ok = git.redoAction();
            if (ok) {
                setCORSAndJSON(res, json{{"success", true}, {"message", "Redo successful."}});
            } else {
                setCORSAndJSON(res,
                    json{{"success", false}, {"error", "Nothing to redo."}});
            }
        } catch (const std::exception& e) {
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ════════════════════════════════════════════════════════════════════════
    //  GET /api/commit/:id — full commit with file content
    // ════════════════════════════════════════════════════════════════════════
    svr.Get("/api/commit/(.*)", [&](const httplib::Request& req, httplib::Response& res) {
        try {
            std::string commitId = req.matches[1];
            const Commit* c = git.getCommit(commitId);
            if (!c) {
                setCORSAndJSON(res,
                    json{{"success", false}, {"error", "Commit not found"}}, 404);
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
            setCORSAndJSON(res,
                json{{"success", false}, {"error", std::string(e.what())}}, 500);
        }
    });

    // ─────────────────────────────────────────────────────────────────────────
    std::cout << "[MiniGit Studio] Listening on http://localhost:8080\n";
    std::cout << "[MiniGit Studio] CORS enabled for all origins (development mode)\n";
    std::cout << "[MiniGit Studio] Workspace files → ./workspace/\n";
    std::cout << "[MiniGit Studio] Press Ctrl+C to stop.\n\n";

    svr.listen("0.0.0.0", 8080);
    return 0;
}
