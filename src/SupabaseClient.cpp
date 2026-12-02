#define _WIN32_WINNT 0x0A00

#include "SupabaseClient.h"

#ifndef NOMINMAX
#define NOMINMAX
#endif
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#include <windows.h>
#include <winhttp.h>

#include <cctype>
#include <cstdlib>
#include <fstream>
#include <future>
#include <iomanip>
#include <iostream>
#include <sstream>

using json = nlohmann::json;

namespace {

std::wstring toWide(const std::string& s) {
    if (s.empty()) return L"";
    int len = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
    std::wstring w(len, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &w[0], len);
    return w;
}

std::string trim(const std::string& s) {
    auto start = s.find_first_not_of(" \t\r\n");
    if (start == std::string::npos) return "";
    auto end = s.find_last_not_of(" \t\r\n");
    std::string out = s.substr(start, end - start + 1);
    if (out.size() >= 2 &&
        ((out.front() == '"' && out.back() == '"') ||
         (out.front() == '\'' && out.back() == '\''))) {
        out = out.substr(1, out.size() - 2);
    }
    return out;
}

std::string extractErrorMessage(const std::string& body, int status) {
    try {
        auto j = json::parse(body);
        if (j.contains("message") && j["message"].is_string()) return j["message"];
        if (j.contains("msg") && j["msg"].is_string()) return j["msg"];
        if (j.contains("error_description") && j["error_description"].is_string()) return j["error_description"];
        if (j.contains("error") && j["error"].is_string()) return j["error"];
        if (j.contains("hint") && j["hint"].is_string()) return j["hint"];
    } catch (...) {}
    if (!body.empty()) return "HTTP " + std::to_string(status) + ": " + body;
    return "HTTP " + std::to_string(status);
}

} // namespace

SupabaseClient::SupabaseClient() {
    loadEnv();
    parseHost();
    if (!host.empty()) {
        HINTERNET sess = WinHttpOpen(
            L"MiniGit-CppBackend/1.0",
            WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
            WINHTTP_NO_PROXY_NAME,
            WINHTTP_NO_PROXY_BYPASS,
            0);
        if (sess) {
            WinHttpSetTimeouts(sess, 10000, 10000, 15000, 25000);
            HINTERNET conn = WinHttpConnect(sess, toWide(host).c_str(), port, 0);
            if (conn) {
                hSession = sess;
                hConnect = conn;
            } else {
                WinHttpCloseHandle(sess);
            }
        }
    }
}

SupabaseClient::~SupabaseClient() {
    if (hConnect) {
        WinHttpCloseHandle(static_cast<HINTERNET>(hConnect));
        hConnect = nullptr;
    }
    if (hSession) {
        WinHttpCloseHandle(static_cast<HINTERNET>(hSession));
        hSession = nullptr;
    }
}

void SupabaseClient::loadEnv() {
    auto loadFile = [&](const std::string& path) {
        std::ifstream in(path);
        if (!in.is_open()) return false;
        std::string line;
        while (std::getline(in, line)) {
            std::string t = trim(line);
            if (t.empty() || t[0] == '#') continue;
            auto eq = t.find('=');
            if (eq == std::string::npos) continue;
            std::string k = trim(t.substr(0, eq));
            std::string v = trim(t.substr(eq + 1));
            if (k == "SUPABASE_URL" && url.empty()) url = v;
            else if (k == "SUPABASE_PUBLISHABLE_KEY" && publishableKey.empty()) publishableKey = v;
            else if (k == "SUPABASE_SECRET_KEY" && secretKey.empty()) secretKey = v;
        }
        return true;
    };

    if (!loadFile(".env")) {
        loadFile("../.env");
    }

    if (url.empty()) {
        if (const char* v = std::getenv("SUPABASE_URL")) url = v;
    }
    if (publishableKey.empty()) {
        if (const char* v = std::getenv("SUPABASE_PUBLISHABLE_KEY")) publishableKey = v;
    }
    if (secretKey.empty()) {
        if (const char* v = std::getenv("SUPABASE_SECRET_KEY")) secretKey = v;
    }
}

