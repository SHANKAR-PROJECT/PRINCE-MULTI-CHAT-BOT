"use strict";

/**
 * fca-prince — Gender Resolver Utility
 * Developer: Prince Malhotra (@DEVLOPER-PRINCE)
 *
 * Facebook returns gender in many inconsistent formats across different
 * GraphQL endpoints. This module normalizes all of them into a clean,
 * human-readable string.
 *
 * Known raw values from Facebook:
 *   Numeric:  0 = unknown, 1 = female, 2 = male, 16 = custom
 *   String:   "MALE", "FEMALE", "UNKNOWN", "NON_BINARY", "CUSTOM"
 *             "male", "female", "non_binary", "unknown"
 *             "M", "F", "U"
 */

const GENDER_MAP = {
  // Numeric codes
  0: "unknown",
  1: "female",
  2: "male",
  16: "custom",

  // Uppercase string codes
  MALE: "male",
  FEMALE: "female",
  UNKNOWN: "unknown",
  NON_BINARY: "non_binary",
  CUSTOM: "custom",
  OTHER: "other",
  NOT_SET: "unknown",
  PREFER_NOT_TO_SAY: "prefer_not_to_say",

  // Short codes
  M: "male",
  F: "female",
  U: "unknown",
  N: "non_binary",
};

/**
 * Resolves a raw Facebook gender value into a normalized string.
 * @param {any} raw - The raw gender value from Facebook API
 * @returns {string|null} - Normalized gender string or null if not available
 */
function resolveGender(raw) {
  if (raw === null || raw === undefined || raw === "") return null;

  // Try direct numeric lookup first
  if (typeof raw === "number") {
    return GENDER_MAP[raw] ?? "unknown";
  }

  if (typeof raw === "string") {
    const upper = raw.trim().toUpperCase().replace(/-/g, "_");
    return GENDER_MAP[upper] ?? raw.toLowerCase().replace(/-/g, "_") ?? null;
  }

  return null;
}

/**
 * Returns a display-friendly gender label.
 * @param {string|null} normalized - Normalized gender from resolveGender()
 * @returns {string} - Human-readable label
 */
function genderLabel(normalized) {
  const LABELS = {
    male: "Male",
    female: "Female",
    non_binary: "Non-Binary",
    custom: "Custom",
    other: "Other",
    prefer_not_to_say: "Prefer not to say",
    unknown: "Unknown",
  };
  return LABELS[normalized] ?? "Unknown";
}

module.exports = { resolveGender, genderLabel };
