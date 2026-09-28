"use strict";

const log = require("../../../func/logAdapter");
const { formatID } = require("../../utils/format");
const { parseAndCheckLogin } = require("../../utils/client.js");
const { parseName } = require("../../utils/nameParser.js");

/**
 * fca-prince — getUserID
 * Developer: Prince Malhotra (@DEVLOPER-PRINCE)
 *
 * Search Facebook users by name. Returns enriched results with
 * UID, profile URL, photo, verification status, and parsed name parts.
 */
function formatData(data) {
  const name = parseName(data.text || data.name || null);
  return {
    userID:      formatID(String(data.uid || data.userID || "")),
    name:        data.text || data.name || null,
    firstName:   name.firstName,
    lastName:    name.lastName,
    shortName:   name.shortName,
    displayName: name.displayName,
    initials:    name.initials,
    photoUrl:    data.photo || data.photoUrl || null,
    indexRank:   data.index_rank ?? data.indexRank ?? null,
    isVerified:  !!data.is_verified,
    profileUrl:  data.path || data.profile_url || null,
    vanity:      data.vanity || null,
    category:    data.category || null,
    score:       data.score ?? null,
    type:        data.type || null,
  };
}

module.exports = function (defaultFuncs, api, ctx) {
  return function getUserID(name, callback) {
    let resolveFunc, rejectFunc;
    const returnPromise = new Promise((resolve, reject) => {
      resolveFunc = resolve;
      rejectFunc = reject;
    });

    if (typeof callback !== "function") {
      callback = (err, data) => {
        if (err) return rejectFunc(err);
        resolveFunc(data);
      };
    }

    if (!name || typeof name !== "string") {
      const err = new Error("[fca-prince] getUserID: name must be a non-empty string");
      callback(err);
      return returnPromise;
    }

    const form = {
      value:      name.toLowerCase().trim(),
      viewer:     ctx.userID,
      rsp:        "search",
      context:    "search",
      path:       "/home.php",
      request_id: ctx.clientId,
    };

    defaultFuncs
      .get("https://www.facebook.com/ajax/typeahead/search.php", ctx.jar, form)
      .then(parseAndCheckLogin(ctx, defaultFuncs))
      .then(resData => {
        if (resData.error) throw resData;
        const entries = resData?.payload?.entries || [];
        const results = entries
          .filter(e => e && (e.uid || e.userID))
          .map(formatData);
        callback(null, results);
      })
      .catch(err => {
        log.error("getUserID", `[fca-prince] getUserID failed: ${err?.message || err}`);
        callback(err);
      });

    return returnPromise;
  };
};