void SupabaseClient::parseHost() {
    std::string s = url;
    auto pos = s.find("://");
    if (pos != std::string::npos) s = s.substr(pos + 3);
    auto slash = s.find('/');
    if (slash != std::string::npos) s = s.substr(0, slash);
    auto colon = s.find(':');
    if (colon != std::string::npos) {
        host = s.substr(0, colon);
        try {
            port = static_cast<unsigned short>(std::stoi(s.substr(colon + 1)));
        } catch (...) {
            port = 443;
        }
    } else {
        host = s;
        port = 443;
    }
}

bool SupabaseClient::isConfigured() const {
    return !host.empty() && !publishableKey.empty() && !secretKey.empty();
}

std::string SupabaseClient::urlEncode(const std::string& value) {
    std::ostringstream escaped;
    escaped.fill('0');
    escaped << std::hex;

    for (unsigned char c : value) {
        if (std::isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') {
            escaped << c;
        } else {
            escaped << std::uppercase;
            escaped << '%' << std::setw(2) << static_cast<int>(c);
            escaped << std::nouppercase;
        }
    }
    return escaped.str();
}

SupabaseClient::HttpResponse SupabaseClient::request(
    const std::string& method,
    const std::string& pathAndQuery,
    const std::string& body,
    bool useSecretKey,
    const std::string& bearerToken,
    const std::string& preferHeader) const {

    HttpResponse resp;
    if (host.empty()) {
        resp.error = "SUPABASE_URL is not configured";
        return resp;
    }

    HINTERNET connHandle = static_cast<HINTERNET>(hConnect);
    if (!connHandle) {
        resp.error = "WinHTTP connection is not initialized";
        return resp;
    }

    HINTERNET hRequest = WinHttpOpenRequest(
        connHandle,
        toWide(method).c_str(),
        toWide(pathAndQuery).c_str(),
        nullptr,
        WINHTTP_NO_REFERER,
        WINHTTP_DEFAULT_ACCEPT_TYPES,
        WINHTTP_FLAG_SECURE);

    if (!hRequest) {
        resp.error = "WinHttpOpenRequest failed";
        return resp;
    }

    std::ostringstream hdrs;
    hdrs << "Accept: application/json\r\n";
    if (!body.empty()) {
        hdrs << "Content-Type: application/json\r\n";
    }
    if (useSecretKey) {
        // Supabase sb_secret_ keys must ONLY be sent in apikey (not Authorization: Bearer)
        hdrs << "apikey: " << secretKey << "\r\n";
    } else {
        hdrs << "apikey: " << publishableKey << "\r\n";
        if (!bearerToken.empty()) {
            hdrs << "Authorization: Bearer " << bearerToken << "\r\n";
        }
    }
    if (!preferHeader.empty()) {
        hdrs << "Prefer: " << preferHeader << "\r\n";
    }

    std::wstring wHeaders = toWide(hdrs.str());
    LPVOID bodyPtr = body.empty() ? WINHTTP_NO_REQUEST_DATA : const_cast<char*>(body.data());
    DWORD bodyLen = static_cast<DWORD>(body.size());

    BOOL ok = WinHttpSendRequest(
        hRequest,
        wHeaders.c_str(),
        static_cast<DWORD>(wHeaders.size()),
        bodyPtr,
        bodyLen,
        bodyLen,
        0);

    if (ok) {
        ok = WinHttpReceiveResponse(hRequest, nullptr);
    }

    if (!ok) {
        DWORD err = GetLastError();
        WinHttpCloseHandle(hRequest);
        resp.error = "WinHTTP request failed (error " + std::to_string(err) + ")";
        return resp;
    }

    DWORD statusCode = 0;
    DWORD statusSize = sizeof(statusCode);
    WinHttpQueryHeaders(
        hRequest,
        WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_HEADER_NAME_BY_INDEX,
        &statusCode,
        &statusSize,
        WINHTTP_NO_HEADER_INDEX);
    resp.status = static_cast<int>(statusCode);

    DWORD dwSize = 0;
    do {
        dwSize = 0;
        if (!WinHttpQueryDataAvailable(hRequest, &dwSize)) break;
        if (dwSize == 0) break;

        std::string chunk(dwSize, '\0');
        DWORD dwDownloaded = 0;
        if (WinHttpReadData(hRequest, &chunk[0], dwSize, &dwDownloaded)) {
            chunk.resize(dwDownloaded);
            resp.body += chunk;
        } else {
            break;
        }
    } while (dwSize > 0);

    WinHttpCloseHandle(hRequest);
    return resp;
}

