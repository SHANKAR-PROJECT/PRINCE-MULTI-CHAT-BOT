"use strict";

/**
 * fca-prince — Name Parser Utility
 * Developer: Prince Malhotra (@DEVLOPER-PRINCE)
 *
 * Parses Facebook user full names into structured parts:
 * firstName, middleName, lastName, shortName, initials, displayName
 */

const HONORIFICS = new Set([
  "mr", "mrs", "ms", "miss", "dr", "prof", "rev", "sir", "lord",
  "lady", "capt", "col", "gen", "sgt", "cpl", "pvt", "fr", "sr"
]);

const SUFFIXES = new Set([
  "jr", "sr", "ii", "iii", "iv", "v", "phd", "md", "esq", "dds", "dvm"
]);

/**
 * Parses a full name string into structured components.
 * @param {string|null} fullName - Full name from Facebook
 * @param {string|null} shortNameHint - Short name hint from API (e.g. "Prince")
 * @returns {object} Parsed name object
 */
function parseName(fullName, shortNameHint = null) {
  const result = {
    firstName: null,
    middleName: null,
    lastName: null,
    shortName: null,
    fullName: null,
    initials: null,
    displayName: null,
  };

  if (!fullName || typeof fullName !== "string") {
    if (shortNameHint) {
      result.shortName = shortNameHint;
      result.firstName = shortNameHint;
      result.displayName = shortNameHint;
    }
    return result;
  }

  const cleaned = fullName.trim().replace(/\s+/g, " ");
  result.fullName = cleaned;

  const parts = cleaned.split(" ").filter(Boolean);
  if (parts.length === 0) return result;

  // Strip honorifics from start
  let start = 0;
  if (HONORIFICS.has(parts[0].toLowerCase().replace(/\.$/, ""))) {
    start = 1;
  }

  // Strip suffixes from end
  let end = parts.length;
  if (end > start && SUFFIXES.has(parts[end - 1].toLowerCase().replace(/\.$/, ""))) {
    end -= 1;
  }

  const nameParts = parts.slice(start, end);

  if (nameParts.length === 0) {
    result.firstName = parts[0] || null;
  } else if (nameParts.length === 1) {
    result.firstName = nameParts[0];
  } else if (nameParts.length === 2) {
    result.firstName = nameParts[0];
    result.lastName = nameParts[1];
  } else {
    result.firstName = nameParts[0];
    result.lastName = nameParts[nameParts.length - 1];
    result.middleName = nameParts.slice(1, -1).join(" ");
  }

  // Short name: prefer API hint, else use firstName
  result.shortName = shortNameHint || result.firstName;

  // Display name: firstName + lastName (no middle)
  result.displayName = [result.firstName, result.lastName]
    .filter(Boolean)
    .join(" ") || cleaned;

  // Initials: first letter of firstName + first letter of lastName
  const firstInitial = result.firstName?.[0]?.toUpperCase() || "";
  const lastInitial = result.lastName?.[0]?.toUpperCase() || "";
  result.initials = (firstInitial + lastInitial) || firstInitial || null;

  return result;
}

module.exports = { parseName };
