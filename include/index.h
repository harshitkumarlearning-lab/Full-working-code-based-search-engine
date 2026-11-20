#ifndef INDEX_H
#define INDEX_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TABLE_SIZE 10007 // Prime number to minimize hash collisions

// 1. Posting Node (Stores document occurrences)
typedef struct PostingNode {
    int doc_id;
    int term_frequency;
    struct PostingNode *next;
} PostingNode;

// 2. Hash Table Entry (Word to posting list mapping)
typedef struct HashEntry {
    char *word;
    PostingNode *head;
    struct HashEntry *next; // Separate chaining collision handling
} HashEntry;

// 3. Inverted Index Structure
typedef struct InvertedIndex {
    HashEntry *buckets[TABLE_SIZE];
    int total_documents;
} InvertedIndex;

// --- Function Prototypes ---

// Memory management
InvertedIndex* create_inverted_index(void);
void free_inverted_index(InvertedIndex *index);

// Core Indexing
void insert_token(InvertedIndex *index, const char *token, int doc_id);
PostingNode* get_postings(InvertedIndex *index, const char *token);

// Utilities
void print_index_stats(const InvertedIndex *index);

#ifdef __cplusplus
}
#endif

#endif // INDEX_H