bool SupabaseClient::ensureProfile(const AuthUser& user, std::string& outError) {
    // Check if profile already exists
    auto r = request(
        "GET",
        "/rest/v1/profiles?id=eq." + urlEncode(user.id) + "&select=id,username,created_at",
        "",
        true);
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }

    auto arr = json::parse(r.body);
    if (arr.is_array() && !arr.empty()) {
        return true;
    }

    // Fallback: create profile if trigger hasn't created it
    std::string uname = user.username;
    if (uname.empty()) {
        auto at = user.email.find('@');
        uname = (at != std::string::npos) ? user.email.substr(0, at) : "user";
    }

    json profBody = {
        {"id", user.id},
        {"username", uname},
        {"email", user.email}
    };
    auto pr = request(
        "POST",
        "/rest/v1/profiles",
        profBody.dump(),
        true,
        "",
        "resolution=ignore-duplicates,return=representation");

    if (pr.status < 200 || pr.status >= 300) {
        // Retry with unique suffix on username collision
        profBody["username"] = uname + "_" + user.id.substr(0, 5);
        pr = request(
            "POST",
            "/rest/v1/profiles",
            profBody.dump(),
            true,
            "",
            "resolution=ignore-duplicates,return=representation");
        if (pr.status < 200 || pr.status >= 300) {
            outError = extractErrorMessage(pr.body, pr.status);
            return false;
        }
    }

    return true;
}

bool SupabaseClient::verifyUser(const std::string& accessToken,
                                AuthUser& outUser,
                                std::string& outError) {
    if (accessToken.empty()) {
        outError = "Missing access token";
        return false;
    }

    auto now = std::chrono::steady_clock::now();
    {
        std::lock_guard<std::mutex> lock(cacheMutex);
        auto it = authCache.find(accessToken);
        if (it != authCache.end() && it->second.expiresAt > now) {
            outUser = it->second.user;
            return true;
        }
    }

    auto r = request("GET", "/auth/v1/user", "", false, accessToken);
    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }

    try {
        auto j = json::parse(r.body);
        outUser.id = j.value("id", "");
        outUser.email = j.value("email", "");
        if (j.contains("user_metadata") && j["user_metadata"].is_object()) {
            outUser.username = j["user_metadata"].value("username", "");
        }
        if (outUser.id.empty()) {
            outError = "Invalid user payload from Supabase Auth";
            return false;
        }
    } catch (const std::exception& e) {
        outError = std::string("Failed to parse auth user: ") + e.what();
        return false;
    }

    bool profileKnown = false;
    {
        std::lock_guard<std::mutex> lock(cacheMutex);
        auto pit = ensuredProfiles.find(outUser.id);
        if (pit != ensuredProfiles.end()) {
            outUser.username  = pit->second.username;
            outUser.createdAt = pit->second.createdAt;
            profileKnown = true;
        }
    }

    if (!profileKnown) {
        std::string profErr;
        if (!ensureProfile(outUser, profErr)) {
            outError = profErr;
            return false;
        }

        auto pr = request(
            "GET",
            "/rest/v1/profiles?id=eq." + urlEncode(outUser.id) + "&select=username,created_at",
            "",
            true);
        if (pr.status >= 200 && pr.status < 300) {
            try {
                auto parr = json::parse(pr.body);
                if (parr.is_array() && !parr.empty()) {
                    outUser.username  = parr[0].value("username", outUser.username);
                    outUser.createdAt = parr[0].value("created_at", "");
                }
            } catch (...) {}
        }

        std::lock_guard<std::mutex> lock(cacheMutex);
        ensuredProfiles[outUser.id] = outUser;
    }

    {
        std::lock_guard<std::mutex> lock(cacheMutex);
        authCache[accessToken] = CachedAuth{
            outUser,
            now + std::chrono::seconds(300)
        };
    }
    return true;
}

