#include <iostream>
#include <vector>
#include <string>
#include <chrono>
#include <unordered_map>
#include <cctype>
#include <cstdlib>
#include <filesystem>

extern "C" {
    #include "index.h"
}
#include "tokenizer.h"
#include "query_parser.h"
#include "ranker.h"

using namespace std;
using namespace std::chrono;
namespace fs = std::filesystem;

static unordered_map<int, string> doc_id_to_path;
static InvertedIndex *global_index = nullptr;

string to_lower_str(string s) {
    for (auto &c : s) c = static_cast<char>(tolower(static_cast<unsigned char>(c)));
    return s;
}

string to_upper_str(string s) {
    for (auto &c : s) c = static_cast<char>(toupper(static_cast<unsigned char>(c)));
    return s;
}

// Escape backslashes and quotes for valid JSON strings
string json_escape(const string &s) {
    string out;
    for (char c : s) {
        if (c == '\\') out += "\\\\";
        else if (c == '"') out += "\\\"";
        else out += c;
    }
    return out;
}

void open_file_in_editor(const string &filepath) {
    string abs_path = fs::absolute(filepath).string();
    cout << "[Opening] " << abs_path << " ...\n";
    string vscode_cmd = "code \"" + abs_path + "\" 2>nul";
    if (system(vscode_cmd.c_str()) != 0) {
        #ifdef _WIN32
            system(("start \"\" \"" + abs_path + "\"").c_str());
        #else
            system(("xdg-open \"" + abs_path + "\" &").c_str());
        #endif
    }
}

void print_clickable_link(const string &filepath) {
    string abs_path = fs::absolute(filepath).string();
    string uri_path = abs_path;
    for (char &c : uri_path) if (c == '\\') c = '/';
    cout << "\033]8;;file:///" << uri_path << "\033\\" << abs_path << "\033]8;;\033\\";
}

bool index_codebase(const string &folder_path, bool json_mode) {
    if (!fs::exists(folder_path) || !fs::is_directory(folder_path)) {
        if (json_mode) cout << "{\"error\": \"Directory does not exist\"}\n";
        else cerr << "[Error] Directory does not exist: " << folder_path << "\n";
        return false;
    }

    if (!json_mode) {
        cout << "\n[1/2] Scanning & Indexing Codebase: " << fs::absolute(folder_path).string() << "\n";
        cout << "--------------------------------------------------------------------\n";
    }

    global_index = create_inverted_index();
    auto start = high_resolution_clock::now();
    vector<DocumentInfo> docs = scan_directory(folder_path);

    long long total_tokens = 0;
    for (const auto &doc : docs) {
        doc_id_to_path[doc.doc_id] = doc.filepath;
        vector<string> tokens = tokenize_source_file(doc.filepath);
        total_tokens += tokens.size();

        for (const auto &token : tokens) {
            insert_token(global_index, to_lower_str(token).c_str(), doc.doc_id);
        }
    }

    auto end = high_resolution_clock::now();
    double time_ms = duration<double, milli>(end - start).count();

    if (!json_mode) {
        cout << "Total Files Indexed  : " << docs.size() << "\n";
        cout << "Total Tokens Stored  : " << total_tokens << "\n";
        cout << "Indexing Latency     : " << time_ms << " ms\n";
        cout << "--------------------------------------------------------------------\n\n";
    }
    return true;
}

