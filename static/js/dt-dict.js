// dt-dict.js — browser adapter for dt's WordNet 2026 dictionary data.
//
// The dt CLI (https://codeberg.org/zacoons/dt) streams the Open English WordNet
// 2026 archive from disk and prints each word's senses. This site is static, so
// scripts/build_dict_data.py pre-resolves those same entries and synsets into
// per-prefix JSON shards under /data/dict/. This module loads one small shard on
// demand and reproduces dt's lookup + sense ordering with no external APIs.
//
// Data: Open English WordNet 2026 (https://en-word.net), CC BY 4.0.

(function(global) {
  'use strict';

  var DATA_BASE = '/data/dict/';
  var DATA_VERSION = '2026';
  var SUGGEST_URL = DATA_BASE + 'suggest.json?v=' + DATA_VERSION;
  var SOURCE_LABEL = 'WordNet 2026';

  var shardPromises = {};
  var suggestionsPromise = null;

  function normalizeQuery(word) {
    return String(word || '').trim().replace(/\s+/g, ' ');
  }

  // Same bucketing as the build script (and dt's entry_file_for): two-character
  // lowercase prefix when the second char is a-z, otherwise one char. Digits
  // share the "0" bucket.
  function shardKey(word) {
    var low = String(word || '').toLowerCase();
    if (!low) return '';
    var first = low.charAt(0);
    var base;
    if (first >= '0' && first <= '9') {
      base = '0';
    } else if (first >= 'a' && first <= 'z') {
      base = first;
    } else {
      return '';
    }
    var second = low.charAt(1);
    if (second >= 'a' && second <= 'z') return base + second;
    return base;
  }

  function notFoundError(word) {
    var err = new Error('no entry for "' + word + '"');
    err.notFound = true;
    return err;
  }

  function loadShard(key) {
    if (shardPromises[key]) return shardPromises[key];
    var url = DATA_BASE + key + '.json?v=' + DATA_VERSION;
    var promise = fetch(url)
      .then(function(res) {
        if (!res.ok) throw new Error('server error: ' + res.status);
        return res.json();
      })
      .catch(function(err) {
        delete shardPromises[key];
        throw err;
      });
    shardPromises[key] = promise;
    return promise;
  }

  // dt checks exact key, then lowercase key, then ASCII case-insensitive match.
  function matchWord(shard, query) {
    if (Object.prototype.hasOwnProperty.call(shard, query)) return query;
    var lower = query.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(shard, lower)) return lower;
    var keys = Object.keys(shard);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === lower) return keys[i];
    }
    return null;
  }

  function parseEntry(word, raw) {
    var meanings = [];
    var rawMeanings = raw && raw.m ? raw.m : [];
    for (var i = 0; i < rawMeanings.length; i++) {
      var rawMeaning = rawMeanings[i];
      if (!rawMeaning || !rawMeaning.d) continue;
      var definitions = [];
      var synonyms = [];
      var seenSynonyms = {};
      for (var j = 0; j < rawMeaning.d.length; j++) {
        var row = rawMeaning.d[j];
        if (!row || !row[0]) continue;
        var def = { definition: row[0], synonyms: Array.isArray(row[1]) ? row[1] : [], antonyms: [] };
        if (row[2]) def.example = row[2];
        definitions.push(def);
        for (var s = 0; s < def.synonyms.length; s++) {
          var syn = String(def.synonyms[s] || '').trim();
          var synKey = syn.toLowerCase();
          if (syn && synKey !== word.toLowerCase() && !seenSynonyms[synKey]) {
            seenSynonyms[synKey] = true;
            synonyms.push(syn);
          }
        }
      }
      if (!definitions.length) continue;
      meanings.push({
        partOfSpeech: rawMeaning.p || '',
        definitions: definitions,
        synonyms: synonyms,
        antonyms: []
      });
    }
    return {
      word: word,
      phonetic: raw && raw.p ? '/' + raw.p + '/' : '',
      audioUrl: '',
      source: SOURCE_LABEL,
      meanings: meanings
    };
  }

  function lookup(word) {
    var query = normalizeQuery(word);
    if (!query) return Promise.reject(notFoundError(String(word || '')));
    var key = shardKey(query);
    if (!key) return Promise.reject(notFoundError(query));
    return loadShard(key).then(function(shard) {
      var matched = matchWord(shard, query);
      if (!matched) throw notFoundError(query);
      return parseEntry(matched, shard[matched]);
    });
  }

  // ---- Offline typo suggestions from WordNet headwords ----

  function loadSuggestions() {
    if (suggestionsPromise) return suggestionsPromise;
    suggestionsPromise = fetch(SUGGEST_URL)
      .then(function(res) {
        if (!res.ok) throw new Error('server error: ' + res.status);
        return res.json();
      })
      .catch(function(err) {
        suggestionsPromise = null;
        throw err;
      });
    return suggestionsPromise;
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    var row = [];
    for (var i = 0; i <= b.length; i++) row[i] = i;
    for (var j = 1; j <= a.length; j++) {
      var prev = j;
      for (var k = 1; k <= b.length; k++) {
        var val = (a.charAt(j - 1) === b.charAt(k - 1)) ? row[k - 1] : Math.min(row[k - 1] + 1, prev + 1, row[k] + 1);
        row[k - 1] = prev;
        prev = val;
      }
      row[b.length] = prev;
    }
    return row[b.length];
  }

  function fuzzyMatch(target, wordlist) {
    if (!wordlist || !wordlist.length) return { autoMatch: null, alternatives: [] };
    var scored = [];
    for (var i = 0; i < wordlist.length; i++) {
      var w = wordlist[i];
      var maxLen = Math.max(target.length, w.length);
      if (Math.abs(target.length - w.length) > maxLen * 0.45) continue;
      var dist = levenshtein(target, w);
      var norm = dist / maxLen;
      if (norm <= 0.45) scored.push({ word: w, score: norm });
    }
    scored.sort(function(a, b) { return a.score - b.score; });
    if (!scored.length) return { autoMatch: null, alternatives: [] };

    if (scored[0].score <= 0.25 && (scored.length === 1 || (scored[1].score - scored[0].score) >= 0.12)) {
      return { autoMatch: scored[0].word, alternatives: [] };
    }

    var alts = [];
    for (var n = 0; n < Math.min(5, scored.length); n++) alts.push(scored[n].word);
    return { autoMatch: null, alternatives: alts };
  }

  function prefetch(word) {
    var query = normalizeQuery(word);
    if (query.length < 2) return;
    var key = shardKey(query);
    if (!key || shardPromises[key]) return;
    loadShard(key).catch(function() {});
  }

  function prefetchSuggestions() {
    if (suggestionsPromise) return;
    loadSuggestions().catch(function() {});
  }

  function suggest(word) {
    var target = String(word || '').toLowerCase().trim();
    if (!target) return Promise.resolve({ autoMatch: null, alternatives: [] });
    return loadSuggestions().then(function(wordlist) {
      return fuzzyMatch(target, wordlist);
    });
  }

  var engine = {
    lookup: lookup,
    prefetch: prefetch,
    prefetchSuggestions: prefetchSuggestions,
    suggest: suggest,
    shardKey: shardKey,
    sourceLabel: function() { return SOURCE_LABEL; }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = engine;
  }
  global.DTDict = engine;

})(typeof window !== 'undefined' ? window : globalThis);