bool SupabaseClient::adminCreateUser(const std::string& email,
                                     const std::string& password,
                                     const std::string& username,
                                     AuthUser& outUser,
                                     std::string& outError) {
    json payload = {
        {"email", email},
        {"password", password},
        {"email_confirm", true},
        {"user_metadata", {{"username", username}}}
    };

    auto r = request("POST", "/auth/v1/admin/users", payload.dump(), true);
    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }

    try {
        auto j = json::parse(r.body);
        outUser.id       = j.value("id", "");
        outUser.email    = j.value("email", email);
        outUser.username = username;
        if (outUser.id.empty()) {
            outError = "User creation succeeded but returned no user ID";
            return false;
        }
    } catch (const std::exception& e) {
        outError = std::string("Failed to parse created user: ") + e.what();
        return false;
    }

    // Ensure profile exists (ignore error if schema not applied yet)
    std::string profErr;
    ensureProfile(outUser, profErr);
    return true;
}

bool SupabaseClient::listRepos(const std::string& userId,
                               std::vector<RepoInfo>& outRepos,
                               std::string& outError) {
    outRepos.clear();
    auto r = request(
        "GET",
        "/rest/v1/repositories?owner_id=eq." + urlEncode(userId) +
            "&order=created_at.asc&select=id,name,description,current_branch,created_at",
        "",
        true);

    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }

    try {
        auto arr = json::parse(r.body);
        for (const auto& item : arr) {
            RepoInfo ri;
            ri.id            = item.value("id", "");
            ri.name          = item.value("name", "");
            ri.description   = item.value("description", "");
            ri.currentBranch = item.value("current_branch", "main");
            ri.createdAt     = item.value("created_at", "");
            outRepos.push_back(std::move(ri));
        }
        return true;
    } catch (const std::exception& e) {
        outError = e.what();
        return false;
    }
}

bool SupabaseClient::createRepo(const std::string& userId,
                                const std::string& name,
                                const std::string& description,
                                RepoInfo& outRepo,
                                std::string& outError) {
    json payload = {
        {"owner_id", userId},
        {"name", name},
        {"description", description},
        {"current_branch", "main"}
    };

    auto r = request(
        "POST",
        "/rest/v1/repositories",
        payload.dump(),
        true,
        "",
        "return=representation");

    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }

    try {
        auto arr = json::parse(r.body);
        if (!arr.is_array() || arr.empty()) {
            outError = "Repository creation returned empty response";
            return false;
        }
        const auto& item = arr[0];
        outRepo.id            = item.value("id", "");
        outRepo.name          = item.value("name", "");
        outRepo.description   = item.value("description", "");
        outRepo.currentBranch = item.value("current_branch", "main");
        outRepo.createdAt     = item.value("created_at", "");
    } catch (const std::exception& e) {
        outError = e.what();
        return false;
    }

    // Initialize default "main" branch + repo_stacks
    json brPayload = {
        {"repo_id", outRepo.id},
        {"name", "main"},
        {"head_commit_id", ""}
    };
    auto br = request("POST", "/rest/v1/branches", brPayload.dump(), true, "", "return=minimal");
    if (br.status < 200 || br.status >= 300) {
        outError = extractErrorMessage(br.body, br.status);
        return false;
    }

    json stPayload = {
        {"repo_id", outRepo.id},
        {"undo_stack", json::array()},
        {"redo_stack", json::array()}
    };
    auto sr = request("POST", "/rest/v1/repo_stacks", stPayload.dump(), true, "", "return=minimal");
    if (sr.status < 200 || sr.status >= 300) {
        outError = extractErrorMessage(sr.body, sr.status);
        return false;
    }

    return true;
}

bool SupabaseClient::deleteRepo(const std::string& userId,
                                const std::string& repoId,
                                std::string& outError) {
    auto r = request(
        "DELETE",
        "/rest/v1/repositories?id=eq." + urlEncode(repoId) +
            "&owner_id=eq." + urlEncode(userId),
        "",
        true,
        "",
        "return=representation");

    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }
    try {
        auto arr = json::parse(r.body);
        if (arr.is_array() && arr.empty()) {
            outError = "Repository not found";
            return false;
        }
    } catch (...) {}
    return true;
}