void execute_search(const string &raw_query, bool json_mode) {
    auto start = high_resolution_clock::now();
    vector<string> query_tokens = tokenize_query(raw_query);

    if (query_tokens.empty()) {
        if (json_mode) cout << "{\"error\": \"Empty query\"}\n";
        return;
    }

    PostingNode *final_postings = nullptr;
    bool is_allocated_result = false;

    if (query_tokens.size() == 1) {
        final_postings = get_postings(global_index, to_lower_str(query_tokens[0]).c_str());
    } 
    else if (query_tokens.size() >= 3) {
        string term1 = to_lower_str(query_tokens[0]);
        string op    = to_upper_str(query_tokens[1]);
        string term2 = to_lower_str(query_tokens[2]);

        PostingNode *p1 = get_postings(global_index, term1.c_str());
        PostingNode *p2 = get_postings(global_index, term2.c_str());

        if (op == "AND") { final_postings = intersect_and(p1, p2); is_allocated_result = true; }
        else if (op == "OR") { final_postings = union_or(p1, p2); is_allocated_result = true; }
        else if (op == "NOT") { final_postings = difference_not(p1, p2); is_allocated_result = true; }
        else {
            if (json_mode) cout << "{\"error\": \"Unknown operator. Use AND, OR, or NOT\"}\n";
            else cout << "[Error] Unknown operator: " << op << "\n";
            return;
        }
    } 
    else {
        if (json_mode) cout << "{\"error\": \"Invalid query format. Use <word> or <word1 AND|OR|NOT word2>\"}\n";
        else cout << "[Error] Invalid query format.\n";
        return;
    }

    int total_corpus_docs = static_cast<int>(doc_id_to_path.size());
    int match_count = 0;
    PostingNode *temp = final_postings;
    while (temp) { match_count++; temp = temp->next; }

    vector<SearchResult> top_k;
    if (final_postings) {
        vector<SearchResult> scored = compute_tfidf_scores(final_postings, match_count, total_corpus_docs);
        top_k = get_top_k_results(scored, 10); // Top 10 for web UI
    }

    auto end = high_resolution_clock::now();
    double latency_ms = duration<double, milli>(end - start).count();

    if (json_mode) {
        cout << "{\n"
             << "  \"query\": \"" << json_escape(raw_query) << "\",\n"
             << "  \"total_files_indexed\": " << total_corpus_docs << ",\n"
             << "  \"total_matches\": " << match_count << ",\n"
             << "  \"latency_ms\": " << latency_ms << ",\n"
             << "  \"results\": [\n";
        for (size_t i = 0; i < top_k.size(); ++i) {
            int id = top_k[i].doc_id;
            string abs_path = doc_id_to_path.count(id) ? fs::absolute(doc_id_to_path[id]).string() : "";
            cout << "    {\"doc_id\": " << id 
                 << ", \"score\": " << top_k[i].score 
                 << ", \"path\": \"" << json_escape(abs_path) << "\"}"
                 << (i + 1 < top_k.size() ? "," : "") << "\n";
        }
        cout << "  ]\n}\n";
    } else {
        if (!final_postings) {
            cout << "No matching files found.\n\n";
            return;
        }
        cout << "\nQuery: \"" << raw_query << "\" | Matches: " << match_count << " | Latency: " << latency_ms << " ms\n";
        vector<string> ranked_paths;
        for (size_t i = 0; i < top_k.size(); ++i) {
            int id = top_k[i].doc_id;
            string path = doc_id_to_path[id];
            ranked_paths.push_back(path);
            cout << "[" << (i + 1) << "] Score: " << top_k[i].score << " | File: ";
            print_clickable_link(path);
            cout << "\n";
        }
        while (!ranked_paths.empty()) {
            cout << "Enter file number (1-" << ranked_paths.size() << ") to open (or Enter to skip): ";
            string choice;
            getline(cin, choice);
            if (choice.empty() || choice == "0") break;
            try {
                int idx = stoi(choice);
                if (idx >= 1 && idx <= static_cast<int>(ranked_paths.size())) open_file_in_editor(ranked_paths[idx - 1]);
            } catch (...) {}
        }
    }

    if (is_allocated_result && final_postings) {
        free_result_postings(final_postings);
    }
}

int main(int argc, char *argv[]) {
    bool json_mode = (argc > 3 && string(argv[3]) == "--json");

    string target_dir;
    if (argc > 1) {
        target_dir = argv[1];
    } else {
        cout << "Enter directory path to scan (or Enter for './src'): ";
        getline(cin, target_dir);
        if (target_dir.empty()) target_dir = "./src";
    }

    // Strip accidental surrounding double quotes
    if (target_dir.size() >= 2 && target_dir.front() == '"' && target_dir.back() == '"') {
        target_dir = target_dir.substr(1, target_dir.size() - 2);
    }

    if (!index_codebase(target_dir, json_mode)) return 1;

    if (json_mode && argc > 2) {
        execute_search(argv[2], true);
    } else {
        string query;
        while (true) {
            cout << "Search Query (or 'exit'): ";
            if (!getline(cin, query)) break;
            if (query.empty()) continue;
            if (to_lower_str(query) == "exit" || to_lower_str(query) == "quit") break;
            execute_search(query, false);
        }
    }

    if (global_index) free_inverted_index(global_index);
    return 0;
}