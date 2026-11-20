#ifndef RANKER_H
#define RANKER_H

#include <string>
#include <vector>
#include "index.h"

// Scored Search Result Entry
struct SearchResult {
    int doc_id;
    double score;
};

// 1. TF-IDF Scoring: Postings list aur total documents ke hisaab se score nikalna
std::vector<SearchResult> compute_tfidf_scores(PostingNode *postings, int total_docs, int total_corpus_docs);

// 2. Top-K Selector: Min-Heap logic use karke top results filter karna
std::vector<SearchResult> get_top_k_results(const std::vector<SearchResult> &results, int k);

// 3. CLI Display Helper: Results ko formatted output me print karna
void display_results(const std::vector<SearchResult> &ranked_results, double elapsed_ms);

#endif // RANKER_H