bool SupabaseClient::verifyRepoOwner(const std::string& userId,
                                     const std::string& repoId,
                                     std::string& outCurrentBranch,
                                     std::string& outError) {
    auto r = request(
        "GET",
        "/rest/v1/repositories?id=eq." + urlEncode(repoId) +
            "&owner_id=eq." + urlEncode(userId) +
            "&select=id,current_branch",
        "",
        true);

    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }
    try {
        auto arr = json::parse(r.body);
        if (!arr.is_array() || arr.empty()) {
            outError = "Repository not found or access denied";
            return false;
        }
        outCurrentBranch = arr[0].value("current_branch", "main");
        return true;
    } catch (const std::exception& e) {
        outError = e.what();
        return false;
    }
}

bool SupabaseClient::loadRepoIntoMiniGit(const std::string& repoId,
                                         const std::string& currentBranch,
                                         MiniGit& git,
                                         std::string& outError) {
    std::string rq = "repo_id=eq." + urlEncode(repoId);

    auto fCommits  = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/commits?" + rq + "&order=seq.asc&select=id,message,timestamp,branch,seq", "", true); });
    auto fParents  = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/commit_parents?" + rq + "&order=parent_order.asc&select=commit_id,parent_id", "", true); });
    auto fFiles    = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/commit_files?" + rq + "&select=commit_id,file_path,content", "", true); });
    auto fBranches = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/branches?" + rq + "&select=name,head_commit_id", "", true); });
    auto fTags     = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/tags?" + rq + "&select=name,commit_id", "", true); });
    auto fReflog   = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/reflog_entries?" + rq + "&order=id.asc&select=action,commit_id,timestamp,branch", "", true); });
    auto fStacks   = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/repo_stacks?" + rq + "&select=undo_stack,redo_stack", "", true); });
    auto fWs       = std::async(std::launch::async, [&] { return request("GET", "/rest/v1/workspace_entries?" + rq + "&select=path,is_folder,content", "", true); });

    auto rCommits  = fCommits.get();
    auto rParents  = fParents.get();
    auto rFiles    = fFiles.get();
    auto rBranches = fBranches.get();
    auto rTags     = fTags.get();
    auto rReflog   = fReflog.get();
    auto rStacks   = fStacks.get();
    auto rWs       = fWs.get();

    for (const auto* resp : { &rCommits, &rParents, &rFiles, &rBranches, &rTags, &rReflog, &rStacks, &rWs }) {
        if (resp->status < 200 || resp->status >= 300) {
            outError = resp->error.empty() ? extractErrorMessage(resp->body, resp->status) : resp->error;
            return false;
        }
    }

    try {
        std::unordered_map<std::string, Commit> byId;
        std::vector<std::string> order;
        for (const auto& item : json::parse(rCommits.body)) {
            Commit c;
            c.id        = item.value("id", "");
            c.message   = item.value("message", "");
            c.timestamp = item.value("timestamp", "");
            c.branch    = item.value("branch", "");
            c.seq       = item.value("seq", static_cast<uint64_t>(0));
            if (!c.id.empty()) {
                byId[c.id] = std::move(c);
                order.push_back(item.value("id", ""));
            }
        }

        for (const auto& item : json::parse(rParents.body)) {
            std::string cid = item.value("commit_id", "");
            std::string pid = item.value("parent_id", "");
            if (byId.count(cid) && !pid.empty()) {
                byId[cid].parentIds.push_back(pid);
            }
        }

        for (const auto& item : json::parse(rFiles.body)) {
            std::string cid = item.value("commit_id", "");
            std::string fp  = item.value("file_path", "");
            std::string ct  = item.value("content", "");
            if (byId.count(cid) && !fp.empty()) {
                byId[cid].fileSnapshots[fp] = ct;
            }
        }

        std::vector<Commit> commits;
        commits.reserve(order.size());
        for (const auto& cid : order) {
            commits.push_back(std::move(byId[cid]));
        }

        std::unordered_map<std::string, std::string> branchMap;
        for (const auto& item : json::parse(rBranches.body)) {
            std::string name = item.value("name", "");
            std::string hid  = item.value("head_commit_id", "");
            if (!name.empty()) branchMap[name] = hid;
        }

        std::unordered_map<std::string, std::string> tagMap;
        for (const auto& item : json::parse(rTags.body)) {
            std::string name = item.value("name", "");
            std::string cid  = item.value("commit_id", "");
            if (!name.empty() && !cid.empty()) tagMap[name] = cid;
        }

        std::vector<ReflogEntry> reflogEntries;
        for (const auto& item : json::parse(rReflog.body)) {
            ReflogEntry e;
            e.action    = item.value("action", "");
            e.commitId  = item.value("commit_id", "");
            e.timestamp = item.value("timestamp", "");
            e.branch    = item.value("branch", "");
            reflogEntries.push_back(std::move(e));
        }

        std::vector<std::string> undoList;
        std::vector<std::string> redoList;
        auto stacksArr = json::parse(rStacks.body);
        if (stacksArr.is_array() && !stacksArr.empty()) {
            const auto& st = stacksArr[0];
            if (st.contains("undo_stack") && st["undo_stack"].is_array()) {
                for (const auto& x : st["undo_stack"]) undoList.push_back(x.get<std::string>());
            }
            if (st.contains("redo_stack") && st["redo_stack"].is_array()) {
                for (const auto& x : st["redo_stack"]) redoList.push_back(x.get<std::string>());
            }
        }

        std::vector<MiniGit::PersistedWorkspaceEntry> wsEntries;
        for (const auto& item : json::parse(rWs.body)) {
            MiniGit::PersistedWorkspaceEntry e;
            e.path     = item.value("path", "");
            e.isFolder = item.value("is_folder", false);
            e.content  = item.value("content", "");
            if (!e.path.empty()) wsEntries.push_back(std::move(e));
        }

        git.loadFromState(commits, branchMap, currentBranch, tagMap, reflogEntries, undoList, redoList, wsEntries);
        return true;
    } catch (const std::exception& e) {
        outError = e.what();
        return false;
    }
}

