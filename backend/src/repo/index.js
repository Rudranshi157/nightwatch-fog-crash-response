// One interface, two drivers. memory = local dev + tests, dynamo = real AWS.
const cfg = require("../config");
module.exports = cfg.storage === "dynamo" ? require("./dynamo") : require("./memory");
