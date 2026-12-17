class ConflictError extends Error {
  constructor(msg = "conflict") { super(msg); this.name = "ConflictError"; }
}
class NotFoundError extends Error {
  constructor(msg = "not found") { super(msg); this.name = "NotFoundError"; }
}
module.exports = { ConflictError, NotFoundError };