bool SupabaseClient::persistCommit(const std::string& repoId,
                                   const Commit& commit,
                                   const std::string& branchName,
                                   const std::vector<std::string>& undoStack,
                                   const std::vector<std::string>& redoStack,
                                   const ReflogEntry& reflogEntry,
                                   const MiniGit& git,
                                   std::string& outError) {
    // 1. Insert commit
    json cRow = {
        {"repo_id", repoId},
        {"id", commit.id},
        {"message", commit.message},
        {"timestamp", commit.timestamp},
        {"branch", commit.branch}
    };
    auto r1 = request("POST", "/rest/v1/commits", cRow.dump(), true, "", "return=minimal");
    if (r1.status < 200 || r1.status >= 300) {
        outError = extractErrorMessage(r1.body, r1.status);
        return false;
    }

    // 2-6. Run dependent inserts/updates in parallel after commit row exists
    auto fParents = std::async(std::launch::async, [&]() -> HttpResponse {
        if (commit.parentIds.empty()) return HttpResponse{200, "", ""};
        json pRows = json::array();
        for (std::size_t i = 0; i < commit.parentIds.size(); ++i) {
            pRows.push_back({
                {"repo_id", repoId},
                {"commit_id", commit.id},
                {"parent_id", commit.parentIds[i]},
                {"parent_order", static_cast<int>(i)}
            });
        }
        return request("POST", "/rest/v1/commit_parents", pRows.dump(), true, "", "return=minimal");
    });

    auto fFiles = std::async(std::launch::async, [&]() -> HttpResponse {
        if (commit.fileSnapshots.empty()) return HttpResponse{200, "", ""};
        json fRows = json::array();
        for (const auto& kv : commit.fileSnapshots) {
            fRows.push_back({
                {"repo_id", repoId},
                {"commit_id", commit.id},
                {"file_path", kv.first},
                {"content", kv.second}
            });
        }
        return request("POST", "/rest/v1/commit_files", fRows.dump(), true, "", "return=minimal");
    });

    auto fBranch = std::async(std::launch::async, [&]() -> HttpResponse {
        json bPatch = { {"head_commit_id", commit.id} };
        return request(
            "PATCH",
            "/rest/v1/branches?repo_id=eq." + urlEncode(repoId) + "&name=eq." + urlEncode(branchName),
            bPatch.dump(),
            true,
            "",
            "return=minimal");
    });

    auto fStacks = std::async(std::launch::async, [&]() -> HttpResponse {
        json stRow = {
            {"repo_id", repoId},
            {"undo_stack", undoStack},
            {"redo_stack", redoStack}
        };
        return request(
            "POST",
            "/rest/v1/repo_stacks",
            stRow.dump(),
            true,
            "",
            "resolution=merge-duplicates,return=minimal");
    });

    auto fReflog = std::async(std::launch::async, [&]() -> HttpResponse {
        json row = {
            {"repo_id", repoId},
            {"action", reflogEntry.action},
            {"commit_id", reflogEntry.commitId},
            {"timestamp", reflogEntry.timestamp},
            {"branch", reflogEntry.branch}
        };
        return request("POST", "/rest/v1/reflog_entries", row.dump(), true, "", "return=minimal");
    });

    auto r2 = fParents.get();
    auto r3 = fFiles.get();
    auto r4 = fBranch.get();
    auto r5 = fStacks.get();
    auto r6 = fReflog.get();

    for (const auto* resp : { &r2, &r3, &r4, &r5, &r6 }) {
        if (resp->status < 200 || resp->status >= 300) {
            outError = resp->error.empty() ? extractErrorMessage(resp->body, resp->status) : resp->error;
            return false;
        }
    }

    return syncWorkspaceEntries(repoId, git, outError);
}

