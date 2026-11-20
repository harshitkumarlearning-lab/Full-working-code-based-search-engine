#include <iostream>
#include <sstream>
#include <vector>
#include <string>
#include <algorithm>
#include <cstdlib>
#include "../include/query_parser.h"

using namespace std; // Ab std:: baar-baar likhne ki zaroorat nahi hai

// Helper function: Result list ke liye naya node heap par allocate karna
static PostingNode* create_node(int doc_id, int term_frequency) {
    PostingNode *new_node = (PostingNode *)malloc(sizeof(PostingNode));
    if (!new_node) return nullptr;
    new_node->doc_id = doc_id;
    new_node->term_frequency = term_frequency;
    new_node->next = nullptr;
    return new_node;
}

// C++ Tokenizer: Query string ko words me todna aur lowercase banana
vector<string> tokenize_query(const string &raw_query) {
    vector<string> tokens;
    stringstream ss(raw_query);
    string word;

    while (ss >> word) {
        // Har letter ko lowercase mein badalna
        transform(word.begin(), word.end(), word.begin(), ::tolower);
        tokens.push_back(word);
    }
    return tokens;
}

extern "C" {

// 1. Boolean AND (Two-Pointer Linear Intersection) - O(M + N)
PostingNode* intersect_and(const PostingNode *p1, const PostingNode *p2) {
    PostingNode *head = nullptr;
    PostingNode *tail = nullptr;

    while (p1 != nullptr && p2 != nullptr) {
        if (p1->doc_id == p2->doc_id) {
            PostingNode *new_node = create_node(p1->doc_id, p1->term_frequency + p2->term_frequency);
            if (!head) head = new_node;
            else tail->next = new_node;
            tail = new_node;

            p1 = p1->next;
            p2 = p2->next;
        } else if (p1->doc_id < p2->doc_id) {
            p1 = p1->next;
        } else {
            p2 = p2->next;
        }
    }
    return head;
}

// 2. Boolean OR (Sorted List Union without duplicates) - O(M + N)
PostingNode* union_or(const PostingNode *p1, const PostingNode *p2) {
    PostingNode *head = nullptr;
    PostingNode *tail = nullptr;
    while (p1 != nullptr || p2 != nullptr) {
        PostingNode *new_node = nullptr;
        if (p1 != nullptr && p2 != nullptr && p1->doc_id == p2->doc_id) {
            new_node = create_node(p1->doc_id, p1->term_frequency + p2->term_frequency);
            p1 = p1->next;
            p2 = p2->next;
        } else if (p2 == nullptr || (p1 != nullptr && p1->doc_id < p2->doc_id)) {
            new_node = create_node(p1->doc_id, p1->term_frequency);
            p1 = p1->next;
        } else {
            new_node = create_node(p2->doc_id, p2->term_frequency);
            p2 = p2->next;
        }
        if (!head) head = new_node;
        else tail->next = new_node;
        tail = new_node;
    }
    return head;
}

// 3. Boolean NOT (Set Difference: p1 NOT p2) - O(M + N)
PostingNode* difference_not(const PostingNode *p1, const PostingNode *p2) {
    PostingNode *head = nullptr;
    PostingNode *tail = nullptr;

    while (p1 != nullptr) {
        if (p2 == nullptr || p1->doc_id < p2->doc_id) {
            PostingNode *new_node = create_node(p1->doc_id, p1->term_frequency);
            if (!head) head = new_node;
            else tail->next = new_node;
            tail = new_node;

            p1 = p1->next;
        } else if (p1->doc_id == p2->doc_id) {
            p1 = p1->next;
            p2 = p2->next;
        } else {
            p2 = p2->next;
        }
    }
    return head;
}

// 4. Memory Cleanup: Result nodes ko RAM se free karna
void free_result_postings(PostingNode *head) {
    while (head != nullptr) {
        PostingNode *temp = head;
        head = head->next;
        free(temp);
    }
}

} // extern "C"