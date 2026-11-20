#ifndef TOKENIZER_H
#define TOKENIZER_H
#include <string>
#include <vector>
// Document metadata structure
struct DocumentInfo {
    int doc_id;
    std::string filepath;
};
// 1. Directory Walker: Folder scan karke sabhi valid source files dhoondhta hai (.c, .cpp, .h, etc.)
std::vector<DocumentInfo> scan_directory(const std::string &dir_path);
// 2. Comment & String Stripper: Source code text me se noise hatata hai
std::string strip_comments_and_strings(const std::string &source_code);
// 3. Lexical Tokenizer: Sanitized text se lowercase clean tokens extract karta hai
std::vector<std::string> tokenize_source_file(const std::string &filepath);
#endif // TOKENIZER_H