bool SupabaseClient::persistBranchCreate(const std::string& repoId,
                                         const std::string& branchName,
                                         const std::string& headCommitId,
                                         const ReflogEntry& reflogEntry,
                                         std::string& outError) {
    json row = {
        {"repo_id", repoId},
        {"name", branchName},
        {"head_commit_id", headCommitId}
    };
    auto r = request("POST", "/rest/v1/branches", row.dump(), true, "", "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }
    return persistReflogOnly(repoId, reflogEntry, outError);
}

bool SupabaseClient::persistBranchCheckout(const std::string& repoId,
                                           const std::string& branchName,
                                           const ReflogEntry& reflogEntry,
                                           const MiniGit& git,
                                           std::string& outError) {
    json patch = { {"current_branch", branchName} };
    auto r = request(
        "PATCH",
        "/rest/v1/repositories?id=eq." + urlEncode(repoId),
        patch.dump(),
        true,
        "",
        "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }
    if (!persistReflogOnly(repoId, reflogEntry, outError)) return false;
    return syncWorkspaceEntries(repoId, git, outError);
}

bool SupabaseClient::persistTagCreate(const std::string& repoId,
                                      const std::string& tagName,
                                      const std::string& commitId,
                                      const ReflogEntry& reflogEntry,
                                      std::string& outError) {
    json row = {
        {"repo_id", repoId},
        {"name", tagName},
        {"commit_id", commitId}
    };
    auto r = request("POST", "/rest/v1/tags", row.dump(), true, "", "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }
    return persistReflogOnly(repoId, reflogEntry, outError);
}

bool SupabaseClient::persistTagDelete(const std::string& repoId,
                                      const std::string& tagName,
                                      const ReflogEntry& reflogEntry,
                                      std::string& outError) {
    auto r = request(
        "DELETE",
        "/rest/v1/tags?repo_id=eq." + urlEncode(repoId) + "&name=eq." + urlEncode(tagName),
        "",
        true,
        "",
        "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }
    return persistReflogOnly(repoId, reflogEntry, outError);
}

bool SupabaseClient::persistUndoRedo(const std::string& repoId,
                                     const std::string& branchName,
                                     const std::string& headCommitId,
                                     const std::vector<std::string>& undoStack,
                                     const std::vector<std::string>& redoStack,
                                     const ReflogEntry& reflogEntry,
                                     const MiniGit& git,
                                     std::string& outError) {
    json bPatch = { {"head_commit_id", headCommitId} };
    auto r1 = request(
        "PATCH",
        "/rest/v1/branches?repo_id=eq." + urlEncode(repoId) + "&name=eq." + urlEncode(branchName),
        bPatch.dump(),
        true,
        "",
        "return=minimal");
    if (r1.status < 200 || r1.status >= 300) {
        outError = extractErrorMessage(r1.body, r1.status);
        return false;
    }

    json stRow = {
        {"repo_id", repoId},
        {"undo_stack", undoStack},
        {"redo_stack", redoStack}
    };
    auto r2 = request(
        "POST",
        "/rest/v1/repo_stacks",
        stRow.dump(),
        true,
        "",
        "resolution=merge-duplicates,return=minimal");
    if (r2.status < 200 || r2.status >= 300) {
        outError = extractErrorMessage(r2.body, r2.status);
        return false;
    }

    if (!persistReflogOnly(repoId, reflogEntry, outError)) return false;
    return syncWorkspaceEntries(repoId, git, outError);
}

bool SupabaseClient::persistReflogOnly(const std::string& repoId,
                                       const ReflogEntry& reflogEntry,
                                       std::string& outError) {
    json row = {
        {"repo_id", repoId},
        {"action", reflogEntry.action},
        {"commit_id", reflogEntry.commitId},
        {"timestamp", reflogEntry.timestamp},
        {"branch", reflogEntry.branch}
    };
    auto r = request("POST", "/rest/v1/reflog_entries", row.dump(), true, "", "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = extractErrorMessage(r.body, r.status);
        return false;
    }
    return true;
}

bool SupabaseClient::syncWorkspaceEntries(const std::string& repoId,
                                          const MiniGit& git,
                                          std::string& outError) {
    auto ws = git.getWorkspaceState();
    auto del = request(
        "DELETE",
        "/rest/v1/workspace_entries?repo_id=eq." + urlEncode(repoId),
        "",
        true,
        "",
        "return=minimal");
    if (del.status < 200 || del.status >= 300) {
        outError = extractErrorMessage(del.body, del.status);
        return false;
    }

    json rows = json::array();
    for (const auto& folder : ws.folders) {
        rows.push_back({
            {"repo_id", repoId},
            {"path", folder},
            {"is_folder", true},
            {"content", ""}
        });
    }
    for (const auto& file : ws.files) {
        rows.push_back({
            {"repo_id", repoId},
            {"path", file.path},
            {"is_folder", false},
            {"content", file.content}
        });
    }

    if (rows.empty()) return true;

    auto ins = request(
        "POST",
        "/rest/v1/workspace_entries",
        rows.dump(),
        true,
        "",
        "return=minimal");
    if (ins.status < 200 || ins.status >= 300) {
        outError = extractErrorMessage(ins.body, ins.status);
        return false;
    }
    return true;
}

bool SupabaseClient::upsertWorkspaceEntry(const std::string& repoId,
                                          const std::string& path,
                                          bool isFolder,
                                          const std::string& content,
                                          std::string& outError) {
    json row = {
        {"repo_id", repoId},
        {"path", path},
        {"is_folder", isFolder},
        {"content", content}
    };
    auto r = request(
        "POST",
        "/rest/v1/workspace_entries",
        row.dump(),
        true,
        "",
        "resolution=merge-duplicates,return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }
    return true;
}

bool SupabaseClient::deleteSingleWorkspaceFile(const std::string& repoId,
                                               const std::string& path,
                                               std::string& outError) {
    auto r = request(
        "DELETE",
        "/rest/v1/workspace_entries?repo_id=eq." + urlEncode(repoId) +
            "&path=eq." + urlEncode(path),
        "",
        true,
        "",
        "return=minimal");
    if (r.status < 200 || r.status >= 300) {
        outError = r.error.empty() ? extractErrorMessage(r.body, r.status) : r.error;
        return false;
    }
    return true;
}
